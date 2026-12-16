/**
 * The scenes a writer's fields name, as the shot numbers the video model is
 * given (D-84 to D-87): "strings enter at scene-2", and no scene id stands
 * in the model prompt.
 *
 * One rule, applied once, to each field as it was written and before
 * anything else is done with it. At each place in the text:
 *
 * 1. Every id that could be named there is tried whole, as it is written
 *    and in its other spellings (its case; a hyphen, a low line, a space or
 *    nothing before its number; a zero before that). What goes on past an
 *    id, "scene-1.red" where only "scene-1" is an id, is another name, and
 *    no reading at all.
 * 2. The longest id that stands there exactly as written is the one meant.
 *    The word "scene" before it is part of the reference.
 * 3. Without one, another spelling counts only when one scene alone could
 *    be meant.
 * 4. Everything else stays as written, and is told.
 */

/** A text with its scenes as shots, and what to tell the person of those that are not. */
export interface ReadText {
  text: string;
  told: string[];
}

/**
 * Put before a text that opens with a name nobody could resolve, while two
 * ids differ only in case: what is done to the first letter of a field
 * later (a capital, a comparison that sets its case aside) then leaves it
 * alone. Never in a text that leaves the assembly.
 */
const KEEP_CASE = "\uFDD0";

/** Take the marks of `KEEP_CASE` out of every text of a value. */
export function withoutMarks<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replaceAll(KEEP_CASE, "")) as T;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Scripts written without spaces: a name ends where they begin. */
const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const WORD = /[\p{L}\p{N}\p{M}_]/u;
/** Marks that join two parts of one name: "scene-1.red", "act/2". */
const JOINS = /[-./:~+@#&=\\%'’]/;

/** One way to read a name at a place in a text. */
interface Reading {
  shot: number;
  end: number;
  /** The id stands there exactly as it is written. */
  literal: boolean;
  /** The word "scene" before it is not part of the id. */
  led: boolean;
  /** The name ends there. An id whose name goes on is no reading, and puts a shorter one in doubt. */
  ends: boolean;
}

/** The kind and the number of an id such as "scene-2"; null for any other. */
function numberOf(id: string): { kind: string; n: string } | null {
  const [, kind, n] = /^(scene|shot)[-_ ]?0*(\d+)$/i.exec(id) ?? [];
  return kind !== undefined && n !== undefined ? { kind: kind.toLowerCase(), n } : null;
}

/** An id in its other spellings. */
function looseForm(id: string): string {
  const numbered = numberOf(id);
  return numbered
    ? `${numbered.kind}[-_ ]?0*${numbered.n}`
    : id.split(/\s+/).map(escaped).join("\\s+");
}

/** Whether an id itself says it is a scene: "scene-2", "shot 3", "scene-bridge". */
const speaksForItself = (id: string): boolean => /^(?:scene|shot)(?:\d|[^\p{L}\d].)/iu.test(id);

/** Whether a name may start at `at`: nothing before it joins it to a longer one. */
function startsAt(text: string, at: number): boolean {
  const before = text[at - 1] ?? "";
  if (before === "" || DENSE.test(before)) return true;
  if (WORD.test(before)) return false;
  const further = text[at - 2] ?? "";
  return !(JOINS.test(before) && WORD.test(further) && !DENSE.test(further));
}

/** Whether a name ends at `end`: nothing after it goes on with it. */
function endsAt(text: string, end: number): boolean {
  const next = text[end] ?? "";
  if (next === "") return true;
  if (WORD.test(next)) return DENSE.test(next) && !DENSE.test(text[end - 1] ?? "");
  if (/^['’]s(?![\p{L}\p{N}_])/u.test(text.slice(end))) return true;
  const further = text[end + 1] ?? "";
  return !(JOINS.test(next) && WORD.test(further) && !DENSE.test(further));
}

const BEFORE_A_SCENE =
  /(?:^|[^\p{L}])(?:at|in|from|to|until|till|over|into|of|and|or|then|with|through|after|before|by|on|for|across|during|since|between)\s+$/iu;

/**
 * Whether "scene <word>" at `at` can only name a scene: not after "the" or
 * "this", or any word but a few, where the next word may go on with the
 * sentence ("the scene kitchen noises").
 */
function placed(text: string, at: number): boolean {
  const before = text.slice(0, at);
  return !/[\p{L}\p{N}]\s+$/u.test(before) ||
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]\s+$/u.test(before)
    ? true
    : BEFORE_A_SCENE.test(before);
}

/** A reader of the scenes named in a script's fields, by its ids in order. */
export function sceneReader(ids: readonly string[]): {
  /** A field's text with the scenes it names as shots; `from` is told with what is not resolved. */
  read: (text: string, from: string) => ReadText;
  /** What to tell of a text that is kept word for word. */
  kept: (text: string, from: string) => string[];
} {
  const forms = ids.map((id) => new RegExp(looseForm(id), "iuy"));
  const lowered = ids.map((id) => id.toLowerCase());
  const twins = ids.filter((id) => lowered.filter((one) => one === id.toLowerCase()).length > 1);
  const opensWithName =
    twins.length > 0
      ? new RegExp(
          `^\\s*(?:scenes?(?!\\p{L})|shots?(?!\\p{L})|${twins.map(escaped).join("|")})`,
          "iu",
        )
      : null;

  const readingsAt = (text: string, at: number): Reading[] => {
    const out: Reading[] = [];
    const lead = /^scenes?\s+/i.exec(text.slice(at, at + 40))?.[0] ?? "";
    for (const [k, id] of ids.entries())
      for (const from of lead === "" ? [at] : [at, at + lead.length]) {
        const led = from !== at;
        const self = speaksForItself(id);
        if (!led && !self) continue;
        if (led && !self && /^scenes/i.test(lead)) continue;
        const form = forms[k] as RegExp;
        form.lastIndex = from;
        const literal = text.startsWith(id, from);
        const said = literal ? id : form.exec(text)?.[0];
        if (said === undefined) continue;
        // "Shot 2" is the model's own second shot: only its own spelling names another.
        const numbered = numberOf(id);
        if (
          !literal &&
          numbered?.kind === "shot" &&
          Number(numbered.n) !== k + 1 &&
          said.toLowerCase() !== id.toLowerCase()
        )
          continue;
        const end = from + said.length;
        // With a space after "scene" or "shot" the next word may be the sentence's own.
        if ((led ? !self : /^(?:scene|shot)\s/i.test(said)) && !placed(text, at)) continue;
        out.push({ shot: k + 1, end, literal, led, ends: endsAt(text, end) });
      }
    return out;
  };

  const shotsIn = (readings: readonly Reading[]): number[] =>
    [...new Set(readings.map((r) => r.shot))].sort((a, b) => a - b);

  /** The scene named at a place, or every scene it could be; `also`: a shorter id that stands there too. */
  const choose = (
    all: readonly Reading[],
  ): { end: number; shots: number[]; also: Reading | null } => {
    const readings = all.filter((r) => r.ends);
    const furthest = (list: readonly Reading[]): number => Math.max(...list.map((r) => r.end));
    const exact = readings.filter((r) => r.literal);
    if (exact.length > 0) {
      const end = furthest(exact);
      const best = exact.filter((r) => r.end === end);
      const against = readings.filter(
        (r) => !r.literal && (r.end > end || (r.end === end && !r.led && best.every((b) => b.led))),
      );
      const shots = shotsIn([...best, ...against]);
      if (shots.length > 1) return { end: furthest([...best, ...against]), shots, also: null };
      const also = exact.find((r) => r.end < end && r.shot !== shots[0]) ?? null;
      return { end, shots, also };
    }
    return { end: furthest(readings), shots: shotsIn(readings), also: null };
  };

  /** What is left of a text once its resolved names are out: ids that stay in the prompt. */
  const leftIn = (left: string, from: string, how: string): string[] => {
    const told: string[] = [];
    const numbers = new Set<string>();
    const find = (form: string, flags = "iu"): string | null =>
      new RegExp(
        `(?<![\\p{Script=Latin}\\d_-])(?:${form})(?![\\p{Script=Latin}\\d_]|-[\\p{Script=Latin}\\d_])`,
        flags,
      ).exec(left)?.[0] ?? null;
    for (const [k, id] of ids.entries()) {
      const form = escaped(id);
      const numbered = numberOf(id);
      const led = (before: string): string | null =>
        find(`(?:${before})[-_\\s]+${form}`) === null ? null : find(form);
      const marked = speaksForItself(id) || (/[-_.\d]/.test(id) && /\p{L}/u.test(id));
      const said =
        (marked ? (find(form, "u") ?? (twins.includes(id) ? null : find(looseForm(id)))) : null) ??
        // Both spellings of two ids that differ in case are told when neither is there as written.
        (marked && twins.every((one) => find(escaped(one), "u") === null) ? find(form) : null) ??
        led("scenes?") ??
        (find(`scenes\\s[^.!?。！？]*${form}`) === null ? null : find(form)) ??
        (from.endsWith("sound.music") ? find(form) : null) ??
        (/(?:^|\.)sound(?:\.|$)/.test(from) ? led("at|until|till") : null);
      if (said === null) continue;
      if (numbered) numbers.add(numbered.n);
      const name = said === id || numbered === null ? id : said;
      told.push(
        `The model prompt says "${name}", which is also the id of shot ${k + 1}${name === id ? "" : ` ("${id}")`} (${from}). The model is given shot numbers only: if the text means that shot, it has to say "shot ${k + 1}"${how}.`,
      );
    }
    for (const [said, n = ""] of left.matchAll(
      /(?<![\p{L}\p{N}_-])scene[-_ ]?0*(\d+)(?![\p{Script=Latin}\d_])/giu,
    ))
      if (!numbers.has(n))
        told.push(
          `The model prompt says "${said}" (${from}), and no scene alone has that id. The model is given shot numbers only: if the text means a shot, it has to say its number${how}.`,
        );
    return told;
  };

  const read = (text: string, from: string): ReadText => {
    const told: string[] = [];
    let made = "";
    let left = "";
    let opened = false;
    let at = 0;
    while (at < text.length) {
      const readings =
        /[A-Za-z]/.test(text[at] ?? "") && startsAt(text, at) ? readingsAt(text, at) : [];
      if (!readings.some((r) => r.ends)) {
        made += text[at];
        left += text[at];
        at += 1;
        continue;
      }
      const { end, shots: named, also } = choose(readings);
      // "Scene bridge twofold" beside an id "bridge two" is not surely "bridge".
      const shots = shotsIn([
        ...readings.filter((r) => named.includes(r.shot)),
        ...readings.filter((r) => !r.ends && r.end > end),
      ]);
      const said = text.slice(at, end);
      if (shots.length === 1) {
        if (made.trim() === "") opened = true;
        made += `${/^\p{Lu}/u.test(said) ? "Shot" : "shot"} ${shots[0]}`;
        if (also)
          told.push(
            `"${said}" (${from}) is read as shot ${shots[0]}, whose id is the longest that stands there. "${text.slice(at, also.end)}" alone would be shot ${also.shot}: if that one is meant, the text has to say "shot ${also.shot}", in a new rewrite.`,
          );
      } else {
        made += said;
        told.push(
          `The model prompt says "${said}" (${from}), which could be the scene of ${shots.map((n) => `shot ${n}`).join(" or ")}. It is left as written: it has to name one id exactly, in a new rewrite.`,
        );
      }
      left += "\u0000";
      at = end;
    }
    told.push(...leftIn(left, from, ", in a new rewrite"));
    return {
      text: !opened && opensWithName?.test(made) ? `${KEEP_CASE}${made}` : made,
      told,
    };
  };
  return { read, kept: (text, from) => leftIn(text, from, " there") };
}

/** A text with the scenes it names as shot numbers, by the ids in order. */
export function shotNames(ids: readonly string[]): (text: string) => string {
  const { read } = sceneReader(ids);
  return (text) => withoutMarks(read(text, "").text);
}
