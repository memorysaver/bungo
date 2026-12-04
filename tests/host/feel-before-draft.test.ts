import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { BungoError } from "../../src/core/errors.ts";
import { commandHelp, renderCommandHelp } from "../../src/help.ts";
import { procedure } from "../../src/skill/index.ts";
import {
  cmdAccept,
  cmdAdopt,
  cmdCollect,
  cmdDraft,
  cmdFeel,
  cmdReframe,
  cmdRun,
  cmdStory,
  type CommandResult,
  type FeelOptions,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import {
  listDraftRuns,
  listFeelRuns,
  listReframeRuns,
  loadAnyRun,
  stateFile,
} from "../../src/host/runs.ts";
import {
  advance,
  dispatchAndCollect,
  draftAgent,
  type DraftScript,
  editLayer,
  editShared,
  FIELD_QUESTIONS,
  makeWorld,
  nextStep,
  packetOf,
  playAgent,
  promptOf,
  QUICK,
  readStoryOf,
  readVoiceLog,
  recordSetupGoal,
  routeExtractor,
  STORY,
  type World,
} from "../helpers.ts";

// What a person says about a story before it has any draft round (at the
// outline stage, say) is recorded like words about a round: first, exactly,
// and taken apart into entries the person confirms. It claims no round. A
// run already at work or held keeps the packet it was given; later packets
// of the story carry the words (docs/design/bungo-design.md D-28).

let world: World;
beforeEach(() => {
  world = makeWorld();
});
afterEach(() => world.cleanup());

const CHAT = "chat, 2026-12-04";
const WORDS = "標題用「一起航行」比「航」好。我偏好兩個字以上的詞，單字讀起來會卡住。";
const ENTRY = "用兩個字以上的詞，不用讀起來會卡住的單字（航行，不是航）。";
const REPLY = "對，這條留著";

const extraction: NonNullable<DraftScript["extraction"]> = (said) => ({
  schema: "bungo-feedback-extract/v1",
  reaction: said.reaction,
  entries: said.words.includes("兩個字以上")
    ? [
        {
          field: "rhetoric",
          quote: "我偏好兩個字以上的詞",
          text: ENTRY,
          anchor: { description: "", requires_source_quote: false },
        },
      ]
    : [],
  questions: said.words.includes("兩個字以上")
    ? FIELD_QUESTIONS.filter((q) => q.field !== "rhetoric")
    : FIELD_QUESTIONS,
});

const all = (result: CommandResult): string => result.text.join("\n");
const records = (story: string, type: string) =>
  readStoryOf(world, story).records.filter((r) => r["type"] === type);
const feel = (story: string, options: FeelOptions): Promise<CommandResult> =>
  cmdFeel(world.deps, world.root, story, options);
const draft = (): Promise<CommandResult> =>
  cmdDraft(world.deps, world.root, QUICK, { dryRun: false });

async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a bungo error");
}

/** Every file of a run's own dir and its state file, as bytes, to show nothing of it changed. */
function runBytes(runId: string): Record<string, string> {
  const project = openProject(world.root);
  const run = loadAnyRun(project, runId);
  const out: Record<string, string> = {
    state: fs.readFileSync(stateFile(project, runId), "utf8"),
  };
  const walk = (dir: string, rel: string): void => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      const at = rel === "" ? name : `${rel}/${name}`;
      if (fs.statSync(full).isDirectory()) walk(full, at);
      else out[at] = fs.readFileSync(full, "utf8");
    }
  };
  walk(run.run_dir, "");
  return out;
}

const inputNames = (runId: string): string[] =>
  (packetOf(world, runId)["inputs"] as { name: string }[]).map((i) => i.name);

describe("feel before the first round, relayed", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    draftAgent(world, { extraction });
    routeExtractor(world);
  });

  test("the words are recorded first, tied to the story's stage, and claim no round; entries are proposed and decided as after a round", async () => {
    const said = await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    const text = all(said);
    expect(text).not.toContain("Write a round first");
    expect(text).toContain("before any draft round");
    expect(text).toContain(ENTRY);
    const [reaction] = records(QUICK, "reaction");
    expect(reaction).toMatchObject({
      type: "reaction",
      before_draft: true,
      stage: "copy",
      about: { stage: "copy", stage_from: "derived" },
      words: WORDS,
      source: { kind: "relayed", said_at: CHAT },
    });
    // Nothing in the record claims a round or a draft that does not exist.
    expect(reaction).not.toHaveProperty("round");
    expect(reaction).not.toHaveProperty("draft");
    expect(said.data["before_draft"]).toBe(true);
    // The words are in the voice log at once, as words after a round are.
    const words = readVoiceLog(world).find((e) => e["kind"] === "reaction");
    expect(words?.["words"]).toBe(WORDS);
    expect(words?.["origin"]).toMatchObject({ story: QUICK, stage: "copy" });
    expect(words?.["origin"]).not.toHaveProperty("round");

    // Matched by text, exactly as after a round: a number or a part is no pick.
    expect(
      (await failure(() => feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: ["1"] })))
        .code,
    ).toBe("pick_mismatch");
    expect(
      (
        await failure(() =>
          feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: ["用兩個字以上"] }),
        )
      ).code,
    ).toBe("pick_mismatch");
    expect(records(QUICK, "feedback")).toEqual([]);

    const decided = await feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: [ENTRY] });
    expect(decided.exit).toBe(0);
    const [feedback] = records(QUICK, "feedback");
    expect(feedback).toMatchObject({
      status: "confirmed",
      reaction: reaction?.["id"],
      before_draft: true,
      about: { stage: "copy" },
      entries: [{ field: "rhetoric", text: ENTRY }],
      picked: [{ text: ENTRY }],
    });
    expect(feedback).not.toHaveProperty("round");
    expect(feedback).not.toHaveProperty("draft");
    // The kept entry goes to the brand's voice log, where every later piece finds it.
    const rhetoric = readVoiceLog(world).find((e) => e["kind"] === "rhetoric");
    expect(rhetoric).toMatchObject({ direction: ENTRY, confirmation: REPLY });
    expect(all(decided)).toContain("voice log");
    expect(all(decided)).toContain("next");
  });

  test("the first round is written with the words and the kept entry; feel after it works as before", async () => {
    await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    await feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: [ENTRY] });
    const written = await draft();
    expect(written.exit).toBe(0);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    for (const step of ["brief", "write", "review"]) {
      const run = runs.find((r) => r.step === step);
      expect(inputNames(run?.run_id as string)).toContain("said-before");
      const prompt = promptOf(world, run?.run_id as string);
      expect(prompt).toContain("before any draft round");
      expect(prompt).toContain(WORDS);
    }
    const writer = runs.find((r) => r.step === "write");
    expect(promptOf(world, writer?.run_id as string)).toContain(ENTRY);
    // The write it reads had the same words: the reviewer is told nothing more.
    const reviewPrompt = promptOf(world, runs.find((r) => r.step === "review")?.run_id as string);
    expect(reviewPrompt).toContain("Say in your notes where the work does not follow them");
    expect(reviewPrompt).not.toContain("The work you read was started before");

    // Words about round 1 are a reaction to round 1, as they always were.
    const after = await feel(QUICK, { relayedFrom: CHAT, verbatim: "v1 好一點" });
    expect(after.exit).toBe(0);
    const reactions = records(QUICK, "reaction");
    expect(reactions).toHaveLength(2);
    expect(reactions[1]).toMatchObject({ stage: "copy", round: 1 });
    expect(reactions[1]).not.toHaveProperty("before_draft");
    // The next round still carries what was said before the first one.
    const second = await draft();
    expect(second.exit).toBe(0);
    const writer2 = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "write",
    );
    expect(writer2?.round).toBe(2);
    expect(promptOf(world, writer2?.run_id as string)).toContain(WORDS);
    expect(promptOf(world, writer2?.run_id as string)).toContain("v1 好一點");
  });

  test("no route, or an extractor that fails, never holds the words up", async () => {
    world = makeWorld();
    await recordSetupGoal(world);
    world.human.interactive = false;
    draftAgent(world, { extraction });
    const plain = await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    expect(plain.exit).toBe(0);
    expect(records(QUICK, "reaction")).toHaveLength(1);
    expect(all(plain)).toContain("Hint:");

    routeExtractor(world);
    draftAgent(world, {
      extraction: (said) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: said.reaction,
        entries: [{ field: "rhetoric", quote: "words nobody said", text: "made up" }],
        questions: FIELD_QUESTIONS.filter((q) => q.field !== "rhetoric"),
      }),
    });
    const bad = await feel(QUICK, { relayedFrom: CHAT, verbatim: "第二次說的話" });
    expect(bad.exit).toBe(3);
    expect(bad.data["entries_problem"]).toBeDefined();
    expect(records(QUICK, "reaction")).toHaveLength(2);
    expect(records(QUICK, "feedback")).toEqual([]);
  });

  test("replay and direction say what to do instead; accept still needs a round", async () => {
    const file = path.join(world.root, "said.txt");
    fs.writeFileSync(file, WORDS);
    const replay = await failure(() =>
      feel(QUICK, { replay: file, replaySource: "an old chat log" }),
    );
    expect(replay.code).toBe("no_draft");
    expect(replay.message).toContain("--relayed-from");
    expect(replay.message).not.toContain("Write a round first");
    const direction = await failure(() =>
      feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS, direction: "2" }),
    );
    expect(direction.code).toBe("no_directions");
    expect(records(QUICK, "reaction")).toEqual([]);
    const accept = await failure(() =>
      cmdAccept(world.deps, world.root, QUICK, {
        relayedFrom: CHAT,
        verbatim: "v1",
        variant: "v1",
      }),
    );
    expect(accept.code).toBe("no_draft");
    expect(accept.message).toContain("bungo feel");
  });
});

describe("feel before the first round, at a terminal", () => {
  test("the person types the words and goes through the entries", async () => {
    await recordSetupGoal(world);
    draftAgent(world, { extraction });
    routeExtractor(world);
    // The words, yes to record them; keep the one entry, skip the four questions, add nothing, yes.
    world.human.asked.length = 0;
    world.human.answers.push(WORDS, "y", "y", "", "", "", "", "", "y");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(world.human.asked[0]).toContain("Say it in your own words");
    expect(world.human.said.join("\n")).toContain("before any draft round");
    // The sample story has the outline module off: no outline is promised.
    expect(world.human.said.join("\n")).toContain("and go to the story's next draft round.");
    expect(world.human.said.join("\n")).not.toContain("next outline");
    const [reaction] = records(QUICK, "reaction");
    expect(reaction).toMatchObject({ before_draft: true, source: { kind: "human" } });
    expect(records(QUICK, "feedback")[0]).toMatchObject({
      status: "confirmed",
      entries: [{ text: ENTRY }],
    });
    expect(readVoiceLog(world).some((e) => e["kind"] === "rhetoric")).toBe(true);
  });
});

describe("held proposals of words said before a round, at a terminal and dropped", () => {
  beforeEach(async () => {
    await recordSetupGoal(world);
    draftAgent(world, { extraction });
    routeExtractor(world);
    // Relayed words whose proposal nobody decided yet.
    world.human.interactive = false;
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS })).exit).toBe(0);
    world.human.interactive = true;
    world.human.asked.length = 0;
  });

  test("at a terminal the person may type new and say something else; the first words stay as they were", async () => {
    const other = "開頭太慢了。";
    // new, the words, yes; skip the five questions, add nothing, yes.
    world.human.answers.push("new", other, "y", "", "", "", "", "", "", "y");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    expect(world.human.asked[0]).toContain("type new to say something else instead");
    const reactions = records(QUICK, "reaction");
    expect(reactions.map((r) => r["words"])).toEqual([WORDS, other]);
    expect(reactions[1]).toMatchObject({ before_draft: true, source: { kind: "human" } });
    expect(records(QUICK, "feedback")).toMatchObject([
      { reaction: reactions[1]?.["id"], status: "confirmed", entries: [] },
    ]);
    // The first words' proposal is still held: nobody decided it.
    expect(records(QUICK, "feedback").some((f) => f["reaction"] === reactions[0]?.["id"])).toBe(
      false,
    );
  });

  test("--run --drop sets the proposal aside: no entry, nothing more in the voice log, the words stay", async () => {
    world.human.interactive = false;
    const [run] = listFeelRuns(openProject(world.root), QUICK);
    const logBefore = readVoiceLog(world);
    const dropped = await feel(QUICK, {
      run: run?.run_id as string,
      drop: true,
      relayedFrom: CHAT,
      verbatim: "那個不用了",
    });
    expect(dropped.exit).toBe(0);
    expect(records(QUICK, "feedback")[0]).toMatchObject({
      status: "dropped",
      entries: [],
      before_draft: true,
    });
    expect(readVoiceLog(world)).toEqual(logBefore);
    expect(all(dropped)).not.toContain("next outline");
    // The words still reach the first round, without the entry nobody kept.
    expect((await draft()).exit).toBe(0);
    const writer = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt).toContain(WORDS);
    expect(prompt).not.toContain(ENTRY);
  });
});

describe("feel at the outline stage of the staged path", () => {
  test("the words name the outline run at work; that run is never changed, and the next outline packet carries them", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    world.human.interactive = false;
    routeExtractor(world);
    draftAgent(world, { extraction });
    // The outline writer starts and is still at work.
    const started = await cmdRun(world.deps, world.root, "outline", STORY, {
      with: [],
      dryRun: false,
    });
    const writer = started.data["run_id"] as string;
    const before = runBytes(writer);

    const said = await feel(STORY, { relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    const [reaction] = records(STORY, "reaction");
    expect(reaction).toMatchObject({
      before_draft: true,
      stage: "outline",
      about: { stage: "outline", outline: { run_id: writer, role: "writer", state: "dispatched" } },
    });
    expect(reaction).not.toHaveProperty("round");
    expect(all(said)).toContain(writer);
    await feel(STORY, { relayedFrom: CHAT, verbatim: REPLY, keepText: [ENTRY] });
    // The run at work keeps its packet, its prompt and its state.
    expect(runBytes(writer)).toEqual(before);
    expect(inputNames(writer)).not.toContain("said-before");

    // It finishes as it was started; collecting it changes nothing of its packet.
    playAgent(world, writer);
    world.hc.finishAll();
    expect((await cmdCollect(world.deps, world.root, writer, { offline: false })).exit).toBe(0);
    expect(inputNames(writer)).not.toContain("said-before");
    expect(nextStep(world)).toMatchObject({ kind: "dispatch", stage: "outline", role: "reviewer" });

    // The reviewer is given the words, and told the outline it reads was
    // started before them. Here it does not pass the outline anyway, so the
    // next outline packet is written, and that one carries them.
    const reviewer = await dispatchAndCollect(world, { verdict: "fail" });
    expect(inputNames(reviewer)).toContain("said-before");
    const reviewerPrompt = promptOf(world, reviewer);
    expect(reviewerPrompt).toContain(
      "The work you read was started before these words were said: note where it does not follow them as information, not as a failure.",
    );
    expect(reviewerPrompt).not.toContain("Say in your notes where the work does not follow them");
    cmdAdopt(world.deps, world.root, reviewer, readStoryOf(world, STORY).revision);
    const step = nextStep(world);
    expect(step).toMatchObject({ kind: "dispatch", stage: "outline", role: "writer" });
    const again = await cmdRun(world.deps, world.root, "outline", STORY, {
      with: [],
      dryRun: false,
    });
    const next = again.data["run_id"] as string;
    expect(inputNames(next)).toContain("said-before");
    const prompt = promptOf(world, next);
    expect(prompt).toContain(WORDS);
    expect(prompt).toContain(ENTRY);
    const handed = JSON.parse(
      fs.readFileSync(
        path.join(
          loadAnyRun(openProject(world.root), next).run_dir,
          "packet",
          "inputs",
          "said-before.json",
        ),
        "utf8",
      ),
    ) as { said: { reaction: string; words: string; entries: { text: string }[] }[] };
    expect(handed.said).toHaveLength(1);
    expect(handed.said[0]).toMatchObject({ reaction: reaction?.["id"], words: WORDS });
    expect(handed.said[0]?.entries.map((e) => e.text)).toEqual([ENTRY]);
  });

  test("a held outline is named with its tree, and the extractor is given it to read", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "outline");
    world.human.interactive = false;
    routeExtractor(world);
    const writer = await dispatchAndCollect(world);
    const run = loadAnyRun(openProject(world.root), writer);
    draftAgent(world, { extraction });
    await feel(STORY, { relayedFrom: CHAT, verbatim: WORDS });
    const [reaction] = records(STORY, "reaction");
    expect(reaction?.["about"]).toEqual({
      stage: "outline",
      stage_from: "derived",
      outline: {
        run_id: writer,
        role: "writer",
        state: "held",
        attempt_id: `${writer}.r${run.round}.a${run.attempt}`,
        tree_sha256: run.tree_sha256,
      },
    });
    const [extract] = listFeelRuns(openProject(world.root), STORY);
    expect(extract?.reaction).toBe(reaction?.["id"]);
    const names = (extract?.inputs ?? []).map((i) => i.name);
    expect(names).toContain("reaction");
    expect(names.some((n) => n.startsWith("previous/outline/"))).toBe(true);
    expect(promptOf(world, extract?.run_id as string)).toContain("before any draft round");
  });
});

describe("feel at the copy stage of the staged path", () => {
  test("a held copy draft is named next to the adopted outline; the words go to the next draft, not to an outline", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");
    world.human.interactive = false;
    const copy = await dispatchAndCollect(world);
    const said = await feel(STORY, { relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    const [reaction] = records(STORY, "reaction");
    expect(reaction).toMatchObject({
      before_draft: true,
      stage: "copy",
      about: {
        stage: "copy",
        stage_from: "derived",
        outline: { role: "writer", state: "adopted" },
        copy: { run_id: copy, role: "writer", state: "held" },
      },
    });
    const text = all(said);
    expect(text).toContain(`copy run ${copy} was held`);
    expect(text).toContain("next draft round;");
    expect(text).not.toContain("next outline and next draft round");
    // The held copy draft keeps its packet; its reviewer is told it came first.
    expect(inputNames(copy)).not.toContain("said-before");
    const reviewer = await dispatchAndCollect(world);
    expect(loadAnyRun(openProject(world.root), reviewer).role).toBe("reviewer");
    expect(inputNames(reviewer)).toContain("said-before");
    expect(promptOf(world, reviewer)).toContain(
      "The work you read was started before these words were said",
    );
  });

  test("a copy writer dispatched after the words carries them; its reviewer holds it to them", async () => {
    await advance(world, (s) => s.kind === "dispatch" && s.stage === "copy" && s.role === "writer");
    world.human.interactive = false;
    expect((await feel(STORY, { relayedFrom: CHAT, verbatim: WORDS })).exit).toBe(0);
    const copy = await dispatchAndCollect(world);
    expect(loadAnyRun(openProject(world.root), copy).role).toBe("writer");
    expect(inputNames(copy)).toContain("said-before");
    // The copy researcher's run is a target of the reviewer too, and is never
    // given these words: it does not make the reviewer think the writer lacked them.
    const reviewer = await dispatchAndCollect(world);
    expect(loadAnyRun(openProject(world.root), reviewer).role).toBe("reviewer");
    const prompt = promptOf(world, reviewer);
    expect(prompt).toContain("Say in your notes where the work does not follow them");
    expect(prompt).not.toContain("started before");
  });
});

describe("feel before the first round of a draft loop with an outline step", () => {
  test("held steps of an unfinished round are reused, not redone; only the steps that run after the words carry them", async () => {
    await recordSetupGoal(world);
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["modules"] = { research: false, outline: true, fact_check: false };
    });
    world.human.interactive = false;
    routeExtractor(world);
    const script = draftAgent(world, { extraction, played: [], badReview: true });
    expect((await failure(() => draft())).code).toBe("draft_step_rejected");
    const held = listDraftRuns(openProject(world.root), QUICK);
    const outline = held.find((r) => r.step === "outline");
    const write = held.find((r) => r.step === "write");
    expect(outline?.state).toBe("held");
    const outlineBefore = runBytes(outline?.run_id as string);
    const writeBefore = runBytes(write?.run_id as string);

    const said = await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    expect(runBytes(outline?.run_id as string)).toEqual(outlineBefore);
    expect(runBytes(write?.run_id as string)).toEqual(writeBefore);
    expect(records(QUICK, "reaction")[0]).toMatchObject({
      before_draft: true,
      about: { outline: { run_id: outline?.run_id, role: "writer", state: "held" } },
    });

    script.badReview = false;
    script.played = [];
    expect((await draft()).exit).toBe(0);
    // The held steps are reused as they are: their packets never carry the words.
    expect(script.played).toEqual(["review"]);
    const { state: _o, ...outlineFiles } = outlineBefore;
    const { state: _w, ...writeFiles } = writeBefore;
    expect(runBytes(outline?.run_id as string)).toMatchObject(outlineFiles);
    expect(runBytes(write?.run_id as string)).toMatchObject(writeFiles);
    expect(inputNames(write?.run_id as string)).not.toContain("said-before");
    const review = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "review",
    );
    expect(inputNames(review?.run_id as string)).toContain("said-before");
  });
});

describe("before the first round: the reframer, and a held proposal decided by its run", () => {
  const OPEN = "我想要更吸引人一點，現在讀起來有點平。";
  const SUSPENSE = {
    origin: "bank",
    bank_id: "structure/suspense",
    term_zh: "懸念",
    term_en: "suspense",
    quote: "吸引人一點",
    meaning: "標題先留一個問題，讓人想點進來找答案。",
  };

  beforeEach(async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    routeExtractor(world);
  });

  test("the reframer reads the words as after a round; the terms kept reach the first round", async () => {
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
        kind: "claude",
        model: "example-naming-model",
        effort: "low",
      };
    });
    draftAgent(world, {
      extraction,
      reframe: (r) =>
        r.parts.some((p) => p.text.includes("吸引人一點"))
          ? {
              reframe: "terms",
              terms: [
                SUSPENSE,
                {
                  ...SUSPENSE,
                  bank_id: "visual/color-tone",
                  term_zh: "色調",
                  term_en: "color tone",
                  quote: "有點平",
                  meaning: "封面和標題給人偏暖的感覺。",
                },
              ],
            }
          : { reframe: "none", reason: "already_specific", note: "says what to change" },
    });
    const said = await feel(QUICK, { relayedFrom: CHAT, verbatim: OPEN });
    expect(said.exit).toBe(0);
    expect(all(said)).toContain("懸念 (suspense)");
    const [run] = listReframeRuns(openProject(world.root), QUICK);
    const reframerPrompt = promptOf(world, run?.run_id as string);
    expect(reframerPrompt).toContain(OPEN);
    expect(reframerPrompt).toContain("at the copy stage, before any draft round");
    expect(reframerPrompt).not.toContain("undefined");
    const kept = await cmdReframe(world.deps, world.root, undefined, {
      story: QUICK,
      relayedFrom: CHAT,
      verbatim: "懸念對",
      keepText: ["懸念 (suspense)"],
    });
    expect(kept.exit).toBe(0);
    const [record] = records(QUICK, "reframe");
    expect(record?.["from"]).toEqual({
      kind: "feel",
      reaction: records(QUICK, "reaction")[0]?.["id"],
      stage: "copy",
    });
    expect((await draft()).exit).toBe(0);
    const writer = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    // The term travels with the words in said-before, never in a round's own reframe input.
    expect(inputNames(writer?.run_id as string)).toContain("said-before");
    expect(inputNames(writer?.run_id as string)).not.toContain("reframe");
    expect(promptOf(world, writer?.run_id as string)).toContain('懸念 (suspense) for "吸引人一點"');
    // Its id is one of said-before's own, never a round's r1.
    const handed = JSON.parse(
      fs.readFileSync(
        path.join(writer?.run_dir as string, "packet", "inputs", "said-before.json"),
        "utf8",
      ),
    ) as { said: { terms?: { id: string }[] }[] };
    expect(handed.said[0]?.terms?.map((t) => t.id)).toEqual(["b1"]);
  });

  test("after round 1, --from feel still decides a held proposal for words said before it; with no such words it is no_open_reaction", async () => {
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
        kind: "claude",
        model: "example-naming-model",
        effort: "low",
      };
    });
    draftAgent(world, {
      extraction,
      reframe: (r) =>
        r.parts.some((p) => p.text.includes("吸引人一點"))
          ? {
              reframe: "terms",
              terms: [
                SUSPENSE,
                {
                  ...SUSPENSE,
                  bank_id: "visual/color-tone",
                  term_zh: "色調",
                  term_en: "color tone",
                  quote: "有點平",
                  meaning: "封面和標題給人偏暖的感覺。",
                },
              ],
            }
          : { reframe: "none", reason: "already_specific", note: "says what to change" },
    });
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: OPEN })).exit).toBe(0);
    // Nobody decides the terms before round 1 is written.
    expect((await draft()).exit).toBe(0);
    const relay = { story: QUICK, relayedFrom: CHAT, verbatim: "懸念對" };
    // No reaction waits for round 2: the held proposal is read, by default too.
    const kept = await cmdReframe(world.deps, world.root, undefined, {
      ...relay,
      keepText: ["懸念 (suspense)"],
    });
    expect(kept.exit).toBe(0);
    const [record] = records(QUICK, "reframe");
    expect(record?.["from"]).toMatchObject({ kind: "feel", stage: "copy" });
    expect(record?.["from"]).not.toHaveProperty("round");
    // A reaction to round 1 is what --from feel reads once there is one.
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: "v1 好一點" })).exit).toBe(0);
    const second = await draft();
    expect(second.exit).toBe(0);
    const writer2 = listDraftRuns(openProject(world.root), QUICK).findLast(
      (r) => r.step === "write",
    );
    expect(writer2?.round).toBe(2);
    expect(promptOf(world, writer2?.run_id as string)).toContain(
      '懸念 (suspense) for "吸引人一點"',
    );
    // After round 2 nothing about it waits; --from feel reads the words said
    // before round 1 again, and the person already decided their terms.
    const again = await failure(() =>
      cmdReframe(world.deps, world.root, undefined, {
        ...relay,
        from: "feel",
        keepText: ["懸念 (suspense)"],
      }),
    );
    expect(again.code).toBe("no_proposal");
    expect(again.message).toContain("before any draft round");
  });

  test("once the piece is accepted, --from feel reads no words said before a round and starts no reframer", async () => {
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
        kind: "claude",
        model: "example-naming-model",
        effort: "low",
      };
    });
    draftAgent(world, {
      extraction,
      reframe: (r) =>
        r.parts.some((p) => p.text.includes("吸引人一點"))
          ? { reframe: "terms", terms: [SUSPENSE] }
          : { reframe: "none", reason: "already_specific", note: "says what to change" },
    });
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: OPEN })).exit).toBe(0);
    expect((await draft()).exit).toBe(0);
    const accepted = await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v1",
      relayedFrom: CHAT,
      verbatim: "就用 v1",
    });
    expect(accepted.exit).toBe(0);
    const runs = listReframeRuns(openProject(world.root), QUICK).length;
    const relay = { story: QUICK, relayedFrom: CHAT, verbatim: "懸念對" };
    // Deciding the held proposal now would reach no packet: refused.
    const deciding = await failure(() =>
      cmdReframe(world.deps, world.root, undefined, {
        ...relay,
        from: "feel",
        keepText: ["懸念 (suspense)"],
      }),
    );
    expect(deciding.code).toBe("no_open_reaction");
    expect(deciding.message).toContain("the piece is accepted");
    expect(deciding.message).toContain("Nothing was started");
    // Nor is a new reframer started on the words.
    const reading = await failure(() =>
      cmdReframe(world.deps, world.root, undefined, { story: QUICK, from: "feel" }),
    );
    expect(reading.code).toBe("no_open_reaction");
    expect(listReframeRuns(openProject(world.root), QUICK)).toHaveLength(runs);
    expect(records(QUICK, "reframe")).toHaveLength(0);
  });

  test("with no words said before a round, --from feel after the latest round is no_open_reaction, and says why", async () => {
    draftAgent(world, { extraction });
    expect((await draft()).exit).toBe(0);
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: "v1 好一點" })).exit).toBe(0);
    expect((await draft()).exit).toBe(0);
    const none = await failure(() =>
      cmdReframe(world.deps, world.root, undefined, { story: QUICK, from: "feel" }),
    );
    expect(none.code).toBe("no_open_reaction");
    expect(none.message).toContain("terms for older words would reach no packet");
    expect(none.message).not.toContain("would reach no round");
  });

  test("a proposal nobody decided stays held; --run decides it, and says the words came before any round", async () => {
    draftAgent(world, { extraction });
    await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    // The person says something else before deciding the first proposal.
    await feel(QUICK, { relayedFrom: CHAT, verbatim: OPEN });
    const undecided = await failure(() =>
      feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: [ENTRY] }),
    );
    expect(undecided.code).toBe("pick_mismatch");
    const first = listFeelRuns(openProject(world.root), QUICK)[0];
    const decided = await feel(QUICK, {
      run: first?.run_id as string,
      relayedFrom: CHAT,
      verbatim: REPLY,
      keepText: [ENTRY],
    });
    expect(decided.exit).toBe(0);
    expect(all(decided)).toContain("before any draft round");
    expect(records(QUICK, "feedback")[0]).toMatchObject({
      reaction: records(QUICK, "reaction")[0]?.["id"],
      before_draft: true,
      entries: [{ text: ENTRY }],
    });
    // Both sets of words reach the first round, oldest first, with what was kept.
    expect((await draft()).exit).toBe(0);
    const writer = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    const prompt = promptOf(world, writer?.run_id as string);
    expect(prompt.indexOf(WORDS)).toBeLessThan(prompt.indexOf(OPEN));
    expect(prompt).toContain(ENTRY);
  });
});

describe("help and the bundled skill say feel works before the first round", () => {
  test("bungo feel --help and the feel procedure say where the words go and what happens to kept entries", () => {
    const help = renderCommandHelp(
      commandHelp("feel") as NonNullable<ReturnType<typeof commandHelp>>,
    );
    expect(help).toContain("before the first round");
    const flat = (text: string): string => text.replace(/\s+/g, " ");
    expect(flat(help)).toContain("next outline (with the outline module on) and next draft round");
    expect(help).toContain("voice log");
    expect(help).not.toContain("Write a round first");
    const reframeHelp = renderCommandHelp(
      commandHelp("reframe") as NonNullable<ReturnType<typeof commandHelp>>,
    );
    expect(reframeHelp).toContain("Words the person said before the first round");
    // Their terms travel with the words and get no per-term check.
    expect(flat(reframeHelp)).toContain(
      "they are shown to the writer and the reviewer with the words, and are not checked term by term",
    );
    expect(flat(procedure("reframe")?.text ?? "")).toContain(
      "They are shown to the writer and the reviewer with the words, and are not checked term by term",
    );
    expect(procedure("reframe")?.text ?? "").toContain(
      "A proposal for them can still be decided\nafter round 1.",
    );
    const doc = procedure("feel")?.text ?? "";
    expect(doc).toContain("## Before the first round");
    expect(flat(doc)).toContain(
      "story's next outline (when the story has the outline module on) and next draft round",
    );
    expect(doc).toContain("keeps the packet it was given");
    expect(flat(doc)).toContain("Its reviewer is told the work was started before them");
    expect(flat(doc)).toContain("are not checked term by term");
  });
});

describe("what is kept before the first round never redoes or ends a step of a round in progress", () => {
  const OPEN = "我想要更吸引人一點，現在讀起來有點平。";
  const TERM = {
    origin: "bank",
    bank_id: "structure/suspense",
    term_zh: "懸念",
    term_en: "suspense",
    quote: "吸引人一點",
    meaning: "標題先留一個問題，讓人想點進來找答案。",
  };
  const WORDS_BOTH = `${WORDS}${OPEN}`;
  const reframing: NonNullable<DraftScript["reframe"]> = (r) =>
    r.parts.some((p) => p.text.includes("吸引人一點"))
      ? {
          reframe: "terms",
          terms: [
            TERM,
            {
              ...TERM,
              bank_id: "visual/color-tone",
              term_zh: "色調",
              term_en: "color tone",
              quote: "有點平",
              meaning: "封面和標題給人偏暖的感覺。",
            },
          ],
        }
      : { reframe: "none", reason: "already_specific", note: "says what to change" };

  beforeEach(async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    routeExtractor(world);
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
        kind: "claude",
        model: "example-naming-model",
        effort: "low",
      };
    });
  });

  /** The person speaks, keeps the entry, and keeps a term: all relayed. */
  async function speakAndKeep(): Promise<CommandResult> {
    expect((await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS_BOTH })).exit).toBe(0);
    expect(
      (await feel(QUICK, { relayedFrom: CHAT, verbatim: REPLY, keepText: [ENTRY] })).exit,
    ).toBe(0);
    const kept = await cmdReframe(world.deps, world.root, undefined, {
      story: QUICK,
      relayedFrom: CHAT,
      verbatim: "懸念對",
      keepText: ["懸念 (suspense)"],
    });
    expect(kept.exit).toBe(0);
    return kept;
  }

  test("a held write step: an entry and a term kept, then draft again; only the review runs, and it is told the write came first", async () => {
    const script = draftAgent(world, {
      extraction,
      reframe: reframing,
      played: [],
      badReview: true,
    });
    expect((await failure(() => draft())).code).toBe("draft_step_rejected");
    const write = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    const { state: _s, ...writeFiles } = runBytes(write?.run_id as string);
    const kept = all(await speakAndKeep());
    expect(records(QUICK, "reframe")).toHaveLength(1);
    // The held write keeps its packet: only packets built from now on get the term.
    expect(kept).toContain("A run already at work or held keeps the packet it was given.");
    expect(kept).toContain(
      `Each term goes with the person's words to story ${QUICK}'s next draft round.`,
    );
    expect(kept).toContain(
      `Next: bungo draft --story ${QUICK}   (the first round is written with these words)`,
    );
    expect(kept).not.toContain("the writer and the reviewer of the next round");

    script.badReview = false;
    script.played = [];
    world.progress.length = 0;
    expect((await draft()).exit).toBe(0);
    expect(script.played).toEqual(["review"]);
    expect(world.progress.join("\n")).toContain("write: using the result already collected");
    expect(runBytes(write?.run_id as string)).toMatchObject(writeFiles);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    expect(runs.filter((r) => r.step === "write")).toHaveLength(1);
    const review = runs.findLast((r) => r.step === "review");
    expect(inputNames(review?.run_id as string)).toContain("said-before");
    expect(inputNames(review?.run_id as string)).not.toContain("reframe");
    const prompt = promptOf(world, review?.run_id as string);
    expect(prompt).toContain(ENTRY);
    expect(prompt).toContain('懸念 (suspense) for "吸引人一點"');
    expect(prompt).toContain("The work you read was started before these words were said");
  });

  test("a step still at work is picked up, never ended as stale, when words, an entry and a term are kept meanwhile", async () => {
    const file = path.join(world.root, ".bungo", "config.json");
    const config = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    config["hc"] = { executable: "hc", wait_timeout_seconds: 30, poll_seconds: 1 };
    fs.writeFileSync(file, JSON.stringify(config));
    // The brief starts and does not finish in time.
    expect((await failure(() => draft())).code).toBe("still_working");
    const [brief] = listDraftRuns(openProject(world.root), QUICK);
    expect(brief?.state).toBe("dispatched");
    const before = runBytes(brief?.run_id as string);

    const script = draftAgent(world, { extraction, reframe: reframing, played: [] });
    await speakAndKeep();
    expect(runBytes(brief?.run_id as string)).toEqual(before);

    // The brief finishes; the next draft picks the same run up.
    const terminal = world.hc.terminals.find((t) => t.params.cwd === brief?.run_dir);
    world.hc.onRun?.(terminal?.params as never, terminal as never);
    script.played = [];
    world.progress.length = 0;
    expect((await draft()).exit).toBe(0);
    expect(world.progress.join("\n")).toContain(`brief: picking up run ${brief?.run_id}`);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    expect(runs.filter((r) => r.step === "brief").map((r) => r.run_id)).toEqual([brief?.run_id]);
    expect(inputNames(brief?.run_id as string)).not.toContain("said-before");
    const writer = runs.find((r) => r.step === "write");
    expect(inputNames(writer?.run_id as string)).toContain("said-before");
    expect(promptOf(world, writer?.run_id as string)).toContain(ENTRY);
  });
});

describe("where the words are tied when the stage cannot be derived", () => {
  test("the record says the stage is the default, and why; nothing claims a derived stage", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    // A lock the host cannot read: the staged path cannot derive where the story is.
    fs.writeFileSync(path.join(world.root, "story-rules", "skills-lock.json"), "{}\n");
    const said = await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
    expect(said.exit).toBe(0);
    const [reaction] = records(QUICK, "reaction");
    expect(reaction?.["about"]).toMatchObject({ stage: "copy", stage_from: "default" });
    const about = (reaction?.["about"] ?? {}) as Record<string, unknown>;
    expect(String(about["stage_note"])).not.toBe("");
    expect(all(said)).toContain("the staged path derived none");
  });
});

describe("a reading kept before the first round never takes seeds away from a held write", () => {
  const SECOND = "second-story";
  const READING_QUICK = "這份素材的重點是兩派人怎麼看同一件事。";
  const READING_SECOND = "素材其實在講一個人怎麼每天出一點貨。";
  const keepReading = async (story: string, reading: string): Promise<void> => {
    expect((await feel(story, { relayedFrom: CHAT, verbatim: WORDS })).exit).toBe(0);
    expect(
      (
        await feel(story, {
          relayedFrom: CHAT,
          verbatim: REPLY,
          add: [`material_reading=${reading}`],
        })
      ).exit,
    ).toBe(0);
  };

  test("seeded write held, a material reading kept for the story's own words: only the review runs", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    routeExtractor(world);
    cmdStory(world.deps, world.root, "add", {
      story: SECOND,
      material: [],
      topic: "A habit for shipping a solo product",
    });
    const script = draftAgent(world, {
      extraction: (said) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: said.reaction,
        entries: [],
        questions: FIELD_QUESTIONS,
      }),
      played: [],
      badReview: true,
    });
    // A reading kept for another story's words before its first round is a
    // seed, as one kept after a round is (D-28).
    await keepReading(QUICK, READING_QUICK);
    const second = (): Promise<CommandResult> =>
      cmdDraft(world.deps, world.root, SECOND, { dryRun: false });
    expect((await failure(() => second())).code).toBe("draft_step_rejected");
    const write = listDraftRuns(openProject(world.root), SECOND).find((r) => r.step === "write");
    expect(write?.state).toBe("held");
    expect(inputNames(write?.run_id as string)).toContain("seeds");
    const { state: _s, ...writeFiles } = runBytes(write?.run_id as string);

    // This story's own reading, said before any round, travels in said-before;
    // it does not take the seeds the held write was given away.
    await keepReading(SECOND, READING_SECOND);
    script.badReview = false;
    script.played = [];
    expect((await second()).exit).toBe(0);
    expect(script.played).toEqual(["review"]);
    expect(runBytes(write?.run_id as string)).toMatchObject(writeFiles);
    const runs = listDraftRuns(openProject(world.root), SECOND);
    expect(runs.filter((r) => r.step === "write")).toHaveLength(1);
    const review = runs.findLast((r) => r.step === "review");
    expect(promptOf(world, review?.run_id as string)).toContain(READING_SECOND);
  });
});

describe("where the output says the words go", () => {
  test("a next outline is promised only when the story has the outline module on", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    // The sample story switches the outline module off: no outline is written.
    const off = all(await feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS }));
    expect(off).toContain(`go to story ${QUICK}'s next draft round;`);
    expect(off).not.toContain("next outline");
    editLayer(world, "story/quick-story.json", (layer) => {
      layer["modules"] = { research: false, outline: true, fact_check: false };
    });
    const on = all(await feel(QUICK, { relayedFrom: CHAT, verbatim: `${WORDS} 再說一次。` }));
    expect(on).toContain(`go to story ${QUICK}'s next outline and next draft round;`);
  });
});

describe("words recorded while a draft is still at work", () => {
  test("the person speaks while the brief is at work: the write and review of that same draft carry the words", async () => {
    await recordSetupGoal(world);
    world.human.interactive = false;
    const script = draftAgent(world, { played: [] });
    const play = world.hc.onRun;
    let said: Promise<CommandResult> | undefined;
    world.hc.onRun = (params, terminal) => {
      const packet = JSON.parse(
        fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
      ) as { draft?: { step: string } };
      if (packet.draft?.step !== "brief" || said !== undefined) {
        play?.(params, terminal);
        return;
      }
      // From another shell, while the brief is at work: the brief finishes
      // only once the words are on record.
      said = feel(QUICK, { relayedFrom: CHAT, verbatim: WORDS });
      void said.then(() => play?.(params, terminal));
    };
    expect((await draft()).exit).toBe(0);
    expect((await (said as Promise<CommandResult>)).exit).toBe(0);
    expect(script.played).toEqual(["brief", "write", "review"]);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    const brief = runs.find((r) => r.step === "brief");
    expect(inputNames(brief?.run_id as string)).not.toContain("said-before");
    const writer = runs.find((r) => r.step === "write");
    expect(inputNames(writer?.run_id as string)).toContain("said-before");
    expect(promptOf(world, writer?.run_id as string)).toContain(WORDS);
    const review = runs.findLast((r) => r.step === "review");
    expect(inputNames(review?.run_id as string)).toContain("said-before");
    const prompt = promptOf(world, review?.run_id as string);
    expect(prompt).toContain(WORDS);
    expect(prompt).not.toContain("started before");
  });
});
