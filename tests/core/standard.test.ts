import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import { type LayerRules, parseLayer, reviewLoopCap } from "../../src/core/compose.ts";
import { statedTargetVerdicts, validateReview } from "../../src/core/contracts.ts";
import { BungoError } from "../../src/core/errors.ts";
import { modelProblems, scoresDrafts, STAGE_MODEL, stageDef } from "../../src/core/model.ts";
import {
  createEvaluator,
  type DeriveContext,
  type ReviewRecord,
  type RunSummary,
  type Story,
} from "../../src/core/next.ts";
import { buildPacket, renderPrompt } from "../../src/core/packet.ts";
import { SETUP_MODEL, setupModelProblems, setupRoles, setupTaskDef } from "../../src/core/setup.ts";
import * as standardModule from "../../src/core/standard.ts";
import {
  buildRevisionNotes,
  evidenceRefs,
  judgeScores,
  orderCandidates,
  parseBarAnswer,
  parseStandard,
  parseStandardChoice,
  SCORED_REVIEW_HINT,
  scoredTargetVerdicts,
  type StandardCandidate,
  standardDigest,
  standardProblems,
  type StandardView,
  standardView,
  validateScores,
  validateStandardProposal,
} from "../../src/core/standard.ts";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src");

function sourceFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    if (error instanceof BungoError) return error.code;
    throw error;
  }
  return "no error";
}

const CRAFT = {
  id: "craft",
  kind: "craft" as const,
  description: "The writing, against the level of shortlisted award work.",
  pass: "A reader stops at the first line.",
};
const REACH = {
  id: "reach",
  kind: "performance" as const,
  description: "The title, against same-topic pieces that did well.",
  pass: "The title is as specific as the fetched titles that reached the most viewers.",
  evidence_source: "Titles and view counts of same-topic pieces, fetched with a data tool.",
};
const STANDARD: StandardView = {
  schema: "bungo-scoring-standard/v1",
  title: "Craft and reach",
  reason: "Both how it reads and how it travels matter here.",
  bars: [CRAFT, REACH],
};
const REF = "https://example.com/hit-titles";

describe("the scoring standard is the project's; bungo has none", () => {
  test("the source holds no standard, no bar and no award or benchmark name", () => {
    const names = /d&ad|one show|cannes|clio awards|effie|webby|pulitzer/i;
    const barLiteral = /kind:\s*"(?:craft|performance|other)"/;
    for (const file of sourceFiles(SRC)) {
      const text = fs.readFileSync(file, "utf8");
      const rel = path.relative(SRC, file);
      expect(names.exec(text)?.[0], `${rel} names a benchmark`).toBeUndefined();
      expect(barLiteral.exec(text)?.[0], `${rel} holds a bar`).toBeUndefined();
      expect(/max_rounds:\s*\d/.exec(text)?.[0], `${rel} holds a round cap`).toBeUndefined();
    }
    // Nothing the module exports is a usable standard.
    for (const [name, value] of Object.entries(standardModule))
      expect(standardProblems(value), `${name} is a built-in standard`).not.toEqual([]);
  });

  test("only the copy stage is scored, by a reviewer that reviews the draft and is not its writer", () => {
    expect(STAGE_MODEL.filter((s) => s.scored === true).map((s) => s.id)).toEqual(["copy"]);
    const copy = stageDef("copy");
    const scorers = copy.roles.filter((r) => scoresDrafts(copy, r));
    expect(scorers.map((r) => r.id)).toEqual(["reviewer"]);
    expect(scorers[0]?.reviews).toContain("writer");
    expect(scorers[0]?.id).not.toBe("writer");
    expect(copy.after.map((g) => g.id)).toEqual(["recommendation-confirmed"]);
    expect(stageDef("ready").after.map((g) => g.id)).toEqual(["publish-approved"]);
    // A scored stage without a draft review, or without a person after it, is rejected.
    expect(
      modelProblems([{ ...copy, roles: copy.roles.filter((r) => r.id !== "reviewer") }]).join(),
    ).toContain("a scored stage needs a review role that reviews a draft");
    expect(
      modelProblems([
        { ...copy, roles: copy.roles.filter((r) => r.kind !== "synthesis"), after: [] },
      ]).join(),
    ).toContain("a scored stage needs a human gate after it");
  });

  test("a scored stage's work is bound to the standard: without one the input is missing", () => {
    const story: Story = {
      schema: "bungo-story/v1",
      id: "s",
      status: "active",
      revision: 1,
      records: [],
    };
    const ctx: DeriveContext = {
      story,
      runs: [],
      compositionDigest: () => "c",
      addedGates: () => [],
    };
    const none = createEvaluator(ctx);
    for (const role of stageDef("copy").roles)
      expect(none.expectedInputs("copy", role.id).items["standard"]).toBe("missing");
    expect(none.expectedInputs("topic", "researcher").items).not.toHaveProperty("standard");
    const digest = standardDigest(STANDARD);
    const some = createEvaluator({ ...ctx, standardDigest: digest });
    expect(some.expectedInputs("copy", "writer").items["standard"]).toBe(digest);
    expect(some.expectedInputs("copy", "writer").sha256).not.toBe(
      createEvaluator({
        ...ctx,
        standardDigest: standardDigest({ ...STANDARD, bars: [CRAFT] }),
      }).expectedInputs("copy", "writer").sha256,
    );
  });

  test("a standard is a list of bars; a performance bar must say where its data comes from", () => {
    expect(standardProblems(STANDARD)).toEqual([]);
    expect(code(() => parseStandard(STANDARD, "x"))).toBe("no error");
    const { evidence_source: _source, ...noSource } = REACH;
    const bad = (bars: unknown, rest: Record<string, unknown> = {}): string =>
      standardProblems({ ...STANDARD, ...rest, bars }).join("\n");
    expect(bad([noSource])).toContain("a performance bar is judged from real data");
    expect(bad([])).toContain("non-empty list of bars");
    expect(bad([CRAFT, CRAFT])).toContain('bar id "craft" is used twice');
    expect(bad([{ ...CRAFT, kind: "vibes" }])).toContain("kind must be one of craft, performance");
    expect(bad([{ ...CRAFT, pass: " " }])).toContain("needs pass");
    expect(bad([{ ...CRAFT, description: "" }])).toContain("needs a description");
    expect(bad([{ ...CRAFT, hook_type: "question" }])).toContain("fixed copy and hook types");
    expect(bad([CRAFT], { schema: "other/v1" })).toContain("schema must be");
    expect(bad([CRAFT], { title: "" })).toContain("title is required");
    expect(code(() => parseStandard({ ...STANDARD, bars: [noSource] }, "x"))).toBe(
      "invalid_standard",
    );
    // Any bar may be data-backed; "other" is free for whatever the project wants judged.
    expect(
      standardProblems({
        ...STANDARD,
        bars: [
          { ...CRAFT, id: "length", kind: "other", evidence_source: "The platform's limits." },
        ],
      }),
    ).toEqual([]);
  });

  test("the digest covers what agents are told, not the record of how it was chosen", () => {
    const stored = {
      ...STANDARD,
      origin: { run_id: "r", candidate: "a", recommended: true, review_run_id: "v", goal_ref: "g" },
      confirmation: "1",
      recorded_at: "now",
    };
    expect(standardDigest(stored)).toBe(standardDigest(STANDARD));
    expect(standardView(stored)).toEqual(STANDARD);
    expect(
      standardDigest({ ...STANDARD, bars: [{ ...CRAFT, pass: "Another bar." }, REACH] }),
    ).not.toBe(standardDigest(STANDARD));
  });
});

describe("proposing a standard: a recommended one and one or two alternatives", () => {
  const a: StandardCandidate = {
    id: "craft-and-reach",
    recommended: true,
    title: "Craft and reach",
    reason: "The audience finds pieces by search and stays for the writing.",
    bars: [CRAFT, REACH],
  };
  const b: StandardCandidate = {
    id: "reach-first",
    title: "Reach first",
    reason: "A new channel needs to be found before it is judged on craft.",
    bars: [REACH],
  };
  const c: StandardCandidate = {
    id: "craft-only",
    title: "Craft only",
    reason: "There is no comparable data yet for this topic.",
    bars: [CRAFT],
  };
  const doc = (candidates: unknown[]): unknown => ({
    schema: "bungo-standard-proposal/v1",
    candidates,
  });
  const problems = (candidates: unknown[]): string =>
    validateStandardProposal(doc(candidates)).join("\n");

  test("two or three candidates, exactly one recommended, each with a one-line reason and usable bars", () => {
    expect(validateStandardProposal(doc([a, b]))).toEqual([]);
    expect(validateStandardProposal(doc([a, b, c]))).toEqual([]);
    expect(problems([a])).toContain("one recommended standard and one or two alternatives");
    expect(problems([a, b, c, { ...c, id: "d", bars: [{ ...CRAFT, id: "x" }] }])).toContain(
      "one recommended standard and one or two alternatives",
    );
    expect(problems([{ ...a, recommended: false }, b])).toContain("exactly one candidate");
    expect(problems([a, { ...b, recommended: true }])).toContain("exactly one candidate");
    expect(problems([a, { ...b, reason: "" }])).toContain("needs a one-line reason");
    expect(problems([a, { ...b, reason: "First.\nSecond." }])).toContain("must be one line");
    expect(problems([a, { ...b, reason: "x".repeat(400) }])).toContain("must be one line");
    expect(problems([a, { ...b, id: a.id }])).toContain("is used twice");
    expect(problems([a, { ...b, bars: a.bars }])).toContain("same bars as an earlier candidate");
    expect(problems([a, { ...b, bars: [{ ...REACH, evidence_source: undefined }] }])).toContain(
      "a performance bar is judged from real data",
    );
    expect(problems([a, { ...b, title_template: "How I {x}" }])).toContain(
      "fixed copy and hook types are abolished",
    );
  });

  test("the proposer is a researcher and its reviewer is another role in another task", () => {
    expect(setupModelProblems(SETUP_MODEL)).toEqual([]);
    const propose = setupTaskDef("standard");
    const review = setupTaskDef("standard-review");
    expect(propose).toMatchObject({ role: "researcher", kind: "content" });
    expect(review).toMatchObject({ role: "reviewer", kind: "review", reviews: ["standard"] });
    expect(
      setupModelProblems(SETUP_MODEL.filter((t) => t.id !== "standard-review")).join(),
    ).toContain("standard: content task has no reviewing task");
    expect(setupRoles()).toContain("researcher");
    const text = `${propose.task} ${review.task} ${propose.shape}`;
    expect(text).toContain("one recommended scoring standard and one or two alternatives");
    expect(text).toContain("not expected to know the names of awards or benchmarks");
    expect(text).toContain("do not state a number you did not fetch");
    expect(text).toContain("no formulas, no templates, no fixed copy or hook types");
    expect(text).not.toContain("hook_type");
  });

  test("the person is shown the recommended one first and answers with a number, an id or none", () => {
    const shown = orderCandidates([b, a, c]);
    expect(shown.map((x) => x.id)).toEqual(["craft-and-reach", "reach-first", "craft-only"]);
    expect(parseStandardChoice("1", shown)).toBe(a);
    expect(parseStandardChoice("2, it fits a new channel", shown)).toBe(b);
    expect(parseStandardChoice("craft-only", shown)).toBe(c);
    expect(parseStandardChoice("none", shown)).toBe("none");
    expect(parseStandardChoice("", shown)).toBeNull();
    expect(parseStandardChoice("4", shown)).toBeNull();
    expect(parseStandardChoice("yes", shown)).toBeNull();
    expect(parseBarAnswer("")).toEqual({ change: "keep" });
    expect(parseBarAnswer(" Drop ")).toEqual({ change: "dropped" });
    expect(parseBarAnswer("It beats the median title.")).toEqual({
      change: "pass_rewritten",
      pass: "It beats the median title.",
    });
  });
});

describe("scoring a draft against the standard", () => {
  const score = (bar: string, verdict: string, rest: Record<string, unknown> = {}): unknown => ({
    bar,
    verdict,
    notes: `${bar} notes`,
    ...rest,
  });
  const evidence = [{ ref: REF, shows: "The top three titles each name the tool." }];
  const review = (verdict: string, scores: unknown[]): unknown => ({
    schema: "bungo-review/v1",
    verdict,
    reviewed: [],
    scores,
    findings: [],
  });
  const research = {
    findings: [{ claim: "x", sources: [{ ref: REF }] }],
    examples: [{ ref: " e2 " }],
  };

  test("every bar is scored once, pass or fail, with notes", () => {
    const ok = review("pass", [score("craft", "pass"), score("reach", "pass", { evidence })]);
    expect(validateScores(ok, STANDARD)).toEqual([]);
    const problems = (doc: unknown): string => validateScores(doc, STANDARD).join("\n");
    expect(problems({ verdict: "pass" })).toContain("scores must be a list");
    expect(problems(review("pass", [score("craft", "pass")]))).toContain('bar "reach"');
    expect(problems(review("pass", [score("craft", "pass"), score("vibes", "pass")]))).toContain(
      "is not a bar of the scoring standard",
    );
    expect(
      problems(
        review("fail", [score("craft", "pass"), score("craft", "fail"), score("reach", "fail")]),
      ),
    ).toContain("is scored twice");
    expect(problems(review("fail", [score("craft", "maybe"), score("reach", "fail")]))).toContain(
      "verdict must be pass or fail",
    );
    expect(
      problems(review("fail", [score("craft", "fail", { notes: "" }), score("reach", "fail")])),
    ).toContain("needs notes");
    expect(
      problems(review("pass", [score("craft", "fail"), score("reach", "pass", { evidence })])),
    ).toContain('the review says pass but bar "craft" failed');
    expect(
      problems(
        review("pass", [
          score("craft", "pass"),
          score("reach", "pass", { evidence: [{ ref: REF }] }),
        ]),
      ),
    ).toContain("each item needs ref (its source) and shows");
    expect(SCORED_REVIEW_HINT).toContain('"scores"');
  });

  test("evidence may only point at sources the research recorded", () => {
    expect(evidenceRefs([research, null, { findings: "no" }])).toEqual([REF, "e2"]);
    expect(evidenceRefs([])).toEqual([]);
  });

  test("when every bar passes, with evidence for the data-backed one, the review passes", () => {
    const judged = judgeScores(
      review("pass", [score("craft", "pass"), score("reach", "pass", { evidence })]),
      STANDARD,
      [REF],
    );
    expect(judged.verdict).toBe("pass");
    expect(judged.bars).toMatchObject([
      { bar: "craft", kind: "craft", verdict: "pass", lacks_evidence: false, evidence: [] },
      { bar: "reach", kind: "performance", verdict: "pass", lacks_evidence: false, evidence },
    ]);
    expect(judged.bars.every((b) => b.host_note === undefined)).toBe(true);
  });

  test("a data bar without evidence cannot pass, whatever the reviewer wrote", () => {
    const none = judgeScores(
      review("pass", [score("craft", "pass"), score("reach", "pass")]),
      STANDARD,
      [REF],
    );
    expect(none.verdict).toBe("fail");
    expect(none.bars[1]).toMatchObject({
      verdict: "fail",
      reviewer_verdict: "pass",
      lacks_evidence: true,
      evidence: [],
    });
    expect(none.bars[1]?.host_note).toContain("No evidence was given");
    expect(none.bars[1]?.host_note).toContain(
      "cannot pass without real fetched data and its source",
    );

    // Numbers the reviewer brings itself are not evidence.
    const invented = judgeScores(
      review("pass", [
        score("craft", "pass"),
        score("reach", "pass", { evidence: [{ ref: "my own estimate", shows: "about 1M views" }] }),
      ]),
      STANDARD,
      [REF],
    );
    expect(invented.verdict).toBe("fail");
    expect(invented.bars[1]?.host_note).toContain(
      "does not point at a source the research recorded",
    );
    expect(invented.bars[1]?.evidence).toEqual([]);

    // With no research at all, nothing can back a data bar.
    expect(
      judgeScores(
        review("pass", [score("craft", "pass"), score("reach", "pass", { evidence })]),
        STANDARD,
        [],
      ).verdict,
    ).toBe("fail");
    // A craft bar needs no evidence.
    expect(
      judgeScores(review("pass", [score("craft", "pass")]), { ...STANDARD, bars: [CRAFT] }, [])
        .verdict,
    ).toBe("pass");
  });

  test("a failed bar fails the review; an unscored bar counts as failed", () => {
    const failed = judgeScores(
      review("fail", [score("craft", "fail"), score("reach", "pass", { evidence })]),
      STANDARD,
      [REF],
    );
    expect(failed).toMatchObject({
      verdict: "fail",
      bars: [{ verdict: "fail" }, { verdict: "pass" }],
    });
    expect(failed.bars[0]?.host_note).toBeUndefined();
    const missing = judgeScores(review("pass", [score("craft", "pass")]), STANDARD, [REF]);
    expect(missing.bars[1]).toMatchObject({
      verdict: "fail",
      host_note: "The reviewer did not score this bar.",
    });
    // The reviewer may fail the review for other reasons even when every bar passes.
    expect(
      judgeScores(
        review("fail", [score("craft", "pass"), score("reach", "pass", { evidence })]),
        STANDARD,
        [REF],
      ).verdict,
    ).toBe("fail");
  });

  test("who redoes their work: the draft when a bar fails, the research when data is missing", () => {
    const targets = [
      { role: "researcher", contract: "research" as const },
      { role: "writer", contract: "draft" as const },
    ];
    const craftFailed = judgeScores(
      review("fail", [score("craft", "fail"), score("reach", "pass", { evidence })]),
      STANDARD,
      [REF],
    );
    // The reviewer passed the research: only the writer rewrites.
    expect(
      scoredTargetVerdicts({ researcher: "pass", writer: "fail" }, craftFailed, targets),
    ).toEqual({ researcher: "pass", writer: "fail" });
    // The reviewer cannot pass a draft that failed a bar.
    expect(
      scoredTargetVerdicts({ researcher: "pass", writer: "pass" }, craftFailed, targets),
    ).toEqual({ researcher: "pass", writer: "fail" });
    // Without a verdict of their own, both carry the review's verdict.
    expect(scoredTargetVerdicts({}, craftFailed, targets)).toEqual({
      researcher: "fail",
      writer: "fail",
    });
    // Missing data sends the research back too, whatever the reviewer said.
    const noData = judgeScores(
      review("pass", [score("craft", "pass"), score("reach", "pass")]),
      STANDARD,
      [REF],
    );
    expect(scoredTargetVerdicts({ researcher: "pass", writer: "pass" }, noData, targets)).toEqual({
      researcher: "fail",
      writer: "fail",
    });
    // A pass passes everything.
    const passed = judgeScores(
      review("pass", [score("craft", "pass"), score("reach", "pass", { evidence })]),
      STANDARD,
      [REF],
    );
    expect(scoredTargetVerdicts({}, passed, targets)).toEqual({
      researcher: "pass",
      writer: "pass",
    });
  });

  test("a review may give each thing it reviewed its own verdict, consistently", () => {
    const targets = [
      { role: "researcher", attempt_id: "a1", tree_sha256: "t1" },
      { role: "writer", attempt_id: "a2", tree_sha256: "t2" },
    ];
    const doc = (verdict: string, own: (string | undefined)[]): unknown => ({
      schema: "bungo-review/v1",
      verdict,
      reviewed: targets.map((t, i) => ({
        ...t,
        ...(own[i] !== undefined ? { verdict: own[i] } : {}),
      })),
      findings: [{ target: "p1", problem: "x" }],
    });
    expect(validateReview(doc("fail", ["pass", "fail"]), targets)).toEqual([]);
    expect(statedTargetVerdicts(doc("fail", ["pass", "fail"]), targets)).toEqual({
      researcher: "pass",
      writer: "fail",
    });
    expect(statedTargetVerdicts(doc("fail", [undefined, undefined]), targets)).toEqual({
      researcher: "fail",
      writer: "fail",
    });
    expect(validateReview(doc("pass", ["pass", "fail"]), targets).join()).toContain(
      'the review says pass but fails "writer"',
    );
    expect(validateReview(doc("fail", ["pass", "pass"]), targets).join()).toContain(
      "says fail but passes everything",
    );
    expect(validateReview(doc("fail", ["pass", "maybe"]), targets).join()).toContain(
      'the verdict on "writer" must be pass or fail',
    );
  });

  test("the rewrite notes carry every failed bar with the reviewer's words and the host's", () => {
    const judged = judgeScores(
      review("pass", [score("craft", "fail"), score("reach", "pass")]),
      STANDARD,
      [REF],
    );
    const notes = buildRevisionNotes({
      review: "review-r9",
      reviewerRole: "reviewer",
      previousAttempt: "w1.r1.a1",
      failedRounds: 1,
      maxRounds: 3,
      scores: judged.bars,
      standard: STANDARD,
      doc: { findings: [{ target: "p1", problem: "vague" }], cards: [] },
    });
    expect(notes).toMatchObject({
      schema: "bungo-revision-notes/v1",
      review: "review-r9",
      previous_attempt: "w1.r1.a1",
      failed_rounds: 1,
      max_rounds: 3,
      failed_bars: [
        { bar: "craft", notes: "craft notes", pass: CRAFT.pass, description: CRAFT.description },
        { bar: "reach", kind: "performance" },
      ],
      passed_bars: [],
      findings: [{ target: "p1", problem: "vague" }],
    });
    expect(notes.failed_bars[1]?.host_note).toContain("No evidence was given");
  });
});

describe("the review loop stops at the project's cap; bungo has no number of its own", () => {
  const layer = (rest: Partial<LayerRules> = {}): LayerRules => ({
    schema: "bungo-layer/v1",
    layer: "shared",
    id: "shared",
    ...rest,
  });

  test("the cap comes from the layers, latest layer first; with none there is none", () => {
    expect(reviewLoopCap([])).toBeUndefined();
    expect(reviewLoopCap([layer()])).toBeUndefined();
    expect(reviewLoopCap([layer({ review_loop: { max_rounds: 4 } })])).toEqual({
      max_rounds: 4,
      from: { layer: "shared", layer_id: "shared", scope: "review_loop" },
    });
    expect(
      reviewLoopCap([
        layer({ review_loop: { max_rounds: 4 } }),
        { ...layer({ review_loop: { max_rounds: 2 } }), layer: "brand", id: "b" },
        { ...layer(), layer: "story", id: "s" },
      ])?.max_rounds,
    ).toBe(2);
    for (const bad of [
      { max_rounds: 0 },
      { max_rounds: 2.5 },
      { max_rounds: "3" },
      {},
      3,
      { max_rounds: 3, default: 3 },
    ])
      expect(code(() => parseLayer({ ...layer(), review_loop: bad }, "x"))).toBe("invalid_layer");
    expect(code(() => parseLayer(layer({ review_loop: { max_rounds: 1 } }), "x"))).toBe("no error");
  });

  // The topic stage, in memory: research and a trend check, both reviewed by one reviewer.
  const story: Story = {
    schema: "bungo-story/v1",
    id: "s",
    status: "active",
    revision: 1,
    records: [],
  };
  const base: DeriveContext = {
    story,
    runs: [],
    compositionDigest: () => "c",
    addedGates: () => [],
  };
  const held = (role: "researcher" | "trend-checker", inputs: string): RunSummary => ({
    run_id: `${role}-1`,
    story: "s",
    stage: "topic",
    role,
    round: 1,
    attempt: 1,
    state: "held",
    inputs_sha256: inputs,
    tree_sha256: `tree-${role}`,
    created_at: role,
  });
  const research = held(
    "researcher",
    createEvaluator(base).expectedInputs("topic", "researcher").sha256,
  );
  const trend = held(
    "trend-checker",
    createEvaluator({ ...base, runs: [research] }).expectedInputs("topic", "trend-checker").sha256,
  );
  const failedReview = (n: number, own: Record<string, "pass" | "fail"> = {}): ReviewRecord => ({
    type: "review",
    id: `review-${n}`,
    stage: "topic",
    reviewer_role: "reviewer",
    reviewer_run_id: `reviewer-${n}`,
    reviewer_attempt_id: `reviewer-${n}.r${n}.a1`,
    verdict: "fail",
    targets: [research, trend].map((run) => ({
      role: run.role,
      attempt_id: `${run.run_id}.r1.a1`,
      tree_sha256: run.tree_sha256 as string,
      run_id: run.run_id,
      ...(own[run.role] !== undefined ? { verdict: own[run.role] as "pass" | "fail" } : {}),
    })),
    evidence: `evidence/review-${n}`,
    recorded_at: `t${n}`,
  });
  const stepAfter = (records: ReviewRecord[], maxRounds?: number | null) =>
    createEvaluator({
      ...base,
      runs: [research, trend],
      story: { ...story, records },
      ...(maxRounds !== undefined ? { maxRounds } : {}),
    }).evaluateStage("topic");

  test("without a cap a failed review is not sent back; with one it is, until the cap", () => {
    const noCap = stepAfter([failedReview(1)]).step;
    expect(noCap).toMatchObject({ kind: "blocked", role: "researcher" });
    expect(noCap?.kind === "blocked" ? noCap.reason : "").toContain(
      '"review_loop": {"max_rounds": <n>}',
    );
    expect(noCap).not.toHaveProperty("handed_to_person");
    expect(stepAfter([failedReview(1)], null).step).toMatchObject({ kind: "blocked" });

    expect(stepAfter([failedReview(1)], 2).step).toMatchObject({
      kind: "dispatch",
      role: "researcher",
      round: 2,
      reason: "revision_after_review",
    });
    const atCap = stepAfter([failedReview(1), failedReview(2)], 2).step;
    expect(atCap).toMatchObject({
      kind: "blocked",
      role: "researcher",
      handed_to_person: {
        failed_rounds: 2,
        max_rounds: 2,
        review: "review-2",
        notes: "evidence/review-2",
      },
    });
    expect(atCap?.kind === "blocked" ? atCap.reason : "").toContain("goes to a person as it is");
    // Raising the cap is the project's decision, and it is the only thing that sends it back again.
    expect(stepAfter([failedReview(1), failedReview(2)], 3).step).toMatchObject({
      kind: "dispatch",
    });
  });

  test("a review that fails one target and passes the other sends back only the one that failed", () => {
    const evaluator = createEvaluator({
      ...base,
      runs: [research, trend],
      story: {
        ...story,
        records: [failedReview(1, { researcher: "pass", "trend-checker": "fail" })],
      },
      maxRounds: 3,
    });
    const status = evaluator.evaluateStage("topic");
    expect(status.step).toMatchObject({ kind: "adopt", role: "researcher" });
    expect(status.roles).toMatchObject([
      { role: "researcher", status: "held", detail: "independent review passed, ready to adopt" },
      {
        role: "trend-checker",
        status: "pending",
        detail: "independent review failed; needs a revision",
      },
      { role: "reviewer", status: "reviewed", detail: "verdict fail" },
    ]);
    expect(evaluator.adoptionProblems(research)).toEqual([]);
    expect(evaluator.adoptionProblems(trend).join()).toContain("did not pass this candidate");
    expect(evaluator.failedReviews("topic", "researcher")).toEqual([]);
    expect(evaluator.failedReviews("topic", "trend-checker")).toHaveLength(1);
    expect(evaluator.lastFailedReview("topic", "researcher")).toBeNull();
    expect(evaluator.lastFailedReview("topic", "trend-checker")?.id).toBe("review-1");
  });
});

describe("what the roles of a scored stage are told", () => {
  const copy = stageDef("copy");
  const packetFor = (
    roleId: "researcher" | "writer" | "reviewer" | "recommender",
    revision = false,
  ) => {
    const role = copy.roles.find((r) => r.id === roleId) as (typeof copy.roles)[number];
    return buildPacket({
      runId: "r1",
      round: revision ? 2 : 1,
      attempt: 1,
      nonce: "n",
      story: "s",
      stage: "copy",
      role,
      expectedRevision: 1,
      route: { kind: "claude", model: "m", effort: "high" },
      composition: {
        stage: "copy",
        role: roleId,
        skills: [],
        removed: [],
        hard_rules: [],
        added_gates: [],
        sha256: "c",
      },
      skills: [],
      goal: null,
      inputs: [],
      inputsSha256: "i",
      reviewTargets: [],
      candidateDir: "attempts/r1-a1/candidate",
      standard: {
        view: STANDARD,
        sha256: standardDigest(STANDARD),
        input: "standard",
        scores: scoresDrafts(copy, role),
      },
      ...(revision
        ? {
            revision: {
              review: "review-x",
              notes: "revision-notes",
              failed_rounds: 1,
              max_rounds: 3,
            },
          }
        : {}),
    });
  };
  const prompt = (roleId: Parameters<typeof packetFor>[0], revision = false): string => {
    const { packet, package_sha256 } = packetFor(roleId, revision);
    return renderPrompt(packet, package_sha256, "{}");
  };

  test("every role gets the bars; each is told its own part, and none is given a formula", () => {
    expect(packetFor("reviewer").packet.standard).toMatchObject({
      use: "score",
      title: "Craft and reach",
    });
    expect(packetFor("writer").packet.standard?.use).toBe("meet");
    expect(packetFor("researcher").packet.standard?.use).toBe("evidence");
    expect(packetFor("recommender").packet.standard?.use).toBe("know");
    for (const role of ["researcher", "writer", "reviewer", "recommender"] as const) {
      const text = prompt(role);
      expect(text).toContain("## Scoring standard");
      expect(text).toContain("It is the project's own; bungo has none.");
      expect(text).toContain("`craft` [craft]");
      expect(text).toContain(`Evidence comes from: ${REACH.evidence_source}`);
    }
    const reviewer = prompt("reviewer");
    expect(reviewer).toContain("The review passes only when every bar passes");
    expect(reviewer).toContain("Never supply, round or estimate a number yourself");
    expect(reviewer).toContain("Do not ask for a fixed structure or formula");
    expect(prompt("writer")).toContain("There are no fixed copy or hook types");
    expect(prompt("researcher")).toContain("Never estimate or invent a number");
    // The packet still cannot approve or publish anything.
    expect(packetFor("reviewer").packet.permissions).toMatchObject({
      approval_write: false,
      publish: false,
    });
  });

  test("a rewrite says so, points at the notes and says how many rounds are left", () => {
    expect(prompt("writer")).not.toContain("## This is a rewrite");
    const text = prompt("writer", true);
    expect(text).toContain("## This is a rewrite");
    expect(text).toContain("`revision-notes`");
    expect(text).toContain("1 review round(s) have failed of the 3 the project allows");
    expect(text).toContain("the work goes to a person as it is");
  });
});
