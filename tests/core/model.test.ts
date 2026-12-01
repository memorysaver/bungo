import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import { lintVoice, unresolved } from "../../src/core/axislint.ts";
import {
  abolishedKeys,
  attemptId,
  judgeCompletion,
  validateRecommendations,
  validateResult,
  validateReview,
  verifyCandidate,
} from "../../src/core/contracts.ts";
import { sha256 } from "../../src/core/digest.ts";
import {
  modelProblems,
  ROLES,
  STAGE_MODEL,
  STAGES,
  type StageDef,
  stageDef,
} from "../../src/core/model.ts";
import { createEvaluator, type Story } from "../../src/core/next.ts";

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "src");

function sourceFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? sourceFiles(path.join(dir, e.name)) : [path.join(dir, e.name)],
    );
}

describe("core is pure", () => {
  test("nothing under src/core imports the file system, processes, the network or other layers", () => {
    const allowed = new Set(["node:crypto", "node:path"]);
    for (const file of sourceFiles(path.join(SRC, "core"))) {
      const text = fs.readFileSync(file, "utf8");
      for (const match of text.matchAll(/from\s+"([^"]+)"/g)) {
        const target = match[1] as string;
        if (target.startsWith("./")) continue;
        expect(allowed.has(target), `${path.basename(file)} imports ${target}`).toBe(true);
      }
      expect(
        /\bprocess\.|\brequire\(|\bimport\(|\bfetch\(/.test(text),
        `${path.basename(file)} uses a runtime global`,
      ).toBe(false);
    }
  });
});

describe("stage -> roles -> work packets", () => {
  test("the built-in model satisfies its own invariants", () => {
    expect(modelProblems(STAGE_MODEL)).toEqual([]);
    expect(STAGE_MODEL.map((s) => s.id)).toEqual([...STAGES]);
  });

  test("every role id is a noun from the closed list, and every content role has an independent reviewer", () => {
    for (const stage of STAGE_MODEL) {
      for (const role of stage.roles) {
        expect(ROLES).toContain(role.id);
        if (role.kind === "content")
          expect(stage.roles.some((r) => r.kind === "review" && r.reviews.includes(role.id))).toBe(
            true,
          );
      }
    }
  });

  test("a model with an unreviewed content role, or a self-reviewing role, is rejected", () => {
    const copy = stageDef("copy");
    const noReview: StageDef = { ...copy, roles: copy.roles.filter((r) => r.kind !== "review") };
    expect(modelProblems([noReview]).join("\n")).toContain(
      "content role has no independent reviewer",
    );
    const writer = copy.roles.find((r) => r.id === "writer") as StageDef["roles"][number];
    const selfReview: StageDef = {
      ...copy,
      roles: [{ ...writer, kind: "review", reviews: ["writer"], needs: [] }],
    };
    expect(modelProblems([selfReview]).join("\n")).toContain("cannot review itself");
  });

  test("the copy stage puts the goal before any role and a person's confirmation after the recommendation", () => {
    const copy = stageDef("copy");
    expect(copy.before.map((g) => g.id)).toEqual(["goal-confirmed"]);
    expect(copy.roles.map((r) => r.id)).toEqual([
      "researcher",
      "writer",
      "reviewer",
      "recommender",
    ]);
    expect(copy.after.map((g) => g.id)).toEqual(["recommendation-confirmed"]);
  });

  test("no fixed copy or hook vocabulary exists in the model", () => {
    const text = JSON.stringify(STAGE_MODEL);
    expect(text).not.toContain("hook_type");
    expect(text).not.toMatch(/question[- ]title|always a question/i);
  });
});

describe("next-step derivation over in-memory data", () => {
  const story: Story = {
    schema: "bungo-story/v1",
    id: "s",
    status: "active",
    revision: 1,
    records: [],
  };
  const ctx = { story, runs: [], compositionDigest: () => "c", addedGates: () => [] };

  test("an empty story starts at the first role of the first stage", () => {
    const out = createEvaluator(ctx).derive();
    expect(out.stage).toBe("topic");
    expect(out.step).toMatchObject({
      kind: "dispatch",
      stage: "topic",
      role: "researcher",
      round: 1,
      attempt: 1,
      reason: "first",
    });
  });

  test("records that claim a later stage do not move the story past unmet earlier gates", () => {
    const forged: Story = {
      ...story,
      records: [
        {
          type: "adoption",
          id: "a",
          stage: "copy",
          role: "writer",
          run_id: "r",
          attempt_id: "r.r1.a1",
          tree_sha256: "t",
          inputs_sha256: "i",
          package_sha256: "p",
          evidence: "e",
          recorded_at: "now",
        },
        {
          type: "approval",
          id: "b",
          stage: "topic",
          gate: "topic-go",
          verbatim: "go",
          bound_sha256: "whatever",
          source: { kind: "human", channel: "tty", recorded_by: "bungo-host" },
          recorded_at: "now",
        },
      ],
    };
    expect(createEvaluator({ ...ctx, story: forged }).derive()).toMatchObject({
      stage: "topic",
      step: { kind: "dispatch", role: "researcher" },
    });
  });

  test("attempt caps stop blind retries", () => {
    const failed = (n: number) => ({
      run_id: `r${n}`,
      story: "s",
      stage: "topic" as const,
      role: "researcher" as const,
      round: 1,
      attempt: n,
      state: "failed" as const,
      inputs_sha256: "x",
      created_at: `t${n}`,
    });
    expect(createEvaluator({ ...ctx, runs: [failed(1)] }).derive().step).toMatchObject({
      kind: "dispatch",
      attempt: 2,
      reason: "retry_after_failure",
    });
    expect(createEvaluator({ ...ctx, runs: [failed(1), failed(2)] }).derive().step).toMatchObject({
      kind: "blocked",
    });
  });
});

describe("worker contracts", () => {
  const identity = { run_id: "r1", round: 2, attempt: 1, nonce: "n", package_sha256: "p" };
  const good = {
    schema: "bungo-worker-result/v1",
    ...identity,
    outcome: "done",
    artifacts: [{ path: "draft.json" }],
    blockers: [],
  };

  test("attempt ids carry run, round and attempt", () => {
    expect(attemptId(identity)).toBe("r1.r2.a1");
  });

  test("a matching result passes; the previous round's result does not", () => {
    expect(validateResult(good, identity, ["draft.json", "result.json"])).toEqual([]);
    expect(validateResult({ ...good, round: 1 }, identity, ["draft.json"]).join()).toContain(
      "round mismatch",
    );
    expect(validateResult(good, identity, []).join()).toContain("not in the candidate dir");
  });

  test("candidate listings: links, special files, escapes, unexpected and oversized files", () => {
    const rules = {
      required: ["draft.json"],
      optional: ["notes.md"],
      maxFileBytes: 10,
      maxFiles: 4,
    };
    const file = (p: string, size = 1) => ({
      path: p,
      type: "file" as const,
      size,
      nlink: 1,
      sha256: "x",
    });
    expect(verifyCandidate([file("draft.json"), file("result.json")], rules)).toEqual([]);
    const problems = verifyCandidate(
      [
        file("draft.json", 11),
        { path: "notes.md", type: "symlink", size: 0, nlink: 1 },
        { path: "pipe", type: "other", size: 0, nlink: 1 },
        file("../up.json"),
        file("extra.txt"),
      ],
      rules,
    ).join("\n");
    for (const expected of [
      "larger than 10 bytes",
      "is a symlink",
      "not a regular file",
      "escapes the candidate dir",
      'unexpected file "extra.txt"',
      'missing required file "result.json"',
      "too many files",
    ]) {
      expect(problems).toContain(expected);
    }
  });

  test("review cards name the goal they serve in free text; fixed hook types are rejected anywhere", () => {
    const targets = [{ role: "writer", attempt_id: "w.r1.a1", tree_sha256: "t" }];
    const review = {
      schema: "bungo-review/v1",
      verdict: "fail",
      reviewed: targets,
      findings: [{ target: "p1", problem: "x" }],
      cards: [{ target: "p1", rewrite: "better", serves_goal: "gets a solo builder to subscribe" }],
    };
    expect(validateReview(review, targets)).toEqual([]);
    expect(
      validateReview({ ...review, cards: [{ target: "p1", rewrite: "better" }] }, targets).join(),
    ).toContain("needs serves_goal");
    expect(
      validateReview(
        {
          ...review,
          cards: [{ target: "p1", rewrite: "better", serves_goal: "x", hook_type: "question" }],
        },
        targets,
      ).join(),
    ).toContain("abolished");
    expect(validateReview({ ...review, findings: [] }, targets).join()).toContain(
      "needs at least one finding",
    );
    expect(abolishedKeys({ a: [{ b: { hook_type: 1 } }] })).toEqual(["$.a[0].b.hook_type"]);
  });

  test("a recommendation needs a default with a reason, sources or a plain 'no data', and one or two alternatives", () => {
    const item = {
      question: "q",
      serves_goal: "g",
      default: { text: "d", rationale: "why" },
      sources: [{ ref: "https://example.com" }],
      alternatives: [{ text: "a", rationale: "why" }],
    };
    const doc = (over: Record<string, unknown>) => ({
      schema: "bungo-recommendations/v1",
      goal_ref: "goal-1",
      items: [{ ...item, ...over }],
    });
    expect(validateRecommendations(doc({}), "goal-1")).toEqual([]);
    expect(
      validateRecommendations(
        doc({ sources: [], no_data_reason: "No comparable pieces were found." }),
        "goal-1",
      ),
    ).toEqual([]);
    expect(validateRecommendations(doc({ sources: [] }), "goal-1").join()).toContain(
      "no_data_reason",
    );
    expect(validateRecommendations(doc({ alternatives: [] }), "goal-1").join()).toContain(
      "one or two alternatives",
    );
    expect(
      validateRecommendations(
        doc({ alternatives: [item.alternatives[0], item.alternatives[0], item.alternatives[0]] }),
        "goal-1",
      ).join(),
    ).toContain("one or two alternatives");
    expect(validateRecommendations(doc({ default: { text: "d" } }), "goal-1").join()).toContain(
      "text and rationale",
    );
    expect(validateRecommendations(doc({}), "goal-2").join()).toContain("goal_ref");
  });

  test("completion is judged from the result file, so agents that report no status still complete", () => {
    expect(judgeCompletion(true, { state: "live", status: null })).toBe("collect");
    expect(judgeCompletion(true, { state: "live", status: "done" })).toBe("collect");
    expect(judgeCompletion(true, { state: "live", status: "working" })).toBe("running");
    expect(judgeCompletion(true, null)).toBe("collect");
    expect(judgeCompletion(false, { state: "live", status: "done" })).toBe("running");
    expect(judgeCompletion(false, { state: "finished", status: null })).toBe(
      "ended_without_result",
    );
  });
});

describe("axis lint for a voice", () => {
  const voice = [
    "---",
    "axis: style",
    "note: must not be linted here",
    "---",
    "# Voice",
    "We talk like a friend across the table. Short sentences.",
    "- Titles and cover text put the search words first.",
    "句子短一點。標題必須先放搜尋詞。",
    "Drafts are written by claude-opus at high effort.",
    "```",
    "this block must be ignored",
    "```",
  ].join("\n");

  test("flags rule-like sentences and model names, and leaves descriptions of how to speak alone", () => {
    const flags = lintVoice("v", [{ path: "SKILL.md", text: voice }], []);
    expect(flags.map((f) => f.sentence)).toEqual([
      "Titles and cover text put the search words first.",
      "標題必須先放搜尋詞。",
      "Drafts are written by claude-opus at high effort.",
    ]);
    expect(flags[0]).toMatchObject({ file: "SKILL.md", line: 7, resolved: false });
    expect(flags[1]?.matched).toEqual(["先放", "必須"]);
    expect(unresolved(flags)).toHaveLength(3);
  });

  test('a recorded "this sentence stays" resolves that sentence only, until its wording changes', () => {
    const sentence = "Titles and cover text put the search words first.";
    const waivers = [{ skill: "v", sentence_sha256: sha256(sentence), sentence }];
    expect(unresolved(lintVoice("v", [{ path: "SKILL.md", text: voice }], waivers))).toHaveLength(
      2,
    );
    expect(
      unresolved(lintVoice("other", [{ path: "SKILL.md", text: voice }], waivers)),
    ).toHaveLength(3);
    expect(
      unresolved(
        lintVoice(
          "v",
          [{ path: "SKILL.md", text: voice.replace("search words first", "keywords first") }],
          waivers,
        ),
      ),
    ).toHaveLength(3);
  });

  test("extra terms can be added per project", () => {
    expect(
      lintVoice(
        "v",
        [{ path: "a.md", text: "Keep it under twelve words." }],
        [],
        ["under twelve words"],
      ),
    ).toHaveLength(1);
  });
});
