import { describe, expect, test } from "vite-plus/test";
import { validateDraftReview } from "../../src/core/draft.ts";
import {
  buildDraftPacket,
  buildReframePacket,
  draftBounds,
  renderPrompt,
} from "../../src/core/packet.ts";
import { draftStep } from "../../src/core/draft.ts";
import { modulesOff } from "../../src/core/model.ts";
import type { LedgerRecord } from "../../src/core/next.ts";
import {
  NOTHING_REASONS,
  proposalOf,
  REFRAME_SHAPE,
  type ReframeBriefTerm,
  type ReframeRecord,
  reframeBrief,
  reframesInForce,
  validateReframeProposal,
  validateReviewReframe,
  wordsName,
  wordsSha256,
  type WordsPart,
} from "../../src/core/reframe.ts";

const WORDS = "我想要標題更吸引人一點，畫面要溫暖一些，現在讀起來有點平。";
const PARTS: WordsPart[] = [{ part: "words", text: WORDS }];

const SUSPENSE = {
  origin: "bank",
  bank_id: "structure/suspense",
  term_zh: "懸念",
  term_en: "suspense",
  quote: "吸引人一點",
  meaning: "標題先留一個問題，讓人想點進來找答案。",
};
const TONE = {
  origin: "bank",
  bank_id: "visual/color-tone",
  term_zh: "色調",
  term_en: "color tone",
  quote: "畫面要溫暖一些",
  meaning: "封面整體偏暖色，讀起來比較親近。",
};

function proposal(...terms: unknown[]): Record<string, unknown> {
  return { schema: "bungo-reframe/v1", reframe: "terms", terms };
}

describe("what the reframer hands in is checked by the host", () => {
  test("two bank terms with spans in the words pass; the quote kept is the person's own characters", () => {
    const raw = proposal(SUSPENSE, { ...TONE, quote: "畫面要溫暖一些" });
    expect(validateReframeProposal(raw, { parts: PARTS })).toEqual([]);
    const got = proposalOf(raw, PARTS);
    expect(got.kind).toBe("terms");
    if (got.kind !== "terms") return;
    expect(got.terms.map((t) => [t.id, t.quote, t.origin, t.bank_id])).toEqual([
      ["t1", "吸引人一點", "bank", "structure/suspense"],
      ["t2", "畫面要溫暖一些", "bank", "visual/color-tone"],
    ]);
    expect(got.terms[1]?.category).toBe("visual");
    expect(WORDS.slice(got.terms[0]?.span.start, got.terms[0]?.span.end)).toBe("吸引人一點");
  });

  test("a span that is not in the words is rejected, term by term", () => {
    const problems = validateReframeProposal(proposal(SUSPENSE, { ...TONE, quote: "要很溫暖" }), {
      parts: PARTS,
    });
    expect(problems).toEqual([
      "terms[1].quote is not in the person's words, character for character",
    ]);
  });

  test("a bank term under other names is rejected, not taken as new", () => {
    const problems = validateReframeProposal(proposal(SUSPENSE, { ...TONE, term_zh: "色彩調性" }), {
      parts: PARTS,
    });
    expect(problems.join("\n")).toContain('names bank term "visual/color-tone"');
    expect(problems.join("\n")).toContain("copy both names exactly");
    const unknown = validateReframeProposal(
      proposal(SUSPENSE, { ...TONE, bank_id: "visual/glow" }),
      {
        parts: PARTS,
      },
    );
    expect(unknown.join("\n")).toContain(
      'is not a term of the bank; a term outside the bank is origin "new"',
    );
  });

  test("a term outside the bank must be flagged new, in a known category, and may not be a bank term", () => {
    const fresh = {
      origin: "new",
      category: "rhetoric",
      term_zh: "頓呼",
      term_en: "apostrophe",
      quote: "讀起來有點平",
      meaning: "直接對讀者說話，打破平鋪直敘。",
    };
    expect(validateReframeProposal(proposal(SUSPENSE, fresh), { parts: PARTS })).toEqual([]);
    const got = proposalOf(proposal(SUSPENSE, fresh), PARTS);
    expect(got.kind === "terms" && got.terms[1]?.origin).toBe("new");
    expect(got.kind === "terms" && got.terms[1]?.bank_id).toBeUndefined();
    // A bank term passed off as new.
    const passed = validateReframeProposal(
      proposal(SUSPENSE, { ...fresh, term_zh: "色調", term_en: "color tone", category: "visual" }),
      { parts: PARTS },
    );
    expect(passed.join("\n")).toContain('is origin "new" but the bank has "色調 (color tone)"');
    // A new term with no category, or a bank id.
    expect(
      validateReframeProposal(proposal(SUSPENSE, { ...fresh, category: "mood" }), {
        parts: PARTS,
      }).join("\n"),
    ).toContain("category must be one of");
    expect(
      validateReframeProposal(proposal(SUSPENSE, { ...fresh, bank_id: "rhetoric/irony" }), {
        parts: PARTS,
      }).join("\n"),
    ).toContain('is origin "new" and has a bank_id');
    expect(
      validateReframeProposal(proposal(SUSPENSE, { ...fresh, origin: "mine" }), {
        parts: PARTS,
      }).join("\n"),
    ).toContain('origin must be "bank" or "new"');
  });

  test("two to four terms, none twice", () => {
    const one = validateReframeProposal(proposal(SUSPENSE), { parts: PARTS });
    expect(one.join("\n")).toContain("terms holds 1; propose 2 to 4");
    const fresh = (zh: string, en: string): Record<string, unknown> => ({
      origin: "new",
      category: "stance",
      term_zh: zh,
      term_en: en,
      quote: "有點平",
      meaning: "m",
    });
    const five = validateReframeProposal(
      proposal(
        SUSPENSE,
        TONE,
        fresh("甲詞", "alpha"),
        fresh("乙詞", "beta"),
        fresh("丙詞", "gamma"),
      ),
      { parts: PARTS },
    );
    expect(five.join("\n")).toContain("terms holds 5; propose 2 to 4");
    const twice = validateReframeProposal(proposal(SUSPENSE, { ...SUSPENSE, quote: "有點平" }), {
      parts: PARTS,
    });
    expect(twice.join("\n")).toContain('repeats "懸念"');
    expect(validateReframeProposal(proposal(), { parts: PARTS }).join("\n")).toContain(
      "terms holds 0",
    );
  });

  test("a new term's names are kept trimmed", () => {
    const raw = proposal(SUSPENSE, {
      origin: "new",
      category: "rhetoric",
      term_zh: " 頓呼 ",
      term_en: "  apostrophe ",
      quote: "有點平",
      meaning: "m",
    });
    expect(validateReframeProposal(raw, { parts: PARTS })).toEqual([]);
    const got = proposalOf(raw, PARTS);
    expect(got.kind === "terms" && [got.terms[1]?.term_zh, got.terms[1]?.term_en]).toEqual([
      "頓呼",
      "apostrophe",
    ]);
  });

  test("candidates for one span carry a sign that tells them apart", () => {
    const raw = proposal(
      { ...SUSPENSE, sign: "留一個問題不回答" },
      {
        origin: "bank",
        bank_id: "structure/contrast",
        term_zh: "反差",
        term_en: "contrast",
        quote: "吸引人一點",
        meaning: "前後落差讓人停下來。",
        sign: "把兩個相反的東西放在一起",
      },
    );
    expect(validateReframeProposal(raw, { parts: PARTS })).toEqual([]);
    const got = proposalOf(raw, PARTS);
    expect(got.kind === "terms" && got.terms.map((t) => t.sign)).toEqual([
      "留一個問題不回答",
      "把兩個相反的東西放在一起",
    ]);
  });

  test("nothing to reframe: a reason from the list, and no terms", () => {
    for (const reason of NOTHING_REASONS) {
      const raw = { reframe: "none", reason, note: "already says it" };
      expect(validateReframeProposal(raw, { parts: PARTS })).toEqual([]);
      expect(proposalOf(raw, PARTS)).toEqual({ kind: "none", reason, note: "already says it" });
    }
    expect(validateReframeProposal({ reframe: "none" }, { parts: PARTS }).join("\n")).toContain(
      "reason must be one of already_specific, names_a_term, no_evaluative_span",
    );
    expect(
      validateReframeProposal(
        { reframe: "none", reason: "already_specific", terms: [SUSPENSE] },
        {
          parts: PARTS,
        },
      ).join("\n"),
    ).toContain('reframe is "none": leave terms out');
    expect(validateReframeProposal({ reframe: "maybe" }, { parts: PARTS })).toEqual([
      'reframe must be "terms" or "none"',
    ]);
  });

  test("a goal's words are looked up part by part", () => {
    const parts = [
      { part: "audience", text: "剛開始做產品的人" },
      { part: "desired_action", text: "點進來看" },
      { part: "takeaway", text: "要讓人覺得很有感" },
    ];
    const raw = proposal(
      { ...SUSPENSE, quote: "點進來看" },
      {
        origin: "bank",
        bank_id: "rhetoric/synesthesia",
        term_zh: "通感",
        term_en: "synesthesia",
        quote: "很有感",
        meaning: "m",
      },
    );
    expect(validateReframeProposal(raw, { parts })).toEqual([]);
    const got = proposalOf(raw, parts);
    expect(got.kind === "terms" && got.terms.map((t) => t.span.part)).toEqual([
      "desired_action",
      "takeaway",
    ]);
  });
});

function record(over: Partial<ReframeRecord> = {}): ReframeRecord {
  return {
    type: "reframe",
    id: "reframe-1",
    from: { kind: "feel", reaction: "reaction-1", round: 1 },
    words_sha256: wordsSha256({ kind: "feel", reaction: "reaction-1", round: 1 }, PARTS),
    terms: [
      {
        id: "k1",
        term_zh: "色調",
        term_en: "color tone",
        category: "visual",
        meaning: "暖色",
        quote: "畫面要溫暖一些",
        span: { part: "words", start: 0, end: 1 },
        origin: "bank",
        bank_id: "visual/color-tone",
        worded: "proposed",
      },
      {
        id: "k2",
        term_zh: "頓呼",
        term_en: "apostrophe",
        category: "rhetoric",
        meaning: "直接對讀者說話",
        quote: "有點平",
        span: { part: "words", start: 0, end: 1 },
        origin: "new",
        worded: "edited",
        proposed_meaning: "m",
      },
    ],
    proposal: null,
    words: "這兩個留著",
    source: {
      kind: "relayed",
      channel: "relay",
      said_at: "chat",
      words_sha256: "x",
      recorded_by: "bungo-host",
    },
    recorded_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

describe("which confirmed terms a round is given", () => {
  test("a reaction's terms go with the round that answers it; the latest record for the same words counts", () => {
    const first = record();
    const none = record({ id: "reframe-2", terms: [] });
    const current = { reaction: "reaction-1", goal: null, directions: [] };
    expect(reframesInForce([first] as LedgerRecord[], current).map((r) => r.id)).toEqual([
      "reframe-1",
    ]);
    expect(reframesInForce([first, none] as LedgerRecord[], current).map((r) => r.id)).toEqual([
      "reframe-2",
    ]);
    expect(
      reframesInForce([first] as LedgerRecord[], { ...current, reaction: "reaction-2" }),
    ).toEqual([]);
  });

  test("a goal's terms count while its answers are the same; a direction note's while its digest is", () => {
    const goal = record({
      id: "reframe-g",
      from: { kind: "goal", goal: "goal-1", from: "story" },
      words_sha256: "goal-digest",
    });
    const note = record({
      id: "reframe-d",
      from: { kind: "direction", material: "notes", sha256: "file-digest" },
      words_sha256: "file-digest",
    });
    const records = [goal, note] as LedgerRecord[];
    const now = {
      reaction: null,
      goal: { id: "goal-1", sha256: "goal-digest" },
      directions: [{ name: "notes", sha256: "file-digest" }],
    };
    expect(reframesInForce(records, now).map((r) => r.id)).toEqual(["reframe-g", "reframe-d"]);
    expect(
      reframesInForce(records, {
        ...now,
        goal: { id: "goal-1", sha256: "changed" },
        directions: [{ name: "notes", sha256: "edited" }],
      }),
    ).toEqual([]);
  });

  test("a replayed source never makes a record count", () => {
    const replayed = record({
      source: {
        kind: "replay",
        said_at: "old log",
        sha256: "x",
      } as unknown as ReframeRecord["source"],
    });
    expect(
      reframesInForce([replayed] as LedgerRecord[], {
        reaction: "reaction-1",
        goal: null,
        directions: [],
      }),
    ).toEqual([]);
  });

  test("the brief numbers terms across the round and marks pictures and new terms", () => {
    const terms = reframeBrief([record()]);
    expect(terms.map((t) => [t.id, t.picture, t.origin, t.quote])).toEqual([
      ["r1", true, "bank", "畫面要溫暖一些"],
      ["r2", false, "new", "有點平"],
    ]);
  });

  test("the longest bank name at a place is the one said; English names are whole words", () => {
    const leave = { zh: "留白", en: "leaving things unsaid" };
    expect(wordsName("要版面留白", leave)).toBe(false);
    expect(wordsName("要版面留白，內文也要留白", leave)).toBe(true);
    expect(wordsName("剪輯節奏快一點", { zh: "節奏", en: "pacing" })).toBe(false);
    expect(wordsName("節奏再快一點", { zh: "節奏", en: "pacing" })).toBe(true);
    expect(wordsName("視覺層次要清楚", { zh: "層次", en: "layering" })).toBe(false);
    expect(wordsName("more color contrast", { zh: "反差", en: "contrast" })).toBe(false);
    expect(wordsName("more contrast", { zh: "反差", en: "contrast" })).toBe(true);
    expect(wordsName("a stone", { zh: "語氣", en: "tone" })).toBe(false);
    expect(wordsName("the color tone", { zh: "語氣", en: "tone" })).toBe(false);
    expect(wordsName("the Tone is off", { zh: "語氣", en: "tone" })).toBe(true);
    expect(wordsName("light   and shadow", { zh: "光影", en: "light and shadow" })).toBe(true);
  });

  test("a term is added only when the person's words name it", () => {
    expect(wordsName("那就加懸念吧", { zh: "懸念", en: "suspense" })).toBe(true);
    expect(wordsName("add Suspense please", { zh: "懸念", en: "suspense" })).toBe(true);
    expect(wordsName("好啊，都可以", { zh: "懸念", en: "suspense" })).toBe(false);
  });
});

const TERMS: ReframeBriefTerm[] = reframeBrief([record()]);

describe("the reviewer says, per term and variant, answered, partly or not; notes, not a gate", () => {
  const item = (term: string, ...variants: [string, string][]) => ({
    term,
    variants: variants.map(([id, answered]) => ({ id, answered, note: "how it reads" })),
  });

  test("every term and every variant, with a note", () => {
    const raw = {
      reframe: [
        item("r1", ["v1", "answered"], ["v2", "partly"]),
        item("r2", ["v1", "not"], ["v2", "answered"]),
      ],
    };
    expect(validateReviewReframe(raw, { terms: TERMS, variantIds: ["v1", "v2"] })).toEqual([]);
  });

  test("a missing term, a missing variant, a wrong answer and an unknown term are each reported", () => {
    const raw = {
      reframe: [item("r1", ["v1", "yes"]), item("r9", ["v1", "answered"])],
    };
    expect(validateReviewReframe(raw, { terms: TERMS, variantIds: ["v1", "v2"] })).toEqual([
      'reframe on term "r1", variant "v1": answered must be one of answered, partly, not',
      'reframe on term "r1", variant "v2": missing',
      'reframe says nothing about term "r2" (頓呼 (apostrophe))',
      'reframe on "r9", which is not a term the person confirmed',
    ]);
    expect(validateReviewReframe({}, { terms: TERMS, variantIds: ["v1"] })).toEqual([
      "reframe must be a list: one item per term the person confirmed",
    ]);
    expect(validateReviewReframe({}, { terms: [], variantIds: ["v1"] })).toEqual([]);
  });

  test("a draft review is held to it only when the round was given terms", () => {
    expect(
      validateDraftReview({}, { targets: [], variantIds: ["v1"], barIds: [], reframe: TERMS }).join(
        "\n",
      ),
    ).toContain("reframe must be a list");
    expect(
      validateDraftReview({}, { targets: [], variantIds: ["v1"], barIds: [] }).join("\n"),
    ).not.toContain("reframe");
  });
});

describe("the packets", () => {
  const draftPacket = (step: "write" | "review", terms: ReframeBriefTerm[] | null) =>
    buildDraftPacket({
      runId: "r",
      round: 2,
      attempt: 1,
      nonce: "n",
      story: "demo-story",
      step: draftStep(step),
      expectedRevision: 1,
      route: { kind: "claude", model: "m", effort: "e" },
      hardRules: [],
      skills: [],
      goal: {
        id: "goal-1",
        answers: { audience: "a", desired_action: "d", takeaway: "t" },
        recorded_at: "2026-01-01T00:00:00.000Z",
      },
      topic: "t",
      genre: null,
      draft: {
        round: 2,
        step,
        rounds: { used: 1, max: 3 },
        ...draftBounds(),
        modules: modulesOff(),
        material: [],
        ...(terms ? { reframe: { input: "reframe", terms } } : {}),
      },
      inputs: [],
      reviewTargets: [],
      candidateDir: "c",
    }).packet;

  test("the writer is given each term with the person's words, new terms marked, and the picture boundary", () => {
    const prompt = renderPrompt(draftPacket("write", TERMS), draftStep("write").shape);
    expect(prompt).toContain("## How the person wants it to feel, in named terms");
    expect(prompt).toContain("`r1` 色調 (color tone) [畫面美學 (visual aesthetics)]");
    expect(prompt).toContain("their words: > 畫面要溫暖一些");
    expect(prompt).toContain(
      "`r2` 頓呼 (apostrophe) [修辭手法 (rhetorical figures)] — NEW: not in bungo's term bank",
    );
    expect(prompt).toContain(
      "Apply it to what copy controls: cover or thumbnail text, on-screen text, its layout and line breaks, and the image the copy asks for. For anything else keep it as a note for whoever makes the picture, and do not claim the copy achieves it.",
    );
    expect(prompt).toContain("Use each device only as far as its confirmed meaning allows");
    expect(prompt).not.toContain("answered`, `partly` or `not`");
  });

  test("the reviewer is asked for answered, partly or not per term and variant", () => {
    const prompt = renderPrompt(draftPacket("review", TERMS), draftStep("review").shape);
    expect(prompt).toContain("`answered`, `partly` or `not`, with a short note");
    expect(prompt).toContain("nothing is passed or failed");
  });

  test("a round with no confirmed term says nothing of terms", () => {
    const prompt = renderPrompt(draftPacket("write", null), draftStep("write").shape);
    expect(prompt).not.toContain("named terms");
  });

  test("the reframer's prompt: bank first, new flagged, exact span, the person's language, no effect or technique", () => {
    const { packet } = buildReframePacket({
      runId: "r",
      round: 1,
      attempt: 1,
      nonce: "n",
      story: "demo-story",
      expectedRevision: 1,
      route: { kind: "claude", model: "m", effort: "e" },
      skills: [],
      topic: null,
      genre: null,
      reframe: {
        from: "feel",
        source: { kind: "feel", reaction: "x", round: 1 },
        input: "words",
        parts: PARTS,
        bank: "terms",
      },
      inputs: [],
      candidateDir: "c",
    });
    expect(packet.role).toBe("reframer");
    expect(packet.permissions).toMatchObject({ ledger_write: false, subagents: false });
    expect(packet.output.required).toEqual(["reframe.json"]);
    const prompt = renderPrompt(packet, REFRAME_SHAPE);
    expect(prompt).toContain("Try the term bank below first");
    expect(prompt).toContain("only when no bank term fits, and flag it `new`");
    expect(prompt).toContain("quotes the exact span");
    expect(prompt).toContain("Traditional Chinese first, with the English name");
    expect(prompt).toContain("in the language the person wrote in");
    expect(prompt).toContain("Do not complete a thought the person left open");
    expect(prompt).toContain(
      "do not decide what effect the piece should have, do not pick a technique principle",
    );
    expect(prompt).toContain(WORDS);
    expect(prompt).toContain("`visual/color-tone` 色調 (color tone)");
    expect(prompt).toContain("nobody matches them against anything");
  });
});
