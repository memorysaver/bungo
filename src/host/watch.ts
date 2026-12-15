/**
 * Watching a terminal the host just started: did the agent really begin, and
 * when is it done.
 *
 * A started terminal is not a working agent. An agent CLI can sit at a
 * dialog forever, and the host would wait forever with it. So after a launch
 * the host looks at the terminal until it sees the agent at work, and gives
 * up with what is on screen when it does not.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { type AgentAdapter, TRUST_PROMPT_TEXTS } from "../adapters/index.ts";
import { judgeCompletion } from "../core/contracts.ts";
import { RESULT_FILE } from "../core/model.ts";
import { type HcClient, HcRpcError, type HcTerminal } from "../hc/client.ts";

export interface Pacing {
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

/** Used when `.bungo/config.json` sets no `hc.start_timeout_seconds`, `wait_timeout_seconds` or `poll_seconds`. */
export const WATCH_DEFAULTS = { startTimeoutMs: 180_000, waitTimeoutMs: 1_800_000, pollMs: 4_000 };

/** How often the host answers the same folder-trust dialog before it gives up. */
const MAX_TRUST_CONFIRMS = 3;
/** How often the host moves the cursor of a folder-trust dialog before it gives up. */
const MAX_TRUST_MOVES = 4;
/** How long the host waits after a key before it looks at a dialog again. */
const DIALOG_SETTLE_MS = 500;
/** How long an agent that says it stopped is given to write its result before the run is given up on. */
const STOPPED_GRACE_MS = 60_000;
/** How often a long wait says that it is still waiting. */
const HEARTBEAT_MS = 60_000;
/** A result file that is there this long counts as final, whatever the agent still says about itself. */
const RESULT_GRACE_MS = 20_000;

export interface WatchTarget {
  address: string;
  runId: string;
  /** Absolute path of the attempt's candidate dir. */
  candidateDir: string;
}

export interface StartCheck {
  started: boolean;
  /** What showed that the agent started. */
  by: "status" | "screen" | "output" | null;
  /** True when the host confirmed the agent's folder-trust dialog. */
  trustConfirmed: boolean;
  /** What was on screen at the last look. */
  screen: string;
  /** Why the run counts as not started. */
  reason?: string;
  /** True when nothing happened within the start timeout; false when the start failed otherwise. */
  timedOut?: boolean;
  /** True when the program was seen to have ended (its terminal is no longer live). */
  ended?: boolean;
  /**
   * The folder-trust or permission dialog that kept the agent from starting:
   * on screen with no safe answer, or still open after it was answered.
   */
  prompt?: string;
}

function hasOutput(candidateDir: string): boolean {
  try {
    return fs.readdirSync(candidateDir).length > 0;
  } catch {
    return false;
  }
}

function flat(screen: string): string {
  return screen.replace(/\s+/g, " ").trim();
}

/** The known trust dialog text on this screen, if any. */
function trustPromptOn(screen: string): string | null {
  const lower = flat(screen).toLowerCase();
  return TRUST_PROMPT_TEXTS.find((t) => lower.includes(t)) ?? null;
}

/** How often a call that hc answers with `unavailable` is tried again, one poll apart, before the error stands. */
export const UNAVAILABLE_RETRIES = 3;

/**
 * A call to hc that is safe to repeat (`terminal.get`, `terminal.read`,
 * `terminal.list`, and `terminal.kill` of a terminal the host started),
 * tried again when hc answers `unavailable`: the core cannot serve the call
 * for now (hc 0.1.23 lists the kind for terminal.kill). After
 * {@link UNAVAILABLE_RETRIES} more tries the error stands. Any other error
 * is not retried. `terminal.run` is never repeated: a start hc refused is
 * looked up by label instead.
 */
export async function retryUnavailable<T>(
  call: () => Promise<T>,
  pacing: Pick<Pacing, "sleep">,
  pollMs: number,
): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    try {
      return await call();
    } catch (error) {
      const transient = error instanceof HcRpcError && error.kind === "unavailable";
      if (!transient || tries >= UNAVAILABLE_RETRIES) throw error;
      await pacing.sleep(pollMs);
    }
  }
}

async function look(
  hc: HcClient,
  address: string,
  pacing: Pick<Pacing, "sleep">,
  pollMs: number,
): Promise<HcTerminal | null> {
  try {
    return await retryUnavailable(() => hc.get(address), pacing, pollMs);
  } catch (error) {
    if (error instanceof HcRpcError && error.kind === "not_found") return null;
    throw error;
  }
}

async function screenOf(
  hc: HcClient,
  address: string,
  pacing: Pick<Pacing, "sleep">,
  pollMs: number,
): Promise<string> {
  try {
    return (await retryUnavailable(() => hc.read(address, 0), pacing, pollMs)).text;
  } catch (error) {
    if (error instanceof HcRpcError) return "";
    throw error;
  }
}

/**
 * Look at a freshly started terminal until the agent shows it is at work:
 * it reports itself working, its screen keeps changing, or it has written
 * into its candidate dir. A folder-trust dialog the adapter declares is
 * confirmed on the way, and only in this terminal, which the host started in
 * a run dir it made: its cursor is moved onto the trust option, and that
 * option is chosen only once the cursor is seen on it. A known trust or
 * permission dialog the host has no safe answer for, or one that stays open,
 * ends the check at once with `prompt` set. When nothing happens in time the
 * caller gets the screen.
 */
export async function confirmStarted(
  hc: HcClient,
  target: WatchTarget,
  adapter: Pick<AgentAdapter, "trustDialog">,
  pacing: Pacing,
  options: { timeoutMs: number; pollMs: number },
): Promise<StartCheck> {
  const deadline = pacing.now().getTime() + options.timeoutMs;
  let previous: string | null = null;
  let changes = 0;
  let confirms = 0;
  let moves = 0;
  let screen = "";
  const stop = (reason: string, prompt?: string, timedOut = false, ended = false): StartCheck => ({
    started: false,
    by: null,
    trustConfirmed: confirms > 0,
    screen,
    reason,
    timedOut,
    ...(ended ? { ended: true } : {}),
    ...(prompt !== undefined ? { prompt } : {}),
  });
  const go = (by: NonNullable<StartCheck["by"]>): StartCheck => ({
    started: true,
    by,
    trustConfirmed: confirms > 0,
    screen,
  });
  for (;;) {
    if (hasOutput(target.candidateDir)) return go("output");
    const terminal = await look(hc, target.address, pacing, options.pollMs);
    if (!terminal) return stop("hc no longer has the terminal");
    screen = await screenOf(hc, target.address, pacing, options.pollMs);
    if (terminal.state !== "live") {
      return stop(
        `the program ended before it produced anything (${terminal.state}${terminal.exit_code !== null ? `, exit ${terminal.exit_code}` : ""})`,
        undefined,
        false,
        true,
      );
    }
    const lower = flat(screen).toLowerCase();
    const prompt = trustPromptOn(screen);
    const dialog = adapter.trustDialog;
    if (dialog && lower.includes(dialog.text.toLowerCase())) {
      // Only this dialog, and only in the terminal this run started.
      if (terminal.labels["bungo_run"] !== target.runId)
        return stop(
          "a folder-trust dialog is open in a terminal that is not this run's",
          prompt ?? dialog.text,
        );
      const option = dialog.option.toLowerCase();
      const chosen = lower.includes(`${dialog.cursor} ${option}`.toLowerCase());
      if (chosen) {
        if (confirms >= MAX_TRUST_CONFIRMS)
          return stop(
            "the agent's folder-trust dialog stayed open after it was confirmed",
            prompt ?? dialog.text,
          );
        await hc.keys(target.address, dialog.keys);
        confirms += 1;
      } else if (lower.includes(option)) {
        // The cursor is on another option. Move it, then look again before choosing.
        if (moves >= MAX_TRUST_MOVES)
          return stop(
            `the cursor of the agent's folder-trust dialog did not reach "${dialog.option}"`,
            prompt ?? dialog.text,
          );
        await hc.keys(target.address, dialog.move);
        moves += 1;
        await pacing.sleep(DIALOG_SETTLE_MS);
        continue;
      } else {
        return stop(
          `the agent's folder-trust dialog does not show the option "${dialog.option}", so the host does not answer it`,
          prompt ?? dialog.text,
        );
      }
      previous = null;
      changes = 0;
    } else if (prompt !== null) {
      // A dialog that waits for a person, and no answer the host may give.
      return stop(
        "the agent opened a folder-trust or permission dialog that bungo has no safe answer for",
        prompt,
      );
    } else {
      if (terminal.status === "working") return go("status");
      const now = flat(screen);
      if (previous !== null && now !== "" && now !== previous) changes += 1;
      if (changes >= 2) return go("screen");
      if (now !== "") previous = now;
    }
    if (pacing.now().getTime() >= deadline)
      return stop(
        `nothing happened within ${Math.round(options.timeoutMs / 1000)} seconds`,
        undefined,
        true,
      );
    await pacing.sleep(options.pollMs);
  }
}

export interface WaitOutcome {
  /**
   *   collect                 the result file is there and the turn is over
   *   ended_without_result    the program ended, or hc lost the terminal
   *   stopped_without_result  the program is alive but says it is no longer
   *                           working, and left no result
   *   timeout                 still working when the time was up
   */
  outcome: "collect" | "ended_without_result" | "stopped_without_result" | "timeout";
  terminal: HcTerminal | null;
}

/**
 * Wait until the attempt's result file is there and the agent is done with
 * its turn, the program ends without one, or the time is up. The result file
 * is the signal; a terminal saying "done" is never enough on its own.
 */
export async function waitForResult(
  hc: HcClient,
  target: WatchTarget,
  pacing: Pacing,
  options: {
    timeoutMs: number;
    pollMs: number;
    /** Called about once a minute while the wait goes on, with the time waited so far. */
    onWaiting?: (waitedMs: number) => void;
  },
): Promise<WaitOutcome> {
  const began = pacing.now().getTime();
  const deadline = began + options.timeoutMs;
  let resultSince: number | null = null;
  let stoppedSince: number | null = null;
  let told = began;
  for (;;) {
    const present = fs.existsSync(path.join(target.candidateDir, RESULT_FILE));
    const terminal = await look(hc, target.address, pacing, options.pollMs);
    const now = pacing.now().getTime();
    if (present && resultSince === null) resultSince = now;
    const verdict = judgeCompletion(
      present,
      terminal ? { state: terminal.state, status: terminal.status } : null,
    );
    if (verdict === "collect") return { outcome: "collect", terminal };
    if (present && resultSince !== null && now - resultSince >= RESULT_GRACE_MS)
      return { outcome: "collect", terminal };
    if (verdict === "ended_without_result" || (!present && terminal === null))
      return { outcome: "ended_without_result", terminal };
    // An agent that reports a status other than "working" has ended its turn
    // or sits at a dialog. Given a moment to write its result, it is not
    // waited for any longer. An agent that reports nothing is waited for.
    const stopped =
      !present && terminal !== null && terminal.status !== null && terminal.status !== "working";
    stoppedSince = stopped ? (stoppedSince ?? now) : null;
    if (stoppedSince !== null && now - stoppedSince >= STOPPED_GRACE_MS)
      return { outcome: "stopped_without_result", terminal };
    if (now >= deadline) return { outcome: "timeout", terminal };
    if (now - told >= HEARTBEAT_MS) {
      told = now;
      options.onWaiting?.(now - began);
    }
    await pacing.sleep(options.pollMs);
  }
}

/** The last lines of a screen, without the blank ones, for an error a person reads. */
export function screenTail(screen: string, lines = 16): string[] {
  return screen
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
    .slice(-lines);
}
