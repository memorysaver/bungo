import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import type { NextStep } from "../../src/core/next.ts";
import {
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdGoal,
  cmdNext,
  cmdRun,
  cmdSetup,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listRuns, loadAnyRun, loadRun, type SetupRunFile } from "../../src/host/runs.ts";
import {
  advance,
  type AgentScript,
  assistAndCollect,
  dispatchAndCollect,
  editShared,
  GOAL_ANSWERS,
  makeWorld,
  nextStep,
  playAgent,
  readStory,
  RESEARCH_REF,
  resultFor,
  standardFile,
  STORY,
  type World,
  writeCandidate,
} from "../helpers.ts";

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

async function failure(run: () => unknown): Promise<BungoError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a bungo error");
}

async function code(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const said = (): string => world.human.said.join("\n");
const revision = (): number => readStory(world).revision;
const records = (): Record<string, unknown>[] => readStory(world).records;
const copyRuns = (): number =>
  world.hc.terminals.filter((t) => t.params.labels["bungo_stage"] === "copy").length;
const dryCopy = (): Promise<CommandResult> =>
  cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true });
const atCopy = (role: string): Promise<NextStep> =>
  advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === role);

/** Dispatch the copy reviewer, let it answer as scripted, collect it and record the review. */
async function reviewCopy(script: AgentScript = {}): Promise<CommandResult> {
  const step = nextStep(world);
  if (step.kind !== "dispatch" || step.role !== "reviewer")
    throw new Error(`expected the reviewer, got ${JSON.stringify(step)}`);
  const runId = await dispatchAndCollect(world, script);
  return cmdAdopt(world.deps, world.root, runId, revision());
}

/** Adopt whatever passed and stop at the next thing that is not an adoption. */
const settle = (): Promise<NextStep> => advance(world, (s) => s.kind !== "adopt");

describe("the scoring standard is read from the project; there is no default", () => {
  test("without a standard no copy work is started, and the error points to the recommend flow", async () => {
    fs.rmSync(standardFile(world));
    // Stages that are not scored do not need one.
    const step = await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy");
    expect(step).toMatchObject({ kind: "dispatch", stage: "copy", role: "researcher" });

    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["standard"]).toBeNull();
    expect((next.data["warnings"] as string[]).join("\n")).toContain(
      "bungo has no standard of its own",
    );

    const before = world.hc.terminals.length;
    for (const dryRun of [true, false]) {
      const error = await failure(() =>
        cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun }),
      );
      expect(`${error.code}/${error.exit}`).toBe("no_standard/2");
      expect(error.message).toContain("story-rules/setup/standard.json");
      expect(error.message).toContain("the review cannot run");
      expect(error.message).toContain("bungo setup assist standard");
      expect(error.message).toContain("bungo setup assist standard-review");
      expect(error.message).toContain("bungo setup standard");
    }
    expect(world.hc.terminals).toHaveLength(before);
    expect(copyRuns()).toBe(0);
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(status.data["standard"]).toBeNull();
    expect(status.text.join("\n")).toContain("scoring standard: none");
  });

  test("a standard that is there but unusable is an error, never repaired or replaced", async () => {
    await atCopy("researcher");
    const standard = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as {
      bars: Record<string, unknown>[];
    };
    delete standard.bars[1]?.["evidence_source"];
    fs.writeFileSync(standardFile(world), JSON.stringify(standard));
    const error = await failure(() => dryCopy());
    expect(`${error.code}/${error.exit}`).toBe("invalid_standard/2");
    expect(error.message).toContain("a performance bar is judged from real data");
  });

  test("every role of the copy stage is given the project's standard, and the run records its digest", async () => {
    await atCopy("researcher");
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["standard"]).toMatchObject({
      title: "Demo standard: craft and reach",
      bars: ["craft", "reach"],
    });
    expect(next.text.join("\n")).toContain('Scoring standard: "Demo standard: craft and reach"');
    const sha = (next.data["standard"] as { sha256: string }).sha256;
    const seen: Record<string, string> = {};
    await advance(world, (s) => {
      if (s.kind === "wait" || s.kind === "human") return true;
      return false;
    });
    for (const run of listRuns(openProject(world.root), STORY)) {
      if (run.stage !== "copy") continue;
      expect(run.standard_sha256).toBe(sha);
      expect(run.inputs.map((i) => i.name)).toContain("standard");
      const given = JSON.parse(
        fs.readFileSync(path.join(run.run_dir, "packet", "inputs", "standard.json"), "utf8"),
      ) as { bars: { id: string }[] };
      expect(given.bars.map((b) => b.id)).toEqual(["craft", "reach"]);
      seen[run.role] = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    }
    expect(Object.keys(seen).sort()).toEqual(["recommender", "researcher", "reviewer", "writer"]);
    expect(seen["reviewer"]).toContain("Score the draft against every bar");
    expect(seen["reviewer"]).toContain('"scores"');
    expect(seen["writer"]).toContain(
      "An independent reviewer scores your draft against these bars",
    );
    expect(seen["researcher"]).toContain("fetch that data and record it");
    // Runs of stages that are not scored carry no standard.
    const topic = listRuns(openProject(world.root), STORY).find((r) => r.stage === "topic");
    expect(topic?.standard_sha256).toBeUndefined();
    expect(topic?.inputs.map((i) => i.name)).not.toContain("standard");
  });

  test("changing the standard makes copy work scored against the old one stale", async () => {
    await atCopy("reviewer");
    const standard = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as {
      bars: { pass: string }[];
    };
    (standard.bars[0] as { pass: string }).pass = "A stricter bar than before.";
    fs.writeFileSync(standardFile(world), JSON.stringify(standard));
    expect(nextStep(world)).toMatchObject({
      kind: "dispatch",
      stage: "copy",
      role: "researcher",
      reason: "inputs_changed",
    });
  });

  test("a review dispatched under one standard is not accepted under another", async () => {
    await atCopy("reviewer");
    const started = await cmdRun(world.deps, world.root, "copy", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = started.data["run_id"] as string;
    playAgent(world, runId);
    const standard = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as { title: string };
    standard.title = "Another standard";
    fs.writeFileSync(standardFile(world), JSON.stringify(standard));
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(1);
    expect((collected.data["problems"] as string[]).join()).toContain(
      "scoring standard changed since this review was dispatched",
    );
  });
});

describe("the review-round cap is the project's; without one a review is not dispatched", () => {
  test("a review role with no cap in any layer is refused, like a role with no route", async () => {
    editShared(world, (layer) => delete layer["review_loop"]);
    const step = await advance(world, (s) => s.kind === "dispatch" && s.role === "reviewer");
    expect(step).toMatchObject({ stage: "topic", role: "reviewer" });
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["review_loop"]).toBeNull();
    expect((next.data["warnings"] as string[]).join()).toContain("No review-round cap is set");
    const before = world.hc.terminals.length;
    for (const dryRun of [true, false]) {
      const error = await failure(() =>
        cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun }),
      );
      expect(`${error.code}/${error.exit}`).toBe("no_round_cap/2");
      expect(error.message).toContain('"review_loop": {"max_rounds": <n>}');
      expect(error.message).toContain("bungo has no number of its own");
    }
    expect(world.hc.terminals).toHaveLength(before);

    editShared(world, (layer) => {
      layer["review_loop"] = { max_rounds: 5 };
    });
    expect(cmdNext(world.deps, world.root, STORY).data["review_loop"]).toMatchObject({
      max_rounds: 5,
      from: { layer: "shared" },
    });
    expect(
      (await cmdRun(world.deps, world.root, "topic", STORY, { with: [], dryRun: true })).exit,
    ).toBe(0);
  });
});

describe("recommending a standard: an agent proposes, another reviews, the person chooses, the host writes", () => {
  const CRAFT = {
    id: "craft",
    kind: "craft",
    description: "The writing, against the level of shortlisted award work for short copy.",
    pass: "A reader stops at the first line and can repeat the point.",
  };
  const REACH = {
    id: "reach",
    kind: "performance",
    description: "The title, against same-topic videos that did well.",
    pass: "The title is as specific as the best-performing fetched titles.",
    evidence_source: "Titles and view counts of same-topic videos, fetched with a data tool.",
  };
  const CANDIDATES = [
    {
      id: "reach-first",
      title: "Reach first",
      reason: "A new channel has to be found before it is judged on craft.",
      bars: [REACH],
    },
    {
      id: "craft-and-reach",
      recommended: true,
      title: "Craft and reach",
      reason: "This audience finds pieces by search and stays for the writing.",
      bars: [CRAFT, REACH],
    },
  ];
  const proposalDoc = (candidates: unknown[] = CANDIDATES): unknown => ({
    schema: "bungo-standard-proposal/v1",
    candidates,
  });
  const reviewDoc = (run: SetupRunFile, verdict: "pass" | "fail"): unknown => ({
    schema: "bungo-review/v1",
    verdict,
    reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
      role,
      attempt_id,
      tree_sha256,
    })),
    findings:
      verdict === "fail"
        ? [{ target: "reach-first", problem: "the data source does not exist" }]
        : [],
    cards: [],
  });
  const setupRun = (runId: string): SetupRunFile =>
    loadAnyRun(openProject(world.root), runId) as SetupRunFile;
  const propose = (candidates?: unknown[], story?: string) =>
    assistAndCollect(
      world,
      "standard",
      "standard-proposal.json",
      () => proposalDoc(candidates),
      story !== undefined ? { story } : {},
    );
  const review = (verdict: "pass" | "fail") =>
    assistAndCollect(world, "standard-review", "review.json", (run) => reviewDoc(run, verdict));
  const choose = (): Promise<CommandResult> => cmdSetup(world.deps, world.root, "standard", {});
  const projectGoal = async (): Promise<void> => {
    world.human.answers.push(
      "demo channel",
      "en",
      "Solo builders",
      "Subscribe",
      "One idea to try",
      "y",
    );
    await cmdSetup(world.deps, world.root, "goal", {});
  };

  beforeEach(() => fs.rmSync(standardFile(world)));

  test("the proposal is made from a goal a person typed: the project's default, or one piece's", async () => {
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "standard" }))).toBe(
      "goal_missing/3",
    );
    const noGoal = await failure(() =>
      cmdSetup(world.deps, world.root, "assist", { task: "standard", story: STORY }),
    );
    expect(noGoal.code).toBe("goal_missing");
    expect(noGoal.message).toContain(`bungo goal --story ${STORY}`);
    expect(world.hc.calls).toEqual([]);

    // One piece's confirmed goal is enough; the project does not need a setup for this.
    world.human.answers.push(...GOAL_ANSWERS);
    await cmdGoal(world.deps, world.root, STORY, "copy");
    const dry = await cmdSetup(world.deps, world.root, "assist", {
      task: "standard",
      story: STORY,
      dryRun: true,
    });
    const packet = dry.data["packet"] as {
      role: string;
      setup_task: string;
      goal: { answers: { audience: string } };
      permissions: Record<string, unknown>;
      gates: { id: string }[];
    };
    expect(packet).toMatchObject({
      role: "researcher",
      setup_task: "standard",
      goal: { answers: { audience: GOAL_ANSWERS[0] } },
      permissions: { ledger_write: false, approval_write: false, publish: false },
      gates: [{ id: "independent-review" }],
    });
    // The researcher is the one setup role that looks things up.
    expect(dry.data["argv"]).toEqual(
      expect.arrayContaining(["codex", "-m", "example-research-model", "--search"]),
    );
    expect((await cmdSetup(world.deps, world.root, "status", {})).data["started"]).toBe(false);

    const { runId, collected } = await propose(undefined, STORY);
    expect(collected.exit).toBe(0);
    const run = setupRun(runId);
    expect(run).toMatchObject({ task: "standard", role: "researcher" });
    expect(run.context.goal).toMatchObject({
      story: STORY,
      answers: { audience: GOAL_ANSWERS[0] },
    });
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("one recommended scoring standard and one or two alternatives");
    expect(prompt).toContain(GOAL_ANSWERS[0] as string);
    expect(prompt).toContain("## The goal, in the person's own words");
    expect(prompt).toContain('{"candidates":[{"id":"<short id>","recommended":true');
    expect(prompt).not.toContain("bungo-standard-proposal/v1");
  });

  test("setup roles for the standard are routed like any other: setup.<role>, then <role>, never a default", async () => {
    await projectGoal();
    editShared(world, (layer) => {
      delete (layer["routing"] as Record<string, unknown>)["researcher"];
    });
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "standard" }))).toBe(
      "no_route/2",
    );
    expect(world.hc.calls).toEqual([]);
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["setup.researcher"] = {
        kind: "claude",
        model: "a-project-choice",
        effort: "low",
      };
    });
    const dry = await cmdSetup(world.deps, world.root, "assist", {
      task: "standard",
      dryRun: true,
    });
    expect((dry.data["argv"] as string[]).slice(0, 5)).toEqual([
      "claude",
      "--permission-mode",
      "auto",
      "--model",
      "a-project-choice",
    ]);
  });

  test("what the proposer writes is a candidate: it is checked, held, and written nowhere in the rules", async () => {
    await projectGoal();
    const one = await propose([CANDIDATES[1]]);
    expect(one.collected.exit).toBe(1);
    expect((one.collected.data["problems"] as string[]).join()).toContain(
      "one recommended standard and one or two alternatives",
    );
    const invented = await propose([
      CANDIDATES[1],
      { ...CANDIDATES[0], bars: [{ ...REACH, evidence_source: undefined }] },
    ]);
    expect((invented.collected.data["problems"] as string[]).join()).toContain(
      "a performance bar is judged from real data",
    );

    const { runId, collected } = await propose();
    expect(collected.exit).toBe(0);
    expect(setupRun(runId)).toMatchObject({ state: "held", round: 1, attempt: 3 });
    const text = collected.text.join("\n");
    expect(text).toContain("not shown to anyone until an independent review passes");
    expect(text).not.toContain("Reach first");
    expect(fs.existsSync(standardFile(world))).toBe(false);

    // Held is not chosen: the copy stage still has no standard.
    expect(await code(choose)).toBe("standard_not_reviewed/3");
    expect(said()).not.toContain("Reach first");
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect((status.data["waiting"] as string[]).join()).toContain(
      "proposed scoring standards are held and not reviewed yet",
    );
    expect(status.data["standard"]).toBeNull();
    // A setup run cannot be adopted into a story either.
    expect(await code(() => cmdAdopt(world.deps, world.root, runId, 1))).toBe("setup_run/2");
  });

  test("the review is a separate run by another role, of exactly the held bytes; a failed one keeps the proposal hidden", async () => {
    await projectGoal();
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "standard-review" })),
    ).toBe("standard_missing/3");
    const proposal = await propose();
    const held = setupRun(proposal.runId);

    const failed = await review("fail");
    const reviewer = setupRun(failed.runId);
    expect(reviewer.role).toBe("reviewer");
    expect(held.role).toBe("researcher");
    expect(reviewer.run_id).not.toBe(held.run_id);
    expect(reviewer.review_targets).toEqual([
      {
        role: "researcher",
        attempt_id: `${held.run_id}.r1.a1`,
        tree_sha256: held.tree_sha256,
        run_id: held.run_id,
      },
    ]);
    expect(
      fs.existsSync(
        path.join(reviewer.run_dir, "packet", "inputs", "standard", "standard-proposal.json"),
      ),
    ).toBe(true);
    const prompt = fs.readFileSync(path.join(reviewer.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("What you are reviewing");
    expect(prompt).toContain("Solo builders");
    expect(failed.collected.data["verdict"]).toBe("fail");
    expect(failed.collected.text.join("\n")).toContain("they will not be shown");

    expect(await code(choose)).toBe("standard_review_failed/1");
    expect(said()).not.toContain("Craft and reach");
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "standard-review" })),
    ).toBe("standard_already_reviewed/3");
    expect(fs.existsSync(standardFile(world))).toBe(false);

    // A new proposal is a new round and needs its own review.
    const again = await propose();
    expect(setupRun(again.runId)).toMatchObject({ round: 2, attempt: 1 });
    expect(await code(choose)).toBe("standard_not_reviewed/3");

    // A review that names other bytes counts for nothing.
    const wrong = await assistAndCollect(world, "standard-review", "review.json", (run) => {
      const doc = reviewDoc(run, "pass") as { reviewed: { tree_sha256: string }[] };
      (doc.reviewed[0] as { tree_sha256: string }).tree_sha256 = "0".repeat(64);
      return doc;
    });
    expect(wrong.collected.exit).toBe(1);
    expect(await code(choose)).toBe("standard_not_reviewed/3");
  });

  test("held proposals that changed in host storage are neither reviewed nor shown", async () => {
    await projectGoal();
    const { runId } = await propose();
    const frozen = path.join(
      world.root,
      ".bungo",
      "runs",
      runId,
      "frozen",
      "standard-proposal.json",
    );
    fs.writeFileSync(frozen, fs.readFileSync(frozen, "utf8").replace("Reach first", "Reach only"));
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "standard-review" })),
    ).toBe("frozen_changed/4");
  });

  test("only a person at a terminal chooses; they confirm or tweak, and the host writes exactly that", async () => {
    await projectGoal();
    const proposal = await propose();
    const reviewed = await review("pass");
    expect(reviewed.collected.text.join("\n")).toContain(
      "Next, the person decides: bungo setup standard (at a terminal; without one it prints what to show them and the relayed form)",
    );
    expect(fs.existsSync(standardFile(world))).toBe(false);

    world.human.interactive = false;
    expect(await code(choose)).toBe("needs_person/3");
    world.human.interactive = true;
    expect(
      await code(() =>
        cmdSetup({ ...world.deps, env: { BUNGO_RUN_ID: "x" } }, world.root, "standard", {}),
      ),
    ).toBe("host_only/3");

    world.human.answers.push("the good one");
    expect(await code(choose)).toBe("choice_unclear/3");
    world.human.answers.push("1", "", "", "not yet");
    expect(await code(choose)).toBe("standard_declined/3");
    world.human.answers.push("2", "drop");
    expect(await code(choose)).toBe("standard_empty/3");
    expect(fs.existsSync(standardFile(world))).toBe(false);

    // The recommended one is shown first, with its one-line reason and its bars.
    const shown = said();
    expect(shown).toContain("reviewed independently");
    expect(shown.indexOf("1) Craft and reach   (recommended)")).toBeGreaterThan(-1);
    expect(shown.indexOf("2) Reach first")).toBeGreaterThan(shown.indexOf("1) Craft and reach"));
    expect(shown).toContain("why: This audience finds pieces by search and stays for the writing.");
    expect(shown).toContain("evidence from: Titles and view counts of same-topic videos");

    world.human.answers.push(
      "1, both matter to us",
      "",
      "The title is clearer than the median fetched title.",
      "yes",
    );
    const chosen = await choose();
    expect(chosen.exit).toBe(0);
    expect(chosen.text.join("\n")).toContain("story-rules/setup/standard.json");
    expect(chosen.text.join("\n")).toContain("Passing it never publishes anything");
    const saved = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as Record<
      string,
      unknown
    >;
    expect(saved).toMatchObject({
      schema: "bungo-scoring-standard/v1",
      title: "Craft and reach",
      reason: "This audience finds pieces by search and stays for the writing.",
      bars: [CRAFT, { ...REACH, pass: "The title is clearer than the median fetched title." }],
      origin: {
        run_id: proposal.runId,
        candidate: "craft-and-reach",
        recommended: true,
        review_run_id: reviewed.runId,
        goal_ref: "setup-default-goal",
      },
      tweaks: [
        {
          bar: "reach",
          change: "pass_rewritten",
          verbatim: "The title is clearer than the median fetched title.",
        },
      ],
      confirmation: "1, both matter to us",
      source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
    });
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(status.data["standard"]).toMatchObject({
      title: "Craft and reach",
      chosen_by_person: true,
    });
    expect(status.text.join("\n")).toContain("chosen by a person");
    // The proposal is used up; it is not offered again.
    expect(setupRun(proposal.runId).state).toBe("adopted");
    expect(await code(choose)).toBe("standard_missing/3");
  });

  test("the person can take an alternative, drop a bar, or choose none", async () => {
    await projectGoal();
    await propose();
    await review("pass");
    world.human.answers.push("none");
    const none = await choose();
    expect(none.text.join("\n")).toContain("Nothing was recorded");
    expect(fs.existsSync(standardFile(world))).toBe(false);
    expect(await code(choose)).toBe("standard_missing/3");

    await propose();
    await review("pass");
    world.human.answers.push("craft-and-reach", "drop", "", "yes");
    await choose();
    const saved = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as {
      bars: { id: string }[];
      tweaks: unknown[];
    };
    expect(saved.bars.map((b) => b.id)).toEqual(["reach"]);
    expect(saved.tweaks).toEqual([{ bar: "craft", change: "dropped", verbatim: "drop" }]);

    // Choosing again replaces it, and says that scored work is stale.
    await propose();
    await review("pass");
    world.human.answers.push("1", "", "", "yes");
    expect((await choose()).text.join("\n")).toContain(
      "Work that was scored against the previous standard is now stale.",
    );
    expect(
      (JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as { bars: unknown[] }).bars,
    ).toHaveLength(2);
  });
});

describe("the review loop: score, send back with notes, repeat until every bar passes or the cap", () => {
  const scores = (record: Record<string, unknown> | undefined): Record<string, unknown>[] =>
    (record?.["scores"] ?? []) as Record<string, unknown>[];

  test("a scored review must score every bar; one that does not is rejected", async () => {
    await atCopy("reviewer");
    const started = await cmdRun(world.deps, world.root, "copy", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = started.data["run_id"] as string;
    playAgent(world, runId);
    const run = loadRun(openProject(world.root), runId);
    const file = path.join(run.run_dir, ...run.candidate_dir.split("/"), "review.json");
    const doc = JSON.parse(fs.readFileSync(file, "utf8")) as { scores: unknown[] };
    doc.scores = doc.scores.slice(0, 1);
    fs.writeFileSync(file, JSON.stringify(doc));
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(1);
    expect((collected.data["problems"] as string[]).join()).toContain(
      'bar "reach" of the scoring standard is not scored',
    );
  });

  test("a failed bar sends the draft back to the writer with the notes; the pass covers the new draft only", async () => {
    await atCopy("reviewer");
    const researchRuns = (): number =>
      world.hc.terminals.filter(
        (t) =>
          t.params.labels["bungo_stage"] === "copy" &&
          t.params.labels["bungo_role"] === "researcher",
      ).length;
    const researched = researchRuns();

    const first = await reviewCopy({
      bars: { craft: { verdict: "fail" } },
      targets: { researcher: "pass", writer: "fail" },
    });
    expect(first.data["verdict"]).toBe("fail");
    expect(first.text.join("\n")).toContain(
      'Scored against "Demo standard: craft and reach": fail.',
    );
    expect(first.text.join("\n")).toContain("craft [craft]: fail — craft falls short here");
    const failed = records().at(-1);
    expect(failed).toMatchObject({
      type: "review",
      verdict: "fail",
      reviewer_role: "reviewer",
      targets: [
        { role: "researcher", verdict: "pass" },
        { role: "writer", verdict: "fail" },
      ],
    });
    expect(failed?.["standard_sha256"]).toMatch(/^[0-9a-f]{64}$/);
    expect(scores(failed)).toMatchObject([
      { bar: "craft", verdict: "fail", reviewer_verdict: "fail", notes: "craft falls short here" },
      { bar: "reach", verdict: "pass", evidence: [{ ref: RESEARCH_REF }] },
    ]);

    // The research passed, so it is adopted; only the writer goes again.
    const step = await settle();
    expect(step).toMatchObject({
      kind: "dispatch",
      stage: "copy",
      role: "writer",
      round: 2,
      reason: "revision_after_review",
    });
    const rewrite = await cmdRun(world.deps, world.root, "copy", STORY, {
      with: [],
      dryRun: false,
    });
    const run = loadRun(openProject(world.root), rewrite.data["run_id"] as string);
    expect(run.role).toBe("writer");
    expect(run.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["revision-notes", "previous/writer/draft.json", "standard", "goal"]),
    );
    const notes = JSON.parse(
      fs.readFileSync(path.join(run.run_dir, "packet", "inputs", "revision-notes.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(notes).toMatchObject({
      schema: "bungo-revision-notes/v1",
      review: failed?.["id"],
      reviewer_role: "reviewer",
      failed_rounds: 1,
      max_rounds: 3,
      failed_bars: [{ bar: "craft", kind: "craft", notes: "craft falls short here" }],
      passed_bars: ["reach"],
      findings: [{ target: "p1", problem: "does not serve the goal" }],
      cards: [{ rewrite: "a tighter line" }],
    });
    expect((notes["failed_bars"] as { pass: string }[])[0]?.pass).toContain(
      "stop at the first line",
    );
    const previous = JSON.parse(
      fs.readFileSync(
        path.join(run.run_dir, "packet", "inputs", "previous", "writer", "draft.json"),
        "utf8",
      ),
    ) as { pieces: { text: string }[] };
    expect(previous.pieces[0]?.text).toBe("copy writer round 1");
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("## This is a rewrite");
    expect(prompt).toContain("1 review round(s) have failed of the 3 the project allows");
    expect(prompt).toContain("There are no fixed copy or hook types");

    playAgent(world, run.run_id);
    world.hc.finishAll();
    await cmdCollect(world.deps, world.root, run.run_id, { offline: false });
    // The rewrite is a new candidate: the old review says nothing about it.
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", role: "reviewer", round: 2 });
    expect(await code(() => cmdAdopt(world.deps, world.root, run.run_id, revision()))).toBe(
      "gates_unmet/3",
    );

    const second = await reviewCopy();
    expect(second.data["verdict"]).toBe("pass");
    expect(records().at(-1)).toMatchObject({
      type: "review",
      verdict: "pass",
      targets: [
        { role: "researcher", verdict: "pass" },
        { role: "writer", verdict: "pass" },
      ],
    });
    expect(nextStep(world)).toMatchObject({ kind: "adopt", role: "writer", run_id: run.run_id });
    expect(researchRuns()).toBe(researched);
  });

  test("passing the loop is not an approval: a person still confirms, and still approves publishing", async () => {
    await atCopy("reviewer");
    await reviewCopy();
    expect(records().at(-1)).toMatchObject({ type: "review", verdict: "pass" });
    // Every bar passed, and the story is still not done: people are asked next.
    const gates: string[] = [];
    const last = await advance(world, (s) => {
      if (s.kind === "human") gates.push(s.gate);
      return s.kind === "human" && s.gate === "publish-approved";
    });
    expect(gates).toContain("recommendation-confirmed");
    expect(last).toMatchObject({
      kind: "human",
      stage: "ready",
      gate: "publish-approved",
      record: "approval",
    });
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["stage"]).toBe("ready");
    expect(next.data["next_action"]).not.toMatchObject({ kind: "complete" });
    expect(
      records().some((r) => r["type"] === "approval" && r["gate"] === "publish-approved"),
    ).toBe(false);
    // Nobody at the terminal, nothing recorded: the gate cannot be passed by an agent.
    world.human.interactive = false;
    expect(await code(() => cmdApprove(world.deps, world.root, STORY, "publish-approved"))).toBe(
      "needs_person/3",
    );
    expect(nextStep(world)).toMatchObject({ kind: "human", gate: "publish-approved" });
  });

  test("the recommendation is not asked for until the draft has passed the loop", async () => {
    await atCopy("reviewer");
    await reviewCopy({ bars: { craft: { verdict: "fail" } }, targets: { researcher: "pass" } });
    const step = await settle();
    expect(step).toMatchObject({ kind: "dispatch", role: "writer" });
    const status = cmdNext(world.deps, world.root, STORY).data["stages"] as {
      stage: string;
      gates: { id: string; satisfied: boolean }[];
    }[];
    const copy = status.find((s) => s.stage === "copy");
    expect(copy?.gates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "independent-review", satisfied: false }),
        expect.objectContaining({ id: "recommendation-confirmed", satisfied: false }),
      ]),
    );
    world.human.answers.push("looks fine to me", "yes");
    expect(
      await code(() => cmdApprove(world.deps, world.root, STORY, "recommendation-confirmed")),
    ).toBe("not_next/3");
  });

  test("at the project's cap the draft is not sent back again: it goes to a person", async () => {
    editShared(world, (layer) => {
      layer["review_loop"] = { max_rounds: 2 };
    });
    await atCopy("reviewer");
    const failing: AgentScript = {
      bars: { craft: { verdict: "fail" } },
      targets: { researcher: "pass", writer: "fail" },
    };
    await reviewCopy(failing);
    expect(await settle()).toMatchObject({ kind: "dispatch", role: "writer", round: 2 });
    await dispatchAndCollect(world);
    await reviewCopy(failing);

    const step = await settle();
    expect(step).toMatchObject({
      kind: "blocked",
      stage: "copy",
      role: "writer",
      handed_to_person: { failed_rounds: 2, max_rounds: 2 },
    });
    const reason = step.kind === "blocked" ? step.reason : "";
    expect(reason).toContain("2 review round(s) failed, which is the project's cap (2)");
    expect(reason).toContain("goes to a person as it is");
    const handed = step.kind === "blocked" ? step.handed_to_person : undefined;
    expect(handed?.review).toBe(records().at(-1)?.["id"]);
    expect(
      fs.existsSync(
        path.join(world.root, ...(handed?.notes ?? "x").split("/"), "candidate", "review.json"),
      ),
    ).toBe(true);
    const before = world.hc.terminals.length;
    expect(
      await code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: false })),
    ).toBe("not_next/3");
    expect(world.hc.terminals).toHaveLength(before);
    // The failed draft was never adopted, and nothing after it can start.
    expect(
      records().some(
        (r) => r["type"] === "adoption" && r["stage"] === "copy" && r["role"] === "writer",
      ),
    ).toBe(false);
    // The cap is the project's: only raising it there sends the draft back again.
    editShared(world, (layer) => {
      layer["review_loop"] = { max_rounds: 3 };
    });
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", role: "writer", round: 3 });
  });

  test("a data bar without evidence fails, even when the reviewer wrote pass, and the research is sent to fetch it", async () => {
    await atCopy("reviewer");
    const runId = await dispatchAndCollect(world, {
      bars: { reach: { verdict: "pass", evidence: [] } },
    });
    const adopted = cmdAdopt(world.deps, world.root, runId, revision());
    expect(adopted.data["verdict"]).toBe("fail");
    expect(adopted.text.join("\n")).toContain(
      "reach [performance]: fail — No evidence was given. A data-backed bar cannot pass without real fetched data and its source.",
    );
    const record = records().at(-1);
    expect(record).toMatchObject({
      type: "review",
      verdict: "fail",
      targets: [
        { role: "researcher", verdict: "fail" },
        { role: "writer", verdict: "fail" },
      ],
    });
    expect(scores(record)).toMatchObject([
      { bar: "craft", verdict: "pass" },
      {
        bar: "reach",
        verdict: "fail",
        reviewer_verdict: "pass",
        lacks_evidence: true,
        evidence: [],
      },
    ]);
    // The reviewer's own file still says pass; the ledger holds what the host read.
    const evidence = path.join(world.root, ...String(record?.["evidence"]).split("/"));
    expect(
      (
        JSON.parse(fs.readFileSync(path.join(evidence, "candidate", "review.json"), "utf8")) as {
          verdict: string;
        }
      ).verdict,
    ).toBe("pass");

    const step = nextStep(world);
    expect(step).toMatchObject({ kind: "dispatch", role: "researcher", round: 2 });
    const again = await cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: false });
    const run = loadRun(openProject(world.root), again.data["run_id"] as string);
    const notes = JSON.parse(
      fs.readFileSync(path.join(run.run_dir, "packet", "inputs", "revision-notes.json"), "utf8"),
    ) as { failed_bars: { bar: string; host_note?: string }[] };
    expect(notes.failed_bars).toMatchObject([{ bar: "reach" }]);
    expect(notes.failed_bars[0]?.host_note).toContain("cannot pass without real fetched data");
    expect(fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8")).toContain(
      "fetch that data and record it",
    );
  });

  test("numbers the reviewer brings itself are not evidence; data the research recorded is", async () => {
    await atCopy("reviewer");
    const invented = await dispatchAndCollect(world, {
      bars: {
        reach: {
          verdict: "pass",
          evidence: [{ ref: "from memory", shows: "titles like this usually get a million views" }],
        },
      },
    });
    const collected = await cmdCollect(world.deps, world.root, invented, { offline: false });
    expect(collected.exit).toBe(0);
    const adopted = cmdAdopt(world.deps, world.root, invented, revision());
    expect(adopted.data["verdict"]).toBe("fail");
    expect(adopted.text.join("\n")).toContain("does not point at a source the research recorded");
    expect(scores(records().at(-1))[1]).toMatchObject({ verdict: "fail", evidence: [] });
  });

  test("an agent cannot write the review of its own draft, or a standard, from inside a run", async () => {
    await atCopy("writer");
    const started = await cmdRun(world.deps, world.root, "copy", STORY, {
      with: [],
      dryRun: false,
    });
    const runId = started.data["run_id"] as string;
    playAgent(world, runId);
    const run = loadRun(openProject(world.root), runId);
    writeCandidate(world, runId, "standard.json", {
      schema: "bungo-scoring-standard/v1",
      bars: [],
    });
    writeCandidate(world, runId, "result.json", resultFor(run, ["draft.json"]));
    world.hc.finishAll();
    const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
    expect(collected.exit).toBe(1);
    expect(collected.data["problems"]).toContain('unexpected file "standard.json"');
    const inside = { ...world.deps, env: { BUNGO_RUN_ID: runId } };
    expect(await code(() => cmdSetup(inside, world.root, "standard", {}))).toBe("host_only/3");
    expect(await code(() => cmdSetup(inside, world.root, "assist", { task: "standard" }))).toBe(
      "host_only/3",
    );
  });
});
