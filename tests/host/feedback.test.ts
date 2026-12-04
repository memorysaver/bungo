import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { sha256 } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdAccept,
  cmdApprove,
  cmdDraft,
  cmdFeel,
  cmdNext,
  cmdSetup,
  cmdStatus,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns, listFeelRuns } from "../../src/host/runs.ts";
import { main } from "../../src/cli.ts";
import {
  assistAndCollect,
  draftAgent,
  type DraftScript,
  editShared,
  FEEDBACK_FIXTURES,
  feedbackFixture,
  FIELD_QUESTIONS,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  readStoryOf,
  readVoiceLog,
  recordSetupGoal,
  routeExtractor,
  type World,
} from "../helpers.ts";

/** What a person really said after the first real round, byte for byte. */
const WORDS = feedbackFixture("round1-reaction.txt");
const REPLAY_FILE = path.join(FEEDBACK_FIXTURES, "round1-reaction.txt");
const SAID_AT = "chat with the editor, 2026-12-01";

/** A well-behaved extractor: the fixture's answer for the fixture's words, questions only for anything else. */
const extraction: NonNullable<DraftScript["extraction"]> = (feel) =>
  feel.words === WORDS
    ? { ...(JSON.parse(feedbackFixture("round1-extract.json")) as object), reaction: feel.reaction }
    : {
        schema: "bungo-feedback-extract/v1",
        reaction: feel.reaction,
        entries: [],
        questions: FIELD_QUESTIONS,
      };

const LINE_TRACED = "有人說：「機器過了才往下走，所以半夜也能出貨。」";
const LINE_NO_QUOTE = "也有人說，工廠是工程師的墳墓。";
const LINE_FABRICATED = "反對的人說：「流程越多越安心。」";
const TEXTS = [
  `軟體工廠 vs Claude Code：到底要不要自己蓋一座？\n${LINE_TRACED}\n${LINE_NO_QUOTE}`,
  `在 AI 時代，我們到底要不要做自己的軟體工廠。\n所以觀點有何不同？\n${LINE_FABRICATED}`,
];
/** What the reviewer reports for those variants: one real quote, one line it rejects, one quote it made up. */
const RHETORIC = [
  {
    variant: "v1",
    line: LINE_TRACED,
    entry: "f4",
    status: "traced",
    material: "material/testimony.md",
    quote: "機器過了才往下走，所以半夜也能出貨",
  },
  { variant: "v1", line: LINE_NO_QUOTE, entry: "f4", status: "rejected", note: "沒有人這樣說" },
  {
    variant: "v2",
    line: LINE_FABRICATED,
    entry: "f4",
    status: "traced",
    material: "testimony.md",
    quote: "流程越多越安心",
  },
];

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  routeExtractor(world);
  // Source material with two camps speaking, so a rhetorical line has real quotes to rest on.
  cmdStory({ ...world.deps, cwd: FEEDBACK_FIXTURES }, world.root, "add-material", {
    story: QUICK,
    material: ["testimony.md"],
    kind: "testimony",
  });
  world.human.asked.length = 0;
  world.human.said.length = 0;
});
afterEach(() => world.cleanup());

async function code(fn: () => unknown): Promise<string> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return `${error.code}/${error.exit}`;
    throw error;
  }
  return "no error";
}

const draft = (story = QUICK, dryRun = false): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, story, { dryRun });
const all = (result: CommandResult): string => result.text.join("\n");
const shown = (): string => world.progress.join("\n");
const story = () => readStoryOf(world, QUICK);
const draftRuns = (round: number) =>
  listDraftRuns(openProject(world.root), QUICK).filter((r) => r.round === round);
const feelRuns = () => listFeelRuns(openProject(world.root), QUICK);

/** Type the fixture's words, pick no direction, record; then go through the seven proposed entries. */
function typeTheFeedback(entries: string[]): void {
  world.human.answers.push(WORDS, "", "y", ...entries);
}
/** Keep six entries, reword the rhetoric one, delete the last, add one, record. */
const GO_THROUGH = [
  "y", // 1 how you read the material
  "y", // 2 why you decided it
  "y", // 3 your version: the subtitle
  "e", // 4 rhetoric: reword it, keep its condition and that it needs a source quote
  "要有修辭，但不要為了修辭而修辭。",
  "",
  "",
  "y", // 5 what you have not seen
  "y", // 6 your version: the title
  "d", // 7 a second rationale: not kept
  "2 兩派的對比才是重點", // one more, typed
  "",
  "y",
];

describe("feel: the words first, then what they come down to, entry by entry", () => {
  test("the owner's feedback, typed at a terminal: kept verbatim, taken apart by an extractor, confirmed by the person", async () => {
    const script = draftAgent(world, { played: [], texts: TEXTS, extraction });
    await draft();
    world.human.asked.length = 0;
    typeTheFeedback(GO_THROUGH);
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(script.played).toEqual(["brief", "write", "review", "extract"]);

    // 1. The words are on the ledger exactly as typed, with a human source.
    const [, reaction, feedback] = story().records as Record<string, unknown>[];
    expect(reaction).toMatchObject({
      type: "reaction",
      words: WORDS,
      source: { kind: "human", channel: "tty" },
    });

    // 2. The extractor ran in its own terminal, on the route the project gave it.
    const [run] = feelRuns();
    expect(run).toMatchObject({ role: "extractor", stage: "feel", state: "adopted", attempt: 1 });
    expect(world.hc.terminals.at(-1)?.params.argv).toEqual(
      expect.arrayContaining(["claude", "--dangerously-skip-permissions"]),
    );
    expect(world.hc.terminals.at(-1)?.params.labels).toMatchObject({
      bungo_stage: "feel",
      bungo_role: "extractor",
      bungo_story: QUICK,
    });
    const packet = packetOf(world, run?.run_id as string) as {
      stage: string;
      role: string;
      route: { model: string };
      feel: { words: string; reaction: string };
      inputs: { name: string }[];
    };
    expect(packet).toMatchObject({
      stage: "feel",
      role: "extractor",
      route: { model: "example-reading-model" },
      feel: { words: WORDS, reaction: reaction?.["id"] },
    });
    expect(packet.inputs.map((i) => i.name)).toEqual([
      "reaction",
      "previous/write/variants.json",
      "previous/review/review.json",
    ]);
    const prompt = promptOf(world, run?.run_id as string);
    expect(prompt).toContain("## What the person said about round 1");
    expect(prompt).toContain("> (2) 副標要講：所以觀點有何不同？");
    expect(prompt).toContain("## The five fields");
    for (const field of ["material_reading", "rationale", "rhetoric", "own_version", "blind_spots"])
      expect(prompt).toContain(`- \`${field}\`: `);
    expect(prompt).toContain("You propose and the person decides");
    expect(shown()).toContain("extract: starting claude example-reading-model (medium), attempt 1");
    expect(shown()).toContain("extract: done, verified and held");

    // 3. The person was shown every entry with their own words, and asked the same way each time.
    const said = world.human.said.join("\n");
    expect(said).toContain("── What your words come down to. Story quick-story, round 1 ──");
    expect(said).toContain(
      "An agent read your words and proposes 7 entries. Nothing counts until you keep it.",
    );
    expect(said).toContain("4 of 7 · rhetoric you want, and what it is tied to");
    expect(said).toContain('  your words: "希望文案裡有修辭技巧，但必須基於這些人的現身說法"');
    expect(said).toContain("  tied to:    必須基於這些人的現身說法");
    expect(said).toContain("every rhetorical line must rest on a real quote in the material: yes");
    expect(said).toContain("  your line:  在 AI 時代，我們到底要不要做自己的軟體工廠。");
    expect(world.human.asked.filter((q) => q.startsWith("Keep it?"))).toEqual(
      Array.from({ length: 7 }, () => "Keep it? [y] keep  ·  [e] edit  ·  [d] delete"),
    );
    expect(world.human.asked.at(-1)).toBe("Record this? [y] record  ·  [n] cancel");

    // 4. What is recorded is what the person kept, reworded and added: host-written, with a human source.
    expect(feedback).toMatchObject({
      type: "feedback",
      status: "confirmed",
      reaction: reaction?.["id"],
      round: 1,
      source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
      extraction: { run_id: run?.run_id, tree_sha256: run?.tree_sha256 },
    });
    const entries = feedback?.["entries"] as {
      id: string;
      field: string;
      text: string;
      quote: string | null;
      origin: string;
      anchor?: unknown;
      proposed?: unknown;
    }[];
    expect(entries.map((e) => `${e.id}:${e.field}:${e.origin}`)).toEqual([
      "f1:material_reading:extracted",
      "f2:rationale:extracted",
      "f3:own_version:extracted",
      "f4:rhetoric:edited",
      "f5:blind_spots:extracted",
      "f6:own_version:extracted",
      "f7:rationale:added",
    ]);
    // Every quote is a span of exactly what was typed.
    for (const entry of entries.slice(0, 6)) expect(WORDS).toContain(entry.quote as string);
    expect(entries[3]).toMatchObject({
      text: "要有修辭，但不要為了修辭而修辭。",
      anchor: { description: "必須基於這些人的現身說法", requires_source_quote: true },
      proposed: { text: "文案要有修辭技巧。" },
    });
    expect(entries[6]).toMatchObject({ text: "兩派的對比才是重點", quote: null });
    const evidence = ((feedback ?? {})["extraction"] as { evidence: string }).evidence;
    expect(
      fs.existsSync(path.join(world.root, ...evidence.split("/"), "candidate", "feedback.json")),
    ).toBe(true);

    // 5. Rationale and rhetoric entries are filed in the voice log, by kind, next to the words.
    expect(readVoiceLog(world).map((e) => e["kind"])).toEqual([
      "reaction",
      "rationale",
      "rhetoric",
      "rationale",
    ]);
    expect(readVoiceLog(world)[2]).toMatchObject({
      direction: "要有修辭，但不要為了修辭而修辭。",
      words: "希望文案裡有修辭技巧，但必須基於這些人的現身說法",
      anchor: { requires_source_quote: true },
      origin: { story: QUICK, round: 1, reaction: reaction?.["id"] },
      source: { kind: "human" },
    });
    const text = all(result);
    expect(text).toContain("Recorded: your reaction to round 1 of story quick-story");
    expect(text).toContain(
      "Recorded: 7 entries you confirmed (1 material_reading · 2 rationale · 1 rhetoric · 2 own_version · 1 blind_spots)",
    );
    expect(text).toContain("Recorded: 3 of them (rationale, rhetoric) in the project's voice log");
    expect(text).toContain(
      "Next: bungo draft --story quick-story   (the writer answers each entry; the reviewer checks each)",
    );
    expect(all(cmdStatus(world.deps, world.root, { story: QUICK }))).toContain(
      "feel/extractor  adopted",
    );
  });

  test("the next round: the writer is given every entry to answer, the reviewer speaks to each, and lines without a real quote are rejected", async () => {
    draftAgent(world, { texts: TEXTS, extraction, rhetoric: RHETORIC, answered: "answered" });
    await draft();
    typeTheFeedback(GO_THROUGH);
    await cmdFeel(world.deps, world.root, QUICK);
    world.progress.length = 0;
    const second = await draft();
    expect(second.exit).toBe(0);

    // Shown, not asked: what the round is written from.
    expect(shown()).toContain(
      "feedback:    7 entries (1 material_reading · 2 rationale · 1 rhetoric · 2 own_version · 1 blind_spots), confirmed by the person; the writer answers each, the reviewer checks each",
    );
    expect(shown()).toContain(
      "rhetoric:    every rhetorical line needs a real quote in the material; lines without one are rejected",
    );

    const [, writer, reviewer] = draftRuns(2);
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { feedback: { status: string; entries: { id: string; field: string }[] } };
      inputs: { name: string; path: string }[];
    };
    expect(packet.draft.feedback.status).toBe("confirmed");
    expect(packet.draft.feedback.entries.map((e) => `${e.id}:${e.field}`)).toEqual([
      "f1:material_reading",
      "f2:rationale",
      "f3:own_version",
      "f4:rhetoric",
      "f5:blind_spots",
      "f6:own_version",
      "f7:rationale",
    ]);
    expect(packet.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["reaction", "feedback", "material/testimony.md"]),
    );
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain("## What the person's feedback comes down to: answer each of these");
    expect(prompt).toContain("- `f1` [how you read the material] 素材的衝突是兩派人");
    expect(prompt).toContain("- `f3` [the version you had in mind] 所以觀點有何不同？");
    expect(prompt).toContain(
      "- `f4` [rhetoric you want, and what it is tied to] 要有修辭，但不要為了修辭而修辭。",
    );
    expect(prompt).toContain("  tied to this condition: 必須基於這些人的現身說法");
    expect(prompt).toContain(
      "- `f6` [the version you had in mind] 在 AI 時代，我們到底要不要做自己的軟體工廠。",
    );
    expect(prompt).toContain("- `f7` [why you decided it] 兩派的對比才是重點");
    expect(prompt).toContain("The person has not seen this. Fill it in from the material");
    expect(prompt).toContain("This is the person's own line.");
    expect(prompt).toContain("Every variant answers every entry.");
    expect(prompt).toContain("A rhetorical line with no such quote is rejected");

    const review = promptOf(world, reviewer?.run_id as string);
    expect(review).toContain("## The person's feedback, entry by entry");
    expect(review).toContain("`f4` needs a source quote");
    expect(review).toContain('"feedback":[{"entry":"<entry id>"');
    expect(review).toContain('"rhetoric":[{"variant":"<variant id>"');
    expect(reviewer?.feedback_entries).toHaveLength(7);

    // The person reads: every entry with what each variant did about it, then the rhetoric check.
    const text = all(second);
    expect(text).toContain("── Your feedback, entry by entry: did each variant answer it? ──");
    expect(text).toContain("the version you had in mind: 所以觀點有何不同？");
    expect(text).toContain("  v2 answered: v2 on f3");
    expect(text).toContain(
      "── Rhetoric check: every rhetorical line needs a real quote in the material ──",
    );
    expect(text).toContain("REJECTED, no source quote: 2 line(s)");
    expect(text).toContain(`  ✗ v1: "${LINE_NO_QUOTE}"`);
    expect(text).toContain("      the reviewer found no quote for it in the material");
    // The reviewer said this one was traced. The host looked the quote up and it is not there.
    expect(text).toContain(`  ✗ v2: "${LINE_FABRICATED}"`);
    expect(text).toContain(
      '      the quote the reviewer cited is not in testimony.md: "流程越多越安心"',
    );
    expect(text).toContain("Traced to the material: 1 line(s)");
    expect(text).toContain(`  ✓ v1: "${LINE_TRACED}"`);
    expect(text).toContain('      testimony.md: "機器過了才往下走，所以半夜也能出貨"');
    expect(text).toContain(
      "2 rhetorical line(s) rest on no real quote in the material and are rejected",
    );
    expect(second.data["rejected_lines"]).toHaveLength(2);

    // The host's own check is on the ledger with the round.
    const record = story().records.at(-1) as {
      type: string;
      feedback: string;
      rhetoric_check: { status: string; why?: string }[];
    };
    expect(record.type).toBe("draft");
    expect(record.feedback).toBe((story().records[2] as { id: string }).id);
    expect(record.rhetoric_check.map((l) => `${l.status}:${l.why ?? ""}`)).toEqual([
      "traced:",
      "rejected:reviewer",
      "rejected:quote_not_found",
    ]);
    // feel shows the same check when the person reads the round again.
    world.human.said.length = 0;
    world.human.answers.push("");
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("reaction_empty/3");
    expect(world.human.said.join("\n")).toContain("REJECTED, no source quote: 2 line(s)");
  });

  test("a review that skips an entry, or misquotes the draft, is rejected like any review that does not match its contract", async () => {
    const script = draftAgent(world, { texts: TEXTS, extraction, noFeedback: true });
    await draft();
    typeTheFeedback(GO_THROUGH);
    await cmdFeel(world.deps, world.root, QUICK);
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(failure?.code).toBe("draft_step_rejected");
    expect(failure?.message).toContain(
      "feedback must be a list: one item per entry of the person's feedback",
    );
    // The person still sees what was written; the round is not on record.
    expect(shown()).toContain("(not yet reviewed)");
    script.noFeedback = false;
    script.rhetoric = [{ ...RHETORIC[1], line: "工廠是墳墓。" }];
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(failure?.message).toContain(
      'rhetoric[0].line is not in variant "v1" as it is written; copy it exactly',
    );
    script.rhetoric = RHETORIC;
    expect((await draft()).exit).toBe(0);
  });

  test("a field the extractor could not fill gets one short question the person answers or skips", async () => {
    draftAgent(world, { extraction });
    await draft();
    world.human.asked.length = 0;
    world.human.answers.push(
      "v2 is closer. It still sounds like an ad.",
      "",
      "y",
      "Two camps that disagree about process.", // how you read the material
      "", // why: skipped
      "Some, if the speakers really said it.", // rhetoric
      "y", //   ... and it has to rest on a real quote
      "", // your version: skipped
      "", // not seen: skipped
      "", // nothing to add
      "y",
    );
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(world.human.asked.slice(3)).toEqual([
      "how you read the material: What is this piece about, as you read the material?  (press Enter to skip)",
      "why you decided it: Why that one?  (press Enter to skip)",
      "rhetoric you want, and what it is tied to: Any rhetoric you want, or want kept out?  (press Enter to skip)",
      "Must every rhetorical line rest on a real quote in the material? [y] yes  ·  [n] no [y] yes  ·  [n] no",
      "the version you had in mind: Did you have a line of your own in mind?  (press Enter to skip)",
      "what you have not seen: Anything you have not seen that we should check?  (press Enter to skip)",
      expect.stringMatching(/^Anything to add\? Type a field number and your words/),
      "Record this? [y] record  ·  [n] cancel",
    ]);
    const feedback = story().records[2] as {
      entries: Record<string, unknown>[];
      questions: { field: string; answered: boolean }[];
    };
    // An answer is the person's own typing: it has no span, because it is not a reading of other words.
    expect(feedback.entries).toMatchObject([
      {
        id: "f1",
        field: "material_reading",
        origin: "answered",
        quote: null,
        text: "Two camps that disagree about process.",
      },
      {
        id: "f2",
        field: "rhetoric",
        origin: "answered",
        anchor: { description: "", requires_source_quote: true },
      },
    ]);
    expect(feedback.questions.map((q) => `${q.field}:${q.answered}`)).toEqual([
      "material_reading:true",
      "rationale:false",
      "rhetoric:true",
      "own_version:false",
      "blind_spots:false",
    ]);
  });

  test("an answer that is none of keep, edit or delete is asked for once more and then not kept: nothing is kept by default", async () => {
    draftAgent(world, { extraction });
    await draft();
    typeTheFeedback(["ok", "sure", "y", "y", "y", "y", "y", "y", "", "y"]);
    await cmdFeel(world.deps, world.root, QUICK);
    expect(world.human.asked).toContain("Type y, e or d. [y] keep  ·  [e] edit  ·  [d] delete");
    expect(world.human.said.join("\n")).toContain("No clear answer, so it is not kept.");
    const feedback = story().records[2] as { entries: { field: string }[] };
    expect(feedback.entries).toHaveLength(6);
    expect(feedback.entries[0]?.field).toBe("rationale");
  });
});

describe("feel can be picked up again, and an extractor cannot bring words of its own", () => {
  test("a quote that is not in the words is rejected; the words stay on record and are not asked for again", async () => {
    const script = draftAgent(world, {
      extraction: (feel) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: feel.reaction,
        entries: [
          { field: "rationale", quote: "because the first one is boring", text: "v1 is boring." },
        ],
        questions: FIELD_QUESTIONS.filter((q) => q.field !== "rationale"),
      }),
    });
    await draft();
    world.human.answers.push("v2 is closer.", "", "y");
    const first = await cmdFeel(world.deps, world.root, QUICK);
    expect(first.exit).toBe(3);
    expect(all(first)).toContain("Recorded: your reaction to round 1 of story quick-story");
    expect(all(first)).toContain(
      "No entries were recorded: What the reading of the words handed in was rejected",
    );
    expect(all(first)).toContain(
      "entries[0].quote is not in the person's words, character for character",
    );
    expect(all(first)).toContain("Next: bungo feel --story quick-story");
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction"]);
    expect(feelRuns().map((r) => r.state)).toEqual(["invalid"]);

    // draft would go on from the words alone, and says how to do better.
    expect(all(await draft(QUICK, true))).toContain(
      "Hint: What you said about round 1 was not taken apart into entries, so this round is written from the words alone. To go through them first: bungo feel --story quick-story",
    );

    // The same command again: a new attempt, the same words, no second "How does it read?".
    script.extraction = (feel) => ({
      schema: "bungo-feedback-extract/v1",
      reaction: feel.reaction,
      entries: [{ field: "rationale", quote: "v2 is closer", text: "v2 is the closer one." }],
      questions: FIELD_QUESTIONS.filter((q) => q.field !== "rationale"),
    });
    world.human.asked.length = 0;
    world.human.answers.push("", "y", "", "", "", "", "", "y");
    const again = await cmdFeel(world.deps, world.root, QUICK);
    expect(again.exit).toBe(0);
    expect(world.human.asked).not.toContain("How does it read? Say it in your own words.");
    expect(world.human.said.join("\n")).toContain(
      'What you said about round 1 is on record: "v2 is closer.". Its entries were never gone through.',
    );
    expect(world.human.asked[0]).toBe(
      "Press Enter to go through what it comes down to, or type new to say something else about the round instead.",
    );
    expect(feelRuns().map((r) => `${r.attempt}:${r.state}`)).toEqual(["1:invalid", "2:adopted"]);
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction", "feedback"]);
    expect(readVoiceLog(world).map((e) => e["kind"])).toEqual(["reaction", "rationale"]);
  });

  test("an extractor that puts an empty anchor on every entry is not rejected for it, and is told to leave the key out", async () => {
    // The shape the first real extractor handed in.
    draftAgent(world, {
      extraction: (feel) => {
        const doc = extraction(feel) as { entries: Record<string, unknown>[] };
        for (const entry of doc.entries)
          if (entry["field"] !== "rhetoric")
            entry["anchor"] = { description: "", requires_source_quote: false };
        return doc;
      },
    });
    await draft();
    typeTheFeedback(["y", "y", "y", "y", "y", "y", "y", "", "y"]);
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(feelRuns().map((r) => r.state)).toEqual(["adopted"]);
    const feedback = story().records[2] as { entries: Record<string, unknown>[] };
    expect(
      feedback.entries.filter((e) => e["anchor"] !== undefined).map((e) => e["field"]),
    ).toEqual(["rhetoric"]);
    // Only the rhetoric preference is filed with a condition, and only it is checked against the sources.
    expect(
      readVoiceLog(world)
        .filter((e) => e["anchor"] !== undefined)
        .map((e) => e["kind"]),
    ).toEqual(["rhetoric"]);
    const prompt = promptOf(world, feelRuns()[0]?.run_id as string);
    expect(prompt).toContain(
      "`anchor` belongs to `rhetoric` entries and to no other. Leave the key out of every other entry: do not add an empty one.",
    );
    // The shape shows an entry without the key, and the rhetoric entry with it.
    expect(prompt).toContain(
      '{"field":"material_reading|rationale|own_version|blind_spots","quote"',
    );
    expect(prompt).toContain(
      '{"field":"rhetoric","quote":"<the exact span>","text":"<the preference>","anchor":{',
    );
  });

  test("cancelling at the last question records no entry; an extraction already held is reused, not run again", async () => {
    const script = draftAgent(world, { played: [], extraction });
    await draft();
    typeTheFeedback(["y", "y", "y", "y", "y", "y", "y", "", "n"]);
    const first = await cmdFeel(world.deps, world.root, QUICK);
    expect(first.exit).toBe(3);
    expect(all(first)).toContain("No entries were recorded: Cancelled. Nothing was recorded.");
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction"]);
    expect(readVoiceLog(world).map((e) => e["kind"])).toEqual(["reaction"]);
    world.progress.length = 0;
    world.human.answers.push("", "y", "y", "y", "y", "y", "y", "y", "", "y");
    expect((await cmdFeel(world.deps, world.root, QUICK)).exit).toBe(0);
    expect(shown()).toContain("extract: using the result already collected");
    expect(script.played?.filter((step) => step === "extract")).toHaveLength(1);
  });

  test("an extractor that cannot run never locks feel: the words stay, the person can say something else, and nothing is thrown away", async () => {
    draftAgent(world, { extraction });
    await draft();
    world.hc.failConnect = true;
    world.human.answers.push("It drags.", "", "y");
    const first = await cmdFeel(world.deps, world.root, QUICK);
    expect(first.exit).toBe(3);
    expect(all(first)).toContain("No entries were recorded: Could not reach hc");
    // Again, with hc still down: going through the entries fails the same way, and says so.
    world.human.answers.push("");
    const second = await cmdFeel(world.deps, world.root, QUICK);
    expect(second.exit).toBe(3);
    expect(all(second)).toContain("type new there to say something else instead");
    // The person is not stuck with the first words: "new" takes a different reaction.
    world.human.answers.push("new", "On second thought, v1 is the one.", "", "y");
    const third = await cmdFeel(world.deps, world.root, QUICK);
    expect(all(third)).toContain("Recorded: your reaction to round 1 of story quick-story");
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction", "reaction"]);
    expect(story().records[2]).toMatchObject({ words: "On second thought, v1 is the one." });
  });

  test("rewording a rhetoric entry: an answer that is neither y nor n leaves its source-quote rule as it was", async () => {
    draftAgent(world, { extraction });
    await draft();
    typeTheFeedback(["y", "y", "y", "e", "", "", "nope", "y", "y", "y", "", "y"]);
    await cmdFeel(world.deps, world.root, QUICK);
    expect(world.human.said.join("\n")).toContain("Not y or n, so it stays yes.");
    const feedback = story().records[2] as { entries: Record<string, unknown>[] };
    expect(feedback.entries[3]).toMatchObject({
      field: "rhetoric",
      origin: "extracted",
      anchor: { requires_source_quote: true },
    });
  });

  test("without a route for the extractor nothing is dispatched: the words are recorded as before, and bungo says what is missing", async () => {
    editShared(world, (layer) => {
      delete (layer["routing"] as Record<string, unknown>)["feel.extractor"];
    });
    draftAgent(world, { played: [] });
    await draft();
    const terminals = world.hc.terminals.length;
    world.human.answers.push("It drags.", "2", "y");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(world.hc.terminals).toHaveLength(terminals);
    expect(result.data["feedback"]).toBeNull();
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction"]);
    expect(all(result)).toContain("the next round is written from your words");
    expect(all(result)).toContain(
      'Hint: No route is configured for the extractor, so the words were not taken apart into entries. To have that done, add "feel.extractor" to "routing" in a rules layer; bungo does not pick a model.',
    );
    // A placeholder names nothing, so it routes nothing either.
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.extractor"] = {
        kind: "",
        model: "",
        effort: "",
      };
    });
    await draft();
    world.human.answers.push("Better.", "", "y");
    expect((await cmdFeel(world.deps, world.root, QUICK)).data["feedback"]).toBeNull();
    expect(world.hc.terminals.map((t) => t.params.labels["bungo_stage"])).not.toContain("feel");
    // An agent bungo has no adapter for is never swapped for another. The person's words are
    // recorded all the same: how the extractor is set up never holds them up.
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.extractor"] = {
        kind: "grok",
        model: "m",
        effort: "high",
      };
    });
    await draft();
    world.human.answers.push("Closer.", "", "y");
    const odd = await cmdFeel(world.deps, world.root, QUICK);
    expect(odd.exit).toBe(0);
    expect(all(odd)).toContain("Recorded: your reaction to round 3 of story quick-story");
    expect(all(odd)).toContain("Hint: The extractor could not be set up");
    expect(world.hc.terminals.map((t) => t.params.labels["bungo_stage"])).not.toContain("feel");
  });
});

describe("replay: words the person already said elsewhere, labelled, never a confirmation", () => {
  const replay = (source = SAID_AT): Promise<CommandResult> =>
    cmdFeel(world.deps, world.root, QUICK, { replay: REPLAY_FILE, replaySource: source });

  beforeEach(async () => {
    draftAgent(world, { texts: TEXTS, extraction, rhetoric: RHETORIC });
    await draft();
    // Nobody is at the terminal: that is what a replay is for.
    world.human.interactive = false;
    world.progress.length = 0;
  });

  test("it records the words with a replay source, runs the extractor, and keeps what it proposes as unconfirmed", async () => {
    const result = await replay();
    expect(result.exit).toBe(0);
    expect(world.human.asked).toEqual([]);
    for (const out of [shown(), all(result)]) {
      expect(out).toContain("!! REPLAY: these words were NOT typed at this terminal.");
      expect(out).toContain(`are recorded as said at: "${SAID_AT}"`);
      expect(out).toContain("A replay is never the person's confirmation");
    }
    const [, reaction, feedback] = story().records as Record<string, unknown>[];
    expect(reaction).toMatchObject({
      type: "reaction",
      words: WORDS,
      direction: { from: "none" },
      source: {
        kind: "replay",
        channel: "file",
        said_at: SAID_AT,
        file_sha256: sha256(WORDS),
        recorded_by: "bungo-host",
      },
    });
    expect(feedback).toMatchObject({
      type: "feedback",
      status: "unconfirmed-replay",
      source: { kind: "replay", said_at: SAID_AT },
    });
    expect(((feedback ?? {})["entries"] as { origin: string }[]).map((e) => e.origin)).toEqual(
      Array.from({ length: 7 }, () => "extracted"),
    );
    const text = all(result);
    expect(text).toContain("Recorded as a REPLAY, not as typed");
    expect(text).toContain(
      "Not recorded: any confirmation, any choice of direction, anything in the voice log.",
    );
    expect(text).toContain(
      "Recorded as UNCONFIRMED (replay): 7 entries an agent took from those words",
    );
    expect(text).toContain("Next, the person: bungo feel --story quick-story");
    // Nothing of it reaches the voice log, so it can never count towards a principles update.
    expect(readVoiceLog(world)).toEqual([]);
    const status = await cmdSetup(world.deps, world.root, "status", {});
    expect(status.data["principles_update"]).toMatchObject({ reactions: 0, due: false });
    expect(
      await code(() => cmdSetup(world.deps, world.root, "assist", { task: "principles" })),
    ).toBe("no_reactions/3");
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      `what was said about round 1 is a replay (from "${SAID_AT}") that nobody confirmed`,
    );
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      "Draft loop: round 1 of 3 has a replayed reaction.",
    );
  });

  test("it needs the file and where it was said, runs only for the host, and never stands in for typed words", async () => {
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK, { replay: REPLAY_FILE }))).toBe(
      "replay_needs_source/2",
    );
    expect(await code(() => replay("  "))).toBe("replay_needs_source/2");
    expect(
      await code(() => cmdFeel(world.deps, world.root, QUICK, { replaySource: SAID_AT })),
    ).toBe("replay_needs_source/2");
    expect(
      await code(() =>
        cmdFeel(world.deps, world.root, QUICK, { replay: "nope.txt", replaySource: SAID_AT }),
      ),
    ).toBe("replay_missing/2");
    const empty = path.join(world.root, "empty.txt");
    fs.writeFileSync(empty, " \n");
    expect(
      await code(() =>
        cmdFeel(world.deps, world.root, QUICK, { replay: empty, replaySource: SAID_AT }),
      ),
    ).toBe("replay_empty/2");
    // A worker cannot replay: its shell belongs to a run.
    expect(
      await code(() =>
        cmdFeel({ ...world.deps, env: { BUNGO_RUN_ID: "x" } }, world.root, QUICK, {
          replay: REPLAY_FILE,
          replaySource: SAID_AT,
        }),
      ),
    ).toBe("host_only/3");
    expect(story().records).toHaveLength(1);
    // Without the replay flags feel still needs a person: there is no other way in.
    expect(await code(() => cmdFeel(world.deps, world.root, QUICK))).toBe("needs_person/3");
    // Once the person has typed what they think, a replay does not take its place.
    world.human.interactive = true;
    world.human.answers.push("It drags.", "", "y", "", "", "", "", "", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    expect(await code(() => replay())).toBe("replay_not_waiting/3");
    world.human.answers.push("", "y");
    await cmdAccept(world.deps, world.root, QUICK, { variant: "v1" });
    expect(await code(() => replay())).toBe("replay_not_waiting/3");
  });

  test("the next round is written from it, marked as replayed and unconfirmed everywhere an agent or a person reads it", async () => {
    await replay();
    world.progress.length = 0;
    const second = await draft();
    expect(shown()).toContain(`(REPLAYED from "${SAID_AT}", not confirmed by the person)`);
    expect(shown()).toContain("taken from the replay by an agent, UNCONFIRMED");
    const [, writer, reviewer] = draftRuns(2);
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { reaction: Record<string, unknown>; feedback: Record<string, unknown> };
    };
    expect(packet.draft.reaction).toMatchObject({ replayed_from: SAID_AT, direction: null });
    expect(packet.draft.feedback).toMatchObject({
      status: "unconfirmed-replay",
      replayed_from: SAID_AT,
    });
    for (const run of [writer, reviewer]) {
      const prompt = promptOf(world, run?.run_id as string);
      expect(prompt).toContain(
        `These words were replayed from a record of what the person said elsewhere (${SAID_AT}). The person has not confirmed them.`,
      );
      expect(prompt).toContain("The person has not confirmed them (input `feedback`)");
    }
    expect(all(second)).toContain(
      `── The replayed feedback, entry by entry (REPLAYED from "${SAID_AT}", not confirmed by the person) ──`,
    );
    // The rhetoric check runs on replayed entries too: the condition is the person's, said elsewhere.
    expect(all(second)).toContain("REJECTED, no source quote: 2 line(s)");
    // Someone who is about to accept that round is told what it was written from.
    world.human.interactive = true;
    world.human.said.length = 0;
    world.human.answers.push("", "n");
    expect(await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v1" }))).toBe(
      "acceptance_declined/3",
    );
    expect(world.human.said.join("\n")).toContain(
      `Note: this round was written from feedback that was REPLAYED from "${SAID_AT}", not confirmed by the person.`,
    );
  });

  test("a replay whose extraction fails keeps the words, exits as unfinished, and is picked up by the same command", async () => {
    world.hc.failConnect = true;
    const first = await replay();
    expect(first.exit).toBe(3);
    expect(all(first)).toContain("Recorded as a REPLAY, not as typed");
    expect(all(first)).toContain("No entries were taken from the words: Could not reach hc");
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction"]);
    expect(all(await draft(QUICK, true))).toContain(
      "Hint: The replayed words about round 1 were not taken apart into entries",
    );
    world.hc.failConnect = false;
    const again = await replay();
    expect(again.exit).toBe(0);
    // One reaction, not two: the same file for the same round is the same replay.
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction", "feedback"]);
  });

  test("a second replay in a row is refused: a story is never written round after round without the person", async () => {
    await replay();
    // The same file again is the same replay, picked up: nothing is recorded twice.
    expect((await replay()).exit).toBe(0);
    expect(story().records.map((r) => r["type"])).toEqual(["draft", "reaction", "feedback"]);
    await draft();
    let failure: BungoError | null = null;
    try {
      await replay("another chat");
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("replay_unconfirmed/3");
    expect(failure?.message).toContain("the person has not confirmed it");
    expect(failure?.message).toContain("bungo feel --story quick-story");
    expect(story().records.map((r) => r["type"])).toEqual([
      "draft",
      "reaction",
      "feedback",
      "draft",
    ]);
  });

  test("the person confirms a replay at a terminal: only then do its entries count, and reach the voice log", async () => {
    await replay();
    world.human.interactive = true;
    world.human.said.length = 0;
    world.human.answers.push(
      "y", // these are my words
      "y",
      "y",
      "y",
      "y",
      "y",
      "y",
      "d", // the last entry goes
      "",
      "y",
    );
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    const said = world.human.said.join("\n");
    expect(said).toContain("── Replayed feedback to confirm. Story quick-story, round 1 ──");
    expect(said).toContain(
      `recorded as said at: "${SAID_AT}". Nobody has confirmed them at a terminal.`,
    );
    expect(said).toContain("> (2) 副標要講：所以觀點有何不同？");
    expect(world.human.asked[0]).toBe("Are these your words, as you said them? [y] yes  ·  [n] no");
    // No second "How does it read?": the replay was about this round.
    expect(world.human.asked).not.toContain("How does it read? Say it in your own words.");
    expect(said).toContain(`the words replayed from "${SAID_AT}" are yours`);

    const records = story().records;
    expect(records.map((r) => r["type"])).toEqual(["draft", "reaction", "feedback", "feedback"]);
    expect(records[3]).toMatchObject({
      status: "confirmed",
      source: { kind: "human", channel: "tty" },
      confirms: records[2]?.["id"],
    });
    expect(records[3]?.["entries"]).toHaveLength(6);
    // The reaction keeps saying where its words came from.
    expect(records[1]).toMatchObject({ source: { kind: "replay" } });
    expect(
      readVoiceLog(world).map(
        (e) => `${String(e["kind"])}:${(e["source"] as { kind: string }).kind}`,
      ),
    ).toEqual(["reaction:human", "rationale:human", "rhetoric:human"]);
    expect(readVoiceLog(world)[0]).toMatchObject({ words: WORDS, origin: { replayed: true } });
    expect(all(cmdNext(world.deps, world.root, QUICK))).not.toContain("is a replay");
    // The next round carries them as confirmed, and another replay may follow a later round.
    world.progress.length = 0;
    await draft();
    expect(shown()).toContain("confirmed by the person");
    world.human.interactive = false;
    expect((await replay("a later chat")).exit).toBe(0);
  });

  test("the person can say the replayed words are not theirs: they are set aside and the round waits for them", async () => {
    await replay();
    world.human.interactive = true;
    // Not mine; record that. Then, in the same sitting, what they do think.
    world.human.answers.push(
      "n",
      "y",
      "Not what I said. v1 is fine.",
      "",
      "y",
      "",
      "",
      "",
      "",
      "",
      "",
      "y",
    );
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(all(result)).toContain(
      "the replayed words about round 1 are not yours; they are set aside",
    );
    const records = story().records;
    expect(records.map((r) => r["type"])).toEqual([
      "draft",
      "reaction",
      "feedback",
      "feedback",
      "reaction",
      "feedback",
    ]);
    expect(records[3]).toMatchObject({
      status: "disowned",
      entries: [],
      source: { kind: "human" },
    });
    expect(records[4]).toMatchObject({
      words: "Not what I said. v1 is fine.",
      source: { kind: "human" },
    });
    // The next round answers what the person typed, not the replay.
    await draft();
    const writer = draftRuns(2).find((r) => r.step === "write");
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain("> Not what I said. v1 is fine.");
    expect(prompt).not.toContain("副標要講");
    expect(readVoiceLog(world).map((e) => e["words"])).toEqual(["Not what I said. v1 is fine."]);
  });

  test("what the person set aside stays set aside: the same words are not replayed again, and that round takes only what they type", async () => {
    await replay();
    world.human.interactive = true;
    // Not mine; record that. Then nothing more: no reaction of their own yet.
    world.human.answers.push("n", "y", "");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    // Setting the replay aside was recorded, and the command says so even though no reaction followed.
    expect(result.exit).toBe(3);
    expect(all(result)).toContain("Recorded: the replayed words about round 1 are not yours");
    expect(all(result)).toContain("No reaction to round 1 was recorded: no answer was typed.");
    expect(story().records.map((r) => r["type"])).toEqual([
      "draft",
      "reaction",
      "feedback",
      "feedback",
    ]);
    world.human.interactive = false;
    expect(await code(() => replay())).toBe("replay_disowned/3");
    const other = path.join(world.root, "other.txt");
    fs.writeFileSync(other, "v2 is closer.\n");
    expect(
      await code(() =>
        cmdFeel(world.deps, world.root, QUICK, { replay: other, replaySource: "another chat" }),
      ),
    ).toBe("replay_disowned/3");
    expect(await code(() => draft())).toBe("waiting_for_reaction/3");
  });

  test("a round written from a replay stays marked when the person later says the words are not theirs", async () => {
    await replay();
    await draft();
    world.human.interactive = true;
    world.human.answers.push("n", "y", "");
    await cmdFeel(world.deps, world.root, QUICK);
    expect(all(cmdNext(world.deps, world.root, QUICK))).toContain(
      `Draft loop: round 2: this round was written from replayed words (from "${SAID_AT}") that you said are NOT yours.`,
    );
    world.human.said.length = 0;
    world.human.answers.push("", "n");
    await code(() => cmdAccept(world.deps, world.root, QUICK, { variant: "v1" }));
    expect(world.human.said.join("\n")).toContain(
      "Note: this round was written from replayed words",
    );
  });

  test("a replay can be confirmed while no agent can read it: the person is at the terminal now", async () => {
    world.hc.failConnect = true;
    expect((await replay()).exit).toBe(3);
    world.human.interactive = true;
    world.human.said.length = 0;
    world.human.answers.push("y", "4 在 AI 時代，我們到底要不要做自己的軟體工廠。", "", "y");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(world.human.said.join("\n")).toContain(
      "No agent could read the words for entries: Could not reach hc",
    );
    expect(story().records.at(-1)).toMatchObject({
      type: "feedback",
      status: "confirmed",
      source: { kind: "human" },
      entries: [{ field: "own_version", origin: "added" }],
    });
  });

  test("settling a replay on a piece that was accepted since goes on to ask how it reads, as feel always does there", async () => {
    await replay();
    await draft();
    world.human.interactive = true;
    world.human.answers.push("", "y");
    await cmdAccept(world.deps, world.root, QUICK, { variant: "v1" });
    world.human.asked.length = 0;
    // Confirm the replay about round 1 (keep all seven), then say nothing new about the accepted round.
    world.human.answers.push("y", "y", "y", "y", "y", "y", "y", "y", "", "y", "");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(world.human.asked).toContain("How does it read? Say it in your own words.");
    expect(all(result)).toContain("Recorded: 7 entries you confirmed");
    expect(all(result)).toContain("No reaction to round 2 was recorded");
    expect(all(result)).not.toContain("the writer answers each entry");
  });

  test("a replay that is picked up keeps the source it was recorded with", async () => {
    world.hc.failConnect = true;
    await replay();
    world.hc.failConnect = false;
    world.progress.length = 0;
    const again = await replay("some other place");
    expect(again.exit).toBe(0);
    expect(shown()).toContain(
      `!! This replay is already on record as said at "${SAID_AT}". That stays; "some other place" was not recorded.`,
    );
    const [, reaction, feedback] = story().records as Record<string, unknown>[];
    expect(reaction).toMatchObject({ source: { said_at: SAID_AT } });
    expect(feedback).toMatchObject({ source: { said_at: SAID_AT } });
  });

  test("the command line takes the replay as two flags and says so in its help", async () => {
    const out: string[] = [];
    const exit = await main(
      [
        "feel",
        "--story",
        QUICK,
        "--project",
        world.root,
        "--replay",
        REPLAY_FILE,
        "--replay-source",
        SAID_AT,
      ],
      world.deps,
      (line) => out.push(line),
      (line) => out.push(line),
    );
    expect(exit).toBe(0);
    expect(out.join("\n")).toContain("!! REPLAY");
    const help: string[] = [];
    await main(
      ["feel", "--help"],
      world.deps,
      (line) => help.push(line),
      () => undefined,
    );
    expect(help.join("\n")).toContain('--replay <file> --replay-source "<where>"');
    expect(help.join("\n")).toContain("legacy: words nobody confirmed");
    const settings: string[] = [];
    await main(
      ["--skill", "--ref", "settings"],
      world.deps,
      (line) => settings.push(line),
      () => undefined,
    );
    expect(settings.join("\n")).toContain("feel.extractor");
  });
});

describe("accumulating: a rationale that comes back is proposed as a principle, and a person confirms it", () => {
  const FLOOR = "house/fact-floor";
  /** An extractor that reads every reaction as one rationale. */
  const oneRationale: NonNullable<DraftScript["extraction"]> = (feel) => ({
    schema: "bungo-feedback-extract/v1",
    reaction: feel.reaction,
    entries: [
      {
        field: "rationale",
        quote: feel.words.trim(),
        text: `They chose it because: ${feel.words.trim()}`,
      },
    ],
    questions: FIELD_QUESTIONS.filter((q) => q.field !== "rationale"),
  });
  const say = async (words: string): Promise<CommandResult> => {
    world.human.answers.push(words, "", "y", "y", "", "", "", "", "", "y");
    return cmdFeel(world.deps, world.root, QUICK);
  };
  const points = () => readVoiceLog(world).filter((e) => e["kind"] === "rationale");
  const propose = (because: (ids: string[]) => string[], recurs = true) =>
    assistAndCollect(world, "principles", "principles-proposal.json", () => ({
      schema: "bungo-principles-proposal/v1",
      edits: [
        {
          id: "e1",
          skill: FLOOR,
          change: "add",
          text: "Open on the disagreement, not on the product.",
          because: because(points().map((e) => e["id"] as string)),
          ...(recurs ? { recurs: "rationale" } : {}),
          note: "said about two rounds, in different words",
        },
      ],
    }));

  test("one saying is not a recurrence; two reactions make bungo offer the comparison; the agent proposes, another reviews, the person confirms", async () => {
    draftAgent(world, { extraction: oneRationale });
    await draft();
    const first = await say("It should open on the two camps, that is the conflict.");
    expect(all(first)).not.toContain("came back");
    await draft();
    const second = await say("Start from the disagreement. The product can wait.");
    expect(all(second)).toContain(
      "2 rationale entries from 2 reactions are on record since the last principles update. If one of them came back, it belongs in the principles: bungo setup assist principles",
    );
    expect(all(await cmdSetup(world.deps, world.root, "status", {}))).toContain(
      "came back?: 2 rationale entries from 2 reactions",
    );

    // The proposal is given the points with their kind, and may only claim a recurrence across reactions.
    const { runId, collected } = await propose((ids) => ids);
    expect(collected.exit).toBe(0);
    const input = (packetOf(world, runId)["inputs"] as { name: string; path: string }[]).find(
      (i) => i.name === "voice-log",
    );
    const runDir = path.dirname(path.dirname(path.join(world.runsRoot, runId, "packet", "x")));
    const handed = JSON.parse(
      fs.readFileSync(path.join(runDir, ...(input?.path ?? "").split("/")), "utf8"),
    ) as { entries: unknown[]; points: Record<string, unknown>[] };
    expect(handed.entries).toHaveLength(2);
    expect(handed.points.map((p) => `${String(p["kind"])}:${String(p["round"])}`)).toEqual([
      "rationale:1",
      "rationale:2",
    ]);
    expect(promptOf(world, runId)).toContain(
      "When two points of the same kind, from two different reactions, say the same thing in whatever words, that point has come back",
    );
    expect(promptOf(world, runId)).toContain("Judge by what they mean, not by shared wording");

    // Reviewed by another role, then shown to the person, who decides.
    const review = await assistAndCollect(world, "principles-review", "review.json", (run) => ({
      schema: "bungo-review/v1",
      verdict: "pass",
      reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
        role,
        attempt_id,
        tree_sha256,
      })),
      findings: [],
      cards: [],
    }));
    expect(review.collected.exit).toBe(0);
    expect(promptOf(world, review.runId)).toContain(
      "that two points an edit says have come back really say the same thing",
    );
    world.human.said.length = 0;
    world.human.answers.push("y", "y");
    const confirmed = await cmdSetup(world.deps, world.root, "principles", {});
    expect(world.human.said.join("\n")).toContain(
      "e1: add in house/fact-floor (a rationale that came back)",
    );
    expect(world.human.said.join("\n")).toContain(
      '"It should open on the two camps, that is the conflict."',
    );
    expect(all(confirmed)).toContain("Recorded: 1 principle edit(s) you confirmed");
    expect(
      fs.readFileSync(
        path.join(world.root, "story-rules", "skills", "fact-floor", "SKILL.md"),
        "utf8",
      ),
    ).toContain("Open on the disagreement, not on the product.");
    // The points are answered by that update and do not come up again.
    expect(all(await cmdSetup(world.deps, world.root, "status", {}))).not.toContain("came back?");
  });

  test("a proposal that calls two points of one reaction a recurrence is rejected at collect", async () => {
    draftAgent(world, {
      extraction: (feel) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: feel.reaction,
        entries: [
          { field: "rationale", quote: "It drags", text: "It is too slow." },
          { field: "rationale", quote: "too many hedges", text: "It hedges too much." },
        ],
        questions: FIELD_QUESTIONS.filter((q) => q.field !== "rationale"),
      }),
    });
    await draft();
    world.human.answers.push(
      "It drags, and too many hedges.",
      "",
      "y",
      "y",
      "y",
      "",
      "",
      "",
      "",
      "",
      "y",
    );
    const result = await cmdFeel(world.deps, world.root, QUICK);
    // Two entries, one reaction: nothing has come back yet.
    expect(all(result)).not.toContain("came back");
    const { collected } = await propose((ids) => ids);
    expect(collected.exit).toBe(1);
    expect(all(collected)).toContain(
      "edits[0].recurs says a rationale came back, so because must name rationale entries from at least two different reactions",
    );
    // The same edit without the claim is a proposal like any other.
    expect((await propose((ids) => ids, false)).collected.exit).toBe(0);
  });
});

describe("seeds: how the person read one piece's material is offered to a similar piece", () => {
  const SECOND = "second-story";
  const second = (dryRun = true): Promise<CommandResult> => draft(SECOND, dryRun);

  beforeEach(() => {
    cmdStory(world.deps, world.root, "add", {
      story: SECOND,
      material: [],
      topic: "A habit for shipping a solo product",
    });
  });

  test("offered only once a person confirmed the reading, only for the same genre and a shared topic term, and bungo says when it is used", async () => {
    draftAgent(world, { extraction });
    await draft();
    expect(all(await second())).not.toContain("seed:");
    // A replay is not a confirmed reading.
    world.human.interactive = false;
    await cmdFeel(world.deps, world.root, QUICK, { replay: REPLAY_FILE, replaySource: SAID_AT });
    expect(all(await second())).not.toContain("seed:");
    world.human.interactive = true;
    world.human.answers.push("y", "y", "y", "y", "y", "y", "y", "y", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);

    const dry = await second();
    expect(all(dry)).toContain(
      'seed:        how you read the material of story quick-story is offered to the writer (same genre explainer; both topics mention "habit", "solo", "product")',
    );
    world.progress.length = 0;
    expect((await second(false)).exit).toBe(3);
    await cmdApprove(world.deps, world.root, SECOND, "draft-outline-approved", {
      run: listDraftRuns(openProject(world.root), SECOND).find((r) => r.step === "outline")?.run_id,
      relayedFrom: "test conversation",
      verbatim: "Use this outline.",
    });
    await second(false);
    expect(shown()).toContain("seed:        how you read the material of story quick-story");
    // The sample project switches its modules on for this story, so a round has more steps.
    const runs = listDraftRuns(openProject(world.root), SECOND);
    const writer = runs.find((r) => r.step === "write");
    const reviewer = runs.find((r) => r.step === "review");
    const packet = packetOf(world, writer?.run_id as string) as {
      draft: { seeds: { input: string; from: unknown[] } };
      inputs: { name: string; path: string }[];
    };
    expect(packet.draft.seeds).toEqual({
      input: "seeds",
      from: [
        { story: QUICK, because: { genre: "explainer", terms: ["habit", "solo", "product"] } },
      ],
    });
    const input = packet.inputs.find((i) => i.name === "seeds");
    const seeds = JSON.parse(
      fs.readFileSync(
        path.join(writer?.run_dir as string, ...(input?.path ?? "").split("/")),
        "utf8",
      ),
    ) as { seeds: { story: string; entries: { text: string }[] }[] };
    expect(seeds.seeds[0]?.entries[0]?.text).toContain("素材的衝突是兩派人");
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain("## How the person read the material of similar pieces");
    expect(prompt).toContain("It is about another piece");
    // Seed context is for the writer. The reviewer judges the piece on its own.
    expect(packetOf(world, reviewer?.run_id as string)["draft"]).not.toHaveProperty("seeds");

    // Another topic, or another genre, gets none; and a story with a reading of its own needs none.
    cmdStory(world.deps, world.root, "topic", {
      story: SECOND,
      material: [],
      topic: "Tax law in 1920",
    });
    expect(await code(() => second())).toBe("waiting_for_reaction/3");
    cmdStory(world.deps, world.root, "add", {
      story: "third-story",
      material: [],
      topic: "Tax law in 1920",
    });
    expect(all(await draft("third-story", true))).not.toContain("seed:");
    expect(all(await draft(QUICK, true))).not.toContain("seed:");
  });
});
