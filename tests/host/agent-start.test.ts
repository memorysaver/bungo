import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { cmdDraft, cmdSetup, type CommandResult } from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  editLayer,
  editShared,
  makeWorld,
  QUICK,
  recordSetupGoal,
  type World,
} from "../helpers.ts";

// A fake agent only: no real coding agent and no real hc is started here.
let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  const file = path.join(world.root, ".bungo", "config.json");
  const config = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  config["hc"] = { executable: "hc", poll_seconds: 1 };
  fs.writeFileSync(file, JSON.stringify(config));
});
afterEach(() => world.cleanup());

const draft = (options: { startTimeout?: number; waitTimeout?: number } = {}) =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false, ...options });
const runsOf = () => listDraftRuns(openProject(world.root), QUICK);

async function failure(fn: () => Promise<CommandResult>): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected the command to fail");
}

/** The first `failing` starts of an agent fail the way `how` says; every later start is the well-behaved fake agent. */
function failFirst(failing: number, how: (start: number) => "boot_error" | "start_timeout"): void {
  draftAgent(world);
  const play = world.hc.onRun;
  let starts = 0;
  world.hc.onRun = (params, terminal) => {
    starts += 1;
    if (starts > failing) return play?.(params, terminal);
    if (how(starts) === "boot_error") {
      // The program prints an error while booting and exits before it does anything.
      terminal.state = "exited";
      terminal.exit_code = 1;
      terminal.status = null;
    } else terminal.status = null; // It sits on its boot screen.
  };
}

describe("an agent that does not start is started once more (D-60)", () => {
  test("a boot error, then a start that works: the round is written, and the retry is on the run", async () => {
    world.hc.screens = ["Error: workspace routing discovery timed out"];
    failFirst(1, () => "boot_error");
    const result = await draft();
    expect(result.exit).toBe(0);
    const brief = runsOf().find((r) => r.step === "brief");
    expect(brief?.state).toBe("adopted");
    expect(brief?.start_failures).toHaveLength(1);
    expect(brief?.start_failures?.[0]).toMatchObject({
      terminal: "t1",
      kind: "boot_error",
      screen: ["Error: workspace routing discovery timed out"],
    });
    expect(brief?.start_failures?.[0]?.reason).toContain(
      "the program ended before it produced anything",
    );
    // Recorded in the run's history and said as it happens.
    expect(brief?.history.map((h) => h.note).join("\n")).toContain(
      "its terminal t1 was ended; starting it once more",
    );
    expect(brief?.history.map((h) => h.note).join("\n")).toContain("at start 2");
    expect(world.progress.join("\n")).toContain("did not start (boot error:");
    expect(world.progress.join("\n")).toContain("starting it once more");
    // The second start is a terminal of its own, told apart by its label.
    expect(world.hc.killed).toContain("t1");
    expect(world.hc.terminals[0]?.labels["bungo_start"]).toBeUndefined();
    expect(world.hc.terminals[1]?.labels["bungo_start"]).toBe("2");
    expect(world.hc.terminals[1]?.labels["bungo_run"]).toBe(brief?.run_id);
    // One run, not a second attempt.
    expect(runsOf().filter((r) => r.step === "brief")).toHaveLength(1);
  });

  test("a start timeout, then a start that works", async () => {
    world.hc.screens = ["booting ..."];
    failFirst(1, () => "start_timeout");
    expect((await draft()).exit).toBe(0);
    const brief = runsOf().find((r) => r.step === "brief");
    expect(brief?.start_failures?.[0]).toMatchObject({
      kind: "start_timeout",
      reason: "nothing happened within 180 seconds",
      waited_seconds: 180,
    });
  });

  test("when the second start fails too, the step stops and says what happened each time, what was waited and how to give it longer", async () => {
    world.hc.screens = ["Error: workspace routing discovery timed out"];
    failFirst(2, (start) => (start === 1 ? "boot_error" : "start_timeout"));
    const error = await failure(() => draft());
    expect(`${error.code}/${error.exit}`).toBe("agent_not_started/1");
    const text = error.message;
    expect(text).toContain("The brief step did not start, so bungo is not waiting for it.");
    expect(text).toContain("the claude agent did not start, and bungo started it once more");
    expect(text).toContain(
      "start 1 (terminal t1): boot error: the program ended before it produced anything (exited, exit 1)",
    );
    expect(text).toContain(
      "start 2 (terminal t2): start timeout: nothing happened within 180 seconds. The agent showed no sign of work within the start timeout of 3 minutes.",
    );
    expect(text).toContain("    | Error: workspace routing discovery timed out");
    expect(text).toContain("Start timeout in force: 3 minutes (built-in default).");
    expect(text).toContain("for this run:        bungo draft ... --start-timeout <seconds>");
    expect(text).toContain(
      `bungo story limits --story ${QUICK} --start-timeout <seconds> --decided-by person`,
    );
    expect(text).toContain('"timeouts": {"start_seconds": <seconds>} in a rules layer');
    expect(world.hc.killed).toEqual(["t1", "t2"]);
    const [run] = runsOf();
    expect(run?.state).toBe("failed");
    expect(run?.start_failures?.map((f) => f.kind)).toEqual(["boot_error", "start_timeout"]);
    // Nothing is stuck: the next draft starts a new attempt, and it works.
    draftAgent(world);
    expect((await draft()).exit).toBe(0);
  });

  test("a terminal that could not be ended is never started again: two agents never share a run", async () => {
    world.hc.screens = ["booting ..."];
    failFirst(1, () => "start_timeout");
    // hc answers every kill with unavailable, more often than bungo asks again.
    world.hc.unavailable.kill = 100;
    const error = await failure(() => draft());
    expect(`${error.code}/${error.exit}`).toBe("agent_not_started/1");
    // One terminal only: the first may still be running, so no second agent was started.
    expect(world.hc.terminals).toHaveLength(1);
    expect(world.hc.killed).toEqual([]);
    expect(error.message).toContain(
      "its terminal t1 could not be ended (unavailable — terminal is unavailable) and may still be running: end it with `hc kill t1`",
    );
    expect(error.message).toContain(
      "bungo did not start it again, so that two agents never work in one run dir",
    );
    expect(error.message).not.toContain("t1 was ended");
    // The message itself names the live terminal and how to give the next start longer.
    expect(error.message).toContain(
      "Terminal t1 could not be ended and may still be running. End it first: hc kill t1",
    );
    expect(error.message).toContain("Start timeout in force: 3 minutes (built-in default).");
    expect(error.message).toContain(
      "for this run:        bungo draft ... --start-timeout <seconds>",
    );
    const [run] = runsOf();
    expect(run?.state).toBe("failed");
    expect(run?.start_failures).toHaveLength(1);
    expect(run?.start_not_retried).toContain("did not start it again");
    expect(run?.left_running).toBe("t1");
  });

  test("when the second start's terminal cannot be ended, the two-start message says so", async () => {
    world.hc.screens = ["booting ..."];
    failFirst(2, () => "start_timeout");
    const play = world.hc.onRun;
    let starts = 0;
    world.hc.onRun = (params, terminal) => {
      starts += 1;
      // From the second start on, hc refuses every kill.
      if (starts === 2) world.hc.unavailable.kill = 100;
      return play?.(params, terminal);
    };
    const error = await failure(() => draft());
    expect(error.code).toBe("agent_not_started");
    expect(error.message).toContain("bungo started it once more; that did not start either.");
    expect(error.message).toContain(
      "Terminal t2 could not be ended and may still be running. End it first: hc kill t2",
    );
    expect(world.hc.terminals).toHaveLength(2);
  });

  test("a program that already exited is started again even when hc refuses the kill: nothing of it is running", async () => {
    world.hc.screens = ["Error: workspace routing discovery timed out"];
    failFirst(1, () => "boot_error");
    world.hc.unavailable.kill = 100;
    const result = await draft();
    expect(result.exit).toBe(0);
    const brief = runsOf().find((r) => r.step === "brief");
    expect(brief?.state).toBe("adopted");
    expect(brief?.start_failures?.map((f) => f.kind)).toEqual(["boot_error"]);
    const notes = brief?.history.map((h) => h.note).join("\n") ?? "";
    expect(notes).toContain(
      "its program had already ended; hc did not close its terminal t1 (unavailable — terminal is unavailable); starting it once more",
    );
    expect(notes).not.toContain("may still be running");
    expect(brief?.start_not_retried).toBeUndefined();
  });

  test("a first start that left files in the candidate dir is not started again over them", async () => {
    world.hc.screens = ["booting ..."];
    failFirst(1, () => "start_timeout");
    // The first agent writes a file just as bungo gives up on it.
    const kill = world.hc.kill.bind(world.hc);
    world.hc.kill = (address: string) => {
      const run = runsOf()[0];
      if (run) {
        const dir = path.join(run.run_dir, ...run.candidate_dir.split("/"));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "brief.json"), "{}");
      }
      return kill(address);
    };
    const error = await failure(() => draft());
    expect(error.code).toBe("agent_not_started");
    expect(world.hc.terminals).toHaveLength(1);
    expect(error.message).toContain("its terminal t1 was ended");
    expect(error.message).toContain(
      "bungo did not start it again, because its candidate dir already holds brief.json, so that two agents never write one candidate dir",
    );
  });

  test("a dialog that asks a person is not started again: it would only come back", async () => {
    world.hc.startStatus = null;
    world.hc.screens = ["Do you trust the files in this folder?\n> 1. Yes, proceed\n  2. No"];
    const error = await failure(() => draft());
    expect(error.code).toBe("agent_trust_prompt");
    expect(world.hc.terminals).toHaveLength(1);
  });
});

describe("the start timeout and the wait cap are the project's and the story's to set (D-60)", () => {
  test("the rules layers set them, per key, the latest layer winning; the run records them and they are honoured", async () => {
    editShared(world, (layer) => {
      layer["timeouts"] = { start_seconds: 12, wait_seconds: 900 };
    });
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["timeouts"] = { wait_seconds: 40 };
    });
    // The agent starts, then works on and never hands in a result.
    world.hc.onRun = () => undefined;
    const error = await failure(() => draft());
    expect(error.code).toBe("still_working");
    expect(error.message).toContain(
      "is still working after 40 seconds, the wait cap (rules layer story:quick-story (timeouts.wait_seconds))",
    );
    expect(error.message).toContain(
      `To wait longer: --wait-timeout <seconds> on bungo draft for one run; for this story, bungo story limits --story ${QUICK} --wait-timeout <seconds>`,
    );
    const [run] = runsOf();
    expect(run?.limits).toEqual({
      start_seconds: 12,
      wait_seconds: 40,
      from: {
        start: "rules layer shared:shared (timeouts.start_seconds)",
        wait: "rules layer story:quick-story (timeouts.wait_seconds)",
      },
    });
    // The start timeout of the shared layer is the one an agent that never starts gets.
    world.hc.startStatus = null;
    world.hc.screens = ["booting ..."];
    world.hc.onRun = () => undefined;
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["topic"] = "Another topic, so the brief starts again";
    });
    const slow = await failure(() => draft());
    expect(slow.message).toContain("nothing happened within 12 seconds");
    expect(slow.message).toContain(
      "Start timeout in force: 12 seconds (rules layer shared:shared (timeouts.start_seconds)).",
    );
  });

  test("a flag for one run comes before the layers; the assembly shows what is in force and where it comes from", async () => {
    editShared(world, (layer) => {
      layer["timeouts"] = { start_seconds: 12 };
    });
    const dry = await cmdDraft(world.deps, world.root, QUICK, {
      dryRun: true,
      waitTimeout: 3300,
    });
    expect(dry.text.join("\n")).toContain(
      "  timeouts:    start 12 seconds (rules layer shared:shared (timeouts.start_seconds)), wait 55 minutes (--wait-timeout for this run)",
    );
    world.hc.startStatus = null;
    world.hc.screens = ["booting ..."];
    world.hc.onRun = () => undefined;
    const error = await failure(() => draft({ startTimeout: 9 }));
    expect(error.message).toContain("nothing happened within 9 seconds");
    expect(error.message).toContain(
      "Start timeout in force: 9 seconds (--start-timeout for this run).",
    );
  });

  test("a layer with a timeout that is not a whole number of seconds, or another key, is refused", async () => {
    editShared(world, (layer) => {
      layer["timeouts"] = { start_seconds: 1.5 };
    });
    expect((await failure(() => draft())).code).toBe("invalid_layer");
    editShared(world, (layer) => {
      layer["timeouts"] = { start_minutes: 3 };
    });
    const error = await failure(() => draft());
    expect(error.message).toContain(
      "timeouts: takes start_seconds and wait_seconds, either or both, each a whole number of seconds of at least 1",
    );
  });
});

describe("a boot screen that redraws, then ends with nothing written, is a failed start (D-60)", () => {
  /** The first `failing` starts redraw their boot screen, then the program exits with an error. */
  function redrawThenExit(failing: number): void {
    draftAgent(world);
    const play = world.hc.onRun;
    let starts = 0;
    world.hc.onRun = (params, terminal) => {
      starts += 1;
      if (starts > failing) return play?.(params, terminal);
      terminal.status = null;
      // Its screen changes enough to look started (three looks); at the next
      // look, once bungo waits for its result, the program has exited.
      let looks = 0;
      const get = world.hc.get.bind(world.hc);
      world.hc.get = (address: string) => {
        if (address === terminal.address) {
          looks += 1;
          if (looks === 4) {
            terminal.state = "exited";
            terminal.exit_code = 1;
          }
        }
        return get(address);
      };
    };
    world.hc.screens = [
      "booting .",
      "booting ..",
      "booting ...",
      "Error: could not load the profile",
    ];
  }

  test("it is started once more, and the round is written", async () => {
    redrawThenExit(1);
    const result = await draft();
    expect(result.exit).toBe(0);
    const brief = runsOf().find((r) => r.step === "brief");
    expect(brief?.state).toBe("adopted");
    expect(brief?.start_failures).toHaveLength(1);
    expect(brief?.start_failures?.[0]).toMatchObject({ terminal: "t1", kind: "boot_error" });
    expect(brief?.start_failures?.[0]?.reason).toBe(
      "the program ended before it produced anything (exited, exit 1), after its screen had changed",
    );
    const ofBrief = world.hc.terminals.filter((t) => t.labels["bungo_run"] === brief?.run_id);
    expect(ofBrief.map((t) => t.labels["bungo_start"])).toEqual([undefined, "2"]);
    expect(world.progress.join("\n")).toContain("starting it once more");
  });

  test("its history never says a program that exited may still be running, when hc refuses the kill", async () => {
    redrawThenExit(1);
    world.hc.unavailable.kill = 100;
    expect((await draft()).exit).toBe(0);
    const brief = runsOf().find((r) => r.step === "brief");
    const notes = brief?.history.map((h) => h.note).join("\n") ?? "";
    expect(notes).toContain("its program had already ended; hc did not close its terminal t1");
    expect(notes).not.toContain("may still be running");
  });

  test("when the second start does the same, it stops with both boot errors, never a third start", async () => {
    redrawThenExit(2);
    const error = await failure(() => draft());
    expect(`${error.code}/${error.exit}`).toBe("agent_not_started/1");
    expect(error.message).toContain(
      "the claude agent did not start, and bungo started it once more; that did not start either.",
    );
    expect(error.message).toContain(
      "start 1 (terminal t1): boot error: the program ended before it produced anything (exited, exit 1), after its screen had changed",
    );
    expect(error.message).toContain("start 2 (terminal t2): boot error:");
    expect(world.hc.terminals).toHaveLength(2);
    expect(runsOf()[0]?.state).toBe("failed");
  });
});

describe("work that belongs to no story (D-60)", () => {
  test("a setup run honours the shared layer's timeouts, and names only the remedies that apply to it", async () => {
    editShared(world, (layer) => {
      layer["timeouts"] = { start_seconds: 7 };
    });
    world.hc.screens = ["booting ..."];
    world.hc.onRun = (_params, terminal) => {
      terminal.status = null; // Every start sits on its boot screen.
    };
    const result = await cmdSetup(world.deps, world.root, "assist", { task: "samples" });
    expect(result.exit).toBe(3);
    expect(result.data["run_state"]).toBe("failed");
    const text = result.text.join("\n");
    expect(text).toContain(
      "start 1 (terminal t1): start timeout: nothing happened within 7 seconds",
    );
    expect(text).toContain(
      "start 2 (terminal t2): start timeout: nothing happened within 7 seconds",
    );
    expect(text).toContain(
      "Start timeout in force: 7 seconds (rules layer shared:shared (timeouts.start_seconds)).",
    );
    expect(text).toContain(
      '"timeouts": {"start_seconds": <seconds>} in story-rules/layers/shared.json',
    );
    expect(text).toContain('"hc": {"start_timeout_seconds": <seconds>}');
    // No story and no per-run flag: neither is offered.
    expect(text).not.toContain("bungo story limits");
    expect(text).not.toContain("--story");
    expect(text).not.toContain("bungo draft");
  });
});
