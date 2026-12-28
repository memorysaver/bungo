import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { draftState } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  type CommandResult,
  type FeelOptions,
} from "../../src/host/commands.ts";
import { loadStory, openProject } from "../../src/host/project.ts";
import { listDraftRuns, listFeelRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  FIELD_QUESTIONS,
  makeWorld,
  packetOf,
  QUICK,
  readStoryOf,
  readVoiceLog,
  recordSetupGoal,
  routeExtractor,
  type World,
} from "../helpers.ts";

// A held proposal of `bungo feel` can be decided, or set aside, by naming its
// run, also once the piece is accepted; neither reopens it.

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  world.human.interactive = false;
  world.human.asked.length = 0;
  world.human.said.length = 0;
  draftAgent(world, { extraction });
  routeExtractor(world);
  await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
});
afterEach(() => world.cleanup());

const WORDS = "v2 is closer, because the first one is boring. Keep my line: tonight's last job.";
const CHAT = "chat, 2026-12-01";

const extraction: NonNullable<DraftScript["extraction"]> = (said) => ({
  schema: "bungo-feedback-extract/v1",
  reaction: said.reaction,
  entries: said.words.includes("boring")
    ? [
        { field: "rationale", quote: "because the first one is boring", text: "v1 is boring." },
        { field: "own_version", quote: "tonight's last job", text: "tonight's last job" },
      ]
    : [],
  questions: FIELD_QUESTIONS.filter(
    (q) => !said.words.includes("boring") || !["rationale", "own_version"].includes(q.field),
  ),
});

const feel = (options: FeelOptions): Promise<CommandResult> =>
  cmdFeel(world.deps, world.root, QUICK, options);
const all = (result: CommandResult): string => result.text.join("\n");
const records = (type: string) =>
  readStoryOf(world, QUICK).records.filter((r) => r["type"] === type);
const story = () => loadStory(openProject(world.root), QUICK);
const feelRuns = () => listFeelRuns(openProject(world.root), QUICK);

async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a bungo error");
}

/** The person reacts (the extractor's proposal is held), then accepts v2 before deciding the entries. */
async function heldThenAccepted(): Promise<string> {
  const said = await feel({ relayedFrom: CHAT, verbatim: WORDS });
  expect(said.exit).toBe(0);
  const held = feelRuns().filter((r) => r.state === "held");
  expect(held).toHaveLength(1);
  const accepted = await cmdAccept(world.deps, world.root, QUICK, {
    variant: "v2",
    relayedFrom: CHAT,
    verbatim: "Take the second one.",
  });
  expect(accepted.exit).toBe(0);
  expect(draftState(story(), 3).next).toBe("accepted");
  return held[0]?.run_id as string;
}

/** What must not move when a held run is decided or dropped. */
function loopSnapshot(): unknown {
  return {
    reactions: records("reaction"),
    acceptances: records("acceptance"),
    drafts: records("draft"),
    state: draftState(story(), 3),
  };
}

describe("principle convergence around a held proposal and an acceptance (D-59)", () => {
  test("an acceptance that fails to get a proposal stands; feel deciding a held run offers it, and next after the acceptance names it", async () => {
    const said = await feel({ relayedFrom: CHAT, verbatim: WORDS });
    expect(all(said)).toContain("Principle convergence pending");
    const runId = feelRuns().find((r) => r.state === "held")?.run_id as string;
    const accepted = await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v2",
      relayedFrom: CHAT,
      verbatim: "Take the second one.",
    });
    expect(all(accepted)).not.toContain("Principle convergence");
    const decided = await feel({
      run: runId,
      relayedFrom: CHAT,
      verbatim: "Keep the first one.",
      keepText: ["v1 is boring."],
    });
    expect(all(decided)).toContain("Principle convergence pending");
    expect(all(decided)).toContain("bungo setup converge waits for it and goes on");
  });
});

describe("a held proposal after the piece was accepted", () => {
  test("without --run nothing can be decided, and the refusal names the held run, --run and --drop", async () => {
    const runId = await heldThenAccepted();
    const refused = await failure(() =>
      feel({ relayedFrom: CHAT, verbatim: "None of them.", noEntries: true }),
    );
    expect(`${refused.code}/${refused.exit}`).toBe("no_entries_to_decide/3");
    expect(refused.message).toContain(runId);
    expect(refused.message).toContain(`--run ${runId}`);
    expect(refused.message).toContain("--drop");
    expect(refused.message).toContain("accepted");
    expect((refused.details as { held_runs: { run_id: string }[] }).held_runs).toEqual([
      expect.objectContaining({ run_id: runId }),
    ]);
    expect(records("feedback")).toEqual([]);
  });

  test("--run decides its entries for later pieces; the acceptance stands and nothing reopens", async () => {
    const runId = await heldThenAccepted();
    const before = loopSnapshot();
    const reaction = records("reaction").at(-1) as { id: string };
    const answer = "Keep the first one. The line was only for that piece.";
    const decided = await feel({
      run: runId,
      relayedFrom: CHAT,
      verbatim: answer,
      keepText: ["v1 is boring."],
    });
    expect(decided.exit).toBe(0);
    const feedback = records("feedback").at(-1) as {
      status: string;
      reaction: string;
      entries: { field: string; text: string }[];
      extraction: { run_id: string };
      source: { kind: string; said_at: string };
    };
    expect(feedback).toMatchObject({
      status: "confirmed",
      reaction: reaction.id,
      extraction: { run_id: runId },
      source: { kind: "relayed", said_at: CHAT },
    });
    expect(feedback.entries.map((e) => `${e.field}:${e.text}`)).toEqual([
      "rationale:v1 is boring.",
    ]);
    // The kept point reaches the voice log, for later pieces.
    expect(readVoiceLog(world).filter((e) => e["kind"] === "rationale")).toEqual([
      expect.objectContaining({ direction: "v1 is boring.", confirmation: answer }),
    ]);
    // No reaction, no acceptance and no round was added or changed: the piece stays accepted.
    expect(loopSnapshot()).toEqual(before);
    expect(decided.data["draft"]).toEqual({ rounds: 1, next: "accepted" });
    expect(decided.data["run"]).toBe(runId);
    expect(all(decided)).toContain("does not reopen");
    expect(feelRuns().find((r) => r.run_id === runId)?.state).toBe("adopted");
    // Decided once: a second decision is refused, with what was recorded.
    const again = await failure(() =>
      feel({ run: runId, relayedFrom: CHAT, verbatim: "ok", noEntries: true }),
    );
    expect(`${again.code}/${again.exit}`).toBe("run_already_decided/2");
    expect(again.message).toContain(records("feedback").at(-1)?.["id"] as string);
    // And the plain command no longer finds anything held.
    const none = await failure(() => feel({ relayedFrom: CHAT, verbatim: "ok", noEntries: true }));
    expect(none.code).toBe("no_entries_to_decide");
    expect(none.message).not.toContain("--run");
  });

  test("--run --no-entries keeps none of them", async () => {
    const runId = await heldThenAccepted();
    const before = loopSnapshot();
    await feel({ run: runId, relayedFrom: CHAT, verbatim: "None of that.", noEntries: true });
    expect(records("feedback").at(-1)).toMatchObject({ status: "confirmed", entries: [] });
    expect(loopSnapshot()).toEqual(before);
  });

  test("--run --drop sets the proposal aside with the person's words on record, and records no entry", async () => {
    const runId = await heldThenAccepted();
    const before = loopSnapshot();
    const logBefore = readVoiceLog(world);
    const words = "Forget that reading, it does not matter any more.";
    const dropped = await feel({ run: runId, drop: true, relayedFrom: CHAT, verbatim: words });
    expect(dropped.exit).toBe(0);
    const feedback = records("feedback").at(-1) as Record<string, unknown>;
    expect(feedback).toMatchObject({
      status: "dropped",
      entries: [],
      words,
      extraction: { run_id: runId },
      source: { kind: "relayed", said_at: CHAT },
    });
    expect(readVoiceLog(world)).toEqual(logBefore);
    expect(loopSnapshot()).toEqual(before);
    expect(feelRuns().find((r) => r.run_id === runId)?.state).toBe("dropped");
    expect(all(dropped)).toContain(`set aside what run ${runId} proposed`);
    const again = await failure(() =>
      feel({ run: runId, drop: true, relayedFrom: CHAT, verbatim: words }),
    );
    expect(`${again.code}/${again.exit}`).toBe("run_already_decided/2");
  });

  test("at a terminal, --run goes through the entries and --drop asks once", async () => {
    const runId = await heldThenAccepted();
    const before = loopSnapshot();
    world.human.interactive = true;
    // keep the first, delete the second, skip three questions, add nothing, confirm.
    world.human.answers.push("y", "d", "", "", "", "", "y");
    const decided = await feel({ run: runId });
    expect(decided.exit).toBe(0);
    expect(records("feedback").at(-1)).toMatchObject({
      status: "confirmed",
      source: { kind: "human" },
    });
    expect(loopSnapshot()).toEqual(before);
  });
});

describe("a held proposal of a round that still waits", () => {
  test("dropped, the next round is written from the words alone, with no feedback in its packet", async () => {
    await feel({ relayedFrom: CHAT, verbatim: WORDS });
    const runId = feelRuns()[0]?.run_id as string;
    await feel({ run: runId, drop: true, relayedFrom: CHAT, verbatim: "Skip the entries." });
    expect(draftState(story(), 3).next).toBe("draft");
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const writer = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "write" && r.round === 2,
    );
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { reaction: { words: string }; feedback?: unknown };
    };
    expect(packet.draft.reaction.words).toBe(WORDS);
    expect(packet.draft.feedback).toBeUndefined();
  });
});

describe("flags of --run and --drop", () => {
  test("each wrong combination is refused before anything is recorded, with its own code", async () => {
    const runId = await heldThenAccepted();
    const before = readStoryOf(world, QUICK);
    const cases: [FeelOptions, string][] = [
      [{ drop: true, relayedFrom: CHAT, verbatim: "x" }, "drop_needs_run/2"],
      [
        { run: runId, drop: true, relayedFrom: CHAT, verbatim: "x", noEntries: true },
        "drop_with_entries/2",
      ],
      [
        { run: runId, drop: true, relayedFrom: CHAT, verbatim: "x", keepText: ["v1 is boring."] },
        "drop_with_entries/2",
      ],
      [
        { run: runId, drop: true, relayedFrom: CHAT, verbatim: "x", editText: ["v1 is boring.=y"] },
        "drop_with_entries/2",
      ],
      [
        { run: runId, drop: true, relayedFrom: CHAT, verbatim: "x", add: ["rationale=y"] },
        "drop_with_entries/2",
      ],
      [{ run: runId, relayedFrom: CHAT, verbatim: "x", direction: "2" }, "run_takes_no_reaction/2"],
      [
        { run: runId, relayedFrom: CHAT, verbatim: "x", replayedWords: "mine" },
        "run_takes_no_reaction/2",
      ],
      [{ run: runId, replay: "said.txt", replaySource: "chat" }, "run_takes_no_reaction/2"],
      [{ run: runId, relayedFrom: CHAT, verbatim: "x" }, "entries_undecided/2"],
      [{ run: runId, keepText: ["v1 is boring."] }, "needs_person/3"],
      [
        { run: "20261201-nope-0000", relayedFrom: CHAT, verbatim: "x", noEntries: true },
        "unknown_run/2",
      ],
    ];
    for (const [options, expected] of cases) {
      const refused = await failure(() => feel(options));
      expect(`${refused.code}/${refused.exit}`, JSON.stringify(options)).toBe(expected);
    }
    const unknown = await failure(() =>
      feel({ run: "20261201-nope-0000", relayedFrom: CHAT, verbatim: "x", noEntries: true }),
    );
    expect(unknown.message).toContain(runId);
    // A run of a draft step is not a held run of feel.
    const writer = listDraftRuns(openProject(world.root), QUICK)[0]?.run_id as string;
    const notFeel = await failure(() =>
      feel({ run: writer, relayedFrom: CHAT, verbatim: "x", noEntries: true }),
    );
    expect(`${notFeel.code}/${notFeel.exit}`).toBe("run_not_held_feel/2");
    expect(notFeel.message).toContain("step of draft round 1");
    expect(readStoryOf(world, QUICK)).toEqual(before);
  });

  test("on the command line: --drop belongs to feel, and setup standard still points at --drop-text", async () => {
    const runId = await heldThenAccepted();
    const cli = async (argv: string[]) => {
      const out: string[] = [];
      const err: string[] = [];
      const code = await main(
        [...argv, "--project", world.root],
        world.deps,
        (line) => out.push(line),
        (line) => err.push(line),
      );
      return { code, out: out.join("\n"), err: err.join("\n") };
    };
    const dropped = await cli([
      "feel",
      "--story",
      QUICK,
      "--run",
      runId,
      "--drop",
      "--relayed-from",
      "chat",
      "--verbatim",
      "Drop it.",
      "--json",
    ]);
    expect(dropped.code).toBe(0);
    expect(JSON.parse(dropped.out)).toMatchObject({
      run: runId,
      feedback: { status: "dropped", words: "Drop it." },
      draft: { next: "accepted" },
    });
    const standard = await cli(["setup", "standard", "--relayed-from", "chat", "--drop", "reach"]);
    expect(standard.code).toBe(2);
    expect(standard.err).toContain('--drop-text "<the item\'s text>"');
    const accept = await cli(["accept", "--story", QUICK, "--drop"]);
    expect(accept.code).toBe(2);
  });
});
