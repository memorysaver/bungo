import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import {
  composeRules,
  compoundingThreshold,
  offerOnIterate,
  type LayerRules,
  parseLayer,
  resolveGenre,
  resolveModules,
  setupRoute,
  storyBrief,
} from "../../src/core/compose.ts";
import {
  type DraftRecord,
  DRAFT_STEPS,
  habitOf,
  openQuestionsOf,
  draftPlan,
  draftPlanProblems,
  draftState,
  parseDirection,
  parseVariant,
  principlesUpdate,
  TERMINAL_NAME,
  terminalName,
  validateDraftReview,
  validateFactCheck,
  validateVariants,
} from "../../src/core/draft.ts";
import { BungoError } from "../../src/core/errors.ts";
import { applyModules, modulesOff, STAGE_MODEL } from "../../src/core/model.ts";
import type { HumanSource, LedgerRecord } from "../../src/core/next.ts";
import {
  applyPrincipleEdit,
  flagsFromCheck,
  flagStatuses,
  mergeFlags,
  type PrincipleEdit,
  reactionsSinceUpdate,
  samePair,
  scopedSentences,
  splitSentences,
  validatePrinciplesProposal,
  validateVoiceCheck,
  type VoiceCheckDecision,
  type VoiceLogEntry,
  voiceCheckScope,
  voiceUpdateProposals,
} from "../../src/core/setup.ts";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src");
const HUMAN: HumanSource = { kind: "human", channel: "tty", recorded_by: "bungo-host" };

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

const layer = (kind: LayerRules["layer"], extra: Record<string, unknown> = {}): LayerRules =>
  parseLayer({ schema: "bungo-layer/v1", layer: kind, id: kind, ...extra }, kind);

describe("optional modules: off unless the project's layers switch them", () => {
  test("with no layer saying anything, every module is off and a round is a writer and a reviewer", () => {
    const modules = resolveModules([layer("shared")]);
    expect(modules.switches).toEqual(modulesOff());
    expect(Object.values(modules.from)).toEqual(Array(6).fill("off by default"));
    expect(draftPlan(modules.switches).map((s) => s.id)).toEqual(["brief", "write", "review"]);
  });

  test("project first, then the genre, then the story: the more specific setting wins", () => {
    const shared = layer("shared", {
      modules: { research: true, fact_check: true },
      genres: {
        fiction: { kind: "fiction", modules: { fact_check: false } },
        report: { kind: "non-fiction" },
      },
      genre: "fiction",
    });
    const modules = resolveModules([shared]);
    // The project switched the fact check on; the genre rules it out for what is written in it.
    expect(modules.switches).toEqual({
      research: true,
      outline: false,
      fact_check: false,
      fill: false,
      rewrite: false,
      series: false,
    });
    expect(modules.from).toEqual({
      research: "shared:shared",
      outline: "off by default",
      fact_check: "genre fiction",
      fill: "off by default",
      rewrite: "off by default",
      series: "off by default",
    });
    const story = layer("story", { modules: { fact_check: true, outline: true } });
    expect(resolveModules([shared, story]).switches).toEqual({
      research: true,
      outline: true,
      fact_check: true,
      fill: false,
      rewrite: false,
      series: false,
    });
    // Another genre of the same project leaves the project's switches as they are.
    const brand = layer("brand", { genre: "report" });
    expect(resolveModules([shared, brand]).switches.fact_check).toBe(true);
  });

  test("a round always has a writer and a reviewer that is not the writer, whatever is switched", () => {
    for (const research of [false, true])
      for (const outline of [false, true])
        for (const fact_check of [false, true])
          for (const fill of [false, true]) {
            const plan = draftPlan({
              research,
              outline,
              fact_check,
              fill,
              rewrite: false,
              series: false,
            });
            expect(draftPlanProblems(plan)).toEqual([]);
            expect(plan.at(-1)?.id).toBe("review");
          }
    expect(
      draftPlan({
        research: true,
        outline: true,
        fact_check: true,
        fill: false,
        rewrite: false,
        series: false,
      }).map((s) => s.id),
    ).toEqual(["brief", "research", "outline", "write", "fact-check", "review"]);
    // The brief is made before the writer starts, by a role that is not the writer's. It has no switch either.
    expect(draftPlanProblems(DRAFT_STEPS.filter((s) => s.id !== "brief"))).toContain(
      "a round has no brief: no reader card and no check of the material",
    );
    expect(code(() => layer("shared", { modules: { brief: false } }))).toBe("unknown_module");
    expect(draftPlanProblems(DRAFT_STEPS.filter((s) => s.id !== "review"))).toContain(
      "a round has no independent review",
    );
    // There is no module for the review, and no layer key that takes it out.
    expect(code(() => layer("shared", { modules: { review: false } }))).toBe("unknown_module");
    expect(code(() => layer("shared", { independent_review: false }))).toBe(
      "gate_cannot_be_weakened",
    );
  });

  test("the same switches take a stage, or a role, out of the staged path; a reviewer is never taken out", () => {
    const off = applyModules(STAGE_MODEL, modulesOff());
    expect(off.filter((s) => s.off === true).map((s) => s.id)).toEqual(["topic", "outline"]);
    expect(off.find((s) => s.id === "script")?.roles.map((r) => r.id)).toEqual([
      "writer",
      "reviewer",
    ]);
    const on = applyModules(STAGE_MODEL, {
      research: true,
      outline: true,
      fact_check: true,
      fill: false,
      rewrite: false,
      series: false,
    });
    expect(on.some((s) => s.off === true)).toBe(false);
    expect(on.find((s) => s.id === "script")?.roles.map((r) => r.id)).toEqual([
      "writer",
      "fact-checker",
      "reviewer",
    ]);
    for (const stage of off) {
      for (const role of stage.roles.filter((r) => r.kind === "content"))
        expect(stage.roles.some((r) => r.kind === "review" && r.reviews.includes(role.id))).toBe(
          true,
        );
    }
  });
});

describe("genres are the project's; bungo has no list of its own", () => {
  test("a genre is whatever a layer declares: its kind, its principle skills and its modules", () => {
    const shared = layer("shared", {
      genres: { "bedtime-story": { kind: "fiction", skills: { principles: ["house/calm"] } } },
    });
    expect(resolveGenre([shared])).toBeNull();
    const brand = layer("brand", { genre: "bedtime-story" });
    expect(resolveGenre([shared, brand])).toMatchObject({
      id: "bedtime-story",
      kind: "fiction",
      skills: { principles: ["house/calm"] },
      from: { layer: "shared", scope: "genres.bedtime-story" },
      chosen_by: { layer: "brand" },
    });
    expect(code(() => resolveGenre([layer("shared", { genre: "fiction" })]))).toBe("unknown_genre");
  });

  test("the source matches no genre by name: a kind is told to the agents, never tested in code", () => {
    const files = (dir: string): string[] =>
      fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) =>
          e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)],
        );
    for (const file of files(SRC)) {
      const text = fs.readFileSync(file, "utf8");
      const rel = path.relative(SRC, file);
      // No branch on a genre's kind, and no comparison with a genre word.
      expect(
        /\.kind\s*[!=]==?\s*["'`](?:non-)?fiction/.exec(text)?.[0],
        `${rel} branches on a kind`,
      ).toBeUndefined();
      expect(
        /(?:[!=]==?|case)\s*"(?:non-)?fiction"/.exec(text)?.[0],
        `${rel} matches a genre word`,
      ).toBeUndefined();
    }
  });

  test("layer keys are checked: only a story layer names a topic and material, and an empty route is a placeholder that routes nothing", () => {
    expect(code(() => layer("shared", { topic: "x" }))).toBe("invalid_layer");
    expect(code(() => layer("shared", { material: [{ path: "a.md" }] }))).toBe("invalid_layer");
    const story = layer("story", {
      topic: "A thing",
      material: [{ path: "a.md", kind: "script" }],
    });
    expect(storyBrief([layer("shared"), story])).toEqual({
      topic: "A thing",
      material: [{ path: "a.md", kind: "script" }],
    });
    expect(storyBrief([layer("shared")])).toEqual({ topic: null, material: [] });
    expect(code(() => layer("story", { material: [{ file: "a.md" }] }))).toBe("invalid_layer");
    // A route with everything left empty is a placeholder: it loads, and it routes nothing.
    const scaffold = layer("shared", {
      routing: { "copy.writer": { kind: "", model: "", effort: "" } },
    });
    const composed = composeRules([scaffold], "copy", "writer");
    expect(composed.route).toBeUndefined();
    expect(composed.route_placeholder).toBe('"copy.writer" in shared:shared');
    expect(composeRules([scaffold], "copy", "reviewer").route_placeholder).toBeUndefined();
    expect(setupRoute(scaffold, "writer")).toBeUndefined();
    expect(
      code(() =>
        layer("shared", { routing: { "copy.writer": { kind: "claude", model: "", effort: "" } } }),
      ),
    ).toBe("invalid_layer");
    expect(code(() => layer("shared", { genres: { Fiction: {} } }))).toBe("invalid_layer");
    expect(code(() => layer("shared", { genres: { fiction: { rules: [] } } }))).toBe(
      "invalid_layer",
    );
  });
});

const TARGET = {
  role: "writer",
  attempt_id: "run.r1.a1",
  tree_sha256: `${"c0ffee".repeat(10)}c0ff`,
};
const REVIEW = {
  schema: "bungo-draft-review/v1",
  reviewed: [TARGET],
  principles: {
    fit: "partly",
    notes: "the plain-words principle is right; the rule of three is not",
  },
  goal: { fit: "yes", notes: "it asks for the reply the goal wants" },
  variants: [
    { id: "v1", notes: "reads fast" },
    { id: "v2", notes: "reads warm" },
  ],
  directions: [
    { id: "d1", label: "open on the habit", change: "start with the habit" },
    { id: "d2", label: "one example", change: "keep one example" },
    { id: "d3", label: "plainer close", change: "end on the action" },
  ],
};
const EXPECTED = { targets: [TARGET], variantIds: ["v1", "v2"], barIds: [] as string[] };

describe("what a draft round hands in", () => {
  const variants = (list: unknown[], extra: Record<string, unknown> = {}): unknown => ({
    schema: "bungo-variants/v1",
    goal_ref: "goal-1",
    variants: list,
    ...extra,
  });
  const v = (id: string, text = `text of ${id}`): unknown => ({
    id,
    approach: `tries ${id}`,
    text,
  });

  test("a writer hands in two or three variants that differ, each with one line on what it tries", () => {
    expect(validateVariants(variants([v("v1"), v("v2")]), "goal-1")).toEqual([]);
    expect(validateVariants(variants([v("v1"), v("v2"), v("v3")]), "goal-1")).toEqual([]);
    expect(validateVariants(variants([v("v1")]), "goal-1")).toContain(
      "variants must be a list of 2 to 3; it holds 1",
    );
    expect(
      validateVariants(variants([v("v1"), v("v2"), v("v3"), v("v4")]), "goal-1").join(),
    ).toContain("2 to 3");
    expect(validateVariants(variants([v("v1"), v("v1", "other")]), "goal-1").join()).toContain(
      "used twice",
    );
    expect(
      validateVariants(variants([v("v1", "same"), v("v2", " same ")]), "goal-1").join(),
    ).toContain("same text as an earlier variant");
    expect(
      validateVariants(variants([v("v1"), { id: "v2", text: "x" }]), "goal-1").join(),
    ).toContain("needs approach");
    expect(validateVariants(variants([v("v1"), v("v2")]), "another-goal").join()).toContain(
      "the file belongs to another goal",
    );
    // The goal may be left out: the host knows which goal it gave.
    const unnamed = { ...(variants([v("v1"), v("v2")]) as Record<string, unknown>) };
    delete unnamed["goal_ref"];
    delete unnamed["schema"];
    expect(validateVariants(unnamed, "goal-1")).toEqual([]);
    // There are no fixed copy or hook types in a draft round either.
    expect(
      validateVariants(
        variants([v("v1"), { ...(v("v2") as object), hook_type: "question" }]),
        "goal-1",
      ).join(),
    ).toContain("fixed copy and hook types are abolished");
  });

  test("a review carries notes on two questions and three or four directions; it has no verdict to pass or fail", () => {
    expect(validateDraftReview(REVIEW, EXPECTED)).toEqual([]);
    expect("verdict" in REVIEW).toBe(false);
    const without = (key: string): unknown =>
      Object.fromEntries(Object.entries(REVIEW).filter(([k]) => k !== key));
    expect(validateDraftReview(without("principles"), EXPECTED)).toContain(
      "principles needs fit and notes",
    );
    expect(validateDraftReview(without("goal"), EXPECTED)).toContain("goal needs fit and notes");
    expect(
      validateDraftReview({ ...REVIEW, goal: { fit: "pass", notes: "x" } }, EXPECTED).join(),
    ).toContain("goal.fit must be one of yes, partly, no");
    expect(
      validateDraftReview({ ...REVIEW, variants: REVIEW.variants.slice(0, 1) }, EXPECTED),
    ).toContain('no notes on variant "v2"');
    expect(
      validateDraftReview({ ...REVIEW, directions: REVIEW.directions.slice(0, 2) }, EXPECTED),
    ).toContain("directions must be a list of 3 to 4; it holds 2");
    expect(
      validateDraftReview(
        { ...REVIEW, directions: [...REVIEW.directions, ...REVIEW.directions] },
        EXPECTED,
      ).join(),
    ).toContain("3 to 4");
    expect(
      validateDraftReview(
        {
          ...REVIEW,
          directions: [
            REVIEW.directions[0],
            REVIEW.directions[1],
            { id: "d9", label: "Open on the  habit", change: "again" },
          ],
        },
        EXPECTED,
      ).join(),
    ).toContain("repeats the label of an earlier direction");
    expect(
      validateDraftReview(
        { ...REVIEW, principles: { fit: "yes", notes: "x".repeat(2000) } },
        EXPECTED,
      ).join(),
    ).toContain("notes are short");
  });

  test("one direction may be about what every variant does unasked, with the words that show it (D-106)", () => {
    const [d1, d2, d3] = REVIEW.directions;
    const lines = [
      { variant: "v1", line: "this one tells you which" },
      { variant: "v2", line: "you will know which" },
    ];
    const with_ = (...directions: unknown[]) =>
      validateDraftReview({ ...REVIEW, directions }, EXPECTED);
    expect(with_({ ...d1, in_every_variant: lines }, d2, d3)).toEqual([]);
    // Left out, null or empty, it is an ordinary direction.
    expect(with_({ ...d1, in_every_variant: null }, { ...d2, in_every_variant: [] }, d3)).toEqual(
      [],
    );
    expect(
      with_({ ...d1, in_every_variant: lines }, { ...d2, in_every_variant: lines }, d3),
    ).toContain("only one direction may have in_every_variant; 2 have it");
    expect(
      with_({ ...d1, in_every_variant: [{ variant: "v9", line: "" }] }, d2, d3).join(),
    ).toContain("is not one of the variants");
    expect(with_({ ...d1, in_every_variant: "all" }, d2, d3).join()).toContain("must be a list");
  });

  test("the host looks the words up; what it does not find is said and throws nothing away", () => {
    const variant = (id: string, text: string) => ({ id, approach: id, text }) as never;
    const variants = [
      variant("v1", "A rule first. This one tells you which."),
      variant("v2", "Sunday night. You will know which."),
    ];
    const direction = (in_every_variant?: { variant: string; line: string }[]) => ({
      id: "d2",
      label: "x",
      change: "y",
      ...(in_every_variant ? { in_every_variant } : {}),
    });
    const both = [
      { variant: "v1", line: "This one tells you which." },
      { variant: "v2", line: "You will know which." },
    ];
    expect(habitOf([direction()], variants)).toBeNull();
    expect(habitOf([direction(both)], variants)).toMatchObject({ direction: "d2", holds: true });
    expect(habitOf([direction(both.slice(0, 1))], variants)).toMatchObject({
      holds: false,
      missing: ["v2"],
    });
    const wrong = [both[0]!, { variant: "v2", line: "This one tells you which." }];
    expect(habitOf([direction(wrong)], variants)).toMatchObject({ holds: false, missing: [] });
    // A word or two is in any text and shows nothing.
    const short = [both[0]!, { variant: "v2", line: "You" }];
    expect(habitOf([direction(short)], variants)?.holds).toBe(false);
    expect(habitOf([direction(both)], variants.slice(0, 1))).toBeNull();
  });

  test("the writer's open questions are read leniently: a note, never a reason to refuse", () => {
    expect(openQuestionsOf({ open_questions: ["  Which   ending? ", "", 3] })).toEqual([
      "Which ending?",
    ]);
    for (const raw of [null, {}, { open_questions: "one" }])
      expect(openQuestionsOf(raw)).toEqual([]);
  });

  test("a review counts only for the bytes it was given, and notes each bar only when the project has a standard", () => {
    // The host binds a review to what it gave the reviewer: naming it is optional, and a
    // slip in copying its digest is ignored, but another candidate or attempt is refused.
    expect(
      validateDraftReview(
        { ...REVIEW, reviewed: [{ ...TARGET, tree_sha256: "a".repeat(64) }] },
        EXPECTED,
      ).join(),
    ).toContain("a different candidate than the one it was given");
    expect(
      validateDraftReview(
        { ...REVIEW, reviewed: [{ ...TARGET, attempt_id: "w-other.r1.a1" }] },
        EXPECTED,
      ).join(),
    ).toContain("a different attempt than the one it was given");
    expect(validateDraftReview({ ...REVIEW, reviewed: [] }, EXPECTED)).toEqual([]);
    const { reviewed: _reviewed, schema: _schema, ...unnamed } = REVIEW;
    expect(validateDraftReview(unnamed, EXPECTED)).toEqual([]);
    expect(
      validateDraftReview(
        { ...REVIEW, reviewed: [{ ...TARGET, tree_sha256: TARGET.tree_sha256.slice(0, 59) }] },
        EXPECTED,
      ),
    ).toEqual([]);
    const withBars = { ...EXPECTED, barIds: ["craft", "reach"] };
    expect(validateDraftReview(REVIEW, withBars)).toContain(
      'no note on bar "craft" of the project\'s scoring standard',
    );
    expect(
      validateDraftReview(
        {
          ...REVIEW,
          bars: [
            { bar: "craft", notes: "close" },
            { bar: "reach", notes: "could not be judged: no data was given" },
          ],
        },
        withBars,
      ),
    ).toEqual([]);
  });

  test("a fact check names the variant and the sentence, and a supported claim names its source", () => {
    const doc = (claims: unknown[]): unknown => ({
      schema: "bungo-fact-check/v1",
      reviewed: [TARGET],
      claims,
    });
    const expected = { targets: [TARGET], variantIds: ["v1", "v2"] };
    expect(validateFactCheck(doc([]), expected)).toEqual([]);
    expect(
      validateFactCheck(
        doc([
          { variant: "v1", sentence: "It is 3x faster.", status: "supported", source: "notes.md" },
        ]),
        expected,
      ),
    ).toEqual([]);
    expect(
      validateFactCheck(
        doc([{ variant: "v1", sentence: "x", status: "supported" }]),
        expected,
      ).join(),
    ).toContain("marked supported and names no source");
    expect(
      validateFactCheck(
        doc([{ variant: "v7", sentence: "x", status: "unclear" }]),
        expected,
      ).join(),
    ).toContain("not one of the variants");
  });
});

describe("where a story stands in the draft loop", () => {
  const round = (n: number): DraftRecord => ({
    type: "draft",
    id: `draft-${n}`,
    stage: "copy",
    round: n,
    runs: [],
    goal: { id: "g", sha256: "s", from: "project-default" },
    genre: null,
    modules: modulesOff(),
    variants: ["v1", "v2"],
    recorded_at: `2026-01-0${n}T00:00:00.000Z`,
  });
  const reaction = (n: number, id = `reaction-${n}`): LedgerRecord => ({
    type: "reaction",
    id,
    stage: "copy",
    draft: `draft-${n}`,
    round: n,
    words: "it drags",
    direction: { from: "none" },
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00.000Z",
  });
  const acceptance = (n: number): LedgerRecord => ({
    type: "acceptance",
    id: `acceptance-${n}`,
    stage: "copy",
    draft: `draft-${n}`,
    round: n,
    variant: "v2",
    verbatim: "",
    bound_sha256: "t",
    output: "x",
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00.000Z",
  });
  const next = (records: LedgerRecord[], cap: number | null = 3): string =>
    draftState({ records }, cap).next;

  test("draft, then the person, then draft again: a round is never followed by another without their words", () => {
    expect(next([])).toBe("draft");
    expect(next([round(1)])).toBe("feel");
    expect(next([round(1), reaction(1)])).toBe("draft");
    expect(next([round(1), reaction(1), round(2)])).toBe("feel");
    // A reaction to an earlier round does not answer the latest one.
    expect(next([round(1), round(2), reaction(1)])).toBe("feel");
  });

  test("a reaction to a rewrite never moves the draft loop", () => {
    const rewriteReaction = {
      ...reaction(1),
      id: "reaction-rw-1",
      rewrite: "rewrite-r1-abc",
    } as LedgerRecord;
    expect(next([round(1), rewriteReaction])).toBe("feel");
    expect(draftState({ records: [round(1), rewriteReaction] }, 3).reaction).toBeNull();
    // A draft reaction after it still answers the round.
    expect(next([round(1), rewriteReaction, reaction(1)])).toBe("draft");
  });

  test("at the project's cap the loop stops and the person decides; there is no cap of bungo's own", () => {
    const records = [round(1), reaction(1), round(2), reaction(2)];
    expect(next(records, 2)).toBe("cap");
    expect(next(records, 3)).toBe("draft");
    expect(next(records, null)).toBe("draft");
    expect(next([round(1), reaction(1), round(2)], 2)).toBe("feel");
  });

  test("an acceptance is the person's and holds until they say something after it", () => {
    expect(next([round(1), acceptance(1)])).toBe("accepted");
    expect(draftState({ records: [round(1), acceptance(1)] }, 3).acceptance?.variant).toBe("v2");
    expect(next([round(1), reaction(1), acceptance(1)])).toBe("accepted");
    expect(next([round(1), acceptance(1), reaction(1)])).toBe("draft");
    // Accepting is possible at the cap, and an acceptance of an earlier round does not cover a later one.
    expect(next([round(1), reaction(1), round(2), acceptance(2)], 2)).toBe("accepted");
    expect(next([round(1), acceptance(1), reaction(1), round(2)])).toBe("feel");
  });

  test("only words with a human source count: a record a worker could have written changes nothing", () => {
    const forged = { ...reaction(1), source: { kind: "agent" } } as unknown as LedgerRecord;
    expect(next([round(1), forged])).toBe("feel");
    const forgedAccept = { ...acceptance(1), source: undefined } as unknown as LedgerRecord;
    expect(next([round(1), forgedAccept])).toBe("feel");
  });

  test("the person picks a direction by number or id, types their own, or picks none", () => {
    const offered = REVIEW.directions;
    expect(parseDirection("2", offered)).toEqual({ from: "reviewer", ...offered[1] });
    expect(parseDirection(" D3 ", offered)).toMatchObject({ from: "reviewer", id: "d3" });
    expect(parseDirection("", offered)).toEqual({ from: "none" });
    expect(parseDirection("9", offered)).toEqual({ from: "person", words: "9" });
    expect(parseDirection("make it sound like a letter", offered)).toEqual({
      from: "person",
      words: "make it sound like a letter",
    });
    expect(parseVariant("v2", ["v1", "v2"])).toBe("v2");
    expect(parseVariant("1", ["v1", "v2"])).toBe("v1");
    expect(parseVariant("3", ["v1", "v2"])).toBeNull();
    expect(parseVariant("the first", ["v1", "v2"])).toBeNull();
  });
});

describe("names hc accepts", () => {
  test("a terminal name is at most 32 characters, starts with a letter, and differs per run and attempt", () => {
    const names = new Set<string>();
    for (const tag of [
      "copy-writer",
      "setup-standard-review",
      "draft-fact-check",
      "Topic/Trend Checker!!",
      "",
    ]) {
      for (const run of [
        "20261201-topic-trend-checker-4476ca66",
        "20261201-topic-trend-checker-100cca98",
      ]) {
        for (const [round, attempt] of [
          [1, 1],
          [12, 2],
          [1, 2],
        ] as const) {
          const name = terminalName(tag, run, round, attempt);
          expect(name).toMatch(TERMINAL_NAME);
          expect(name.length).toBeLessThanOrEqual(32);
          names.add(name);
        }
      }
    }
    expect(names.size).toBe(5 * 2 * 3);
    expect(terminalName("copy-writer", "20261201-copy-writer-0000002a", 1, 1)).toMatch(
      /^b-copy-writer-[0-9a-f]{8}-r1a1$/,
    );
    // The 0.2.0 names were too long for hc.
    expect("bungo-20261201-topic-trend-checker-4476ca66-r1a1").not.toMatch(TERMINAL_NAME);
  });
});

describe("voice check: the same question every time, and the same pair under the same identity", () => {
  const VOICE_TEXT = [
    "---",
    "name: voice",
    "---",
    "# Voice",
    "",
    "We talk like one person explaining something to a friend",
    "across a table. Short sentences. Plain words.",
    "",
    '- We say "you", not "users".',
    "",
    "```",
    "This is code. It is not a sentence of the voice.",
    "```",
  ].join("\n");
  const OTHER_TEXT =
    "# Fact floor\n\nA factual sentence is acceptable when a source supports it. Otherwise narrow the sentence or remove it.\n";
  const voice = { id: "house/voice", tree_sha256: "v1", texts: [VOICE_TEXT] };
  const other = { id: "house/floor", tree_sha256: "f1", texts: [OTHER_TEXT] };
  const texts = { voice: voice.texts, others: { [other.id]: other.texts } };

  test("the host splits the voice into sentences the same way every time, each with an id of its wording", () => {
    const sentences = splitSentences(VOICE_TEXT);
    expect(sentences).toEqual([
      "Voice",
      "We talk like one person explaining something to a friend across a table.",
      "Short sentences.",
      "Plain words.",
      'We say "you", not "users".',
    ]);
    const scoped = scopedSentences([VOICE_TEXT]);
    expect(scoped).toEqual(scopedSentences([VOICE_TEXT]));
    expect(new Set(scoped.map((s) => s.id)).size).toBe(scoped.length);
    for (const s of scoped) expect(s.id).toMatch(/^s-[0-9a-f]{8}$/);
    // The same wording has the same id wherever it stands; another wording has another.
    expect(scopedSentences(["Plain words.\n\nNew line."])[0]?.id).toBe(
      scoped.find((s) => s.text === "Plain words.")?.id,
    );
  });

  test("the scope lays out every voice sentence, the skills it is compared with, and the pairs already on record", () => {
    const scope = voiceCheckScope(
      voice,
      [other],
      [
        {
          id: "f",
          voice_sentence: "Short sentences.",
          other_skill: other.id,
          other_sentence: "Otherwise narrow the sentence or remove it.",
          problem: "p",
          recommendation: "r",
          live: true,
          decided: true,
        },
      ],
    );
    expect(scope.sentences).toHaveLength(5);
    expect(scope.skills).toEqual([{ id: other.id, tree_sha256: "f1" }]);
    expect(scope.known).toEqual([
      {
        voice_sentence: "Short sentences.",
        other_skill: other.id,
        other_sentence: "Otherwise narrow the sentence or remove it.",
        state: "decided",
      },
    ]);
  });

  test("a flag names its voice sentence by id; both sentences are taken whole, so a shorter quote is the same pair", () => {
    const scoped = scopedSentences([VOICE_TEXT]);
    const id = scoped.find((s) => s.text === "Short sentences.")?.id;
    const doc = (flag: Record<string, unknown>): unknown => ({
      schema: "bungo-voice-check/v1",
      voice: { skill: voice.id, tree_sha256: "v1" },
      flags: [{ other_skill: other.id, problem: "p", recommendation: "r", ...flag }],
    });
    const expected = { voice, others: [other], sentences: scoped };
    const byId = doc({ voice_sentence_id: id, other_sentence: "narrow the sentence" });
    const byQuote = doc({
      voice_sentence: "Short sentences.",
      other_sentence: "Otherwise narrow the sentence or remove it.",
    });
    expect(validateVoiceCheck(byId, expected)).toEqual([]);
    expect(validateVoiceCheck(byQuote, expected)).toEqual([]);
    expect(
      validateVoiceCheck(
        doc({ voice_sentence_id: "s-00000000", other_sentence: "narrow" }),
        expected,
      ).join(),
    ).toContain("not one of the sentence ids in the scope");
    const [a] = flagsFromCheck(byId, voice.id, texts);
    const [b] = flagsFromCheck(byQuote, voice.id, texts);
    expect(a?.other_sentence).toBe("Otherwise narrow the sentence or remove it.");
    expect(a?.id).toBe(b?.id);
  });

  test("a rerun that raises a pair already on record raises nothing new, and the person's decision stays", () => {
    const [first] = flagsFromCheck(
      {
        flags: [
          {
            voice_sentence: "Short sentences.",
            other_skill: other.id,
            other_sentence: "Otherwise narrow the sentence or remove it.",
            problem: "p",
            recommendation: "r",
          },
        ],
      },
      voice.id,
    );
    const flag = first as NonNullable<typeof first>;
    const record = {
      schema: "bungo-voice-check-record/v1" as const,
      voice: { skill: voice.id, tree_sha256: "v1" },
      checked: [],
      run_id: "r1",
      attempt_id: "r1.r1.a1",
      recorded_at: "t",
      flags: [flag],
    };
    const decision: VoiceCheckDecision = {
      flag_id: flag.id,
      voice_skill: voice.id,
      voice_sentence: flag.voice_sentence,
      other_skill: flag.other_skill,
      other_sentence: flag.other_sentence,
      verbatim: "Both stay.",
      source: HUMAN,
      recorded_at: "t",
    };
    const previous = flagStatuses(record, [decision], texts);
    expect(previous).toMatchObject([{ live: true, decided: true }]);
    // The second run quotes a shorter span of the same sentence, under another id.
    const rerun = {
      ...flag,
      id: "another-id",
      other_sentence: "narrow the sentence or remove it",
      problem: "worded differently this time",
    };
    expect(samePair(flag, rerun)).toBe(true);
    const merged = mergeFlags(previous, [rerun]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe(flag.id);
    // A different pair is a new flag, next to the decided one.
    const fresh = { ...flag, id: "new", voice_sentence: "Plain words." };
    expect(mergeFlags(previous, [rerun, fresh]).map((f) => f.id)).toEqual([flag.id, "new"]);
    // A later check that raises nothing does not make a live flag disappear.
    expect(mergeFlags(previous, [])).toHaveLength(1);
  });
});

describe("compounding: reactions add up to a principles update", () => {
  const entry = (
    id: string,
    at: string,
    kind: VoiceLogEntry["kind"] = "reaction",
  ): VoiceLogEntry => ({
    id,
    kind,
    direction: "plainer",
    words: `words of ${id}`,
    origin: { run_id: "r" },
    confirmation: "y",
    source: HUMAN,
    recorded_at: at,
  });

  test("the threshold is the project's; without one bungo only reports the count", () => {
    expect(principlesUpdate(7, undefined)).toEqual({ reactions: 7, threshold: null, due: false });
    expect(principlesUpdate(2, 3)).toEqual({ reactions: 2, threshold: 3, due: false });
    expect(principlesUpdate(3, 3).due).toBe(true);
    const shared = parseLayer(
      { schema: "bungo-layer/v1", layer: "shared", id: "shared" },
      "shared",
    );
    expect(compoundingThreshold([shared])).toBeUndefined();
    expect(compoundingThreshold([{ ...shared, compounding: { reactions_before_update: 4 } }])).toBe(
      4,
    );
    expect(code(() => layer("shared", { compounding: { reactions_before_update: 0 } }))).toBe(
      "invalid_layer",
    );
    expect(code(() => layer("shared", { compounding: {} }))).toBe("invalid_layer");
    // D-59: either key may stand alone, or both together; nothing else.
    expect(code(() => layer("shared", { compounding: { offer_on_iterate: false } }))).toBe(
      "no error",
    );
    expect(
      code(() =>
        layer("shared", { compounding: { reactions_before_update: 2, offer_on_iterate: true } }),
      ),
    ).toBe("no error");
    expect(code(() => layer("shared", { compounding: { offer_on_iterate: "no" } }))).toBe(
      "invalid_layer",
    );
    expect(
      code(() => layer("shared", { compounding: { offer_on_iterate: false, other: 1 } })),
    ).toBe("invalid_layer");
    const off = { ...shared, compounding: { offer_on_iterate: false } };
    expect(compoundingThreshold([off])).toBeUndefined();
    expect(offerOnIterate([shared])).toBe(true);
    expect(offerOnIterate([off])).toBe(false);
    expect(offerOnIterate([off, { ...shared, compounding: { offer_on_iterate: true } }])).toBe(
      true,
    );
    expect(offerOnIterate([off, { ...shared, compounding: { reactions_before_update: 3 } }])).toBe(
      false,
    );
    // No source file holds a threshold of its own.
    const text = fs.readFileSync(path.join(SRC, "core", "draft.ts"), "utf8");
    expect(/reactions_before_update:\s*\d/.test(text)).toBe(false);
  });

  test("only reactions since the last confirmed update count, and they do not feed the voice-update proposal", () => {
    const entries = [
      entry("a", "2026-01-01T00:00:00Z"),
      entry("b", "2026-01-02T00:00:00Z"),
      entry("c", "2026-01-03T00:00:00Z", "feedback"),
      entry("d", "2026-01-04T00:00:00Z"),
    ];
    expect(reactionsSinceUpdate(entries, []).map((e) => e.id)).toEqual(["a", "b", "d"]);
    const update = {
      id: "u",
      run_id: "r",
      review_run_id: "v",
      edits: [],
      entries: ["a", "b"],
      source: HUMAN,
      recorded_at: "2026-01-02T12:00:00Z",
    };
    expect(reactionsSinceUpdate(entries, [update]).map((e) => e.id)).toEqual(["d"]);
    expect(voiceUpdateProposals(entries, null)).toEqual([]);
  });

  const SKILL = "# Principles\n\nUse plain words.\nNever open with a question.\n";
  const skills = [{ id: "house/principles", tree_sha256: "p", texts: [SKILL] }];
  const edit = (extra: Record<string, unknown>): Record<string, unknown> => ({
    id: "e1",
    skill: "house/principles",
    change: "replace",
    find: "Never open with a question.",
    text: "Open the way you would start telling a friend.",
    because: ["a"],
    note: "three reactions call the question openings forced",
    ...extra,
  });
  const proposal = (edits: unknown[]): unknown => ({
    schema: "bungo-principles-proposal/v1",
    edits,
  });
  const expected = { skills, entryIds: ["a", "b"] };

  test("a proposed edit names a principle skill it was given, quotes exactly, and rests on entries the host handed out", () => {
    expect(validatePrinciplesProposal(proposal([edit({})]), expected)).toEqual([]);
    expect(validatePrinciplesProposal(proposal([]), expected)).toEqual([]);
    expect(
      validatePrinciplesProposal(proposal([edit({ skill: "house/voice" })]), expected).join(),
    ).toContain("not one of the principle skills");
    expect(
      validatePrinciplesProposal(
        proposal([edit({ find: "Never open with a question" + "!" })]),
        expected,
      ).join(),
    ).toContain("must appear exactly once");
    expect(
      validatePrinciplesProposal(proposal([edit({ because: ["zzz"] })]), expected).join(),
    ).toContain("must name voice-log entries from the input");
    expect(
      validatePrinciplesProposal(proposal([edit({ because: [] })]), expected).join(),
    ).toContain("at least one");
    expect(
      validatePrinciplesProposal(proposal([edit({ change: "rewrite" })]), expected).join(),
    ).toContain("add, replace, remove");
    expect(
      validatePrinciplesProposal(proposal([edit({ hook_type: "question" })]), expected).join(),
    ).toContain("fixed copy and hook types are abolished");
  });

  test("an edit is applied only when the passage is there exactly once; nothing is changed on a guess", () => {
    const e = edit({}) as unknown as PrincipleEdit;
    expect(applyPrincipleEdit(SKILL, e)).toBe(
      "# Principles\n\nUse plain words.\nOpen the way you would start telling a friend.\n",
    );
    expect(applyPrincipleEdit(SKILL, { ...e, change: "remove" })).toBe(
      "# Principles\n\nUse plain words.\n\n",
    );
    expect(applyPrincipleEdit(SKILL, { ...e, change: "add", text: "Say it once." })).toBe(
      "# Principles\n\nUse plain words.\nNever open with a question.\n\nSay it once.\n",
    );
    expect(applyPrincipleEdit(SKILL, { ...e, find: "not in the file" })).toBeNull();
    expect(applyPrincipleEdit(`${SKILL}${SKILL}`, e)).toBeNull();
  });
});
