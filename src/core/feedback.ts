/**
 * Structured feedback: what a person's reaction to a round comes down to.
 *
 * The person's words are kept exactly as they said them. An extractor, in its
 * own run, then proposes what those words hold, in five fields:
 *
 *   material_reading  how the person reads the source material
 *   rationale         why they decided what they decided
 *   rhetoric          a rhetorical preference, and the condition it is tied to
 *   own_version       the version they had in mind, in their own words
 *   blind_spots       what they say they have not seen or do not know
 *
 * Every proposed entry points at the exact span of the person's words it
 * comes from, and the host checks that the span is really there. A proposal
 * is nothing until a person confirms, edits or deletes it at a terminal. The
 * confirmed entries go into the next round: the writer answers each one, and
 * the reviewer says for each whether the drafts did.
 */
import { abolishedKeys, tooLong } from "./contracts.ts";
import { echoProblems, schemaProblems } from "./echo.ts";
import type { BeforeDraftAbout, ReactionRecord, Variant } from "./draft.ts";
import type { StageId } from "./model.ts";
import { fromPerson, type LedgerRecord, type WordsSource } from "./next.ts";
import type { ContentPick } from "./picks.ts";

export const FEEDBACK_FIELDS = [
  "material_reading",
  "rationale",
  "rhetoric",
  "own_version",
  "blind_spots",
] as const;
export type FeedbackField = (typeof FEEDBACK_FIELDS)[number];

export function isFeedbackField(value: unknown): value is FeedbackField {
  return (FEEDBACK_FIELDS as readonly unknown[]).includes(value);
}

/** What each field is, for the person at the terminal and for the agents. */
export const FIELD_TEXT: Record<FeedbackField, { label: string; means: string; next: string }> = {
  material_reading: {
    label: "how you read the material",
    means:
      "how the person understands the source material: what the piece's conflict or structure is, in their reading",
    next: "Build the piece on this reading of the material. Where you read the material differently, say so in one line; do not swap it for your own reading without saying.",
  },
  rationale: {
    label: "why you decided it",
    means: "why they decided what they decided about the drafts",
    next: "Keep the reason, not only the outcome: a variant that gets the outcome another way has not answered it.",
  },
  rhetoric: {
    label: "rhetoric you want, and what it is tied to",
    means: "a rhetorical preference, together with the condition the person ties it to",
    next: "Use the rhetoric only under its condition.",
  },
  own_version: {
    label: "the version you had in mind",
    means: "the version the person had in mind: their own title or line, word for word",
    next: "This is the person's own line. Treat it as a real candidate: use it, or say in one line what you changed and why.",
  },
  blind_spots: {
    label: "what you have not seen",
    means:
      "what the person says they have not seen or do not know, and which has to be filled in from the sources",
    next: "The person has not seen this. Fill it in from the material, not from your own guess, and do not ask them for it.",
  },
};

export const MAX_ENTRIES = 24;
export const MAX_ENTRY_TEXT = 600;
export const MAX_QUESTION_LENGTH = 200;
export const MAX_FEEDBACK_NOTE = 400;
/**
 * A cited source quote shorter than this, counted without spaces, is not
 * checked: a word or two can be found in any text and proves nothing.
 */
export const MIN_SOURCE_QUOTE = 6;
/** A "line" of a draft shorter than this, counted without spaces, is found in any text and names nothing. */
export const MIN_RHETORIC_LINE = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** A text without any whitespace, for comparing a quote with where it should come from. */
export function tight(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, "");
}

/** True when the quote is in the text, word for word, however either is wrapped or spaced. */
export function quotedIn(text: string, quote: string): boolean {
  const needle = tight(quote);
  return needle !== "" && tight(text).includes(needle);
}

/**
 * True when the quote is in a material file. Besides whitespace, the quote
 * marks a markdown file puts in front of a quoted line are left out on both
 * sides: they are markup, and a quote that runs over two such lines is still
 * the words of the file.
 */
export function quotedInMaterial(text: string, quote: string): boolean {
  return quotedIn(unmarked(text), unmarked(quote));
}

/** A text without the quote marks a markdown file puts in front of a quoted line. */
function unmarked(value: string): string {
  return value.replace(/^[ \t]*(?:>[ \t]?)+/gm, "");
}

/** How many characters of a cited quote are words of the file: no whitespace, no quote marks. */
export function quoteLength(quote: string): number {
  return tight(unmarked(quote)).length;
}

/**
 * Where a quote sits in a text, compared without whitespace so a quote that
 * was re-wrapped is still found. The result is the span in the text as it is,
 * so what is kept is the person's own characters and never the quote as an
 * agent retyped it. Null when it is not there.
 */
export function findSpan(text: string, quote: string): { start: number; end: number } | null {
  const at: number[] = [];
  let flat = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (/\s/.test(ch)) continue;
    at.push(i);
    flat += ch;
  }
  const needle = quote.replace(/\s+/g, "");
  if (needle === "") return null;
  const found = flat.indexOf(needle);
  if (found === -1) return null;
  const first = at[found];
  const last = at[found + needle.length - 1];
  return first === undefined || last === undefined ? null : { start: first, end: last + 1 };
}

// ---------------------------------------------------------------------------
// The records
// ---------------------------------------------------------------------------

/** The condition a rhetorical preference is tied to. It is data, in the person's terms. */
export interface RhetoricAnchor {
  /** The condition, as free text. Empty when the preference has none. */
  description: string;
  /**
   * True when every rhetorical line has to trace to a real quote in the
   * material. The reviewer then names the file and the quote for each line,
   * and the host checks that the quote is there.
   */
  requires_source_quote: boolean;
}

export interface FeedbackEntry {
  /** Short id inside its record: f1, f2, … */
  id: string;
  field: FeedbackField;
  /**
   * What the entry says. For `extracted` it is the extractor's reading that
   * the person kept; for every other origin it is the person's own typing.
   * For `own_version` it is always the person's words.
   */
  text: string;
  /** The exact span of the reaction it comes from. Null when the person typed the entry at the terminal. */
  quote: string | null;
  span?: { start: number; end: number };
  /**
   *   extracted  proposed by the extractor and kept as it is
   *   edited     proposed by the extractor, reworded by the person
   *   answered   the person's answer to the extractor's question for an empty field
   *   added      typed by the person on their own
   */
  origin: "extracted" | "edited" | "answered" | "added";
  /** Rhetoric entries only. */
  anchor?: RhetoricAnchor;
  /** What the extractor proposed, when the person reworded it. */
  proposed?: { text: string; anchor?: RhetoricAnchor };
}

/** The extractor run a record's entries were proposed by, as the host verified and filed it. */
export interface ExtractionRef {
  run_id: string;
  attempt_id: string;
  tree_sha256: string;
  evidence: string;
}

/**
 * What a reaction comes down to, field by field.
 *   confirmed           a person went through the entries at a terminal
 *   unconfirmed-replay  the words were replayed and the entries are the
 *                       extractor's proposal as it stands; nobody confirmed them
 *   disowned            a person said at a terminal that replayed words are
 *                       not theirs; the reaction no longer counts
 *   dropped             a person set the extractor's proposal aside without
 *                       going through it (`bungo feel --run <id> --drop`); the
 *                       reaction counts, as words alone, and no entry is kept
 * The latest record for a reaction is the one that counts.
 */
export interface FeedbackRecord {
  type: "feedback";
  id: string;
  /** "copy" for words about a round; for words said before any round, the stage they were said at. */
  stage: StageId;
  /** The reaction record the entries are taken from. */
  reaction: string;
  /** The draft and the round the words are about. Absent for words said before any round (D-28). */
  draft?: string;
  round?: number;
  /** Set for words said before any round: they claim none, and say where the story was instead (D-28). */
  before_draft?: true;
  about?: BeforeDraftAbout;
  status: "confirmed" | "unconfirmed-replay" | "disowned" | "dropped";
  entries: FeedbackEntry[];
  /** The extractor's question for each field it could not fill, with the person's answer when they gave one. */
  questions: { field: FeedbackField; question: string; answered: boolean }[];
  extraction: ExtractionRef | null;
  /** The unconfirmed record this one takes the place of. */
  confirms?: string;
  /**
   * Relayed: each proposed entry the person kept or reworded, as they were
   * shown it, matched by its text (D-14), with the id it is filed under.
   */
  picked?: (ContentPick & { entry: string })[];
  /** For a drop: the words in which the person said to set the proposal aside, as typed or relayed. */
  words?: string;
  source: WordsSource;
  recorded_at: string;
}

/** The feedback that counts for a reaction: the latest record about it, or null. */
export function feedbackOf(
  story: { records: readonly LedgerRecord[] },
  reactionId: string,
): FeedbackRecord | null {
  const all = story.records.filter(
    (r): r is FeedbackRecord => r.type === "feedback" && r.reaction === reactionId,
  );
  return all[all.length - 1] ?? null;
}

/** True when a person confirmed what this reaction comes down to, at a terminal or through the agent they talk to. */
export function feedbackConfirmed(record: FeedbackRecord | null): boolean {
  return record !== null && record.status === "confirmed" && fromPerson(record.source);
}

/** True when a person said at a terminal that the replayed words of this reaction are not theirs. */
export function disowned(story: { records: readonly LedgerRecord[] }, reactionId: string): boolean {
  return feedbackOf(story, reactionId)?.status === "disowned";
}

/** Replayed reactions nobody has confirmed at a terminal yet, oldest first. */
export function unconfirmedReplays(story: { records: readonly LedgerRecord[] }): ReactionRecord[] {
  return story.records.filter(
    (r): r is ReactionRecord =>
      r.type === "reaction" &&
      r.source.kind === "replay" &&
      !feedbackConfirmed(feedbackOf(story, r.id)) &&
      !disowned(story, r.id),
  );
}

// ---------------------------------------------------------------------------
// What the extractor hands in
// ---------------------------------------------------------------------------

export const EXTRACTION_SHAPE =
  '{"entries":[{"field":"material_reading|rationale|own_version|blind_spots",' +
  '"quote":"<the exact span of the person\'s words this comes from, copied character for character>",' +
  '"text":"<what it says, in one or two plain sentences, in the person\'s language; for own_version: their line itself, word for word>"},' +
  '{"field":"rhetoric","quote":"<the exact span>","text":"<the preference>",' +
  '"anchor":{"description":"<the condition the person ties it to, in their terms; empty when they named none>","requires_source_quote":true}}],' +
  '"questions":[{"field":"<a field you found nothing for>","question":"<one short question the person can answer in a line, or skip>"}]}';

export interface ExtractionDoc {
  schema: "bungo-feedback-extract/v1";
  reaction: string;
  entries: { field: FeedbackField; quote: string; text: string; anchor?: RhetoricAnchor }[];
  questions: { field: FeedbackField; question: string }[];
}

function anchorProblems(raw: unknown, at: string): string[] {
  if (!isRecord(raw))
    return [`${at} is a rhetoric entry and needs anchor: {description, requires_source_quote}`];
  const problems: string[] = [];
  if (typeof raw["description"] !== "string")
    problems.push(`${at}.anchor.description must be text (empty when there is no condition)`);
  if (typeof raw["requires_source_quote"] !== "boolean")
    problems.push(`${at}.anchor.requires_source_quote must be true or false`);
  return problems;
}

/**
 * True when an entry carries no anchor in effect: none at all, or the empty
 * one an agent fills in for every entry because the shape shows the key (a
 * blank description, and no source quote asked for). Such an anchor says
 * nothing, so on an entry that is not about rhetoric it is read as absent.
 * One that says something there is still an error.
 */
function noAnchor(raw: unknown): boolean {
  if (raw === undefined || raw === null) return true;
  if (!isRecord(raw)) return false;
  const description = raw["description"];
  const blank =
    description === undefined || (typeof description === "string" && description.trim() === "");
  const asks = raw["requires_source_quote"];
  return blank && (asks === undefined || asks === false);
}

/**
 * An extraction counts only for the reaction it was given, and an entry only
 * when the span it quotes is really in the person's words. It cannot bring
 * words of its own: a quote that is not there is rejected, and so is a
 * "version the person had in mind" that they did not write.
 */
export function validateExtraction(
  raw: unknown,
  expected: { reactionId: string; words: string },
): string[] {
  if (!isRecord(raw)) return ["feedback.json is not a JSON object"];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-feedback-extract/v1"));
  // The host knows which reaction it handed out; one that names another is refused.
  problems.push(
    ...echoProblems("reaction", raw["reaction"], expected.reactionId, "id", "another reaction"),
  );
  const entries = raw["entries"];
  if (!Array.isArray(entries)) problems.push("entries must be a list (empty when nothing fits)");
  else if (entries.length > MAX_ENTRIES)
    problems.push(
      `entries holds ${entries.length}; at most ${MAX_ENTRIES} entries, a person has to read them all`,
    );
  const filled = new Set<string>();
  const seen = new Set<string>();
  for (const [i, entry] of (Array.isArray(entries) ? entries : []).entries()) {
    const at = `entries[${i}]`;
    if (!isRecord(entry)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const field = entry["field"];
    if (!isFeedbackField(field)) {
      problems.push(`${at}.field must be one of ${FEEDBACK_FIELDS.join(", ")}`);
      continue;
    }
    filled.add(field);
    const quote = entry["quote"];
    if (!nonEmpty(quote)) problems.push(`${at} needs quote: the span of the person's words`);
    else if (findSpan(expected.words, quote) === null)
      problems.push(`${at}.quote is not in the person's words, character for character`);
    const text = entry["text"];
    if (!nonEmpty(text)) problems.push(`${at} needs text`);
    else if (text.length > MAX_ENTRY_TEXT)
      problems.push(tooLong(`${at}.text`, text.length, MAX_ENTRY_TEXT));
    else if (field === "own_version" && findSpan(expected.words, text) === null)
      problems.push(
        `${at}.text is the person's own version and must be their words, character for character; it is not in what they said`,
      );
    if (field === "rhetoric") problems.push(...anchorProblems(entry["anchor"], at));
    else if (!noAnchor(entry["anchor"]))
      problems.push(
        `${at}.anchor belongs to rhetoric entries only; leave it out of a ${field} entry`,
      );
    const key = `${field}\n${nonEmpty(quote) ? tight(quote) : ""}\n${nonEmpty(text) ? tight(text) : ""}`;
    if (seen.has(key)) problems.push(`${at} repeats an earlier entry`);
    seen.add(key);
  }
  const questions = raw["questions"];
  if (!Array.isArray(questions))
    problems.push("questions must be a list (empty when every field has an entry)");
  const asked = new Set<string>();
  for (const [i, item] of (Array.isArray(questions) ? questions : []).entries()) {
    const at = `questions[${i}]`;
    if (!isRecord(item) || !isFeedbackField(item["field"])) {
      problems.push(`${at}.field must be one of ${FEEDBACK_FIELDS.join(", ")}`);
      continue;
    }
    const field = item["field"];
    if (filled.has(field))
      problems.push(
        `${at}: "${field}" has an entry; a question is only for a field you found nothing for`,
      );
    if (asked.has(field)) problems.push(`${at}: one question per field; "${field}" has two`);
    asked.add(field);
    const question = item["question"];
    if (!nonEmpty(question)) problems.push(`${at} needs a question`);
    else if (question.length > MAX_QUESTION_LENGTH)
      problems.push(
        tooLong(
          `${at}.question`,
          question.length,
          MAX_QUESTION_LENGTH,
          "keep it to one short line",
        ),
      );
  }
  if (Array.isArray(entries) && Array.isArray(questions)) {
    for (const field of FEEDBACK_FIELDS) {
      if (!filled.has(field) && !asked.has(field))
        problems.push(`"${field}" has no entry and no question; give one short question for it`);
    }
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

/**
 * The entries and questions of a validated extraction. Each quote is taken
 * again from the person's own words, so what is kept is their characters.
 */
export function extractionOf(
  raw: unknown,
  words: string,
): { entries: FeedbackEntry[]; questions: { field: FeedbackField; question: string }[] } {
  const doc = raw as ExtractionDoc;
  const entries: FeedbackEntry[] = [];
  for (const item of doc.entries) {
    const span = findSpan(words, item.quote);
    if (!span) continue;
    const own = item.field === "own_version" ? findSpan(words, item.text) : null;
    entries.push({
      id: `f${entries.length + 1}`,
      field: item.field,
      text: own ? words.slice(own.start, own.end) : item.text.trim(),
      quote: words.slice(span.start, span.end),
      span,
      origin: "extracted",
      ...(item.field === "rhetoric" && item.anchor
        ? {
            anchor: {
              description: item.anchor.description.trim(),
              requires_source_quote: item.anchor.requires_source_quote,
            },
          }
        : {}),
    });
  }
  return {
    entries,
    questions: doc.questions.map((q) => ({ field: q.field, question: q.question.trim() })),
  };
}

// ---------------------------------------------------------------------------
// What the person types while going through the entries
// ---------------------------------------------------------------------------

/** Read the answer to "keep, edit or delete". Null when it is none of them. */
export function parseEntryAnswer(answer: string): "keep" | "edit" | "delete" | null {
  const typed = answer.trim().toLowerCase();
  if (typed === "y" || typed === "yes" || typed === "k" || typed === "keep") return "keep";
  if (typed === "e" || typed === "edit") return "edit";
  if (typed === "d" || typed === "delete" || typed === "n" || typed === "no") return "delete";
  return null;
}

/**
 * Read an entry the person adds on their own: the field, by its number or
 * its name, then their words. Null when no field is named.
 */
export function parseAddition(answer: string): { field: FeedbackField; words: string } | null {
  const match = /^\s*([A-Za-z_]+|\d+)\s*[:：.)\s]\s*(\S[\s\S]*)$/.exec(answer);
  if (!match) return null;
  const [, head = "", words = ""] = match;
  const field = /^\d+$/.test(head)
    ? FEEDBACK_FIELDS[Number(head) - 1]
    : FEEDBACK_FIELDS.find((f) => f === head.toLowerCase());
  return field !== undefined && words.trim() !== "" ? { field, words } : null;
}

// ---------------------------------------------------------------------------
// What the next round is given
// ---------------------------------------------------------------------------

/** One confirmed entry, as the next round's packet carries it. */
export interface BriefEntry {
  id: string;
  field: FeedbackField;
  text: string;
  /** The person's own words the entry rests on; null when they typed the entry itself. */
  quote: string | null;
  anchor?: RhetoricAnchor;
}

export interface FeedbackBrief {
  schema: "bungo-feedback/v1";
  feedback: string;
  reaction: string;
  /** The round the words are about; absent for words said before any round. */
  round?: number;
  /** "confirmed" by a person at a terminal, or an "unconfirmed-replay". */
  status: FeedbackRecord["status"];
  /** For a replay: where the person said it, as stated by whoever ran the replay. */
  replayed_from?: string;
  entries: BriefEntry[];
  note: string;
}

export function feedbackBrief(record: FeedbackRecord): FeedbackBrief {
  const replay = record.source.kind === "replay" ? record.source : null;
  return {
    schema: "bungo-feedback/v1",
    feedback: record.id,
    reaction: record.reaction,
    ...(record.round !== undefined ? { round: record.round } : {}),
    status: record.status,
    ...(replay ? { replayed_from: replay.said_at } : {}),
    entries: record.entries.map((e) => ({
      id: e.id,
      field: e.field,
      text: e.text,
      quote: e.quote,
      ...(e.anchor ? { anchor: e.anchor } : {}),
    })),
    note:
      record.status === "confirmed"
        ? "The person went through these entries: kept, reworded or added each one. They outrank the reviewer's notes."
        : "These entries were taken by an agent from words that were replayed from a record of what the person said elsewhere. The person has not confirmed them. Work from them, and treat them as a reading of the person's words, not as their confirmation.",
  };
}

/** The entries whose rhetoric has to trace to a quote in the material. */
export function anchoredEntries(entries: readonly BriefEntry[]): BriefEntry[] {
  return entries.filter((e) => e.field === "rhetoric" && e.anchor?.requires_source_quote === true);
}

// ---------------------------------------------------------------------------
// What the reviewer says about the entries
// ---------------------------------------------------------------------------

export const ANSWERED = ["answered", "partly", "not"] as const;
export type Answered = (typeof ANSWERED)[number];

export const REVIEW_FEEDBACK_SHAPE =
  '"feedback":[{"entry":"<entry id>","variants":[{"id":"<variant id>","answered":"answered|partly|not","note":"<short: how this variant answers the entry, or what is missing>"}]}]';

export const REVIEW_RHETORIC_SHAPE =
  '"rhetoric":[{"variant":"<variant id>","line":"<one rhetorical line, copied from the variant exactly as it is written>","entry":"<id of the rhetoric entry it falls under>","status":"traced|rejected","material":"<traced only: the name of the material input the quote is in>","quote":"<traced only: the words in that file the line rests on, copied exactly>","note":"<short>"}]';

export interface ReviewFeedbackItem {
  entry: string;
  variants: { id: string; answered: Answered; note: string }[];
}

export interface ReviewRhetoricLine {
  variant: string;
  line: string;
  entry: string;
  status: "traced" | "rejected";
  material?: string;
  quote?: string;
  note?: string;
}

/**
 * The part of a draft review that is about the person's feedback: for every
 * entry and every variant, whether the variant answered it; and, when a
 * rhetoric entry needs source quotes, every rhetorical line with the quote it
 * rests on or marked as rejected. A line has to be in the variant as quoted,
 * so what is printed as the draft's line is the draft's line.
 */
export function validateReviewFeedback(
  raw: Record<string, unknown>,
  expected: { entries: readonly BriefEntry[]; variants: readonly Variant[] },
): string[] {
  if (expected.entries.length === 0) return [];
  const problems: string[] = [];
  const variantIds = expected.variants.map((v) => v.id);
  const items = raw["feedback"];
  if (!Array.isArray(items))
    problems.push("feedback must be a list: one item per entry of the person's feedback");
  const list = Array.isArray(items) ? items : [];
  for (const entry of expected.entries) {
    const hit = list.find((item) => isRecord(item) && item["entry"] === entry.id);
    if (!isRecord(hit)) {
      problems.push(`feedback says nothing about entry "${entry.id}" of the person's feedback`);
      continue;
    }
    const per = Array.isArray(hit["variants"]) ? hit["variants"] : [];
    if (list.filter((item) => isRecord(item) && item["entry"] === entry.id).length > 1)
      problems.push(`feedback speaks to entry "${entry.id}" more than once`);
    const named = per.map((v) => (isRecord(v) ? String(v["id"]) : ""));
    for (const id of new Set(named)) {
      if (!variantIds.includes(id))
        problems.push(
          `feedback on entry "${entry.id}" names "${id}", which is not one of the variants`,
        );
      else if (named.filter((n) => n === id).length > 1)
        problems.push(`feedback on entry "${entry.id}" speaks to variant "${id}" more than once`);
    }
    for (const id of variantIds) {
      const said = per.find((v) => isRecord(v) && v["id"] === id);
      const at = `feedback on entry "${entry.id}", variant "${id}"`;
      if (!isRecord(said)) {
        problems.push(`${at}: missing`);
        continue;
      }
      if (!(ANSWERED as readonly unknown[]).includes(said["answered"]))
        problems.push(`${at}: answered must be one of ${ANSWERED.join(", ")}`);
      if (!nonEmpty(said["note"])) problems.push(`${at}: needs a short note`);
      else if (said["note"].length > MAX_FEEDBACK_NOTE)
        problems.push(tooLong(`${at}: the note`, said["note"].length, MAX_FEEDBACK_NOTE));
    }
  }
  for (const item of list) {
    if (isRecord(item) && !expected.entries.some((e) => e.id === item["entry"]))
      problems.push(
        `feedback on "${String(item["entry"])}", which is not an entry of the person's feedback`,
      );
  }
  const anchored = anchoredEntries(expected.entries);
  if (anchored.length === 0) return problems;
  const lines = raw["rhetoric"];
  if (!Array.isArray(lines)) {
    problems.push(
      "rhetoric must be a list: every rhetorical line of every variant, traced to a quote in the material or marked rejected (empty when no variant has one)",
    );
    return problems;
  }
  for (const [i, line] of lines.entries()) {
    const at = `rhetoric[${i}]`;
    if (!isRecord(line)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const variant = expected.variants.find((v) => v.id === line["variant"]);
    if (!variant) {
      problems.push(`${at}.variant is not one of the variants`);
      continue;
    }
    if (!nonEmpty(line["line"])) problems.push(`${at} needs line: the rhetorical line as written`);
    else if (tight(line["line"]).length < MIN_RHETORIC_LINE)
      problems.push(`${at}.line is too short to name a line of the variant; give the whole line`);
    else if (!quotedIn(variant.text, line["line"]))
      problems.push(
        `${at}.line is not in variant "${variant.id}" as it is written; copy it exactly`,
      );
    if (!anchored.some((e) => e.id === line["entry"]))
      problems.push(
        `${at}.entry must be a rhetoric entry that needs source quotes (${anchored.map((e) => e.id).join(", ")})`,
      );
    if (line["status"] !== "traced" && line["status"] !== "rejected")
      problems.push(`${at}.status must be traced or rejected`);
    else if (
      line["status"] === "traced" &&
      (!nonEmpty(line["material"]) || !nonEmpty(line["quote"]))
    )
      problems.push(
        `${at} is marked traced and needs material and quote: the file and the words in it`,
      );
  }
  return problems;
}

export function reviewFeedbackOf(raw: unknown): ReviewFeedbackItem[] {
  const list = isRecord(raw) && Array.isArray(raw["feedback"]) ? raw["feedback"] : [];
  return list.filter(isRecord).map((item) => ({
    entry: String(item["entry"]),
    variants: (Array.isArray(item["variants"]) ? item["variants"] : [])
      .filter(isRecord)
      .map((v) => ({
        id: String(v["id"]),
        answered: v["answered"] as Answered,
        note: String(v["note"]),
      })),
  }));
}

export function reviewRhetoricOf(raw: unknown): ReviewRhetoricLine[] {
  const list = isRecord(raw) && Array.isArray(raw["rhetoric"]) ? raw["rhetoric"] : [];
  return list.filter(isRecord).map((line) => ({
    variant: String(line["variant"]),
    line: String(line["line"]),
    entry: String(line["entry"]),
    status: line["status"] === "traced" ? ("traced" as const) : ("rejected" as const),
    ...(typeof line["material"] === "string" ? { material: line["material"] } : {}),
    ...(typeof line["quote"] === "string" ? { quote: line["quote"] } : {}),
    ...(typeof line["note"] === "string" ? { note: line["note"] } : {}),
  }));
}

// ---------------------------------------------------------------------------
// The host's own check of the quotes a reviewer cites
// ---------------------------------------------------------------------------

/**
 * One rhetorical line after the host looked the cited quote up itself.
 *   traced    the quote is in the named material, word for word
 *   rejected  no quote stands behind the line; `why` says who found that
 */
export interface AnchorLine {
  variant: string;
  line: string;
  entry: string;
  status: "traced" | "rejected";
  /**
   *   reviewer         the reviewer found no quote for the line
   *   quote_not_found  the reviewer cited a quote that is not in the file it named
   *   unknown_material the reviewer named a file that is not part of the material
   *   quote_too_short  the cited quote is too short to prove anything
   */
  why?: "reviewer" | "quote_not_found" | "unknown_material" | "quote_too_short";
  material?: string;
  quote?: string;
  note?: string;
}

/** A material file by the name a packet carries it under, with or without the "material/" in front. */
export function materialNamed<T extends { name: string }>(
  materials: readonly T[],
  name: string,
): T | undefined {
  const bare = name.trim().replace(/^(?:packet\/inputs\/)?material\//, "");
  return materials.find((m) => m.name === bare);
}

/**
 * Check every line the reviewer traced against the host's own copy of the
 * material. A reviewer's word that a quote exists is not enough: a quote the
 * host cannot find in the named file is a fabricated quote, and its line is
 * rejected like one that never had a quote.
 */
export function checkAnchors(
  lines: readonly ReviewRhetoricLine[],
  materials: readonly { name: string; text: string }[],
): AnchorLine[] {
  return lines.map((line) => {
    const base = {
      variant: line.variant,
      line: line.line,
      entry: line.entry,
      ...(line.material !== undefined ? { material: line.material } : {}),
      ...(line.quote !== undefined ? { quote: line.quote } : {}),
      ...(line.note !== undefined && line.note !== "" ? { note: line.note } : {}),
    };
    if (line.status !== "traced")
      return { ...base, status: "rejected" as const, why: "reviewer" as const };
    const file = materialNamed(materials, line.material ?? "");
    if (!file) return { ...base, status: "rejected" as const, why: "unknown_material" as const };
    if (quoteLength(line.quote ?? "") < MIN_SOURCE_QUOTE)
      return { ...base, status: "rejected" as const, why: "quote_too_short" as const };
    if (!quotedInMaterial(file.text, line.quote ?? ""))
      return { ...base, status: "rejected" as const, why: "quote_not_found" as const };
    return { ...base, status: "traced" as const, material: file.name };
  });
}

/** Why the host rejected a line, in words a person reads. */
export function anchorReason(line: AnchorLine): string {
  switch (line.why) {
    case "quote_not_found":
      return `the quote the reviewer cited is not in ${line.material ?? "the material"}: "${line.quote ?? ""}"`;
    case "unknown_material":
      return `the reviewer named "${line.material ?? ""}", which is not part of the material`;
    case "quote_too_short":
      return `the quote the reviewer cited is too short to check: "${line.quote ?? ""}"`;
    default:
      return "the reviewer found no quote for it in the material";
  }
}

// ---------------------------------------------------------------------------
// Seeds: how the person read the material of a similar piece
// ---------------------------------------------------------------------------

/** Scripts that are written without spaces between words. */
const UNSPACED = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}";
const UNSPACED_OR_NOT = new RegExp(`[${UNSPACED}]+|[^${UNSPACED}]+`, "gu");
const UNSPACED_FIRST = new RegExp(`^[${UNSPACED}]`, "u");

/**
 * The terms of a topic, for a rule a person can check by eye: words of
 * letters and digits, three characters or longer, in lower case; and, for
 * text written without spaces, every pair of neighbouring characters.
 */
export function topicTerms(topic: string): string[] {
  const terms = new Set<string>();
  for (const run of topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    for (const part of run.match(UNSPACED_OR_NOT) ?? []) {
      if (!UNSPACED_FIRST.test(part)) {
        if (part.length >= 3) terms.add(part);
        continue;
      }
      const chars = part.match(/./gu) ?? [];
      for (let i = 0; i + 1 < chars.length; i++) terms.add(`${chars[i]}${chars[i + 1]}`);
    }
  }
  return [...terms];
}

/** The terms two topics share, in the order of the first. */
export function sharedTerms(a: string, b: string): string[] {
  const other = new Set(topicTerms(b));
  return topicTerms(a).filter((term) => other.has(term));
}

/** A confirmed reading of another story's material, offered to this one. */
export interface Seed {
  story: string;
  topic: string;
  /** Why it is offered: the genre both pieces are written in and the topic terms they share. */
  because: { genre: string; terms: string[] };
  entries: { text: string; quote: string | null }[];
}

/**
 * Whether another story's reading of its material is offered to this one.
 * The rule: both are written in the same genre, and their topics share at
 * least one term. Returns the reason, or null.
 */
export function seedReason(
  mine: { genre: string | null; topic: string | null },
  other: { genre: string | null; topic: string | null },
): Seed["because"] | null {
  if (mine.genre === null || other.genre === null || mine.genre !== other.genre) return null;
  if (mine.topic === null || other.topic === null) return null;
  const terms = sharedTerms(mine.topic, other.topic);
  return terms.length > 0 ? { genre: mine.genre, terms } : null;
}

/** The confirmed `material_reading` entries of a story, latest feedback of each reaction only. */
export function materialReadings(story: {
  records: readonly LedgerRecord[];
}): { text: string; quote: string | null }[] {
  const out: { text: string; quote: string | null }[] = [];
  for (const record of story.records) {
    if (record.type !== "reaction") continue;
    const feedback = feedbackOf(story, record.id);
    if (!feedback || !feedbackConfirmed(feedback)) continue;
    for (const entry of feedback.entries) {
      if (entry.field === "material_reading") out.push({ text: entry.text, quote: entry.quote });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Accumulating: a rationale or a rhetoric preference that comes back
// ---------------------------------------------------------------------------

/** The fields whose confirmed entries are filed in the project's voice log. */
export const ACCUMULATING_FIELDS = ["rationale", "rhetoric"] as const;
export type AccumulatingField = (typeof ACCUMULATING_FIELDS)[number];

export function isAccumulating(field: string): field is AccumulatingField {
  return (ACCUMULATING_FIELDS as readonly string[]).includes(field);
}

/**
 * Kinds that have entries from two or more different reactions. That is all
 * the host can see: whether two entries really say the same thing is judged
 * by an agent's proposal, reviewed by another, and confirmed by the person.
 */
export function kindsToCompare(
  entries: readonly { kind: string; reaction: string }[],
): { kind: AccumulatingField; entries: number; reactions: number }[] {
  return ACCUMULATING_FIELDS.map((kind) => {
    const mine = entries.filter((e) => e.kind === kind);
    return { kind, entries: mine.length, reactions: new Set(mine.map((e) => e.reaction)).size };
  }).filter((k) => k.reactions >= 2);
}
