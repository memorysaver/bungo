import { describe, expect, test } from "vite-plus/test";
import {
  BRIEF_BOUNDS,
  checkBrief,
  claimsOf,
  EXPLAIN_OR_LEAVE_OUT,
  gapReason,
  type MaterialClaim,
  ownWords,
  readerOf,
  readerValueOf,
  validateBrief,
  validateReaderValue,
} from "../../src/core/brief.ts";
import {
  DRAFT_STEPS,
  draftReviewShape,
  draftStep,
  validateDraftReview,
  type Variant,
} from "../../src/core/draft.ts";

const NOTES =
  "# Notes\n\n- Dan says to leave the loop entirely.\n- Justin stops first: he says most of the time we do not know what we want yet,\n  so building a factory for it costs too long or too much.\n";
const MATERIAL = [{ name: "notes.md", text: NOTES }];

const brief = (change: (doc: Record<string, unknown>) => void = () => undefined) => {
  const doc: Record<string, unknown> = {
    schema: "bungo-brief/v1",
    goal_ref: "goal-1",
    reader: {
      who: "Engineers who hand work to agents every day",
      knows: ["What a coding agent is"],
      takeaways: ["Which of their own tasks can be handed over whole"],
      basis: "The goal names the reader; the takeaway is my reading of the notes.",
    },
    claims: [
      {
        id: "c1",
        claim: "Stop before you build a factory",
        who: "Justin",
        status: "explained",
        material: "material/notes.md",
        quote:
          "he says most of the time we do not know what we want yet, so building a factory for it costs too long or too much.",
        looked_in: ["notes.md"],
      },
      {
        id: "c2",
        claim: "Leave the loop entirely",
        who: "Dan",
        status: "gap",
        missing: "How leaving the loop works in practice; no example is given.",
        get: "The passage of his talk where he shows a run with nobody in it.",
        looked_in: ["notes.md"],
      },
    ],
  };
  change(doc);
  return doc;
};
const problems = (doc: unknown, materialNames = ["notes.md"]): string[] =>
  validateBrief(doc, { goalId: "goal-1", materialNames });
const claims = (doc: Record<string, unknown>) => doc["claims"] as Record<string, unknown>[];

describe("the brief: a reader card and a check of the material", () => {
  test("a brief with a reader card and claims that are explained or gaps is accepted", () => {
    expect(problems(brief())).toEqual([]);
    expect(readerOf(brief()).takeaways).toEqual([
      "Which of their own tasks can be handed over whole",
    ]);
    expect(claimsOf(brief()).map((c) => `${c.id}:${c.status}:${c.who}`)).toEqual([
      "c1:explained:Justin",
      "c2:gap:Dan",
    ]);
    // A piece that leans on no stance at all has an empty list, not a missing one.
    expect(problems(brief((doc) => (doc["claims"] = [])))).toEqual([]);
    expect(problems(brief((doc) => delete doc["claims"]))).toContain(
      "claims must be a list (empty when the piece leans on no stance or term)",
    );
  });

  test("the card says who reads it, what they know and what they walk away with, and for which goal", () => {
    expect(problems(brief((doc) => (doc["goal_ref"] = "another"))).join()).toContain(
      "the file belongs to another goal",
    );
    // The host knows the goal and the kind of file it asked for: both may be left out.
    expect(
      problems(
        brief((doc) => {
          delete doc["goal_ref"];
          delete doc["schema"];
        }),
      ),
    ).toEqual([]);
    expect(problems(brief((doc) => (doc["reader"] = { who: "Engineers" })))).toEqual([
      `reader.knows must be a list of ${BRIEF_BOUNDS.knows.min} to ${BRIEF_BOUNDS.knows.max} short lines`,
      `reader.takeaways must be a list of ${BRIEF_BOUNDS.takeaways.min} to ${BRIEF_BOUNDS.takeaways.max} short lines`,
      "reader.basis is required",
    ]);
    expect(
      problems(
        brief((doc) => ((doc["reader"] as Record<string, unknown>)["takeaways"] = [])),
      ).join(),
    ).toContain("reader.takeaways must be a list");
    expect(
      problems(brief((doc) => ((doc["reader"] as Record<string, unknown>)["hook_type"] = "x"))),
    ).toContain("$.reader.hook_type: fixed copy and hook types are abolished");
  });

  test("a claim is explained with a file and its words, or a gap with what is missing, what to get and where it was looked for", () => {
    expect(problems(brief((doc) => delete claims(doc)[0]?.["quote"]))).toContain(
      "claims[0] is marked explained and needs material and quote: the file and the words in it",
    );
    const noGap = problems(
      brief((doc) => {
        delete claims(doc)[1]?.["missing"];
        delete claims(doc)[1]?.["get"];
        delete claims(doc)[1]?.["looked_in"];
      }),
    );
    expect(noGap).toEqual([
      "claims[1].missing is required",
      "claims[1].get is required",
      "claims[1] is a gap and needs looked_in: the material inputs you looked in",
    ]);
    expect(
      problems(
        brief((doc) => ((claims(doc)[1] as Record<string, unknown>)["looked_in"] = ["x.md"])),
      ),
    ).toContain('claims[1].looked_in names "x.md", which is not part of the material');
    expect(
      problems(brief((doc) => ((claims(doc)[1] as Record<string, unknown>)["status"] = "fine"))),
    ).toContain("claims[1].status must be explained, gap or stance");
    expect(
      problems(brief((doc) => ((claims(doc)[1] as Record<string, unknown>)["id"] = "c1"))),
    ).toContain('claims[1]: id "c1" is used twice');
    // With no material at all there is nowhere to have looked.
    const bare = brief((doc) => {
      doc["claims"] = [{ ...claims(doc)[1], looked_in: [] }];
    });
    expect(problems(bare, [])).toEqual([]);
    const many = brief((doc) => {
      doc["claims"] = Array.from({ length: BRIEF_BOUNDS.claims.max + 1 }, (_unused, i) => ({
        ...claims(doc)[1],
        id: `c${i}`,
      }));
    });
    expect(problems(many).join()).toContain("keep to what the piece is likely to use");
  });
});

describe("a passage the brief cites is looked up, not believed", () => {
  const claim = (extra: Partial<MaterialClaim>): MaterialClaim => ({
    id: "c1",
    claim: "Stop first",
    who: "Justin",
    status: "explained",
    material: "notes.md",
    quote: "most of the time we do not know what we want yet",
    looked_in: [],
    ...extra,
  });

  test("a passage that is in the named file stands, however it is wrapped; the file is added to where it was looked for", () => {
    const [checked] = checkBrief(
      [
        claim({
          material: "material/notes.md",
          quote: "we do not know what we want yet,\nso building a factory for it costs too long",
        }),
      ],
      MATERIAL,
    );
    expect(checked).toMatchObject({
      status: "explained",
      material: "notes.md",
      looked_in: ["notes.md"],
    });
    expect(checked?.why).toBeUndefined();
  });

  test("a passage that is not there, is too short, or is in a file that is not material turns the claim into a gap, and says why", () => {
    const checked = checkBrief(
      [
        claim({ id: "c1", quote: "he shows a factory running with nobody in the loop" }),
        claim({ id: "c2", quote: "loop" }),
        claim({ id: "c3", material: "talk-transcript.md" }),
        claim({
          id: "c4",
          status: "gap",
          missing: "how it works",
          get: "the talk",
          looked_in: ["material/notes.md"],
        }),
      ],
      MATERIAL,
    );
    expect(checked.map((c) => `${c.id}:${c.status}:${c.why}`)).toEqual([
      "c1:gap:quote_not_found",
      "c2:gap:quote_too_short",
      "c3:gap:unknown_material",
      "c4:gap:brief",
    ]);
    expect(gapReason(checked[0] as never)).toBe(
      'the passage cited for it is not in notes.md: "he shows a factory running with nobody in the loop"',
    );
    expect(gapReason(checked[2] as never)).toContain("which is not part of the material");
    expect(gapReason(checked[3] as never)).toBe("how it works");
    expect(checked[3]?.looked_in).toEqual(["notes.md"]);
  });

  test("the brief is its own step, made first by a role that is not the writer's, and it writes no copy and looks nothing up", () => {
    const step = draftStep("brief");
    expect(DRAFT_STEPS[0]?.id).toBe("brief");
    expect(step.module).toBeNull();
    expect(step.role).not.toBe(draftStep("write").role);
    expect(step.network).toBe(false);
    expect(step.task).toContain("Write no copy.");
    expect(step.task).toContain("Do not fill a gap yourself and do not look anything up");
    // The writer's rule is about what may be said at all; it names no style.
    expect(EXPLAIN_OR_LEAVE_OUT.text).toContain("Never make the explanation up.");
  });
});

describe("the person's own stance is theirs, never a gap (D-60)", () => {
  // Invented words of a person, for the test.
  const OWN = "I think a plan you never start is only a wish with a calendar.";
  const files = [
    { name: "notes.md", text: NOTES, kind: "notes", own: false },
    { name: "mine.md", text: OWN, kind: "verbatim", own: true },
  ];
  const stance = (material: string, quote: string): MaterialClaim => ({
    id: "s1",
    claim: "A plan you never start is only a wish",
    who: "the person",
    status: "stance",
    material,
    quote,
    looked_in: [material],
  });

  test("only verbatim text and a direction the person gave or attached are their own words", () => {
    expect(ownWords("verbatim", null)).toBe(true);
    expect(ownWords("direction", null)).toBe(true);
    expect(ownWords("direction", "person")).toBe(true);
    expect(ownWords("direction", "agent")).toBe(false);
    expect(ownWords("notes", null)).toBe(false);
    expect(ownWords("prior-draft", null)).toBe(false);
  });

  test("a stance found in the person's own words stays a stance, with its passage", () => {
    const [checked] = checkBrief(
      [stance("mine.md", "a plan you never start is only a wish")],
      files,
    );
    expect(checked?.status).toBe("stance");
    expect(checked?.material).toBe("mine.md");
    expect(checked?.why).toBeUndefined();
  });

  test("a stance cited from other material, or misquoted, is a gap; a fact marked gap stays a gap", () => {
    const [notMine] = checkBrief(
      [stance("notes.md", "Dan says to leave the loop entirely")],
      files,
    );
    expect(notMine?.status).toBe("gap");
    expect(notMine?.why).toBe("not_own_words");
    expect(gapReason(notMine as never)).toContain("is not their own words");
    const [misquoted] = checkBrief([stance("mine.md", "a plan is a wish with a deadline")], files);
    expect(misquoted?.status).toBe("gap");
    expect(misquoted?.why).toBe("quote_not_found");
    const fact: MaterialClaim = {
      id: "f1",
      claim: "Half of all plans are never started",
      who: "the person",
      status: "gap",
      missing: "Nothing says who counted.",
      get: "The count.",
      looked_in: ["mine.md"],
    };
    expect(checkBrief([fact], files)[0]?.status).toBe("gap");
  });

  test("a brief may mark a stance; it needs the file and the words", () => {
    const ok = validateBrief(
      brief((doc) => {
        doc["claims"] = [{ ...stance("notes.md", "Dan says to leave the loop entirely") }];
      }),
      { goalId: "goal-1", materialNames: ["notes.md"] },
    );
    expect(ok).toEqual([]);
    const bare = validateBrief(
      brief((doc) => {
        doc["claims"] = [{ id: "s1", claim: "x y z", who: null, status: "stance", looked_in: [] }];
      }),
      { goalId: "goal-1", materialNames: ["notes.md"] },
    );
    expect(bare.join("\n")).toContain("is marked stance and needs material and quote");
    expect(claimsOf({ claims: [stance("mine.md", "x")] })[0]?.status).toBe("stance");
  });
});

describe("reader value: what the review says each paragraph gives the reader", () => {
  const variants: Variant[] = [
    { id: "v1", approach: "a", text: "A title that asks.\n\nDan says leave the loop entirely." },
    { id: "v2", approach: "b", text: "Another title.\n\nJustin stops first, and says why." },
  ];
  const item = (variant: Variant, extra: Record<string, unknown> = {}) => ({
    variant: variant.id,
    paragraphs: [
      { starts: variant.text.split("\n")[0], gain: "yes", note: "names the question" },
      { starts: variant.text.split("\n")[2], gain: "partly", note: "a stance, half explained" },
    ],
    rejected: [],
    ...extra,
  });
  const said = (items: unknown[]): string[] =>
    validateReaderValue({ reader_value: items }, variants);

  test("every variant is gone through, and every paragraph and term named is in the variant as written", () => {
    expect(said(variants.map((v) => item(v)))).toEqual([]);
    expect(said([item(variants[0] as Variant)])).toEqual([
      'reader_value says nothing about variant "v2"',
    ]);
    expect(validateReaderValue({}, variants)).toEqual([
      "reader_value must be a list: one item per variant, saying paragraph by paragraph what the reader gains",
    ]);
    const first = variants[0] as Variant;
    const second = item(variants[1] as Variant);
    expect(
      said([
        item(first, { paragraphs: [{ starts: "A title nobody wrote", gain: "yes", note: "n" }] }),
        second,
      ]),
    ).toEqual([
      'reader_value for variant "v1", paragraphs[0].starts is not in variant "v1" as it is written; copy it exactly',
    ]);
    expect(
      said([
        item(first, { paragraphs: [{ starts: "A title that asks.", gain: "lots", note: "" }] }),
        second,
      ]),
    ).toEqual([
      'reader_value for variant "v1", paragraphs[0].gain must be one of yes, partly, no',
      'reader_value for variant "v1", paragraphs[0] needs a short note',
    ]);
    expect(said([item(first, { rejected: undefined }), second]).join()).toContain(
      "needs rejected: the terms it uses and never explains (empty when there is none)",
    );
    expect(said([item(first, { paragraphs: [] }), second]).join()).toContain(
      "needs paragraphs: every paragraph the reader reads",
    );
  });

  test("a rejected term names the paragraph, the term as written, and whether it is unexplained or explained from nowhere", () => {
    const first = variants[0] as Variant;
    const second = item(variants[1] as Variant);
    const good = item(first, {
      rejected: [
        {
          starts: "Dan says leave",
          term: "leave the loop entirely",
          why: "unexplained",
          note: "the piece never says what leaving the loop is",
        },
      ],
    });
    expect(said([good, second])).toEqual([]);
    expect(readerValueOf({ reader_value: [good, second] })[0]?.rejected).toEqual([
      {
        starts: "Dan says leave",
        term: "leave the loop entirely",
        why: "unexplained",
        note: "the piece never says what leaving the loop is",
      },
    ]);
    const bad = item(first, {
      rejected: [
        { starts: "Dan says leave", term: "lights-out factory", why: "boring", note: "n" },
      ],
    });
    expect(said([bad, second])).toEqual([
      'reader_value for variant "v1", rejected[0].term is not in variant "v1" as it is written; copy it exactly',
      'reader_value for variant "v1", rejected[0].why must be one of unexplained, not_in_material',
    ]);
  });

  test("a review is asked for it only when the round has a brief, and is rejected without it then", () => {
    expect(draftReviewShape({ bars: false, feedback: [], reader: true })).toContain(
      '"reader_value":[{"variant"',
    );
    expect(draftReviewShape({ bars: false, feedback: [] })).not.toContain("reader_value");
    const target = { role: "writer", attempt_id: "run.r1.a1", tree_sha256: "t" };
    const review = {
      schema: "bungo-draft-review/v1",
      reviewed: [target],
      principles: { fit: "yes", notes: "n" },
      goal: { fit: "yes", notes: "n" },
      variants: variants.map((v) => ({ id: v.id, notes: "n" })),
      directions: [1, 2, 3].map((n) => ({ id: `d${n}`, label: `label ${n}`, change: "c" })),
    };
    const expected = { targets: [target], variantIds: ["v1", "v2"], barIds: [] };
    // A round written before there was a brief: its review is read as it is.
    expect(validateDraftReview(review, expected)).toEqual([]);
    expect(validateDraftReview(review, { ...expected, reader: { variants } })).toEqual([
      "reader_value must be a list: one item per variant, saying paragraph by paragraph what the reader gains",
    ]);
    expect(
      validateDraftReview(
        { ...review, reader_value: variants.map((v) => item(v)) },
        { ...expected, reader: { variants } },
      ),
    ).toEqual([]);
  });
});
