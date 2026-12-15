/**
 * The brief: what a round is given before anything is written, and what the
 * review says about it afterwards.
 *
 *   reader card     who reads the piece, what they already know, and what
 *                   they should walk away with. An agent writes it from the
 *                   person's goal and the material. It is never the person's
 *                   words: they see it next to the drafts and correct it by
 *                   saying so.
 *   material check  every fact, claim or term the piece is likely to lean
 *                   on, with the passage of the material that says how it
 *                   works or gives an example, or marked as a gap. The
 *                   person's own stance, stated in their own words in the
 *                   material (a direction they gave, or text of theirs given
 *                   as `verbatim`), is theirs: it is listed as a stance with
 *                   the passage where they say it, and is never a gap
 *                   (D-60). The host looks every cited passage up itself. A
 *                   gap is shown; it is never filled in here, and nothing is
 *                   looked up.
 *   reader value    in the review: paragraph by paragraph, what the reader on
 *                   the card gains, and every term, name or stance the copy
 *                   uses without an explanation that reader can follow.
 *
 * None of this is a gate. The round is written and shown either way.
 *
 * (Not to be confused with `BriefEntry` in feedback.ts, which is an entry of
 * the person's feedback in the short form a packet carries.)
 */
import type { HardRule } from "./compose.ts";
import { abolishedKeys, goalRefProblems, ITEM_ID, MAX_ITEM_ID, tooLong } from "./contracts.ts";
import { schemaProblems } from "./echo.ts";
import type { Variant } from "./draft.ts";
import {
  materialNamed,
  MIN_SOURCE_QUOTE,
  quotedIn,
  quotedInMaterial,
  quoteLength,
  tight,
} from "./feedback.ts";
import { BASE_DRAFT_KIND, DIRECTION_KIND, PRIOR_DRAFT_KIND, VERBATIM_KIND } from "./model.ts";

/**
 * The statuses of a claim in the material check (D-60).
 *   explained  a passage of the material says how it works or gives the example
 *   gap        the material only names it
 *   stance     the person's own stance, view or opinion, in their own words in
 *              material that is theirs (see `ownWords`): theirs to say, never a
 *              gap and never in need of a source
 */
export const CLAIM_STATUSES = ["explained", "gap", "stance"] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** The goal's answers as the person gave them, by question. */
export type GoalAnswers = Readonly<Record<string, string>>;

export const BRIEF_FILE = "brief.json";

/** How much a brief may hold. It is read before the drafts, so it stays short. */
export const BRIEF_BOUNDS = {
  knows: { min: 1, max: 6 },
  takeaways: { min: 1, max: 5 },
  claims: { max: 24 },
} as const;
export const MAX_CARD_LINE = 400;
export const MAX_CLAIM_TEXT = 400;
export const MAX_READER_NOTE = 400;
/**
 * The first words of a paragraph, counted without spaces: fewer than this
 * names no paragraph. Kept low on purpose: a short line of copy is still a
 * paragraph, and a review is not thrown away over how one was named.
 */
export const MIN_PARAGRAPH_START = 2;

export const BRIEF_SHAPE =
  '{"reader":{"who":"<who reads this piece, concretely>","knows":["<one thing they already know>"],"takeaways":["<one concrete thing they should walk away with>"],"basis":"<two or three short sentences: which part of the card is the goal\'s and which is your reading>"},' +
  '"claims":[{"id":"c1","claim":"<a fact, stance or term about the subject the copy is likely to state, in one line; never the goal>","who":"<whose it is in the material (a person, a source, a file), or null; never the goal>","status":"explained|gap|stance",' +
  '"material":"<explained or stance: the material input the passage is in>","quote":"<explained: the words in that file that say how it works or give the example; stance: the words in which the person states their stance; copied exactly>",' +
  '"missing":"<gap only: what the material does not say: how it works, an example, the evidence>","get":"<gap only: what someone would have to go and get>",' +
  '"looked_in":["<the material inputs you looked in>"]}]}';

/**
 * Words that name the goal in a claim's `who`. A claim the brief attributes
 * to the goal is the goal turned into a claim: it is rejected (see
 * `goalClaimProblems`). English and Chinese only; see the limits there.
 */
const GOAL_WORDS = /\bgoals?\b|目標|目标/i;
/** A goal answer shorter than this, without whitespace, is not looked for in a claim: too short to tell a restatement. */
const GOAL_ECHO = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

// ---------------------------------------------------------------------------
// What the brief step hands in
// ---------------------------------------------------------------------------

/** Who the piece is written for, as an agent read it from the goal and the material. */
export interface ReaderCard {
  who: string;
  /** What the reader already knows, so the piece neither explains it again nor skips what they lack. */
  knows: string[];
  /** What the reader should walk away with: concrete, one per line. */
  takeaways: string[];
  /** What in the goal and the material the card rests on. */
  basis: string;
}

/** One stance, claim or term the piece is likely to lean on, as the brief step reports it. */
export interface MaterialClaim {
  id: string;
  claim: string;
  /** Whose stance it is; null when it is nobody's in particular. */
  who: string | null;
  status: ClaimStatus;
  material?: string;
  quote?: string;
  missing?: string;
  get?: string;
  looked_in: string[];
}

export interface BriefDoc {
  schema: "bungo-brief/v1";
  goal_ref: string | null;
  reader: ReaderCard;
  claims: MaterialClaim[];
}

function lineProblems(raw: unknown, at: string, max: number): string[] {
  if (!nonEmpty(raw)) return [`${at} is required`];
  return raw.length > max ? [tooLong(at, raw.length, max, "the brief is short")] : [];
}

function listProblems(
  raw: unknown,
  at: string,
  bounds: { min: number; max: number },
  max: number,
): string[] {
  if (!Array.isArray(raw) || raw.length < bounds.min || raw.length > bounds.max)
    return [
      `${at} must be a list of ${bounds.min} to ${bounds.max} short lines${Array.isArray(raw) ? `; it holds ${raw.length}` : ""}`,
    ];
  return raw.flatMap((item, i) => lineProblems(item, `${at}[${i}]`, max));
}

/**
 * A claim that is the goal. The goal says what the piece should do for its
 * reader; the material check lists what the copy may say about the subject.
 * A goal listed as a claim has no passage in the material, becomes a gap, and
 * is then left out of the piece: the very thing the person asked for is what
 * the writer is told to drop. So such a claim is rejected, and the agent is
 * told why, before anything is written from it.
 *
 * Two signs, both checked by the host:
 *   - `who` names the goal ("the person's goal", "inferred from the goal");
 *   - the claim holds one of the goal's answers word for word (spacing and
 *     case aside), or the claim is part of one.
 *
 * Limits: the first sign reads English ("goal") and Chinese (目標, 目标)
 * only; a `who` that names the person without the word, or the goal in
 * another language, passes. The second catches a copy, not a paraphrase or a
 * translation. Both are backed by the prompt, which says what does not go
 * into the material check.
 */
export function goalClaimProblems(
  claim: Record<string, unknown>,
  at: string,
  goal: GoalAnswers | null,
): string[] {
  const problems: string[] = [];
  const who = claim["who"];
  if (typeof who === "string" && GOAL_WORDS.test(who))
    problems.push(
      `${at}.who is "${who}": a claim attributed to the goal is the goal, not a claim about the subject. ` +
        "The goal is what the piece should do for its reader and is already in the reader card; leave it out of claims. " +
        "List only what the copy may say about the subject, and say whose it is in the material.",
    );
  const text = claim["claim"];
  if (goal !== null && typeof text === "string") {
    const said = tight(text).toLowerCase();
    for (const [key, answer] of Object.entries(goal)) {
      const words = tight(answer).toLowerCase();
      if (words.length < GOAL_ECHO) continue;
      if (said.includes(words) || (said.length >= GOAL_ECHO && words.includes(said))) {
        problems.push(
          `${at}.claim restates the goal's answer "${key}": the goal is the effect on the reader, never a claim needing a source. Leave it out of claims.`,
        );
        break;
      }
    }
  }
  return problems;
}

/**
 * The structure of a brief. Whether a cited passage is really in the
 * material is not decided here: the host looks it up afterwards, and a
 * passage it cannot find turns the claim into a gap (see `checkBrief`).
 */
export function validateBrief(
  raw: unknown,
  expected: {
    goalId: string | null;
    materialNames: readonly string[];
    /** The goal's answers, when the host has them: a claim may not restate one. */
    goal?: GoalAnswers | null;
  },
): string[] {
  if (!isRecord(raw)) return [`${BRIEF_FILE} is not a JSON object`];
  const problems: string[] = [];
  problems.push(...schemaProblems(raw, "bungo-brief/v1"));
  problems.push(...goalRefProblems(raw, expected.goalId));
  const reader = raw["reader"];
  if (!isRecord(reader)) problems.push("reader needs who, knows, takeaways and basis");
  else {
    problems.push(...lineProblems(reader["who"], "reader.who", MAX_CARD_LINE));
    problems.push(
      ...listProblems(reader["knows"], "reader.knows", BRIEF_BOUNDS.knows, MAX_CARD_LINE),
    );
    problems.push(
      ...listProblems(
        reader["takeaways"],
        "reader.takeaways",
        BRIEF_BOUNDS.takeaways,
        MAX_CARD_LINE,
      ),
    );
    problems.push(...lineProblems(reader["basis"], "reader.basis", MAX_CARD_LINE));
  }
  const claims = raw["claims"];
  if (!Array.isArray(claims))
    problems.push("claims must be a list (empty when the piece leans on no stance or term)");
  else if (claims.length > BRIEF_BOUNDS.claims.max)
    problems.push(
      `claims holds ${claims.length}, more than ${BRIEF_BOUNDS.claims.max}; keep to what the piece is likely to use`,
    );
  const known = expected.materialNames.map((name) => ({ name }));
  const ids = new Set<string>();
  for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
    const at = `claims[${i}]`;
    if (!isRecord(claim)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = claim["id"];
    if (typeof id !== "string" || !ITEM_ID.test(id))
      problems.push(
        `${at} needs a short id of lowercase letters, digits and "-", at most ${MAX_ITEM_ID} characters`,
      );
    else if (ids.has(id)) problems.push(`${at}: id "${id}" is used twice`);
    else ids.add(id);
    problems.push(...lineProblems(claim["claim"], `${at}.claim`, MAX_CLAIM_TEXT));
    if (claim["who"] !== null && claim["who"] !== undefined && !nonEmpty(claim["who"]))
      problems.push(`${at}.who is whose stance it is, or null`);
    problems.push(...goalClaimProblems(claim, at, expected.goal ?? null));
    const looked = claim["looked_in"];
    const lookedIn = Array.isArray(looked) ? looked : [];
    if (looked !== undefined && !Array.isArray(looked))
      problems.push(`${at}.looked_in must be a list of material inputs`);
    for (const name of lookedIn) {
      if (typeof name !== "string" || !materialNamed(known, name))
        problems.push(`${at}.looked_in names "${String(name)}", which is not part of the material`);
    }
    if (claim["status"] === "explained") {
      if (!nonEmpty(claim["material"]) || !nonEmpty(claim["quote"]))
        problems.push(
          `${at} is marked explained and needs material and quote: the file and the words in it`,
        );
    } else if (claim["status"] === "stance") {
      if (!nonEmpty(claim["material"]) || !nonEmpty(claim["quote"]))
        problems.push(
          `${at} is marked stance and needs material and quote: the file of the person's own words and the words in which they state it`,
        );
    } else if (claim["status"] === "gap") {
      problems.push(...lineProblems(claim["missing"], `${at}.missing`, MAX_CLAIM_TEXT));
      problems.push(...lineProblems(claim["get"], `${at}.get`, MAX_CLAIM_TEXT));
      if (known.length > 0 && lookedIn.length === 0)
        problems.push(`${at} is a gap and needs looked_in: the material inputs you looked in`);
    } else problems.push(`${at}.status must be explained, gap or stance`);
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

function strings(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : []).filter((item): item is string => typeof item === "string");
}

/** The reader card of a validated brief. */
export function readerOf(raw: unknown): ReaderCard {
  const reader = isRecord(raw) && isRecord(raw["reader"]) ? raw["reader"] : {};
  return {
    who: nonEmpty(reader["who"]) ? reader["who"] : "",
    knows: strings(reader["knows"]),
    takeaways: strings(reader["takeaways"]),
    basis: nonEmpty(reader["basis"]) ? reader["basis"] : "",
  };
}

/** The claims of a validated brief, as the agent reported them. */
export function claimsOf(raw: unknown): MaterialClaim[] {
  const list = isRecord(raw) && Array.isArray(raw["claims"]) ? raw["claims"] : [];
  return list.filter(isRecord).map((claim) => ({
    id: String(claim["id"]),
    claim: String(claim["claim"]),
    who: nonEmpty(claim["who"]) ? claim["who"] : null,
    status:
      claim["status"] === "explained" || claim["status"] === "stance"
        ? claim["status"]
        : ("gap" as const),
    ...(typeof claim["material"] === "string" ? { material: claim["material"] } : {}),
    ...(typeof claim["quote"] === "string" ? { quote: claim["quote"] } : {}),
    ...(typeof claim["missing"] === "string" ? { missing: claim["missing"] } : {}),
    ...(typeof claim["get"] === "string" ? { get: claim["get"] } : {}),
    looked_in: strings(claim["looked_in"]),
  }));
}

// ---------------------------------------------------------------------------
// The host's own check of the passages a brief cites
// ---------------------------------------------------------------------------

/**
 * One claim after the host looked the cited passage up itself.
 *   explained  the passage is in the named material, word for word
 *   gap        nothing in the material explains it; `why` says who found that
 *   stance     the person's own stance: the passage is in material that is the
 *              person's own words, word for word. Kept; never a gap (D-60).
 */
export interface CheckedClaim {
  id: string;
  claim: string;
  who: string | null;
  status: ClaimStatus;
  /**
   *   brief            the brief step found no passage that explains it
   *   quote_not_found  the brief cited a passage that is not in the file it named
   *   unknown_material the brief named a file that is not part of the material
   *   quote_too_short  the cited passage is too short to explain anything
   *   prior_draft      the passage is in an earlier draft of the piece, which is no evidence
   *   base_draft       the passage is in the base draft the piece is rewritten from, which is
   *                    the piece's own starting text and no evidence about the subject
   *   not_own_words    marked as the person's stance, but the passage is in material that is
   *                    not the person's own words (D-60)
   */
  why?:
    | "brief"
    | "quote_not_found"
    | "unknown_material"
    | "quote_too_short"
    | "prior_draft"
    | "base_draft"
    | "not_own_words";
  material?: string;
  quote?: string;
  missing?: string;
  get?: string;
  looked_in: string[];
}

/** A material file as the host checks a brief against it. */
export interface CheckedMaterial {
  name: string;
  text: string;
  kind?: string;
  /** The person's own words (see `ownWords`): a stance may be cited from it. */
  own?: boolean;
}

/**
 * Whether a material file is the person's own words, from which their stance
 * may be cited (D-60): text of theirs attached as `verbatim`, a direction
 * they gave (`bungo direction --decided-by person`), or a direction note
 * attached as a file (`--kind direction`, which names no decider and reads as
 * the person's note, D-58). A direction an agent decided is the agent's: a
 * stance in it is not the person's.
 */
export function ownWords(kind: string, decidedBy: "person" | "agent" | null): boolean {
  if (kind === VERBATIM_KIND) return true;
  return kind === DIRECTION_KIND && decidedBy !== "agent";
}

/**
 * Check every claim the brief calls explained, or the person's stance,
 * against the host's own copy of the material. The agent's word that the
 * material explains something is not enough: a passage the host cannot find
 * in the named file explains nothing, and its claim is a gap like one that
 * never had a passage. A stance is the person's only when the passage is
 * theirs: found word for word in material that is their own words; anything
 * else marked stance is a gap like any claim without a source (D-60).
 */
export function checkBrief(
  claims: readonly MaterialClaim[],
  materials: readonly CheckedMaterial[],
): CheckedClaim[] {
  const named = (name: string): string => materialNamed(materials, name)?.name ?? name;
  return claims.map((claim) => {
    const base = {
      id: claim.id,
      claim: claim.claim,
      who: claim.who,
      looked_in: [...new Set(claim.looked_in.map(named))],
    };
    if (claim.status === "gap") {
      return {
        ...base,
        status: "gap" as const,
        why: "brief" as const,
        ...(claim.missing !== undefined ? { missing: claim.missing } : {}),
        ...(claim.get !== undefined ? { get: claim.get } : {}),
      };
    }
    const cited = {
      ...(claim.material !== undefined ? { material: claim.material } : {}),
      ...(claim.quote !== undefined ? { quote: claim.quote } : {}),
    };
    const file = materialNamed(materials, claim.material ?? "");
    if (!file)
      return { ...base, ...cited, status: "gap" as const, why: "unknown_material" as const };
    // The file is known from here on, so it is named as the host names it.
    const inFile = { ...base, ...cited, material: file.name, status: "gap" as const };
    // An earlier draft of the piece says what someone once wrote, not what is
    // so: a passage in it explains nothing about the subject.
    if (file.kind === PRIOR_DRAFT_KIND) return { ...inFile, why: "prior_draft" as const };
    // The base draft is what the piece says so far, not where its facts come
    // from: a claim it states still needs a passage in the subject material.
    if (file.kind === BASE_DRAFT_KIND) return { ...inFile, why: "base_draft" as const };
    // The person's stance is theirs only in their own words: a stance read
    // out of someone else's text is a claim about the subject like any other.
    if (claim.status === "stance" && file.own !== true)
      return { ...inFile, why: "not_own_words" as const };
    if (quoteLength(claim.quote ?? "") < MIN_SOURCE_QUOTE)
      return { ...inFile, why: "quote_too_short" as const };
    if (!quotedInMaterial(file.text, claim.quote ?? ""))
      return { ...inFile, why: "quote_not_found" as const };
    return {
      ...base,
      ...cited,
      status: claim.status,
      material: file.name,
      looked_in: [...new Set([...base.looked_in, file.name])],
    };
  });
}

/** What a gap is missing, in words a person reads. */
export function gapReason(claim: CheckedClaim): string {
  switch (claim.why) {
    case "quote_not_found":
      return `the passage cited for it is not in ${claim.material ?? "the material"}: "${claim.quote ?? ""}"`;
    case "unknown_material":
      return `the passage cited for it is in "${claim.material ?? ""}", which is not part of the material`;
    case "quote_too_short":
      return `the passage cited for it is too short to explain anything: "${claim.quote ?? ""}"`;
    case "prior_draft":
      return `the passage cited for it is in ${claim.material ?? "an earlier draft"}, an earlier draft of this piece, which is not evidence about the subject`;
    case "base_draft":
      return `the passage cited for it is in ${claim.material ?? "the base draft"}, the base draft this piece is rewritten from, which is the piece's own text and not evidence about the subject`;
    case "not_own_words":
      return `it was given as the person's own stance, but ${claim.material ?? "the file cited"} is not their own words (only a direction they gave and text of theirs attached as ${VERBATIM_KIND} are), so it is a claim that needs a source. When that file is the person's own text, attach it as theirs: bungo story remove-material, then bungo story add-material --kind ${VERBATIM_KIND}`;
    default:
      return claim.missing ?? "the material names it and does not explain it";
  }
}

/** The reader card and the checked claims of one round, as the host holds them. */
export interface RoundBrief {
  reader: ReaderCard;
  claims: CheckedClaim[];
}

/** The same as a packet input: what the writer and the reviewer are handed. */
export interface BriefView extends RoundBrief {
  schema: "bungo-brief-checked/v1";
  round: number;
  note: string;
}

export function briefView(brief: RoundBrief, round: number): BriefView {
  return {
    schema: "bungo-brief-checked/v1",
    round,
    reader: brief.reader,
    claims: brief.claims,
    note:
      "The reader card was written by an agent from the person's goal and the material. It is not the person's words; they see it next to the drafts. " +
      "Every claim marked explained was looked up by the host in its own copy of the material. A gap is something the material names and does not explain; nothing was looked up to fill it. " +
      "A claim marked stance is the person's own stance or opinion, found by the host word for word in their own words (a direction they gave, or their text attached as verbatim): it is theirs to say, needs no source and is never a gap. Facts, numbers, events and what others said still need a source, whoever states them.",
  };
}

/**
 * The rule every writer of a round is given. It is about what may be said at
 * all, not about how it is said: how a piece explains something well is the
 * project's principle skills' to say.
 */
export const EXPLAIN_OR_LEAVE_OUT: HardRule = {
  id: "explain-or-leave-out",
  text:
    "Do not name a stance, a term or someone's position unless the copy also says, concretely, how it works or gives the example, " +
    "and that explanation is in what you were given (the material, and the research when there is one). " +
    "What you were given only names, leave out: that is every gap listed above and anything else you cannot find an explanation for. " +
    "Never make the explanation up. " +
    "The person's own stance is the exception: what they think, listed above as their stance, is theirs to say and needs no source; keep it, in their sense, as theirs. " +
    "It covers their view only: a fact, a number, an event or what someone else said still needs its explanation in what you were given.",
};

// ---------------------------------------------------------------------------
// What the reviewer says about the reader
// ---------------------------------------------------------------------------

export const GAINS = ["yes", "partly", "no"] as const;
export type Gain = (typeof GAINS)[number];

export const TERM_PROBLEMS = ["unexplained", "not_in_material"] as const;
export type TermProblem = (typeof TERM_PROBLEMS)[number];

export const REVIEW_READER_SHAPE =
  '"reader_value":[{"variant":"<variant id>",' +
  '"paragraphs":[{"starts":"<the first words of one paragraph of the copy, copied exactly>","gain":"yes|partly|no","note":"<short: what the reader on the card gains from this paragraph, or what is missing>"}],' +
  '"rejected":[{"starts":"<the first words of the paragraph it is in, copied exactly>","term":"<the term, name or stance, copied exactly>","why":"unexplained|not_in_material","note":"<short>"}]}]';

export interface ReaderValueItem {
  variant: string;
  paragraphs: { starts: string; gain: Gain; note: string }[];
  /** Terms, names and stances the copy uses without an explanation this reader can follow. */
  rejected: { starts: string; term: string; why: TermProblem; note: string }[];
}

/**
 * The part of a draft review that is about the reader: for every variant,
 * paragraph by paragraph, what the reader gains, and the terms the copy uses
 * and never explains. A paragraph and a term have to be in the variant as
 * quoted, so what is printed as the draft's is the draft's.
 */
export function validateReaderValue(
  raw: Record<string, unknown>,
  variants: readonly Variant[],
): string[] {
  const items = raw["reader_value"];
  if (!Array.isArray(items))
    return [
      "reader_value must be a list: one item per variant, saying paragraph by paragraph what the reader gains",
    ];
  const problems: string[] = [];
  for (const item of items) {
    if (isRecord(item) && !variants.some((v) => v.id === item["variant"]))
      problems.push(
        `reader_value on "${String(item["variant"])}", which is not one of the variants`,
      );
  }
  for (const variant of variants) {
    const mine = items.filter((item) => isRecord(item) && item["variant"] === variant.id);
    const hit = mine[0];
    if (!isRecord(hit)) {
      problems.push(`reader_value says nothing about variant "${variant.id}"`);
      continue;
    }
    if (mine.length > 1) problems.push(`reader_value speaks to variant "${variant.id}" twice`);
    const inVariant = (value: unknown, at: string, min: number): string[] => {
      if (!nonEmpty(value)) return [`${at} is required, copied from the variant`];
      if (tight(value).length < min) return [`${at} is too short to name anything in the variant`];
      return quotedIn(variant.text, value)
        ? []
        : [`${at} is not in variant "${variant.id}" as it is written; copy it exactly`];
    };
    const paragraphs = hit["paragraphs"];
    if (!Array.isArray(paragraphs) || paragraphs.length === 0)
      problems.push(
        `reader_value for variant "${variant.id}" needs paragraphs: every paragraph the reader reads`,
      );
    for (const [i, paragraph] of (Array.isArray(paragraphs) ? paragraphs : []).entries()) {
      const at = `reader_value for variant "${variant.id}", paragraphs[${i}]`;
      if (!isRecord(paragraph)) {
        problems.push(`${at} is not an object`);
        continue;
      }
      problems.push(...inVariant(paragraph["starts"], `${at}.starts`, MIN_PARAGRAPH_START));
      if (!(GAINS as readonly unknown[]).includes(paragraph["gain"]))
        problems.push(`${at}.gain must be one of ${GAINS.join(", ")}`);
      if (!nonEmpty(paragraph["note"])) problems.push(`${at} needs a short note`);
      else if (paragraph["note"].length > MAX_READER_NOTE)
        problems.push(tooLong(`${at}.note`, paragraph["note"].length, MAX_READER_NOTE));
    }
    const rejected = hit["rejected"];
    if (!Array.isArray(rejected))
      problems.push(
        `reader_value for variant "${variant.id}" needs rejected: the terms it uses and never explains (empty when there is none)`,
      );
    for (const [i, term] of (Array.isArray(rejected) ? rejected : []).entries()) {
      const at = `reader_value for variant "${variant.id}", rejected[${i}]`;
      if (!isRecord(term)) {
        problems.push(`${at} is not an object`);
        continue;
      }
      problems.push(...inVariant(term["starts"], `${at}.starts`, MIN_PARAGRAPH_START));
      problems.push(...inVariant(term["term"], `${at}.term`, 1));
      if (!(TERM_PROBLEMS as readonly unknown[]).includes(term["why"]))
        problems.push(`${at}.why must be one of ${TERM_PROBLEMS.join(", ")}`);
      if (!nonEmpty(term["note"])) problems.push(`${at} needs a short note`);
      else if (term["note"].length > MAX_READER_NOTE)
        problems.push(tooLong(`${at}.note`, term["note"].length, MAX_READER_NOTE));
    }
  }
  return problems;
}

/** What a review says about the reader; empty for a review that was not asked. */
export function readerValueOf(raw: unknown): ReaderValueItem[] {
  const list = isRecord(raw) && Array.isArray(raw["reader_value"]) ? raw["reader_value"] : [];
  return list.filter(isRecord).map((item) => ({
    variant: String(item["variant"]),
    paragraphs: (Array.isArray(item["paragraphs"]) ? item["paragraphs"] : [])
      .filter(isRecord)
      .map((p) => ({
        starts: String(p["starts"]),
        gain: p["gain"] as Gain,
        note: String(p["note"]),
      })),
    rejected: (Array.isArray(item["rejected"]) ? item["rejected"] : [])
      .filter(isRecord)
      .map((t) => ({
        starts: String(t["starts"]),
        term: String(t["term"]),
        why:
          t["why"] === "not_in_material" ? ("not_in_material" as const) : ("unexplained" as const),
        note: String(t["note"]),
      })),
  }));
}

/** Why a term is rejected, in words a person reads. */
export const TERM_PROBLEM_TEXT: Record<TermProblem, string> = {
  unexplained: "used, never explained",
  not_in_material: "explained, but the explanation is not in the material",
};
