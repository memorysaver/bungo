/**
 * Likely repeats across a model prompt (D-84): texts that share most of
 * their telling words. Only pointers, for the reader who makes the final
 * pass: shared words are no proof of one meaning ("the cup in the left
 * hand", "the cup leaves the left hand"), so nothing is ever cut for them.
 * A repeat that shares no words is not found, and the reader is told so.
 */

import { outsideQuotes } from "./quotes.ts";
import { moves } from "./videowords.ts";

/** A text of the model prompt, and where it holds. */
export interface RepeatUnit {
  from: string;
  /** The place in words a reader finds it by: "Shot 2 from 9 s, performance". */
  where: string;
  text: string;
  /** The camera move in the text, for a camera of a shot or of a beat. */
  move?: string;
  scope:
    | { kind: "piece" | "card" | "negative" }
    /** `event`: the one second it falls at; null when it falls at one nobody gave; left out when it holds for the whole shot or beat. */
    | { kind: "shot"; shot: number; field: string; event?: number | null }
    | {
        kind: "beat";
        shot: number;
        beat: number;
        field: string;
        event?: number;
        span: [number, number];
      };
}

/** A text, and the other places that likely say it again. */
export interface NearRepeat {
  from: string;
  where: string;
  text: string;
  again: { from: string; where: string; text: string; same_words: boolean }[];
}

/** How much of the shorter text's telling words the other must share. */
const ALIKE = 0.6;
/** The same for one field of two different shots, which often look alike by design. */
const ALIKE_ACROSS = 0.8;
/** The fewest telling words (or pairs of characters) two texts must share. */
const FEWEST = 3;
/** The same for one field of two different shots: "Wide shot, locked off" twice is no repeat. */
const FEWEST_ACROSS = 5;
/** How much of the shorter camera move's words the other must share. */
const ALIKE_MOVE = 0.75;

const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Words that tell nothing about what is seen or heard. */
const PLAIN = new Set(
  "a an and are as at be been but by for from has have in into is it its no not never nothing none of off on only or over so than that the their then there this to under up was while with without any all each every one still same very again keeps stays stay keep".split(
    " ",
  ),
);
const PLAIN_DENSE = /[的了在是著着和與与及也都就不沒没無无]/u;

function stem(word: string): string {
  const bare = word.replace(/['’]s$/, "");
  for (const end of ["ing", "ly", "ed", "es", "s"])
    if (bare.length > end.length + 3 && bare.endsWith(end)) return bare.slice(0, -end.length);
  return bare.length > 4 && bare.endsWith("e") ? bare.slice(0, -1) : bare;
}

/** The telling words of a text: word stems, and in a script without spaces each pair of characters. */
export function tellingWords(text: string): Set<string> {
  const out = new Set<string>();
  for (const [run] of text
    .normalize("NFKC")
    .toLowerCase()
    .matchAll(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}'’])+/gu,
    )) {
    if (!DENSE.test(run)) {
      const word = stem(run);
      if (word.length > 1 && !PLAIN.has(run)) out.add(word);
      continue;
    }
    for (const piece of run.split(PLAIN_DENSE)) {
      const chars = Array.from(piece);
      for (let i = 0; i + 1 < chars.length; i += 1) out.add(`${chars[i]}${chars[i + 1]}`);
    }
  }
  return out;
}

/** Stands for a line's end outside quotes, until a text is in its clauses. */
const BREAK = "\uE000";

/** The spaces of a clause that are not one plain space: only a quote keeps such (D-94). */
const quotedSpaces = (text: string): string => (text.match(/\s{2,}|[^\S ]/g) ?? []).join("|");

/**
 * A text in clauses long enough to compare: a shorter one joins the next,
 * and a short last one is left aside. Spaces are evened out but for those in
 * quotes, and no clause ends where a quote has a line's end or a second
 * space, so two that differ in those alone are seen to (D-94).
 */
function clausesOf(text: string): string[] {
  const even = outsideQuotes(text.replace(/\r\n?/g, "\n"), (part) =>
    part.replace(/\s*\n\s*/g, BREAK).replace(/\s+/g, " "),
  );
  const pieces = even.split(/(?<=[.!?;,…—]) (?!\s)|(?<=[。！？；，、])(?!\s{2}|[^\S ])|\uE000+/u);
  const out: string[] = [];
  let held = "";
  for (const piece of pieces) {
    held = held === "" ? piece : `${held}${DENSE.test(held.slice(-2)) ? "" : " "}${piece}`;
    if (tellingWords(held).size < FEWEST) continue;
    out.push(held.trim());
    held = "";
  }
  return out;
}

/**
 * Whether two places can repeat each other, and how alike they must be.
 * Two beats, two shots' own events, and two things of one shot that fall at
 * different seconds are different moments: the same words there are two
 * events, a click at 1 s and a click at 2 s (D-85). Two spoken lines always
 * are.
 */
function bar(
  a: RepeatUnit["scope"],
  b: RepeatUnit["scope"],
): { alike: number; fewest: number } | null {
  if (a.kind === "card" && b.kind === "card") return null;
  // Two spoken lines, and two things at different seconds, are two events,
  // in one shot or in two (D-86).
  if ((a.kind === "shot" || a.kind === "beat") && (b.kind === "shot" || b.kind === "beat")) {
    if (a.field === "line" && b.field === "line") return null;
    if (a.event !== undefined && b.event !== undefined && (a.event === null || a.event !== b.event))
      return null;
  }
  if (a.kind === "shot" && b.kind === "shot" && a.shot !== b.shot)
    return b.shot === a.shot + 1 &&
      ((a.field === "state as it ends" && b.field === "state as it starts") ||
        (a.field === "exit" && b.field === "entry"))
      ? { alike: ALIKE, fewest: FEWEST }
      : a.field === b.field && a.field !== "exit" && a.field !== "entry"
        ? { alike: ALIKE_ACROSS, fewest: FEWEST_ACROSS }
        : null;
  if ((a.kind === "shot" || a.kind === "beat") && (b.kind === "shot" || b.kind === "beat")) {
    if (a.shot !== b.shot) return null;
    if (a.kind === "beat" && b.kind === "beat" && a.beat !== b.beat) return null;
    // A thing at the shot's start or end is only compared with the beat it falls in.
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const)
      if (x.kind === "shot" && typeof x.event === "number" && y.kind === "beat")
        if (x.event < y.span[0] || x.event > y.span[1]) return null;
  }
  return { alike: ALIKE, fewest: FEWEST };
}

/** The words of a camera move, its direction among them: "push in" is not "push out". */
function moveWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const telling = tellingWords(text);
  return new Set([
    ...(DENSE.test(text) ? telling : []),
    ...words
      .filter((word) => !DENSE.test(word) && !["a", "an", "the", "on", "onto", "to"].includes(word))
      .map(stem),
  ]);
}

/** Whether two camera moves read alike: both keep the camera still, or they share their words. */
function alikeMove(a: string, b: string): boolean {
  if (!moves(a) || !moves(b)) return !moves(a) && !moves(b);
  const [one, two] = [moveWords(a), moveWords(b)];
  const shared = [...one].filter((word) => two.has(word)).length;
  return shared > 0 && shared / Math.min(one.size, two.size) >= ALIKE_MOVE;
}

/** Text without the mark a clause ended in, as it is shown and compared. */
function bare(text: string): string {
  return text.replace(/[\s.,;:…—。，；、]+$/u, "");
}

/** The likely repeats of a prompt's texts, in the order given: each under the first place that says it. */
export function nearRepeats(
  units: readonly RepeatUnit[],
  sameKey: (text: string) => string,
): NearRepeat[] {
  const clauses = units.flatMap((unit, u) =>
    // A negative is short and one thing: it is compared whole.
    (unit.scope.kind === "negative" ? [unit.text] : clausesOf(unit.text)).map((text) => ({
      unit,
      u,
      text: bare(text),
      words: tellingWords(text),
    })),
  );
  const wholes = units.map((unit) => tellingWords(unit.text));
  // A word most texts have (a character's name) tells little.
  const seen = new Map<string, number>();
  for (const { words } of clauses)
    for (const word of words) seen.set(word, (seen.get(word) ?? 0) + 1);
  const weigh = (words: Iterable<string>): number => {
    let sum = 0;
    for (const word of words) sum += Math.log(1 + clauses.length / (seen.get(word) ?? 1));
    return sum;
  };
  const weights = clauses.map((c) => weigh(c.words));
  const found: NearRepeat[] = [];
  const placed = new Set<number>();
  for (const [i, a] of clauses.entries()) {
    if (placed.has(i)) continue;
    const again: NearRepeat["again"] = [];
    for (let j = i + 1; j < clauses.length; j += 1) {
      const b = clauses[j];
      if (!b || placed.has(j) || a.u === b.u) continue;
      const least = bar(a.unit.scope, b.unit.scope);
      if (least === null) continue;
      const shared = [...a.words].filter((word) => b.words.has(word));
      if (shared.length < least.fewest) continue;
      if (weigh(shared) / Math.min(weights[i] ?? 1, weights[j] ?? 1) < least.alike) continue;
      placed.add(j);
      again.push({
        from: b.unit.from,
        where: b.unit.where,
        text: b.text,
        same_words:
          sameKey(a.text) === sameKey(b.text) && quotedSpaces(a.text) === quotedSpaces(b.text),
      });
    }
    if (again.length > 0)
      found.push({
        from: a.unit.from,
        where: a.unit.where,
        text: a.unit.scope.kind === "card" ? bare(a.unit.text) : a.text,
        again,
      });
  }
  // A rule of the whole piece or a card, restated in words drawn from
  // several clauses of it; a negative may be as short as two words.
  for (const [u, rule] of units.entries()) {
    if (rule.scope.kind !== "piece" && rule.scope.kind !== "card") continue;
    const whole = wholes[u] ?? new Set<string>();
    const again: NearRepeat["again"] = [];
    for (const [j, b] of clauses.entries()) {
      if (placed.has(j) || b.u === u || bar(rule.scope, b.unit.scope) === null) continue;
      if (b.unit.scope.kind === "piece" || b.unit.scope.kind === "card") continue;
      const shared = [...b.words].filter((word) => whole.has(word));
      const all = shared.length === b.words.size && shared.length > 1;
      if (!(all && b.unit.scope.kind === "negative")) {
        if (shared.length < FEWEST || weigh(shared) / (weights[j] ?? 1) < ALIKE) continue;
      }
      placed.add(j);
      again.push({ from: b.unit.from, where: b.unit.where, text: b.text, same_words: false });
    }
    if (again.length > 0)
      found.push({ from: rule.from, where: rule.where, text: bare(rule.text), again });
  }
  // Two whole texts that differ in a capital, or in the spaces of a quote,
  // alone both stay (D-90, D-93), so each such pair is told, however short.
  const loose = (text: string): string => text.toLowerCase().replace(/\s+/g, " ");
  const told = new Set(found.flatMap((n) => n.again.map((b) => `${n.from} ${b.from}`)));
  for (const [u, a] of units.entries()) {
    const again = units.slice(u + 1).filter((b) => {
      const [one, two] = [sameKey(a.text), sameKey(b.text)];
      return (
        one !== two &&
        loose(one) === loose(two) &&
        bar(a.scope, b.scope) !== null &&
        !told.has(`${a.from} ${b.from}`)
      );
    });
    if (again.length > 0)
      found.push({
        from: a.from,
        where: a.where,
        text: bare(a.text),
        again: again.map((b) => ({
          from: b.from,
          where: b.where,
          text: bare(b.text),
          same_words: false,
        })),
      });
  }
  // A shot's camera move and its beats', on their own: a move has few words.
  for (const shot of units) {
    const { scope, move } = shot;
    if (scope.kind !== "shot" || move === undefined) continue;
    const again = units.flatMap((beat) =>
      beat.scope.kind === "beat" &&
      beat.scope.shot === scope.shot &&
      beat.move !== undefined &&
      alikeMove(move, beat.move)
        ? [
            {
              from: beat.from,
              where: beat.where,
              text: bare(beat.move),
              same_words: sameKey(move) === sameKey(beat.move),
            },
          ]
        : [],
    );
    if (again.length > 0)
      found.push({ from: shot.from, where: shot.where, text: bare(move), again });
  }
  return found;
}
