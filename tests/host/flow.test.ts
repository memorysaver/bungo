import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { TERMINAL_NAME } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdGoal,
  cmdLock,
  cmdNext,
  cmdRun,
  cmdStatus,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { loadRun } from "../../src/host/runs.ts";
import {
  advance,
  candidateDir,
  dispatchAndCollect,
  GOAL_ANSWERS,
  GOAL_WORDS,
  makeWorld,
  nextStep,
  playAgent,
  readStory,
  resultFor,
  slipped,
  STORY,
  type World,
  writeCandidate,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

async function rejects(
  promise: Promise<unknown> | (() => unknown),
  code: string,
  exit: number,
): Promise<BungoError> {
  try {
    await (typeof promise === "function" ? promise() : promise);
  } catch (error) {
    expect(error).toBeInstanceOf(BungoError);
    const bungo = error as BungoError;
    expect(bungo.code).toBe(code);
    expect(bungo.exit).toBe(exit);
    return bungo;
  }
  throw new Error(`expected ${code}`);
}

async function start(): Promise<string> {
  const step = nextStep(world);
  if (step.kind !== "dispatch") throw new Error("not a dispatch step");
  const result = await cmdRun(world.deps, world.root, step.stage, STORY, {
    with: [],
    dryRun: false,
  });
  return result.data["run_id"] as string;
}

const revision = (): number => readStory(world).revision;

describe("next is a pure preview", () => {
  test("reports the first role and its composed skills without contacting hc or writing", () => {
    const before = fs.readdirSync(path.join(world.root, ".bungo"));
    const result = cmdNext(world.deps, world.root, STORY);
    expect(result.exit).toBe(0);
    expect(result.data["stage"]).toBe("topic");
    expect(result.data["next_action"]).toMatchObject({
      kind: "dispatch",
      stage: "topic",
      role: "researcher",
      round: 1,
      attempt: 1,
    });
    const skills = (result.data["skills"] as { id: string; axis: string }[]).map(
      (s) => `${s.axis}:${s.id}`,
    );
    expect(skills).toEqual([
      "principles:house/fact-floor",
      "principles:house/reader-first",
      "route:house/research-basics",
    ]);
    expect(result.data["lock"]).toMatchObject({ status: "ok" });
    expect(world.hc.calls).toEqual([]);
    expect(fs.readdirSync(path.join(world.root, ".bungo"))).toEqual(before);
  });

  test("a dry run builds the packet but starts nothing and writes nothing", async () => {
    const result = await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true });
    expect(result.exit).toBe(0);
    expect(result.data["argv"]).toEqual(
      expect.arrayContaining(["codex", "--no-daemon", "-m", "example-research-model"]),
    );
    expect(world.hc.calls).toEqual([]);
    expect(fs.existsSync(path.join(world.root, ".bungo", "runs"))).toBe(false);
    expect(fs.existsSync(world.runsRoot)).toBe(false);
  });
});

describe("run returns at once and can be picked up again", () => {
  test("run saves its intent, dispatches, and exits 3 with a run id", async () => {
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    expect(result.exit).toBe(3);
    expect(result.data).toMatchObject({ run_state: "dispatched", next_action: "collect" });
    const run = loadRun(openProject(world.root), result.data["run_id"] as string);
    // Dispatched twice in the history: once when hc gave it a terminal, once
    // when the host saw the agent at work.
    expect(run.history.map((h) => h.state)).toEqual(["prepared", "dispatched", "dispatched"]);
    expect(run.history.at(-1)?.note).toContain("the agent started");
    expect(run.terminal.address).toBe("t1");
    expect(run.terminal.started_by).toBe("status");
    const params = world.hc.terminals[0]?.params;
    expect(params?.cwd).toBe(run.run_dir);
    expect(params?.name).toMatch(/^b-topic-researcher-[0-9a-f]{8}-r1a1$/);
    expect(params?.name).toMatch(TERMINAL_NAME);
    expect(params?.labels).toMatchObject({
      bungo_stage: "topic",
      bungo_role: "researcher",
      bungo_attempt: `${run.run_id}.r1.a1`,
    });
    expect(params?.env).toMatchObject({ BUNGO_RUN_ID: run.run_id, HC_SOCKET: "" });
  });

  test("next reports the run as in flight; running the stage again does not start a second one", async () => {
    const runId = await start();
    expect(nextStep(world)).toMatchObject({ kind: "wait", run_id: runId, state: "dispatched" });
    await rejects(
      cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      "not_next",
      3,
    );
    expect(world.hc.terminals).toHaveLength(1);
  });

  test("collect says still working until the result for this attempt exists, and is repeatable", async () => {
    const runId = await start();
    const early = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(early.exit).toBe(3);
    expect(early.data["run_state"]).toBe("dispatched");
    playAgent(world, runId);
    world.hc.finishAll();
    const done = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(done.exit).toBe(0);
    expect(done.data["run_state"]).toBe("held");
    const again = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(again.exit).toBe(0);
    expect(cmdStatus(world.deps, world.root, { story: STORY }).data["runs"]).toHaveLength(1);
  });

  test("a dropped connection while starting is 'delivery uncertain'; collect reconciles by label instead of restarting", async () => {
    world.hc.failRun = "drop";
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = result.data["run_id"] as string;
    expect(result.data["run_state"]).toBe("delivery_uncertain");
    world.hc.failRun = null;
    await rejects(
      cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      "not_next",
      3,
    );
    playAgent(world, runId);
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(0);
    expect(loadRun(openProject(world.root), runId).terminal.address).toBe("t1");
    expect(world.hc.terminals).toHaveLength(1);
  });

  test("when the terminal never started, collect marks the run failed and the next attempt is numbered", async () => {
    world.hc.failRun = "drop-before";
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    world.hc.failRun = null;
    const collected = await cmdCollect(world.deps, world.root, result.data["run_id"] as string, {
      offline: false,
    });
    expect(collected.exit).toBe(1);
    expect(collected.data["run_state"]).toBe("failed");
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      round: 1,
      attempt: 2,
      reason: "retry_after_failure",
    });
  });

  test("when hc refuses, nothing is left in flight", async () => {
    world.hc.failRun = "refuse";
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    expect(result.data["run_state"]).toBe("failed");
  });

  test("when hc is unreachable at collect, the state is left alone", async () => {
    const runId = await start();
    world.hc.failConnect = true;
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(3);
    expect(loadRun(openProject(world.root), runId).state).toBe("dispatched");
  });

  test("a core older than the minimum is not refused: the run starts, records hc's version and a warning that says to run hc update", async () => {
    world.hc.version = "0.1.21";
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = result.data["run_id"] as string;
    expect(result.data["run_state"]).toBe("dispatched");
    expect(world.hc.terminals).toHaveLength(1);
    const run = loadRun(openProject(world.root), runId);
    expect(run.hc).toEqual({ version: "0.1.21", core_id: "fake-core" });
    const warning = run.warnings.find((w) => w.startsWith("hc 0.1.21 is older than 0.1.23"));
    expect(warning).toContain("`hc update`");
    expect(result.data["warnings"]).toContain(warning);
    expect(result.text.join("\n")).toContain("Warning: hc 0.1.21 is older than 0.1.23");
  });

  test.each(["0.1.23", "v0.1.24", "0.2.0", "unknown", ""])(
    "a core reporting %j starts with no hc warning, and its version is recorded as it was said",
    async (version) => {
      world.hc.version = version;
      const result = await cmdRun(world.deps, world.root, "topic", STORY, {
        with: [],
        dryRun: false,
      });
      expect(result.data["run_state"]).toBe("dispatched");
      const run = loadRun(openProject(world.root), result.data["run_id"] as string);
      expect(run.hc?.version).toBe(version);
      expect(run.warnings.some((w) => w.startsWith("hc "))).toBe(false);
    },
  );

  test("hc answers the start with an error although the terminal started: the host finds it by label and starts nothing again", async () => {
    world.hc.failRun = "refuse-started";
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = result.data["run_id"] as string;
    expect(result.data["run_state"]).toBe("dispatched");
    expect(world.hc.terminals).toHaveLength(1);
    expect(world.hc.calls.filter((c) => c === "terminal.run")).toHaveLength(1);
    const run = loadRun(openProject(world.root), runId);
    expect(run.terminal.address).toBe("t1");
    expect(run.history.map((h) => h.note).join("\n")).toContain(
      "hc answered the start with internal (could not save the registry), but lists terminal t1 for this attempt (live)",
    );
    world.hc.failRun = null;
    playAgent(world, runId);
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(0);
  });

  test("hc refuses the start and lists no terminal for it: failed, and the note says hc was asked", async () => {
    world.hc.failRun = "refuse";
    world.hc.unavailable.list = 1;
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    expect(result.data["run_state"]).toBe("failed");
    expect(world.hc.calls.filter((c) => c === "terminal.list")).toHaveLength(2);
    const run = loadRun(openProject(world.root), result.data["run_id"] as string);
    expect(run.history.at(-1)?.note).toContain(
      "hc lists no terminal for this attempt; nothing was started",
    );
  });

  test("hc refuses the start and its terminals cannot be listed: delivery uncertain, reconciled later and never re-sent", async () => {
    world.hc.failRun = "refuse-started";
    world.hc.failList = true;
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = result.data["run_id"] as string;
    expect(result.data["run_state"]).toBe("delivery_uncertain");
    world.hc.failRun = null;
    world.hc.failList = false;
    world.hc.unavailable.list = 2;
    playAgent(world, runId);
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(0);
    expect(loadRun(openProject(world.root), runId).terminal.address).toBe("t1");
    expect(world.hc.terminals).toHaveLength(1);
  });

  test("an hc without the needed methods is refused before anything starts", async () => {
    world.hc.methods = ["hello"];
    await rejects(
      cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      "hc_capability",
      3,
    );
    expect(world.hc.terminals).toHaveLength(0);
  });
});

describe("write boundary is enforced by the host", () => {
  async function collectWith(tamper: (dir: string, runId: string) => void): Promise<string[]> {
    const runId = await start();
    playAgent(world, runId);
    tamper(candidateDir(world, runId), runId);
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(1);
    expect(result.data["run_state"]).toBe("invalid");
    return result.data["problems"] as string[];
  }

  test("a symlink in the candidate dir is rejected and never followed", async () => {
    const ledger = path.join(world.root, "story-ledger", "stories", `${STORY}.json`);
    const problems = await collectWith((dir) => fs.symlinkSync(ledger, path.join(dir, "notes.md")));
    expect(problems.join("\n")).toContain('"notes.md" is a symlink');
  });

  test("an unexpected file is rejected", async () => {
    const problems = await collectWith((dir) =>
      fs.writeFileSync(path.join(dir, "approved.json"), "{}"),
    );
    expect(problems).toContain('unexpected file "approved.json"');
  });

  test("a subdirectory is rejected", async () => {
    const problems = await collectWith((dir) => fs.mkdirSync(path.join(dir, "extra")));
    expect(problems).toContain('unexpected directory "extra"');
  });

  test("a hard link to a file outside is rejected", async () => {
    const outside = path.join(world.root, "story-rules", "layers", "shared.json");
    const problems = await collectWith((dir) => fs.linkSync(outside, path.join(dir, "notes.md")));
    expect(problems.join("\n")).toContain("more than one hard link");
  });

  test("an artifact path that escapes the candidate dir is rejected", async () => {
    const problems = await collectWith((_dir, runId) => {
      const run = loadRun(openProject(world.root), runId);
      writeCandidate(
        world,
        runId,
        "result.json",
        resultFor(run, ["../../packet/work-packet.json"]),
      );
    });
    expect(problems.join("\n")).toContain("escapes the candidate dir");
  });

  test("a missing required file is rejected", async () => {
    const problems = await collectWith((dir) => fs.rmSync(path.join(dir, "research.json")));
    expect(problems).toContain('missing required file "research.json"');
  });

  test("a worker editing the ledger directly is detected at collect", async () => {
    const problems = await collectWith(() => {
      const file = path.join(world.root, "story-ledger", "stories", `${STORY}.json`);
      const story = JSON.parse(fs.readFileSync(file, "utf8")) as { records: unknown[] };
      story.records.push({
        type: "approval",
        gate: "topic-go",
        stage: "topic",
        verbatim: "approved",
        source: { kind: "human" },
      });
      fs.writeFileSync(file, JSON.stringify(story));
    });
    expect(problems.join("\n")).toContain("ledger file changed while this run was in flight");
  });

  test("the agent's cwd is outside the project and holds only the packet and its candidate dir", async () => {
    const runId = await start();
    const run = loadRun(openProject(world.root), runId);
    expect(path.relative(world.root, run.run_dir).startsWith("..")).toBe(true);
    expect(fs.readdirSync(run.run_dir).sort()).toEqual(["attempts", "packet"]);
    expect(
      fs.existsSync(
        path.join(run.run_dir, "packet", "skills", "house", "research-basics", "SKILL.md"),
      ),
    ).toBe(true);
  });

  test("host-only commands refuse to run inside a worker's environment", async () => {
    const runId = await dispatchAndCollect(world);
    const inside = { ...world.deps, env: { BUNGO_RUN_ID: runId } };
    await rejects(() => cmdAdopt(inside, world.root, runId, revision()), "host_only", 3);
    await rejects(() => cmdLock(inside, world.root, { check: false }), "host_only", 3);
    await rejects(cmdGoal(inside, world.root, STORY, "copy"), "host_only", 3);
    await rejects(
      cmdRun(inside, world.root, "topic", STORY, { with: [], dryRun: false }),
      "host_only",
      3,
    );
  });
});

describe("result identity: the host binds a result to the attempt it dispatched", () => {
  async function collectResult(overrides: Record<string, unknown>): Promise<string[]> {
    const runId = await start();
    playAgent(world, runId);
    const run = loadRun(openProject(world.root), runId);
    writeCandidate(world, runId, "result.json", resultFor(run, ["research.json"], overrides));
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(1);
    return result.data["problems"] as string[];
  }

  test("a result with another nonce is rejected", async () => {
    expect((await collectResult({ nonce: "f".repeat(32) })).join("\n")).toContain("nonce is");
  });
  test("a result from another round is rejected", async () => {
    expect((await collectResult({ round: 2 })).join("\n")).toContain("another round");
  });
  test("a result from another attempt is rejected", async () => {
    expect((await collectResult({ attempt: 7 })).join("\n")).toContain("another attempt");
  });
  test("a result for another run is rejected", async () => {
    expect((await collectResult({ run_id: "some-other-run" })).join("\n")).toContain("another run");
  });
  test("a result that repeats nothing the host knows is accepted", async () => {
    const runId = await start();
    playAgent(world, runId);
    expect(
      JSON.parse(fs.readFileSync(path.join(candidateDir(world, runId), "result.json"), "utf8")),
    ).toEqual({ outcome: "done", blockers: [] });
    world.hc.finishAll();
    expect((await cmdCollect(world.deps, world.root, runId, { offline: false })).exit).toBe(0);
  });

  test("a result whose digest and nonce were copied with a slip is accepted, with a note", async () => {
    const runId = await start();
    playAgent(world, runId);
    const run = loadRun(openProject(world.root), runId);
    writeCandidate(
      world,
      runId,
      "result.json",
      resultFor(run, ["research.json"], {
        package_sha256: slipped(run.package_sha256),
        nonce: run.nonce.slice(0, 29),
      }),
    );
    world.hc.finishAll();
    expect((await cmdCollect(world.deps, world.root, runId, { offline: false })).exit).toBe(0);
    expect(loadRun(openProject(world.root), runId).warnings.join("\n")).toContain(
      "slip in copying",
    );
  });

  test("a candidate dir the host did not make for the attempt is rejected", async () => {
    const runId = await start();
    playAgent(world, runId);
    const dir = candidateDir(world, runId);
    fs.renameSync(dir, `${dir}-moved`);
    fs.cpSync(`${dir}-moved`, dir, { recursive: true });
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(1);
    expect((result.data["problems"] as string[]).join("\n")).toContain(
      "the candidate dir is not the one the host made for this attempt",
    );
  });

  test("a packet the host did not dispatch is rejected", async () => {
    const runId = await start();
    playAgent(world, runId);
    const file = path.join(
      loadRun(openProject(world.root), runId).run_dir,
      "packet",
      "work-packet.json",
    );
    fs.writeFileSync(
      file,
      JSON.stringify({ ...JSON.parse(fs.readFileSync(file, "utf8")), stage: "copy" }),
    );
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(1);
    expect((result.data["problems"] as string[]).join("\n")).toContain(
      "the packet in the run dir is not the one the host dispatched",
    );
  });

  test("a result built from another packet is rejected", async () => {
    expect((await collectResult({ package_sha256: "0".repeat(64) })).join("\n")).toContain(
      "another package",
    );
  });

  test("a held run whose inputs changed cannot be adopted", async () => {
    await advance(world, (s) => s.kind === "adopt" && s.role === "researcher");
    const step = nextStep(world);
    if (step.kind !== "adopt") throw new Error("expected adopt");
    // The skill the researcher was given changes and is re-locked after the run.
    fs.appendFileSync(
      path.join(world.root, "story-rules", "skills", "research-basics", "SKILL.md"),
      "\nOne more line.\n",
    );
    cmdLock(world.deps, world.root, { check: false });
    await rejects(() => cmdAdopt(world.deps, world.root, step.run_id, revision()), "stale_run", 4);
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      reason: "inputs_changed",
    });
  });

  test("adopt needs the current revision", async () => {
    await advance(world, (s) => s.kind === "adopt");
    const step = nextStep(world);
    if (step.kind !== "adopt") throw new Error("expected adopt");
    await rejects(
      () => cmdAdopt(world.deps, world.root, step.run_id, revision() + 5),
      "revision_conflict",
      4,
    );
    await rejects(
      () => cmdAdopt(world.deps, world.root, step.run_id, undefined),
      "expect_required",
      2,
    );
  });
});

describe("independent review is a gate in core", () => {
  test("content cannot be adopted before a separate reviewer run passes exactly that candidate", async () => {
    const researcher = await dispatchAndCollect(world);
    const problems = (
      await rejects(
        () => cmdAdopt(world.deps, world.root, researcher, revision()),
        "gates_unmet",
        3,
      )
    ).details as string[];
    expect(problems.join("\n")).toContain("independent-review");
    expect(readStory(world).records).toHaveLength(0);
  });

  test("a review file written by the author into its own candidate dir does not count", async () => {
    const runId = await start();
    playAgent(world, runId);
    fs.writeFileSync(
      path.join(candidateDir(world, runId), "review.json"),
      JSON.stringify({ schema: "bungo-review/v1", verdict: "pass" }),
    );
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.data["problems"]).toContain('unexpected file "review.json"');
  });

  test("a failing review sends the work back for a new round; the pass then covers the new bytes only", async () => {
    await dispatchAndCollect(world, { text: "first research" });
    await dispatchAndCollect(world);
    const review = await dispatchAndCollect(world, { verdict: "fail" });
    cmdAdopt(world.deps, world.root, review, revision());
    expect(readStory(world).records.at(-1)).toMatchObject({ type: "review", verdict: "fail" });
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      round: 2,
      reason: "revision_after_review",
    });
    await dispatchAndCollect(world, { text: "second research" });
    // The trend check was built on the old research, so it is redone too.
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      role: "trend-checker",
      reason: "inputs_changed",
    });
  });

  test("a review that names other bytes than it was given is rejected", async () => {
    await dispatchAndCollect(world);
    await dispatchAndCollect(world);
    const runId = await start();
    playAgent(world, runId);
    const file = path.join(candidateDir(world, runId), "review.json");
    const doc = JSON.parse(fs.readFileSync(file, "utf8")) as { reviewed: unknown[] };
    // The reviewer need not name what it reviewed; when it does, a tree it was not given is refused.
    const target = loadRun(openProject(world.root), runId).review_targets[0];
    doc.reviewed = [{ role: target?.role, tree_sha256: "0".repeat(64) }];
    fs.writeFileSync(file, JSON.stringify(doc));
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(result.exit).toBe(1);
    expect((result.data["problems"] as string[]).join("\n")).toContain(
      "a different candidate than the one it was given",
    );
  });
});

describe("human gates", () => {
  test("a draft-outline record cannot satisfy a staged gate even with its seal", async () => {
    await advance(world, (s) => s.kind === "human");
    world.human.answers.push("This topic can proceed.", "yes");
    await cmdApprove(world.deps, world.root, STORY, "topic-go");
    const story = readStory(world);
    const approval = story.records.at(-1)!;
    Object.assign(approval, {
      draft_outline: {
        round: 1,
        run_id: "invented-outline",
        tree_sha256: approval["bound_sha256"],
        decision: "approve",
      },
    });
    fs.writeFileSync(
      path.join(world.root, "story-ledger", "stories", `${STORY}.json`),
      JSON.stringify(story),
    );
    expect(nextStep(world)).toMatchObject({ kind: "human", stage: "topic", gate: "topic-go" });
  });

  test("a stage is not complete until a person approves; the approval is bound to what was adopted", async () => {
    const step = await advance(world, (s) => s.kind === "human");
    expect(step).toMatchObject({
      kind: "human",
      stage: "topic",
      gate: "topic-go",
      record: "approval",
    });
    world.human.answers.push("GO, this is the right topic.", "yes");
    await cmdApprove(world.deps, world.root, STORY, "topic-go");
    const record = readStory(world).records.at(-1);
    expect(record).toMatchObject({
      type: "approval",
      gate: "topic-go",
      verbatim: "GO, this is the right topic.",
      source: { kind: "human", channel: "tty" },
    });
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
  });

  test("an approval is refused when nobody is at the terminal", async () => {
    await advance(world, (s) => s.kind === "human");
    world.human.interactive = false;
    await rejects(cmdApprove(world.deps, world.root, STORY, "topic-go"), "needs_person", 3);
  });

  test("a gate that is not pending cannot be approved, and a later stage cannot be run early", async () => {
    world.human.answers.push("approve", "yes");
    await rejects(cmdApprove(world.deps, world.root, STORY, "publish-approved"), "not_next", 3);
    await rejects(
      cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: false }),
      "not_next",
      3,
    );
    expect(world.hc.calls).toEqual([]);
  });

  test("a gate added by a rules layer is required too", async () => {
    await advance(world, (s) => s.kind === "human" && s.stage === "outline");
    world.human.answers.push("Approved.", "yes");
    await cmdApprove(world.deps, world.root, STORY, "outline-approved");
    expect(nextStep(world)).toMatchObject({
      kind: "human",
      stage: "outline",
      gate: "format-chosen",
    });
  });
});

describe("copy stage: goal first, then research, draft, review, recommendation, confirmation", () => {
  const atCopy = (): Promise<unknown> => advance(world, (s) => "stage" in s && s.stage === "copy");

  test("run copy stops and asks for the goal before any packet is dispatched", async () => {
    await atCopy();
    const terminals = world.hc.terminals.length;
    const error = await rejects(
      cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: false }),
      "not_next",
      3,
    );
    expect(error.message).toContain("Who is this piece for?");
    expect(error.details).toMatchObject({
      next_action: { kind: "human", gate: "goal-confirmed", record: "goal" },
    });
    expect(world.hc.terminals).toHaveLength(terminals);
  });

  test("the goal is recorded verbatim from a person, and only from a person", async () => {
    await atCopy();
    world.human.interactive = false;
    await rejects(cmdGoal(world.deps, world.root, STORY, "copy"), "needs_person", 3);
    world.human.interactive = true;
    world.human.answers.push(...GOAL_ANSWERS);
    await cmdGoal(world.deps, world.root, STORY, "copy");
    expect(readStory(world).records.at(-1)).toMatchObject({
      type: "goal",
      stage: "copy",
      answers: {
        audience: GOAL_WORDS[0],
        desired_action: GOAL_WORDS[1],
        takeaway: GOAL_WORDS[2],
      },
      source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
    });
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "copy", role: "researcher" });
  });

  test("a goal record without a human source does not satisfy the gate", async () => {
    await atCopy();
    const file = path.join(world.root, "story-ledger", "stories", `${STORY}.json`);
    const story = JSON.parse(fs.readFileSync(file, "utf8")) as { records: unknown[] };
    story.records.push({
      type: "goal",
      id: "goal-x",
      stage: "copy",
      answers: { audience: "a", desired_action: "b", takeaway: "c" },
      source: { kind: "agent" },
    });
    fs.writeFileSync(file, JSON.stringify(story));
    expect(nextStep(world)).toMatchObject({ kind: "human", gate: "goal-confirmed" });
  });

  test("the full order holds, and the writer's packet carries the goal in the person's words", async () => {
    await atCopy();
    const order: string[] = [];
    const last = await advance(world, (s) => {
      if (s.kind === "dispatch" && s.stage === "copy") order.push(s.role);
      if (s.kind === "human" && s.stage === "copy") order.push(s.gate);
      return s.kind === "human" && s.gate === "recommendation-confirmed";
    });
    expect([...new Set(order)]).toEqual([
      "goal-confirmed",
      "researcher",
      "writer",
      "reviewer",
      "recommender",
      "recommendation-confirmed",
    ]);
    expect(last).toMatchObject({ kind: "human", gate: "recommendation-confirmed" });

    const writer = (
      cmdStatus(world.deps, world.root, { story: STORY }).data["runs"] as {
        run_id: string;
        stage: string;
        role: string;
      }[]
    ).find((r) => r.stage === "copy" && r.role === "writer");
    const run = loadRun(openProject(world.root), writer?.run_id as string);
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    for (const answer of GOAL_WORDS) expect(prompt).toContain(answer);
    expect(prompt).toContain("There are no fixed copy or hook types");
    expect(run.skills.filter((s) => s.why === "selected").map((s) => `${s.axis}:${s.id}`)).toEqual([
      "principles:house/fact-floor",
      "principles:house/reader-first",
      "route:house/copy-draft",
      "style:house/voice-demo",
    ]);
    expect(run.argv[0]).toBe("agy");

    world.human.answers.push("Use the default, but make the last line shorter.", "yes");
    await cmdApprove(world.deps, world.root, STORY, "recommendation-confirmed");
    expect(world.human.said.join("\n")).toContain("Default closing line");
    expect(readStory(world).records.at(-1)).toMatchObject({
      type: "approval",
      gate: "recommendation-confirmed",
      verbatim: "Use the default, but make the last line shorter.",
    });
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "script", role: "writer" });
  });

  test("a recommendation without sources, or with a fixed hook type, is rejected", async () => {
    await atCopy();
    await advance(world, (s) => s.kind === "dispatch" && s.role === "recommender");
    const runId = await start();
    playAgent(world, runId);
    const file = path.join(candidateDir(world, runId), "recommendations.json");
    const doc = JSON.parse(fs.readFileSync(file, "utf8")) as { items: Record<string, unknown>[] };
    const item = doc.items[0] as Record<string, unknown>;
    delete item["sources"];
    item["alternatives"] = [];
    item["hook_type"] = "curiosity-gap";
    fs.writeFileSync(file, JSON.stringify(doc));
    world.hc.finishAll();
    const result = await cmdCollect(world.deps, world.root, runId, { offline: false });
    const problems = (result.data["problems"] as string[]).join("\n");
    expect(problems).toContain("needs sources, or no_data_reason");
    expect(problems).toContain("needs one or two alternatives");
    expect(problems).toContain("fixed copy and hook types are abolished");
  });

  test("changing the goal makes copy work built on the old goal stale", async () => {
    await atCopy();
    await advance(world, (s) => s.kind === "dispatch" && s.role === "writer");
    world.human.answers.push(
      "A different audience",
      "A different action",
      "A different takeaway",
      "y",
    );
    await cmdGoal(world.deps, world.root, STORY, "copy");
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "copy",
      role: "researcher",
      reason: "inputs_changed",
    });
  });
});

describe("evidence and the record of what was loaded", () => {
  test("adoption copies the verified candidate into the roadmap with a manifest, without absolute paths", async () => {
    fs.mkdirSync(path.join(world.home, ".codex", "skills", "stray"), { recursive: true });
    fs.writeFileSync(path.join(world.home, ".codex", "skills", "stray", "SKILL.md"), "# stray\n");
    await advance(world, (s) => s.kind === "human");
    const adoption = readStory(world).records.find((r) => r["type"] === "adoption") as {
      evidence: string;
      run_id: string;
    };
    const dir = path.join(world.root, ...adoption.evidence.split("/"));
    expect(fs.existsSync(path.join(dir, "candidate", "research.json"))).toBe(true);
    const text = fs.readFileSync(path.join(dir, "manifest.json"), "utf8");
    expect(text).not.toContain(world.root);
    expect(text).not.toContain(world.runsRoot);
    const manifest = JSON.parse(text) as {
      skills_selected_by_bungo: { id: string; why: string }[];
      visible_in_environment: { scope: string; path: string }[];
    };
    expect(manifest.skills_selected_by_bungo.map((s) => s.id)).toContain("house/research-basics");
    expect(manifest.visible_in_environment).toEqual([
      expect.objectContaining({ scope: "home", path: "~/.codex/skills", kind: "dir", files: 1 }),
    ]);
  });

  test("a run dir where the agent would discover instructions on its own is refused", async () => {
    fs.mkdirSync(world.runsRoot, { recursive: true });
    fs.writeFileSync(path.join(world.runsRoot, "AGENTS.md"), "# other rules\n");
    await rejects(
      cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      "run_dir_not_isolated",
      2,
    );
    expect(world.hc.calls).toEqual([]);
  });

  test("a runs root inside the project is refused", async () => {
    fs.writeFileSync(
      path.join(world.root, ".bungo", "config.json"),
      JSON.stringify({ runs_root: ".bungo/work" }),
    );
    await rejects(
      cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: false }),
      "runs_root_in_project",
      2,
    );
  });

  test("skills referenced by a selected skill travel with it, marked as referenced, at the same relative place", async () => {
    const result = await cmdRun(world.deps, world.root, "topic", STORY, {
      with: [],
      dryRun: false,
    });
    const run = loadRun(openProject(world.root), result.data["run_id"] as string);
    expect(run.skills).toContainEqual(
      expect.objectContaining({ id: "house/research-basics", why: "selected" }),
    );
    expect(run.skills).toContainEqual(
      expect.objectContaining({ id: "house/source-notes", why: "referenced" }),
    );
    const linked = path.join(
      run.run_dir,
      "packet",
      "skills",
      "house",
      "research-basics",
      "..",
      "source-notes",
      "SKILL.md",
    );
    expect(fs.existsSync(linked)).toBe(true);
  });
});
