/**
 * Technique principles: advice for a stated effect, picked by the person.
 *
 * A technique principle is a skill on the `principles` axis whose entry file
 * carries a `technique:` block in its front matter. The block says which
 * effects the technique helps (a stranger clicks, a reader stays, ...), when
 * it fits, when it does not, what the material has to hold so it does not
 * mislead, the evidence behind it and where it comes from. A rules layer
 * offers techniques by skill id (`"techniques": [...]`). Being offered never
 * composes a technique into any step: only the person's pick does, for the
 * later rounds of one story (docs/design/bungo-design.md D-20).
 *
 * bungo knows no effect and no technique. An effect is a name the offered
 * techniques are tagged with; there is no list of effects here, no default
 * technique and no weight. The order of suggestions comes from the order the
 * layers list techniques in, and from the person's own earlier decisions
 * about them: nothing else.
 *
 * Everything here is pure: the host reads the skills, the layers and the
 * ledger, and passes them in.
 */
import {
  acceptedKind,
  type AcceptanceRecord,
  type DraftRecord,
  type ReactionRecord,
} from "./draft.ts";
import { fromPerson, type LedgerRecord, type PersonSource } from "./next.ts";
import { normalizeItemText } from "./picks.ts";

/** An effect name: lowercase letters, digits and hyphens, starting with a letter. */
export const EFFECT_NAME = /^[a-z][a-z0-9-]*$/;

/** What the `technique:` block of a skill's front matter says. */
export interface TechniqueMeta {
  /** One line the person is shown, and picks the technique by. */
  title: string;
  /** The effects the technique helps, in the order the skill names them. */
  effects: string[];
  /** When it fits. */
  fits: string;
  /** When it does not fit. */
  not_for: string;
  /** What the material has to hold so the technique does not mislead the reader. Absent when it needs nothing. */
  requires?: string;
  /** How strong the evidence is, and what it rests on. */
  evidence: string;
  /** Where the technique comes from. */
  source: string;
  /** Phrases that mark a stated preference the technique works against. */
  clashes: string[];
}

const REQUIRED_KEYS = ["title", "effects", "fits", "not_for", "evidence", "source"] as const;
const OPTIONAL_KEYS = ["requires", "clashes"] as const;
const KEYS: readonly string[] = [...REQUIRED_KEYS, ...OPTIONAL_KEYS];

function unquote(value: string): string {
  const v = value.trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  )
    return v.slice(1, -1);
  return v;
}

/**
 * Read the `technique:` block of a skill's entry file. The block sits in the
 * front matter, at the start of a line, and holds one `key: value` per
 * indented line; values are single lines. `effects` is comma-separated,
 * `clashes` is separated by `|`.
 *
 * Returns `meta: null` and no problems for a file that has no such block: it
 * is not a technique. A block that is there and incomplete is a problem, with
 * every reason listed.
 */
export function parseTechnique(text: string): { meta: TechniqueMeta | null; problems: string[] } {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!front || front[1] === undefined) return { meta: null, problems: [] };
  const lines = front[1].split(/\r?\n/);
  const start = lines.findIndex((line) => /^technique:\s*$/.test(line));
  if (start === -1) return { meta: null, problems: [] };
  const raw = new Map<string, string>();
  const problems: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") continue;
    if (!/^\s/.test(line)) break;
    const match = /^\s+([a-z_]+):(.*)$/.exec(line);
    if (!match) {
      problems.push(`technique: a line is not "key: value": "${line.trim()}"`);
      continue;
    }
    const key = match[1] as string;
    if (!KEYS.includes(key)) {
      problems.push(`technique: unknown key "${key}". Keys: ${KEYS.join(", ")}.`);
      continue;
    }
    if (raw.has(key)) problems.push(`technique: "${key}" is given twice`);
    raw.set(key, unquote(match[2] as string));
  }
  for (const key of REQUIRED_KEYS)
    if ((raw.get(key) ?? "").trim() === "")
      problems.push(`technique: "${key}" is missing or empty`);
  const effects = (raw.get("effects") ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e !== "");
  for (const effect of effects)
    if (!EFFECT_NAME.test(effect))
      problems.push(
        `technique: effect "${effect}" is not a name (lowercase letters, digits and hyphens)`,
      );
  if (new Set(effects).size !== effects.length)
    problems.push("technique: an effect is named twice");
  if (problems.length > 0) return { meta: null, problems };
  const requires = (raw.get("requires") ?? "").trim();
  return {
    meta: {
      title: (raw.get("title") as string).trim(),
      effects,
      fits: (raw.get("fits") as string).trim(),
      not_for: (raw.get("not_for") as string).trim(),
      ...(requires !== "" ? { requires } : {}),
      evidence: (raw.get("evidence") as string).trim(),
      source: (raw.get("source") as string).trim(),
      clashes: (raw.get("clashes") ?? "")
        .split("|")
        .map((c) => c.trim())
        .filter((c) => c !== ""),
    },
    problems: [],
  };
}

/** A technique as a story's layers offer it, read and checked by the host. */
export interface Technique {
  skill: string;
  /** Where it is offered: "<layer>:<id>" of every layer that lists it. */
  offered_by: string[];
  /** The tree digest the lock has for it; null when it is not locked. */
  tree_sha256: string | null;
  /** Null when the skill could not be read as a technique; `problem` says why. */
  meta: TechniqueMeta | null;
  /** Why it cannot be offered now: not registered, on another axis, not locked, changed since the lock, no block. */
  problem?: string;
}

/** The effects the offered techniques name, each with its techniques, in the order they first appear. */
export function effectsOf(catalog: readonly Technique[]): { name: string; techniques: string[] }[] {
  const out = new Map<string, string[]>();
  for (const t of catalog) {
    if (t.meta === null) continue;
    for (const effect of t.meta.effects) out.set(effect, [...(out.get(effect) ?? []), t.skill]);
  }
  return [...out.entries()].map(([name, techniques]) => ({ name, techniques }));
}

/**
 * The effects a person named, matched to the catalog's effect names exactly
 * once whitespace is trimmed. Unknown names are returned apart; nothing is
 * guessed.
 */
export function matchEffects(
  catalog: readonly Technique[],
  named: readonly string[],
): { known: string[]; unknown: string[] } {
  const names = new Set(effectsOf(catalog).map((e) => e.name));
  const known: string[] = [];
  const unknown: string[] = [];
  for (const raw of named) {
    const name = raw.trim();
    if (names.has(name)) {
      if (!known.includes(name)) known.push(name);
    } else unknown.push(raw);
  }
  return { known, unknown };
}

// ---------------------------------------------------------------------------
// The person's choice
// ---------------------------------------------------------------------------

/** A technique as a choice names it: by its title as the person was shown it. */
export interface TechniqueItem {
  skill: string;
  title: string;
  /** The tree digest the lock had when the person was shown it. */
  tree_sha256: string;
  /** Set when the pick was relayed: the title was matched by its text (D-14). */
  matched_by?: "content";
}

/**
 * What a person picked from the technique principles suggested for a story,
 * typed at a terminal or relayed word for word. The latest one counts: its
 * picks are composed into the write and review steps of the later rounds.
 * A choice that picks nothing clears the earlier one.
 */
export interface TechniqueChoiceRecord {
  type: "technique-choice";
  id: string;
  /** The effects the suggestion was made for. */
  effects: string[];
  /** What was suggested, in the order it was shown. */
  offered: TechniqueItem[];
  picked: TechniqueItem[];
  /** Named by the person as set aside. What was neither picked nor set aside is not recorded as either. */
  set_aside: TechniqueItem[];
  /** The person's own words with the choice, unedited. */
  words: string;
  source: PersonSource;
  recorded_at: string;
}

/** The latest technique choice of a story that a person made, or null. */
export function latestTechniqueChoice(
  records: readonly LedgerRecord[],
): TechniqueChoiceRecord | null {
  let found: TechniqueChoiceRecord | null = null;
  for (const record of records)
    if (record.type === "technique-choice" && fromPerson(record.source)) found = record;
  return found;
}

// ---------------------------------------------------------------------------
// History: what the person decided about a technique before
// ---------------------------------------------------------------------------

/** One thing the person did or said that bears on a technique. */
export interface HistoryItem {
  story: string;
  /** The record it comes from. */
  record: string;
  /** The round it is about, when there is one. */
  round?: number;
  at: string;
  /** The person's words with it, unedited; may be empty. */
  words: string;
}

/**
 *   kept       picked again after a round used it
 *   accepted   a round that used it was accepted
 *   dropped    set aside after a round used it
 *   set_aside  set aside before any round used it
 *   said       what the person said in `feel` about a round that used it:
 *              shown next to the technique, never scored
 */
export interface TechniqueHistory {
  kept: HistoryItem[];
  accepted: HistoryItem[];
  dropped: HistoryItem[];
  set_aside: HistoryItem[];
  said: HistoryItem[];
}

function emptyHistory(): TechniqueHistory {
  return { kept: [], accepted: [], dropped: [], set_aside: [], said: [] };
}

/** A story's id and records, as the history is read from them. */
export interface HistoryStory {
  id: string;
  records: readonly LedgerRecord[];
}

/**
 * What the person decided about each technique, across the given stories,
 * read from the ledger in order. Only what a person said counts: choices
 * and reactions from a person (typed or relayed), and acceptances. A replay
 * nobody confirmed is not the person's.
 */
export function techniqueHistories(
  stories: readonly HistoryStory[],
): Map<string, TechniqueHistory> {
  const out = new Map<string, TechniqueHistory>();
  const of = (skill: string): TechniqueHistory => {
    let h = out.get(skill);
    if (!h) {
      h = emptyHistory();
      out.set(skill, h);
    }
    return h;
  };
  for (const story of stories) {
    const used = new Set<string>();
    const roundSkills = new Map<string, { round: number; skills: string[] }>();
    for (const record of story.records) {
      if (record.type === "draft") {
        const skills = (record as DraftRecord).techniques?.skills ?? [];
        roundSkills.set(record.id, { round: record.round, skills });
        for (const skill of skills) used.add(skill);
        continue;
      }
      if (record.type === "technique-choice") {
        if (!fromPerson(record.source)) continue;
        const item = (): HistoryItem => ({
          story: story.id,
          record: record.id,
          at: record.recorded_at,
          words: record.words,
        });
        for (const p of record.picked) if (used.has(p.skill)) of(p.skill).kept.push(item());
        for (const s of record.set_aside)
          (used.has(s.skill) ? of(s.skill).dropped : of(s.skill).set_aside).push(item());
        continue;
      }
      if (record.type === "acceptance") {
        const a = record as AcceptanceRecord;
        const round = roundSkills.get(a.draft);
        // Only a variant the round wrote credits the round's skills; the
        // person's own text and a rewrite are not that round's work (D-58).
        if (!round || !fromPerson(a.source) || acceptedKind(a) !== "variant") continue;
        for (const skill of round.skills)
          of(skill).accepted.push({
            story: story.id,
            record: a.id,
            round: a.round,
            at: a.recorded_at,
            words: a.verbatim,
          });
        continue;
      }
      if (record.type === "reaction") {
        const r = record as ReactionRecord;
        const round = roundSkills.get(r.draft);
        if (!round || !fromPerson(r.source)) continue;
        for (const skill of round.skills)
          of(skill).said.push({
            story: story.id,
            record: r.id,
            round: r.round,
            at: r.recorded_at,
            words: r.words,
          });
      }
    }
  }
  return out;
}

/** The person's decisions for and against a technique, counted the same way every time. */
export function historyScore(history: TechniqueHistory): number {
  return (
    history.kept.length +
    history.accepted.length -
    history.dropped.length -
    history.set_aside.length
  );
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

/** Words of the person's that a technique's `clashes` are looked for in. */
export interface PersonText {
  /** Where they said it, in a few words: "your goal (who it is for)". */
  where: string;
  text: string;
}

/**
 *   stated    a `clashes` phrase is in the person's own words
 *   set-aside the person set this technique aside before
 */
export interface Conflict {
  kind: "stated" | "set-aside";
  where: string;
  /** The person's own characters where the phrase was found, or their words when they set it aside. */
  quote: string;
  /** The technique's phrase that was found. */
  phrase?: string;
}

export interface Suggestion {
  rank: number;
  skill: string;
  title: string;
  /** The effects asked for that this technique helps. */
  serves: string[];
  effects: string[];
  fits: string;
  not_for: string;
  requires?: string;
  evidence: string;
  source: string;
  tree_sha256: string;
  /** kept + accepted - dropped - set aside. */
  score: number;
  /** Why it stands where it stands, in a sentence. */
  why_here: string;
  history: TechniqueHistory;
  conflicts: Conflict[];
}

export interface Withheld {
  skill: string;
  title: string | null;
  serves: string[];
  /** no_material: it requires something from the material and the story has none. unavailable: it cannot be read or is not locked. */
  code: "no_material" | "unavailable";
  why: string;
}

export interface SuggestInput {
  /** The techniques the story's layers offer, in the layers' order. */
  catalog: readonly Technique[];
  /** The effects the person asked for. */
  effects: readonly string[];
  /** The person's own words the clashes are looked for in. */
  words: readonly PersonText[];
  /** True when the story has material to write from. */
  hasMaterial: boolean;
  /** The stories whose decisions count: the same brand, this one included. */
  history: readonly HistoryStory[];
}

export interface SuggestResult {
  effects: string[];
  offered: Suggestion[];
  withheld: Withheld[];
  /** "history" when an earlier decision about an offered technique changed the order; "layers" otherwise. */
  ordered_by: "history" | "layers";
}

/** Where a phrase is in a text, ignoring case; the person's own characters there. */
function findPhrase(text: string, phrase: string): string | null {
  const wanted = normalizeItemText(phrase).toLowerCase();
  if (wanted === "") return null;
  const hay = text.toLowerCase();
  const at = hay.indexOf(wanted);
  if (at === -1) return null;
  return hay.length === text.length ? text.slice(at, at + wanted.length) : phrase;
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function whyHere(history: TechniqueHistory, score: number, anyHistory: boolean): string {
  const parts: string[] = [];
  if (history.kept.length > 0)
    parts.push(`you picked it again ${plural(history.kept.length, "time")} after a round used it`);
  if (history.accepted.length > 0)
    parts.push(`you accepted ${plural(history.accepted.length, "round")} that used it`);
  if (history.dropped.length > 0)
    parts.push(`you set it aside ${plural(history.dropped.length, "time")} after a round used it`);
  if (history.set_aside.length > 0)
    parts.push(`you set it aside ${plural(history.set_aside.length, "time")} before using it`);
  if (parts.length === 0)
    return anyHistory
      ? "You have not decided about this one yet, so it keeps its place in the rules layers' order among the ones you have not decided about."
      : "No earlier decision of yours exists yet, so it is in the order the rules layers list it.";
  return `${parts.join("; ")} (count ${score >= 0 ? "+" : ""}${score}).`.replace(/^./, (c) =>
    c.toUpperCase(),
  );
}

/**
 * Suggest technique principles for the effects a person asked for. Pure and
 * deterministic: the same catalog, words and ledger give the same answer.
 *
 * A technique that helps none of the effects is left out. One that cannot be
 * read or is not locked, or that requires something from the material while
 * the story has no material at all, is withheld with the reason. The rest are
 * offered, each with every conflict found in the person's own words, ordered
 * by the person's earlier decisions (kept and accepted count for, dropped and
 * set aside against), ties in the layers' order.
 */
export function suggestTechniques(input: SuggestInput): SuggestResult {
  const histories = techniqueHistories(input.history);
  const wanted = [...new Set(input.effects.map((e) => e.trim()))];
  const offered: Omit<Suggestion, "rank" | "why_here">[] = [];
  const withheld: Withheld[] = [];
  for (const t of input.catalog) {
    const serves = t.meta ? t.meta.effects.filter((e) => wanted.includes(e)) : [];
    if (t.meta !== null && serves.length === 0) continue;
    if (t.meta === null || t.problem !== undefined || t.tree_sha256 === null) {
      // A technique that cannot be read is withheld, with why: the person should hear why it is missing.
      withheld.push({
        skill: t.skill,
        title: t.meta?.title ?? null,
        serves,
        code: "unavailable",
        why: t.problem ?? "it is not in the skills lock; run `bungo lock`",
      });
      continue;
    }
    const meta = t.meta;
    if (meta.requires !== undefined && !input.hasMaterial) {
      withheld.push({
        skill: t.skill,
        title: meta.title,
        serves,
        code: "no_material",
        why: `It needs this from the material: ${meta.requires} This story has no material yet, so nothing can show it, and a title or an opening built on it would promise what the piece cannot deliver. Attach the material, and it is offered again.`,
      });
      continue;
    }
    const history = histories.get(t.skill) ?? emptyHistory();
    const conflicts: Conflict[] = [];
    for (const phrase of meta.clashes)
      for (const said of input.words) {
        const quote = findPhrase(said.text, phrase);
        if (quote !== null) conflicts.push({ kind: "stated", where: said.where, quote, phrase });
      }
    const lastAside = [...history.dropped, ...history.set_aside].sort((a, b) =>
      a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
    );
    const latest = lastAside[lastAside.length - 1];
    if (latest)
      conflicts.push({
        kind: "set-aside",
        where: `your choice in story ${latest.story} (${latest.at.slice(0, 10)})`,
        quote: latest.words,
      });
    offered.push({
      skill: t.skill,
      title: meta.title,
      serves,
      effects: meta.effects,
      fits: meta.fits,
      not_for: meta.not_for,
      ...(meta.requires !== undefined ? { requires: meta.requires } : {}),
      evidence: meta.evidence,
      source: meta.source,
      tree_sha256: t.tree_sha256,
      score: historyScore(history),
      history,
      conflicts,
    });
  }
  const anyHistory = offered.some(
    (s) =>
      s.history.kept.length +
        s.history.accepted.length +
        s.history.dropped.length +
        s.history.set_aside.length >
      0,
  );
  // A stable sort: equal counts keep the layers' order.
  const ranked = offered
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.score - a.s.score || a.i - b.i)
    .map(({ s }, i) => ({ ...s, rank: i + 1, why_here: whyHere(s.history, s.score, anyHistory) }));
  return {
    effects: wanted,
    offered: ranked,
    withheld,
    ordered_by: anyHistory ? "history" : "layers",
  };
}

// ---------------------------------------------------------------------------
// What a person reads
// ---------------------------------------------------------------------------

function clip(text: string, max = 160): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length <= max ? one : `${one.slice(0, max - 1)}…`;
}

/**
 * The suggestion as a person reads it: the recommendation first, then each
 * technique with why it fits, when it does not and what it rests on, then
 * the conflicts, then what was withheld and why. It says that nothing is
 * applied until the person picks.
 */
export function suggestionLines(result: SuggestResult): string[] {
  const effects = result.effects.join(", ");
  const lines: string[] = [];
  const n = result.offered.length;
  if (n === 0) {
    lines.push(
      `No technique principle is offered for the effect${result.effects.length === 1 ? "" : "s"} ${effects}.${result.withheld.length > 0 ? " The ones that would fit are withheld; the reasons are below." : ""}`,
    );
  } else {
    lines.push(
      `For the effect${result.effects.length === 1 ? "" : "s"} ${effects}, ${plural(n, "technique principle")} ${n === 1 ? "fits" : "fit"}: ${result.offered.map((s) => s.title).join("; ")}.`,
      result.ordered_by === "history"
        ? "They are ordered by what you decided about them before: picked again or accepted counts for one, set aside counts against it. Ties keep the order the rules layers list them in."
        : "No earlier decision of yours about them exists yet, so they are in the order the rules layers list them. Later suggestions are ordered by what you pick and set aside.",
      "These are suggestions only. Nothing is applied until you pick; a pick changes the writer's and the reviewer's instructions for later rounds of this piece only.",
    );
    const withConflict = result.offered.filter((s) => s.conflicts.length > 0);
    if (withConflict.length > 0)
      lines.push(
        `${plural(withConflict.length, "of them conflicts", "of them conflict")} with something you said: ${withConflict.map((s) => s.title).join("; ")}. The conflicts are under each one.`,
      );
  }
  for (const s of result.offered) {
    lines.push(
      "",
      `${s.rank}) ${s.title}   [${s.skill}]`,
      `   Why it is suggested: it helps ${s.serves.join(", ")}, the effect${s.serves.length === 1 ? "" : "s"} you named${s.effects.length > s.serves.length ? ` (it also helps ${s.effects.filter((e) => !s.serves.includes(e)).join(", ")})` : ""}.`,
      `   It fits when: ${s.fits}`,
      `   It does not fit when: ${s.not_for}`,
    );
    if (s.requires !== undefined)
      lines.push(
        `   It needs from the material: ${s.requires} bungo does not check this; the writer is told to use it only where the material shows it.`,
      );
    lines.push(`   Evidence: ${s.evidence}`, `   Source: ${s.source}`, `   Place: ${s.why_here}`);
    for (const said of s.history.said.slice(-2))
      lines.push(
        `   What you said after round ${said.round ?? "?"} of ${said.story}, which used it: "${clip(said.words)}"`,
      );
    for (const c of s.conflicts)
      lines.push(
        c.kind === "stated"
          ? `   Conflict: ${c.where} says "${c.quote}". This technique works against that. It does not fit when: ${s.not_for}`
          : `   Conflict: you set it aside before, in ${c.where}${c.quote.trim() !== "" ? `: "${clip(c.quote)}"` : ""}.`,
      );
  }
  if (result.withheld.length > 0) {
    lines.push("", "Withheld, not offered:");
    for (const w of result.withheld) lines.push(`- ${w.title ?? w.skill}   [${w.skill}]: ${w.why}`);
  }
  return lines;
}
