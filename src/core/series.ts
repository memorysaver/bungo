/**
 * Series: one arc told across episodes, each written against a bible
 * (D-38, D-39, D-40, D-41, D-42).
 *
 * A series bible is a first-class ledger record, drafted, felt and accepted
 * exactly like a draft round and like a rewrite: a writer step drafts it
 * from the accepted copy and the person's words, a reviewer step in its own
 * run checks it against the goal, the facts and the arc, and it is final
 * only when a person accepts it. The bible holds the arc, never a second
 * copy of the facts: its fact lock is a reference to the story's material.
 *
 * An episode rewrite binds to an accepted bible with `--series <id>
 * --episode <n>`. The align step checks continuity the way it checks facts:
 * the host supplies the previous episode's script when one exists, and
 * reports a continuity break the way it reports a fact failure. The bible's
 * digest is recorded when the person accepts it; each episode rewrite
 * records the digest it used, and `bungo series show` marks the episodes
 * that no longer match as stale. Nothing is ever rewritten for them, and
 * staleness never blocks a rewrite.
 *
 * No fixed episode count, no fixed episode shape, no branching on an
 * episode number in code: the count and the hooks come from the person's
 * words and the accepted copy. The word `series` for the bible does not
 * rename the `series` layer kind in `src/core/compose.ts`: the layer kind
 * composes rules, the bible is a ledger object, and the two live in
 * different namespaces.
 */
import { digestJson } from "./digest.ts";
import { type DraftStepDef, type DraftStepId, type ReactionRecord } from "./draft.ts";
import { fromPerson, type LedgerRecord, type PersonSource, type Story } from "./next.ts";

/** The file the series step hands in. */
export const SERIES_BIBLE_FILE = "bible.json";
/** The file the series-review step hands in. */
export const SERIES_REVIEW_FILE = "series-review.json";

/** The shape of a bible, as the agents are told it. */
export const SERIES_BIBLE_SHAPE =
  "{\n" +
  '  "schema": "bungo-series/v1",\n' +
  '  "goal_ref": "<the id of the goal the series is for>",\n' +
  '  "logline": "<the arc in one or two sentences>",\n' +
  '  "episodes": [\n' +
  "    {\n" +
  '      "n": 1,\n' +
  '      "hook": "<why it was impossible>",\n' +
  '      "owns": ["<the technical details this episode explains>"]\n' +
  "    }\n" +
  "  ],\n" +
  '  "space": "<the continuous space the episodes share, and how the camera moves through it>",\n' +
  '  "handoffs": ["<what episode 1 ends on and episode 2 starts on>", "..."],\n' +
  '  "facts": "<the shared fact lock, by reference to the story\'s material>"\n' +
  "}";

/** The shape of a bible review, as the agents are told it. */
export const SERIES_REVIEW_SHAPE =
  "{\n" +
  '  "schema": "bungo-series-review/v1",\n' +
  '  "goal_ref": "<the id of the goal the series is for>",\n' +
  '  "fit": "<yes|partly|no>",\n' +
  '  "notes": "<short>",\n' +
  '  "findings": ["<an episode whose hook does not follow the arc, a handoff with no next episode to start on, a fact the bible states that the material does not source>"]\n' +
  "}";

/** One episode of a bible: its number, its hook, and what it owns. */
export interface SeriesEpisode {
  n: number;
  hook: string;
  owns: string[];
}

/** A series bible: the arc, the episodes, the space, the handoffs, the fact lock by reference. */
export interface SeriesBible {
  schema: "bungo-series/v1";
  goal_ref: string | null;
  logline: string;
  episodes: SeriesEpisode[];
  space: string;
  handoffs: string[];
  facts: string;
}

/** What the series-review step says about a bible. */
export interface SeriesReview {
  schema: "bungo-series-review/v1";
  goal_ref: string | null;
  fit: "yes" | "partly" | "no";
  notes: string;
  findings: string[];
}

/**
 * A series record: one bible draft, on the ledger. The digest is recorded
 * when the person accepts it, and stays null until then; the acceptance
 * holds their words. A bible is final only when a person says so.
 */
export interface SeriesRecord {
  type: "series";
  id: string;
  bible: SeriesBible;
  /** Digest of the bible as accepted; null until the person accepts it. */
  digest: string | null;
  accepted: boolean;
  acceptance: {
    verbatim: string;
    source: PersonSource;
    recorded_at: string;
  } | null;
  review: SeriesReview | null;
  runs: string[];
  evidence: string;
}

/** A series record before its runs are done. */
export function newSeriesRecord(input: { id: string; bible: SeriesBible }): SeriesRecord {
  return {
    type: "series",
    id: input.id,
    bible: input.bible,
    digest: null,
    accepted: false,
    acceptance: null,
    review: null,
    runs: [],
    evidence: `story-roadmap/runs/${input.id}`,
  };
}

/** Every series record of a story, oldest first. */
export function seriesOf(records: readonly LedgerRecord[]): SeriesRecord[] {
  return records.filter((record): record is SeriesRecord => record.type === "series");
}

/** The series record with this id, or null. */
export function seriesById(records: readonly LedgerRecord[], id: string): SeriesRecord | null {
  return (
    records.find(
      (record): record is SeriesRecord => record.type === "series" && record.id === id,
    ) ?? null
  );
}

/** The latest bible the person accepted, or null. */
export function latestAcceptedSeries(records: readonly LedgerRecord[]): SeriesRecord | null {
  const accepted = records.filter(
    (record): record is SeriesRecord => record.type === "series" && record.accepted,
  );
  return accepted[accepted.length - 1] ?? null;
}

/** The digest a bible is locked by: the digest of the bible as accepted. */
export function bibleDigest(bible: SeriesBible): string {
  return digestJson(bible);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function fitOf(value: unknown): "yes" | "partly" | "no" | null {
  return value === "yes" || value === "partly" || value === "no" ? value : null;
}

/**
 * The shape problems of a bible, before any check against the goal or the
 * material. A bible with no episodes is not a bible, and an episode with
 * no hook or nothing it owns names nothing to write.
 */
export function validateBible(raw: unknown, goalId: string | null): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["bible.json is not a JSON object"];
  if (raw["schema"] !== "bungo-series/v1") problems.push("bible schema must be bungo-series/v1");
  if (raw["goal_ref"] !== goalId) problems.push("bible goal_ref must name the goal it is for");
  if (!nonEmpty(raw["logline"])) problems.push("bible needs a logline");
  const episodes = raw["episodes"];
  if (!Array.isArray(episodes) || episodes.length === 0) {
    problems.push("bible needs at least one episode");
  } else {
    const seen = new Set<number>();
    for (const [i, episode] of episodes.entries()) {
      if (!isRecord(episode)) {
        problems.push(`episodes[${i}] is not an object`);
        continue;
      }
      const n = episode["n"];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 1)
        problems.push(`episodes[${i}] needs a whole episode number, from 1`);
      else if (seen.has(n)) problems.push(`episodes[${i}] repeats episode ${n}`);
      else seen.add(n);
      if (!nonEmpty(episode["hook"])) problems.push(`episodes[${i}] needs a hook`);
      if (
        !Array.isArray(episode["owns"]) ||
        episode["owns"].length === 0 ||
        !episode["owns"].every((v) => typeof v === "string" && v.trim().length > 0)
      )
        problems.push(`episodes[${i}] needs owns, the details it explains`);
    }
  }
  if (!nonEmpty(raw["space"])) problems.push("bible needs a space setting");
  if (!Array.isArray(raw["handoffs"]) || !raw["handoffs"].every((v) => typeof v === "string"))
    problems.push("handoffs must be a list of text");
  if (!nonEmpty(raw["facts"]))
    problems.push("bible needs a fact lock, by reference to the material");
  return problems;
}

/** The shape problems of a bible review. Its findings are notes, never a verdict. */
export function validateSeriesReview(raw: unknown, goalId: string | null): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["series-review.json is not a JSON object"];
  if (raw["schema"] !== "bungo-series-review/v1")
    problems.push("series-review schema must be bungo-series-review/v1");
  if (raw["goal_ref"] !== goalId)
    problems.push("series-review goal_ref must name the goal it is for");
  if (fitOf(raw["fit"]) === null) problems.push("series-review fit must be yes, partly or no");
  if (!nonEmpty(raw["notes"])) problems.push("series-review needs notes");
  if (!Array.isArray(raw["findings"]) || !raw["findings"].every((v) => typeof v === "string"))
    problems.push("findings must be a list of text");
  return problems;
}

/** The bible of a bible document, as the host holds it. */
export function bibleOf(raw: unknown): SeriesBible | null {
  if (!isRecord(raw) || !Array.isArray(raw["episodes"])) return null;
  const episodes: SeriesEpisode[] = [];
  for (const episode of raw["episodes"]) {
    if (!isRecord(episode) || typeof episode["n"] !== "number") continue;
    episodes.push({
      n: episode["n"],
      hook: typeof episode["hook"] === "string" ? episode["hook"] : "",
      owns: Array.isArray(episode["owns"])
        ? episode["owns"].filter((v): v is string => typeof v === "string")
        : [],
    });
  }
  return {
    schema: "bungo-series/v1",
    goal_ref: typeof raw["goal_ref"] === "string" ? raw["goal_ref"] : null,
    logline: typeof raw["logline"] === "string" ? raw["logline"] : "",
    episodes,
    space: typeof raw["space"] === "string" ? raw["space"] : "",
    handoffs: Array.isArray(raw["handoffs"])
      ? raw["handoffs"].filter((v): v is string => typeof v === "string")
      : [],
    facts: typeof raw["facts"] === "string" ? raw["facts"] : "",
  };
}

/** The bible as text, for handing it to a step and for looking quotes up in. */
export function bibleText(bible: SeriesBible): string {
  return [
    bible.logline,
    ...bible.episodes.flatMap((episode) => [
      `Episode ${episode.n}: ${episode.hook}`,
      ...episode.owns,
    ]),
    bible.space,
    ...bible.handoffs,
    bible.facts,
  ].join("\n");
}

/** The episode of a bible, by number, or null when the bible has no such episode. */
export function episodeOf(bible: SeriesBible, n: number): SeriesEpisode | null {
  return bible.episodes.find((episode) => episode.n === n) ?? null;
}

/**
 * The person's latest reaction to a bible that no later bible answers:
 * the words the next draft of the bible answers. A reaction recorded
 * before the bible, or one that is not the person's own, does not count.
 */
export function latestReactionToSeries(
  story: Pick<Story, "records">,
  seriesId: string,
): ReactionRecord | null {
  const index = story.records.findIndex((r) => r.type === "series" && r.id === seriesId);
  if (index === -1) return null;
  const after = story.records.slice(index + 1);
  // Answered once a newer bible is on record after the reaction.
  const reactions = after.filter(
    (r): r is ReactionRecord =>
      r.type === "reaction" &&
      (r as ReactionRecord).series === seriesId &&
      fromPerson((r as ReactionRecord).source),
  );
  for (const reaction of [...reactions].reverse()) {
    const at = story.records.indexOf(reaction);
    const answered = story.records.slice(at + 1).some((r) => r.type === "series");
    if (!answered) return reaction;
  }
  return null;
}

/** The two steps of a series draft, and how the host runs them. The bible is drafted by the writer's role and checked by the reviewer's role, in a run of its own: the writer never reviews its own bible (rule 3). */
export const SERIES_STEPS: readonly DraftStepDef[] = [
  {
    id: "series",
    module: "series",
    stage: "script",
    role: "writer",
    kind: "content",
    task:
      "Draft the series bible for this story (see the Series bible section of this packet). " +
      "Settle the arc first: the logline, one episode per concept with its hook and the details it owns, " +
      "the continuous space the episodes share, the handoffs between them, and the shared fact lock by reference to the material. " +
      "The count and the hooks come from the person's words and the accepted copy, never from a fixed shape: " +
      "each episode opens with its impossibility and ends on its handoff to the next. " +
      "Keep every fact the material explains, as written; leave out anything the material does not source, " +
      "and never restate a claim the material says is wrong. Never write a second copy of the facts: " +
      "the fact lock names the material, it does not repeat it.",
    required: [SERIES_BIBLE_FILE],
    optional: ["notes.md"],
    shape: SERIES_BIBLE_SHAPE,
    network: false,
  },
  {
    id: "series-review",
    module: "series",
    stage: "script",
    role: "reviewer",
    kind: "review",
    task:
      "Check the series bible against the goal, the material and the arc. You run in your own context and you are never its author. " +
      "First, the arc: does each episode open with its impossibility, own only its own details, and end on a handoff the next episode starts on? " +
      "Then the goal, then the facts: every fact the bible states must be one the material sources, by reference; " +
      "a claim the material says is wrong must not appear. " +
      "List every finding as a note, not a verdict: the person reads the bible either way, and it is final only when they say so.",
    required: [SERIES_REVIEW_FILE],
    optional: ["notes.md"],
    shape: SERIES_REVIEW_SHAPE,
    network: false,
  },
];

/** The step def of a series step, or undefined for any other step. */
export function seriesStep(id: DraftStepId): DraftStepDef | undefined {
  return SERIES_STEPS.find((step) => step.id === id);
}

/**
 * What the host can check mechanically about an episode's continuity, from
 * its own copies of the script, the previous episode's script and the bible.
 * A detail the bible gives to another episode, stated in this episode's
 * script in the bible's own words, is a break. Whether an opening follows
 * the previous episode's ending, and whether an ending hands off to the
 * next, is the align step's judgement: the host hands it both scripts and
 * reports what it lists. Nothing here knows any particular episode or
 * detail; the details are whatever the bible says each episode owns.
 */
export function checkContinuity(input: { script: string; bible: SeriesBible; episode: number }): {
  breaks: string[];
} {
  const breaks: string[] = [];
  const text = input.script.toLowerCase();
  for (const other of input.bible.episodes) {
    if (other.n === input.episode) continue;
    for (const detail of other.owns) {
      const phrase = detail.trim().toLowerCase();
      if (phrase.length === 0) continue;
      if (text.includes(phrase))
        breaks.push(`explains "${detail}", which the bible gives to episode ${other.n}`);
    }
  }
  return { breaks };
}
