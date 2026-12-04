/**
 * Reframe: naming a vague feeling in the words of a field.
 *
 * A person often says how a piece should feel in plain, open words ("I want
 * it to grab people", "warmer"). A reframer, in its own run, may propose two
 * to four named terms from literary craft, rhetoric or visual design that say
 * what those words could mean, each tied to the exact span of the person's
 * words it names, with a plain meaning in their language. Or it says there is
 * nothing to reframe, and why. The person keeps, rewords or drops each term;
 * nothing is kept by default. What they confirm is filed next to their words,
 * which are never rewritten, and later write and review steps are given each
 * confirmed term with its span (docs/design/bungo-design.md D-27).
 *
 * The host checks what it can check: that every span is in the person's
 * words, that a bank term is named exactly as the bank names it, that a term
 * outside the bank is flagged `new`, that the count is two to four and that
 * nothing repeats. Whether the words are vague, and which term fits, is the
 * reframer's judgement and the person's call. A reframe never sets a goal's
 * effects and never picks a technique.
 */
import { tooLong } from "./contracts.ts";
import { digestJson, sha256 } from "./digest.ts";
import { schemaProblems } from "./echo.ts";
import { type ExtractionRef, findSpan, MAX_FEEDBACK_NOTE, tight } from "./feedback.ts";
import type { StageId } from "./model.ts";
import type { LedgerRecord, PersonSource } from "./next.ts";
import { fromPerson } from "./next.ts";
import { type ContentPick, normalizeItemText } from "./picks.ts";
import {
  type BankTerm,
  bankTerm,
  TERM_BANK,
  TERM_CATEGORIES,
  termCategory,
  termText,
} from "./terms.ts";

// ---------------------------------------------------------------------------
// Where the words come from
// ---------------------------------------------------------------------------

/** What a reframe reads: a reaction to a round, the goal, or a direction note attached as material. */
export const REFRAME_FROM = ["feel", "goal", "direction"] as const;
export type ReframeFrom = (typeof REFRAME_FROM)[number];

export function isReframeFrom(value: string): value is ReframeFrom {
  return (REFRAME_FROM as readonly string[]).includes(value);
}

/** The words of the record, by part: `words` of a reaction, each answer of a goal, a direction file by its name. */
export interface WordsPart {
  part: string;
  text: string;
}

/** The record the words are read from. The words themselves stay where they are. */
export type ReframeSource =
  /** Words about a round carry its number; words said before any round carry the stage instead (D-28). */
  | { kind: "feel"; reaction: string; round?: number; stage?: StageId }
  | { kind: "goal"; goal: string; from: "story" | "project-default" }
  | { kind: "direction"; material: string; sha256: string };

/** One key per record that words are read from: a later reframe of the same words replaces an earlier one. */
export function sourceKey(source: ReframeSource): string {
  switch (source.kind) {
    case "feel":
      return `feel:${source.reaction}`;
    case "goal":
      return `goal:${source.goal}`;
    case "direction":
      return `direction:${source.material}`;
  }
}

/**
 * The digest of the words a reframe read, as the host records it next to the
 * terms: the reaction's words, the goal's answers as one object, or the
 * direction file's own sha256 as the story lists it.
 */
export function wordsSha256(source: ReframeSource, parts: readonly WordsPart[]): string {
  if (source.kind === "direction") return source.sha256;
  if (source.kind === "feel") return sha256(parts[0]?.text ?? "");
  return digestJson(Object.fromEntries(parts.map((p) => [p.part, p.text])));
}

/** Where a quote is in the words: the first part that holds it, as `findSpan` finds it. */
export function findInParts(
  parts: readonly WordsPart[],
  quote: string,
): { part: string; start: number; end: number } | null {
  for (const part of parts) {
    const span = findSpan(part.text, quote);
    if (span) return { part: part.part, ...span };
  }
  return null;
}

// ---------------------------------------------------------------------------
// What the reframer hands in
// ---------------------------------------------------------------------------

/** Why there is nothing to reframe. The reframer says which. */
export const NOTHING_REASONS = ["already_specific", "names_a_term", "no_evaluative_span"] as const;
export type NothingReason = (typeof NOTHING_REASONS)[number];

export const NOTHING_TEXT: Record<NothingReason, string> = {
  already_specific: "the words already say concretely what they want",
  names_a_term: "the words already name a technique or a term",
  no_evaluative_span: "no part of the words says how the piece should feel or read",
};

/** How many terms a proposal holds when it proposes any. */
export const REFRAME_TERMS = { min: 2, max: 4 } as const;
/** A term's plain meaning, and the sign that tells two candidates apart. */
export const MAX_MEANING = 200;
export const MAX_SIGN = 200;
/** A term's name, in either language. */
export const MAX_TERM_NAME = 40;

export const REFRAME_SHAPE =
  '{"reframe":"terms","terms":[' +
  '{"origin":"bank","bank_id":"<the id of a term in the bank>","term_zh":"<the bank\'s Traditional Chinese term, exactly>","term_en":"<the bank\'s English term, exactly>",' +
  '"quote":"<the exact span of the person\'s words it names, copied character for character>","meaning":"<one plain line: what it would mean here, in the person\'s language>","sign":"<only when the span could be another of your terms: what tells this one apart>"},' +
  '{"origin":"new","category":"<a category id>","term_zh":"<the term in Traditional Chinese>","term_en":"<the English name the field uses>","quote":"<the exact span>","meaning":"<one plain line>"}]}' +
  '  or, when there is nothing to reframe: {"reframe":"none","reason":"already_specific|names_a_term|no_evaluative_span","note":"<one short line>"}';

/** One term the reframer proposed, after the host found its span in the person's words. */
export interface ProposedTerm {
  /** t1, t2, … in the order proposed. */
  id: string;
  term_zh: string;
  term_en: string;
  category: string;
  meaning: string;
  /** The person's own characters, taken from their words at the span the host found. */
  quote: string;
  span: { part: string; start: number; end: number };
  origin: "bank" | "new";
  bank_id?: string;
  sign?: string;
}

export type ReframeProposal =
  | { kind: "none"; reason: NothingReason; note: string }
  | { kind: "terms"; terms: ProposedTerm[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

const HAN = /\p{Script=Han}/u;
const LATIN = /[A-Za-z]/;

/** The bank terms that share a name with this one, in either language. */
function bankNamed(zh: string, en: string): BankTerm[] {
  const z = tight(zh);
  const e = tight(en).toLowerCase();
  return TERM_BANK.filter((t) => tight(t.zh) === z || tight(t.en).toLowerCase() === e);
}

/**
 * A proposal counts only when every term holds: a span the host finds in the
 * person's words; a bank term named exactly as the bank names it; a term
 * outside the bank flagged `new`, in a known category, and not a bank term
 * under another flag; two to four terms, none twice. Or it says there is
 * nothing to reframe, with one of the reasons, and proposes nothing.
 */
export function validateReframeProposal(
  raw: unknown,
  expected: { parts: readonly WordsPart[] },
): string[] {
  if (!isRecord(raw)) return ["reframe.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-reframe/v1"));
  const kind = raw["reframe"];
  if (kind === "none") {
    if (!(NOTHING_REASONS as readonly unknown[]).includes(raw["reason"]))
      problems.push(`reason must be one of ${NOTHING_REASONS.join(", ")} when reframe is "none"`);
    const note = raw["note"];
    if (note !== undefined && typeof note !== "string") problems.push("note must be text");
    else if (typeof note === "string" && note.length > MAX_FEEDBACK_NOTE)
      problems.push(tooLong("note", note.length, MAX_FEEDBACK_NOTE));
    const terms = raw["terms"];
    if (terms !== undefined && !(Array.isArray(terms) && terms.length === 0))
      problems.push('reframe is "none": leave terms out, or give an empty list');
    return problems;
  }
  if (kind !== "terms") return [...problems, 'reframe must be "terms" or "none"'];
  if (raw["reason"] !== undefined)
    problems.push('reason belongs to reframe "none"; leave it out when you propose terms');
  const terms = raw["terms"];
  if (!Array.isArray(terms)) return [...problems, "terms must be a list"];
  if (terms.length < REFRAME_TERMS.min || terms.length > REFRAME_TERMS.max)
    problems.push(
      `terms holds ${terms.length}; propose ${REFRAME_TERMS.min} to ${REFRAME_TERMS.max}, or say "none" with a reason`,
    );
  const names = new Set<string>();
  for (const [i, term] of terms.entries()) {
    const at = `terms[${i}]`;
    if (!isRecord(term)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const zh = term["term_zh"];
    const en = term["term_en"];
    if (!nonEmpty(zh)) problems.push(`${at} needs term_zh: the term in Traditional Chinese`);
    else if (zh.length > MAX_TERM_NAME)
      problems.push(tooLong(`${at}.term_zh`, zh.length, MAX_TERM_NAME));
    else if (!HAN.test(zh)) problems.push(`${at}.term_zh must be the term in Traditional Chinese`);
    if (!nonEmpty(en)) problems.push(`${at} needs term_en: the English name the field uses`);
    else if (en.length > MAX_TERM_NAME)
      problems.push(tooLong(`${at}.term_en`, en.length, MAX_TERM_NAME));
    else if (!LATIN.test(en)) problems.push(`${at}.term_en must be the English name of the term`);
    const origin = term["origin"];
    if (origin === "bank") {
      const id = term["bank_id"];
      const known = typeof id === "string" ? bankTerm(id) : undefined;
      if (!known)
        problems.push(
          `${at}.bank_id "${String(id)}" is not a term of the bank; a term outside the bank is origin "new"`,
        );
      else {
        if (zh !== known.zh || en !== known.en)
          problems.push(
            `${at} names bank term "${known.id}" as "${String(zh)} (${String(en)})"; the bank names it "${termText(known)}": copy both names exactly`,
          );
        if (term["category"] !== undefined && term["category"] !== known.category)
          problems.push(`${at}.category: bank term "${known.id}" is in "${known.category}"`);
      }
    } else if (origin === "new") {
      if (term["bank_id"] !== undefined)
        problems.push(`${at} is origin "new" and has a bank_id; a bank term is origin "bank"`);
      const category = term["category"];
      if (typeof category !== "string" || !termCategory(category))
        problems.push(
          `${at}.category must be one of ${TERM_CATEGORIES.map((c) => c.id).join(", ")}`,
        );
      if (nonEmpty(zh) && nonEmpty(en)) {
        const same = bankNamed(zh, en);
        if (same.length > 0)
          problems.push(
            `${at} is origin "new" but the bank has ${same.map((t) => `"${termText(t)}" (${t.id})`).join(", ")}: name a bank term as origin "bank" with its id`,
          );
      }
    } else problems.push(`${at}.origin must be "bank" or "new"`);
    const quote = term["quote"];
    if (!nonEmpty(quote))
      problems.push(`${at} needs quote: the span of the person's words it names`);
    else if (findInParts(expected.parts, quote) === null)
      problems.push(`${at}.quote is not in the person's words, character for character`);
    const meaning = term["meaning"];
    if (!nonEmpty(meaning)) problems.push(`${at} needs meaning: one plain line`);
    else if (meaning.length > MAX_MEANING)
      problems.push(tooLong(`${at}.meaning`, meaning.length, MAX_MEANING));
    const sign = term["sign"];
    if (sign !== undefined && typeof sign !== "string") problems.push(`${at}.sign must be text`);
    else if (typeof sign === "string" && sign.length > MAX_SIGN)
      problems.push(tooLong(`${at}.sign`, sign.length, MAX_SIGN));
    for (const name of [zh, en, origin === "bank" ? term["bank_id"] : undefined]) {
      if (!nonEmpty(name)) continue;
      const key = tight(name).toLowerCase();
      if (names.has(key)) problems.push(`${at} repeats "${name}", which an earlier term names`);
      names.add(key);
    }
  }
  return problems;
}

/** What a validated proposal says. Each quote is taken again from the person's own words. */
export function proposalOf(raw: unknown, parts: readonly WordsPart[]): ReframeProposal {
  const doc = raw as Record<string, unknown>;
  if (doc["reframe"] === "none")
    return {
      kind: "none",
      reason: doc["reason"] as NothingReason,
      note: typeof doc["note"] === "string" ? doc["note"].trim() : "",
    };
  const terms: ProposedTerm[] = [];
  for (const item of doc["terms"] as Record<string, unknown>[]) {
    const span = findInParts(parts, item["quote"] as string);
    if (!span) continue;
    const text = parts.find((p) => p.part === span.part)?.text ?? "";
    const bank = item["origin"] === "bank" ? bankTerm(item["bank_id"] as string) : undefined;
    const sign = typeof item["sign"] === "string" ? item["sign"].trim() : "";
    terms.push({
      id: `t${terms.length + 1}`,
      term_zh: (item["term_zh"] as string).trim(),
      term_en: (item["term_en"] as string).replace(/\s+/g, " ").trim(),
      category: bank ? bank.category : (item["category"] as string),
      meaning: (item["meaning"] as string).trim(),
      quote: text.slice(span.start, span.end),
      span,
      origin: bank ? "bank" : "new",
      ...(bank ? { bank_id: bank.id } : {}),
      ...(sign !== "" ? { sign } : {}),
    });
  }
  return { kind: "terms", terms };
}

/** The text a term is shown and named by: Traditional Chinese, then English in parentheses. */
export function proposedText(term: { term_zh: string; term_en: string }): string {
  return termText({ zh: term.term_zh, en: term.term_en });
}

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

/** A term the person confirmed. */
export interface ReframeTerm {
  /** k1, k2, … inside its record. */
  id: string;
  term_zh: string;
  term_en: string;
  category: string;
  /** The plain meaning as the person confirmed it: the proposal's, or their own wording. */
  meaning: string;
  /** The person's own characters at the span. */
  quote: string;
  span: { part: string; start: number; end: number };
  /** `new`: not in bungo's term bank; an agent proposed it and the person confirmed it. */
  origin: "bank" | "new";
  bank_id?: string;
  /**
   *   proposed  the reframer's term and meaning, kept as they were
   *   edited    the reframer's term, with the meaning in the person's own words
   *   added     a bank term the person named themselves
   */
  worded: "proposed" | "edited" | "added";
  /** For an edited term: the meaning the reframer proposed. */
  proposed_meaning?: string;
}

/**
 * The terms a person confirmed for one set of their words. It sits next to
 * the words: the reaction, the goal and the direction file are never
 * touched. The latest record for the same words is the one that counts, so
 * one that keeps no term sets earlier terms for those words aside.
 */
export interface ReframeRecord {
  type: "reframe";
  id: string;
  /** Where the words are. */
  from: ReframeSource;
  /** Digest of the words as they were read. */
  words_sha256: string;
  terms: ReframeTerm[];
  /** The reframer run behind the proposal, as the host verified and filed it. */
  proposal: ExtractionRef | null;
  /** Relayed: each proposed term the person kept or reworded, named by its text as it was shown (D-14). */
  picked?: (ContentPick & { term: string })[];
  /** The person's own words with the decision, typed or relayed. */
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/** The latest reframe of the same words a person confirmed, or null. */
export function latestReframe(records: readonly LedgerRecord[], key: string): ReframeRecord | null {
  let found: ReframeRecord | null = null;
  for (const record of records)
    if (record.type === "reframe" && fromPerson(record.source) && sourceKey(record.from) === key)
      found = record;
  return found;
}

/** A bank term named by its text as `bungo reframe terms` lists it: "<zh> (<en>)", whitespace aside. */
export function bankTermByText(text: string): BankTerm | undefined {
  const wanted = normalizeItemText(text);
  return TERM_BANK.find((t) => normalizeItemText(termText(t)) === wanted);
}

/** Where a name stands in a text: every [start, end), Chinese as is, English as whole words in any case. */
function nameAt(text: string, name: string, latin: boolean): [number, number][] {
  const out: [number, number][] = [];
  if (latin) {
    const words = name
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const pattern = new RegExp(`(?<![A-Za-z])${words.join("\\s+")}(?![A-Za-z])`, "gi");
    for (const m of text.matchAll(pattern)) out.push([m.index, m.index + m[0].length]);
    return out;
  }
  const flat = tight(name);
  if (flat === "") return out;
  for (let at = text.indexOf(flat); at !== -1; at = text.indexOf(flat, at + 1))
    out.push([at, at + flat.length]);
  return out;
}

/**
 * True when the person's words name the term: its Chinese, or its English as
 * whole words in any case. Where a longer bank name holds it at the same
 * place, that is the name they said: naming 版面留白 does not name 留白, and
 * "color contrast" does not name "contrast".
 */
export function wordsName(words: string, term: { zh: string; en: string }): boolean {
  const zhText = tight(words);
  const enText = words.normalize("NFC");
  const said = (text: string, name: string, latin: boolean, longer: string[]): boolean => {
    const covers = longer.flatMap((other) => nameAt(text, other, latin));
    return nameAt(text, name, latin).some(
      ([start, end]) => !covers.some(([s, e]) => s <= start && e >= end),
    );
  };
  const longerZh = TERM_BANK.map((t) => tight(t.zh)).filter(
    (zh) => zh !== tight(term.zh) && zh.includes(tight(term.zh)),
  );
  const en = term.en.toLowerCase().replace(/\s+/g, " ").trim();
  const longerEn = TERM_BANK.map((t) => t.en.toLowerCase().replace(/\s+/g, " ").trim()).filter(
    (other) =>
      other !== en &&
      new RegExp(`(^|[^a-z])${en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z])`).test(other),
  );
  return said(zhText, term.zh, false, longerZh) || said(enText, term.en, true, longerEn);
}

// ---------------------------------------------------------------------------
// What a round is given
// ---------------------------------------------------------------------------

/** What the words of a round still are, to tell which reframes are about words that still count. */
export interface CurrentWords {
  /** The reaction the round answers, when there is one. */
  reaction: string | null;
  /** The goal the round is written for, and the digest of its answers. */
  goal: { id: string; sha256: string } | null;
  /** The direction files the round is given, by name, with their sha256. */
  directions: readonly { name: string; sha256: string }[];
}

/**
 * The reframes in force for a round: for each set of words, the latest
 * record a person confirmed, while those words are still what the round is
 * written from. A reaction's terms go with the round that answers it, as its
 * feedback entries do; a goal's while it is the goal and its answers are the
 * same; a direction file's while it is attached with the same digest.
 */
export function reframesInForce(
  records: readonly LedgerRecord[],
  current: CurrentWords,
): ReframeRecord[] {
  const latest = new Map<string, ReframeRecord>();
  for (const record of records)
    if (record.type === "reframe" && fromPerson(record.source))
      latest.set(sourceKey(record.from), record);
  return [...latest.values()].filter((record) => {
    const from = record.from;
    switch (from.kind) {
      case "feel":
        return current.reaction === from.reaction;
      case "goal":
        return current.goal?.id === from.goal && current.goal.sha256 === record.words_sha256;
      case "direction":
        return current.directions.some((d) => d.name === from.material && d.sha256 === from.sha256);
    }
  });
}

/** One confirmed term as a write or review packet carries it. */
export interface ReframeBriefTerm {
  /** r1, r2, … across the round. */
  id: string;
  term_zh: string;
  term_en: string;
  category: string;
  /** True for a term about a picture or the text set on one. */
  picture: boolean;
  meaning: string;
  /** The person's own words the term names. */
  quote: string;
  from: ReframeFrom;
  origin: "bank" | "new";
  bank_id?: string;
  /** The record and the term in it. */
  record: string;
  term: string;
}

export function reframeBrief(records: readonly ReframeRecord[]): ReframeBriefTerm[] {
  const out: ReframeBriefTerm[] = [];
  for (const record of records)
    for (const term of record.terms)
      out.push({
        id: `r${out.length + 1}`,
        term_zh: term.term_zh,
        term_en: term.term_en,
        category: term.category,
        picture: termCategory(term.category)?.picture === true,
        meaning: term.meaning,
        quote: term.quote,
        from: record.from.kind,
        origin: term.origin,
        ...(term.bank_id !== undefined ? { bank_id: term.bank_id } : {}),
        record: record.id,
        term: term.id,
      });
  return out;
}

// ---------------------------------------------------------------------------
// What the reviewer says about the terms
// ---------------------------------------------------------------------------

export const REFRAME_ANSWERS = ["answered", "partly", "not"] as const;
export type ReframeAnswer = (typeof REFRAME_ANSWERS)[number];

export const REVIEW_REFRAME_SHAPE =
  '"reframe":[{"term":"<term id>","variants":[{"id":"<variant id>","answered":"answered|partly|not","note":"<short: how this variant uses the term as its meaning allows, where it overdoes it, or what is missing>"}]}]';

export interface ReviewReframeItem {
  term: string;
  variants: { id: string; answered: ReframeAnswer; note: string }[];
}

/**
 * The part of a draft review about the confirmed terms: for every term and
 * every variant, `answered`, `partly` or `not`, with a short note. Notes, not
 * a gate: nothing is passed or failed.
 */
export function validateReviewReframe(
  raw: Record<string, unknown>,
  expected: { terms: readonly ReframeBriefTerm[]; variantIds: readonly string[] },
): string[] {
  if (expected.terms.length === 0) return [];
  const problems: string[] = [];
  const items = raw["reframe"];
  if (!Array.isArray(items))
    return ["reframe must be a list: one item per term the person confirmed"];
  for (const term of expected.terms) {
    const said = items.filter((item) => isRecord(item) && item["term"] === term.id);
    if (said.length === 0) {
      problems.push(`reframe says nothing about term "${term.id}" (${proposedText(term)})`);
      continue;
    }
    if (said.length > 1) problems.push(`reframe speaks to term "${term.id}" more than once`);
    const per = Array.isArray((said[0] as Record<string, unknown>)["variants"])
      ? ((said[0] as Record<string, unknown>)["variants"] as unknown[])
      : [];
    for (const id of expected.variantIds) {
      const at = `reframe on term "${term.id}", variant "${id}"`;
      const hits = per.filter((v) => isRecord(v) && v["id"] === id);
      const hit = hits[0];
      if (!isRecord(hit)) {
        problems.push(`${at}: missing`);
        continue;
      }
      if (hits.length > 1) problems.push(`${at}: given more than once`);
      if (!(REFRAME_ANSWERS as readonly unknown[]).includes(hit["answered"]))
        problems.push(`${at}: answered must be one of ${REFRAME_ANSWERS.join(", ")}`);
      if (!nonEmpty(hit["note"])) problems.push(`${at}: needs a short note`);
      else if (hit["note"].length > MAX_FEEDBACK_NOTE)
        problems.push(tooLong(`${at}: the note`, hit["note"].length, MAX_FEEDBACK_NOTE));
    }
    for (const v of per)
      if (isRecord(v) && !expected.variantIds.includes(String(v["id"])))
        problems.push(
          `reframe on term "${term.id}" names "${String(v["id"])}", which is not one of the variants`,
        );
  }
  for (const item of items)
    if (isRecord(item) && !expected.terms.some((t) => t.id === item["term"]))
      problems.push(
        `reframe on "${String(item["term"])}", which is not a term the person confirmed`,
      );
  return problems;
}

export function reviewReframeOf(raw: unknown): ReviewReframeItem[] {
  const list = isRecord(raw) && Array.isArray(raw["reframe"]) ? raw["reframe"] : [];
  return list.filter(isRecord).map((item) => ({
    term: String(item["term"]),
    variants: (Array.isArray(item["variants"]) ? item["variants"] : [])
      .filter(isRecord)
      .map((v) => ({
        id: String(v["id"]),
        answered: v["answered"] as ReframeAnswer,
        note: String(v["note"]),
      })),
  }));
}
