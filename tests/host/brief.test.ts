import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdApprove,
  cmdDraft,
  cmdFeel,
  cmdStory,
  type CommandResult,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  editLayer,
  feedbackFixture,
  FIXTURE,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  READER,
  readStoryOf,
  recordSetupGoal,
  STORY,
  type World,
} from "../helpers.ts";

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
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
const runsOf = (story = QUICK) => listDraftRuns(openProject(world.root), story);
const runOf = (step: string, round = 1, story = QUICK) =>
  runsOf(story).findLast((r) => r.step === step && r.round === round);

const NOTES = "quick-story-notes.md";
/** In the sample's notes, word for word. */
const IN_NOTES = "starting is the expensive part, and the line makes starting cheap.";
/** What a brief step finds in the sample's notes: one thing explained, one only named, one "explained" by a passage nobody wrote. */
const CLAIMS = [
  {
    id: "c1",
    claim: "Starting is what costs, not the work",
    who: null,
    status: "explained",
    material: `material/${NOTES}`,
    quote: IN_NOTES,
    looked_in: [NOTES],
  },
  {
    id: "c2",
    claim: "Shutdown ritual",
    who: "a productivity author",
    status: "gap",
    missing: "The notes never say what the ritual is or show anyone doing it.",
    get: "The chapter where the ritual is described, with its example.",
    looked_in: [NOTES],
  },
  {
    id: "c3",
    claim: "People who do this ship twice as often",
    who: null,
    status: "explained",
    material: NOTES,
    quote: "In a study of four hundred solo builders, the habit doubled how often they shipped.",
    looked_in: [NOTES],
  },
];

describe("before anything is written: who reads it, and what the material holds", () => {
  test("a reader card and a gap list are made first, shown to the person, and nobody is asked anything", async () => {
    const script = draftAgent(world, { played: [], claims: CLAIMS });
    const result = await draft();
    expect(result.exit).toBe(0);
    expect(script.played).toEqual(["brief", "write", "review"]);
    // Shown, not gated: the round went on to the writer and the review without one question.
    expect(world.human.asked).toEqual([]);

    // The card and the gaps are on screen as soon as they exist, before the writer starts.
    const lines = world.progress;
    const card = lines.findIndex((line) => line.startsWith("── Reader card"));
    const writing = lines.findIndex((line) => line.includes("write: starting"));
    expect(card).toBeGreaterThan(-1);
    expect(card).toBeLessThan(writing);

    for (const text of [shown(), all(result)]) {
      expect(text).toContain(
        "── Reader card (written by an agent from your goal and the material; not your words) ──",
      );
      expect(text).toContain(`Who reads it: ${READER.who}`);
      expect(text).toContain(`  - ${READER.knows[0]}`);
      expect(text).toContain(`  1. ${READER.takeaways[0]}`);
      expect(text).toContain(`Rests on: ${READER.basis}`);
      expect(text).toContain("Nothing waits for you here.");
      expect(text).toContain("GAPS, named but not explained: 2 of 3");
      expect(text).toContain("  ✗ c2 a productivity author: Shutdown ritual");
      expect(text).toContain(
        "      missing: The notes never say what the ritual is or show anyone doing it.",
      );
      expect(text).toContain(`      looked in: ${NOTES}`);
      expect(text).toContain(
        "      to get: The chapter where the ritual is described, with its example.",
      );
      // A passage the host cannot find explains nothing: the claim is a gap, and the person is told why.
      expect(text).toContain(
        `      missing: the passage cited for it is not in ${NOTES}: "In a study of four hundred solo builders`,
      );
      // The fill module is off for this piece: the gaps are listed and nothing is fetched.
      expect(text).toContain(
        "Nothing was fetched for these: the fill module is off for this piece",
      );
      expect(text).toContain("Explained in the material: 1");
      expect(text).toContain("  ✓ c1 Starting is what costs, not the work");
      expect(text).toContain(`      ${NOTES}: "${IN_NOTES}"`);
    }
    // Left out without a source, said loudly at the end, not only in the check at the top.
    expect(all(result)).toContain(
      "LEFT OUT: round 1 dropped 2 gap(s) without a source: the material names them and does not explain them, and nothing was fetched because the fill module is off. The writer was told to leave them out of every variant:",
    );
    // In the printed round the card comes before the drafts.
    const text = all(result);
    expect(text.indexOf("── Reader card")).toBeLessThan(text.indexOf("── Variant v1"));
    expect((result.data["gaps"] as { id: string }[]).map((g) => g.id)).toEqual(["c2", "c3"]);
    expect(result.data["reader"]).toEqual(READER);
  });

  test("it is on record: the brief's run and evidence, the card, and what the host found for each claim", async () => {
    draftAgent(world, { claims: CLAIMS });
    await draft();
    const record = readStoryOf(world, QUICK).records[0] as {
      runs: { step: string; role: string; evidence: string }[];
      reader: unknown;
      material_check: { id: string; status: string; why?: string; material?: string }[];
    };
    expect(record.runs[0]).toMatchObject({ step: "brief", role: "reviewer" });
    expect(
      JSON.parse(
        fs.readFileSync(
          path.join(
            world.root,
            ...(record.runs[0]?.evidence ?? "").split("/"),
            "candidate",
            "brief.json",
          ),
          "utf8",
        ),
      ),
    ).toMatchObject({ reader: READER });
    expect(record.reader).toEqual(READER);
    // What the agent called explained and the host could not find is recorded as the gap it is.
    expect(record.material_check.map((c) => `${c.id}:${c.status}:${c.why ?? ""}`)).toEqual([
      "c1:explained:",
      "c2:gap:brief",
      "c3:gap:quote_not_found",
    ]);
    // The brief is a run of its own, by the reviewer's role and route, never the writer's.
    const run = runOf("brief");
    expect(run?.role).toBe("reviewer");
    expect(run?.argv[0]).toBe("claude");
    expect(run?.run_id).not.toBe(runOf("review")?.run_id);
    const prompt = promptOf(world, run?.run_id as string);
    expect(prompt).toContain("(step `brief`)");
    expect(prompt).toContain("Write no copy.");
    expect(prompt).toContain("## How the brief is checked");
    expect(prompt).toContain(`- notes: input \`material/${NOTES}\``);
    expect(prompt).toContain('{"reader":{"who":');
    expect(prompt).not.toContain("goal_ref");
    // It looks nothing up: fetching a source is the fill step's work, when a project switches that on.
    expect(prompt).toContain("Do not fill a gap yourself and do not look anything up");
    expect(packetOf(world, run?.run_id as string)["gates"]).toEqual([]);
  });

  test("the writer and the reviewer are handed the host's checked brief; the writer gets the rule to explain it or leave it out", async () => {
    draftAgent(world, { claims: CLAIMS });
    await draft();
    interface Packet {
      draft: {
        brief?: { input: string; reader: unknown; claims: { id: string; status: string }[] };
      };
      hard_rules: { id: string; text: string }[];
      inputs: { name: string; path: string }[];
    }
    const packet = (step: string): Packet =>
      packetOf(world, runOf(step)?.run_id as string) as unknown as Packet;
    for (const step of ["write", "review"]) {
      const given = packet(step);
      expect(given.draft.brief).toMatchObject({ input: "brief", reader: READER });
      expect(given.draft.brief?.claims.map((c) => `${c.id}:${c.status}`)).toEqual([
        "c1:explained",
        "c2:gap",
        "c3:gap",
      ]);
      // The input is the host's copy, not the agent's file: the made-up passage travels as a gap.
      const input = given.inputs.find((i) => i.name === "brief");
      const run = runOf(step);
      const file = JSON.parse(
        fs.readFileSync(
          path.join(run?.run_dir as string, ...(input?.path ?? "").split("/")),
          "utf8",
        ),
      ) as { schema: string; claims: { id: string; status: string; why?: string }[] };
      expect(file.schema).toBe("bungo-brief-checked/v1");
      expect(file.claims[2]).toMatchObject({ id: "c3", status: "gap", why: "quote_not_found" });
      expect(given.inputs.map((i) => i.name)).not.toContain("brief/brief.json");
      const prompt = promptOf(world, run?.run_id as string);
      expect(prompt).toContain("## The reader");
      expect(prompt).toContain("It is not the person's words.");
      expect(prompt).toContain(`- Who reads it: ${READER.who}`);
      expect(prompt).toContain("## What the material explains, and what it only names");
      expect(prompt).toContain("Explained in the material (1).");
      expect(prompt).toContain("Gaps: named, and not explained (2):");
      expect(prompt).toContain("- `c2` a productivity author: Shutdown ritual");
    }
    // The brief step itself is given no brief.
    expect(packet("brief").draft.brief).toBeUndefined();

    const writer = packet("write");
    expect(writer.hard_rules.at(-1)?.id).toBe("explain-or-leave-out");
    const prompt = promptOf(world, runOf("write")?.run_id as string);
    expect(prompt).toContain(
      "- (explain-or-leave-out) Do not name a stance, a term or someone's position",
    );
    expect(prompt).toContain("What you were given only names, leave out");
    expect(prompt).toContain("Never make the explanation up.");
    expect(prompt).toContain("Write for this reader.");
    expect(prompt).toContain("a piece that explains one made the explanation up");
    // The rule is the writer's; the reviewer checks it instead.
    expect(packet("review").hard_rules.map((r) => r.id)).not.toContain("explain-or-leave-out");
    const review = promptOf(world, runOf("review")?.run_id as string);
    expect(review).toContain("Read every variant as this reader.");
    expect(review).toContain("## Reader value");
    expect(review).toContain("In `reader_value`, name each paragraph by its first words");
    expect(review).toContain('"reader_value":[{"variant"');
  });

  test("a story with no material still gets a card; everything it would lean on is a gap, and bungo says nothing was looked in", async () => {
    cmdStory(world.deps, world.root, "add", {
      story: "topic-only",
      material: [],
      topic: "Why a shutdown ritual helps",
    });
    draftAgent(world, {
      claims: [
        {
          id: "c1",
          claim: "Shutdown ritual",
          who: null,
          status: "gap",
          missing: "what it is",
          get: "a source that describes it",
          looked_in: [],
        },
      ],
    });
    expect((await draft("topic-only")).exit).toBe(3);
    await cmdApprove(world.deps, world.root, "topic-only", "draft-outline-approved", {
      run: runOf("outline", 1, "topic-only")?.run_id,
      relayedFrom: "test conversation",
      verbatim: "Use this outline.",
    });
    const result = await draft("topic-only");
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("GAPS, named but not explained: 1 of 1");
    expect(all(result)).toContain("      looked in: nothing: no material is attached");
    const prompt = promptOf(world, runOf("brief", 1, "topic-only")?.run_id as string);
    expect(prompt).toContain(
      "None is attached: the piece will be written from the topic and the goal alone.",
    );
  });
});

describe("the review says what each paragraph gives the reader", () => {
  const VALUE: NonNullable<DraftScript["readerValue"]> = (variant) =>
    variant.id === "v1"
      ? {
          variant: "v1",
          paragraphs: [
            { starts: "Variant 1 text", gain: "yes", note: "opens on the reader's own evening" },
            {
              starts: "Second line of variant 1.",
              gain: "no",
              note: "a list of names, nothing explained",
            },
          ],
          rejected: [
            {
              starts: "Second line of variant 1.",
              term: "Second line",
              why: "unexplained",
              note: "the piece never says what it means",
            },
          ],
        }
      : {
          variant: variant.id,
          paragraphs: [
            { starts: "Variant 2 text", gain: "partly", note: "explained, not tied to the reader" },
          ],
          rejected: [],
        };

  test("unexplained terms are rejected with the paragraph and the term, printed per variant, and the round still goes to the person", async () => {
    draftAgent(world, { readerValue: VALUE });
    const result = await draft();
    // Rejected is a note, not a gate: the round is on record and waits for the person.
    expect(result.exit).toBe(0);
    expect(readStoryOf(world, QUICK).records).toHaveLength(1);
    const text = all(result);
    expect(text).toContain(
      "── Reader value: what the reader on the card gains, paragraph by paragraph ──",
    );
    expect(text).toContain("REJECTED, used without an explanation the reader can follow: 1");
    expect(text).toContain(
      '  ✗ v1: "Second line" (used, never explained), in the paragraph "Second line of variant 1."',
    );
    expect(text).toContain("      the piece never says what it means");
    expect(text).toContain("v1: 2 paragraph(s): 1 give the reader something, 0 partly, 1 nothing");
    expect(text).toContain('  [yes] "Variant 1 text": opens on the reader\'s own evening');
    expect(text).toContain(
      '  [no] "Second line of variant 1.": a list of names, nothing explained',
    );
    expect(text).toContain("v2: 1 paragraph(s): 0 give the reader something, 1 partly, 0 nothing");
    expect(text).toContain(
      '1 term(s) are used without an explanation the reader can follow and are rejected; they are listed above under "Reader value".',
    );
    expect(text).toContain(
      "Next: say how it reads, in your own words: bungo feel --story quick-story",
    );
    expect(result.data["rejected_terms"]).toEqual([
      {
        variant: "v1",
        starts: "Second line of variant 1.",
        term: "Second line",
        why: "unexplained",
        note: "the piece never says what it means",
      },
    ]);
    // The person sees the same when they come to say how it reads.
    world.human.answers.push("Still thin.", "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    const said = world.human.said.join("\n");
    expect(said).toContain("── Reader card");
    expect(said).toContain("REJECTED, used without an explanation the reader can follow: 1");
  });

  test("with nothing rejected it says so, and still shows what each paragraph gives", async () => {
    draftAgent(world);
    const text = all(await draft());
    expect(text).toContain("No term, name or stance was rejected as unexplained.");
    expect(text).toContain("v1: 1 paragraph(s): 1 give the reader something, 0 partly, 0 nothing");
    expect(text).not.toContain("are used without an explanation");
    // No claim, no gap line either.
    expect(text).toContain("The brief lists no stance, claim or term the piece leans on.");
    expect(text).not.toContain("only named in the material");
  });

  test("a review that leaves the reader out, or names a term the draft does not have, is rejected; only the review is redone", async () => {
    const script = draftAgent(world, { played: [], noReaderValue: true });
    let failure: BungoError | null = null;
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(`${failure?.code}/${failure?.exit}`).toBe("draft_step_rejected/1");
    expect(failure?.message).toContain("reader_value must be a list");
    expect(readStoryOf(world, QUICK).records).toEqual([]);

    script.noReaderValue = false;
    script.readerValue = (variant) => ({
      variant: variant.id,
      paragraphs: [{ starts: "Variant", gain: "yes", note: "n" }],
      rejected: [{ starts: "Variant", term: "a term nobody wrote", why: "unexplained", note: "n" }],
    });
    try {
      await draft();
    } catch (error) {
      failure = error as BungoError;
    }
    expect(failure?.message).toContain(
      'rejected[0].term is not in variant "v1" as it is written; copy it exactly',
    );

    delete script.readerValue;
    script.played = [];
    world.progress.length = 0;
    expect((await draft()).exit).toBe(0);
    // Finished steps are kept: the brief is not made again and the writer does not write again.
    expect(script.played).toEqual(["review"]);
    expect(shown()).toContain("brief: using the result already collected");
    expect(shown()).toContain("write: using the result already collected");
    expect(runsOf().filter((r) => r.step === "brief")).toHaveLength(1);
    // The card is shown again from the result that was kept.
    expect(shown()).toContain("── Reader card");
  });
});

describe("the brief can be picked up again, and follows what the person says", () => {
  test("a brief the host rejects stops the round before the writer; the next run makes it again and goes on", async () => {
    const script = draftAgent(world, { played: [], badBrief: true });
    expect(await code(() => draft())).toBe("draft_step_rejected/1");
    expect(script.played).toEqual(["brief"]);
    expect(runsOf().map((r) => `${r.step}:${r.state}`)).toEqual(["brief:invalid"]);
    expect(shown()).not.toContain("── Reader card");
    script.badBrief = false;
    script.played = [];
    expect((await draft()).exit).toBe(0);
    expect(script.played).toEqual(["brief", "write", "review"]);
    expect(runsOf().map((r) => `${r.step}:a${r.attempt}:${r.state}`)).toEqual([
      "brief:a1:invalid",
      "brief:a2:adopted",
      "write:a1:adopted",
      "review:a1:adopted",
    ]);
  });

  test("the next round's brief is made from what the person said about the last one, and from that round's card", async () => {
    draftAgent(world, { claims: CLAIMS });
    await draft();
    // What a person really said after a round that was sourced and still told them nothing.
    const words = feedbackFixture("round2-reaction.txt");
    world.human.answers.push(words, "", "y");
    await cmdFeel(world.deps, world.root, QUICK);
    await draft();
    const briefRun = runOf("brief", 2);
    const packet = packetOf(world, briefRun?.run_id as string) as {
      draft: { reaction: Record<string, unknown> };
      inputs: { name: string }[];
    };
    expect(packet.draft.reaction).toMatchObject({
      input: "reaction",
      words,
      previous: "previous",
      brief: "previous/brief",
    });
    expect(packet.inputs.map((i) => i.name)).toEqual(
      expect.arrayContaining(["reaction", "previous/write/variants.json", "previous/brief"]),
    );
    const prompt = promptOf(world, briefRun?.run_id as string);
    expect(prompt).toContain("> 普普通通.. 應該說看不到對我有用的資訊 感覺是素材的問題。");
    expect(prompt).toContain("什麼叫做一路走到回圈外？");
    expect(prompt).toContain("change the card to match and say so in `basis`");
    expect(prompt).toContain(
      "Where they say something was not explained, that is a claim to check again.",
    );
    // A part the person took out of the piece is not checked for gaps, and the writer leaves it out.
    expect(prompt).toContain(
      "do not list the claims only that part would lean on: what nobody will write is not a gap",
    );
    expect(prompt).not.toContain("Write this round from those words");
    expect(promptOf(world, runOf("write", 2)?.run_id as string)).toContain(
      "what their words take out of the piece stays out, also when the material still holds it",
    );
    // The writer of round 2 works from this round's brief, not from the last one's.
    const writer = packetOf(world, runOf("write", 2)?.run_id as string) as {
      inputs: { name: string }[];
    };
    expect(writer.inputs.map((i) => i.name)).toContain("brief");
    expect(writer.inputs.some((i) => i.name.startsWith("previous/brief"))).toBe(false);
  });

  test("a round written before there was a brief is still read: no card, no reader value, nothing made up for it", async () => {
    draftAgent(world, { noReaderValue: true });
    // A project on the earlier version: its round has no brief and its review says nothing about the reader.
    const file = path.join(world.root, "story-ledger", "stories", `${QUICK}.json`);
    await code(() => draft());
    expect(readStoryOf(world, QUICK).records).toEqual([]);
    draftAgent(world);
    await draft();
    const story = JSON.parse(fs.readFileSync(file, "utf8")) as {
      records: Record<string, unknown>[];
    };
    delete story.records[0]?.["reader"];
    delete story.records[0]?.["material_check"];
    fs.writeFileSync(file, JSON.stringify(story, null, 2));
    world.human.said.length = 0;
    world.human.answers.push("Fine.", "", "y");
    expect((await cmdFeel(world.deps, world.root, QUICK)).exit).toBe(0);
    const said = world.human.said.join("\n");
    expect(said).toContain("── Variant v1");
    expect(said).not.toContain("── Reader card");
  });
});

describe("the principles live in a skill a project composes, not in bungo's code", () => {
  const SKILL = "house/reader-first";
  const LINE = "用講故事的形式講解一次，精彩深刻一點，要有記憶點。";
  const EXEMPLAR_URL = "https://youtu.be/JEQmOjb80A8";
  const EXEMPLAR_TITLE = "重新思考 Claude Code 的最佳實踐｜Anthropic 工程師 Lydia Hallie";
  const skillText = (): string =>
    fs.readFileSync(
      path.join(FIXTURE, "story-rules", "skills", "reader-first", "SKILL.md"),
      "utf8",
    );

  test("the bundled skill carries the guiding line word for word, with what it means for the card, the material and each paragraph", () => {
    const text = skillText();
    expect(text).toContain("axis: principles");
    expect(text).toContain(`\n${LINE}\n`);
    expect(text).toContain("explain each idea once, in the form of a story");
    for (const part of ["講解一次", "講故事的形式", "精彩深刻一點", "要有記憶點"])
      expect(text).toContain(`(${part})`);
    for (const heading of [
      "## The guiding line",
      "## The reader card",
      "## When a view may be used",
      "## Writing",
      "## Reviewing: what each paragraph gives the reader",
      "## An example of doing it well",
    ])
      expect(text).toContain(heading);
    // Reader card: who, what they know, what they walk away with.
    expect(text).toContain("**What they already know.**");
    expect(text).toContain("**What they walk away with.**");
    // Material sufficiency: a view is usable only with its mechanism and an example or evidence.
    expect(text).toContain("1. **The mechanism**");
    expect(text).toContain("2. **An example or evidence**");
    expect(text).toContain("the writer leaves it out");
    expect(text).toContain("nobody researches it here");
    // Writing and reviewing: situation before names; introduce, explain, tie to the reader's gain; once, as a story, with a hook.
    expect(text).toContain("**The situation comes before the name.**");
    expect(text).toContain("It introduces the");
    expect(text).toContain("ties that to what the reader gains");
    expect(text).toContain("**One idea, one explanation, one hook.**");
    expect(text).toContain("is each idea explained once, is it told through a");
    expect(text).toContain("what is its memory hook");
    expect(text).toContain("Flag every paragraph that is a list-like run of");
  });

  test("the skill names its exemplar by title and address, and says it was read from the description and chapter list only", () => {
    const text = skillText();
    expect(text).toContain(`「${EXEMPLAR_TITLE}」`);
    expect(text).toContain("ADAM LIL");
    expect(text).toContain(`<${EXEMPLAR_URL}>`);
    expect(text).toContain("**description and\nchapter list only**");
    expect(text).toContain(
      "The video has no captions, so nothing below is about\nwhat is said in it.",
    );
    // What the description and chapters show, and nothing about the spoken video.
    for (const shown of ["1,053", "13.6%", "89%", "「收得回來嗎？」", "「兩種看法」"])
      expect(text).toContain(shown);
    expect(text).not.toMatch(/transcript|she says in the video|in the video she/i);
  });

  test("the writer's and the reviewer's packets carry it, and the brief's too; the prompts defer to it instead of repeating it", async () => {
    draftAgent(world);
    await draft();
    for (const step of ["brief", "write", "review"]) {
      const run = runOf(step);
      const skills = (
        packetOf(world, run?.run_id as string) as unknown as {
          skills: { id: string; axis: string; why: string }[];
        }
      ).skills;
      expect(skills).toContainEqual(
        expect.objectContaining({ id: SKILL, axis: "principles", why: "selected" }),
      );
      const prompt = promptOf(world, run?.run_id as string);
      expect(prompt).toContain(
        `- [principles] \`${SKILL}\` (selected): read \`packet/skills/house/reader-first/SKILL.md\``,
      );
      // The packet holds the locked copy of the skill, with the line in it.
      const copy = fs.readFileSync(
        path.join(run?.run_dir as string, "packet", "skills", "house", "reader-first", "SKILL.md"),
        "utf8",
      );
      expect(copy).toBe(skillText());
      expect(copy).toContain(LINE);
      expect(copy).toContain(EXEMPLAR_URL);
      // The prompt itself holds no principle of its own.
      expect(prompt).not.toContain(LINE);
    }
    expect(promptOf(world, runOf("write")?.run_id as string)).toContain(
      "How a piece explains something well for this genre is for the principle skills to say, not for this packet. Apply them paragraph by paragraph.",
    );
    expect(promptOf(world, runOf("review")?.run_id as string)).toContain(
      "What counts as a gain, and how an idea has to be explained to count, is for the principle skills to say, not for this packet. Judge each paragraph by them",
    );
    expect(promptOf(world, runOf("brief")?.run_id as string)).toContain(
      "Apply the principle skills below for what a reader card holds and for when something counts as explained.",
    );
    expect(shown()).toContain(`principles:  house/fact-floor, ${SKILL}`);
  });

  test("it is composed by genre: a genre that does not name it is written without it, and still gets its brief", async () => {
    const principles = async (): Promise<Record<string, string[]>> => {
      const assembly = (await draft(STORY, true)).data["assembly"] as {
        steps: { step: string; skills: { id: string; axis: string }[] }[];
      };
      return Object.fromEntries(
        assembly.steps.map((s) => [
          s.step,
          s.skills.filter((k) => k.axis === "principles").map((k) => k.id),
        ]),
      );
    };
    expect((await principles())["write"]).toContain(SKILL);
    editLayer(world, "brand/demo-channel.json", (layer) => {
      layer["genre"] = "short-fiction";
    });
    const fiction = await principles();
    expect(Object.keys(fiction)).toEqual(["brief", "outline", "write", "review"]);
    for (const ids of Object.values(fiction)) expect(ids).not.toContain(SKILL);
  });

  test("no source file holds the line, the exemplar or a default reader: bungo's code is the steps, the skill is the principle", () => {
    const src = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
    const files = (fs.readdirSync(src, { recursive: true }) as string[]).filter((f) =>
      f.endsWith(".ts"),
    );
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const text = fs.readFileSync(path.join(src, file), "utf8");
      expect(text).not.toContain("講故事");
      expect(text).not.toContain("記憶點");
      expect(text).not.toContain("youtu.be");
      expect(text).not.toContain("reader-first");
    }
  });
});
