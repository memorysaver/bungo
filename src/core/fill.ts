/**
 * The fill step: what bungo does about a gap, when a project switches the
 * `fill` module on.
 *
 *   fill     an agent goes to the original sources for the gaps the brief
 *            found, saves the text of each source as it retrieved it, and
 *            records the passages that explain a gap: the exact words, the
 *            source's address, where in the source they are, and the day they
 *            were fetched. A gap it cannot fill comes back as unfilled, with
 *            the reason. It writes no copy.
 *   check    the host looks every passage up in the saved copy of its source.
 *            A passage that is not there is rejected, and a gap left with no
 *            passage stays a gap. The host does not open the sources itself.
 *   attach   the host writes the passages that held into one material file of
 *            the kind `fetched`, with where each came from, and attaches it
 *            to the story.
 *   recheck  another role, in a run of its own, says for each gap that got
 *            passages whether the material now explains it, and quotes the
 *            words; the host looks that quote up as it does for a brief.
 *
 * None of it is a gate and none of it asks the person anything. A gap that
 * stays a gap is listed, and the writer leaves it out.
 */
import { type CheckedClaim, checkBrief, gapReason, type MaterialClaim } from "./brief.ts";
import { abolishedKeys, ITEM_ID, MAX_ITEM_ID, tooLong } from "./contracts.ts";
import { findSpan, materialNamed, MIN_SOURCE_QUOTE, quoteLength, tight } from "./feedback.ts";

export const FILL_FILE = "fill.json";
export const RECHECK_FILE = "recheck.json";

/** How much one fetch may hand in. */
export const FILL_BOUNDS = {
  sources: { max: 24 },
  /** Passages for one gap. */
  passages: { max: 4 },
  /** Characters of one passage. */
  quote: { max: 4000 },
} as const;
export const MAX_FILL_NOTE = 600;
export const MAX_SOURCE_TITLE = 300;

/** The names a saved copy of a source may have in the candidate dir: flat files, no folders. */
export function snapshotNames(): string[] {
  return Array.from({ length: FILL_BOUNDS.sources.max }, (_unused, i) => `source-${i + 1}.txt`);
}

/**
 * What a source is, as far as checking goes: something read, or something
 * played. A passage of a recording has to say when it starts.
 */
export const SOURCE_KINDS = ["page", "recording"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/**
 * Why the agent could not fill a gap.
 *   not_found      the source, or the passage in it, could not be found
 *   no_access      it is there and could not be read: a paywall, a login, a block
 *   no_transcript  a recording with no captions or transcript that could be got
 *   editorial      the gap is a decision about the piece, not a fact a source holds
 *   other          anything else; the note says what
 */
export const UNFILLED_REASONS = [
  "not_found",
  "no_access",
  "no_transcript",
  "editorial",
  "other",
] as const;
export type UnfilledReason = (typeof UNFILLED_REASONS)[number];

export const FILL_SHAPE =
  '{"schema":"bungo-fill/v1",' +
  '"sources":[{"id":"s1","url":"<the address of the original source>","title":"<its title>","kind":"page|recording","retrieved_at":"<YYYY-MM-DD: the day you fetched it>","snapshot":"source-1.txt"}],' +
  '"gaps":[{"id":"<gap id>","status":"filled","passages":[{"source":"s1","quote":"<the exact words of the source, copied from the saved file>","where":"<a recording: the time the passage starts at, like 3:31; a page: where on it>"}]},' +
  '{"id":"<gap id>","status":"unfilled","why":"not_found|no_access|no_transcript|editorial|other","note":"<short: what you tried, or whose decision it is>"}]}';

export const RECHECK_SHAPE =
  '{"schema":"bungo-recheck/v1","claims":[{"id":"<gap id>","status":"explained|gap",' +
  '"material":"<explained only: the material input the passage is in>","quote":"<explained only: the words in that file that say how it works or give the example, copied exactly>",' +
  '"missing":"<gap only: what the material still does not say>","get":"<gap only: what someone would still have to go and get>"}]}';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A time in a recording: 3:31, 03:31 or 1:02:03. */
const TIMESTAMP = /(?:^|[^\d:])\d{1,3}:\d{2}(?::\d{2})?(?![\d:])/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** True for an address a person can open: http or https, with a host. */
export function isSourceUrl(value: unknown): value is string {
  if (typeof value !== "string" || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== "";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// What the fill step is asked, and what it hands in
// ---------------------------------------------------------------------------

/** One gap as the fill step is given it. */
export interface FillGap {
  id: string;
  claim: string;
  who: string | null;
  /** What the material does not say. */
  missing: string;
  /** What the brief said someone would have to go and get; null when it said nothing. */
  get: string | null;
}

/** The gaps of a checked brief, in its order, as the fill step is given them. */
export function gapsToFill(claims: readonly CheckedClaim[]): FillGap[] {
  return claims
    .filter((claim) => claim.status === "gap")
    .map((claim) => ({
      id: claim.id,
      claim: claim.claim,
      who: claim.who,
      missing: gapReason(claim),
      get: claim.get !== undefined && claim.get !== "" ? claim.get : null,
    }));
}

/**
 * The structure of what a fetch hands in. Whether a passage is really in the
 * saved copy of its source is not decided here: the host looks it up
 * afterwards, passage by passage (see `checkFill`).
 */
export function validateFill(
  raw: unknown,
  expected: { gapIds: readonly string[]; present: readonly string[] },
): string[] {
  if (!isRecord(raw)) return [`${FILL_FILE} is not a JSON object`];
  const problems: string[] = [];
  if (raw["schema"] !== "bungo-fill/v1") problems.push('schema must be "bungo-fill/v1"');
  const allowed = snapshotNames();
  const sources = raw["sources"];
  if (!Array.isArray(sources))
    problems.push("sources must be a list (empty when nothing could be fetched)");
  else if (sources.length > FILL_BOUNDS.sources.max)
    problems.push(`sources holds ${sources.length}, more than ${FILL_BOUNDS.sources.max}`);
  const kinds = new Map<string, unknown>();
  const snapshots = new Set<string>();
  for (const [i, source] of (Array.isArray(sources) ? sources : []).entries()) {
    const at = `sources[${i}]`;
    if (!isRecord(source)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = source["id"];
    if (typeof id !== "string" || !ITEM_ID.test(id))
      problems.push(
        `${at} needs a short id of lowercase letters, digits and "-", at most ${MAX_ITEM_ID} characters`,
      );
    else if (kinds.has(id)) problems.push(`${at}: id "${id}" is used twice`);
    else kinds.set(id, source["kind"]);
    if (!isSourceUrl(source["url"]))
      problems.push(`${at} needs url: the http(s) address of the original source`);
    if (!nonEmpty(source["title"])) problems.push(`${at} needs the title of the source`);
    else if (source["title"].length > MAX_SOURCE_TITLE)
      problems.push(tooLong(`${at}.title`, source["title"].length, MAX_SOURCE_TITLE));
    if (!(SOURCE_KINDS as readonly unknown[]).includes(source["kind"]))
      problems.push(`${at}.kind must be one of ${SOURCE_KINDS.join(", ")}`);
    if (!isDay(source["retrieved_at"]))
      problems.push(`${at} needs retrieved_at: the day it was fetched, as YYYY-MM-DD`);
    const snapshot = source["snapshot"];
    if (typeof snapshot !== "string" || !allowed.includes(snapshot))
      problems.push(
        `${at} needs snapshot: the file the text of the source was saved to, named source-1.txt to source-${FILL_BOUNDS.sources.max}.txt`,
      );
    else if (!expected.present.includes(snapshot))
      problems.push(`${at} names ${snapshot}, which was not handed in`);
    else if (snapshots.has(snapshot))
      problems.push(`${at}: ${snapshot} is named by two sources; save each source to its own file`);
    else snapshots.add(snapshot);
  }
  const gaps = raw["gaps"];
  if (!Array.isArray(gaps)) problems.push("gaps must be a list: one item per gap you were given");
  const answered = new Set<string>();
  for (const [i, gap] of (Array.isArray(gaps) ? gaps : []).entries()) {
    const at = `gaps[${i}]`;
    if (!isRecord(gap)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = gap["id"];
    if (typeof id !== "string" || !expected.gapIds.includes(id)) {
      problems.push(`${at}: "${String(id)}" is not one of the gaps you were given`);
      continue;
    }
    if (answered.has(id)) problems.push(`${at}: gap "${id}" is answered twice`);
    answered.add(id);
    if (gap["status"] === "filled") {
      const passages = gap["passages"];
      if (!Array.isArray(passages) || passages.length === 0) {
        problems.push(
          `${at} ("${id}") is marked filled and carries no passage; a gap with nothing fetched is unfilled`,
        );
        continue;
      }
      if (passages.length > FILL_BOUNDS.passages.max)
        problems.push(
          `${at} ("${id}") holds ${passages.length} passages, more than ${FILL_BOUNDS.passages.max}`,
        );
      for (const [j, passage] of passages.entries()) {
        const where = `${at}.passages[${j}]`;
        if (!isRecord(passage)) {
          problems.push(`${where} is not an object`);
          continue;
        }
        const source = passage["source"];
        if (typeof source !== "string" || !kinds.has(source))
          problems.push(
            `${where} needs source: the id of one of the sources, so the passage has an address`,
          );
        if (!nonEmpty(passage["quote"]))
          problems.push(`${where} needs quote: the exact words of the source`);
        else if (passage["quote"].length > FILL_BOUNDS.quote.max)
          problems.push(tooLong(`${where}.quote`, passage["quote"].length, FILL_BOUNDS.quote.max));
        if (!nonEmpty(passage["where"]))
          problems.push(`${where} needs where: the place in the source the passage is at`);
        else if (passage["where"].length > MAX_FILL_NOTE)
          problems.push(tooLong(`${where}.where`, passage["where"].length, MAX_FILL_NOTE));
        else if (
          typeof source === "string" &&
          kinds.get(source) === "recording" &&
          !TIMESTAMP.test(passage["where"])
        )
          problems.push(
            `${where}: a passage of a recording needs the time it starts at in where, like 3:31`,
          );
      }
    } else if (gap["status"] === "unfilled") {
      if (!(UNFILLED_REASONS as readonly unknown[]).includes(gap["why"]))
        problems.push(`${at} ("${id}").why must be one of ${UNFILLED_REASONS.join(", ")}`);
      if (!nonEmpty(gap["note"]))
        problems.push(`${at} ("${id}") needs a note: what you tried, or whose decision it is`);
      else if (gap["note"].length > MAX_FILL_NOTE)
        problems.push(tooLong(`${at} ("${id}").note`, gap["note"].length, MAX_FILL_NOTE));
    } else problems.push(`${at} ("${id}").status must be filled or unfilled`);
  }
  for (const id of expected.gapIds) {
    if (!answered.has(id))
      problems.push(`gap "${id}" is not answered; say filled or unfilled for every gap`);
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

// ---------------------------------------------------------------------------
// The host's own check of the passages a fetch hands in
// ---------------------------------------------------------------------------

/** A source as the host recorded it: what the agent said, and the digest of the copy it saved. */
export interface FetchedSource {
  id: string;
  url: string;
  title: string;
  kind: SourceKind;
  /** The day the agent says it fetched the source. */
  retrieved_at: string;
  /** The file in the fetch's candidate dir that holds the text of the source as it was retrieved. */
  snapshot: string;
  snapshot_sha256: string;
}

/** A passage the host found in the saved copy of its source. */
export interface FetchedPassage {
  source: FetchedSource;
  /** The words as the saved copy has them, not as the agent retyped them. */
  quote: string;
  where: string;
}

/**
 *   quote_not_in_saved_copy  the words are not in the copy of the source the agent saved
 *   quote_too_short          too short to be found in one place or to explain anything
 */
export type PassageProblem = "quote_not_in_saved_copy" | "quote_too_short";

export interface RejectedPassage {
  url: string;
  snapshot: string;
  quote: string;
  why: PassageProblem;
}

/**
 * Why a gap is still a gap after the fill step. The agent's own reasons, and
 * three the host adds:
 *   rejected       every passage handed in for it was rejected by the host
 *   not_attempted  it was past the number of gaps one fetch is given
 *   no_result      no fetch handed in anything the host could use
 */
export type UnfilledWhy = UnfilledReason | "rejected" | "not_attempted" | "no_result";

/** What became of one gap in the fill step. */
export interface FillOutcome {
  id: string;
  claim: string;
  who: string | null;
  status: "filled" | "unfilled";
  /** The passages that held. */
  passages: FetchedPassage[];
  /** Passages the host rejected. */
  rejected: RejectedPassage[];
  why?: UnfilledWhy;
  note?: string;
}

function sourcesOf(
  raw: unknown,
  snapshots: readonly { name: string; sha256: string }[],
): FetchedSource[] {
  const list = isRecord(raw) && Array.isArray(raw["sources"]) ? raw["sources"] : [];
  return list.filter(isRecord).map((source) => ({
    id: String(source["id"]),
    url: String(source["url"]),
    title: String(source["title"]).trim(),
    kind: source["kind"] === "recording" ? ("recording" as const) : ("page" as const),
    retrieved_at: String(source["retrieved_at"]),
    snapshot: String(source["snapshot"]),
    snapshot_sha256: snapshots.find((s) => s.name === source["snapshot"])?.sha256 ?? "",
  }));
}

/**
 * Check a validated fetch against the copies of the sources it saved. An
 * agent's word that a source says something is not enough: a passage the
 * host cannot find in the saved copy is rejected, and a gap left with no
 * passage is a gap, whatever the agent called it.
 */
export function checkFill(
  raw: unknown,
  snapshots: readonly { name: string; text: string; sha256: string }[],
  gaps: readonly FillGap[],
): FillOutcome[] {
  const sources = sourcesOf(raw, snapshots);
  const answers = isRecord(raw) && Array.isArray(raw["gaps"]) ? raw["gaps"].filter(isRecord) : [];
  return gaps.map((gap) => {
    const base = { id: gap.id, claim: gap.claim, who: gap.who };
    const answer = answers.find((a) => a["id"] === gap.id);
    if (!answer)
      return {
        ...base,
        status: "unfilled" as const,
        passages: [],
        rejected: [],
        why: "no_result" as const,
      };
    if (answer["status"] !== "filled") {
      const why = (UNFILLED_REASONS as readonly unknown[]).includes(answer["why"])
        ? (answer["why"] as UnfilledReason)
        : ("other" as const);
      return {
        ...base,
        status: "unfilled" as const,
        passages: [],
        rejected: [],
        why,
        ...(nonEmpty(answer["note"]) ? { note: answer["note"].trim() } : {}),
      };
    }
    const passages: FetchedPassage[] = [];
    const rejected: RejectedPassage[] = [];
    const seen = new Set<string>();
    for (const passage of (Array.isArray(answer["passages"]) ? answer["passages"] : []).filter(
      isRecord,
    )) {
      const source = sources.find((s) => s.id === passage["source"]);
      const quote = typeof passage["quote"] === "string" ? passage["quote"] : "";
      if (!source) continue;
      const refuse = (why: PassageProblem): void => {
        rejected.push({ url: source.url, snapshot: source.snapshot, quote: quote.trim(), why });
      };
      if (quoteLength(quote) < MIN_SOURCE_QUOTE) {
        refuse("quote_too_short");
        continue;
      }
      const saved = snapshots.find((s) => s.name === source.snapshot);
      const span = saved ? findSpan(saved.text, quote) : null;
      if (!saved || !span) {
        refuse("quote_not_in_saved_copy");
        continue;
      }
      const words = saved.text.slice(span.start, span.end);
      const key = `${source.id}\0${tight(words)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      passages.push({ source, quote: words, where: String(passage["where"]).trim() });
    }
    return passages.length > 0
      ? { ...base, status: "filled" as const, passages, rejected }
      : { ...base, status: "unfilled" as const, passages, rejected, why: "rejected" as const };
  });
}

/** The outcome of a gap nobody fetched for, with the host's reason. */
export function unfetched(
  gap: FillGap,
  why: "not_attempted" | "no_result",
  note: string,
): FillOutcome {
  return {
    id: gap.id,
    claim: gap.claim,
    who: gap.who,
    status: "unfilled",
    passages: [],
    rejected: [],
    why,
    note,
  };
}

/** Why a gap was not filled, in words a person reads. */
export const UNFILLED_TEXT: Record<UnfilledWhy, string> = {
  not_found: "not found",
  no_access: "could not be read (a paywall, a login or a block)",
  no_transcript: "a recording with no transcript",
  editorial: "a decision about the piece, not something a source holds",
  other: "not filled",
  rejected: "every passage handed in for it was rejected",
  not_attempted: "not attempted",
  no_result: "no usable result",
};

/** Why a passage was rejected, in words a person reads. */
export const PASSAGE_PROBLEM_TEXT: Record<PassageProblem, string> = {
  quote_not_in_saved_copy: "the words are not in the copy of the source the agent saved",
  quote_too_short: "too short to be found in one place",
};

/** The file name the fetched passages of a round are attached under. */
export function fetchedName(round: number): string {
  return `fetched-r${round}.md`;
}

/**
 * The material file the host writes from the passages that held: one section
 * per gap, each passage with its source, where in it, the day it was fetched
 * and the saved copy it was found in. The passage itself is a quoted block,
 * so a later step can cite it and the host can look the citation up. Returns
 * null when no passage held: then there is nothing to attach.
 */
export function renderFetched(
  about: { story: string; round: number; run_id: string },
  outcomes: readonly FillOutcome[],
): string | null {
  const filled = outcomes.filter((o) => o.status === "filled" && o.passages.length > 0);
  if (filled.length === 0) return null;
  const lines = [
    `# Fetched material: story ${about.story}, draft round ${about.round}`,
    "",
    "An agent fetched these passages from the original sources, for things the material named and did not explain.",
    "Every quoted block below is in the copy of the source the agent saved at the time; the host looked each one up there.",
    "The host did not open the sources itself. Each passage carries its address so that a person can.",
    `Fetch run: ${about.run_id}`,
    "",
  ];
  for (const outcome of filled) {
    lines.push(
      `## ${outcome.id}: ${outcome.who !== null ? `${outcome.who}: ` : ""}${outcome.claim}`,
      "",
    );
    for (const passage of outcome.passages) {
      const source = passage.source;
      lines.push(
        `- Source: ${source.title}`,
        `- Address: ${source.url}`,
        `- ${source.kind === "recording" ? "At" : "Where"}: ${passage.where}`,
        `- Fetched: ${source.retrieved_at}`,
        `- Saved copy: ${source.snapshot} (sha256 ${source.snapshot_sha256.slice(0, 12)})`,
        "",
        ...passage.quote.split("\n").map((line) => (line.trim() === "" ? ">" : `> ${line}`)),
        "",
      );
    }
  }
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

// ---------------------------------------------------------------------------
// The record of the fill step, and what a later step is told
// ---------------------------------------------------------------------------

/** What the fill step of one round came to, as the round's record keeps it. */
export interface RoundFill {
  /**
   *   fetched         a fetch handed in a result the host could check
   *   nothing_usable  the attempts the project allows were used and none handed in one
   */
  state: "fetched" | "nothing_usable";
  /** The fetch whose result this is; absent when none was usable. */
  run_id?: string;
  /** How many fetches were sent for this round's gaps. */
  attempts: number;
  /** The project's caps the step ran under. */
  caps: { max_attempts: number; max_gaps: number };
  /** Every gap the brief found, with what became of it. */
  gaps: FillOutcome[];
  /** The material file the host attached; absent when no passage held. */
  material?: { name: string; sha256: string };
  /**
   * Whether the gaps that got passages were checked again:
   *   done              another run said for each whether the material now explains it
   *   nothing_to_check  no passage held, so there was nothing to check
   *   nothing_usable    the attempts were used and no re-check came back; the gaps stay gaps
   */
  recheck: "done" | "nothing_to_check" | "nothing_usable";
}

// ---------------------------------------------------------------------------
// The re-check of the gaps that got passages
// ---------------------------------------------------------------------------

/**
 * The structure of a re-check: one answer per gap that got passages, and
 * nothing else. Whether a cited passage is in the material is looked up by
 * the host afterwards (see `applyRecheck`).
 */
export function validateRecheck(
  raw: unknown,
  expected: { ids: readonly string[]; materialNames: readonly string[] },
): string[] {
  if (!isRecord(raw)) return [`${RECHECK_FILE} is not a JSON object`];
  const problems: string[] = [];
  if (raw["schema"] !== "bungo-recheck/v1") problems.push('schema must be "bungo-recheck/v1"');
  const claims = raw["claims"];
  if (!Array.isArray(claims)) problems.push("claims must be a list: one item per gap to re-check");
  const known = expected.materialNames.map((name) => ({ name }));
  const answered = new Set<string>();
  for (const [i, claim] of (Array.isArray(claims) ? claims : []).entries()) {
    const at = `claims[${i}]`;
    if (!isRecord(claim)) {
      problems.push(`${at} is not an object`);
      continue;
    }
    const id = claim["id"];
    if (typeof id !== "string" || !expected.ids.includes(id)) {
      problems.push(`${at}: "${String(id)}" is not one of the gaps to re-check`);
      continue;
    }
    if (answered.has(id)) problems.push(`${at}: gap "${id}" is answered twice`);
    answered.add(id);
    if (claim["status"] === "explained") {
      if (!nonEmpty(claim["material"]) || !nonEmpty(claim["quote"]))
        problems.push(
          `${at} ("${id}") is marked explained and needs material and quote: the file and the words in it`,
        );
      else if (!materialNamed(known, claim["material"]))
        problems.push(
          `${at} ("${id}") names "${claim["material"]}", which is not part of the material`,
        );
    } else if (claim["status"] === "gap") {
      if (!nonEmpty(claim["missing"]))
        problems.push(`${at} ("${id}") is still a gap and needs missing: what is still not said`);
      else if (claim["missing"].length > MAX_FILL_NOTE)
        problems.push(tooLong(`${at} ("${id}").missing`, claim["missing"].length, MAX_FILL_NOTE));
      if (claim["get"] !== undefined && claim["get"] !== null && !nonEmpty(claim["get"]))
        problems.push(`${at} ("${id}").get is what someone would still have to get, or left out`);
    } else problems.push(`${at} ("${id}").status must be explained or gap`);
  }
  for (const id of expected.ids) {
    if (!answered.has(id)) problems.push(`gap "${id}" is not answered; say explained or gap`);
  }
  for (const where of abolishedKeys(raw))
    problems.push(`${where}: fixed copy and hook types are abolished`);
  return problems;
}

/**
 * The material check of a round after the re-check: every claim the re-check
 * speaks to takes its answer, looked up by the host in its own copy of the
 * material like any claim of a brief; every other claim stays as it was.
 */
export function applyRecheck(
  claims: readonly CheckedClaim[],
  raw: unknown,
  materials: readonly { name: string; text: string; kind?: string }[],
  fetched: string,
): CheckedClaim[] {
  const answers =
    isRecord(raw) && Array.isArray(raw["claims"]) ? raw["claims"].filter(isRecord) : [];
  return claims.map((claim) => {
    const answer = answers.find((a) => a["id"] === claim.id);
    if (!answer || claim.status !== "gap") return claim;
    const lookedIn = [...new Set([...claim.looked_in, fetched])];
    const again: MaterialClaim =
      answer["status"] === "explained"
        ? {
            id: claim.id,
            claim: claim.claim,
            who: claim.who,
            status: "explained",
            material: String(answer["material"]),
            quote: String(answer["quote"]),
            looked_in: lookedIn,
          }
        : {
            id: claim.id,
            claim: claim.claim,
            who: claim.who,
            status: "gap",
            missing: nonEmpty(answer["missing"]) ? answer["missing"] : gapReason(claim),
            ...(nonEmpty(answer["get"])
              ? { get: answer["get"] }
              : claim.get !== undefined
                ? { get: claim.get }
                : {}),
            looked_in: lookedIn,
          };
    return checkBrief([again], materials)[0] ?? claim;
  });
}

/** What a later step is handed about the fill step: the host's checked view, never the agent's own file. */
export interface FillView {
  schema: "bungo-fill-checked/v1";
  round: number;
  /** The material input the passages are in; null when no passage held. */
  material: string | null;
  gaps: FillOutcome[];
  note: string;
}

export function fillView(fill: RoundFill, round: number, materialInput: string | null): FillView {
  return {
    schema: "bungo-fill-checked/v1",
    round,
    material: materialInput,
    gaps: fill.gaps,
    note:
      "An agent fetched passages from the original sources for the gaps of this round's brief. " +
      "The host found every passage listed here in the copy of the source the agent saved; it did not open the sources itself. " +
      "A gap marked unfilled is still a gap: nothing was fetched for it, and the reason is given.",
  };
}
