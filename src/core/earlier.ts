/**
 * What the person said earlier about this piece (D-105).
 *
 * A step used to be given the one reaction it answers. What the person said
 * before that, and what they took and passed over, was on the ledger and
 * reached nobody: a third round did not know what they liked in the first,
 * and a rewrite of the copy they took knew none of it. This reads it back
 * out of the records. Nothing new is stored, and nothing is read into the
 * words: they are carried as said, each with what it was said about.
 */
import type { AcceptanceRecord, ChosenDirection, DraftRecord, ReactionRecord } from "./draft.ts";
import { disowned, feedbackConfirmed, feedbackOf } from "./feedback.ts";
import { fromPerson, type LedgerRecord } from "./next.ts";
import type { RewriteRecord } from "./rewrite.ts";

/** What the words are about, by the records: never read out of the words. */
export type EarlierAbout =
  | { kind: "round"; round: number; draft: string; variants: string[] }
  | { kind: "rewrite"; rewrite: string; style: string | null; episode?: number }
  | { kind: "series"; series: string }
  /** Text of their own, accepted before any round. */
  | { kind: "own-text" };

/** What an acceptance took. */
export type EarlierTook =
  | { kind: "variant"; variant: string; passed_over: string[] }
  | { kind: "own-text"; sha256: string; copy: string }
  | { kind: "rewrite"; rewrite: string };

export interface EarlierWords {
  /** The ledger record the words are in. */
  record: string;
  about: EarlierAbout;
  /** The person's own words, unedited. An acceptance may have none. */
  words: string;
  /** The direction they chose with a reaction; absent when they chose none, and on an acceptance. */
  direction?: Exclude<ChosenDirection, { from: "none" }>;
  /** Set when they took the piece here, not only said how it reads. */
  took?: EarlierTook;
  /** A replay nobody confirmed: where the words are said to come from. */
  replayed_from?: string;
  recorded_at: string;
}

function roundOf(records: readonly LedgerRecord[], draft: string): EarlierAbout | null {
  const record = records.find((r): r is DraftRecord => r.type === "draft" && r.id === draft);
  return record
    ? { kind: "round", round: record.round, draft: record.id, variants: [...record.variants] }
    : null;
}

function rewriteOf(records: readonly LedgerRecord[], id: string): EarlierAbout {
  const record = records.find((r): r is RewriteRecord => r.type === "rewrite" && r.id === id);
  return {
    kind: "rewrite",
    rewrite: id,
    style: record?.style ?? null,
    ...(record?.series ? { episode: record.series.episode } : {}),
  };
}

/**
 * Everything the person said about the piece so far, oldest first: their
 * reactions to rounds, rewrites and bibles, and what they took, except the
 * one reaction a step is given on its own (`answers`). Words a person said
 * are not theirs are left out, and a replay nobody confirmed says so.
 */
export function earlierWords(
  story: { records: readonly LedgerRecord[] },
  answers: string | null,
): EarlierWords[] {
  const { records } = story;
  const out: EarlierWords[] = [];
  for (const record of records) {
    if (record.type === "reaction") {
      const reaction = record as ReactionRecord;
      if (reaction.id === answers || disowned(story, reaction.id)) continue;
      const replay = reaction.source.kind === "replay" ? reaction.source : null;
      if (!replay && !fromPerson(reaction.source)) continue;
      const about: EarlierAbout | null =
        reaction.rewrite !== undefined
          ? rewriteOf(records, reaction.rewrite)
          : reaction.series !== undefined
            ? { kind: "series", series: reaction.series }
            : roundOf(records, reaction.draft);
      if (about === null) continue;
      out.push({
        record: reaction.id,
        about,
        words: reaction.words,
        ...(reaction.direction.from !== "none" ? { direction: reaction.direction } : {}),
        ...(replay && !feedbackConfirmed(feedbackOf(story, reaction.id))
          ? { replayed_from: replay.said_at }
          : {}),
        recorded_at: reaction.recorded_at,
      });
      continue;
    }
    if (record.type !== "acceptance") continue;
    const acceptance = record as AcceptanceRecord;
    if (!fromPerson(acceptance.source)) continue;
    const piece = acceptance.piece ?? { kind: "variant" as const };
    const round = roundOf(records, acceptance.draft);
    if (piece.kind === "variant" && (round === null || round.kind !== "round")) continue;
    out.push({
      record: acceptance.id,
      about:
        piece.kind === "rewrite"
          ? rewriteOf(records, piece.rewrite)
          : (round ?? { kind: "own-text" }),
      words: acceptance.verbatim,
      took:
        piece.kind === "variant"
          ? {
              kind: "variant",
              variant: acceptance.variant,
              passed_over:
                round?.kind === "round"
                  ? round.variants.filter((id) => id !== acceptance.variant)
                  : [],
            }
          : piece.kind === "own-text"
            ? { kind: "own-text", sha256: piece.sha256, copy: piece.copy }
            : { kind: "rewrite", rewrite: piece.rewrite },
      recorded_at: acceptance.recorded_at,
    });
  }
  return out;
}

/** One entry as a packet carries it: the words, and the input that holds the text they are about. */
export interface PacketEarlierWords extends EarlierWords {
  /** Name of the packet input with the text the person read; absent when the host has no copy it can vouch for. */
  read_in?: string;
}

/** What the words were said about, in a few words. */
export function aboutText(entry: EarlierWords): string {
  const { about, took } = entry;
  if (took?.kind === "variant" && about.kind === "round")
    return `Round ${about.round}: they took ${took.variant} as the piece${took.passed_over.length > 0 ? ` and passed over ${took.passed_over.join(", ")}` : ""}`;
  if (took?.kind === "own-text")
    return `${about.kind === "round" ? `After round ${about.round}` : "Before any round"}: they took text of their own as the piece${about.kind === "round" ? `, and none of ${about.variants.join(", ")}` : ""}`;
  switch (about.kind) {
    case "round":
      return `Round ${about.round}: how it read (${about.variants.join(", ")})`;
    case "rewrite":
      return `Rewrite ${about.rewrite}${about.style !== null ? `, in the style ${about.style}` : ""}${about.episode !== undefined ? `, episode ${about.episode}` : ""}: ${took ? "they took it as the piece" : "how it read"}`;
    case "series":
      return `Series bible ${about.series}: how it read`;
    case "own-text":
      return "Text of their own";
  }
}
