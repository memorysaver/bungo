/**
 * The workflow record (D-63): the process a series' pieces (or, without a
 * series, the project's pieces) actually went through, derived from
 * bungo's own ledger records, plus the person's edits to it in their own
 * words.
 *
 * A piece is a story. What a piece went through is read from its records
 * only, never from a label: an accepted copy, an accepted series bible, a
 * finished rewrite in a style, a rewrite that ran a cinematographer, a
 * rewrite that filed a frame sheet, a video prompt assembled from a
 * rewrite (D-67), an accepted rewrite, and the production handoff, build
 * and release. The stage kinds are bungo's own
 * record types; a rewrite stage is keyed by its style, which is the
 * person's free word and is only compared, never branched on.
 *
 * The record is a recommendation and nothing more: it never blocks a
 * command. `bungo next` reads it to say which stage comes next for a piece
 * and to warn when a piece went on past a stage other pieces went through.
 * There is no threshold: every stage seen in at least one piece is in the
 * process, with the pieces it was seen in, so the count is shown and the
 * person decides.
 *
 * Re-deriving replaces only what was derived. The person's edits are kept
 * as they were recorded, words and change together, and applied again on
 * top, in the order they were made.
 */
import { digestJson } from "./digest.ts";
import {
  acceptedKind,
  type AcceptanceRecord,
  draftState,
  OWN_TEXT_VARIANT,
  type ReactionRecord,
} from "./draft.ts";
import { configError } from "./errors.ts";
import { fromPerson, type LedgerRecord, type PersonSource, type Story } from "./next.ts";
import type { ProductionBuildRecord } from "./production.ts";
import { latestReactionToRewrite, type RewriteRecord } from "./rewrite.ts";
import type { SeriesRecord } from "./series.ts";

export const WORKFLOW_SCHEMA = "bungo-workflow/v1";

/** Whose process it is: one series of stories, or the whole project. */
export type WorkflowScope = { kind: "series"; id: string } | { kind: "project" };

/**
 * What bungo can see a piece go through, in the order its records depend
 * on each other. `outside-bungo` is a step the person added that bungo has
 * no record of (narration, a voice session): it is never observed, never
 * warned about, and named when the piece comes to it.
 */
export const STAGE_KINDS = [
  "copy",
  "series-bible",
  "rewrite",
  "cinematography",
  "frame-sheet",
  "video-prompt",
  "rewrite-accepted",
  "production-handoff",
  "production-build",
  "production-release",
] as const;
export type ObservedKind = (typeof STAGE_KINDS)[number];
export type StageKind = ObservedKind | "outside-bungo";

/** A stage id names a stage: a kind, `rewrite:<style>`, or the person's own word for a step. */
export interface StageRef {
  id: string;
  kind: StageKind;
  /** The style of a rewrite stage; null for `rewrite` alone, which any rewrite meets. */
  style?: string | null;
}

const KIND_RANK: Record<StageKind, number> = {
  copy: 0,
  "series-bible": 1,
  rewrite: 2,
  cinematography: 3,
  "frame-sheet": 4,
  "video-prompt": 5,
  "rewrite-accepted": 6,
  "production-handoff": 7,
  "production-build": 8,
  "production-release": 9,
  "outside-bungo": 10,
};

const MAX_STAGE_ID = 80;

/**
 * Read a stage id as given in a flag. A kind bungo observes is that kind;
 * `rewrite:<style>` a rewrite in that style and `rewrite` any rewrite;
 * anything else is a step outside bungo, named in the person's word.
 */
export function parseStage(given: string): StageRef {
  const id = given.trim();
  if (id === "" || /[\n\r\t]/.test(id))
    throw configError(
      "invalid_stage",
      `"${given}" is not a stage: name it in one line, as \`bungo workflow show\` lists it. Nothing was recorded.`,
    );
  if ((STAGE_KINDS as readonly string[]).includes(id))
    return id === "rewrite"
      ? { id, kind: "rewrite", style: null }
      : { id, kind: id as ObservedKind };
  if (id.startsWith("rewrite:")) {
    const style = id.slice("rewrite:".length).trim();
    if (style === "")
      throw configError(
        "invalid_stage",
        `"${given}" names no style: a rewrite stage is rewrite:<style>, or rewrite for any style. Nothing was recorded.`,
      );
    return { id: `rewrite:${style}`, kind: "rewrite", style };
  }
  // Only a step of the person's own naming has a length limit: a stage
  // bungo observed is named after its records, whatever their length.
  if (id.length > MAX_STAGE_ID)
    throw configError(
      "invalid_stage",
      `"${given}" is not a stage: name a step outside bungo in at most ${MAX_STAGE_ID} characters. Nothing was recorded.`,
    );
  return { id, kind: "outside-bungo" };
}

/**
 * The ref of a stage bungo observed, built from its id as observePiece
 * wrote it: never checked like flag input, so a long style or one with any
 * characters in it never breaks a derive.
 */
function observedRef(id: string): StageRef {
  return id.startsWith("rewrite:")
    ? { id, kind: "rewrite", style: id.slice("rewrite:".length) }
    : { id, kind: id as ObservedKind };
}

/** Where one stage was first seen in one piece: the stage and the ledger record. */
export interface StageSeen {
  stage: string;
  record: string;
  /** For a cinematography or frame-sheet stage: the style of the rewrite that ran it. */
  style?: string;
}

/** What one piece went through, in the order its records were written. */
export interface PieceObservation {
  story: string;
  stages: StageSeen[];
}

/**
 * The stages a story's own records show it went through, each once, at
 * the first record that shows it. Only the person's acceptances count as
 * accepted; a rewrite counts when it was filed (bungo files a rewrite only
 * when its steps are done).
 */
export function observePiece(story: Pick<Story, "id" | "records">): PieceObservation {
  const seen: StageSeen[] = [];
  const add = (stage: string, record: string, style?: string): void => {
    if (!seen.some((s) => s.stage === stage))
      seen.push({ stage, record, ...(style !== undefined ? { style } : {}) });
  };
  for (const record of story.records) observeRecord(record, add);
  return { story: story.id, stages: seen };
}

function observeRecord(
  record: LedgerRecord,
  add: (stage: string, record: string, style?: string) => void,
): void {
  switch (record.type) {
    case "acceptance": {
      const acceptance = record as AcceptanceRecord;
      if (!fromPerson(acceptance.source)) return;
      add(acceptedKind(acceptance) === "rewrite" ? "rewrite-accepted" : "copy", acceptance.id);
      return;
    }
    case "series": {
      const series = record as SeriesRecord;
      if (series.accepted) add("series-bible", series.id);
      return;
    }
    case "rewrite": {
      const rewrite = record as RewriteRecord;
      if (rewrite.script === null) return;
      const style = rewrite.style.trim();
      add(`rewrite:${style}`, rewrite.id);
      if (rewrite.cinematography) {
        add("cinematography", rewrite.id, style);
        if (rewrite.cinematography.shot_book) add("frame-sheet", rewrite.id, style);
      }
      return;
    }
    case "production-build":
      // An exploration build can never be released: it is not the stage.
      if ((record as ProductionBuildRecord).mode === "production") add(record.type, record.id);
      return;
    case "production-handoff":
    case "production-release":
    case "video-prompt":
      add(record.type, record.id);
      return;
    default:
      return;
  }
}

/** A stage the piece reached on its live chain, at the record that shows it. */
interface LiveStage {
  stage: string;
  record: string;
}

/**
 * What the piece in hand has now: only its live chain counts, never what
 * its ledger once showed (past pieces keep "ever seen", observePiece).
 *
 * - The chain starts at what the person accepted and did not reopen: the
 *   copy in force (the draft loop is accepted) and the rewrite in force
 *   (their latest acceptance of a rewrite, unless a round, a reaction to
 *   the copy or a copy acceptance came after it); with neither it is empty.
 * - Rewrites count when they are of that copy (their base is it, or a
 *   rewrite of it, --from-rewrite), or are the rewrite in force and the
 *   rewrites it was written from.
 * - One of them is the current rewrite: the latest one, until the person
 *   accepts one or one is handed off; that one stays current until another
 *   is accepted or handed off, or a rewrite is written from it.
 * - The accepted rewrite, the handoff, the production build and the
 *   release count only for the current rewrite, its latest handoff and
 *   that handoff's latest production build.
 */
export interface LiveChain {
  /** What the chain starts at: the copy in force, else the rewrite in force; null when empty. */
  from: "copy" | "rewrite" | null;
  stages: LiveStage[];
  /** The current rewrite: the one a handoff or an acceptance should name. */
  rewrite: RewriteRecord | null;
  /** The current rewrite's latest handoff, and that handoff's latest production build. */
  handoff: string | null;
  build: string | null;
  /** The person's latest reaction to the current rewrite, when no acceptance or handoff of it came after. */
  reaction: { rewrite: RewriteRecord; reaction: string } | null;
}

const ref = (record: LedgerRecord, field: string): string | undefined =>
  (record as unknown as Record<string, unknown>)[field] as string | undefined;

function personAccepts(record: LedgerRecord, rewrite: string): boolean {
  const acceptance = record as AcceptanceRecord;
  return (
    record.type === "acceptance" &&
    fromPerson(acceptance.source) &&
    acceptance.piece?.kind === "rewrite" &&
    acceptance.piece.rewrite === rewrite
  );
}

function rewriteById(records: readonly LedgerRecord[], id: string): RewriteRecord | undefined {
  return records.find((r): r is RewriteRecord => r.type === "rewrite" && r.id === id);
}

const isCopyAcceptance = (r: LedgerRecord): r is AcceptanceRecord =>
  r.type === "acceptance" &&
  (r as AcceptanceRecord).stage === "copy" &&
  fromPerson((r as AcceptanceRecord).source);

/**
 * The person's latest acceptance of a rewrite, as the rewrite it accepted,
 * unless a draft round, a reaction to the copy or a copy acceptance came
 * after it: then the copy was reopened or taken again, and the copy in
 * force decides.
 */
function latestAcceptedRewrite(records: readonly LedgerRecord[]): RewriteRecord | null {
  const index = records.findLastIndex(
    (r) =>
      r.type === "acceptance" &&
      fromPerson((r as AcceptanceRecord).source) &&
      (r as AcceptanceRecord).piece?.kind === "rewrite",
  );
  if (index === -1) return null;
  const reopened = records
    .slice(index + 1)
    .some(
      (r) =>
        r.type === "draft" ||
        isCopyAcceptance(r) ||
        (r.type === "reaction" &&
          (r as ReactionRecord).rewrite === undefined &&
          (r as ReactionRecord).series === undefined),
    );
  if (reopened) return null;
  const piece = (records[index] as AcceptanceRecord).piece as { rewrite: string };
  return rewriteById(records, piece.rewrite) ?? null;
}

/**
 * Whether a rewrite written from a copy (not from another rewrite) is of
 * the copy in force: its base names that copy, and for the person's own
 * text the copy accepted when it was written had the same digest (every
 * own-text acceptance names the same round and variant).
 */
function ofAcceptedCopy(
  records: readonly LedgerRecord[],
  index: number,
  rewrite: RewriteRecord,
  accepted: AcceptanceRecord,
): boolean {
  if (accepted.piece?.kind !== "own-text")
    return rewrite.base.draft === accepted.draft && rewrite.base.variant === accepted.variant;
  if (rewrite.base.draft !== accepted.draft || rewrite.base.variant !== OWN_TEXT_VARIANT)
    return false;
  const then = records.slice(0, index).findLast(isCopyAcceptance);
  return then?.piece?.kind === "own-text" && then.piece.sha256 === accepted.piece.sha256;
}

export function liveChain(story: Pick<Story, "id" | "records">): LiveChain {
  const empty: LiveChain = {
    from: null,
    stages: [],
    rewrite: null,
    handoff: null,
    build: null,
    reaction: null,
  };
  const records = story.records;
  const loop = draftState(story, null);
  // The copy in force: the draft loop's acceptance.
  const accepted = loop.next === "accepted" ? loop.acceptance : null;
  // The rewrite in force: the person's latest acceptance of a rewrite, when
  // no round, reaction to the copy or copy acceptance came after it.
  const acceptedRewrite = latestAcceptedRewrite(records);
  if (!accepted && !acceptedRewrite) return empty;
  const from = accepted ? "copy" : "rewrite";
  const lineage = new Set<string>();
  for (
    let r: RewriteRecord | undefined = acceptedRewrite ?? undefined;
    r !== undefined;
    r = r.base.rewrite === undefined ? undefined : rewriteById(records, r.base.rewrite)
  )
    lineage.add(r.id);
  const stages: LiveStage[] = [];
  const add = (stage: string, record: string): void => {
    if (!stages.some((s) => s.stage === stage)) stages.push({ stage, record });
  };
  if (accepted) add("copy", accepted.id);
  const live = new Map<string, RewriteRecord>();
  let current: RewriteRecord | null = null;
  let settled = false;
  records.forEach((record, index) => {
    if (record.type === "series" && (record as SeriesRecord).accepted)
      add("series-bible", record.id);
    if (record.type === "rewrite") {
      const rewrite = record as RewriteRecord;
      const from = rewrite.base.rewrite;
      const ofCopy =
        lineage.has(rewrite.id) ||
        (from === undefined
          ? accepted !== null && ofAcceptedCopy(records, index, rewrite, accepted)
          : live.has(from));
      if (rewrite.script === null || !ofCopy) return;
      live.set(rewrite.id, rewrite);
      observeRecord(rewrite, (stage, id) => add(stage, id));
      if (current === null || !settled || from === current.id) {
        current = rewrite;
        settled = false;
      }
    }
    const named =
      record.type === "acceptance" && fromPerson((record as AcceptanceRecord).source)
        ? (record as AcceptanceRecord).piece?.kind === "rewrite"
          ? ((record as AcceptanceRecord).piece as { rewrite: string }).rewrite
          : undefined
        : record.type === "production-handoff"
          ? ref(record, "rewrite")
          : undefined;
    const settles = named === undefined ? undefined : live.get(named);
    if (settles) {
      current = settles;
      settled = true;
    }
  });
  const now = current as RewriteRecord | null;
  if (now === null)
    return { from, stages, rewrite: null, handoff: null, build: null, reaction: null };
  const at = records.indexOf(now);
  const after = records.slice(at + 1);
  const acceptance = after.find((r) => personAccepts(r, now.id));
  // A video prompt counts only when it was assembled from the current rewrite (D-67).
  const prompt = after.findLast((r) => r.type === "video-prompt" && ref(r, "rewrite") === now.id);
  if (prompt) add("video-prompt", prompt.id);
  if (acceptance) add("rewrite-accepted", acceptance.id);
  const handoff = after.findLast(
    (r) => r.type === "production-handoff" && ref(r, "rewrite") === now.id,
  );
  const build = handoff
    ? after.findLast(
        (r) =>
          r.type === "production-build" &&
          (r as ProductionBuildRecord).mode === "production" &&
          ref(r, "handoff") === handoff.id,
      )
    : undefined;
  const release = build
    ? after.findLast((r) => r.type === "production-release" && ref(r, "build") === build.id)
    : undefined;
  for (const record of [handoff, build, release]) if (record) add(record.type, record.id);
  // A reaction is answered by the person's acceptance of that rewrite or by
  // a handoff of it: either moves the piece past it.
  const said: ReactionRecord | null = latestReactionToRewrite(story, now.id);
  const answered =
    said !== null &&
    records
      .slice(records.indexOf(said) + 1)
      .some(
        (r) =>
          personAccepts(r, now.id) ||
          (r.type === "production-handoff" && ref(r, "rewrite") === now.id),
      );
  return {
    from,
    stages,
    rewrite: now,
    handoff: handoff?.id ?? null,
    build: build?.id ?? null,
    reaction: said !== null && !answered ? { rewrite: now, reaction: said.id } : null,
  };
}

/** One stage of a derived process: what it is and every piece it was seen in. */
export interface DerivedStage extends StageRef {
  /** The stories it was seen in, sorted. */
  observed_in: string[];
  pieces: number;
  /** For cinematography and frame-sheet: how many pieces ran it under each rewrite style. */
  styles?: Record<string, number>;
}

/** What `bungo workflow derive` read: every piece and what it went through. */
export interface Derivation {
  derived_at: string;
  /** Pieces in scope with at least one stage, sorted by story id. */
  pieces: PieceObservation[];
  stages: DerivedStage[];
  /** Digest of `pieces`: the same ledger always gives the same digest. */
  digest: string;
}

/** The stories that count as pieces of a scope: in the series, or any; never a cancelled one. */
export function inScope(story: Pick<Story, "series" | "status">, scope: WorkflowScope): boolean {
  if (story.status === "cancelled") return false;
  return scope.kind === "project" || story.series === scope.id;
}

/**
 * Derive the process from the pieces of a scope. Deterministic: the same
 * stories give the same stages in the same order. Stages are ordered by
 * the order bungo's own records depend on each other (copy, series bible,
 * rewrite, cinematography, frame sheet, accepted rewrite, handoff, build,
 * release); rewrites in different styles by how many pieces had them,
 * then by where they came on average in those pieces, then by style.
 */
export function derive(
  stories: readonly Pick<Story, "id" | "series" | "status" | "records">[],
  scope: WorkflowScope,
  at: string,
): Derivation {
  const pieces = stories
    .filter((story) => inScope(story, scope))
    .map(observePiece)
    .filter((piece) => piece.stages.length > 0)
    .sort((a, b) => compareText(a.story, b.story));
  return { derived_at: at, pieces, stages: stagesOf(pieces), digest: digestJson(pieces) };
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function stagesOf(pieces: readonly PieceObservation[]): DerivedStage[] {
  const byId = new Map<string, DerivedStage & { places: number[] }>();
  for (const piece of pieces) {
    piece.stages.forEach((seen, place) => {
      const ref = observedRef(seen.stage);
      const stage = byId.get(ref.id) ?? { ...ref, observed_in: [], pieces: 0, places: [] };
      stage.observed_in.push(piece.story);
      stage.pieces += 1;
      stage.places.push(place);
      if (seen.style !== undefined)
        stage.styles = { ...stage.styles, [seen.style]: (stage.styles?.[seen.style] ?? 0) + 1 };
      byId.set(ref.id, stage);
    });
  }
  const mean = (places: number[]): number => places.reduce((a, b) => a + b, 0) / places.length;
  return [...byId.values()]
    .sort(
      (a, b) =>
        KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
        b.pieces - a.pieces ||
        mean(a.places) - mean(b.places) ||
        compareText(a.id, b.id),
    )
    .map(({ places: _places, ...stage }) => ({
      ...stage,
      observed_in: [...stage.observed_in].sort(compareText),
      ...(stage.styles ? { styles: sortedCounts(stage.styles) } : {}),
    }));
}

function sortedCounts(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => compareText(a, b)));
}

/** A change the person asked for, in structured form. Their words are kept beside it. */
export type WorkflowChange =
  | { op: "skip"; stage: string; story?: string; kind?: StageKind }
  | { op: "restore"; stage: string; story?: string; kind?: StageKind }
  | {
      op: "add";
      stage: string;
      after?: string;
      before?: string;
      /**
       * The stage's kind when the edit was recorded (D-68, D-69). Every edit
       * recorded from 0.23.0 has it; an edit without it was recorded before:
       * see recordedChange.
       */
      kind?: StageKind;
    };

/**
 * Kinds bungo has observed only from a release on (D-68). An edit recorded
 * before then, with no kind, that names one of them named a step of the
 * person's own by that word.
 */
const LATER_KINDS: ReadonlySet<StageKind> = new Set<StageKind>(["video-prompt"]);

/** What the id of such a step of the person's own reads as, beside bungo's stage of that name. */
export const OUTSIDE_SUFFIX = " (outside bungo)";

/**
 * The id a stage an edit names had when the person recorded it (D-69). An
 * edit with no kind was recorded before 0.23.0: a word that is a kind of
 * bungo's only since then named the person's own step, and reads as
 * `<word> (outside bungo)`, on every derive, whether or not the pieces also
 * have bungo's stage of that name. The two stay apart: the person's step
 * is never turned into bungo's, and bungo's command is never theirs.
 */
export function recordedId(
  id: string,
  kind: StageKind | undefined,
  taken: ReadonlySet<string> = new Set(),
): string {
  if (kind !== undefined) return id;
  if (!((STAGE_KINDS as readonly string[]).includes(id) && LATER_KINDS.has(id as StageKind)))
    return id;
  // The first name no step of the person's already has (D-73): a person
  // who also named a step "video-prompt (outside bungo)" keeps it, and
  // their "video-prompt" becomes "video-prompt (outside bungo 2)".
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? `${id}${OUTSIDE_SUFFIX}` : `${id} (outside bungo ${n})`;
    if (!taken.has(name)) return name;
  }
}

/**
 * The ids the person's edits from before 0.23.0 name as written (D-73):
 * the names a renamed step must not take. They never change, as those
 * edits are never rewritten, so the name a step gets is the same on every
 * read, for its stage, its anchors and its skips.
 */
export function legacyNames(edits: readonly WorkflowEdit[]): Set<string> {
  const names = new Set<string>();
  for (const { change } of edits) {
    if (change.kind !== undefined) continue;
    const ids = change.op === "add" ? [change.stage, change.after, change.before] : [change.stage];
    for (const id of ids)
      if (
        id !== undefined &&
        !(LATER_KINDS.has(id as StageKind) && (STAGE_KINDS as readonly string[]).includes(id))
      )
        names.add(id);
  }
  return names;
}

/**
 * A change with its stage ids as they were when the person recorded it
 * (D-69), given the names the record's older edits already use (D-73).
 */
export function recordedChange(
  change: WorkflowChange,
  taken: ReadonlySet<string> = new Set(),
): WorkflowChange {
  if (change.kind !== undefined) return change;
  const id = (value: string): string => recordedId(value, undefined, taken);
  if (change.op !== "add") return { ...change, stage: id(change.stage) };
  return {
    ...change,
    stage: id(change.stage),
    ...(change.after !== undefined ? { after: id(change.after) } : {}),
    ...(change.before !== undefined ? { before: id(change.before) } : {}),
  };
}

/**
 * One edit of the process: the change, and the person's words that asked
 * for it, unedited, with where they came from, exactly as feel keeps a
 * reaction. The agent that relays the words names the change with flags;
 * bungo reads nothing out of the words.
 */
export interface WorkflowEdit {
  id: string;
  change: WorkflowChange;
  /** The person's own words, unedited. */
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/** A person's skip, with the edit and their words. */
export interface SkipMark {
  edit: string;
  words: string;
}

/** One stage of the process as it stands: derived, edited, or both. */
export interface ProcessStage extends DerivedStage {
  /** Set when the person added the stage (or moved a derived one) with an edit. */
  added?: { edit: string; words: string; after?: string; before?: string; anchor_missing?: true };
  /** Set while the person has the stage skipped for every piece of the scope. */
  skipped?: SkipMark;
  /** Pieces the person skipped it for, one by one. */
  skipped_for?: (SkipMark & { story: string })[];
}

/** The workflow record, as the host writes it. */
export interface WorkflowRecord {
  schema: typeof WORKFLOW_SCHEMA;
  scope: WorkflowScope;
  /** Bumped by the host on every write. */
  revision: number;
  derived: Derivation;
  /** Every edit the person made, oldest first. A derive never changes them. */
  edits: WorkflowEdit[];
  /** The process as it stands: `derived.stages` with `edits` applied in order. */
  process: ProcessStage[];
  /** Edits that change nothing right now because their stage is not in the process; kept. */
  dormant_edits: string[];
}

/**
 * Apply the person's edits, in the order they were made, to a derived
 * process; this is the merge rule: what was derived is replaced by every
 * derive, edits are never dropped, and a later edit wins over an earlier
 * one.
 *
 *   add      puts the stage right after (or before) the stage it names; a
 *            stage that was derived too is moved there. When the stage it
 *            names is gone, the stage goes to the end, marked anchor_missing.
 *   skip     marks the stage skipped, for the scope or for one piece.
 *   restore  takes such a skip back.
 *
 * An edit whose stage is not in the process changes nothing and is listed
 * as dormant; it applies again once its stage is back.
 */
export function applyEdits(
  stages: readonly DerivedStage[],
  edits: readonly WorkflowEdit[],
): { process: ProcessStage[]; dormant: string[] } {
  const steps: ProcessStage[] = stages.map((stage) => ({ ...stage }));
  const dormant: string[] = [];
  const at = (id: string): number => steps.findIndex((stage) => stage.id === id);
  const taken = legacyNames(edits);
  for (const edit of edits) {
    const change = recordedChange(edit.change, taken);
    if (change.op === "add") {
      const ref = parseStage(change.stage);
      const index = at(ref.id);
      const existing: ProcessStage =
        index === -1
          ? { ...ref, observed_in: [], pieces: 0 }
          : (steps.splice(index, 1)[0] as ProcessStage);
      const anchor = change.after ?? change.before ?? "";
      const anchorIndex = at(anchor);
      const added: NonNullable<ProcessStage["added"]> = {
        edit: edit.id,
        words: edit.words,
        ...(change.after !== undefined ? { after: change.after } : {}),
        ...(change.before !== undefined ? { before: change.before } : {}),
        ...(anchorIndex === -1 ? { anchor_missing: true as const } : {}),
      };
      const placed = { ...existing, added };
      if (anchorIndex === -1) steps.push(placed);
      else steps.splice(change.after !== undefined ? anchorIndex + 1 : anchorIndex, 0, placed);
      continue;
    }
    const index = at(change.stage);
    if (index === -1) {
      dormant.push(edit.id);
      continue;
    }
    const stage = steps[index] as ProcessStage;
    const mark = { edit: edit.id, words: edit.words };
    if (change.story === undefined) {
      if (change.op === "skip") stage.skipped = mark;
      else delete stage.skipped;
    } else {
      const others = (stage.skipped_for ?? []).filter((s) => s.story !== change.story);
      const next = change.op === "skip" ? [...others, { ...mark, story: change.story }] : others;
      if (next.length > 0) stage.skipped_for = next;
      else delete stage.skipped_for;
    }
  }
  return { process: steps, dormant };
}

/** A workflow record from a derivation and the edits on record, with the process rebuilt. */
export function buildRecord(
  scope: WorkflowScope,
  derived: Derivation,
  edits: readonly WorkflowEdit[],
  revision: number,
): WorkflowRecord {
  const { process: steps, dormant } = applyEdits(derived.stages, edits);
  return {
    schema: WORKFLOW_SCHEMA,
    scope,
    revision,
    derived,
    edits: [...edits],
    process: steps,
    dormant_edits: dormant,
  };
}

/**
 * A record read from disk as this release reads it (D-70): a record that
 * holds an edit recorded before 0.23.0 naming a stage that is a kind of
 * bungo's only since then has its process rebuilt from its own derivation
 * and edits, so the person's step carries the id every reader and every
 * new edit uses (`video-prompt (outside bungo)`) before anything is shown
 * or checked. Any other record is returned as it is.
 */
export function currentRecord(record: WorkflowRecord): WorkflowRecord {
  const taken = legacyNames(record.edits);
  const legacy = record.edits.some(
    (edit) => digestJson(recordedChange(edit.change, taken)) !== digestJson(edit.change),
  );
  return legacy ? buildRecord(record.scope, record.derived, record.edits, record.revision) : record;
}

/** What is wrong with a file that is not a workflow record, without what mends it. */
export function notWorkflowRecord(where: string): string {
  return `${where} is not a bungo workflow record (schema "${WORKFLOW_SCHEMA}")`;
}

/** Check a record read from disk enough to use it; anything else is refused with where it is. */
export function parseWorkflow(value: unknown, where: string): WorkflowRecord {
  if (!workflowShape(value))
    throw configError(
      "invalid_workflow",
      `${notWorkflowRecord(where)}. bungo writes it: bungo workflow derive moves the unreadable file aside, beside it, and writes a fresh record; the edits in it are not carried over, so look at the file it was moved to.`,
    );
  return value;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const listOf = (v: unknown, each: (item: unknown) => boolean): boolean =>
  Array.isArray(v) && v.every(each);

/** Every part of a record that a reader of it uses, checked before it is used. */
function workflowShape(value: unknown): value is WorkflowRecord {
  if (!isObject(value) || value["schema"] !== WORKFLOW_SCHEMA) return false;
  const scope = value["scope"];
  const derived = value["derived"];
  return (
    typeof value["revision"] === "number" &&
    isObject(scope) &&
    (scope["kind"] === "project" || (scope["kind"] === "series" && isText(scope["id"]))) &&
    isObject(derived) &&
    isText(derived["derived_at"]) &&
    isText(derived["digest"]) &&
    listOf(
      derived["pieces"],
      (p) =>
        isObject(p) &&
        isText(p["story"]) &&
        listOf(p["stages"], (s) => isObject(s) && isText(s["stage"]) && isText(s["record"])),
    ) &&
    listOf(derived["stages"], stageShape) &&
    listOf(
      value["edits"],
      (e) =>
        isObject(e) &&
        isText(e["id"]) &&
        isText(e["words"]) &&
        isObject(e["source"]) &&
        changeShape(e["change"]),
    ) &&
    listOf(value["process"], stageShape) &&
    listOf(value["dormant_edits"], isText)
  );
}

/**
 * A recorded change, with each optional part it has of the type a reader
 * uses (D-71): an anchor or story that is there is text, and a kind is one
 * of bungo's kinds. Reading an old record rebuilds its process from its
 * edits, so a part of another type would otherwise fail there.
 */
function changeShape(change: unknown): boolean {
  if (
    !isObject(change) ||
    !["skip", "restore", "add"].includes(change["op"] as string) ||
    !isText(change["stage"])
  )
    return false;
  const optionalText = (key: string): boolean => change[key] === undefined || isText(change[key]);
  return (
    optionalText("after") &&
    optionalText("before") &&
    optionalText("story") &&
    (change["kind"] === undefined ||
      change["kind"] === "outside-bungo" ||
      (STAGE_KINDS as readonly unknown[]).includes(change["kind"]))
  );
}

function stageShape(stage: unknown): boolean {
  if (
    !isObject(stage) ||
    !isText(stage["id"]) ||
    !isText(stage["kind"]) ||
    !listOf(stage["observed_in"], isText) ||
    typeof stage["pieces"] !== "number"
  )
    return false;
  // Optional parts, checked when present: a reader uses each of them.
  const optional = (key: string, ok: (v: unknown) => boolean): boolean =>
    stage[key] === undefined || ok(stage[key]);
  const mark = (v: unknown): boolean => isObject(v) && isText(v["words"]);
  return (
    optional("style", (v) => v === null || isText(v)) &&
    optional(
      "styles",
      (v) => isObject(v) && Object.values(v).every((n) => typeof n === "number"),
    ) &&
    optional("added", mark) &&
    optional("skipped", mark) &&
    optional("skipped_for", (v) =>
      listOf(v, (m) => mark(m) && isText((m as Record<string, unknown>)["story"])),
    )
  );
}

/**
 * Check a change against the process as it stands, before anything is
 * recorded. `scopeStories` are the stories of the scope, for --story.
 */
export function checkChange(
  record: WorkflowRecord,
  change: WorkflowChange,
  scopeStories: readonly string[],
): void {
  const { process: steps } = record;
  const ids = steps.map((stage) => stage.id);
  const listed = ids.length > 0 ? ids.join(", ") : "none yet";
  const known = (id: string, flag: string): void => {
    if (!ids.includes(id))
      throw configError(
        "unknown_stage",
        `--${flag} ${id}: the process has no stage "${id}". Its stages: ${listed}. Nothing was recorded.`,
      );
  };
  if (change.op === "add") {
    const ref = parseStage(change.stage);
    if (ids.includes(ref.id))
      throw configError(
        "stage_in_process",
        `"${ref.id}" is already in the process; to leave it out, skip it: --skip ${ref.id}. Nothing was recorded.`,
      );
    if ((change.after === undefined) === (change.before === undefined))
      throw configError(
        "add_needs_place",
        "--add names where the stage goes: --after <stage> or --before <stage>, one of them. Nothing was recorded.",
      );
    known(
      (change.after ?? change.before) as string,
      change.after !== undefined ? "after" : "before",
    );
    return;
  }
  known(change.stage, change.op);
  if (change.story !== undefined && !scopeStories.includes(change.story))
    throw configError(
      "story_not_in_scope",
      `Story "${change.story}" is not a piece of ${scopeText(record.scope)}. Nothing was recorded.`,
    );
  if (change.op === "restore") {
    const stage = steps.find((s) => s.id === change.stage) as ProcessStage;
    const skipped =
      change.story === undefined
        ? stage.skipped !== undefined
        : (stage.skipped_for ?? []).some((s) => s.story === change.story);
    if (!skipped)
      throw configError(
        "not_skipped",
        `"${change.stage}" is not skipped${change.story !== undefined ? ` for story ${change.story}` : ""}, so there is nothing to restore. Nothing was recorded.`,
      );
  }
}

/** A scope in a few words. */
export function scopeText(scope: WorkflowScope): string {
  return scope.kind === "series" ? `series ${scope.id}` : "the project";
}

/** The `--series` flag that names a scope in a command, with a leading space; empty for the project. */
export function scopeFlag(scope: WorkflowScope): string {
  return scope.kind === "series" ? ` --series ${scope.id}` : "";
}

/** One process stage in a line a person can read. */
export function stageLine(stage: ProcessStage, total: number): string {
  const seen =
    stage.kind === "outside-bungo"
      ? "a step outside bungo; bungo has no record of it"
      : stage.pieces > 0
        ? `${stage.pieces} of ${total} piece${total === 1 ? "" : "s"} (${stage.observed_in.join(", ")})`
        : "no piece yet";
  const styles = stage.styles
    ? `; styles ${Object.entries(stage.styles)
        .map(([style, n]) => `${style} ${n}`)
        .join(", ")}`
    : "";
  const added = stage.added
    ? `; added by the person${stage.added.after !== undefined ? ` after ${stage.added.after}` : ""}${stage.added.before !== undefined ? ` before ${stage.added.before}` : ""}${stage.added.anchor_missing ? " (that stage is gone; kept at the end)" : ""}: "${stage.added.words}"`
    : "";
  const skipped = stage.skipped ? `; SKIPPED by the person: "${stage.skipped.words}"` : "";
  const skippedFor = (stage.skipped_for ?? [])
    .map((s) => `; skipped for ${s.story} by the person: "${s.words}"`)
    .join("");
  return `${stage.id}  ${seen}${styles}${added}${skipped}${skippedFor}`;
}

/** What `bungo next` says about one piece, against the process on record. */
export interface PieceView {
  scope: WorkflowScope;
  /** The other pieces the counts are out of. */
  of: number;
  /** The process stages this piece has, in process order. */
  reached: string[];
  /** The latest process stage this piece reached; null before its first. */
  at: string | null;
  /** The piece's own stages that no other piece has and the person did not add. */
  not_in_process: string[];
  /** The next stage of the process for this piece, or null when none is left. */
  next: NextStage | null;
  /** Steps the person added that bungo cannot see, between `at` and `next`. */
  outside_before_next: { stage: string; words: string }[];
  /** Stages the piece went on past without, that it was not skipped for: warnings. */
  passed_without: PassedStage[];
  /** Stages the person skipped, for the scope or for this piece. */
  skipped_by_person: { stage: string; words: string; for: "scope" | "piece" }[];
}

export interface NextStage {
  stage: string;
  kind: StageKind;
  /** How many of the other pieces went through it, and which. */
  pieces: number;
  observed_in: string[];
  /**
   * How many of the other pieces that reached the stage this piece is at
   * went on to this stage first, of the stages left for this piece: what
   * the next stage was chosen by. Ties go in process order; no threshold.
   */
  went_next: number;
  added_by_person: boolean;
  /**
   * The person's reaction to the piece's latest rewrite that nothing
   * answered yet: the next stage is then that rewrite again, from its
   * script (--from-rewrite), before anything after it.
   */
  answers_reaction?: { rewrite: string; reaction: string };
  /**
   * Set when the stage acts on a record the piece's live chain does not
   * have (no rewrite to accept or hand off, no handoff to build from, no
   * production build to release): that record's kind, and the stages of
   * that kind the person skipped. The command is then null.
   */
  missing?: { record: MissingRecord; skipped: string[] };
  /**
   * The command that does it, with this piece's own ids where it has them;
   * null when bungo has none, or when an id it needs is not on the
   * piece's chain (`missing`).
   */
  command: string | null;
}

/** A record a stage's command names: the stage kind that makes it. */
export type MissingRecord = "rewrite" | "production-handoff" | "production-build";

export interface PassedStage {
  stage: string;
  pieces: number;
  observed_in: string[];
  added_by_person: boolean;
}

function stageMet(stage: StageRef, own: readonly string[]): boolean {
  if (stage.kind === "outside-bungo") return false;
  if (stage.kind === "rewrite" && (stage.style ?? null) === null)
    return own.some((id) => id.startsWith("rewrite:"));
  return own.includes(stage.id);
}

/**
 * One piece against the process on record. The piece's own stages are its
 * live chain now (liveChain): what it has from the copy or rewrite the
 * person accepted and did not reopen, never a rewrite of an earlier copy
 * or a build of an earlier rewrite. The counts are of the other pieces in
 * the record, so a piece never counts for itself, and a cinematography or
 * frame-sheet stage counts only the pieces whose rewrite style the person
 * did not skip for this one. A stage only this piece went through is not
 * part of the process it is compared to. Copy is never passed without
 * when the chain starts at an accepted rewrite (D-58).
 *
 * The next stage is chosen by count, with no threshold: of the stages left
 * for this piece (after the one it is at, not reached, not skipped), the
 * one most of the other pieces that reached the same stage went on to
 * first; ties, and a stage the person added in its place, in process
 * order. An unanswered reaction to the piece's latest rewrite comes first.
 * A stage that acts on a rewrite, handoff or build the chain does not have
 * gets no command; `missing` says which, and what the person skipped.
 */
export function viewPiece(record: WorkflowRecord, story: Pick<Story, "id" | "records">): PieceView {
  const chain = liveChain(story);
  const own = chain.stages.map((s) => s.stage);
  const { process: recorded } = record;
  const skippedHere = (stage: ProcessStage): SkipMark | null =>
    stage.skipped ?? (stage.skipped_for ?? []).find((s) => s.story === story.id) ?? null;
  // A style whose rewrite the person skipped for this piece (or every
  // rewrite, `rewrite` alone): a cinematography or frame sheet seen with
  // it is left out of the counts and the votes, since it only ever happens
  // inside such a rewrite.
  const anyRewriteSkipped = recorded.some(
    (s) => s.kind === "rewrite" && (s.style ?? null) === null && skippedHere(s),
  );
  const styleSkipped = (style: string): boolean =>
    anyRewriteSkipped || recorded.some((s) => s.id === `rewrite:${style}` && skippedHere(s));
  const others = record.derived.pieces
    .filter((p) => p.story !== story.id)
    .map((p) => ({
      ...p,
      stages: p.stages.filter((seen) => seen.style === undefined || !styleSkipped(seen.style)),
    }));
  const steps = recorded
    .map((stage) => ({
      ...stage,
      observed_in: stage.observed_in.filter((id) => id !== story.id),
    }))
    .filter((stage) => stage.observed_in.length > 0 || stage.added !== undefined)
    .map((stage) => (stage.styles === undefined ? stage : withStylesLeft(stage, others)))
    .map((stage) => ({ ...stage, pieces: stage.observed_in.length }));
  // A cinematography or frame-sheet stage no other piece is left in, once
  // the styles the person skipped are left out, is skipped with them.
  const impliedSkip = (stage: ProcessStage): boolean =>
    (stage.kind === "cinematography" || stage.kind === "frame-sheet") &&
    stage.styles !== undefined &&
    stage.observed_in.length === 0;
  const excluded = (stage: ProcessStage): boolean =>
    skippedHere(stage) !== null || impliedSkip(stage);
  let at = -1;
  steps.forEach((stage, index) => {
    if (stageMet(stage, own)) at = index;
  });
  const passed: PassedStage[] = [];
  const skippedByPerson: PieceView["skipped_by_person"] = [];
  steps.forEach((stage, index) => {
    const skip = skippedHere(stage);
    if (skip)
      skippedByPerson.push({
        stage: stage.id,
        words: skip.words,
        for: stage.skipped ? "scope" : "piece",
      });
    if (index >= at || stage.kind === "outside-bungo" || excluded(stage) || stageMet(stage, own))
      return;
    // A rewrite the person accepted without accepting the copy is a flow
    // bungo supports (D-58): the piece did not go on past copy without it.
    if (stage.kind === "copy" && chain.from === "rewrite") return;
    passed.push({
      stage: stage.id,
      pieces: stage.pieces,
      observed_in: stage.observed_in,
      added_by_person: stage.added !== undefined,
    });
  });
  const left = steps.slice(at + 1).filter((stage) => !excluded(stage) && !stageMet(stage, own));
  const candidates = left.filter((stage) => stage.kind !== "outside-bungo");
  const votes = wentNext(others, at === -1 ? null : (steps[at] as ProcessStage), candidates);
  // The stage most pieces went on to, ties in process order; a stage the
  // person added that comes before it in the process is taken first,
  // whatever its count.
  let chosen: (typeof candidates)[number] | undefined;
  for (const stage of candidates)
    if (chosen === undefined || (votes.get(stage.id) ?? 0) > (votes.get(chosen.id) ?? 0))
      chosen = stage;
  const winner = chosen;
  chosen =
    candidates.find(
      (stage) =>
        stage.added !== undefined &&
        winner !== undefined &&
        candidates.indexOf(stage) < candidates.indexOf(winner),
    ) ?? winner;
  let next: NextStage | null = null;
  if (chain.reaction) {
    const { rewrite, reaction } = chain.reaction;
    const id = `rewrite:${rewrite.style.trim()}`;
    const stage = steps.find((s) => s.id === id);
    next = {
      stage: id,
      kind: "rewrite",
      pieces: stage?.pieces ?? 0,
      observed_in: stage?.observed_in ?? [],
      went_next: 0,
      added_by_person: stage?.added !== undefined,
      answers_reaction: { rewrite: rewrite.id, reaction },
      command: `bungo rewrite --story ${story.id} ${flag("style", rewrite.style)} --from-rewrite ${rewrite.id}`,
    };
  } else if (chosen) {
    const lacks = chainLacks(chosen.kind, chain);
    next = {
      stage: chosen.id,
      kind: chosen.kind,
      pieces: chosen.pieces,
      observed_in: chosen.observed_in,
      went_next: votes.get(chosen.id) ?? 0,
      added_by_person: chosen.added !== undefined,
      ...(lacks
        ? {
            missing: {
              record: lacks,
              skipped: skippedByPerson
                .filter((skip) => steps.find((s) => s.id === skip.stage)?.kind === lacks)
                .map((skip) => skip.stage),
            },
          }
        : {}),
      command: stageCommand(chosen, story, chain),
    };
  }
  const nextIndex =
    next === null || chain.reaction ? -1 : left.findIndex((s) => s.id === next.stage);
  const outside: PieceView["outside_before_next"] = (
    nextIndex === -1 ? [] : left.slice(0, nextIndex)
  )
    .filter((stage) => stage.kind === "outside-bungo")
    .map((stage) => ({ stage: stage.id, words: stage.added?.words ?? "" }));
  const inProcess = new Set(steps.map((stage) => stage.id));
  return {
    scope: record.scope,
    of: others.length,
    reached: steps.filter((stage) => stageMet(stage, own)).map((stage) => stage.id),
    at: at === -1 ? null : (steps[at] as ProcessStage).id,
    not_in_process: own.filter(
      (id) =>
        !inProcess.has(id) &&
        !steps.some(
          (stage) => stage.kind === "rewrite" && stage.style === null && id.startsWith("rewrite:"),
        ),
    ),
    next,
    outside_before_next: outside,
    passed_without: passed,
    skipped_by_person: skippedByPerson,
  };
}

/**
 * A cinematography or frame-sheet stage counted again from the other
 * pieces as given (their skipped styles already left out): the pieces it
 * was seen in and how many under each style.
 */
function withStylesLeft<T extends ProcessStage>(stage: T, others: readonly PieceObservation[]): T {
  const styles: Record<string, number> = {};
  const seenIn: string[] = [];
  for (const piece of others) {
    const seen = piece.stages.find((s) => s.stage === stage.id);
    if (seen === undefined) continue;
    seenIn.push(piece.story);
    if (seen.style !== undefined) styles[seen.style] = (styles[seen.style] ?? 0) + 1;
  }
  return { ...stage, observed_in: seenIn.sort(compareText), styles: sortedCounts(styles) };
}

/**
 * The record a stage's command names that the piece's live chain does not
 * have, the earliest of them: the rewrite (to accept or hand off), the
 * handoff (to build from) or the production build (to release); null when
 * the stage names none or the chain has it.
 */
export function chainLacks(
  kind: StageKind,
  chain: Pick<LiveChain, "rewrite" | "handoff" | "build">,
): MissingRecord | null {
  const needs: MissingRecord[] =
    kind === "rewrite-accepted" || kind === "production-handoff" || kind === "video-prompt"
      ? ["rewrite"]
      : kind === "production-build"
        ? ["rewrite", "production-handoff"]
        : kind === "production-release"
          ? ["rewrite", "production-handoff", "production-build"]
          : [];
  const has: Record<MissingRecord, boolean> = {
    rewrite: chain.rewrite !== null,
    "production-handoff": chain.handoff !== null,
    "production-build": chain.build !== null,
  };
  return needs.find((need) => !has[need]) ?? null;
}

/**
 * For each stage left, how many of the other pieces that reached `at` (any
 * piece when `at` is null) went on to it first, of the stages left: each
 * piece names the earliest of them it went through, in its own order.
 */
function wentNext(
  others: readonly PieceObservation[],
  at: StageRef | null,
  left: readonly StageRef[],
): Map<string, number> {
  const votes = new Map<string, number>();
  for (const piece of others) {
    const ids = piece.stages.map((s) => s.stage);
    if (at !== null && !stageMet(at, ids)) continue;
    const first = piece.stages
      .map((seen) => left.find((stage) => stageMet(stage, [seen.stage])))
      .find((stage) => stage !== undefined);
    if (first) votes.set(first.id, (votes.get(first.id) ?? 0) + 1);
  }
  return votes;
}

/**
 * A word on a command line, quoted when it needs to be, so a shell reads
 * it back as the same one word (D-70): in double quotes when nothing in it
 * means anything inside them, else in single quotes.
 */
export function arg(word: string): string {
  if (/^[A-Za-z0-9._:/-]+$/.test(word)) return word;
  // A control character, or one a shell reads inside double quotes, sends it to single quotes.
  const special = /["$`\\!]/.test(word) || Array.from(word).some((c) => c < " " || c === "\x7f");
  if (!special) return `"${word}"`;
  return `'${word.replaceAll("'", "'\\''")}'`;
}

/**
 * An option and its value on a command line (D-70): `--name <value>`, or
 * `--name=<value>` when the value starts with a dash, which bungo would
 * otherwise read as an option of its own.
 */
export function flag(name: string, value: string): string {
  return value.startsWith("-") ? `--${name}=${arg(value)}` : `--${name} ${arg(value)}`;
}

/** The most common style in a count, ties by name; null when there is none. */
function usualStyle(styles: Record<string, number> | undefined): string | null {
  const entries = Object.entries(styles ?? {}).sort(([a, n], [b, m]) => m - n || compareText(a, b));
  return entries[0]?.[0] ?? null;
}

/** The command that does a stage for a piece, with the piece's own ids where it has them. */
export function stageCommand(
  stage: StageRef & { styles?: Record<string, number> },
  story: Pick<Story, "id" | "records">,
  chain: LiveChain = liveChain(story),
): string | null {
  const id = story.id;
  // Only the piece's live chain names ids: never a rewrite of an earlier
  // copy, a handoff of a superseded rewrite or a build of one. Without
  // the id it needs there is no command: a placeholder id cannot be run.
  if (chainLacks(stage.kind, chain) !== null) return null;
  const rewrite = chain.rewrite?.id ?? "";
  const handoff = chain.handoff ?? "";
  const build = chain.build ?? "";
  switch (stage.kind) {
    case "copy":
    case "outside-bungo":
      return null;
    case "series-bible":
      return `bungo series draft --story ${id}`;
    case "rewrite":
      return `bungo rewrite --story ${id} ${stage.style ? flag("style", stage.style) : "--style <style>"}`;
    case "cinematography":
    case "frame-sheet": {
      const style = usualStyle(stage.styles);
      return `bungo rewrite --story ${id} ${style !== null ? flag("style", style) : "--style <style>"}`;
    }
    case "video-prompt":
      return `bungo video-prompt --story ${id} --rewrite ${rewrite}`;
    case "rewrite-accepted":
      return `bungo accept --story ${id} --rewrite ${rewrite}`;
    case "production-handoff":
      return `bungo production handoff --story ${id} --rewrite ${rewrite} --design-tokens-sha256 <sha256> --producer "<who or what>"`;
    case "production-build":
      return `bungo production build --story ${id} --handoff ${handoff} --artifact-sha256 <sha256> --source-ref "<ref>" --producer "<who or what>" --mode production|exploration`;
    case "production-release":
      return `bungo production release --story ${id} --build ${build} --url <url> --visibility private|public|unlisted`;
  }
}

/**
 * Whether the other pieces' records changed since the derive: the record's
 * pieces against a fresh derivation, leaving out the piece being looked at,
 * whose own progress never makes the record stale.
 */
export function staleFor(record: WorkflowRecord, fresh: Derivation, story: string | null): boolean {
  const others = (pieces: readonly PieceObservation[]): PieceObservation[] =>
    pieces.filter((p) => p.story !== story);
  return digestJson(others(record.derived.pieces)) !== digestJson(others(fresh.pieces));
}
