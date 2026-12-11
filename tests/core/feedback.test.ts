import { describe, expect, test } from "vite-plus/test";
import { composeFeel, type LayerRules, parseLayer } from "../../src/core/compose.ts";
import {
  draftReviewShape,
  type DraftRecord,
  draftState,
  type ReactionRecord,
  validateDraftReview,
  type Variant,
} from "../../src/core/draft.ts";
import {
  type BriefEntry,
  checkAnchors,
  extractionOf,
  FEEDBACK_FIELDS,
  feedbackBrief,
  type FeedbackRecord,
  findSpan,
  kindsToCompare,
  materialReadings,
  parseAddition,
  parseEntryAnswer,
  quotedIn,
  seedReason,
  sharedTerms,
  topicTerms,
  unconfirmedReplays,
  validateExtraction,
} from "../../src/core/feedback.ts";
import { AXES, ROLES } from "../../src/core/model.ts";
import type { HumanSource, LedgerRecord, ReplaySource } from "../../src/core/next.ts";
import { renderPrompt, type WorkPacket } from "../../src/core/packet.ts";
import {
  pointsSinceUpdate,
  skillsToCheck,
  validatePrinciplesProposal,
  type VoiceLogEntry,
  voiceUpdateProposals,
} from "../../src/core/setup.ts";
import { feedbackFixture } from "../helpers.ts";

const WORDS = feedbackFixture("round1-reaction.txt");
const EXTRACT = JSON.parse(feedbackFixture("round1-extract.json")) as Record<string, unknown>;
const HUMAN: HumanSource = { kind: "human", channel: "tty", recorded_by: "bungo-host" };
const REPLAY: ReplaySource = {
  kind: "replay",
  channel: "file",
  said_at: "a chat",
  file_sha256: "0".repeat(64),
  recorded_by: "bungo-host",
};

const extract = (change: (doc: Record<string, unknown>) => void = () => undefined) => {
  const doc = structuredClone(EXTRACT);
  doc["reaction"] = "reaction-r1-x";
  change(doc);
  return doc;
};
const problems = (doc: unknown, words = WORDS): string[] =>
  validateExtraction(doc, { reactionId: "reaction-r1-x", words });
const entriesOf = (doc: Record<string, unknown>) => doc["entries"] as Record<string, unknown>[];

describe("the span of a person's words an entry comes from", () => {
  test("a quote is found however it was re-wrapped, and what is kept is the person's own characters", () => {
    const words = "First line,\n  second   line. Third.";
    const span = findSpan(words, "line, second line.");
    expect(span).not.toBeNull();
    expect(words.slice(span?.start, span?.end)).toBe("line,\n  second   line.");
    expect(findSpan(words, "second line!")).toBeNull();
    expect(findSpan(words, "   ")).toBeNull();
    expect(quotedIn("現身\n說法 的 內容", "現身說法的內容")).toBe(true);
    expect(quotedIn("現身說法", "現身説法")).toBe(false);
  });

  test("the fixture: every entry of a well-behaved extraction quotes a span of exactly what was said", () => {
    expect(problems(extract())).toEqual([]);
    const { entries, questions } = extractionOf(extract(), WORDS);
    expect(questions).toEqual([]);
    expect(entries.map((e) => `${e.id}:${e.field}`)).toEqual([
      "f1:material_reading",
      "f2:rationale",
      "f3:own_version",
      "f4:rhetoric",
      "f5:blind_spots",
      "f6:own_version",
      "f7:rationale",
    ]);
    for (const entry of entries) {
      expect(WORDS.includes(entry.quote as string)).toBe(true);
      expect(WORDS.slice(entry.span?.start, entry.span?.end)).toBe(entry.quote);
      expect(entry.origin).toBe("extracted");
    }
    // The person's own versions are their words, not a paraphrase.
    expect(entries.filter((e) => e.field === "own_version").map((e) => e.text)).toEqual([
      "所以觀點有何不同？",
      "在 AI 時代，我們到底要不要做自己的軟體工廠。",
    ]);
    // The condition a rhetoric preference is tied to is data, in the person's terms.
    expect(entries[3]?.anchor).toEqual({
      description: "必須基於這些人的現身說法",
      requires_source_quote: true,
    });
  });
});

describe("what an extractor hands in is checked against the words", () => {
  test("a quote that is not in the words, or a version the person never wrote, is rejected", () => {
    expect(
      problems(
        extract((doc) => {
          (entriesOf(doc)[0] as Record<string, unknown>)["quote"] = "兩派人其實都同意";
        }),
      ),
    ).toEqual(["entries[0].quote is not in the person's words, character for character"]);
    expect(
      problems(
        extract((doc) => {
          (entriesOf(doc)[2] as Record<string, unknown>)["text"] = "兩邊到底差在哪？";
        }),
      ).join("\n"),
    ).toContain("entries[2].text is the person's own version and must be their words");
  });

  test("a rhetoric entry carries its condition; other fields carry none; fields are a closed list of five", () => {
    expect(FEEDBACK_FIELDS).toHaveLength(5);
    expect(
      problems(
        extract((doc) => {
          delete (entriesOf(doc)[3] as Record<string, unknown>)["anchor"];
        }),
      ).join("\n"),
    ).toContain("entries[3] is a rhetoric entry and needs anchor");
    // An anchor that says something does not belong on another field.
    for (const anchor of [
      { description: "只能用受訪者的原話", requires_source_quote: false },
      { description: "", requires_source_quote: true },
      "none",
    ]) {
      expect(
        problems(
          extract((doc) => {
            (entriesOf(doc)[0] as Record<string, unknown>)["anchor"] = anchor;
          }),
        ),
      ).toEqual([
        "entries[0].anchor belongs to rhetoric entries only; leave it out of a material_reading entry",
      ]);
    }
    expect(
      problems(
        extract((doc) => {
          (entriesOf(doc)[0] as Record<string, unknown>)["field"] = "tone";
        }),
      ).join("\n"),
    ).toContain("entries[0].field must be one of material_reading, rationale");
    expect(problems({ ...extract(), reaction: "another" }).join("\n")).toContain(
      "the file belongs to another reaction",
    );
    const { reaction: _reaction, schema: _schema, ...unnamed } = extract();
    expect(problems(unnamed)).toEqual([]);
  });

  test("an empty anchor on an entry that is not about rhetoric is no anchor: what a real extractor handed in", () => {
    // The first live run: the agent put the same empty anchor on every entry
    // that is not about rhetoric, and the whole hand-in was rejected for it.
    const EMPTY = { description: "", requires_source_quote: false };
    const handedIn = extract((doc) => {
      for (const entry of entriesOf(doc))
        if (entry["field"] !== "rhetoric") entry["anchor"] = EMPTY;
    });
    expect(entriesOf(handedIn).filter((e) => e["anchor"] === EMPTY)).toHaveLength(6);
    expect(problems(handedIn)).toEqual([]);
    const { entries } = extractionOf(handedIn, WORDS);
    // It is normalised away: only the rhetoric entry carries an anchor.
    expect(entries.map((e) => `${e.field}:${e.anchor === undefined ? "none" : "anchor"}`)).toEqual([
      "material_reading:none",
      "rationale:none",
      "own_version:none",
      "rhetoric:anchor",
      "blind_spots:none",
      "own_version:none",
      "rationale:none",
    ]);
    // Other spellings of "nothing" are read the same way.
    for (const nothing of [null, {}, { description: "  " }, { requires_source_quote: false }]) {
      expect(
        problems(
          extract((doc) => {
            (entriesOf(doc)[0] as Record<string, unknown>)["anchor"] = nothing;
          }),
        ),
      ).toEqual([]);
    }
    // On a rhetoric entry an empty anchor is a real answer: no condition, no source quote.
    const loose = extract((doc) => {
      (entriesOf(doc)[3] as Record<string, unknown>)["anchor"] = EMPTY;
    });
    expect(problems(loose)).toEqual([]);
    expect(extractionOf(loose, WORDS).entries[3]?.anchor).toEqual(EMPTY);
  });

  test("every field that came back empty needs one short question, and a filled field takes none", () => {
    const empty = extract((doc) => {
      doc["entries"] = entriesOf(doc).filter((e) => e["field"] !== "blind_spots");
    });
    expect(problems(empty)).toEqual([
      '"blind_spots" has no entry and no question; give one short question for it',
    ]);
    empty["questions"] = [{ field: "blind_spots", question: "有哪一段你還沒看過？" }];
    expect(problems(empty)).toEqual([]);
    expect(extractionOf(empty, WORDS).questions).toEqual([
      { field: "blind_spots", question: "有哪一段你還沒看過？" },
    ]);
    expect(
      problems({ ...extract(), questions: [{ field: "rationale", question: "Why?" }] }).join("\n"),
    ).toContain('"rationale" has an entry');
    expect(
      problems({ ...empty, questions: [{ field: "blind_spots", question: "x".repeat(201) }] }).join(
        "\n",
      ),
    ).toContain("keep it to one short line");
    expect(problems({ ...extract(), hook_type: "question" }).join("\n")).toContain(
      "fixed copy and hook types are abolished",
    );
  });
});

describe("what the person types while going through the entries", () => {
  test("keep, edit or delete; anything else is not an answer", () => {
    expect(["y", "Yes", "keep"].map(parseEntryAnswer)).toEqual(["keep", "keep", "keep"]);
    expect(["e", "edit"].map(parseEntryAnswer)).toEqual(["edit", "edit"]);
    expect(["d", "n", "delete"].map(parseEntryAnswer)).toEqual(["delete", "delete", "delete"]);
    expect(["", "ok", "maybe"].map(parseEntryAnswer)).toEqual([null, null, null]);
  });

  test("an added entry names its field by number or by name, and the words are kept as typed", () => {
    expect(parseAddition("2 because the contrast is the point")).toEqual({
      field: "rationale",
      words: "because the contrast is the point",
    });
    expect(parseAddition("rhetoric: 要有，但要有出處")).toEqual({
      field: "rhetoric",
      words: "要有，但要有出處",
    });
    expect(parseAddition("5：沒看過訪談原文")).toEqual({
      field: "blind_spots",
      words: "沒看過訪談原文",
    });
    expect(parseAddition("because it reads better")).toBeNull();
    expect(parseAddition("9 nothing")).toBeNull();
  });
});

const VARIANTS: Variant[] = [
  {
    id: "v1",
    approach: "a",
    text: "A title.\nSomeone said: “ship at night”.\nA factory is a tomb.",
  },
  { id: "v2", approach: "b", text: "Another title.\nPlain statement." },
];
const ENTRIES: BriefEntry[] = [
  { id: "f1", field: "rationale", text: "open on the contrast", quote: "open on the contrast" },
  {
    id: "f2",
    field: "rhetoric",
    text: "rhetoric is welcome",
    quote: "rhetoric, if they said it",
    anchor: { description: "only what the speakers said", requires_source_quote: true },
  },
];
const TARGETS = [{ role: "writer" as const, attempt_id: "w.r2.a1", tree_sha256: "t" }];

function review(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    schema: "bungo-draft-review/v1",
    reviewed: TARGETS,
    principles: { fit: "yes", notes: "fine" },
    goal: { fit: "yes", notes: "fine" },
    variants: VARIANTS.map((v) => ({ id: v.id, notes: "reads well" })),
    directions: ["a", "b", "c"].map((id) => ({ id, label: `label ${id}`, change: `change ${id}` })),
    ...extra,
  };
}
const answered = (entries: readonly BriefEntry[] = ENTRIES) =>
  entries.map((e) => ({
    entry: e.id,
    variants: VARIANTS.map((v) => ({ id: v.id, answered: "partly", note: `${v.id} on ${e.id}` })),
  }));
const judge = (doc: unknown, entries: readonly BriefEntry[] = ENTRIES): string[] =>
  validateDraftReview(doc, {
    targets: TARGETS,
    variantIds: VARIANTS.map((v) => v.id),
    barIds: [],
    feedback: { entries, variants: VARIANTS },
  });

describe("the reviewer speaks to every entry of the person's feedback", () => {
  test("for every entry and every variant: answered, partly or not, with a short note", () => {
    const plain = ENTRIES.slice(0, 1);
    expect(judge(review({ feedback: answered(plain) }), plain)).toEqual([]);
    expect(judge(review({}), plain)).toContain(
      "feedback must be a list: one item per entry of the person's feedback",
    );
    const missing = answered(plain);
    missing[0]?.variants.pop();
    expect(judge(review({ feedback: missing }), plain)).toEqual([
      'feedback on entry "f1", variant "v2": missing',
    ]);
    const vague = answered(plain);
    const first = vague[0]?.variants[0] as Record<string, unknown> | undefined;
    if (first) first["answered"] = "yes";
    expect(judge(review({ feedback: vague }), plain).join("\n")).toContain(
      "answered must be one of answered, partly, not",
    );
    // Each entry is spoken to once, for the variants there are and no others.
    const twice = answered(plain);
    twice.push(...answered(plain));
    twice[0]?.variants.push(
      { id: "v2", answered: "not", note: "again" },
      { id: "v9", answered: "not", note: "no such variant" },
    );
    expect(judge(review({ feedback: twice }), plain)).toEqual([
      'feedback speaks to entry "f1" more than once',
      'feedback on entry "f1" speaks to variant "v2" more than once',
      'feedback on entry "f1" names "v9", which is not one of the variants',
    ]);
    // A round that answers no feedback asks for none of this.
    expect(
      validateDraftReview(review({}), { targets: TARGETS, variantIds: ["v1", "v2"], barIds: [] }),
    ).toEqual([]);
  });

  test("with a rhetoric entry tied to the sources, every rhetorical line is traced or rejected, and is quoted as the variant has it", () => {
    expect(judge(review({ feedback: answered() })).join("\n")).toContain("rhetoric must be a list");
    const lines = [
      {
        variant: "v1",
        line: "Someone said: “ship at night”.",
        entry: "f2",
        status: "traced",
        material: "material/talks.md",
        quote: "we ship at night",
      },
      { variant: "v1", line: "A factory is a tomb.", entry: "f2", status: "rejected" },
    ];
    expect(judge(review({ feedback: answered(), rhetoric: lines }))).toEqual([]);
    expect(judge(review({ feedback: answered(), rhetoric: [] }))).toEqual([]);
    expect(
      judge(
        review({
          feedback: answered(),
          rhetoric: [{ ...lines[0], line: "Someone said we ship at dawn." }],
        }),
      ),
    ).toEqual(['rhetoric[0].line is not in variant "v1" as it is written; copy it exactly']);
    expect(
      judge(review({ feedback: answered(), rhetoric: [{ ...lines[0], quote: "" }] })).join("\n"),
    ).toContain("is marked traced and needs material and quote");
    // A letter or two is "in" any variant and names no line.
    expect(
      judge(review({ feedback: answered(), rhetoric: [{ ...lines[1], line: "A" }] })).join("\n"),
    ).toContain("rhetoric[0].line is too short to name a line of the variant");
    expect(
      judge(review({ feedback: answered(), rhetoric: [{ ...lines[1], entry: "f1" }] })).join("\n"),
    ).toContain("must be a rhetoric entry that needs source quotes (f2)");
    // The shape a reviewer is shown grows with what the round has to answer.
    expect(draftReviewShape({ bars: false, feedback: [] })).not.toContain('"feedback"');
    expect(draftReviewShape({ bars: true, feedback: ENTRIES.slice(0, 1) })).toContain('"bars"');
    expect(draftReviewShape({ bars: false, feedback: ENTRIES.slice(0, 1) })).not.toContain(
      '"rhetoric"',
    );
    const full = draftReviewShape({ bars: false, feedback: ENTRIES });
    expect(full).toContain('"feedback":[{"entry"');
    expect(full).toContain('"rhetoric":[{"variant"');
    expect(full.endsWith("]}")).toBe(true);
  });
});

describe("the host looks every cited quote up itself", () => {
  const materials = [{ name: "talks.md", text: "> We ship at night,\n> because the checks run." }];
  const line = (extra: Record<string, unknown>) => ({
    variant: "v1",
    line: "a line",
    entry: "f2",
    status: "traced" as const,
    ...extra,
  });

  test("a quote that is in the named file, however it is wrapped, is traced", () => {
    expect(
      checkAnchors(
        [line({ material: "material/talks.md", quote: "ship at night, because the checks run" })],
        materials,
      ),
    ).toMatchObject([{ status: "traced", material: "talks.md" }]);
  });

  test("a quote that is not there is a made-up quote, and its line is rejected like one that never had any", () => {
    const checked = checkAnchors(
      [
        line({ material: "talks.md", quote: "we never ship at night" }),
        line({ material: "interview.md", quote: "We ship at night" }),
        line({ material: "talks.md", quote: "ship" }),
        { variant: "v1", line: "another", entry: "f2", status: "rejected" as const },
      ],
      materials,
    );
    expect(checked.map((c) => `${c.status}:${c.why}`)).toEqual([
      "rejected:quote_not_found",
      "rejected:unknown_material",
      "rejected:quote_too_short",
      "rejected:reviewer",
    ]);
    // Quote marks are markup, not words: they do not pad a quote up to the length that counts.
    expect(
      checkAnchors([line({ material: "talks.md", quote: "> > > > > e" })], materials),
    ).toMatchObject([{ status: "rejected", why: "quote_too_short" }]);
  });
});

function draftRecord(round: number): DraftRecord {
  return {
    type: "draft",
    id: `draft-r${round}`,
    stage: "copy",
    round,
    runs: [],
    goal: { id: "g", sha256: "s", from: "story" },
    genre: null,
    modules: {
      research: false,
      outline: false,
      fact_check: false,
      fill: false,
      rewrite: false,
      series: false,
    },
    variants: ["v1", "v2"],
    recorded_at: `2026-01-0${round}T00:00:00.000Z`,
  };
}
function reaction(round: number, source: HumanSource | ReplaySource): ReactionRecord {
  return {
    type: "reaction",
    id: `reaction-r${round}`,
    stage: "copy",
    draft: `draft-r${round}`,
    round,
    words: "It drags.",
    direction: { from: "none" },
    source,
    recorded_at: `2026-01-0${round}T01:00:00.000Z`,
  };
}
function feedback(
  round: number,
  status: FeedbackRecord["status"],
  source: HumanSource | ReplaySource,
): FeedbackRecord {
  return {
    type: "feedback",
    id: `feedback-r${round}-${status}`,
    stage: "copy",
    reaction: `reaction-r${round}`,
    draft: `draft-r${round}`,
    round,
    status,
    entries: [
      {
        id: "f1",
        field: "material_reading",
        text: "two camps",
        quote: "drags",
        origin: "extracted",
      },
    ],
    questions: [],
    extraction: null,
    source,
    recorded_at: `2026-01-0${round}T02:00:00.000Z`,
  };
}

describe("a replay moves the loop on and confirms nothing", () => {
  test("a replayed reaction lets the next round be written; an acceptance still needs a person", () => {
    const records: LedgerRecord[] = [draftRecord(1), reaction(1, REPLAY)];
    expect(draftState({ records }, 3).next).toBe("draft");
    expect(unconfirmedReplays({ records })).toHaveLength(1);
    // What an agent took from the replay is on record as unconfirmed, and stays that.
    records.push(feedback(1, "unconfirmed-replay", REPLAY));
    expect(unconfirmedReplays({ records })).toHaveLength(1);
    expect(materialReadings({ records })).toEqual([]);
    expect(feedbackBrief(records[2] as FeedbackRecord)).toMatchObject({
      status: "unconfirmed-replay",
      replayed_from: "a chat",
    });
    // A person confirming at a terminal settles it.
    records.push(feedback(1, "confirmed", HUMAN));
    expect(unconfirmedReplays({ records })).toEqual([]);
    expect(materialReadings({ records })).toEqual([{ text: "two camps", quote: "drags" }]);
  });

  test("a person can say the replayed words are not theirs: the round waits for them again", () => {
    const records: LedgerRecord[] = [draftRecord(1), reaction(1, REPLAY)];
    records.push({ ...feedback(1, "disowned", HUMAN), entries: [] });
    expect(draftState({ records }, 3)).toMatchObject({ next: "feel", reaction: null });
    expect(unconfirmedReplays({ records })).toEqual([]);
  });
});

describe("seeds: a confirmed reading of the material, offered where genre and topic overlap", () => {
  test("topic terms are words of three letters or more, and pairs of characters where no spaces are written", () => {
    expect(topicTerms("One habit of a solo AI builder")).toEqual([
      "one",
      "habit",
      "solo",
      "builder",
    ]);
    expect(topicTerms("軟體工廠 vs Claude")).toEqual(["軟體", "體工", "工廠", "claude"]);
    expect(sharedTerms("AI 時代的軟體工廠", "要不要做自己的軟體工廠")).toEqual([
      "的軟",
      "軟體",
      "體工",
      "工廠",
    ]);
  });

  test("offered only for the same genre and a shared topic term; the reason is given", () => {
    const mine = { genre: "explainer", topic: "A habit for shipping a solo product" };
    expect(seedReason(mine, { genre: "explainer", topic: "One habit, one solo product" })).toEqual({
      genre: "explainer",
      terms: ["habit", "solo", "product"],
    });
    expect(seedReason(mine, { genre: "fiction", topic: "One habit, one solo product" })).toBeNull();
    expect(seedReason(mine, { genre: "explainer", topic: "Tax law in 1920" })).toBeNull();
    expect(seedReason({ ...mine, genre: null }, { genre: null, topic: mine.topic })).toBeNull();
  });
});

function logEntry(id: string, kind: VoiceLogEntry["kind"], reaction: string): VoiceLogEntry {
  return {
    id,
    kind,
    direction: "plainer",
    words: "say it plainly",
    origin: { run_id: "r", reaction },
    confirmation: "y",
    source: HUMAN,
    recorded_at: "2026-01-01T00:00:00.000Z",
  };
}

describe("accumulating: a rationale or a rhetoric preference that comes back", () => {
  const log = [
    logEntry("vl-1", "rationale", "reaction-a"),
    logEntry("vl-2", "rationale", "reaction-a"),
    logEntry("vl-3", "rationale", "reaction-b"),
    logEntry("vl-4", "rhetoric", "reaction-b"),
    logEntry("vl-5", "reaction", "reaction-b"),
  ];

  test("the host only counts kinds said in two or more reactions; it never decides that two entries mean the same", () => {
    const points = pointsSinceUpdate(log, []);
    expect(points.map((e) => e.id)).toEqual(["vl-1", "vl-2", "vl-3", "vl-4"]);
    expect(
      kindsToCompare(points.map((e) => ({ kind: e.kind, reaction: e.origin.reaction ?? "" }))),
    ).toEqual([{ kind: "rationale", entries: 3, reactions: 2 }]);
    // Points feed a principles update, never the voice update.
    expect(voiceUpdateProposals(log, null, 1)).toEqual([]);
  });

  test("an edit may say a point came back only when it names that kind from two different reactions", () => {
    const expected = {
      skills: [{ id: "house/fact-floor", tree_sha256: "t", texts: ["# Floor\n"] }],
      entryIds: log.map((e) => e.id),
      points: log
        .filter((e) => e.kind !== "reaction")
        .map((e) => ({ id: e.id, kind: e.kind, reaction: e.origin.reaction ?? "" })),
    };
    const edit = (because: string[], recurs: unknown) => ({
      schema: "bungo-principles-proposal/v1",
      edits: [
        {
          id: "e1",
          skill: "house/fact-floor",
          change: "add",
          text: "Say it plainly.",
          because,
          recurs,
          note: "said twice",
        },
      ],
    });
    expect(validatePrinciplesProposal(edit(["vl-1", "vl-3"], "rationale"), expected)).toEqual([]);
    expect(
      validatePrinciplesProposal(edit(["vl-1", "vl-2"], "rationale"), expected).join("\n"),
    ).toContain("rationale entries from at least two different reactions");
    expect(
      validatePrinciplesProposal(edit(["vl-3", "vl-4"], "rhetoric"), expected).join("\n"),
    ).toContain("rhetoric entries from at least two different reactions");
    expect(
      validatePrinciplesProposal(edit(["vl-1", "vl-3"], "tone"), expected).join("\n"),
    ).toContain("recurs must be rationale or rhetoric");
    // An edit that claims no recurrence is judged as before.
    expect(validatePrinciplesProposal(edit(["vl-5"], undefined), expected)).toEqual([]);
  });
});

const layer = (extra: Record<string, unknown>): LayerRules =>
  parseLayer({ schema: "bungo-layer/v1", layer: "shared", id: "shared", ...extra }, "shared.json");

describe("the extractor is a role like any other: routed by the project, never by bungo", () => {
  test("its route is extractor or feel.extractor; without one there is none, and a placeholder routes nothing", () => {
    expect(ROLES).toContain("extractor");
    expect(composeFeel([layer({})]).route).toBeUndefined();
    const route = { kind: "claude", model: "the-projects-choice", effort: "low" };
    expect(composeFeel([layer({ routing: { extractor: route } })]).route).toMatchObject(route);
    expect(
      composeFeel([
        layer({ routing: { extractor: route, "feel.extractor": { ...route, effort: "high" } } }),
      ]).route,
    ).toMatchObject({ effort: "high" });
    const placeholder = composeFeel([
      layer({ routing: { "feel.extractor": { kind: "", model: "", effort: "" } } }),
    ]);
    expect(placeholder.route).toBeUndefined();
    expect(placeholder.route_placeholder).toBe('"feel.extractor" in shared:shared');
    expect(() => layer({ routing: { "feel.writer": route } })).toThrow(
      /has two roles, "extractor" and "reframer"/,
    );
    // A writer's route is not the extractor's.
    expect(composeFeel([layer({ routing: { writer: route } })]).route).toBeUndefined();
  });

  test("it writes no copy: of the skills composed for every role it is given the persona only", () => {
    expect(AXES).toContain("persona");
    const composed = composeFeel([
      layer({
        skills: { principles: ["p/floor"], style: ["p/voice"], persona: ["p/friend"] },
        genres: { talk: { skills: { persona: ["p/host"], principles: ["p/talk"] } } },
        genre: "talk",
        stages: { copy: { roles: { reviewer: { skills: { persona: ["p/critic"] } } } } },
      }),
    ]);
    expect(composed.skills.map((s) => `${s.axis}:${s.id}`)).toEqual([
      "persona:p/friend",
      "persona:p/host",
    ]);
  });

  test("a persona is not compared with the voice: it is about talking to the person, not about the copy", () => {
    expect(
      skillsToCheck(
        {
          "p/voice": { axis: "style", tree_sha256: "a" },
          "p/floor": { axis: "principles", tree_sha256: "b" },
          "p/route": { axis: "route", tree_sha256: "c" },
          "p/friend": { axis: "persona", tree_sha256: "d" },
        },
        "p/voice",
      ).map((s) => s.id),
    ).toEqual(["p/floor", "p/route"]);
  });
});

describe("what the packets say about feedback", () => {
  const base: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { run_id: "r", round: 2, attempt: 1, nonce: "n", attempt_id: "r.r2.a1" },
    story: "s",
    stage: "copy",
    role: "writer",
    task: "Write.",
    expected_revision: 3,
    route: { kind: "claude", model: "m", effort: "high" },
    skills: [],
    hard_rules: [],
    goal: null,
    inputs: [],
    inputs_sha256: "i",
    review_targets: [],
    permissions: {
      write_root: "c",
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: { dir: "c", result: "result.json", required: ["variants.json"], optional: [] },
    gates: [],
  };
  const draft = (step: "write" | "review", status: FeedbackRecord["status"]) => ({
    round: 2,
    step,
    rounds: { used: 2, max: 3 },
    variants: { min: 2, max: 3 },
    directions: { min: 3, max: 4 },
    modules: {
      research: false,
      outline: false,
      fact_check: false,
      fill: false,
      rewrite: false,
      series: false,
    },
    material: [],
    feedback: {
      input: "feedback",
      status,
      ...(status === "confirmed" ? {} : { replayed_from: "a chat" }),
      entries: ENTRIES,
    },
  });

  test("the writer is told to answer each entry, and that rhetoric without a source quote is rejected", () => {
    const prompt = renderPrompt({ ...base, draft: draft("write", "confirmed") }, "{}");
    expect(prompt).toContain("## What the person's feedback comes down to: answer each of these");
    expect(prompt).toContain("- `f1` [why you decided it] open on the contrast");
    expect(prompt).toContain(
      "- `f2` [rhetoric you want, and what it is tied to] rhetoric is welcome",
    );
    expect(prompt).toContain("  tied to this condition: only what the speakers said");
    expect(prompt).toContain("needs a source quote");
    expect(prompt).toContain("Every variant answers every entry.");
    expect(prompt).toContain("A rhetorical line with no such quote is rejected");
    expect(prompt).toContain("The person went through these entries and kept");
  });

  test("the reviewer is told to speak to each entry and to cite the quote behind every rhetorical line", () => {
    const prompt = renderPrompt(
      { ...base, role: "reviewer", draft: draft("review", "unconfirmed-replay") },
      "{}",
    );
    expect(prompt).toContain("## The person's feedback, entry by entry");
    expect(prompt).toContain("`answered`, `partly` or `not`");
    expect(prompt).toContain("`f2` needs a source quote");
    expect(prompt).toContain("a quote it cannot find there counts as made up");
    // A replay is named as one to every agent that reads it.
    expect(prompt).toContain("replayed from a record of what the person said elsewhere (a chat)");
    expect(prompt).toContain("The person has not confirmed them");
  });
});
