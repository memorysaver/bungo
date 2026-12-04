/**
 * D-27: named terms for how a person wants a piece to feel. A reframer
 * proposes, from the person's words on record; the person keeps, rewords or
 * drops each term; the terms are filed next to the words, which never change,
 * and later rounds are given each term with the words it names.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { main } from "../../src/cli.ts";
import { sha256 } from "../../src/core/digest.ts";
import { BungoError } from "../../src/core/errors.ts";
import {
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdReframe,
  cmdStory,
  cmdTechnique,
  type CommandResult,
  type ReframeOptions,
} from "../../src/host/commands.ts";
import { openProject } from "../../src/host/project.ts";
import { listDraftRuns, listFeelRuns, listReframeRuns } from "../../src/host/runs.ts";
import {
  draftAgent,
  type DraftScript,
  editShared,
  FEEDBACK_FIXTURES,
  makeWorld,
  packetOf,
  promptOf,
  QUICK,
  readStoryOf,
  recordSetupGoal,
  routeExtractor,
  type World,
} from "../helpers.ts";

const CHAT = "chat, 2026-12-04";

/** A goal in the open words people use for how a piece should feel. */
const GOAL = {
  audience: "剛開始做產品的人",
  desired_action: "看到標題就想點進來",
  takeaway: "整體要溫暖一點，不要太平",
};
/** What a person says about a round, just as open. */
const REACTION = "我想要更吸引人一點，現在讀起來有點平。";

const SUSPENSE = (quote: string) => ({
  origin: "bank",
  bank_id: "structure/suspense",
  term_zh: "懸念",
  term_en: "suspense",
  quote,
  meaning: "標題先留一個問題，讓人想點進來找答案。",
});
const TONE = (quote: string) => ({
  origin: "bank",
  bank_id: "visual/color-tone",
  term_zh: "色調",
  term_en: "color tone",
  quote,
  meaning: "封面和標題給人偏暖的感覺。",
});
const APOSTROPHE = (quote: string) => ({
  origin: "new",
  category: "rhetoric",
  term_zh: "頓呼",
  term_en: "apostrophe",
  quote,
  meaning: "直接對讀者說話，打破平鋪直敘。",
});

/** A reframer that proposes terms for whichever words it was given. */
const proposing: NonNullable<DraftScript["reframe"]> = (r) => {
  const text = r.parts.map((p) => p.text).join("\n");
  if (text.includes("想點進來"))
    return {
      schema: "bungo-reframe/v1",
      reframe: "terms",
      terms: [SUSPENSE("想點進來"), TONE("溫暖一點")],
    };
  if (text.includes("吸引人一點"))
    return {
      schema: "bungo-reframe/v1",
      reframe: "terms",
      terms: [SUSPENSE("吸引人一點"), APOSTROPHE("讀起來有點平")],
    };
  if (text.includes("封面"))
    return { reframe: "terms", terms: [TONE("封面要暖"), SUSPENSE("留個問題")] };
  return { reframe: "none", reason: "already_specific", note: "says what to change" };
};

let world: World;
beforeEach(async () => {
  world = makeWorld();
  await recordSetupGoal(world);
  world.human.interactive = false;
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
async function failure(fn: () => unknown): Promise<BungoError> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof BungoError) return error;
    throw error;
  }
  throw new Error("expected a refusal");
}

const reframe = (options: ReframeOptions = {}, action?: string): Promise<CommandResult> =>
  cmdReframe(world.deps, world.root, action, { story: QUICK, ...options });
const decide = (options: ReframeOptions): Promise<CommandResult> =>
  reframe({ relayedFrom: CHAT, ...options });
const all = (result: CommandResult): string => result.text.join("\n");
const records = (type: string) =>
  readStoryOf(world, QUICK).records.filter((r) => r["type"] === type);
const ledger = (): string =>
  fs.readFileSync(path.join(world.root, "story-ledger", "stories", `${QUICK}.json`), "utf8");

function routeReframer(): void {
  editShared(world, (layer) => {
    (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
      kind: "claude",
      model: "example-naming-model",
      effort: "low",
    };
  });
}
const setGoal = (): Promise<CommandResult> =>
  cmdGoal(world.deps, world.root, QUICK, "copy", { relayedFrom: CHAT, answers: GOAL });

async function cli(
  argv: string[],
  project = true,
): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const exit = await main(
    [...argv, ...(project ? ["--project", world.root] : [])],
    world.deps,
    (line) => out.push(line),
    (line) => err.push(line),
  );
  return { code: exit, out: out.join("\n"), err: err.join("\n") };
}

describe("bungo reframe terms: the bank, read straight from the CLI", () => {
  test("it prints the five categories and every term with its id; it needs no project and records nothing", async () => {
    const result = await cmdReframe(world.deps, undefined, "terms");
    const text = all(result);
    for (const heading of ["結構與節奏", "修辭手法", "視角與距離", "文字上的畫面感", "畫面美學"])
      expect(text).toContain(heading);
    expect(text).toContain("色調 (color tone)   [visual/color-tone]");
    expect(text).toContain("構圖 (composition)");
    expect(text).toContain("bungo matches nothing against them");
    expect((result.data["terms"] as unknown[]).length).toBeGreaterThan(30);
    const before = ledger();
    const run = await cli(["reframe", "terms"], false);
    expect(run.code).toBe(0);
    expect(run.out).toContain("景深 (depth of field)");
    expect(ledger()).toBe(before);
  });

  test("it takes no flag and no other action", async () => {
    expect((await cli(["reframe", "terms", "--story", QUICK])).err).toContain(
      "bungo reframe terms does not take --story",
    );
    expect(await code(() => reframe({}, "list"))).toBe("unknown_action/2");
  });
});

describe("the route: bungo picks no model", () => {
  test("with no feel.reframer, reframer or extractor route, bungo reframe stops with no_route naming the keys", async () => {
    await setGoal();
    const error = await failure(() => reframe({ from: "goal" }));
    expect(`${error.code}/${error.exit}`).toBe("no_route/2");
    expect(error.message).toContain('"feel.reframer", "reframer", "feel.extractor", "extractor"');
    expect(error.message).toContain("bungo does not pick a model");
    expect(listReframeRuns(openProject(world.root), QUICK)).toEqual([]);
  });

  test("without its own route it uses the extractor's, and says which key", async () => {
    await setGoal();
    routeExtractor(world);
    draftAgent(world, { reframe: proposing });
    const result = await reframe({ from: "goal" });
    expect(result.data["route_key"]).toBe("feel.extractor");
    routeReframer();
    const own = await reframe({ from: "goal" });
    expect(own.data["route_key"]).toBe("feel.reframer");
  });

  test("the reframer's run: its own role, no network, its packet asks for reframe.json only", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await reframe({ from: "goal" });
    const [run] = listReframeRuns(openProject(world.root), QUICK);
    expect(run).toMatchObject({ role: "reframer", stage: "feel", state: "held" });
    const packet = packetOf(world, run?.run_id as string) as {
      role: string;
      permissions: Record<string, unknown>;
      output: { required: string[] };
      route: { model: string };
    };
    expect(packet.role).toBe("reframer");
    expect(packet.route.model).toBe("example-naming-model");
    expect(packet.permissions).toMatchObject({ ledger_write: false, subagents: false });
    expect(packet.output.required).toEqual(["reframe.json"]);
    const prompt = promptOf(world, run?.run_id as string);
    expect(prompt).toContain("Try the term bank below first");
    expect(prompt).toContain(GOAL.takeaway);
  });
});

describe("bungo reframe --from goal, before the first round", () => {
  beforeEach(async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
  });

  test("the proposal is printed for the agent to read back; nothing is recorded", async () => {
    const before = ledger();
    const result = await reframe({ from: "goal" });
    const text = all(result);
    expect(text).toContain("proposes 2 terms");
    expect(text).toContain("1) 懸念 (suspense)");
    expect(text).toContain("from bungo's term bank (structure/suspense)");
    expect(text).toContain('your words: "想點進來"');
    expect(text).toContain("2) 色調 (color tone)");
    expect(text).toContain("about a picture");
    expect(text).toContain("nothing is kept by default");
    const items = (result.data["proposal"] as { items: { text: string; origin: string }[] }).items;
    expect(items.map((i) => i.text)).toEqual(["懸念 (suspense)", "色調 (color tone)"]);
    expect(ledger()).toBe(before);
    expect(world.human.asked).toEqual([]);
  });

  test("a relay keeps and rewords terms by their text; the goal and its digest are byte-identical before and after", async () => {
    await reframe({ from: "goal" });
    const goalBefore = JSON.stringify(records("goal"));
    const answersDigest = sha256(JSON.stringify(records("goal").at(-1)?.["answers"]));
    const result = await decide({
      from: "goal",
      verbatim: "懸念留著，色調我的意思是不要冷冰冰的",
      keepText: ["懸念 (suspense)"],
      editText: ["色調 (color tone)=不要冷冰冰的"],
    });
    expect(result.exit).toBe(0);
    const [record] = records("reframe") as {
      from: { kind: string; goal: string };
      words_sha256: string;
      terms: Record<string, unknown>[];
      picked: { text: string; matched_by: string }[];
      words: string;
      source: { kind: string; said_at: string };
    }[];
    expect(record?.from.kind).toBe("goal");
    expect(record?.terms).toEqual([
      expect.objectContaining({
        id: "k1",
        term_zh: "懸念",
        term_en: "suspense",
        category: "structure",
        quote: "想點進來",
        origin: "bank",
        bank_id: "structure/suspense",
        worded: "proposed",
      }),
      expect.objectContaining({
        id: "k2",
        term_zh: "色調",
        meaning: "不要冷冰冰的",
        proposed_meaning: "封面和標題給人偏暖的感覺。",
        quote: "溫暖一點",
        worded: "edited",
      }),
    ]);
    expect(record?.picked.map((p) => [p.text, p.matched_by])).toEqual([
      ["懸念 (suspense)", "content"],
      ["色調 (color tone)", "content"],
    ]);
    expect(record?.words).toBe("懸念留著，色調我的意思是不要冷冰冰的");
    expect(record?.source).toMatchObject({ kind: "relayed", said_at: CHAT });
    // The goal is not touched: not rewritten, not wrapped, not shortened.
    expect(JSON.stringify(records("goal"))).toBe(goalBefore);
    expect(sha256(JSON.stringify(records("goal").at(-1)?.["answers"]))).toBe(answersDigest);
    expect(all(result)).toContain("the person's words themselves are unchanged");
    // The run is adopted once; the same proposal cannot be decided again.
    expect(
      await code(() => decide({ from: "goal", verbatim: "again", keepText: ["懸念 (suspense)"] })),
    ).toBe("no_proposal/3");
  });

  test("a term not named is dropped: nothing is kept by default", async () => {
    await reframe({ from: "goal" });
    await decide({ from: "goal", verbatim: "只要懸念", keepText: ["懸念 (suspense)"] });
    const terms = ((records("reframe")[0]?.["terms"] ?? []) as { term_zh: string }[]).map(
      (t) => t.term_zh,
    );
    expect(terms).toEqual(["懸念"]);
  });

  test("--no-terms keeps none and sets earlier terms for the same words aside", async () => {
    await reframe({ from: "goal" });
    await decide({
      from: "goal",
      verbatim: "都留著",
      keepText: ["懸念 (suspense)", "色調 (color tone)"],
    });
    await reframe({ from: "goal" });
    const result = await decide({ from: "goal", verbatim: "算了都不要", noTerms: true });
    expect(all(result)).toContain("kept none of the proposed terms");
    expect(((records("reframe").at(-1)?.["terms"] ?? [1]) as unknown[]).length).toBe(0);
  });

  test("a relay that names no term, a partial text, a number or both --no-terms and a term is refused; nothing is recorded", async () => {
    await reframe({ from: "goal" });
    const before = ledger();
    expect(await code(() => decide({ from: "goal", verbatim: "好" }))).toBe("decision_required/2");
    const partial = await failure(() =>
      decide({ from: "goal", verbatim: "好", keepText: ["懸念"] }),
    );
    expect(partial.code).toBe("pick_mismatch");
    expect(partial.message).toContain("懸念 (suspense)");
    expect(await code(() => decide({ from: "goal", verbatim: "好", keepText: ["1"] }))).toBe(
      "pick_mismatch/2",
    );
    expect(
      await code(() =>
        decide({ from: "goal", verbatim: "好", keepText: ["懸念 (suspense)"], noTerms: true }),
      ),
    ).toBe("invalid_selection/2");
    // Spacing aside, the text has to be exact.
    await decide({ from: "goal", verbatim: "好", keepText: ["懸念  (suspense) "] });
    expect(ledger()).not.toBe(before);
    // A pick by number is refused on the command line before anything is read.
    const retired = await cli(["reframe", "--story", QUICK, "--from", "goal", "--keep", "1"]);
    expect(retired.code).toBe(2);
    expect(retired.err).toContain('--keep-text "<the item\'s text>"');
  });

  test("words without a relay source, or a worker's shell, record nothing", async () => {
    await reframe({ from: "goal" });
    expect(
      await code(() => reframe({ from: "goal", verbatim: "好", keepText: ["懸念 (suspense)"] })),
    ).toBe("relay_needs_source/2");
    expect(await code(() => reframe({ from: "goal", keepText: ["懸念 (suspense)"] }))).toBe(
      "relay_needs_source/2",
    );
    const worker = { ...world.deps, env: { ...world.deps.env, BUNGO_RUN_ID: "x" } };
    expect(
      await code(() =>
        cmdReframe(worker, world.root, undefined, {
          story: QUICK,
          from: "goal",
          relayedFrom: CHAT,
          verbatim: "好",
          keepText: ["懸念 (suspense)"],
        }),
      ),
    ).not.toBe("no error");
    expect(records("reframe")).toEqual([]);
  });

  test("--add names a bank term the person said themselves, with the span of their words it names", async () => {
    await reframe({ from: "goal" });
    expect(
      await code(() => decide({ from: "goal", verbatim: "好", add: ["反差 (contrast)=不要太平"] })),
    ).toBe("add_not_in_words/2");
    expect(
      await code(() =>
        decide({ from: "goal", verbatim: "加一個頓呼", add: ["頓呼 (apostrophe)=不要太平"] }),
      ),
    ).toBe("add_not_in_bank/2");
    expect(
      await code(() =>
        decide({ from: "goal", verbatim: "加反差", add: ["反差 (contrast)=完全不平"] }),
      ),
    ).toBe("span_not_found/2");
    expect(records("reframe")).toEqual([]);
    await decide({
      from: "goal",
      verbatim: "懸念留著，再加一個反差",
      keepText: ["懸念 (suspense)"],
      add: ["反差 (contrast)=不要太平"],
    });
    const terms = records("reframe")[0]?.["terms"] as Record<string, unknown>[];
    expect(terms.map((t) => [t["term_zh"], t["worded"], t["quote"], t["bank_id"]])).toEqual([
      ["懸念", "proposed", "想點進來", "structure/suspense"],
      ["反差", "added", "不要太平", "structure/contrast"],
    ]);
  });

  test("a person at a terminal goes through the terms: keep, reword, drop, then confirm", async () => {
    world.human.interactive = true;
    world.human.answers.push("y", "d", "", "y");
    const result = await reframe({ from: "goal" });
    expect(result.exit).toBe(0);
    const [record] = records("reframe") as {
      terms: { term_zh: string }[];
      source: { kind: string };
    }[];
    expect(record?.terms.map((t) => t.term_zh)).toEqual(["懸念"]);
    expect(record?.source.kind).toBe("human");
  });

  test("the confirmed terms reach the write and review steps of the next round, each with the person's words; the review notes each", async () => {
    await reframe({ from: "goal" });
    await decide({
      from: "goal",
      verbatim: "都留著",
      keepText: ["懸念 (suspense)", "色調 (color tone)"],
    });
    const result = await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    expect(result.exit).toBe(0);
    const runs = listDraftRuns(openProject(world.root), QUICK);
    const of = (step: string) => runs.find((r) => r.step === step)?.run_id as string;
    for (const step of ["write", "review"]) {
      const prompt = promptOf(world, of(step));
      expect(prompt, step).toContain("## How the person wants it to feel, in named terms");
      expect(prompt, step).toContain("`r1` 懸念 (suspense)");
      expect(prompt, step).toContain("their words: > 想點進來");
      expect(prompt, step).toContain(
        "Apply it to what copy controls: cover or thumbnail text, on-screen text, its layout and line breaks, and the image the copy asks for.",
      );
    }
    expect(promptOf(world, of("brief"))).not.toContain("named terms");
    expect(promptOf(world, of("review"))).toContain("`answered`, `partly` or `not`");
    const round = records("draft").at(-1) as { reframe: { terms: { quote: string }[] } };
    expect(round.reframe.terms.map((t) => t.quote)).toEqual(["想點進來", "溫暖一點"]);
    expect(all(result)).toContain("did each variant answer it?");
    expect(all(result)).toContain("v1 partly: v1 on r1");
  });

  test("terms nobody confirmed never reach a round", async () => {
    await reframe({ from: "goal" });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const runs = listDraftRuns(openProject(world.root), QUICK);
    for (const run of runs) expect(promptOf(world, run.run_id)).not.toContain("named terms");
    expect(records("draft").at(-1)?.["reframe"]).toBeUndefined();
  });

  test("terms for a goal that changed no longer count; rounds already written keep theirs", async () => {
    await reframe({ from: "goal" });
    await decide({ from: "goal", verbatim: "留懸念", keepText: ["懸念 (suspense)"] });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const first = JSON.stringify(records("draft").at(-1));
    await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: { takeaway: "一個今晚就能試的習慣" },
    });
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: "還可以" });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const drafts = records("draft");
    expect(JSON.stringify(drafts[0])).toBe(first);
    expect(drafts.at(-1)?.["reframe"]).toBeUndefined();
  });
});

describe("reframe never sets an effect and never picks a technique", () => {
  test("goal.effects and the technique pick are the same before and after; technique suggest does not read it", async () => {
    await cmdGoal(world.deps, world.root, QUICK, "copy", {
      relayedFrom: CHAT,
      answers: GOAL,
      effects: ["click"],
    });
    await cmdTechnique(world.deps, world.root, "pick", {
      story: QUICK,
      relayedFrom: CHAT,
      pickText: ["Show the work behind the result: days, tries, drafts, failures"],
      verbatim: "show the work",
    });
    const suggestBefore = (await cmdTechnique(world.deps, world.root, "suggest", { story: QUICK }))
      .data;
    const goals = JSON.stringify(records("goal"));
    const choices = JSON.stringify(records("technique-choice"));
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await reframe({ from: "goal" });
    await decide({
      from: "goal",
      verbatim: "都要",
      keepText: ["懸念 (suspense)", "色調 (color tone)"],
    });
    expect(JSON.stringify(records("goal"))).toBe(goals);
    expect((records("goal").at(-1) as { effects: string[] }).effects).toEqual(["click"]);
    expect(JSON.stringify(records("technique-choice"))).toBe(choices);
    const suggestAfter = (await cmdTechnique(world.deps, world.root, "suggest", { story: QUICK }))
      .data;
    expect(suggestAfter["choice"]).toEqual(suggestBefore["choice"]);
    expect(suggestAfter["suggestion"]).toEqual(suggestBefore["suggestion"]);
  });
});

describe("after bungo feel: the words first, never held up", () => {
  beforeEach(async () => {
    draftAgent(world, { reframe: proposing });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
  });

  test("with no reframer route of its own, feel is as it was: no reframer runs and nothing is said of terms", async () => {
    const plain = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: REACTION,
    });
    expect(plain.exit).toBe(0);
    expect(records("reaction").at(-1)?.["words"]).toBe(REACTION);
    expect(all(plain)).not.toMatch(/reframe|term/i);
    expect(plain.data["reframe"]).toBeUndefined();
    expect(listReframeRuns(openProject(world.root), QUICK)).toEqual([]);
  });

  test("a project that routes only the extractor: feel's output is unchanged and no reframer runs", async () => {
    routeExtractor(world);
    const script = draftAgent(world, { played: [], reframe: proposing });
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: REACTION,
    });
    expect(result.exit).toBe(0);
    expect(script.played).toEqual(["extract"]);
    expect(all(result)).not.toMatch(/reframe|term/i);
    expect(Object.keys(result.data).sort()).toEqual(
      [
        "draft",
        "feedback",
        "proposal",
        "reaction",
        "relayed",
        "revision",
        "story",
        "voice_log_entry",
      ].sort(),
    );
    expect(listReframeRuns(openProject(world.root), QUICK)).toEqual([]);
    // On demand, the extractor's route still serves bungo reframe.
    const asked = await reframe();
    expect(asked.data["route_key"]).toBe("feel.extractor");
  });

  test("a placeholder reframer route is named after the words are recorded", async () => {
    editShared(world, (layer) => {
      (layer["routing"] as Record<string, unknown>)["feel.reframer"] = {
        kind: "",
        model: "",
        effort: "",
      };
    });
    routeExtractor(world);
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: REACTION,
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("The reframer's route is still a placeholder");
    expect(listReframeRuns(openProject(world.root), QUICK)).toEqual([]);
  });

  test("relayed: the reaction is on record unchanged, then the terms are printed to read back, then decided with bungo reframe", async () => {
    routeReframer();
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: REACTION,
    });
    expect(result.exit).toBe(0);
    const text = all(result);
    expect(text.indexOf("Recorded")).toBeLessThan(text.indexOf("proposes 2 terms"));
    expect(text).toContain("1) 懸念 (suspense)");
    expect(text).toContain("2) 頓呼 (apostrophe)");
    expect(text).toContain("NEW: not in bungo's term bank");
    expect(text).toContain("bungo reframe --story quick-story --from feel");
    const reaction = records("reaction").at(-1) as { id: string; words: string };
    const reactionBefore = JSON.stringify(reaction);
    expect(reaction.words).toBe(REACTION);
    expect(records("reframe")).toEqual([]);
    await decide({
      verbatim: "兩個都對，頓呼可以試試",
      keepText: ["懸念 (suspense)", "頓呼 (apostrophe)"],
    });
    const [record] = records("reframe") as {
      from: { kind: string; reaction: string };
      words_sha256: string;
      terms: { origin: string; quote: string }[];
    }[];
    expect(record?.from).toMatchObject({ kind: "feel", reaction: reaction.id });
    expect(record?.words_sha256).toBe(sha256(REACTION));
    expect(record?.terms.map((t) => [t.origin, t.quote])).toEqual([
      ["bank", "吸引人一點"],
      ["new", "讀起來有點平"],
    ]);
    // The reaction is byte-identical; so is the digest of its words.
    expect(JSON.stringify(records("reaction").at(-1))).toBe(reactionBefore);
    expect(sha256((records("reaction").at(-1) as { words: string }).words)).toBe(
      record?.words_sha256,
    );
    // The next round's writer sees the new term marked as new.
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const write = listDraftRuns(openProject(world.root), QUICK)
      .filter((r) => r.step === "write")
      .at(-1);
    expect(promptOf(world, write?.run_id as string)).toContain(
      "頓呼 (apostrophe) [修辭手法 (rhetorical figures)] — NEW: not in bungo's term bank",
    );
  });

  test("nothing to reframe: no terms are shown, and the reason is said", async () => {
    routeReframer();
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "第二段把數字放到第一句",
    });
    expect(result.exit).toBe(0);
    expect(all(result)).toContain("found nothing to reframe");
    expect(all(result)).toContain("(already_specific)");
    expect(all(result)).not.toContain("懸念");
    expect(await code(() => decide({ verbatim: "好", keepText: ["懸念 (suspense)"] }))).toBe(
      "nothing_to_confirm/2",
    );
  });

  test("a proposal the host rejects leaves the words on record and says so", async () => {
    routeReframer();
    draftAgent(world, {
      reframe: () => ({ reframe: "terms", terms: [SUSPENSE("不在話裡"), TONE("也不在")] }),
    });
    const result = await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: REACTION,
    });
    expect(result.exit).toBe(0);
    expect(records("reaction").at(-1)?.["words"]).toBe(REACTION);
    expect(all(result)).toContain("No terms were proposed");
    expect(records("reframe")).toEqual([]);
  });

  test("typed at a terminal: the words are recorded first, then the person goes through the terms", async () => {
    routeReframer();
    world.human.interactive = true;
    // The words, no direction, record them; then keep 懸念, reword 頓呼, add nothing, record.
    world.human.answers.push(REACTION, "", "y", "y", "e", "直接跟讀者講話", "", "y");
    const result = await cmdFeel(world.deps, world.root, QUICK);
    expect(result.exit).toBe(0);
    const said = world.human.said.join("\n");
    expect(said.indexOf("your reaction to round 1")).toBeLessThan(said.indexOf("懸念 (suspense)"));
    const [record] = records("reframe") as {
      terms: { term_zh: string; worded: string; meaning: string; origin: string }[];
      source: { kind: string };
    }[];
    expect(record?.source.kind).toBe("human");
    expect(record?.terms.map((t) => [t.term_zh, t.worded, t.origin])).toEqual([
      ["懸念", "proposed", "bank"],
      ["頓呼", "edited", "new"],
    ]);
    expect(record?.terms[1]?.meaning).toBe("直接跟讀者講話");
    expect(said).toContain("NEW: not in bungo's term bank");
    expect(records("reaction").at(-1)?.["words"]).toBe(REACTION);
  });

  test("a reframer run is listed by bungo status, and collect knows it", async () => {
    routeReframer();
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION });
    const status = await cli(["status", "--story", QUICK]);
    expect(status.out).toContain("reframer");
    const [run] = listReframeRuns(openProject(world.root), QUICK);
    const collected = await cli(["collect", "--run", run?.run_id as string]);
    expect(`${collected.out}\n${collected.err}`).toContain(
      "bungo reframe --story quick-story --from feel",
    );
  });

  test("bungo reframe defaults to the latest reaction once there is one", async () => {
    routeReframer();
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION });
    const result = await reframe();
    expect(result.data["from"]).toMatchObject({ kind: "feel" });
  });
});

describe("bungo reframe --from direction: a note of the person's attached as material", () => {
  const attach = (name: string, text: string): void => {
    const dir = fs.mkdtempSync(path.join(world.root, "notes-"));
    fs.writeFileSync(path.join(dir, name), text);
    cmdStory({ ...world.deps, cwd: dir }, world.root, "add-material", {
      story: QUICK,
      material: [name],
      kind: "direction",
    });
  };

  test("its words are read from the file the host holds; the file is not touched", async () => {
    routeReframer();
    draftAgent(world, { reframe: proposing });
    attach("cover.md", "封面要暖，標題留個問題。\n");
    const material = (readStoryOf(world, QUICK).material ?? []).find(
      (m) => m["kind"] === "direction",
    ) as {
      path: string;
      sha256: string;
    };
    const file = path.join(world.root, ...material.path.split("/"));
    const bytes = fs.readFileSync(file);
    await reframe({ from: "direction" });
    await decide({ from: "direction", verbatim: "對，就是這樣", keepText: ["色調 (color tone)"] });
    const [record] = records("reframe") as {
      from: Record<string, unknown>;
      words_sha256: string;
      terms: { quote: string; span: { part: string } }[];
    }[];
    expect(record?.from).toMatchObject({
      kind: "direction",
      material: "cover.md",
      sha256: material.sha256,
    });
    expect(record?.words_sha256).toBe(material.sha256);
    expect(record?.terms[0]?.quote).toBe("封面要暖");
    expect(record?.terms[0]?.span.part).toBe("cover.md");
    expect(fs.readFileSync(file).equals(bytes)).toBe(true);
    expect(sha256(fs.readFileSync(file))).toBe(material.sha256);
  });

  test("none, or several without --material, is refused before anything starts", async () => {
    routeReframer();
    draftAgent(world, { reframe: proposing });
    expect(await code(() => reframe({ from: "direction" }))).toBe("no_direction/3");
    attach("a.md", "封面要暖\n");
    attach("b.md", "留個問題\n");
    const error = await failure(() => reframe({ from: "direction" }));
    expect(error.code).toBe("direction_ambiguous");
    expect(error.message).toContain("a.md");
    expect(await code(() => reframe({ from: "direction", material: "c.md" }))).toBe(
      "unknown_direction/2",
    );
    expect(await code(() => reframe({ from: "goal", material: "a.md" }))).toBe(
      "material_needs_direction/2",
    );
    expect(await code(() => reframe({ from: "elsewhere" }))).toBe("invalid_from/2");
    expect(listReframeRuns(openProject(world.root), QUICK)).toEqual([]);
  });
});

describe("bungo reframe on the command line", () => {
  test("it takes its own flags only; a flag it does not take records nothing", async () => {
    const result = await cli(["reframe", "--story", QUICK, "--dry-run"]);
    expect(result.code).toBe(2);
    expect(result.err).toContain("bungo reframe does not take --dry-run");
  });

  test("--help gives the exact arguments", async () => {
    const result = await cli(["reframe", "--help"], false);
    expect(result.code).toBe(0);
    expect(result.out).toContain("bungo reframe --story <id> [--from feel|goal|direction]");
    expect(result.out).toContain("--no-terms");
    expect(result.out).toContain("bungo reframe terms");
  });
});

const reframeRuns = () => listReframeRuns(openProject(world.root), QUICK);

describe("--from feel reads the reaction the next round answers", () => {
  beforeEach(async () => {
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
  });

  test("once the next round is written, the reaction it answered is not reframed: no_open_reaction, pointing to the goal", async () => {
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const before = reframeRuns().length;
    const error = await failure(() => reframe({ from: "feel" }));
    expect(`${error.code}/${error.exit}`).toBe("no_open_reaction/3");
    expect(error.message).toContain("--from goal");
    expect(error.message).toContain("round 2 was written after the last one");
    // A decision relayed for the old words is refused too: terms would reach no round.
    expect(
      await code(() => decide({ from: "feel", verbatim: "好", keepText: ["懸念 (suspense)"] })),
    ).toBe("no_open_reaction/3");
    expect(reframeRuns()).toHaveLength(before);
    expect(records("reframe")).toEqual([]);
    // Without --from, bungo reframe reads the goal then.
    await setGoal();
    const plain = await reframe();
    expect(plain.data["from"]).toMatchObject({ kind: "goal" });
  });

  test("an accepted piece has no reaction a round answers", async () => {
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const { cmdAccept } = await import("../../src/host/commands.ts");
    await cmdAccept(world.deps, world.root, QUICK, {
      variant: "v1",
      relayedFrom: CHAT,
      verbatim: "就用第一個",
    });
    const error = await failure(() => reframe({ from: "feel" }));
    expect(error.code).toBe("no_open_reaction");
    expect(error.message).toContain("the piece is accepted");
  });
});

describe("nothing to reframe is not kept for next time", () => {
  test("bungo reframe on the same words after a none answer starts a new attempt", async () => {
    await setGoal();
    routeReframer();
    let calls = 0;
    draftAgent(world, {
      reframe: (r) => {
        calls += 1;
        return calls === 1
          ? { reframe: "none", reason: "no_evaluative_span", note: "nothing about feel" }
          : proposing(r);
      },
    });
    const first = await reframe({ from: "goal" });
    expect(all(first)).toContain("found nothing to reframe");
    const second = await reframe({ from: "goal" });
    expect(all(second)).not.toContain("using the result already collected");
    expect(all(second)).toContain("proposes 2 terms");
    expect(reframeRuns().map((r) => r.attempt)).toEqual([1, 2]);
  });
});

describe("a replayed reaction is reframed once the person confirmed it", () => {
  const REPLAY_FILE = path.join(FEEDBACK_FIXTURES, "round1-reaction.txt");
  beforeEach(async () => {
    routeExtractor(world);
    routeReframer();
    draftAgent(world, {
      reframe: () => NOTHING,
      extraction: (said) => ({
        schema: "bungo-feedback-extract/v1",
        reaction: said.reaction,
        entries: [],
        questions: [],
      }),
    });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await cmdFeel(world.deps, world.root, QUICK, {
      replay: REPLAY_FILE,
      replaySource: "an old chat log",
    });
  });
  const NOTHING = { reframe: "none", reason: "already_specific", note: "n" };

  test("a replay starts no reframer; unconfirmed it is refused, confirmed it is read", async () => {
    expect(reframeRuns()).toEqual([]);
    expect(await code(() => reframe({ from: "feel" }))).toBe("replay_unconfirmed/3");
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "對，是我說的",
      replayedWords: "mine",
      noEntries: true,
    });
    // Confirming is not new words: no reframer starts by itself.
    expect(reframeRuns()).toEqual([]);
    const result = await reframe({ from: "feel" });
    expect(result.data["from"]).toMatchObject({ kind: "feel" });
    expect(reframeRuns()).toHaveLength(1);
  });

  test("a replay the person disowned has its own refusal", async () => {
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "我沒這樣說",
      replayedWords: "not-mine",
    });
    const error = await failure(() => reframe({ from: "feel" }));
    expect(error.code).toBe("replay_disowned");
    expect(error.message).toContain("not theirs");
  });
});

describe("feel --run and --drop start no reframer", () => {
  test("deciding or setting aside a held run of the extractor records no reaction and starts no reframer", async () => {
    routeExtractor(world);
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION });
    const after = reframeRuns().length;
    expect(after).toBe(1);
    const [held] = listFeelRuns(openProject(world.root), QUICK);
    await cmdFeel(world.deps, world.root, QUICK, {
      run: held?.run_id as string,
      drop: true,
      relayedFrom: CHAT,
      verbatim: "先放著",
    });
    expect(reframeRuns()).toHaveLength(after);
    // A second held run, decided with --run.
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    await cmdFeel(world.deps, world.root, QUICK, {
      relayedFrom: CHAT,
      verbatim: "第二輪還是有點平",
    });
    const second = reframeRuns().length;
    const decided = listFeelRuns(openProject(world.root), QUICK).at(-1);
    await cmdFeel(world.deps, world.root, QUICK, {
      run: decided?.run_id as string,
      relayedFrom: CHAT,
      verbatim: "都不要",
      noEntries: true,
    });
    expect(reframeRuns()).toHaveLength(second);
  });
});

describe("--add alone: a bank term the person names themselves, with no term proposal waiting", () => {
  beforeEach(async () => {
    await setGoal();
    routeReframer();
  });

  test("after nothing to reframe, an add-only relay records the term with no proposal", async () => {
    draftAgent(world, { reframe: () => ({ reframe: "none", reason: "already_specific" }) });
    await reframe({ from: "goal" });
    expect(
      await code(() => decide({ from: "goal", verbatim: "好", keepText: ["懸念 (suspense)"] })),
    ).toBe("nothing_to_confirm/2");
    await decide({ from: "goal", verbatim: "我想要的是懸念", add: ["懸念 (suspense)=想點進來"] });
    const [record] = records("reframe") as {
      proposal: unknown;
      terms: { worded: string; quote: string; bank_id: string }[];
    }[];
    expect(record?.proposal).toBeNull();
    expect(record?.terms).toEqual([
      expect.objectContaining({
        worded: "added",
        quote: "想點進來",
        bank_id: "structure/suspense",
      }),
    ]);
  });

  test("with no reframer run at all, add-only still needs the person's words naming the term and a span", async () => {
    expect(
      await code(() => decide({ from: "goal", verbatim: "好", add: ["懸念 (suspense)=想點進來"] })),
    ).toBe("add_not_in_words/2");
    expect(
      await code(() =>
        decide({ from: "goal", verbatim: "懸念", add: ["懸念 (suspense)=沒有這句"] }),
      ),
    ).toBe("span_not_found/2");
    expect(await code(() => decide({ from: "goal", verbatim: "懸念" }))).toBe("no_proposal/3");
    await decide({ from: "goal", verbatim: "加懸念", add: ["懸念 (suspense)=想點進來"] });
    expect(records("reframe")).toHaveLength(1);
  });

  test("the guard prefers the longest bank name: naming 版面留白 does not add 留白", async () => {
    expect(
      await code(() =>
        decide({
          from: "goal",
          verbatim: "要版面留白",
          add: ["留白 (leaving things unsaid)=不要太平"],
        }),
      ),
    ).toBe("add_not_in_words/2");
    expect(
      await code(() =>
        decide({
          from: "goal",
          verbatim: "more color contrast",
          add: ["反差 (contrast)=不要太平"],
        }),
      ),
    ).toBe("add_not_in_words/2");
  });

  test("more adds than a proposal holds, empty words and an over-long meaning are refused", async () => {
    const five = [
      "懸念 (suspense)",
      "反差 (contrast)",
      "伏筆 (foreshadowing)",
      "呼應 (callback)",
      "節奏 (pacing)",
    ];
    expect(
      await code(() =>
        decide({
          from: "goal",
          verbatim: "懸念 反差 伏筆 呼應 節奏",
          add: five.map((t) => `${t}=想點進來`),
        }),
      ),
    ).toBe("too_many_adds/2");
    expect(
      await code(() => decide({ from: "goal", verbatim: "懸念", add: ["懸念 (suspense)="] })),
    ).toBe("add_empty_words/2");
    expect(records("reframe")).toEqual([]);
  });
});

describe("an edited meaning goes into a packet as one bounded line", () => {
  test("line breaks are folded; a meaning longer than the limit is refused", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await reframe({ from: "goal" });
    expect(
      await code(() =>
        decide({
          from: "goal",
          verbatim: "好",
          editText: [`色調 (color tone)=${"暖".repeat(201)}`],
        }),
      ),
    ).toBe("meaning_too_long/2");
    await decide({
      from: "goal",
      verbatim: "好",
      editText: ["色調 (color tone)=不要\n\n冷冰冰的"],
    });
    const terms = records("reframe")[0]?.["terms"] as { meaning: string }[];
    expect(terms[0]?.meaning).toBe("不要 冷冰冰的");
  });
});

describe("the reframer's result is held to the host's ids like every other run", () => {
  test("a result that repeats the host's digests cut short is a slip, not a failure", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing, echo: "slip" });
    const result = await reframe({ from: "goal" });
    expect(all(result)).toContain("proposes 2 terms");
    expect(reframeRuns()[0]?.state).toBe("held");
  });
});

describe("second review: adding is additive, setup errors stay quiet, a long meaning is asked again", () => {
  test("add-only after a kept term keeps both; the next round's packets carry both", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await reframe({ from: "goal" });
    await decide({ from: "goal", verbatim: "留懸念", keepText: ["懸念 (suspense)"] });
    const result = await decide({
      from: "goal",
      verbatim: "也加反差",
      add: ["反差 (contrast)=不要太平"],
    });
    expect(all(result)).toContain("2 terms the person confirmed");
    const latest = records("reframe").at(-1) as {
      proposal: unknown;
      terms: { id: string; term_zh: string; worded: string }[];
    };
    expect(latest.proposal).toBeNull();
    expect(latest.terms.map((t) => [t.id, t.term_zh, t.worded])).toEqual([
      ["k1", "懸念", "proposed"],
      ["k2", "反差", "added"],
    ]);
    // A repeat is still caught.
    expect(
      await code(() =>
        decide({ from: "goal", verbatim: "懸念", add: ["懸念 (suspense)=想點進來"] }),
      ),
    ).toBe("term_twice/2");
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    const write = listDraftRuns(openProject(world.root), QUICK).find((r) => r.step === "write");
    const prompt = promptOf(world, write?.run_id as string);
    expect(prompt).toContain("`r1` 懸念 (suspense)");
    expect(prompt).toContain("`r2` 反差 (contrast)");
  });

  test("--no-terms still sets earlier terms for the same words aside", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
    await reframe({ from: "goal" });
    await decide({ from: "goal", verbatim: "留懸念", keepText: ["懸念 (suspense)"] });
    await reframe({ from: "goal" });
    await decide({ from: "goal", verbatim: "都不要了", noTerms: true });
    await decide({ from: "goal", verbatim: "只要反差", add: ["反差 (contrast)=不要太平"] });
    const latest = records("reframe").at(-1) as { terms: { term_zh: string }[] };
    expect(latest.terms.map((t) => t.term_zh)).toEqual(["反差"]);
  });

  test("a project with no reframer of its own sees no reframer line after feel, even when the lock is broken", async () => {
    draftAgent(world, { reframe: proposing });
    await cmdDraft(world.deps, world.root, QUICK, { dryRun: false });
    fs.writeFileSync(path.join(world.root, "story-rules", "skills-lock.json"), "{ not json");
    let text = "";
    try {
      text = all(
        await cmdFeel(world.deps, world.root, QUICK, { relayedFrom: CHAT, verbatim: REACTION }),
      );
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      text = error.message;
    }
    expect(text).not.toMatch(/reframer/i);
    expect(reframeRuns()).toEqual([]);
  });

  test("at a terminal, an over-long meaning is refused with the limit and asked again", async () => {
    await setGoal();
    routeReframer();
    draftAgent(world, { reframe: proposing });
    world.human.interactive = true;
    world.human.answers.push("e", "暖".repeat(201), "不要冷冰冰", "d", "", "y");
    const result = await reframe({ from: "goal" });
    expect(result.exit).toBe(0);
    expect(world.human.said.join("\n")).toContain("at most 200 characters; that was 201");
    const [record] = records("reframe") as {
      terms: { term_zh: string; meaning: string; worded: string }[];
    }[];
    expect(record?.terms).toEqual([
      expect.objectContaining({ term_zh: "懸念", meaning: "不要冷冰冰", worded: "edited" }),
    ]);
  });
});
