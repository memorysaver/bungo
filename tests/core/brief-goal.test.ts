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
import { type DraftRecord, leftOut } from "../../src/core/draft.ts";
import { looksLikeDraft, modulesOff, PRIOR_DRAFT_KIND } from "../../src/core/model.ts";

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
