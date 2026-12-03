import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { draftState } from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import { feedbackConfirmed, unconfirmedReplays } from "../../src/core/feedback.ts";
import { fromPerson } from "../../src/core/next.ts";
import {
  cmdAccept,
  cmdDraft,
  cmdFeel,
  cmdGoal,
  type CommandResult,
  type FeelOptions,
} from "../../src/host/commands.ts";
import { loadStory, openProject } from "../../src/host/project.ts";
import {
  draftAgent,
  type DraftScript,
  FEEDBACK_FIXTURES,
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
import { listDraftRuns } from "../../src/host/runs.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  // From here on nobody is at a terminal: the agent the person talks to drives bungo.
  world.human.interactive = false;
  world.human.asked.length = 0;
  world.human.said.length = 0;
});
afterEach(() => world.cleanup());

async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a bungo error");
}

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
const feel = (options: FeelOptions): Promise<CommandResult> =>
  cmdFeel(world.deps, world.root, QUICK, options);
const all = (result: CommandResult): string => result.text.join("\n");
const records = (type: string) =>
  readStoryOf(world, QUICK).records.filter((r) => r["type"] === type);
const story = () => loadStory(openProject(world.root), QUICK);

const WORDS = "v2 is closer, because the first one is boring. Keep my line: tonight's last job.";
const CHAT = "chat, 2026-12-01";

/** What the fake extractor takes from those words: two entries, and a question for every other field. */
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

describe("a goal the person said, relayed word for word", () => {
  const answers = {
    audience: "People who build alone and ship at night",
    desired_action: "Try the habit tonight",
    takeaway: "Starting is the expensive part",
  };

  test("it is recorded as theirs, marked as relayed, with where they said it and the digest of the words", async () => {
    const result = await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers,
    });
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const goal = records("goal").at(-1) as {
      answers: Record<string, string>;
      source: { kind: string; said_at: string; words_sha256: string; recorded_by: string };
    };
    expect(goal.answers).toEqual(answers);
    expect(goal.source).toMatchObject({
      kind: "relayed",
      channel: "relay",
      said_at: CHAT,
      recorded_by: "bungo-host",
    });
    expect(goal.source.words_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(all(result)).toContain(`relayed from "${CHAT}"`);
    expect(all(result)).toContain('who it is for: "People who build alone and ship at night"');
    // It is the goal the next round is written for, like one typed at a terminal.
    draftAgent(world);
    const round = await draft();
    expect((round.data["draft"] as { goal: { from: string } }).goal.from).toBe("story");
    const run = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    expect(
      (packetOf(world, run?.run_id as string)["goal"] as { answers: unknown }).answers,
    ).toEqual(answers);
  });

  test("a first goal with only a takeaway takes the project's default for the other two", async () => {
    await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: { takeaway: "Starting is the expensive part" },
    });
    const goal = records("goal").at(-1) as {
      answers: Record<string, string>;
      kept_project_default: string[];
    };
    expect(goal.answers).toEqual({
      audience: "Solo builders",
      desired_action: "Reply with their own example",
      takeaway: "Starting is the expensive part",
    });
    expect(goal.kept_project_default).toEqual(["audience", "desired_action"]);
    expect((goal as Record<string, unknown>)["kept_story_goal"]).toBeUndefined();
  });

  test("all three answers given: nothing is kept from anywhere", async () => {
    await cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT, answers });
    const goal = records("goal").at(-1) as Record<string, unknown>;
    expect(goal["answers"]).toEqual(answers);
    expect(goal["kept_project_default"]).toEqual([]);
    expect(goal["kept_story_goal"]).toBeUndefined();
  });

  test("a goal given again with only a takeaway keeps this story's earlier audience and action, not the project's default", async () => {
    await cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT, answers });
    const first = records("goal").at(-1) as { id: string };
    const result = await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: { takeaway: "Start before you are ready" },
    });
    const goal = records("goal").at(-1) as Record<string, unknown>;
    expect(goal["answers"]).toEqual({
      audience: "People who build alone and ship at night",
      desired_action: "Try the habit tonight",
      takeaway: "Start before you are ready",
    });
    expect(goal["kept_project_default"]).toEqual([]);
    expect(goal["kept_story_goal"]).toEqual({
      id: first.id,
      answers: ["audience", "desired_action"],
    });
    // Only the words given this time are the relay's words.
    expect((goal["source"] as { words_sha256: string }).words_sha256).toBe(
      createHash("sha256")
        .update(JSON.stringify([["takeaway", "Start before you are ready"]]))
        .digest("hex"),
    );
    expect(result.text.join("\n")).toContain(
      'who it is for: "People who build alone and ship at night"',
    );
  });

  test("a relay says where the words were said and carries the words; a worker cannot relay", async () => {
    expect(await code(() => cmdGoal(world.deps, world.root, QUICK, "copy", { answers }))).toBe(
      "relay_needs_source/2",
    );
    expect(
      await code(() => cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT })),
    ).toBe("relay_needs_verbatim/2");
    expect(
      await code(() =>
        cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT, verbatim: "a goal" }),
      ),
    ).toBe("goal_takes_answers/2");
    const worker = { ...world.deps, env: { BUNGO_RUN_ID: "some-run" } };
    expect(
      await code(() => cmdGoal(worker, world.root, QUICK, "copy", { relayedFrom: CHAT, answers })),
    ).toBe("host_only/3");
    expect(records("goal")).toEqual([]);
    // Without a relay and without a terminal, the refusal names the relayed form.
    try {
      await cmdGoal(world.deps, world.root, QUICK, "copy");
      throw new Error("expected a refusal");
    } catch (error) {
      expect((error as BungoError).code).toBe("needs_person");
      expect((error as Error).message).toContain(
        '--relayed-from "<where they said it>" --audience',
      );
    }
  });
});

describe("how a round reads, relayed word for word", () => {
  beforeEach(async () => {
    draftAgent(world, { extraction });
    await draft();
    world.progress.length = 0;
  });

  test("the words are recorded as the person's own and count the same as typed: the loop moves on and the voice log has them", async () => {
    const result = await feel({ relayedFrom: CHAT, verbatim: WORDS, direction: "2" });
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const reaction = records("reaction").at(-1) as {
      words: string;
      direction: { from: string; id: string };
      source: { kind: string; said_at: string; words_sha256: string };
    };
    expect(reaction.words).toBe(WORDS);
    expect(reaction.direction).toMatchObject({ from: "reviewer", id: "d2" });
    expect(reaction.source).toMatchObject({ kind: "relayed", said_at: CHAT });
    expect(fromPerson(reaction.source)).toBe(true);
    // The loop moves on exactly as after typed words.
    expect(draftState(story(), 3).next).toBe("draft");
    expect(result.data["draft"]).toEqual({ rounds: 1, next: "draft" });
    // The voice log holds the same words with the same source, and they count towards a principles update.
    const log = readVoiceLog(world);
    expect(log.at(-1)).toMatchObject({
      kind: "reaction",
      words: WORDS,
      source: { kind: "relayed", said_at: CHAT },
    });
    expect(all(result)).toContain("Voice log: 1 reaction(s) since the last principles update");
    expect(all(result)).toContain(`relayed from "${CHAT}"`);
    // No extractor is routed in the sample: the next round is written from the words alone.
    expect(all(result)).toContain("Next: bungo draft --story quick-story");
    const next = await draft();
    expect(next.data["round"]).toBe(2);
    const writer = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "write" && r.round === 2,
    );
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { reaction: { words: string; replayed_from?: string } };
    };
    expect(packet.draft.reaction.words).toBe(WORDS);
    // Not a replay: nothing marks the round as written from unconfirmed words.
    expect(packet.draft.reaction.replayed_from).toBeUndefined();
  });

  test("the words come from a flag or a file, never both, and never empty", async () => {
    const file = path.join(world.root, "said.txt");
    fs.writeFileSync(file, `${WORDS}\n`);
    expect(await code(() => feel({ relayedFrom: CHAT }))).toBe("relay_needs_verbatim/2");
    expect(await code(() => feel({ relayedFrom: CHAT, verbatim: "   " }))).toBe(
      "relay_needs_verbatim/2",
    );
    expect(await code(() => feel({ verbatim: WORDS }))).toBe("relay_needs_source/2");
    expect(await code(() => feel({ relayedFrom: " ", verbatim: WORDS }))).toBe(
      "relay_needs_source/2",
    );
    expect(await code(() => feel({ relayedFrom: CHAT, verbatim: WORDS, verbatimFile: file }))).toBe(
      "relay_one_verbatim/2",
    );
    expect(await code(() => feel({ relayedFrom: CHAT, verbatimFile: "nope.txt" }))).toBe(
      "relay_missing/2",
    );
    expect(records("reaction")).toEqual([]);
    await feel({ relayedFrom: CHAT, verbatimFile: file });
    expect((records("reaction").at(-1) as { words: string }).words).toBe(WORDS);
    // A worker inside a run cannot pass anything on as the person's.
    const worker = { ...world.deps, env: { BUNGO_RUN_ID: "some-run" } };
    expect(
      await code(() => cmdFeel(worker, world.root, QUICK, { relayedFrom: CHAT, verbatim: WORDS })),
    ).toBe("host_only/3");
  });

  test("with an extractor: the entries are proposed for a read-back, and what the person decides is relayed and recorded as confirmed", async () => {
    routeExtractor(world);
    const said = await feel({ relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    const text = all(said);
    expect(text).toContain(
      "An agent read the words and proposes 2 entries. Nothing counts until the person keeps it.",
    );
    // Each entry is numbered with its full text, which is what a relayed pick names it by.
    expect(text).toContain("  1) v1 is boring.\n     · why you decided");
    expect(text).toContain('     · your words: "because the first one is boring"');
    expect(text).toContain(
      "  2) tonight's last job\n     · your line, as the version you had in mind",
    );
    expect(text).toContain("  ?  how you read the material (`material_reading`):");
    expect(text).toContain("An entry you do not name is dropped.");
    expect((said.data["proposal"] as { entries: unknown[] }).entries).toHaveLength(2);
    expect((said.data["proposal"] as { items: unknown[] }).items).toEqual([
      { number: "1", text: "v1 is boring." },
      { number: "2", text: "tonight's last job" },
    ]);
    // Nothing of the proposal is on record yet.
    expect(records("feedback")).toEqual([]);

    const answer =
      "Keep the second, and the first should say v1 has no hook. Also: no rhetoric the sources do not say.";
    const decided = await feel({
      relayedFrom: CHAT,
      verbatim: answer,
      keepText: ["  tonight's\nlast job "],
      editText: ["v1 is boring.=v1 has no hook"],
      add: ["rhetoric=No rhetoric the sources do not say"],
      needsSourceQuote: true,
    });
    expect(decided.exit).toBe(0);
    const feedback = records("feedback").at(-1) as {
      status: string;
      source: { kind: string; said_at: string };
      entries: { id: string; field: string; origin: string; text: string; anchor?: unknown }[];
      questions: { field: string; answered: boolean }[];
    };
    expect(feedback.status).toBe("confirmed");
    expect(feedback.source).toMatchObject({ kind: "relayed", said_at: CHAT });
    expect(feedback.entries.map((e) => `${e.id}:${e.field}:${e.origin}`)).toEqual([
      "f1:rationale:edited",
      "f2:own_version:extracted",
      "f3:rhetoric:answered",
    ]);
    expect(feedback.entries[0]?.text).toBe("v1 has no hook");
    // What was picked is stored as the person was shown it, and as matched by content.
    expect((feedback as unknown as { picked: unknown }).picked).toEqual([
      { text: "v1 is boring.", matched_by: "content", entry: "f1" },
      { text: "tonight's last job", matched_by: "content", entry: "f2" },
    ]);
    expect(feedback.entries[2]?.anchor).toEqual({ description: "", requires_source_quote: true });
    expect(feedback.questions.find((q) => q.field === "rhetoric")?.answered).toBe(true);
    expect(feedbackConfirmed(feedback as never)).toBe(true);
    // The points reach the voice log as the person's, with the words in which they confirmed.
    const points = readVoiceLog(world).filter((e) => e["kind"] !== "reaction");
    expect(points.map((e) => e["kind"])).toEqual(["rationale", "rhetoric"]);
    expect(points[0]).toMatchObject({ confirmation: answer, source: { kind: "relayed" } });
    // The next round answers each entry, with nothing marked as unconfirmed.
    expect(all(decided)).toContain("the writer answers each entry; the reviewer checks each");
    await draft();
    const writer = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "write" && r.round === 2,
    );
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { feedback: { status: string; entries: unknown[] } };
    };
    expect(packet.draft.feedback).toMatchObject({ status: "confirmed" });
    expect(packet.draft.feedback.entries).toHaveLength(3);
  });

  test("nothing is kept by default: an entry that is not named is dropped, and a text that names no entry is refused", async () => {
    routeExtractor(world);
    await feel({ relayedFrom: CHAT, verbatim: WORDS });
    const mismatch = await failure(() =>
      feel({ relayedFrom: CHAT, verbatim: "ok", keepText: ["2"] }),
    );
    expect(`${mismatch.code}/${mismatch.exit}`).toBe("pick_mismatch/2");
    expect(mismatch.message).toContain("  1) v1 is boring.");
    expect(mismatch.message).toContain("  2) tonight's last job");
    expect(mismatch.message).toContain(`bungo feel --story ${QUICK} --relayed-from "${CHAT}"`);
    expect((mismatch.details as { items: unknown[] }).items).toHaveLength(2);
    // Not a part of it, and not another case.
    for (const text of ["v1 is boring", "V1 IS BORING."])
      expect(await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", keepText: [text] }))).toBe(
        "pick_mismatch/2",
      );
    expect(await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", keepText: [" "] }))).toBe(
      "pick_needs_text/2",
    );
    expect(
      await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", editText: ["v1 is boring."] })),
    ).toBe("invalid_edit/2");
    expect(
      await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", editText: ["v1 is boring.="] })),
    ).toBe("invalid_edit/2");
    expect(
      await code(() =>
        cmdFeel({ ...world.deps, env: { BUNGO_RUN_ID: "some-run" } }, world.root, QUICK, {
          relayedFrom: CHAT,
          verbatim: "ok",
          keepText: ["v1 is boring."],
        }),
      ),
    ).toBe("host_only/3");
    expect(await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", add: ["mood=fine"] }))).toBe(
      "invalid_addition/2",
    );
    expect(records("feedback")).toEqual([]);
    await feel({ relayedFrom: CHAT, verbatim: "None of that is what I meant.", noEntries: true });
    const feedback = records("feedback").at(-1) as { status: string; entries: unknown[] };
    expect(feedback).toMatchObject({ status: "confirmed", entries: [] });
    // Decided once: there is nothing left to decide for these words.
    expect(
      await code(() => feel({ relayedFrom: CHAT, verbatim: "ok", keepText: ["v1 is boring."] })),
    ).toBe("no_entries_to_decide/3");
  });
});

describe("entries named by their text (D-14)", () => {
  test("two entries with the same text are not told apart; a stale proposal's text is refused", async () => {
    routeExtractor(world);
    draftAgent(world, {
      extraction: (said) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: said.reaction,
        entries: [
          { field: "rationale", quote: "because the first one is boring", text: "Too flat." },
          { field: "blind_spots", quote: "tonight's last job", text: "Too  flat." },
          { field: "own_version", quote: "tonight's last job", text: "tonight's last job" },
        ],
        questions: FIELD_QUESTIONS.filter((q) =>
          ["material_reading", "rhetoric"].includes(q.field),
        ),
      }),
    });
    await draft();
    await feel({ relayedFrom: CHAT, verbatim: WORDS });
    const refused = await failure(() =>
      feel({ relayedFrom: CHAT, verbatim: "the flat one", keepText: ["Too flat."] }),
    );
    expect(`${refused.code}/${refused.exit}`).toBe("pick_ambiguous/2");
    expect(refused.message).toContain("is the text of 2 entries (1, 2)");
    expect(refused.message).toContain("  1) Too flat.");
    expect(refused.message).toContain("  2) Too  flat.");
    // A text the person was never read back is not one of these entries.
    expect(
      await code(() => feel({ relayedFrom: CHAT, verbatim: "that", keepText: ["v1 is boring."] })),
    ).toBe("pick_mismatch/2");
    expect(records("feedback")).toEqual([]);
    // The unique one is kept, and stored as it was read back.
    await feel({
      relayedFrom: CHAT,
      verbatim: "keep my line",
      keepText: ["tonight's last job"],
    });
    const feedback = records("feedback").at(-1) as {
      entries: { field: string; text: string }[];
      picked: unknown;
    };
    expect(feedback.entries.map((e) => e.field)).toEqual(["own_version"]);
    expect(feedback.picked).toEqual([
      { text: "tonight's last job", matched_by: "content", entry: "f1" },
    ]);
  });
});

describe("a replay nobody confirmed can be confirmed by what the person says to their agent", () => {
  const REPLAY_FILE = path.join(FEEDBACK_FIXTURES, "round1-reaction.txt");
  beforeEach(async () => {
    routeExtractor(world);
    draftAgent(world, {
      extraction: (said) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: said.reaction,
        entries: [],
        questions: FIELD_QUESTIONS,
      }),
    });
    await draft();
    await feel({ replay: REPLAY_FILE, replaySource: "an old chat log" });
  });

  test("it comes first: the words are shown for the person, and nothing else is recorded until they answer", async () => {
    expect(unconfirmedReplays(story())).toHaveLength(1);
    try {
      await feel({ relayedFrom: CHAT, verbatim: "Looks good." });
      throw new Error("expected a refusal");
    } catch (error) {
      expect((error as BungoError).code).toBe("replay_unconfirmed");
      expect((error as Error).message).toContain('were replayed from "an old chat log"');
      expect((error as Error).message).toContain("--replayed-words mine");
    }
    expect(records("reaction")).toHaveLength(1);
  });

  test("theirs: the replay is confirmed, and only now do its words reach the voice log", async () => {
    expect(readVoiceLog(world)).toEqual([]);
    expect(
      await code(() =>
        feel({ relayedFrom: CHAT, verbatim: "Yes, that is what I said.", replayedWords: "mine" }),
      ),
    ).toBe("entries_undecided/2");
    const result = await feel({
      relayedFrom: CHAT,
      verbatim: "Yes, that is what I said.",
      replayedWords: "mine",
      noEntries: true,
    });
    expect(result.exit).toBe(0);
    expect(unconfirmedReplays(story())).toEqual([]);
    const feedback = records("feedback").at(-1) as {
      status: string;
      confirms: string;
      source: { kind: string };
    };
    expect(feedback).toMatchObject({ status: "confirmed", source: { kind: "relayed" } });
    expect(feedback.confirms).toBe((records("feedback")[0] as { id: string }).id);
    expect(readVoiceLog(world).at(-1)).toMatchObject({
      kind: "reaction",
      source: { kind: "relayed", said_at: CHAT },
      origin: { replayed: true },
    });
    expect(all(result)).toContain(
      'the words replayed from "an old chat log" are the person\'s own',
    );
  });

  test("not theirs: the replay is set aside, and the round waits for what they do say", async () => {
    const result = await feel({
      relayedFrom: CHAT,
      verbatim: "I never said that.",
      replayedWords: "not-mine",
    });
    expect((records("feedback").at(-1) as { status: string }).status).toBe("disowned");
    expect(result.data["draft"]).toEqual({ rounds: 1, next: "feel" });
    expect(readVoiceLog(world)).toEqual([]);
    expect(
      await code(() =>
        feel({ relayedFrom: CHAT, verbatim: "x", replayedWords: "mine", noEntries: true }),
      ),
    ).toBe("no_replay_to_confirm/2");
  });
});

describe("an acceptance the person said, relayed word for word", () => {
  beforeEach(async () => {
    draftAgent(world);
    await draft();
  });

  test("it is their decision, recorded as theirs: the piece is accepted and the text is written out", async () => {
    const result = await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v2",
      relayedFrom: CHAT,
      verbatim: "Take the second one. Ship it.",
    });
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    const acceptance = records("acceptance").at(-1) as {
      variant: string;
      verbatim: string;
      source: { kind: string; said_at: string };
      output: string;
    };
    expect(acceptance).toMatchObject({
      variant: "v2",
      verbatim: "Take the second one. Ship it.",
      source: { kind: "relayed", said_at: CHAT },
    });
    expect(draftState(story(), 3).next).toBe("accepted");
    expect(fs.readFileSync(path.join(world.root, acceptance.output), "utf8")).toContain(
      "Variant 2 text",
    );
    expect(all(result)).toContain(`relayed from "${CHAT}": "Take the second one. Ship it."`);
  });

  test("which variant, and their words, are both needed; the agent does not choose for them", async () => {
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: "The second." }),
      ),
    ).toBe("variant_required/2");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, { variant: "v2", relayedFrom: CHAT }),
      ),
    ).toBe("relay_needs_verbatim/2");
    expect(
      await code(() =>
        cmdAccept(world.deps, world.root, QUICK, {
          variant: "v9",
          relayedFrom: CHAT,
          verbatim: "ok",
        }),
      ),
    ).toBe("unknown_variant/2");
    expect(records("acceptance")).toEqual([]);
  });
});

describe("relayed words on the command line", () => {
  const cli = async (argv: string[]): Promise<{ code: number; out: string; err: string }> => {
    const out: string[] = [];
    const err: string[] = [];
    const exit = await main(
      [...argv, "--project", world.root],
      world.deps,
      (line) => out.push(line),
      (line) => err.push(line),
    );
    return { code: exit, out: out.join("\n"), err: err.join("\n") };
  };

  test("goal, feel and accept take the person's words with nobody at a terminal", async () => {
    const goal = await cli([
      "goal",
      "--story",
      QUICK,
      "--relayed-from",
      "chat",
      "--audience",
      "Night shippers",
      "--desired-action",
      "Try it tonight",
      "--takeaway",
      "Starting is the cost",
      "--json",
    ]);
    expect(goal.code).toBe(0);
    expect(JSON.parse(goal.out)).toMatchObject({
      ok: true,
      goal: {
        answers: { audience: "Night shippers" },
        source: { kind: "relayed", said_at: "chat" },
      },
    });
    draftAgent(world);
    await draft();
    const said = await cli([
      "feel",
      "--story",
      QUICK,
      "--relayed-from",
      "chat",
      "--verbatim",
      WORDS,
      "--direction",
      "slower, one example",
      "--json",
    ]);
    expect(said.code).toBe(0);
    expect(JSON.parse(said.out)).toMatchObject({
      relayed: true,
      reaction: {
        words: WORDS,
        direction: { from: "person", words: "slower, one example" },
        source: { kind: "relayed" },
      },
    });
    await draft();
    const accepted = await cli([
      "accept",
      "--story",
      QUICK,
      "--variant",
      "v1",
      "--relayed-from",
      "chat",
      "--verbatim",
      "The first one, as it is.",
    ]);
    expect(accepted.code).toBe(0);
    expect(accepted.out).toContain("Recorded: the person accepted variant v1 of round 2");
    // Without the relay flags, and with nobody at a terminal, the refusal says how to relay.
    const refused = await cli(["feel", "--story", QUICK]);
    expect(refused.code).toBe(3);
    expect(refused.err).toContain(
      '--relayed-from "<where they said it>" --verbatim "<their exact words>"',
    );
  });
});
