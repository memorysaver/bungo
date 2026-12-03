import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vite-plus/test";
import {
  checkBrief,
  claimsOf,
  gapReason,
  goalClaimProblems,
  validateBrief,
} from "../../src/core/brief.ts";
import {
  checkBaseChanges,
  type DraftRecord,
  draftReviewShape,
  leftOut,
  validateDraftReview,
  validateVariants,
} from "../../src/core/draft.ts";
import {
  BASE_DRAFT_KIND,
  draftKindProblem,
  isDraftKind,
  looksLikeDraft,
  modulesOff,
  PRIOR_DRAFT_KIND,
} from "../../src/core/model.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** A real round's brief, de-identified: the person's goal turned into claims c3 and c4. */
const REAL = JSON.parse(
  fs.readFileSync(path.join(HERE, "..", "fixtures", "brief", "goal-as-claim.json"), "utf8"),
) as {
  goal: { id: string; answers: Record<string, string> };
  material: { name: string; kind: string; text: string }[];
  brief: { claims: Record<string, unknown>[] } & Record<string, unknown>;
};

const expected = {
  goalId: REAL.goal.id,
  goal: REAL.goal.answers,
  materialNames: REAL.material.map((m) => m.name),
};

describe("the goal is the effect on the reader, never a claim needing a source", () => {
  test("the real brief is rejected for exactly the two claims it made of the goal", () => {
    const problems = validateBrief(REAL.brief, expected);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(
      /^claims\[1\]\.who is "Alex’s goal\.": a claim attributed to the goal/,
    );
    expect(problems[1]).toMatch(
      /^claims\[2\]\.who is "Reviewer inference from Alex’s goal and series direction\."/,
    );
    for (const problem of problems) expect(problem).toContain("leave it out of claims");
  });

  test("without the goal's claims the same brief passes", () => {
    const kept = REAL.brief.claims.filter((c) => c["id"] !== "c3" && c["id"] !== "c4");
    expect(validateBrief({ ...REAL.brief, claims: kept }, expected)).toEqual([]);
  });

  test("a claim that restates a goal answer word for word is rejected, whoever it is put on", () => {
    const claim = {
      id: "c1",
      claim: `Viewers: ${REAL.goal.answers["takeaway"]}`,
      who: "The owner.",
      status: "gap",
      missing: "no episode",
      get: "an episode",
      looked_in: ["direction-owner.md"],
    };
    expect(goalClaimProblems(claim, "claims[0]", REAL.goal.answers)).toEqual([
      'claims[0].claim restates the goal\'s answer "takeaway": the goal is the effect on the reader, never a claim needing a source. Leave it out of claims.',
    ]);
    // Spacing does not hide a copy.
    const spaced = { ...claim, claim: REAL.goal.answers["audience"]?.replace(/ /g, "  ") ?? "" };
    expect(goalClaimProblems(spaced, "claims[0]", REAL.goal.answers)).toHaveLength(1);
  });

  test("a claim about the subject that only shares a word with the goal is not touched", () => {
    const claim = { id: "c1", claim: "The shop opened in 1962.", who: "The owner's notes." };
    expect(goalClaimProblems(claim, "claims[0]", REAL.goal.answers)).toEqual([]);
    // "goalkeeper" is not the goal.
    expect(
      goalClaimProblems({ ...claim, who: "The goalkeeper in the story" }, "claims[0]", null),
    ).toEqual([]);
  });
});

describe("a base draft is the piece's starting text, not evidence (D-24)", () => {
  const asBase = REAL.material.map((m) => ({
    ...m,
    kind: m.kind === PRIOR_DRAFT_KIND ? BASE_DRAFT_KIND : m.kind,
  }));

  test("a passage cited from the base draft makes the claim a gap, with its own reason", () => {
    const checked = checkBrief(claimsOf(REAL.brief), asBase);
    const c9 = checked.find((c) => c.id === "c9");
    expect(checked.find((c) => c.id === "c1")?.status).toBe("explained");
    expect(c9).toMatchObject({ status: "gap", why: "base_draft", material: "about-draft-v2.md" });
    expect(gapReason(c9 as NonNullable<typeof c9>)).toBe(
      "the passage cited for it is in about-draft-v2.md, the base draft this piece is rewritten from, which is the piece's own text and not evidence about the subject",
    );
  });

  test("the draft kinds: one base draft, never next to a prior draft", () => {
    expect(isDraftKind(BASE_DRAFT_KIND)).toBe(true);
    expect(isDraftKind(PRIOR_DRAFT_KIND)).toBe(true);
    expect(isDraftKind("notes")).toBe(false);
    const m = (name: string, kind: string) => ({ name, kind });
    expect(draftKindProblem([m("a", "notes"), m("b", BASE_DRAFT_KIND)])).toBeNull();
    expect(draftKindProblem([m("a", PRIOR_DRAFT_KIND), m("b", PRIOR_DRAFT_KIND)])).toBeNull();
    expect(draftKindProblem([m("a", BASE_DRAFT_KIND), m("b", BASE_DRAFT_KIND)])).toEqual({
      code: "base_draft_twice",
      base: ["a", "b"],
      prior: [],
    });
    expect(draftKindProblem([m("a", PRIOR_DRAFT_KIND), m("b", BASE_DRAFT_KIND)])).toEqual({
      code: "draft_kinds_mixed",
      base: ["b"],
      prior: ["a"],
    });
  });

  const doc = (changes: unknown[] | undefined) => ({
    variants: [
      {
        id: "v1",
        approach: "warmer",
        text: "One.",
        ...(changes !== undefined ? { changes_from_base: changes } : {}),
      },
      { id: "v2", approach: "shorter", text: "Two.", changes_from_base: [] },
    ],
  });

  test("with a base draft every variant lists what it removed or rewrote, each with why", () => {
    expect(validateVariants(doc([]), null, { baseDraft: true })).toEqual([]);
    expect(validateVariants(doc(undefined), null)).toEqual([]);
    expect(validateVariants(doc(undefined), null, { baseDraft: true })).toEqual([
      "variants[0] needs changes_from_base: a list of the passages of the base draft it removed or substantially rewrote, each with why (an empty list when it kept them all)",
    ]);
    expect(
      validateVariants(
        doc([
          { passage: "The line.", change: "removed", why: "the person asked to drop it" },
          { passage: "", change: "moved", why: "" },
        ]),
        null,
        { baseDraft: true },
      ),
    ).toEqual([
      "variants[0].changes_from_base[1] needs passage: the passage of the base draft, as written there",
      "variants[0].changes_from_base[1].change must be one of removed, rewritten",
      "variants[0].changes_from_base[1] needs why: what in the goal, the person's words, the direction or a gap of the brief asks for it",
    ]);
  });

  test("the host looks each listed passage up in the base draft, re-wrapped or not", () => {
    const base = "# About\n\nEvery evening, close the laptop\non a written next step.\n";
    const checked = checkBaseChanges(
      [
        {
          id: "v1",
          approach: "a",
          text: "x",
          changes_from_base: [
            {
              passage: "Every evening, close the laptop on a written next step.",
              change: "rewritten",
              why: "warmer",
            },
            { passage: "Never written.", change: "removed", why: "too long" },
          ],
        },
        { id: "v2", approach: "b", text: "y" },
      ],
      base,
    );
    expect(checked.map((c) => [c.variant, c.found])).toEqual([
      ["v1", true],
      ["v1", false],
    ]);
  });

  test("with a base draft the review gives one note per variant on how it treated it", () => {
    expect(draftReviewShape({ bars: false, feedback: [], baseDraft: true })).toContain(
      '"base_draft":[{"variant":"<variant id>"',
    );
    expect(draftReviewShape({ bars: false, feedback: [] })).not.toContain("base_draft");
    const review = {
      principles: { fit: "yes", notes: "fine" },
      goal: { fit: "yes", notes: "fine" },
      variants: [
        { id: "v1", notes: "ok" },
        { id: "v2", notes: "ok" },
      ],
      directions: [
        { id: "d1", label: "one", change: "a" },
        { id: "d2", label: "two", change: "b" },
        { id: "d3", label: "three", change: "c" },
      ],
    };
    const expected = { targets: [], variantIds: ["v1", "v2"], barIds: [] };
    expect(validateDraftReview(review, expected)).toEqual([]);
    expect(validateDraftReview(review, { ...expected, baseDraft: true })).toEqual([
      "base_draft must be a list: one note per variant on how it treated the base draft",
      'no base_draft note on variant "v1"',
      'no base_draft note on variant "v2"',
    ]);
    const noted = {
      ...review,
      base_draft: [
        { variant: "v1", notes: "dropped the second paragraph with no reason" },
        { variant: "v3", notes: "?" },
      ],
    };
    expect(validateDraftReview(noted, { ...expected, baseDraft: true })).toEqual([
      'no base_draft note on variant "v2"',
      'a base_draft note on "v3", which is not one of the variants',
    ]);
  });
});

describe("an earlier draft of the piece is not evidence", () => {
  test("a passage cited from a prior draft makes the claim a gap, and says why", () => {
    const checked = checkBrief(claimsOf(REAL.brief), REAL.material);
    const c1 = checked.find((c) => c.id === "c1");
    const c9 = checked.find((c) => c.id === "c9");
    expect(c1?.status).toBe("explained");
    expect(c9).toMatchObject({ status: "gap", why: "prior_draft", material: "about-draft-v2.md" });
    expect(gapReason(c9 as NonNullable<typeof c9>)).toBe(
      "the passage cited for it is in about-draft-v2.md, an earlier draft of this piece, which is not evidence about the subject",
    );
    // The same passage under another kind is evidence like any material.
    const asNotes = REAL.material.map((m) => ({
      ...m,
      kind: m.kind === PRIOR_DRAFT_KIND ? "notes" : m.kind,
    }));
    expect(checkBrief(claimsOf(REAL.brief), asNotes).find((c) => c.id === "c9")?.status).toBe(
      "explained",
    );
  });

  test("a name or a kind that looks like a draft is noticed; others are not", () => {
    for (const name of [
      "about-draft-v2.md",
      "current-draft-v2",
      "draft",
      "About-Draft.md",
      "notes-draft-old.md",
      "drafts-notes.md",
      "DRAFT.txt",
      "初稿-草稿.md",
    ])
      expect(looksLikeDraft(name), name).toBe(true);
    for (const name of [
      "direction.md",
      "constraints-and-facts.md",
      "notes",
      "dev2.md",
      "review.md",
      "review-craft-v2.md",
      "script-v1.md",
      "v3.txt",
    ])
      expect(looksLikeDraft(name), name).toBe(false);
  });
});

describe("what a round left out without a source", () => {
  const base = {
    modules: modulesOff(),
    material_check: [
      { id: "c1", claim: "x", who: null, status: "explained" as const, looked_in: [] },
      { id: "c3", claim: "y", who: null, status: "gap" as const, looked_in: [] },
    ],
  } satisfies Partial<DraftRecord>;

  test("an older record without left_out is read from its material check", () => {
    expect(leftOut(base)).toEqual({ gaps: ["c3"], because: "fill_off" });
    expect(leftOut({ ...base, material_check: [] })).toBeNull();
  });

  test("a record's own left_out is what it says", () => {
    expect(leftOut({ ...base, left_out: { gaps: ["c3"], because: "not_filled" } })).toEqual({
      gaps: ["c3"],
      because: "not_filled",
    });
  });
});
