import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { digestJson } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAdopt,
  cmdCollect,
  cmdLock,
  cmdNext,
  cmdRun,
  cmdSetup,
  cmdStatus,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { loadAnyRun, type SetupRunFile } from "../../src/host/runs.ts";
import { loadSetup, personWords } from "../../src/host/setup.ts";
import {
  advance,
  BARE_RESULT,
  cleanVoiceCheck,
  makeWorld,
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

const VOICE = "house/voice-demo";
const setupFile = (name: string): string => path.join(world.root, "story-rules", "setup", name);
const readSetup = <T>(name: string): T => JSON.parse(fs.readFileSync(setupFile(name), "utf8")) as T;
const sharedLayer = (): string => path.join(world.root, "story-rules", "layers", "shared.json");
const said = (): string => world.human.said.join("\n");

async function code(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

function setupRun(runId: string): SetupRunFile {
  return loadAnyRun(openProject(world.root), runId) as SetupRunFile;
}

async function confirmGoal(): Promise<void> {
  world.human.answers.push(
    "demo channel",
    "en",
    "Solo builders",
    "Subscribe",
    "One idea to try",
    "y",
  );
  await cmdSetup(world.deps, world.root, "goal", {});
}

async function confirmVoice(): Promise<void> {
  world.human.answers.push("Yes, that is how we talk.", "yes");
  await cmdSetup(world.deps, world.root, "voice", { skill: VOICE });
}

/** Dispatch a setup task and return its run id. */
async function assist(task: string, skill?: string): Promise<string> {
  const result = await cmdSetup(world.deps, world.root, "assist", {
    task,
    ...(skill !== undefined ? { skill } : {}),
  });
  expect(result.exit).toBe(3);
  expect(result.data["run_state"]).toBe("dispatched");
  return result.data["run_id"] as string;
}

/** Stand in for the agent: write the task's output and a matching result, then collect. */
async function answer(runId: string, file: string, doc: unknown): Promise<CommandResult> {
  writeCandidate(world, runId, file, doc);
  writeCandidate(world, runId, "result.json", resultFor(setupRun(runId), [file]));
  world.hc.finishAll();
  return cmdCollect(world.deps, world.root, runId, { offline: false });
}

const PAIRS = [
  {
    id: "p1",
    says: "A new video is out",
    a: { text: "New video. Go watch.", trait: "short and blunt" },
    b: { text: "We have just published a new video for you.", trait: "polite and full" },
  },
  {
    id: "p2",
    says: "The tool is free",
    a: { text: "It costs nothing.", trait: "short and blunt" },
    b: { text: "You will be glad to hear there is no charge.", trait: "warm and roundabout" },
  },
  {
    id: "p3",
    says: "Try it this week",
    a: { text: "Try it. This week.", trait: "short and blunt" },
    b: { text: "Perhaps you could find a moment to try it.", trait: "soft and tentative" },
  },
];
const samplesDoc = (pairs: unknown[] = PAIRS): unknown => ({
  schema: "bungo-voice-samples/v1",
  pairs,
});

function reviewDoc(runId: string, verdict: "pass" | "fail"): unknown {
  return {
    schema: "bungo-review/v1",
    verdict,
    reviewed: setupRun(runId).review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
      role,
      attempt_id,
      tree_sha256,
    })),
    findings: verdict === "fail" ? [{ target: "p2", problem: "line b is a caricature" }] : [],
    cards: [],
  };
}

/** Samples written, reviewed and passed; returns both run ids. */
async function reviewedSamples(
  pairs: unknown[] = PAIRS,
): Promise<{ samples: string; review: string }> {
  const samples = await assist("samples");
  expect((await answer(samples, "samples.json", samplesDoc(pairs))).exit).toBe(0);
  const review = await assist("samples-review");
  expect((await answer(review, "review.json", reviewDoc(review, "pass"))).exit).toBe(0);
  return { samples, review };
}

describe("the setup reviewer falls back to the copy stage's reviewer (D-23)", () => {
  const route = (model: string) => ({ kind: "codex", model, effort: "low" });
  const setRouting = (change: (routing: Record<string, unknown>) => void): void => {
    const layer = JSON.parse(fs.readFileSync(sharedLayer(), "utf8")) as {
      routing: Record<string, unknown>;
    };
    change(layer.routing);
    fs.writeFileSync(sharedLayer(), JSON.stringify(layer));
  };
  const voiceCheck = () =>
    cmdSetup(world.deps, world.root, "assist", { task: "voice-check", skill: VOICE, dryRun: true });

  beforeEach(async () => {
    await confirmGoal();
    await confirmVoice();
    // A project that routes its reviewers per stage only, as a real one did.
    setRouting((routing) => {
      delete routing["reviewer"];
      routing["copy.reviewer"] = route("example-copy-review-model");
      routing["outline.reviewer"] = route("example-outline-review-model");
    });
  });

  test("with no setup.reviewer and no bare reviewer, copy.reviewer is used, and the output says so", async () => {
    const dry = await voiceCheck();
    expect(dry.exit).toBe(0);
    expect(dry.data["argv"]).toEqual(
      expect.arrayContaining(["codex", "-m", "example-copy-review-model"]),
    );
    expect(dry.data["route_key"]).toBe("copy.reviewer");
    const text = dry.text.join("\n");
    expect(text).toContain('"setup.reviewer" is not routed in story-rules/layers/shared.json');
    expect(text).toContain('uses the copy stage\'s route "copy.reviewer"');
    expect(world.hc.calls).toEqual([]);
  });

  test("an explicit setup.reviewer wins over the fallback", async () => {
    setRouting((routing) => {
      routing["setup.reviewer"] = route("example-setup-review-model");
    });
    const dry = await voiceCheck();
    expect(dry.data["argv"]).toEqual(
      expect.arrayContaining(["codex", "-m", "example-setup-review-model"]),
    );
    expect(dry.data["route_key"]).toBe("setup.reviewer");
    expect(dry.text.join("\n")).not.toContain("copy.reviewer");
  });

  test("with neither, no_route names setup.reviewer, the file it is looked up in and an example entry", async () => {
    setRouting((routing) => {
      delete routing["copy.reviewer"];
    });
    let refused: BungoError | undefined;
    try {
      await voiceCheck();
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      refused = error;
    }
    expect(`${refused?.code}/${refused?.exit}`).toBe("no_route/2");
    const message = refused?.message ?? "";
    expect(message).toContain(
      'Add "setup.reviewer" to "routing" in story-rules/layers/shared.json',
    );
    expect(message).toContain('the shared layer, story-rules/layers/shared.json ("routing")');
    expect(message).toContain('as "setup.reviewer", then "reviewer", then "copy.reviewer"');
    expect(message).toContain(
      '"routing": { "setup.reviewer": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"} }',
    );
    expect(refused?.details).toMatchObject({
      key: "setup.reviewer",
      file: "story-rules/layers/shared.json",
    });
    expect(world.hc.calls).toEqual([]);
  });
});

describe("project setup with an agent assisting: the person leads", () => {
  test("a setup role without a route, its own or the reviewer's, is not dispatched; setup.<role> in the shared layer names it", async () => {
    await confirmGoal();
    const layer = JSON.parse(fs.readFileSync(sharedLayer(), "utf8")) as {
      routing: Record<string, unknown>;
    };
    const writer = layer.routing["writer"];
    const reviewer = layer.routing["reviewer"];
    delete layer.routing["writer"];
    delete layer.routing["reviewer"];
    fs.writeFileSync(sharedLayer(), JSON.stringify(layer));
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples" }))).toBe(
      "no_route/2",
    );
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "assist", { task: "samples", dryRun: true }),
      ),
    ).toBe("no_route/2");
    expect(world.hc.calls).toEqual([]);
    expect(fs.existsSync(path.join(world.root, ".bungo", "runs"))).toBe(false);

    layer.routing["reviewer"] = reviewer;
    layer.routing["setup.writer"] = { kind: "codex", model: "example-setup-model", effort: "low" };
    fs.writeFileSync(sharedLayer(), JSON.stringify(layer));
    const dry = await cmdSetup(world.deps, world.root, "assist", { task: "samples", dryRun: true });
    expect(dry.data["argv"]).toEqual(
      expect.arrayContaining(["codex", "-m", "example-setup-model"]),
    );
    expect(world.hc.calls).toEqual([]);
    layer.routing["writer"] = writer;
  });

  test("a setup packet is a proposal: isolated cwd, no story, and it cannot be adopted", async () => {
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples" }))).toBe(
      "setup_goal_missing/3",
    );
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "nope" }))).toBe(
      "unknown_setup_task/2",
    );
    await confirmGoal();
    expect(
      await code(() =>
        cmdSetup({ ...world.deps, env: { BUNGO_RUN_ID: "x" } }, world.root, "assist", {
          task: "samples",
        }),
      ),
    ).toBe("host_only/3");

    const runId = await assist("samples");
    const run = setupRun(runId);
    expect(run).toMatchObject({ schema: "bungo-setup-run/v1", task: "samples", role: "writer" });
    expect(path.relative(world.root, run.run_dir).startsWith("..")).toBe(true);
    const params = world.hc.terminals[0]?.params;
    expect(params?.cwd).toBe(run.run_dir);
    expect(params?.labels).toMatchObject({
      bungo_stage: "setup",
      bungo_task: "samples",
      bungo_role: "writer",
    });
    expect(params?.env).toMatchObject({ BUNGO_RUN_ID: runId, HC_SOCKET: "" });
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("The person leads this setup and you assist");
    expect(prompt).toContain("Solo builders");
    expect(prompt).toContain("(writer-never-reviews)");

    // One at a time, and never mixed up with story work.
    expect(await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples" }))).toBe(
      "setup_run_in_flight/3",
    );
    expect(await code(() => cmdAdopt(world.deps, world.root, runId, 1))).toBe("setup_run/2");
    expect(cmdNext(world.deps, world.root, STORY).data["next_action"]).toMatchObject({
      kind: "dispatch",
      stage: "topic",
      role: "researcher",
    });
    expect(cmdStatus(world.deps, world.root, { story: STORY }).data["runs"]).toEqual([]);
    expect(cmdStatus(world.deps, world.root, {}).data["runs"]).toMatchObject([
      { run_id: runId, story: null, stage: "setup", setup_task: "samples", state: "dispatched" },
    ]);
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);
  });

  test("a setup candidate goes through the same write boundary as any other", async () => {
    await confirmGoal();
    const runId = await assist("samples");
    writeCandidate(world, runId, "review.json", { verdict: "pass" });
    const collected = await answer(runId, "samples.json", samplesDoc());
    expect(collected.exit).toBe(1);
    expect((collected.data["problems"] as string[]).join()).toContain(
      'unexpected file "review.json"',
    );
    // The next attempt is numbered, and a result for the wrong attempt is refused.
    const second = await assist("samples");
    expect(setupRun(second)).toMatchObject({ round: 1, attempt: 2 });
    writeCandidate(world, second, "samples.json", samplesDoc());
    writeCandidate(world, second, "result.json", resultFor(setupRun(runId), ["samples.json"]));
    world.hc.finishAll();
    const wrong = await cmdCollect(world.deps, world.root, second, { offline: false });
    expect((wrong.data["problems"] as string[]).join()).toContain("another run");
    expect((wrong.data["problems"] as string[]).join()).toContain("another package");
  });

  test("what a person says in setup is recorded from a terminal or from relayed words; without either it is refused and says how", async () => {
    world.human.interactive = false;
    const setupDir = path.join(world.root, "story-rules", "setup");
    const before = fs.readdirSync(setupDir);
    // With nothing proposed yet, choose, log, standard and principles say what is missing first.
    const expected: Record<string, string> = {
      goal: "needs_person/3",
      voice: "needs_person/3",
      decide: "needs_person/3",
      keep: "needs_person/3",
      choose: "samples_missing/3",
      log: "no_proposals/3",
      standard: "standard_missing/3",
      principles: "principles_missing/3",
    };
    for (const [action, wanted] of Object.entries(expected)) {
      let message = "";
      try {
        await cmdSetup(world.deps, world.root, action, {
          skill: VOICE,
          flag: "ab",
          sentence: "ab",
        });
      } catch (error) {
        expect(`${(error as BungoError).code}/${(error as BungoError).exit}`, action).toBe(wanted);
        message = (error as BungoError).message;
      }
      // Where nobody is at a terminal, the refusal names the relayed form.
      if (wanted === "needs_person/3") expect(message, action).toContain(`bungo setup ${action}`);
      if (wanted === "needs_person/3") expect(message, action).toContain("--relayed-from");
    }
    // Nothing was written: the folder holds only the sample project's own standard.
    expect(fs.readdirSync(setupDir)).toEqual(before);
    expect(before).toEqual(["standard.json"]);
  });
});

describe("contrasting sample lines pass independent review before the person sees them", () => {
  beforeEach(confirmGoal);

  test("a setup result needs no ids: bare, or with a digest copied with a slip, it is accepted", async () => {
    const bare = await assist("samples");
    writeCandidate(world, bare, "samples.json", samplesDoc());
    writeCandidate(world, bare, "result.json", BARE_RESULT);
    world.hc.finishAll();
    expect((await cmdCollect(world.deps, world.root, bare, { offline: false })).exit).toBe(0);

    const review = await assist("samples-review");
    const run = setupRun(review);
    writeCandidate(world, review, "review.json", {
      verdict: "pass",
      reviewed: [
        { role: "writer", tree_sha256: slipped(run.review_targets[0]?.tree_sha256 ?? "") },
      ],
      findings: [],
      cards: [],
    });
    writeCandidate(
      world,
      review,
      "result.json",
      resultFor(run, ["review.json"], { package_sha256: slipped(run.package_sha256) }),
    );
    world.hc.finishAll();
    expect((await cmdCollect(world.deps, world.root, review, { offline: false })).exit).toBe(0);
  });

  test("unreviewed sample lines are not shown", async () => {
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_missing/3",
    );
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples-review" })),
    ).toBe("samples_missing/3");
    const samples = await assist("samples");
    const collected = await answer(samples, "samples.json", samplesDoc());
    expect(collected.text.join("\n")).toContain("not shown to anyone until an independent review");
    expect(collected.text.join("\n")).not.toContain("New video. Go watch.");
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_not_reviewed/3",
    );
    expect(said()).not.toContain("New video. Go watch.");
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect((status.data["waiting"] as string[]).join()).toContain("not reviewed yet");
    expect(status.text.join("\n")).not.toContain("New video. Go watch.");
  });

  test("the review is a separate run by another role, of exactly the held bytes", async () => {
    const samples = await assist("samples");
    await answer(samples, "samples.json", samplesDoc());
    const review = await assist("samples-review");
    const run = setupRun(review);
    const held = setupRun(samples);
    expect(run.role).toBe("reviewer");
    expect(held.role).toBe("writer");
    expect(run.run_id).not.toBe(held.run_id);
    expect(run.review_targets).toEqual([
      {
        role: "writer",
        attempt_id: `${samples}.r1.a1`,
        tree_sha256: held.tree_sha256,
        run_id: samples,
      },
    ]);
    expect(
      fs.existsSync(path.join(run.run_dir, "packet", "inputs", "samples", "samples.json")),
    ).toBe(true);
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("What you are reviewing");
    // The host binds the review to what it gave; the reviewer copies no digest.
    expect(prompt).not.toContain(held.tree_sha256 as string);

    // A review that names other bytes is rejected and counts for nothing.
    const other = reviewDoc(review, "pass") as { reviewed: { tree_sha256: string }[] };
    (other.reviewed[0] as { tree_sha256: string }).tree_sha256 = "0".repeat(64);
    expect((await answer(review, "review.json", other)).exit).toBe(1);
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_not_reviewed/3",
    );
  });

  test("held sample lines that changed in host storage are neither reviewed nor shown", async () => {
    const samples = await assist("samples");
    await answer(samples, "samples.json", samplesDoc());
    const frozen = path.join(world.root, ".bungo", "runs", samples, "frozen", "samples.json");
    fs.writeFileSync(frozen, fs.readFileSync(frozen, "utf8").replace("Go watch.", "Go now."));
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples-review" })),
    ).toBe("frozen_changed/4");
    expect(world.hc.terminals).toHaveLength(1);
  });

  test("a failed review keeps the lines from the person; a new set is needed", async () => {
    const samples = await assist("samples");
    await answer(samples, "samples.json", samplesDoc());
    const review = await assist("samples-review");
    const collected = await answer(review, "review.json", reviewDoc(review, "fail"));
    expect(collected.data["verdict"]).toBe("fail");
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_review_failed/1",
    );
    expect(said()).not.toContain("New video. Go watch.");
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "samples-review" })),
    ).toBe("samples_already_reviewed/3");
    // A new set is a new round and needs its own review.
    const again = await assist("samples");
    expect(setupRun(again)).toMatchObject({ round: 2, attempt: 1 });
    await answer(again, "samples.json", samplesDoc(PAIRS.slice(0, 1)));
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_not_reviewed/3",
    );
  });

  test("after a passing review the person chooses; only their choices are recorded, by the host", async () => {
    const { samples, review } = await reviewedSamples();
    world.human.answers.push("a, that is me", "neither", "something else");
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "choice_unclear/3",
    );
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);

    world.human.answers.push("a, that is me", "neither", "B", "y");
    const chosen = await cmdSetup(world.deps, world.root, "choose", {});
    expect(said()).toContain("New video. Go watch.");
    expect(said()).toContain("reviewed independently");
    expect(chosen.text[0]).toBe("Recorded: 2 choice(s) in the voice log");
    const log = readSetup<{ entries: Record<string, unknown>[] }>("voice-log.json");
    expect(log.entries).toMatchObject([
      {
        kind: "choice",
        direction: "short and blunt",
        words: "New video. Go watch.",
        origin: { run_id: samples, pair: "p1", chosen: "a", review_run_id: review },
        confirmation: "a, that is me",
        source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
      },
      { kind: "choice", direction: "soft and tentative", origin: { pair: "p3", chosen: "b" } },
    ]);
    // The set is used up; it is not offered again.
    expect(setupRun(samples).state).toBe("adopted");
    expect(await code(() => cmdSetup(world.deps, world.root, "choose", {}))).toBe(
      "samples_missing/3",
    );
  });
});

describe("voice log: an agent proposes, the person confirms, the host writes", () => {
  const approveTopic = (): Promise<unknown> =>
    advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");

  test("only words on record can be proposed, and only confirmed entries are written", async () => {
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "voice-log" })),
    ).toBe("no_words/3");
    expect(await code(() => cmdSetup(world.deps, world.root, "log", {}))).toBe("no_proposals/3");
    await approveTopic();
    const runId = await assist("voice-log");
    const run = setupRun(runId);
    expect(run.role).toBe("recommender");
    const handed = JSON.parse(
      fs.readFileSync(path.join(run.run_dir, "packet", "inputs", "person-words.json"), "utf8"),
    ) as { words: { ref: string; kind: string; text: string }[] };
    expect(handed.words).toHaveLength(1);
    const ref = handed.words[0]?.ref as string;
    expect(ref).toMatch(new RegExp(`^story/${STORY}/approval-topic-go-`));
    expect(handed.words[0]?.text).toBe("Yes, go ahead with this.");
    expect(run.context.refs).toEqual([ref]);

    // Words the agent brings itself are refused.
    const invented = await answer(runId, "voice-log.json", {
      schema: "bungo-voice-log-proposal/v1",
      entries: [
        { source_ref: "story/x/made-up", direction: "funnier", note: "they would like it" },
      ],
    });
    expect(invented.exit).toBe(1);
    expect(await code(() => cmdSetup(world.deps, world.root, "log", {}))).toBe("no_proposals/3");

    const second = await assist("voice-log");
    const collected = await answer(second, "voice-log.json", {
      schema: "bungo-voice-log-proposal/v1",
      entries: [
        { source_ref: ref, direction: "brief approvals", note: "They answer in one line." },
        { source_ref: ref, direction: "plain yes", note: "No hedging." },
        { source_ref: ref, direction: "formal", note: "A guess." },
      ],
    });
    expect(collected.exit).toBe(0);
    expect(collected.text.join("\n")).toContain("Nothing is recorded until a person confirms");
    expect(fs.existsSync(setupFile("voice-log.json"))).toBe(false);

    world.human.answers.push("yes", "direction: says yes plainly", "no", "y");
    const logged = await cmdSetup(world.deps, world.root, "log", {});
    expect(logged.text[0]).toBe("Recorded: 2 voice-log entries");
    expect(said()).toContain("Yes, go ahead with this.");
    expect(readSetup<{ entries: unknown[] }>("voice-log.json").entries).toMatchObject([
      {
        kind: "feedback",
        direction: "brief approvals",
        words: "Yes, go ahead with this.",
        origin: { run_id: second, ref },
        agent_note: "They answer in one line.",
        confirmation: "yes",
        source: { kind: "human" },
      },
      { direction: "says yes plainly", confirmation: "direction: says yes plainly" },
    ]);
    // Words that are in the log are not handed out again.
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "voice-log" })),
    ).toBe("no_words/3");
    expect(await code(() => cmdSetup(world.deps, world.root, "log", {}))).toBe("no_proposals/3");
  });

  test("the voice log never travels in a story's work packet", async () => {
    await confirmGoal();
    await reviewedSamples();
    world.human.answers.push("a", "a", "a", "y");
    await cmdSetup(world.deps, world.root, "choose", {});
    await confirmVoice();
    await cleanVoiceCheck(world);
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");
    const dry = await cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true });
    const packet = JSON.stringify(dry.data["packet"]);
    expect(packet).toContain(VOICE);
    expect(packet).not.toContain("voice-log");
    expect(packet).not.toContain("short and blunt");
  });
});

describe("a voice update is proposed only after three entries pointing the same way", () => {
  beforeEach(confirmGoal);
  const proposals = async (): Promise<{ direction: string; count: number }[]> =>
    (await cmdSetup(world.deps, world.root, "status", {})).data["voice_update_proposals"] as {
      direction: string;
      count: number;
    }[];

  test("two entries propose nothing; the third does; confirming the voice answers it", async () => {
    await confirmVoice();
    await reviewedSamples();
    world.human.answers.push("a", "a", "neither", "y");
    const first = await cmdSetup(world.deps, world.root, "choose", {});
    expect(first.data["voice_update_proposals"]).toEqual([]);
    expect(await proposals()).toEqual([]);
    expect((await cmdSetup(world.deps, world.root, "status", {})).text.join("\n")).toContain(
      "voice update: none proposed (needs 3 confirmed entries pointing the same way)",
    );

    await reviewedSamples(PAIRS.slice(2));
    world.human.answers.push("a", "y");
    const second = await cmdSetup(world.deps, world.root, "choose", {});
    expect(second.data["voice_update_proposals"]).toMatchObject([
      { direction: "short and blunt", count: 3 },
    ]);
    expect(second.text.join("\n")).toContain(
      '3 confirmed voice-log entries point the same way ("short and blunt")',
    );
    expect(await proposals()).toMatchObject([{ direction: "short and blunt", count: 3 }]);

    // The person answers by confirming the voice again, changed or not.
    await confirmVoice();
    expect(await proposals()).toEqual([]);
    expect(readSetup<{ entries: unknown[] }>("voice-log.json").entries).toHaveLength(3);
  });
});

describe("contradictions between the voice and principles or route skills", () => {
  const FLAG = {
    voice_sentence: "Short sentences.",
    other_skill: "house/fact-floor",
    other_sentence:
      "A factual sentence is acceptable when the adopted research has a source that supports it at the width the sentence claims.",
    problem: "A short line may claim more than its source supports.",
    recommendation: "Let the fact floor win for factual sentences.",
  };
  const checkDoc = (runId: string, flags: unknown[]): unknown => ({
    schema: "bungo-voice-check/v1",
    voice: setupRun(runId).context.voice,
    flags,
  });
  const atCopyWriter = (): Promise<unknown> =>
    advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");
  const dryCopy = (): Promise<string> =>
    code(() => cmdRun(world.deps, world.root, "copy", STORY, { with: [], dryRun: true }));
  const status = async (): Promise<Record<string, unknown>> =>
    (await cmdSetup(world.deps, world.root, "status", {})).data;

  test("the check is done by a reviewer over the locked voice and every principles and route skill", async () => {
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "voice-check" })),
    ).toBe("skill_required/2");
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "assist", {
          task: "voice-check",
          skill: "house/fact-floor",
        }),
      ),
    ).toBe("voice_wrong_axis/2");
    const runId = await assist("voice-check", VOICE);
    const run = setupRun(runId);
    expect(run.role).toBe("reviewer");
    expect(run.skills.map((s) => `${s.axis}:${s.id}`)).toEqual([
      "style:house/voice-demo",
      "principles:house/audience-builds",
      "route:house/copy-draft",
      "principles:house/fact-floor",
      "principles:house/flaw-after-proof",
      "route:house/independent-review",
      "principles:house/name-test",
      "principles:house/proof-first",
      "principles:house/reader-first",
      "route:house/research-basics",
      "principles:house/shared-language",
      "principles:house/show-the-work",
      "route:house/source-notes",
      "principles:house/stakes-title",
      "principles:house/three-frames",
    ]);
    expect(run.context.checked?.map((s) => s.id)).not.toContain(VOICE);
    expect(
      fs.existsSync(path.join(run.run_dir, "packet", "skills", "house", "voice-demo", "SKILL.md")),
    ).toBe(true);
    const prompt = fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
    expect(prompt).toContain("Do not pick a side");
    expect(prompt).toContain("Where the voice and another skill disagree is what you report");
    expect(prompt).not.toContain("report it as a blocker");

    // A flag has to quote both sentences as they are written.
    const bad = await answer(
      runId,
      "voice-check.json",
      checkDoc(runId, [{ ...FLAG, voice_sentence: "Always shout." }]),
    );
    expect(bad.exit).toBe(1);
    expect(fs.existsSync(setupFile("voice-check.json"))).toBe(false);
  });

  test("a check of skills that changed while it ran is rejected", async () => {
    const runId = await assist("voice-check", VOICE);
    fs.appendFileSync(
      path.join(world.root, "story-rules", "skills", "fact-floor", "SKILL.md"),
      "\nOne more line.\n",
    );
    cmdLock(world.deps, world.root, { check: false });
    const collected = await answer(runId, "voice-check.json", checkDoc(runId, []));
    expect(collected.exit).toBe(1);
    expect((collected.data["problems"] as string[]).join()).toContain("run the check again");
  });

  test("an undecided flag blocks composing the voice; the person's decision unblocks it and is remembered", async () => {
    await confirmGoal();
    await confirmVoice();
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy");
    // Before any check has run, copy is blocked: the check is not optional.
    expect(await dryCopy()).toBe("voice_check_missing/3");
    await cleanVoiceCheck(world);
    await atCopyWriter();
    expect(await dryCopy()).toBe("no error");

    const runId = await assist("voice-check");
    const collected = await answer(runId, "voice-check.json", checkDoc(runId, [FLAG]));
    expect(collected.exit).toBe(0);
    expect(collected.data["unresolved"]).toBe(1);
    expect(collected.text.join("\n")).toContain("A person decides each: bungo setup decide");
    expect(collected.text.join("\n")).toContain("`bungo draft` only warns about them");
    const record = readSetup<{ flags: { id: string }[]; run_id: string }>("voice-check.json");
    expect(record.run_id).toBe(runId);
    const flagId = record.flags[0]?.id as string;

    expect(await dryCopy()).toBe("voice_contradictions_unresolved/1");
    const next = cmdNext(world.deps, world.root, STORY);
    expect(next.data["setup_blockers"]).toMatchObject([
      { code: "voice_contradictions_unresolved", contradictions: [{ id: flagId }] },
    ]);
    expect(await status()).toMatchObject({
      contradictions_unresolved: 1,
      voice_check: { run_id: runId, current: true },
    });

    // The voice cannot be confirmed over an undecided contradiction either.
    expect(await code(() => cmdSetup(world.deps, world.root, "voice", {}))).toBe(
      "voice_contradictions_unresolved/1",
    );

    // Only a person decides, and only at a terminal.
    expect(await code(() => cmdSetup(world.deps, world.root, "decide", {}))).toBe(
      "flag_required/2",
    );
    expect(await code(() => cmdSetup(world.deps, world.root, "decide", { flag: "zzzz" }))).toBe(
      "flag_not_found/2",
    );
    world.human.answers.push("");
    expect(
      await code(() => cmdSetup(world.deps, world.root, "decide", { flag: flagId.slice(0, 12) })),
    ).toBe("decision_empty/3");
    world.human.answers.push(
      "Both stay. Facts follow the floor; everything else stays short.",
      "y",
    );
    await cmdSetup(world.deps, world.root, "decide", { flag: flagId.slice(0, 12) });
    expect(said()).toContain("Let the fact floor win for factual sentences.");
    expect(
      readSetup<{ decisions: unknown[] }>("voice-check-decisions.json").decisions,
    ).toMatchObject([
      {
        flag_id: flagId,
        voice_sentence: "Short sentences.",
        other_skill: "house/fact-floor",
        verbatim: "Both stay. Facts follow the floor; everything else stays short.",
        source: { kind: "human", channel: "tty" },
      },
    ]);
    expect(await dryCopy()).toBe("no error");

    // The same pair of sentences, reported again by a later check, is not flagged again.
    const again = await assist("voice-check");
    const recollected = await answer(again, "voice-check.json", checkDoc(again, [FLAG]));
    expect(recollected.data["unresolved"]).toBe(0);
    expect(await dryCopy()).toBe("no error");
    expect(await code(() => cmdSetup(world.deps, world.root, "decide", { flag: flagId }))).toBe(
      "flag_decided/2",
    );
  });

  test("a decision about a contradiction can be relayed: it is the person's, marked as relayed, and unblocks the same way", async () => {
    await confirmGoal();
    await confirmVoice();
    const runId = await assist("voice-check");
    await answer(runId, "voice-check.json", checkDoc(runId, [FLAG]));
    const flagId = readSetup<{ flags: { id: string }[] }>("voice-check.json").flags[0]
      ?.id as string;
    world.human.interactive = false;
    world.human.asked.length = 0;
    expect(
      await code(() =>
        cmdSetup(world.deps, world.root, "decide", {
          flag: flagId.slice(0, 12),
          verbatim: "Both stay.",
        }),
      ),
    ).toBe("relay_needs_source/2");
    const decided = await cmdSetup(world.deps, world.root, "decide", {
      flag: flagId.slice(0, 12),
      relayedFrom: "chat",
      verbatim: "Both stay. Facts follow the floor.",
    });
    expect(decided.text.join("\n")).toContain('relayed from "chat"');
    expect(world.human.asked).toEqual([]);
    expect(
      readSetup<{ decisions: unknown[] }>("voice-check-decisions.json").decisions,
    ).toMatchObject([
      {
        flag_id: flagId,
        verbatim: "Both stay. Facts follow the floor.",
        source: { kind: "relayed", said_at: "chat" },
      },
    ]);
    expect(await status()).toMatchObject({ contradictions_unresolved: 0 });
  });

  test("a later check that reports nothing does not clear an undecided flag; rewording the sentence does", async () => {
    await confirmGoal();
    await confirmVoice();
    const first = await assist("voice-check");
    await answer(first, "voice-check.json", checkDoc(first, [FLAG]));
    const second = await assist("voice-check");
    const collected = await answer(second, "voice-check.json", checkDoc(second, []));
    expect(collected.data["unresolved"]).toBe(1);
    expect(await status()).toMatchObject({ contradictions_unresolved: 1 });

    const voiceFile = path.join(world.root, "story-rules", "skills", "voice-demo", "SKILL.md");
    fs.writeFileSync(
      voiceFile,
      fs
        .readFileSync(voiceFile, "utf8")
        .replace("Short sentences.", "Sentences as short as the facts allow."),
    );
    cmdLock(world.deps, world.root, { check: false });
    expect(await status()).toMatchObject({
      contradictions_unresolved: 0,
      voice_current: false,
      voice_check: { current: false },
    });
  });

  // ---- Revising a decision, and deciding a flag whose sentence is gone (D-25) ----

  type Decision = Record<string, unknown> & { flag_id: string; verbatim: string };
  const decisions = (): Decision[] =>
    readSetup<{ decisions: Decision[] }>("voice-check-decisions.json").decisions;
  const idOf = (d: Decision): string => digestJson(d);
  const relayDecide = (flag: string, words: string, more: Record<string, unknown> = {}) =>
    cmdSetup(world.deps, world.root, "decide", {
      flag,
      relayedFrom: "chat",
      verbatim: words,
      ...more,
    });
  /** A flag on record, with the person's agent at the other end of the chat. */
  async function flagged(): Promise<string> {
    await confirmGoal();
    await confirmVoice();
    const runId = await assist("voice-check");
    await answer(runId, "voice-check.json", checkDoc(runId, [FLAG]));
    world.human.interactive = false;
    world.human.asked.length = 0;
    return readSetup<{ flags: { id: string }[] }>("voice-check.json").flags[0]?.id as string;
  }

  test("a first decision is recorded as before; deciding it again without --supersede is refused and says how to revise", async () => {
    const flagId = await flagged();
    const prefix = flagId.slice(0, 12);
    expect(await code(() => relayDecide(prefix, "Both stay.", { supersede: true }))).toBe(
      "flag_not_decided/2",
    );
    const first = await relayDecide(prefix, "No winner: both stay.");
    expect(first.exit).toBe(0);
    expect(first.text.join("\n")).toContain(
      "the person's decision about this pair of sentences, which will not be flagged again unless the wording of either one changes",
    );
    expect(first.data["supersedes"]).toBeUndefined();
    // The record has exactly the fields it had before; `supersedes` is only on a revision.
    expect(Object.keys(decisions()[0] as Decision).sort()).toEqual([
      "flag_id",
      "other_sentence",
      "other_skill",
      "recorded_at",
      "source",
      "verbatim",
      "voice_sentence",
      "voice_skill",
    ]);

    let message = "";
    try {
      await relayDecide(prefix, "The fact floor wins.");
    } catch (error) {
      message = (error as BungoError).message;
      expect(`${(error as BungoError).code}/${(error as BungoError).exit}`).toBe("flag_decided/2");
    }
    const oldId = idOf(decisions()[0] as Decision);
    expect(message).toContain(oldId.slice(0, 12));
    expect(message).toContain("No winner: both stay.");
    expect(message).toContain(`bungo setup decide --flag ${prefix} --supersede`);
    expect(decisions()).toHaveLength(1);

    // At a terminal the person is shown what they decided before.
    world.human.interactive = true;
    world.human.answers.push("The fact floor wins.", "y");
    const typed = await cmdSetup(world.deps, world.root, "decide", {
      flag: prefix,
      supersede: true,
    });
    expect(said()).toContain(`You decided before (${oldId.slice(0, 12)}`);
    expect(typed.text.join("\n")).toContain(`It supersedes ${oldId.slice(0, 12)}`);
    expect(decisions()[1]).toMatchObject({
      verbatim: "The fact floor wins.",
      source: { kind: "human", channel: "tty" },
      supersedes: oldId,
    });
  });

  test("--supersede records a new decision linked to the old one; both stay, the new one is current, and a chain never forks", async () => {
    const flagId = await flagged();
    const prefix = flagId.slice(0, 12);
    await relayDecide(prefix, "No winner: both stay.");
    const [first] = decisions() as [Decision];
    const firstBytes = JSON.stringify(first);

    const revised = await relayDecide(
      prefix,
      "C: put the subscribe sentence first, then the hashtag.",
      { supersede: true },
    );
    expect(revised.exit).toBe(0);
    expect(revised.data["supersedes"]).toBe(idOf(first));
    expect(revised.text.join("\n")).toContain(`supersedes ${idOf(first).slice(0, 12)}`);
    const [kept, second] = decisions() as [Decision, Decision];
    expect(JSON.stringify(kept)).toBe(firstBytes);
    expect(second).toMatchObject({
      flag_id: flagId,
      verbatim: "C: put the subscribe sentence first, then the hashtag.",
      supersedes: idOf(first),
      source: { kind: "relayed", said_at: "chat" },
    });

    const shown = await status();
    expect(shown).toMatchObject({ contradictions_unresolved: 0 });
    expect(shown["decisions"]).toMatchObject([
      { id: idOf(first), state: "superseded", superseded_by: idOf(second) },
      { id: idOf(second), state: "current", supersedes: idOf(first) },
    ]);
    const text = (await cmdSetup(world.deps, world.root, "status", {})).text.join("\n");
    expect(text).toContain(`${idOf(second).slice(0, 12)} is current`);
    expect(text).toContain(`supersedes ${idOf(first).slice(0, 12)}`);
    expect(cmdLock(world.deps, world.root, { check: true })).toMatchObject({
      exit: 0,
      data: { status: "ok" },
    });
    expect(cmdLock(world.deps, world.root, { check: false }).exit).toBe(0);
    expect(cmdLock(world.deps, world.root, { check: true }).exit).toBe(0);
    expect(await status()).toMatchObject({ contradictions_unresolved: 0 });

    // Only the current words can go to the voice log, each under its own ref.
    const words = personWords(openProject(world.root), loadSetup(openProject(world.root)))
      .filter((w) => w.kind === "contradiction-decision")
      .map((w) => w.text);
    expect(words).toEqual(["C: put the subscribe sentence first, then the hashtag."]);

    // Revising again supersedes the current one, never the first.
    const third = await relayDecide(prefix, "Hashtag first after all.", { supersede: true });
    expect(third.data["supersedes"]).toBe(idOf(second));
    const all = decisions();
    expect(all).toHaveLength(3);
    expect((await status())["decisions"]).toMatchObject([
      { id: idOf(first), state: "superseded", superseded_by: idOf(second) },
      { id: idOf(second), state: "superseded", superseded_by: idOf(all[2] as Decision) },
      { id: idOf(all[2] as Decision), state: "current", supersedes: idOf(second) },
    ]);
  });

  test("a flag whose sentence was removed can be decided, and revised after a new check has dropped it", async () => {
    const flagId = await flagged();
    const prefix = flagId.slice(0, 12);
    const voiceFile = path.join(world.root, "story-rules", "skills", "voice-demo", "SKILL.md");
    fs.writeFileSync(voiceFile, fs.readFileSync(voiceFile, "utf8").replace("Short sentences.", ""));
    cmdLock(world.deps, world.root, { check: false });
    expect(await status()).toMatchObject({ contradictions_unresolved: 0 });

    const decided = await relayDecide(prefix, "No winner: both stay.");
    expect(decided.exit).toBe(0);
    expect(decisions()).toMatchObject([
      { flag_id: flagId, voice_sentence: "Short sentences.", verbatim: "No winner: both stay." },
    ]);

    // The voice is confirmed again and checked again: the flag leaves the record.
    world.human.interactive = true;
    await confirmVoice();
    const again = await assist("voice-check");
    await answer(again, "voice-check.json", checkDoc(again, []));
    expect(readSetup<{ flags: unknown[] }>("voice-check.json").flags).toEqual([]);
    world.human.interactive = false;

    // The decision on record still names it, so it can be revised.
    const revised = await relayDecide(prefix, "The sentence is gone; the fact floor wins.", {
      supersede: true,
    });
    expect(revised.exit).toBe(0);
    expect(decisions()).toMatchObject([
      { flag_id: flagId },
      {
        flag_id: flagId,
        voice_sentence: "Short sentences.",
        other_skill: "house/fact-floor",
        supersedes: idOf(decisions()[0] as Decision),
      },
    ]);
    expect(await code(() => relayDecide("zzzz", "Both stay."))).toBe("flag_not_found/2");
  });
});
