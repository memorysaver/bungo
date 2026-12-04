import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { adapterFor } from "../../src/adapters/index.ts";
import { HcRpcError } from "../../src/hc/client.ts";
import {
  confirmStarted,
  type Pacing,
  retryUnavailable,
  UNAVAILABLE_RETRIES,
  waitForResult,
} from "../../src/host/watch.ts";
import { FakeHc } from "./../helpers.ts";

/** confirmStarted against a fake hc: what the host presses at a folder-trust dialog, and when it gives up. */

const RUN = "20261203-draft-brief-00000001";

// Claude Code 2.1.335 in a new run dir. Its cursor starts on "No, exit".
const claudeScreen = (cursorOnYes: boolean): string =>
  [
    " Accessing workspace:",
    " Quick safety check: Is this a project you created or one you trust?",
    cursorOnYes ? "   No, exit" : " ❯ No, exit",
    cursorOnYes ? " ❯ Yes, I trust this folder" : "   Yes, I trust this folder",
    " Enter to confirm · Esc to cancel",
  ].join("\n");

function clock(): Pacing & { slept: number } {
  let t = Date.UTC(2026, 11, 3);
  const pacing = {
    slept: 0,
    now: () => new Date(t),
    sleep: (ms: number) => {
      t += ms;
      pacing.slept += ms;
      return Promise.resolve();
    },
  };
  return pacing;
}

async function start(hc: FakeHc, runId = RUN): Promise<string> {
  hc.startStatus = null;
  const terminal = await hc.run({
    argv: ["claude"],
    cwd: os.tmpdir(),
    name: "b-test",
    labels: { bungo_run: runId },
    env: {},
  });
  return terminal.address;
}

const target = (address: string) => ({
  address,
  runId: RUN,
  candidateDir: path.join(os.tmpdir(), "bungo-watch-test-no-such-dir"),
});
const options = { timeoutMs: 180_000, pollMs: 4_000 };

describe("confirmStarted and folder-trust dialogs", () => {
  test("claude: down until the cursor is on the trust option, then enter; the agent then counts as started", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.screens = [claudeScreen(false)];
    hc.onKeys = (_, keys) => {
      if (keys[0] === "down") hc.screens = [claudeScreen(true)];
      if (keys[0] === "enter") {
        hc.screens = ["working"];
        const t = hc.terminals.find((x) => x.address === address);
        if (t) t.status = "working";
      }
    };
    const check = await confirmStarted(hc, target(address), adapterFor("claude"), clock(), options);
    expect(check).toMatchObject({ started: true, by: "status", trustConfirmed: true });
    expect(hc.pressed.map((p) => p.keys)).toEqual([["down"], ["enter"]]);
  });

  test("claude: a cursor that never reaches the trust option is given up on, and enter is never pressed", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.screens = [claudeScreen(false)];
    const pacing = clock();
    const check = await confirmStarted(hc, target(address), adapterFor("claude"), pacing, options);
    expect(check.started).toBe(false);
    expect(check.prompt).toBe("trust this folder");
    expect(check.reason).toContain('did not reach "Yes, I trust this folder"');
    expect(hc.pressed.every((p) => p.keys[0] === "down")).toBe(true);
    expect(pacing.slept).toBeLessThan(10_000);
  });

  test("a known trust prompt on an agent with no declared answer fails on the first look", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.screens = ["Do you trust the contents of this directory?\n1. Yes\n2. No"];
    const pacing = clock();
    const check = await confirmStarted(hc, target(address), adapterFor("codex"), pacing, options);
    expect(check).toMatchObject({ started: false, prompt: "do you trust the contents" });
    expect(hc.pressed).toEqual([]);
    expect(pacing.slept).toBe(0);
  });

  test("the dialog is not answered in a terminal that is not this run's", async () => {
    const hc = new FakeHc();
    const address = await start(hc, "some-other-run");
    hc.screens = [claudeScreen(true)];
    const check = await confirmStarted(hc, target(address), adapterFor("claude"), clock(), options);
    expect(check.started).toBe(false);
    expect(check.reason).toContain("not this run's");
    expect(hc.pressed).toEqual([]);
  });

  test("a screen with no dialog is still waited on until the start timeout", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.screens = ["Sign in to continue"];
    const check = await confirmStarted(hc, target(address), adapterFor("claude"), clock(), {
      timeoutMs: 20_000,
      pollMs: 4_000,
    });
    expect(check.started).toBe(false);
    expect(check.prompt).toBeUndefined();
    expect(check.reason).toBe("nothing happened within 20 seconds");
  });
});

describe("hc answers unavailable: read-only calls are tried again, a few times", () => {
  test("retryUnavailable tries again one poll apart and returns what the call then gives", async () => {
    const pacing = clock();
    let calls = 0;
    const value = await retryUnavailable(
      () => {
        calls += 1;
        return calls < 3
          ? Promise.reject(new HcRpcError("unavailable", -32000, "busy"))
          : Promise.resolve("ok");
      },
      pacing,
      4_000,
    );
    expect(value).toBe("ok");
    expect(calls).toBe(3);
    expect(pacing.slept).toBe(8_000);
  });

  test("retryUnavailable gives up after its bounded tries, and never retries another error", async () => {
    const pacing = clock();
    let calls = 0;
    await expect(
      retryUnavailable(
        () => {
          calls += 1;
          return Promise.reject(new HcRpcError("unavailable", -32000, "busy"));
        },
        pacing,
        4_000,
      ),
    ).rejects.toMatchObject({ kind: "unavailable" });
    expect(calls).toBe(UNAVAILABLE_RETRIES + 1);
    expect(pacing.slept).toBe(UNAVAILABLE_RETRIES * 4_000);

    calls = 0;
    await expect(
      retryUnavailable(
        () => {
          calls += 1;
          return Promise.reject(new HcRpcError("not_found", -32000, "gone"));
        },
        clock(),
        4_000,
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
    expect(calls).toBe(1);
  });

  test("confirmStarted looks past a terminal that is unavailable for a moment, and still sees the agent start", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    const t = hc.terminals.find((x) => x.address === address);
    if (t) t.status = "working";
    hc.unavailable = { get: 2, read: 1, list: 0, kill: 0 };
    const check = await confirmStarted(hc, target(address), adapterFor("claude"), clock(), options);
    expect(check).toMatchObject({ started: true, by: "status" });
    expect(hc.calls.filter((c) => c === "terminal.get")).toHaveLength(3);
  });

  test("waitForResult: a terminal that stays unavailable ends the wait with hc's error, after the bounded tries", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.unavailable = { get: 100, read: 0, list: 0, kill: 0 };
    await expect(
      waitForResult(hc, target(address), clock(), { timeoutMs: 1_800_000, pollMs: 4_000 }),
    ).rejects.toMatchObject({ kind: "unavailable" });
    expect(hc.calls.filter((c) => c === "terminal.get")).toHaveLength(UNAVAILABLE_RETRIES + 1);
  });

  test("not_found is not retried: hc lost the terminal, and the wait ends without a result", async () => {
    const hc = new FakeHc();
    const address = await start(hc);
    hc.terminals = [];
    const waited = await waitForResult(hc, target(address), clock(), {
      timeoutMs: 1_800_000,
      pollMs: 4_000,
    });
    expect(waited.outcome).toBe("ended_without_result");
    expect(hc.calls.filter((c) => c === "terminal.get")).toHaveLength(1);
  });
});
