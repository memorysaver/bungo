/**
 * The scenes a writer's fields name, as the shot numbers the video model is
 * given (D-84 to D-89): "strings enter at scene-2" reads "at shot 2".
 *
 * Safe by default: a name becomes a number only when nothing about it can be
 * read another way, and every condition is a list of what is let through,
 * so what nobody thought of leaves the text as it was written, with a
 * warning. Each field is read once, as it was written and before anything
 * else is done with it.
 *
 * A name is the word "scene" and an id, or an id that itself says "scene" or
 * "shot". It is resolved when all of this holds:
 *
 * 1. One scene alone fits. Every id that stands there, or across it, in any
 *    spelling counts; two that fit, one inside the other too, are a doubt.
 * 2. It is the whole name: no mark joins it to more.
 * 3. The words around it are ones a reference stands between.
 * 4. No number and no other id is listed with it ("scene 3 and 4").
 * 5. It is not in quotes, and nothing the piece shows or says as text has
 *    the same words (a slate that reads "Scene 1").
 *
 * When one name of a field is in doubt, every name of it stays: "shot 2 and
 * scene 4" would count in two ways at once.
 */
import { quotedIn } from "./quotes.ts";

/** A text with its scenes as shots, and what to tell the person of those that are not. */
export interface ReadText {
  text: string;
  told: string[];
}

/**
 * Put before a text that opens with a name left as written: what is done to
 * the first letter of a field later (a capital, a comparison that sets its
 * case aside) then leaves it alone. Never in a text that leaves the assembly.
 */
const KEEP_CASE = "\uFDD0";

/** Take the marks of `KEEP_CASE` out of every text of a value. */
export function withoutMarks<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replaceAll(KEEP_CASE, "")) as T;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const DENSE_SET = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
/** Scripts written without spaces: a name ends where they begin. */
const DENSE = new RegExp(`[${DENSE_SET}]`, "u");
const WORD = /[\p{L}\p{N}\p{M}_]/u;
const STARTS = `(?:(?<![\\p{L}\\p{N}\\p{M}])|(?<=[${DENSE_SET}]))`;
const ENDS = `(?:(?![\\p{L}\\p{N}\\p{M}])|(?=[${DENSE_SET}]))`;

/** The words a reference may follow; any other may make one phrase with it ("crime scene 1"). */
const BEFORE = new Set(
  "at in from to until till over into onto of and or then with within through throughout after before by on for across during since between as than like unlike when while where if but that also see is are under".split(
    " ",
  ),
);
/** Beside these, the words an id written as one word ("scene-2") may follow. */
const BEFORE_ONE_WORD = new Set(["the", "this"]);
/** The words that may follow a name with a space in it; any other may go on with the name ("scene kitchen noises"). */
const AFTER =
  /^\s+(?:and|or|but|then|to|until|till|with|through|as|is|are|was|on|at|in|from|for|into|by|after|before|during|while|when|where|starts?|begins?|ends?|opens?|closes?|stops?|continues?)(?!\p{L})/iu;
/** The marks a name may stand against. */
const MARKS_BEFORE = /(?:^|[.,;:!?(（，。、；：！？…—–]|\s-)$/u;
const MARKS_AFTER = /^(?:$|[.,;:!?)），。、；：！？…—–])/u;
const OWNS = /^['’]s(?![\p{L}\p{N}_])/u;

/** What joins the things of a list, or the two ends of a range. */
const LISTS =
  "\\s|[,，、;；&+/~～()（）–—-]|(?<!\\p{L})(?:and|or|to|through|thru|until|till|then|plus|also|later|not|nor|but|both|maybe|perhaps|even|again|finally|the|vs|versus|und|et|y)(?!\\p{L})|[和及與与或到至跟]";
const LISTED_AFTER = new RegExp(`^(?:['’]s)?(?:${LISTS})+`, "iu");
const LISTED_BEFORE = new RegExp(`(?:${LISTS})+$`, "iu");
const NUMBER_WORDS =
  "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|next|other|others";
const COUNTS_AFTER = new RegExp(
  `^(?:#|no\\.?\\s*)?(?:[\\p{L}\\p{N}]*\\d|(?:${NUMBER_WORDS})(?!\\p{L})|[第一二三四五六七八九十兩两])`,
  "iu",
);
/** A number that counts nothing: the next word is no noun or unit of it. */
const LONE_NUMBER =
  /(?<![\p{L}\p{N}_.:/%-])(?<!(?:^|[^\p{L}])(?:shots?|at)\s+)#?\d+(?=\s*(?:$|[,;!?)，。；、！？–—&+-]|\.(?!\d))|\s+(?:and|or|to|through|until|then)(?!\p{L}))/giu;

/** A name, or an id without the word "scene", at a place in a text. */
interface Mention {
  start: number;
  end: number;
  /** The shot whose id it is; null for a "scene 9" no scene has. */
  shot: number | null;
  /** An id that does not say it is a scene, alone: content as likely as a name. */
  bare: boolean;
  /** "scene scene-2": the word "scene" before an id that says it too. */
  twice: boolean;
  /** The id as written, or in another case, or with another mark before its number. */
  spelled: boolean;
  /** It is one word that itself says "scene" or "shot". */
  oneWord: boolean;
}

/** The kind and the number of an id such as "scene-2"; null for any other. */
function numberOf(id: string): { kind: string; n: string } | null {
  const [, kind, n] = /^(scene|shot)[-_ ]?0*(\d+)$/i.exec(id) ?? [];
  return kind !== undefined && n !== undefined ? { kind: kind.toLowerCase(), n } : null;
}

/** An id in every spelling that could stand for it: its case, its hyphens and spaces, the zeros before its numbers. */
function looseForm(id: string): string {
  let made = "";
  let last = "";
  let apart = false;
  for (const [piece] of id.matchAll(/\d+|[-_\s]+|[^\d\s_-]+/gu)) {
    if (/^[-_\s]/.test(piece)) {
      apart = true;
      continue;
    }
    const number = /^\d/.test(piece);
    if (last !== "") made += number && /\d$/.test(last) && apart ? "[-_\\s]+" : "[-_\\s]*";
    made += number
      ? `0*${piece.replace(/^0+(?=\d)/, "")}`
      : Array.from(piece.replaceAll("\uFE0F", ""), (c) =>
          /[\p{L}\p{N}\p{M}]/u.test(c) || c.length < 2 ? escaped(c) : `${c}\uFE0F?`,
        ).join("");
    last = piece;
    apart = false;
  }
  return made === "" ? escaped(id) : made;
}

/** Whether an id itself says it is a scene: "scene-2", "shot 3", "scene-bridge". */
const speaksForItself = (id: string): boolean => /^(?:scene|shot)(?:\d|[^\p{L}\d].)/iu.test(id);

/** The whole character that starts at a place, or the one that ends there: "𠮷" and "🎬" are two code units. */
const charAt = (text: string, at: number): string =>
  at < text.length ? String.fromCodePoint(text.codePointAt(at) as number) : "";
const charBefore = (text: string, at: number): string =>
  /[\uD800-\uDBFF][\uDC00-\uDFFF]$/.test(text.slice(0, at))
    ? text.slice(at - 2, at)
    : at > 0
      ? (text[at - 1] as string)
      : "";

/** Every match of a pattern, those that overlap too. */
function* everyMatch(form: RegExp, text: string): Generator<RegExpExecArray> {
  form.lastIndex = 0;
  for (let hit = form.exec(text); hit; hit = form.exec(text)) {
    yield hit;
    // Past the whole character: from inside a pair of code units the pattern
    // goes back to its start, and would match there for ever (D-89).
    form.lastIndex = hit.index + Math.max(charAt(text, hit.index).length, 1);
  }
}

/** Whether a mark before `at` joins it to a longer name: "pre-scene-1", "a/scene-1". */
function joinedBefore(text: string, at: number): boolean {
  const before = charBefore(text, at);
  const further = charBefore(text, at - before.length);
  if (before === "" || /[\s(（]/.test(before) || DENSE.test(before)) return false;
  return !MARKS_BEFORE.test(before) || (/[.:]/.test(before) && WORD.test(further));
}

/** Whether what stands at `end` goes on with the name: "scene-1.red", "scene-1/2", "scene-1@". */
function joinedAfter(text: string, end: number): boolean {
  const rest = text.slice(end);
  if (/^\s/.test(rest) || OWNS.test(rest)) return false;
  if (DENSE.test(charAt(rest, 0))) return DENSE.test(charBefore(text, end));
  return !MARKS_AFTER.test(rest) || (/^[.:]/.test(rest) && WORD.test(charAt(rest, 1)));
}

/** A reader of the scenes named in a script's fields, by its ids in order. */
export function sceneReader(
  ids: readonly string[],
  /** What the piece shows or says as text, and every text whose quotes may hold some. */
  piece: { shown?: readonly string[]; fields?: readonly string[] } = {},
): {
  /** A field's text with the scenes it names as shots; `from` is told with what is not resolved. */
  read: (text: string, from: string) => ReadText;
  /** What to tell of a text that is kept word for word. */
  kept: (text: string, from: string) => string[];
} {
  const lowered = ids.map((id) => id.toLowerCase());
  const twins = ids.filter((id) => lowered.filter((one) => one === id.toLowerCase()).length > 1);
  const forms = ids.map((id) => {
    const form = looseForm(id);
    const self = speaksForItself(id);
    const lead = `scenes?[-_\\s]${/^\d/.test(id) ? "*" : "+"}`;
    return {
      led: new RegExp(`${STARTS}(${lead})(${form})${ENDS}`, "giu"),
      alone: new RegExp(`${STARTS}(${form})${ENDS}`, "giu"),
      self,
    };
  });

  const mentionsIn = (text: string): Mention[] => {
    const out: Mention[] = [];
    for (const [k, id] of ids.entries()) {
      const { led, alone, self } = forms[k] as (typeof forms)[number];
      const numbered = numberOf(id);
      const spelled = (said: string): boolean =>
        said.toLowerCase() === id.toLowerCase() ||
        (numbered !== null && /^(?:scene|shot)[-_ ]?\d+$/i.test(said));
      const add = (hit: RegExpExecArray, said: string, lead: string | null): void => {
        out.push({
          start: hit.index,
          end: hit.index + hit[0].length,
          shot: k + 1,
          bare: lead === null && !self,
          twice: lead !== null && self,
          spelled: spelled(said) && (lead === null || /^scene +$/i.test(lead)),
          oneWord: self && !/\s/.test(said),
        });
      };
      for (const hit of everyMatch(led, text)) add(hit, hit[2] ?? "", hit[1] ?? "");
      for (const hit of everyMatch(alone, text)) {
        const said = hit[1] ?? "";
        // "Shot 2" is the second shot already when its id is "shot-2".
        if (numbered?.kind === "shot" && Number(numbered.n) === k + 1) continue;
        add(hit, said, null);
      }
    }
    for (const hit of text.matchAll(
      new RegExp(
        `${STARTS}scenes?[-_\\s]*(?:(?:no\\.?\\s*|number\\s+|#\\s*)?\\d[\\p{L}\\p{N}]*|(?<=\\s)(?:${NUMBER_WORDS})(?!\\p{L}))`,
        "giu",
      ),
    )) {
      const [start, end] = [hit.index, hit.index + hit[0].length];
      if (!out.some((m) => !m.bare && m.start < end && start < m.end))
        out.push({
          start,
          end,
          shot: null,
          bare: false,
          twice: false,
          spelled: false,
          oneWord: false,
        });
    }
    return out.sort((a, b) => a.start - b.start || b.end - a.end);
  };

  /** The shots whose names the piece has as text to be read or heard; "scene scene-2" apart, which no slate says. */
  const asText = new Set<string>();
  const key = (m: Mention): string => `${m.shot} ${m.twice}`;
  for (const text of [
    ...(piece.shown ?? []),
    ...(piece.fields ?? []).flatMap((field) => quotedIn(field).map(([a, b]) => field.slice(a, b))),
  ])
    for (const m of mentionsIn(text)) if (!m.bare) asText.add(key(m));

  /** Why the name at `at` is not surely a reference to its scene, or null when it is. */
  const doubtOf = (
    text: string,
    name: Mention,
    all: readonly Mention[],
    quotedHere: ReadonlySet<string>,
  ): string | null => {
    const before = text.slice(0, name.start);
    const after = text.slice(name.end);
    if (!name.spelled) return "it is not written as the id is";
    const numbered = numberOf(ids[(name.shot ?? 0) - 1] ?? "");
    if (numbered?.kind === "shot" && !name.twice && Number(numbered.n) !== name.shot)
      return `the model would read it as its own shot ${numbered.n}`;
    if (joinedBefore(text, name.start) || joinedAfter(text, name.end))
      return "it may be part of a longer name";
    if (asText.has(key(name)) || quotedHere.has(key(name)))
      return "the piece also has these words as text to be read or said";
    const inName = (at: number): boolean => all.some((m) => !m.bare && m.start <= at && at < m.end);
    const bareAt = (at: number, side: "start" | "end"): boolean =>
      all.some((m) => m.bare && m[side] === at && !inName(m.start));
    // What is listed with it would keep its own number.
    const next = LISTED_AFTER.exec(after)?.[0].length ?? 0;
    if (
      next > 0 &&
      !inName(name.end + next) &&
      (COUNTS_AFTER.test(after.slice(next)) || bareAt(name.end + next, "start"))
    )
      return "a number or another id is listed with it";
    const last = before.length - (LISTED_BEFORE.exec(before)?.[0].length ?? 0);
    if (
      last > 0 &&
      last < before.length &&
      !inName(last - 1) &&
      ((/\d$/.test(before.slice(0, last)) &&
        !/(?<!\p{L})shot\s+\d+$/iu.test(before.slice(0, last))) ||
        bareAt(last, "end"))
    )
      return "a number or another id is listed with it";
    const opens = Math.max(
      ...[...before.matchAll(/[!?。！？\n]|\.(?=\s)/gu)].map((hit) => hit.index + 1),
      0,
    );
    const stop = /[!?。！？\n]|\.(?=\s|$)/u.exec(after);
    const closes = stop ? name.end + stop.index + 1 : text.length;
    for (const hit of text.slice(opens, closes).matchAll(LONE_NUMBER))
      if (!inName(opens + hit.index)) return "a number beside it may be another scene's";
    // The words it stands between.
    const word = /([\p{L}\p{N}\p{M}_]+)\s+$/u.exec(before)?.[1]?.toLowerCase();
    const opensHere =
      /\n\s*$/.test(before) ||
      MARKS_BEFORE.test(before.trimEnd()) ||
      DENSE.test(charBefore(before.trimEnd(), before.trimEnd().length)) ||
      (word !== undefined && (BEFORE.has(word) || (name.oneWord && BEFORE_ONE_WORD.has(word))));
    const closesHere =
      name.oneWord ||
      OWNS.test(after) ||
      /^\s*\n/.test(after) ||
      /^\s+-\s/.test(after) ||
      MARKS_AFTER.test(after.trimStart()) ||
      AFTER.test(after);
    return opensHere && closesHere ? null : "the words around it may be one phrase with it";
  };

  /** An id that stands alone in a text and may mean its shot: told, and never changed. */
  const aloneIn = (left: string, from: string, how: string): string[] => {
    const find = (form: string, flags = "iu"): string | null =>
      new RegExp(
        `(?<![\\p{Script=Latin}\\d_-])(?:${form})(?![\\p{Script=Latin}\\d_]|-[\\p{Script=Latin}\\d_])`,
        flags,
      ).exec(left)?.[0] ?? null;
    return ids.flatMap((id, k) => {
      if (speaksForItself(id)) return [];
      const form = escaped(id);
      const marked = /[-_.\d]/.test(id) && /\p{L}/u.test(id);
      const told =
        (marked &&
          (find(form, "u") !== null ||
            (!twins.includes(id) && find(form) !== null) ||
            (find(form) !== null && twins.every((one) => find(escaped(one), "u") === null)))) ||
        find(`scenes?\\s[^.!?。！？]*${form}`) !== null ||
        (from.endsWith("sound.music") && find(form) !== null) ||
        (/(?:^|\.)sound(?:\.|$)/.test(from) && find(`(?:at|until|till)[-_\\s]+${form}`) !== null);
      return told
        ? [
            `The model prompt says "${id}", which is also the id of shot ${k + 1} (${from}). The model is given shot numbers only: if the text means that shot, it has to say "shot ${k + 1}"${how}.`,
          ]
        : [];
    });
  };

  /** What to tell of one name that stays. */
  const tell = (
    said: string,
    shots: readonly number[],
    from: string,
    why: string,
    how: string,
  ): string =>
    shots.length > 1
      ? `The model prompt says "${said}" (${from}), which could be the scene of ${shots.map((n) => `shot ${n}`).join(" or ")}. It is left as written: if the text means a shot, it has to say its number${how}.`
      : shots.length === 1
        ? `The model prompt says "${said}", which is also the id of shot ${shots[0]} (${from}). It is left as written${why === "" ? "" : `, because ${why}`}. The model is given shot numbers only: if the text means that shot, it has to say "shot ${shots[0]}"${how}.`
        : `The model prompt says "${said}" (${from}), and no scene alone has that id. The model is given shot numbers only: if the text means a shot, it has to say its number${how}.`;

  /** The names of a text, what stands in one place taken together, and why each is in doubt. */
  const namesIn = (
    text: string,
  ): { start: number; end: number; shots: number[]; quoted: boolean; doubt: string | null }[] => {
    const all = mentionsIn(text);
    const groups: Mention[][] = [];
    let until = -1;
    for (const m of all) {
      if (m.start < until) groups.at(-1)?.push(m);
      else groups.push([m]);
      until = Math.max(until, m.end);
    }
    const quotes = quotedIn(text);
    const quotedHere = new Set(
      all.filter((m) => quotes.some(([a, b]) => m.start < b && a < m.end)).map(key),
    );
    return groups
      .filter((group) => group.some((m) => !m.bare))
      .map((found) => {
        // "scene-1" in "scene-1.red", itself an id, is a piece of a word and no name.
        const whole = (m: Mention): boolean =>
          !joinedBefore(text, m.start) && !joinedAfter(text, m.end);
        const group = found.filter(
          (m) =>
            whole(m) ||
            !found.some((o) => o.spelled && whole(o) && o.start <= m.start && m.end <= o.end),
        );
        const start = Math.min(...group.map((m) => m.start));
        const end = Math.max(...group.map((m) => m.end));
        const shots = [...new Set(group.flatMap((m) => (m.shot === null ? [] : [m.shot])))].sort(
          (a, b) => a - b,
        );
        const quoted = quotes.some(([a, b]) => start < b && a < end);
        const name = group.find((m) => !m.bare && m.start === start && m.end === end);
        const doubt = quoted
          ? "it stands in quotes"
          : shots.length !== 1 || !name
            ? "more than one name fits there"
            : doubtOf(text, name, all, quotedHere);
        return { start, end, shots, quoted, doubt };
      });
  };

  const read = (text: string, from: string): ReadText => {
    const names = namesIn(text);
    // Quoted text names no scene, so it puts no other name in doubt.
    const held = names.some((name) => name.doubt !== null && !name.quoted);
    const how = ", in a new rewrite";
    const told: string[] = [];
    let made = "";
    let left = "";
    let at = 0;
    for (const { start, end, shots, doubt } of names) {
      const said = text.slice(start, end);
      made += text.slice(at, start);
      left += `${text.slice(at, start)}\u0000`;
      at = end;
      if (held || doubt !== null) {
        made += said;
        told.push(
          tell(said, shots, from, doubt ?? "another name in the same field is in doubt", how),
        );
      } else made += `${/^\p{Lu}/u.test(said) ? "Shot" : "shot"} ${shots[0]}`;
    }
    made += text.slice(at);
    told.push(...aloneIn(left + text.slice(at), from, how));
    const first = text.length - text.trimStart().length;
    const opens = names.find((name) => name.start === first);
    const kept =
      opens !== undefined
        ? held || opens.doubt !== null
        : twins.some(
            (id) => text.slice(first, first + id.length).toLowerCase() === id.toLowerCase(),
          );
    return { text: kept ? `${KEEP_CASE}${made}` : made, told };
  };
  return {
    read,
    kept: (text, from) => [
      ...namesIn(text).map(({ start, end, shots }) =>
        tell(text.slice(start, end), shots, from, "", " there"),
      ),
      ...aloneIn(text, from, " there"),
    ],
  };
}

/** A text with the scenes it names as shot numbers, by the ids in order. */
export function shotNames(ids: readonly string[]): (text: string) => string {
  const { read } = sceneReader(ids);
  return (text) => withoutMarks(read(text, "").text);
}
