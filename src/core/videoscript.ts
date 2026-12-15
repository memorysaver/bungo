/**
 * The fields a script carries for a single-shot video prompt (D-67), and the
 * host's checks of them: a whole-piece section, beats inside a scene, spoken
 * dialogue, and a dialogue lock. Every field is optional outside the mode,
 * so a script without them reads and validates as before; in the mode the
 * whole-piece fields, beats and a stated camera are required.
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
  performance?: string | null;
  sound?: string | null;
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
  negatives?: string[];
  dialogue_lock?: DialogueLock;
  punchline?: Punchline;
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
}

const EPS = 1e-6;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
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

/** Seconds as a person reads them: no float noise, no trailing zeros. */
export function fmtSeconds(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}

/** Two spoken lines are the same when their words are, whitespace normalised, and nothing else. */
export function sameLine(a: string, b: string): boolean {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
}

/** The shape problems of one card (D-67), at `where`. */
export function videoCardProblems(raw: unknown, where: string): string[] {
  if (!isRecord(raw)) return [`${where} is not an object`];
  const problems: string[] = [];
  for (const field of ["id", "names", "text"] as const)
    if (!nonEmpty(raw[field])) problems.push(`${where} needs ${field}`);
  if (raw["kind"] !== undefined && !nonEmpty(raw["kind"]))
    problems.push(`${where}.kind must be a word, or left out`);
  const expressions = raw["expressions"];
  if (expressions !== undefined) {
    if (!Array.isArray(expressions)) problems.push(`${where}.expressions must be a list`);
    else {
      const names = new Set<string>();
      for (const [i, expression] of expressions.entries()) {
        if (!isRecord(expression) || !nonEmpty(expression["name"]) || !nonEmpty(expression["text"]))
          problems.push(`${where}.expressions[${i}] needs a name and text`);
        else if (names.has(expression["name"] as string))
          problems.push(`${where}.expressions[${i}] name "${expression["name"]}" is used twice`);
        else names.add(expression["name"] as string);
      }
    }
  }
  return problems;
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
  if (at !== undefined && at !== null && !(finite(at) && at >= 0))
    return [`${where}.at_seconds must be a number of seconds, or left out`];
  return [];
}

function atOf(raw: Record<string, unknown>): number | null {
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

/**
 * The problems of a script's video fields (D-67). Outside the mode
 * (`mode` undefined) only the fields present are checked; in the mode the
 * whole-piece fields, numeric seconds, beats on every scene, performance on
 * at least one beat and, with `requireCamera`, a camera on every scene are
 * required too. `voiceover` is never required.
 */
export function videoScriptProblems(
  raw: Record<string, unknown>,
  mode?: VideoModeOptions,
): string[] {
  const problems: string[] = [];
  const inMode = mode !== undefined;
  const scenes = Array.isArray(raw["scenes"]) ? (raw["scenes"] as unknown[]) : [];
  let piece: Record<string, unknown> | null = null;
  if (raw["piece"] !== undefined) {
    if (isRecord(raw["piece"])) piece = raw["piece"];
    else problems.push("piece must be an object: the whole-piece section");
  }
  if (inMode && piece === null && raw["piece"] === undefined)
    problems.push(
      "script needs a piece section: a single-shot video prompt states the whole piece once (total_seconds, art_direction, sound, negatives, punchline), never in scene 1",
    );

  // The whole-piece section.
  let total: number | null = null;
  if (piece !== null) {
    const given = piece["total_seconds"];
    if (given !== undefined) {
      if (finite(given) && given > 0) total = given;
      else problems.push("piece.total_seconds must be a number of seconds");
    } else if (inMode) problems.push("piece needs total_seconds");
    for (const field of ["art_direction", "performance", "sound"] as const)
      if (!optionalText(piece[field])) problems.push(`piece.${field} must be text`);
    if (inMode)
      for (const field of ["art_direction", "sound"] as const)
        if (!nonEmpty(piece[field])) problems.push(`piece needs ${field}`);
    const negatives = piece["negatives"];
    if (negatives === undefined) {
      if (inMode) problems.push("piece needs negatives: at least one thing that appears nowhere");
    } else if (!Array.isArray(negatives) || negatives.some((n) => !nonEmpty(n)))
      problems.push("piece.negatives must be a list of text");
    else if (inMode && negatives.length === 0)
      problems.push("piece needs negatives: at least one thing that appears nowhere");
    const cards = piece["cards"];
    const extra = piece["extra_cards"];
    const extraIds = new Set<string>();
    if (extra !== undefined) {
      problems.push(...videoCardsProblems(extra, "piece.extra_cards"));
      if (Array.isArray(extra))
        for (const card of extra)
          if (isRecord(card) && nonEmpty(card["id"])) extraIds.add(card["id"]);
    }
    if (cards !== undefined) {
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

  // Scenes: numeric seconds where they are needed, beats, dialogue, camera.
  const spans = sceneSpans(scenes);
  let sum = 0;
  let allNumeric = true;
  let anyPerformance = false;
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    const secs = secondsOf(scene["timing_seconds"]);
    if (secs === null) allNumeric = false;
    else sum += secs;
    const beats = scene["beats"];
    if (secs === null && (beats !== undefined || total !== null || inMode))
      problems.push(
        `scenes[${i}].timing_seconds must be a number of seconds ${beats !== undefined ? "when the scene has beats" : total !== null ? "when the piece has a total" : "in a single-shot video prompt"}`,
      );
    if (beats === undefined) {
      if (inMode) problems.push(`scenes[${i}] needs beats: what happens, second by second`);
    } else if (!Array.isArray(beats) || beats.length === 0)
      problems.push(`scenes[${i}].beats must be a list of beats, at least one`);
    else {
      let cursor = 0;
      let shapeOk = true;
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
        if (nonEmpty(beat["performance"])) anyPerformance = true;
        const hasRange = beat["seconds"] !== undefined;
        const hasDuration = beat["duration"] !== undefined;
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
          cursor = range[1];
        } else {
          const duration = beat["duration"];
          if (!finite(duration) || duration <= 0) {
            problems.push(`${where}.duration must be a number of seconds`);
            shapeOk = false;
            continue;
          }
          cursor += duration;
        }
      }
      if (shapeOk && secs !== null && Math.abs(cursor - secs) > EPS)
        problems.push(
          `scenes[${i}].beats add up to ${fmtSeconds(cursor)} seconds; the scene lasts ${fmtSeconds(secs)}`,
        );
    }
    const dialogue = scene["dialogue"];
    if (dialogue !== undefined) {
      if (!Array.isArray(dialogue)) problems.push(`scenes[${i}].dialogue must be a list of lines`);
      else
        for (const [j, entry] of dialogue.entries()) {
          const where = `scenes[${i}].dialogue[${j}]`;
          const shape = lineProblems(entry, where);
          problems.push(...shape);
          if (shape.length === 0 && secs !== null) {
            const at = atOf(entry as Record<string, unknown>);
            if (at !== null && at > secs + EPS)
              problems.push(
                `${where}.at_seconds ${fmtSeconds(at)} is outside the scene's ${fmtSeconds(secs)} seconds`,
              );
          }
        }
    }
    if (inMode && mode?.requireCamera === true) {
      const beatCamera =
        Array.isArray(beats) && beats.some((b) => isRecord(b) && nonEmpty(b["camera"]));
      if (scene["camera"] === undefined && !beatCamera)
        problems.push(`scenes[${i}] needs a camera: a camera section, or camera on a beat`);
    }
  }
  if (total !== null && allNumeric && scenes.length > 0 && Math.abs(sum - total) > EPS)
    problems.push(
      `the scenes add up to ${fmtSeconds(sum)} seconds; piece.total_seconds is ${fmtSeconds(total)}`,
    );
  if (inMode && scenes.length > 0 && !anyPerformance)
    problems.push("at least one beat needs performance: how a character times and shows it");
  const length = total ?? (allNumeric && scenes.length > 0 ? sum : null);

  if (piece !== null) {
    // The punchline: how the last seconds land, inside the piece.
    const punchline = piece["punchline"];
    if (punchline === undefined) {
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
      for (const field of ["setup", "beat", "reaction"] as const)
        if (!nonEmpty(punchline[field])) problems.push(`piece.punchline needs ${field}`);
      for (const field of ["escalation", "silence", "callback"] as const)
        if (!optionalText(punchline[field]))
          problems.push(`piece.punchline.${field} must be text or null`);
    }

    // The dialogue lock: only these lines are spoken.
    const lock = piece["dialogue_lock"];
    if (lock !== undefined) {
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
            const at = atOf(line as Record<string, unknown>);
            if (at !== null && at >= length - EPS)
              problems.push(
                `piece.dialogue_lock.lines[${k}].at_seconds ${fmtSeconds(at)} is outside the piece's ${fmtSeconds(length)} seconds`,
              );
          }
        }
        if (linesOk)
          problems.push(
            ...lockProblems(scenes, spans, lines as DialogueLine[], lock["no_narration"]),
          );
      }
    }
  }
  return problems;
}

/** Whether the script's spoken text stays inside a well-shaped lock. */
function lockProblems(
  scenes: readonly unknown[],
  spans: readonly ({ start: number; end: number } | null)[],
  lines: readonly DialogueLine[],
  noNarration: boolean,
): string[] {
  const problems: string[] = [];
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    const voiceover = scene["voiceover"];
    if (nonEmpty(voiceover)) {
      if (noNarration)
        problems.push(`scenes[${i}].voiceover narrates, and the dialogue lock says no narration`);
      else if (!lines.some((line) => sameLine(line.line, voiceover)))
        problems.push(
          `scenes[${i}].voiceover "${voiceover}" is not one of the dialogue lock's lines`,
        );
    }
    const dialogue = scene["dialogue"];
    if (!Array.isArray(dialogue)) continue;
    const span = spans[i] ?? null;
    for (const [j, entry] of dialogue.entries()) {
      if (lineProblems(entry, "").length > 0) continue;
      const spoken = entry as DialogueLine;
      const where = `scenes[${i}].dialogue[${j}]`;
      const locked = lines.filter(
        (line) => sameLine(line.speaker, spoken.speaker) && sameLine(line.line, spoken.line),
      );
      if (locked.length === 0) {
        problems.push(
          `${where} "${spoken.speaker}: ${spoken.line}" is not one of the dialogue lock's lines`,
        );
        continue;
      }
      // A locked second: the line is spoken in that second of the piece.
      const seconds = locked
        .map((line) => atOf(line as unknown as Record<string, unknown>))
        .filter((at): at is number => at !== null);
      if (seconds.length === 0 || span === null) continue;
      const at = atOf(entry as Record<string, unknown>);
      if (at !== null) {
        const abs = span.start + at;
        if (!seconds.some((s) => Math.floor(abs + EPS) === Math.floor(s + EPS)))
          problems.push(
            `${where} speaks the locked line "${spoken.line}" at ${fmtSeconds(abs)} s; the lock puts it at ${seconds.map(fmtSeconds).join(" or ")} s`,
          );
      } else if (!seconds.some((s) => s >= span.start - EPS && s < span.end - EPS))
        problems.push(
          `${where} speaks the locked line "${spoken.line}" in ${fmtSeconds(span.start)}-${fmtSeconds(span.end)} s; the lock puts it at ${seconds.map(fmtSeconds).join(" or ")} s`,
        );
    }
  }
  return problems;
}

/** The lock's lines nobody speaks: a warning of the assembly, never a refusal. */
export function unspokenLockLines(raw: Record<string, unknown>): DialogueLine[] {
  const piece = raw["piece"];
  if (!isRecord(piece) || !isRecord(piece["dialogue_lock"])) return [];
  const lines = piece["dialogue_lock"]["lines"];
  if (!Array.isArray(lines)) return [];
  const scenes = Array.isArray(raw["scenes"]) ? raw["scenes"] : [];
  const spoken: DialogueLine[] = [];
  for (const scene of scenes) {
    if (!isRecord(scene)) continue;
    if (Array.isArray(scene["dialogue"]))
      for (const entry of scene["dialogue"])
        if (isRecord(entry) && nonEmpty(entry["speaker"]) && nonEmpty(entry["line"]))
          spoken.push(entry as unknown as DialogueLine);
    if (nonEmpty(scene["voiceover"])) spoken.push({ speaker: "", line: scene["voiceover"] });
  }
  return (lines as DialogueLine[]).filter(
    (line) =>
      isRecord(line) &&
      !spoken.some(
        (s) =>
          sameLine(s.line, line.line) && (s.speaker === "" || sameLine(s.speaker, line.speaker)),
      ),
  );
}
