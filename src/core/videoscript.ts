/**
 * The fields a script carries for a single-shot video prompt (D-67, D-68),
 * and the host's checks of them: a whole-piece section, beats inside a
 * scene, spoken dialogue, and a dialogue lock. In the mode the whole-piece
 * fields, beats and a stated camera are required. Outside it the fields are
 * checked only on a script that carries a whole-piece section, so a script
 * of a style outside the mode, and a script filed before them, reads and
 * validates as before; null is absent everywhere.
 *
 * Nothing here is a threshold of bungo's own (rule 13): seconds that add up
 * and lines that match are lookups, the way a quoted span is. bungo knows no
 * model and no genre: a card's kind and an expression's name are free words.
 */

/** One beat inside a scene: a range from the scene's start, or a duration. */
export interface Beat {
  seconds?: [number, number];
  duration?: number;
  action: string;
  camera?: string | null;
  /**
   * How long the beat's camera move runs (D-71): through a later beat of
   * the scene, by its index in the scene's beats, or to the scene's
   * "end". Absent, the move is the beat's own.
   */
  camera_through?: number | "end";
  performance?: string | null;
  sound?: string | null;
  /**
   * The one beat of a scene the model is told the second of (D-95): its
   * start, a whole second of the piece. Absent, the beat is told in its
   * place, with no second.
   */
  keyframe?: boolean | null;
}

/** One spoken line: in a scene, seconds from the scene's start; in a lock, from the piece's. */
export interface DialogueLine {
  speaker: string;
  line: string;
  at_seconds?: number;
}

/** Only these lines are spoken; with no_narration, nothing is narrated. */
export interface DialogueLock {
  no_narration: boolean;
  lines: DialogueLine[];
}

/** A character, prop or place card (D-67): written once, by a person in a layer or by the writer for one piece. */
export interface VideoCard {
  id: string;
  kind?: string;
  names: string;
  text: string;
  expressions?: { name: string; text: string }[];
}

/** How the last seconds land: seconds from the piece's start. */
export interface Punchline {
  seconds: [number, number];
  setup: string;
  escalation?: string | null;
  silence?: string | null;
  beat: string;
  reaction: string;
  callback?: string | null;
}

/** The whole-piece section of a script (D-67): global settings, written once. */
export interface PieceSection {
  total_seconds?: number;
  art_direction?: string;
  cards?: string[];
  extra_cards?: VideoCard[];
  performance?: string;
  sound?: string;
  /** Text, or text with when it does not hold (D-73). */
  negatives?: (string | ScopedNegative)[];
  /** What stays the same across the cuts (D-73). */
  continuity?: Continuity;
  dialogue_lock?: DialogueLock;
  punchline?: Punchline;
}

/**
 * A negative with its exception (D-73): what appears nowhere, except when
 * a beat needs it ("no mouth movement" except when the character laughs),
 * so a negative never forbids what a beat requires.
 */
export interface ScopedNegative {
  text: string;
  except?: string;
}

/** The keys a scoped negative may have. */
const NEGATIVE_KEYS = ["text", "except"];

/**
 * What a video model must keep the same from shot to shot (D-73): the
 * space and its screen direction, where the light comes from relative to
 * the set, and which hand holds what. Each is optional text.
 */
export interface Continuity {
  space?: string;
  light?: string;
  hands?: string;
}

/** The keys of piece.continuity. */
export const CONTINUITY_KEYS = ["space", "light", "hands"] as const;

/**
 * What a scene's objects, hands and props are at its start and its end
 * (D-73): "bag in right hand" to "bag on the floor".
 */
export interface SceneState {
  start?: string;
  end?: string;
}

/** The keys of a scene's state. */
export const STATE_KEYS = ["start", "end"] as const;

/** The problems of an object of optional texts with only the given keys (D-73). */
function textsProblems(raw: unknown, keys: readonly string[], where: string): string[] {
  if (!isRecord(raw)) return [`${where} must be an object with ${keys.join(", ")}`];
  const problems: string[] = [];
  for (const key of Object.keys(raw))
    if (!keys.includes(key))
      problems.push(`${where} has "${key}", which it does not take (only ${keys.join(", ")})`);
  for (const key of keys)
    if (!optionalText(raw[key])) problems.push(`${where}.${key} must be text`);
  return problems;
}

/** Such an object as the host holds it: null keys left out (D-73). */
function textsOf<T>(raw: unknown, keys: readonly string[]): T | undefined {
  if (!isRecord(raw)) return undefined;
  const held: Record<string, string> = {};
  for (const key of keys) if (nonEmpty(raw[key])) held[key] = raw[key];
  return held as T;
}

/** A scene's state as the host holds it; undefined when it does not read (D-73). */
export function stateOf(raw: unknown): SceneState | undefined {
  return textsProblems(raw, STATE_KEYS, "state").length === 0
    ? textsOf<SceneState>(raw, STATE_KEYS)
    : undefined;
}

/** A negative's text and exception, whichever shape it was written in (D-73). */
export function negativeOf(raw: string | ScopedNegative): ScopedNegative {
  return typeof raw === "string"
    ? { text: raw }
    : {
        text: raw.text,
        // An exception that says nothing ("none", "n/a", "except none") is
        // no exception (D-74): the negative holds everywhere.
        ...(typeof raw.except === "string" &&
        meaningful(raw.except.trim().replace(/^except\s+/i, ""))
          ? { except: raw.except }
          : {}),
      };
}

/** How the host checks a script for the mode; absent outside it. */
export interface VideoModeOptions {
  /**
   * Every scene states its camera (a camera section, or camera on a beat).
   * Off for the writer when a cinematographer designs the camera after it.
   */
  requireCamera?: boolean;
  /** The ids of the cards in force in the story's layers; each id of piece.cards must be one. */
  cardIds?: readonly string[];
  /**
   * Whether the layers set standing negatives (D-72): then the piece may
   * add none of its own, as its writer is told never to repeat them.
   */
  standingNegatives?: boolean;
}

const EPS = 1e-6;

/**
 * The quick end of how fast a line is said (D-73), used only to warn: a
 * line that needs more time than this cannot fit at any natural pace.
 * A language written without spaces is about 4 to 5 characters a second;
 * one with spaces about 2.5 to 3 words a second.
 */
export const SPEECH_PACE = { characters: 5, words: 3 } as const;

/**
 * Whether a text says something to show (D-72): not empty and not a word
 * for none ("none", "n/a", "-", "null", "nothing"). A camera that says only
 * that is no camera: it never meets the need for one, and the prompt
 * leaves it out.
 */
export function meaningful(value: unknown): value is string {
  return (
    typeof value === "string" &&
    !["", "none", "n/a", "na", "-", "—", "null", "no", "nothing"].includes(
      value
        .trim()
        .toLowerCase()
        .replace(/[.。]$/u, ""),
    )
  );
}

/** The keys a card may have, and an expression; any other key is refused, never dropped silently. */
const CARD_KEYS = ["id", "kind", "names", "text", "expressions"];
const EXPRESSION_KEYS = ["name", "text"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** A field is there when it is neither absent nor null (D-68): null reads as absent. */
function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

/** Optional text: absent, null, or text that is not empty. */
function optionalText(value: unknown): boolean {
  return value === undefined || value === null || nonEmpty(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * A scene's seconds as a number: a positive number, or a number written as
 * text with an optional unit (`6`, `"6"`, `"6.5 s"`). Null when it is not one.
 */
export function secondsOf(value: unknown): number | null {
  if (finite(value)) return value > 0 ? value : null;
  if (typeof value !== "string") return null;
  const match = /^\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds)?\s*$/i.exec(value);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 ? n : null;
}

/**
 * Seconds as a person reads them: no float noise, no trailing zeros, and
 * as fine as the checks' tolerance (D-73), so two seconds the checks tell
 * apart never print as one.
 */
export function fmtSeconds(n: number, digits = 6): string {
  return digits === 6 ? String(Math.round(n * 1e6) / 1e6) : String(Number(n.toFixed(digits)));
}

/** Two spoken lines are the same when their words are, whitespace normalised, and nothing else. */
export function sameLine(a: string, b: string): boolean {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
}

/** The shape problems of one card (D-67), at `where`. A key the card does not have is refused. */
export function videoCardProblems(raw: unknown, where: string): string[] {
  if (!isRecord(raw)) return [`${where} is not an object`];
  const problems: string[] = [];
  for (const key of Object.keys(raw))
    if (!CARD_KEYS.includes(key))
      problems.push(
        `${where} has "${key}", which is not a card field (${CARD_KEYS.join(", ")}); it would be left out of the prompt`,
      );
  for (const field of ["id", "names", "text"] as const)
    if (!nonEmpty(raw[field])) problems.push(`${where} needs ${field}`);
  // Null is absent here too (D-68).
  if (present(raw["kind"]) && !nonEmpty(raw["kind"]))
    problems.push(`${where}.kind must be a word, or left out`);
  const expressions = raw["expressions"];
  if (present(expressions)) {
    if (!Array.isArray(expressions)) problems.push(`${where}.expressions must be a list`);
    else {
      const names = new Set<string>();
      for (const [i, expression] of expressions.entries()) {
        if (!isRecord(expression) || !nonEmpty(expression["name"]) || !nonEmpty(expression["text"]))
          problems.push(`${where}.expressions[${i}] needs a name and text`);
        else if (Object.keys(expression).some((key) => !EXPRESSION_KEYS.includes(key)))
          problems.push(`${where}.expressions[${i}] may have only a name and text`);
        else if (names.has(expression["name"] as string))
          problems.push(`${where}.expressions[${i}] name "${expression["name"]}" is used twice`);
        else names.add(expression["name"] as string);
      }
    }
  }
  return problems;
}

/** A card as the host holds it: its null kind and expressions left out (D-68). */
export function cardOf<T extends VideoCard>(card: T): T {
  const held = { ...card } as Record<string, unknown>;
  for (const key of ["kind", "expressions"]) if (held[key] === null) delete held[key];
  return held as T;
}

/** The shape problems of a list of cards; ids are used once. */
export function videoCardsProblems(raw: unknown, where: string): string[] {
  if (!Array.isArray(raw)) return [`${where} must be a list of cards`];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, card] of raw.entries()) {
    problems.push(...videoCardProblems(card, `${where}[${i}]`));
    if (isRecord(card) && nonEmpty(card["id"])) {
      if (seen.has(card["id"])) problems.push(`${where}[${i}] id "${card["id"]}" is used twice`);
      seen.add(card["id"]);
    }
  }
  return problems;
}

function lineProblems(raw: unknown, where: string): string[] {
  if (!isRecord(raw) || !nonEmpty(raw["speaker"]) || !nonEmpty(raw["line"]))
    return [`${where} needs a speaker and a line`];
  const at = raw["at_seconds"];
  if (present(at) && !(finite(at) && at >= 0))
    return [`${where}.at_seconds must be a number of seconds, or left out`];
  return [];
}

function atOf(raw: unknown): number | null {
  if (!isRecord(raw)) return null;
  const at = raw["at_seconds"];
  return finite(at) && at >= 0 ? at : null;
}

/** A pair of seconds [from, to] with from < to, both at or after 0. */
function rangeOf(value: unknown): [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const [a, b] = value as unknown[];
  if (!finite(a) || !finite(b) || a < 0 || b <= a) return null;
  return [a, b];
}

/** Where each scene sits in the piece, from its start; null where a scene's seconds are not a number. */
export function sceneSpans(scenes: readonly unknown[]): ({ start: number; end: number } | null)[] {
  let at = 0;
  let known = true;
  return scenes.map((scene) => {
    const secs = isRecord(scene) ? secondsOf(scene["timing_seconds"]) : null;
    if (secs === null || !known) {
      known = false;
      return null;
    }
    const span = { start: at, end: at + secs };
    at += secs;
    return span;
  });
}

/** Whether a scene's sound section has a shape the host can read: a bed, cues and optional music. */
function sceneSoundOk(raw: unknown): boolean {
  if (!isRecord(raw) || !nonEmpty(raw["bed"])) return false;
  if (present(raw["music"]) && !nonEmpty(raw["music"])) return false;
  const cues = raw["cues"];
  if (!present(cues)) return true;
  if (!Array.isArray(cues)) return false;
  return cues.every((cue) => {
    if (!isRecord(cue) || !nonEmpty(cue["sound"]) || !nonEmpty(cue["serves"])) return false;
    const at = cue["at"];
    const on = cue["on"];
    return present(at) !== present(on) && (present(at) ? finite(at) || nonEmpty(at) : nonEmpty(on));
  });
}

/** Whether a camera section's colour has the shape the host reads (D-52): three owners and departures. */
export function colourOk(raw: unknown): boolean {
  if (!isRecord(raw)) return false;
  if (!["dominant", "accent", "rest"].every((field) => nonEmpty(raw[field]))) return false;
  const departures = raw["departures"];
  return (
    Array.isArray(departures) &&
    departures.every(
      (d) => isRecord(d) && nonEmpty(d["knob"]) && nonEmpty(d["to"]) && nonEmpty(d["why"]),
    )
  );
}

/** A scene's sound as the host holds it: the section when its shape reads, else nothing (D-68). */
export function sceneSoundOf(raw: unknown):
  | {
      bed: string;
      cues: { at?: number | string; on?: string; sound: string; serves: string }[];
      music?: string | null;
    }
  | undefined {
  if (!sceneSoundOk(raw)) return undefined;
  const sound = raw as Record<string, unknown>;
  return {
    ...(sound as object),
    bed: sound["bed"] as string,
    cues: (Array.isArray(sound["cues"]) ? sound["cues"] : []) as {
      at?: number | string;
      on?: string;
      sound: string;
      serves: string;
    }[],
  };
}

/**
 * The shortest a beat may last (D-75): ten times the tolerance the beats'
 * sum is checked with. The tolerance may take up to a millionth of a
 * second off the last beat where the scene ends, so a beat this long still
 * has a length after it, one that six decimals print apart; a shorter one
 * could be printed, or shown, as no time at all.
 */
export const MIN_BEAT_SECONDS = 10 * EPS;

/**
 * Whether a beat is too short (D-75, D-76): shorter than the minimum by more than
 * floating-point subtraction leaves, so [6.99999, 7] is a beat of the minimum.
 */
function shorterThanMin(seconds: number): boolean {
  return seconds < MIN_BEAT_SECONDS - 1e-9;
}

function tooShort(where: string, seconds: number): string {
  return `${where} lasts ${seconds.toFixed(15).replace(/\.?0+$/, "")} s; a beat lasts at least 0.00001 s`;
}

/** Whether a beat's camera_through names the scene's end or a later beat of it (D-71). */
function throughOk(through: unknown, index: number, count: number): boolean {
  return (
    through === "end" ||
    (typeof through === "number" && Number.isInteger(through) && through > index && through < count)
  );
}

/** A scene's beats as the host holds them: the list when every beat reads, else nothing (D-68). */
export function beatsOf(raw: unknown): Beat[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const beats: Beat[] = [];
  for (const [index, beat] of raw.entries()) {
    if (!isRecord(beat) || !nonEmpty(beat["action"])) return undefined;
    if (!["camera", "performance", "sound"].every((field) => optionalText(beat[field])))
      return undefined;
    const range = present(beat["seconds"]) ? rangeOf(beat["seconds"]) : null;
    const duration = present(beat["duration"]) ? beat["duration"] : null;
    if (present(beat["seconds"]) === present(beat["duration"])) return undefined;
    if (present(beat["seconds"]) && range === null) return undefined;
    if (duration !== null && !(finite(duration) && duration > 0)) return undefined;
    const { seconds: _s, duration: _d, camera_through: through, ...rest } = beat;
    beats.push({
      ...(rest as Omit<Beat, "seconds" | "duration" | "camera_through">),
      ...(range !== null ? { seconds: range } : { duration: duration as number }),
      // A span that does not read is left out: the move is the beat's own.
      ...(throughOk(through, index, raw.length) && meaningful(beat["camera"])
        ? { camera_through: through as number | "end" }
        : {}),
    });
  }
  return beats;
}

/** A scene's spoken lines as the host holds them: the list when every line reads, else nothing (D-68). */
export function dialogueOf(raw: unknown): DialogueLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  if (raw.some((entry) => lineProblems(entry, "").length > 0)) return undefined;
  return raw.map((entry) => {
    const { at_seconds: _at, ...rest } = entry as Record<string, unknown>;
    const at = atOf(entry);
    return {
      ...(rest as { speaker: string; line: string }),
      ...(at !== null ? { at_seconds: at } : {}),
    };
  });
}

/**
 * A script's whole-piece section as the host holds it: the section, with
 * its null fields left out, when it reads; else nothing (D-68).
 */
export function pieceOf(raw: unknown): PieceSection | undefined {
  if (!isRecord(raw)) return undefined;
  if (videoScriptProblems({ piece: raw, scenes: [] }).length > 0) return undefined;
  const held: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) if (present(value)) held[key] = value;
  if (Array.isArray(held["extra_cards"]))
    held["extra_cards"] = (held["extra_cards"] as VideoCard[]).map((card) => cardOf(card));
  if (Array.isArray(held["negatives"]))
    held["negatives"] = (held["negatives"] as (string | ScopedNegative)[]).map((n) =>
      typeof n === "string" ? n : negativeOf(n),
    );
  if (isRecord(held["continuity"]))
    held["continuity"] = textsOf<Continuity>(held["continuity"], CONTINUITY_KEYS);
  if (isRecord(held["dialogue_lock"])) {
    const lock = held["dialogue_lock"];
    held["dialogue_lock"] = {
      ...lock,
      lines: (lock["lines"] as unknown[]).map((line) => {
        const { at_seconds: _at, ...rest } = line as Record<string, unknown>;
        const at = atOf(line);
        return { ...rest, ...(at !== null ? { at_seconds: at } : {}) };
      }),
    };
  }
  return held as PieceSection;
}

/** One spoken thing in a script (D-68): a line of dialogue or a scene's narration, placed in the piece. */
export interface SpokenItem {
  /** The scene's index. */
  scene: number;
  kind: "dialogue" | "narration";
  /** The dialogue entry's index; null for narration. */
  entry: number | null;
  /** Null for narration. */
  speaker: string | null;
  line: string;
  /** The second of the piece it is spoken at; null when only its scene is known. */
  at: number | null;
  /**
   * The second within its scene it is spoken at (D-81): a line's own
   * `at_seconds`, else its lock line's second less the scene's start;
   * null when neither is known.
   */
  within: number | null;
  /** The index of the lock line it speaks; null without a lock. */
  lock: number | null;
}

/**
 * How seconds compare when they order spoken things (D-81): seconds within
 * 1e-12 of each other are one second, as `secondsDigits` takes them, so
 * seconds that differ only by arithmetic (0.3 + 0.6 and 0.9) print as one
 * and never order as two. A run of such seconds is one second, its first,
 * so the comparison is transitive. Returns a key for every second given.
 */
export function asOneSecond(seconds: readonly number[]): (n: number) => number {
  const key = new Map<number, number>();
  let first: number | null = null;
  let last: number | null = null;
  for (const n of [...new Set(seconds)].sort((a, b) => a - b)) {
    if (first === null || last === null || n - last > 1e-12) first = n;
    key.set(n, first);
    last = n;
  }
  return (n) => key.get(n) ?? n;
}

/**
 * The order a script's spoken things are heard in (D-81), the one order
 * the prompt, every display and the quoted text use: by scene, then by
 * the second within the scene (`within`, else `at` where the scene's
 * start is unknown, else the scene's start), seconds compared with
 * `asOneSecond`; at one second, as written: the narration first, then the
 * lines in the scene's order.
 */
export function spokenOrder<T extends SpokenItem>(items: readonly T[]): T[] {
  const when = (item: SpokenItem): number => item.within ?? item.at ?? 0;
  const key = asOneSecond(items.map(when));
  return items
    .map((item, k) => ({ item, k }))
    .sort(
      (a, b) => a.item.scene - b.item.scene || key(when(a.item)) - key(when(b.item)) || a.k - b.k,
    )
    .map(({ item }) => item);
}

/** A dialogue lock whose shape reads; null otherwise. */
function lockOf(raw: Record<string, unknown>): DialogueLock | null {
  const piece = raw["piece"];
  if (!isRecord(piece)) return null;
  const lock = piece["dialogue_lock"];
  if (!isRecord(lock) || typeof lock["no_narration"] !== "boolean") return null;
  const lines = lock["lines"];
  if (!Array.isArray(lines) || lines.some((line) => lineProblems(line, "").length > 0)) return null;
  return { no_narration: lock["no_narration"], lines: lines as DialogueLine[] };
}

/**
 * Where every spoken thing of a script falls, and which lock line it speaks
 * (D-68): one resolution, used to check the lock, to place the lines in
 * the prompt and to warn of lock lines nobody speaks.
 *
 * - A line of dialogue speaks a lock line with the same speaker and words;
 *   narration one with the same words. A locked second must fall inside
 *   the scene, and in the line's own second when the line gives one.
 * - A line with its own second speaks the lock line at exactly that
 *   second, else the nearest one in that second, else one with no second.
 * - Each lock line is spoken once. A spoken thing with no second of its
 *   own that fits lock lines at different seconds is ambiguous and
 *   refused, so it is never placed at one second and checked at another.
 * - A line is placed at its own second, else at its lock line's, else in
 *   its scene.
 */
export function resolveSpoken(raw: Record<string, unknown>): {
  items: SpokenItem[];
  problems: string[];
  unspoken: DialogueLine[];
} {
  const scenes = Array.isArray(raw["scenes"]) ? (raw["scenes"] as unknown[]) : [];
  const spans = sceneSpans(scenes);
  const lock = lockOf(raw);
  const lines = lock?.lines ?? [];
  const used = new Set<number>();
  const problems: string[] = [];
  const at = (k: number): number | null => atOf(lines[k]);
  const secondsText = (ks: readonly number[]): string =>
    ks.map((k) => (at(k) === null ? "no second" : `${fmtSeconds(at(k) as number)} s`)).join(", ");
  // Lock seconds compare as the prompt prints them (D-81).
  const second = asOneSecond(lines.flatMap((_, k) => (at(k) === null ? [] : [at(k) as number])));

  // Lock lines that fit equally well are told apart by what they hold,
  // never by where they stand in the lock (D-71): the earlier second, an
  // untimed line last, then the speaker, then the words; only lines that
  // are the same in all of these fall back to the lock's order, and they
  // are interchangeable.
  const byContent = (a: number, b: number): number => {
    const ta = at(a) === null ? Number.POSITIVE_INFINITY : second(at(a) as number);
    const tb = at(b) === null ? Number.POSITIVE_INFINITY : second(at(b) as number);
    if (ta !== tb) return ta - tb;
    const la = lines[a];
    const lb = lines[b];
    const sa = la?.speaker ?? "";
    const sb = lb?.speaker ?? "";
    if (sa !== sb) return sa < sb ? -1 : 1;
    const wa = la?.line ?? "";
    const wb = lb?.line ?? "";
    if (wa !== wb) return wa < wb ? -1 : 1;
    return a - b;
  };

  const inWindow = (locked: number, span: { start: number; end: number } | null): boolean =>
    span === null || (locked >= span.start - EPS && locked < span.end - EPS);

  /**
   * The lock line a spoken thing speaks, or a problem (D-68). A locked
   * second always falls inside the scene. A line with its own second
   * speaks the lock line at exactly that second, else the nearest one in
   * the same second, else one with no second; a line with no second of its
   * own is refused as ambiguous when it fits lock lines at different
   * seconds.
   */
  const pick = (
    where: string,
    quoted: string,
    matches: number[],
    own: number | null,
    span: { start: number; end: number } | null,
    out: string[],
  ): number | null => {
    if (matches.length === 0) {
      out.push(`${where} ${quoted} is not one of the dialogue lock's lines`);
      return null;
    }
    const open = matches.filter((k) => !used.has(k));
    if (open.length === 0) {
      out.push(
        `${where} ${quoted} is spoken more often than the dialogue lock lists it (${matches.length} time${matches.length > 1 ? "s" : ""})`,
      );
      return null;
    }
    const timed = open.filter((k) => {
      const locked = at(k);
      return locked !== null && inWindow(locked, span);
    });
    const untimed = open.filter((k) => at(k) === null).sort(byContent);
    let chosen: number | undefined;
    if (own !== null) {
      const sameSecond = timed.filter(
        (k) => Math.floor(own + EPS) === Math.floor((at(k) as number) + EPS),
      );
      const distance = (k: number): number => Math.abs((at(k) as number) - own);
      const exact = sameSecond.filter((k) => distance(k) <= EPS).sort(byContent)[0];
      // The least distance first, then the lines within EPS of it told
      // apart by content (D-72): a pairwise "close enough" is not
      // transitive, so it never decides an order on its own.
      const least = Math.min(...sameSecond.map(distance));
      const nearest = sameSecond.filter((k) => distance(k) - least <= EPS).sort(byContent)[0];
      chosen = exact ?? nearest ?? untimed[0];
    } else {
      const fits = [...timed, ...untimed].sort(byContent);
      const seconds = new Set(fits.map((k) => (at(k) === null ? null : second(at(k) as number))));
      if (seconds.size > 1) {
        out.push(
          `${where} ${quoted} fits ${fits.length} of the dialogue lock's lines (${secondsText(fits)}); give it its at_seconds, or give the lock's lines seconds that tell them apart`,
        );
        return null;
      }
      chosen = fits[0];
    }
    if (chosen === undefined) {
      const lockedAt = secondsText(open);
      out.push(
        own !== null
          ? `${where} speaks the locked line ${quoted} at ${fmtSeconds(own)} s; the lock puts it at ${lockedAt}`
          : `${where} speaks the locked line ${quoted} in ${fmtSeconds(span?.start ?? 0)}-${fmtSeconds(span?.end ?? 0)} s; the lock puts it at ${lockedAt}`,
      );
      return null;
    }
    used.add(chosen);
    return chosen;
  };

  // Every spoken thing, in scene order; resolved with the lines that give
  // their own second first, so an exact second is never taken by a line
  // that gives none, and dialogue before narration.
  interface Spoken {
    item: SpokenItem;
    where: string;
    quoted: string;
    matches: number[];
    own: number | null;
    span: { start: number; end: number } | null;
    problems: string[];
  }
  const spoken: Spoken[] = [];
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    const span = spans[i] ?? null;
    const voiceover = scene["voiceover"];
    if (nonEmpty(voiceover)) {
      const narrated: Spoken = {
        item: {
          scene: i,
          kind: "narration",
          entry: null,
          speaker: null,
          line: voiceover,
          at: null,
          within: null,
          lock: null,
        },
        where: `scenes[${i}].voiceover`,
        quoted: `"${voiceover}"`,
        matches: lines.flatMap((line, n) => (sameLine(line.line, voiceover) ? [n] : [])),
        own: null,
        span,
        problems: [],
      };
      if (lock?.no_narration)
        narrated.problems.push(
          `scenes[${i}].voiceover narrates, and the dialogue lock says no narration`,
        );
      spoken.push(narrated);
    }
    const dialogue = scene["dialogue"];
    if (!Array.isArray(dialogue)) continue;
    for (const [j, entry] of dialogue.entries()) {
      if (lineProblems(entry, "").length > 0) continue;
      const line = entry as DialogueLine;
      const ownAt = atOf(entry);
      const own = ownAt !== null && span !== null ? span.start + ownAt : null;
      spoken.push({
        item: {
          scene: i,
          kind: "dialogue",
          entry: j,
          speaker: line.speaker,
          line: line.line,
          at: own,
          within: ownAt,
          lock: null,
        },
        where: `scenes[${i}].dialogue[${j}]`,
        quoted: `"${line.speaker}: ${line.line}"`,
        matches: lines.flatMap((locked, n) =>
          sameLine(locked.speaker, line.speaker) && sameLine(locked.line, line.line) ? [n] : [],
        ),
        own,
        span,
        problems: [],
      });
    }
  }
  if (lock !== null)
    // Lines with their own second first, then untimed dialogue, which
    // names its speaker, then narration, which fits any speaker's line
    // (D-70): what is resolved never depends on the order of the lock.
    for (const s of [
      ...spoken.filter((s) => s.own !== null),
      ...spoken.filter((s) => s.own === null && s.item.kind === "dialogue"),
      ...spoken.filter((s) => s.own === null && s.item.kind === "narration"),
    ]) {
      if (s.item.kind === "narration" && lock.no_narration) continue;
      const k = pick(s.where, s.quoted, s.matches, s.own, s.span, s.problems);
      s.item.lock = k;
      if (s.item.at === null && k !== null) s.item.at = at(k);
      if (s.item.within === null && s.item.at !== null && s.span !== null)
        s.item.within = s.item.at - s.span.start;
    }
  const items = spoken.map((s) => s.item);
  for (const s of spoken) problems.push(...s.problems);
  return {
    items,
    problems,
    unspoken: lock === null ? [] : lines.filter((_, k) => !used.has(k)),
  };
}

/**
 * The problems of a script's video fields (D-67, D-68). In the mode the
 * whole-piece fields, numeric seconds, beats on every scene, performance on
 * at least one beat and, with `requireCamera`, a camera on every scene are
 * required. Outside it (`mode` undefined) a script is checked only when it
 * carries a whole-piece section, and then only the fields present. Null is
 * absent. `voiceover` is never required.
 */
export function videoScriptProblems(
  raw: Record<string, unknown>,
  mode?: VideoModeOptions,
): string[] {
  const problems: string[] = [];
  const inMode = mode !== undefined;
  if (!inMode && !present(raw["piece"])) return problems;
  const scenes = Array.isArray(raw["scenes"]) ? (raw["scenes"] as unknown[]) : [];
  let piece: Record<string, unknown> | null = null;
  if (present(raw["piece"])) {
    if (isRecord(raw["piece"])) piece = raw["piece"];
    else problems.push("piece must be an object: the whole-piece section");
  } else
    problems.push(
      "script needs a piece section: a single-shot video prompt states the whole piece once (total_seconds, art_direction, sound, negatives, punchline), never in scene 1",
    );

  // The whole-piece section.
  let total: number | null = null;
  if (piece !== null) {
    const given = piece["total_seconds"];
    if (present(given)) {
      if (finite(given) && given > 0) total = given;
      else problems.push("piece.total_seconds must be a number of seconds");
    } else if (inMode) problems.push("piece needs total_seconds");
    for (const field of ["art_direction", "performance", "sound"] as const)
      if (!optionalText(piece[field])) problems.push(`piece.${field} must be text`);
    if (inMode)
      for (const field of ["art_direction", "sound"] as const)
        if (!nonEmpty(piece[field])) problems.push(`piece needs ${field}`);
    const negatives = piece["negatives"];
    const needsOwn = inMode && mode?.standingNegatives !== true;
    if (!present(negatives)) {
      if (needsOwn) problems.push("piece needs negatives: at least one thing that appears nowhere");
    } else if (
      !Array.isArray(negatives) ||
      negatives.some(
        (n) =>
          !nonEmpty(n) &&
          !(
            isRecord(n) &&
            Object.keys(n).every((key) => NEGATIVE_KEYS.includes(key)) &&
            nonEmpty(n["text"]) &&
            optionalText(n["except"])
          ),
      )
    )
      problems.push(
        'piece.negatives must be a list of text, or of { "text", "except" } where a beat needs what it rules out',
      );
    else if (needsOwn && negatives.length === 0)
      problems.push("piece needs negatives: at least one thing that appears nowhere");
    if (present(piece["continuity"]))
      problems.push(...textsProblems(piece["continuity"], CONTINUITY_KEYS, "piece.continuity"));
    const cards = piece["cards"];
    const extra = piece["extra_cards"];
    const extraIds = new Set<string>();
    if (present(extra)) {
      problems.push(...videoCardsProblems(extra, "piece.extra_cards"));
      if (Array.isArray(extra))
        for (const card of extra)
          if (isRecord(card) && nonEmpty(card["id"])) extraIds.add(card["id"]);
    }
    if (present(cards)) {
      if (
        !Array.isArray(cards) ||
        cards.some((id) => !nonEmpty(id)) ||
        new Set(cards).size !== cards.length
      )
        problems.push("piece.cards must be a list of card ids, each once");
      else
        for (const id of cards as string[]) {
          if (extraIds.has(id))
            problems.push(
              `piece.cards names "${id}", which piece.extra_cards also defines; a card is defined once`,
            );
          else if (mode?.cardIds !== undefined && !mode.cardIds.includes(id))
            problems.push(
              `piece.cards names "${id}", which is no video_prompt card of the story's rules layers`,
            );
        }
    }
    if (mode?.cardIds !== undefined)
      for (const id of extraIds)
        if (mode.cardIds.includes(id))
          problems.push(
            `piece.extra_cards defines "${id}", which is already a card of the rules layers: cite it in piece.cards`,
          );
  }

  // A locked second or a punchline is placed in the piece's time, which
  // only numeric scene seconds give (D-70): without them its window could
  // not be checked, so a script that carries one needs them.
  const lockLines =
    piece !== null && isRecord(piece["dialogue_lock"]) ? piece["dialogue_lock"]["lines"] : null;
  const placedInTime =
    piece !== null &&
    (present(piece["punchline"]) ||
      (Array.isArray(lockLines) && lockLines.some((line) => atOf(line) !== null)));

  // Scenes: numeric seconds where they are needed, ids once, beats, dialogue, camera, sound.
  let sum = 0;
  let allNumeric = true;
  let anyPerformance = false;
  const ids = new Set<string>();
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    // Every part of the prompt names its scene: in the mode a scene id is used once (D-70).
    if (inMode && typeof scene["id"] === "string") {
      if (ids.has(scene["id"]))
        problems.push(
          `scenes[${i}].id "${scene["id"]}" is used by an earlier scene; each scene has its own id`,
        );
      ids.add(scene["id"]);
    }
    if (present(scene["state"]))
      problems.push(...textsProblems(scene["state"], STATE_KEYS, `scenes[${i}].state`));
    const secs = secondsOf(scene["timing_seconds"]);
    if (secs === null) allNumeric = false;
    else sum += secs;
    const beats = present(scene["beats"]) ? scene["beats"] : undefined;
    // A line given its own second is placed in the scene's time (D-71).
    const timedLine =
      piece !== null &&
      Array.isArray(scene["dialogue"]) &&
      scene["dialogue"].some((entry) => atOf(entry) !== null);
    if (
      secs === null &&
      (beats !== undefined || total !== null || inMode || placedInTime || timedLine)
    )
      problems.push(
        `scenes[${i}].timing_seconds must be a number of seconds ${beats !== undefined ? "when the scene has beats" : total !== null ? "when the piece has a total" : inMode ? "in a single-shot video prompt" : placedInTime ? "when the piece places a locked line or a punchline in time" : "when one of its lines has at_seconds"}`,
      );
    // The model is given each shot's seconds as whole numbers (D-95), so a
    // shot has them; a beat inside it may start anywhere.
    if (inMode && secs !== null && !Number.isInteger(secs))
      problems.push(
        `scenes[${i}].timing_seconds is ${secs}; in a single-shot video prompt a scene lasts a whole number of seconds, because the model prompt gives each shot as whole seconds ("5–10 s"). Make it ${secs < 1 ? "1" : `${Math.floor(secs)} or ${Math.ceil(secs)}`}, let its beats add up to that (a beat may still end on a decimal), and piece.total_seconds with it`,
      );
    if (beats === undefined) {
      if (inMode) problems.push(`scenes[${i}] needs beats: what happens, second by second`);
    } else if (!Array.isArray(beats) || beats.length === 0)
      problems.push(`scenes[${i}].beats must be a list of beats, at least one`);
    else {
      let cursor = 0;
      let shapeOk = true;
      const keyframes: number[] = [];
      for (const [j, beat] of beats.entries()) {
        const where = `scenes[${i}].beats[${j}]`;
        if (!isRecord(beat)) {
          problems.push(`${where} is not an object`);
          shapeOk = false;
          continue;
        }
        if (!nonEmpty(beat["action"])) problems.push(`${where} needs an action: what happens`);
        for (const field of ["camera", "performance", "sound"] as const)
          if (!optionalText(beat[field])) problems.push(`${where}.${field} must be text or null`);
        if (meaningful(beat["performance"])) anyPerformance = true;
        const through = beat["camera_through"];
        if (present(through)) {
          if (!meaningful(beat["camera"]))
            problems.push(`${where}.camera_through needs the beat's camera: the move that runs on`);
          else if (!throughOk(through, j, beats.length))
            problems.push(
              `${where}.camera_through must be "end" or the index of a later beat of the scene${j + 1 < beats.length ? ` (${j + 1}${j + 2 < beats.length ? ` to ${beats.length - 1}` : ""})` : ""}`,
            );
        }
        const keyframe = beat["keyframe"];
        if (present(keyframe) && typeof keyframe !== "boolean")
          problems.push(`${where}.keyframe must be true, false or null`);
        else if (keyframe === true) {
          keyframes.push(j);
          if (inMode && shapeOk && Math.abs(cursor - Math.round(cursor)) > EPS)
            problems.push(
              `${where} is the scene's keyframe and starts at ${fmtSeconds(cursor)} s; the model is told its second, so it starts at a whole one. Move its start to ${Math.round(cursor)} s, or leave keyframe out: the beat is then told in its place, with no second`,
            );
        }
        const hasRange = present(beat["seconds"]);
        const hasDuration = present(beat["duration"]);
        if (hasRange === hasDuration) {
          problems.push(
            `${where} needs seconds (a range from the scene's start) or a duration, never both`,
          );
          shapeOk = false;
          continue;
        }
        if (hasRange) {
          const range = rangeOf(beat["seconds"]);
          if (range === null) {
            problems.push(`${where}.seconds must be [from, to] in seconds, from before to`);
            shapeOk = false;
            continue;
          }
          if (Math.abs(range[0] - cursor) > EPS) {
            problems.push(
              j === 0
                ? `${where} starts at ${fmtSeconds(range[0])} s; the scene's first beat starts at 0 s`
                : `${where} starts at ${fmtSeconds(range[0])} s; the beat before it ends at ${fmtSeconds(cursor)} s`,
            );
            shapeOk = false;
          }
          // A beat runs from where the one before it ends to its own end,
          // as the prompt places it (D-76): the length checked is that one.
          const length = Math.min(range[1] - range[0], range[1] - cursor);
          if (shorterThanMin(length)) problems.push(tooShort(where, length));
          cursor = range[1];
        } else {
          const duration = beat["duration"];
          if (!finite(duration) || duration <= 0) {
            problems.push(`${where}.duration must be a number of seconds`);
            shapeOk = false;
            continue;
          }
          if (shorterThanMin(duration)) problems.push(tooShort(where, duration));
          cursor += duration;
        }
      }
      if (inMode && keyframes.length > 1)
        problems.push(
          `scenes[${i}] marks ${keyframes.length} beats as its keyframe (${keyframes.join(", ")}); a scene has at most one, the moment that has to fall on its second`,
        );
      if (shapeOk && secs !== null && Math.abs(cursor - secs) > EPS)
        problems.push(
          `scenes[${i}].beats add up to ${fmtSeconds(cursor)} seconds; the scene lasts ${fmtSeconds(secs)}`,
        );
    }
    const dialogue = present(scene["dialogue"]) ? scene["dialogue"] : undefined;
    if (dialogue !== undefined) {
      if (!Array.isArray(dialogue)) problems.push(`scenes[${i}].dialogue must be a list of lines`);
      else
        for (const [j, entry] of dialogue.entries()) {
          const where = `scenes[${i}].dialogue[${j}]`;
          const shape = lineProblems(entry, where);
          problems.push(...shape);
          if (shape.length === 0 && secs !== null) {
            // A line at the scene's last second is the next scene's: inside means before the end.
            const at = atOf(entry);
            if (at !== null && at >= secs - EPS)
              problems.push(
                `${where}.at_seconds ${fmtSeconds(at)} is outside the scene's ${fmtSeconds(secs)} seconds (from 0, before ${fmtSeconds(secs)})`,
              );
          }
        }
    }
    // A sound or colour section the host cannot read is a problem here,
    // never a crash later (D-68).
    if (present(scene["sound"]) && !sceneSoundOk(scene["sound"]))
      problems.push(
        `scenes[${i}].sound must have a bed, and cues each with a sound, what it serves and at (a second) or on (a quoted span)`,
      );
    const camera = scene["camera"];
    if (isRecord(camera) && present(camera["colour"]) && !colourOk(camera["colour"]))
      problems.push(
        `scenes[${i}].camera.colour must have dominant, accent and rest, and departures each with a knob, to and why`,
      );
    if (inMode && mode?.requireCamera === true) {
      // A placeholder ("none", "n/a") is no camera (D-72).
      const beatCamera =
        Array.isArray(beats) && beats.some((b) => isRecord(b) && meaningful(b["camera"]));
      const sectionCamera =
        isRecord(camera) && (meaningful(camera["shot_size"]) || meaningful(camera["camera_move"]));
      if (!sectionCamera && !beatCamera)
        problems.push(
          `scenes[${i}] needs a camera: a camera section, or camera on a beat, that names the shot or the move (not "none")`,
        );
    }
  }
  if (total !== null && allNumeric && scenes.length > 0 && Math.abs(sum - total) > EPS)
    problems.push(
      `the scenes add up to ${fmtSeconds(sum)} seconds; piece.total_seconds is ${fmtSeconds(total)}`,
    );
  if (inMode && scenes.length > 0 && !anyPerformance)
    problems.push(
      'at least one beat needs performance: how a character times and shows it (not "none")',
    );
  const length = total ?? (allNumeric && scenes.length > 0 ? sum : null);

  if (piece !== null) {
    // The punchline: how the last seconds land, inside the piece.
    const punchline = piece["punchline"];
    if (!present(punchline)) {
      if (inMode) problems.push("piece needs a punchline: how the last seconds land");
    } else if (!isRecord(punchline))
      problems.push("piece.punchline must be an object with seconds, setup, beat and reaction");
    else {
      const range = rangeOf(punchline["seconds"]);
      if (range === null)
        problems.push(
          "piece.punchline.seconds must be [from, to] in seconds from the piece's start",
        );
      else if (length !== null && range[1] > length + EPS)
        problems.push(
          `piece.punchline.seconds end at ${fmtSeconds(range[1])} s; the piece lasts ${fmtSeconds(length)}`,
        );
      // A window that starts at the piece's end, within the tolerance, has no time in it (D-76).
      else if (length !== null && range[0] >= length - EPS)
        problems.push(
          `piece.punchline.seconds start at ${fmtSeconds(range[0])} s; the piece ends at ${fmtSeconds(length)} s, so a punchline starts before it`,
        );
      for (const field of ["setup", "beat", "reaction"] as const)
        if (!nonEmpty(punchline[field])) problems.push(`piece.punchline needs ${field}`);
      for (const field of ["escalation", "silence", "callback"] as const)
        if (!optionalText(punchline[field]))
          problems.push(`piece.punchline.${field} must be text or null`);
    }

    // The dialogue lock: only these lines are spoken.
    const lock = piece["dialogue_lock"];
    if (present(lock)) {
      if (
        !isRecord(lock) ||
        typeof lock["no_narration"] !== "boolean" ||
        !Array.isArray(lock["lines"])
      )
        problems.push(
          "piece.dialogue_lock needs no_narration (true or false) and lines, the only lines spoken",
        );
      else {
        const lines = lock["lines"] as unknown[];
        let linesOk = true;
        for (const [k, line] of lines.entries()) {
          const shape = lineProblems(line, `piece.dialogue_lock.lines[${k}]`);
          if (shape.length > 0) linesOk = false;
          problems.push(...shape);
          if (shape.length === 0 && length !== null) {
            const at = atOf(line);
            if (at !== null && at >= length - EPS)
              problems.push(
                `piece.dialogue_lock.lines[${k}].at_seconds ${fmtSeconds(at)} is outside the piece's ${fmtSeconds(length)} seconds`,
              );
          }
        }
        if (linesOk) problems.push(...resolveSpoken(raw).problems);
      }
    }
  }
  return problems;
}

/** The lock's lines nobody speaks: a warning of the assembly, never a refusal. */
export function unspokenLockLines(raw: Record<string, unknown>): DialogueLine[] {
  return resolveSpoken(raw).unspoken;
}
