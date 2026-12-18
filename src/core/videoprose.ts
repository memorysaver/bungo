/**
 * The words of the model prompt as Kling's own prompt guide has them
 * (D-95): running Chinese prose, not a form. A field keeps its words; what
 * is put right here is how fields meet in one paragraph (commas, stops,
 * lines), the few camera and handover terms bungo knows, which are given in
 * Chinese, and a card's expression, which is given as what the face does.
 */
import { quoteEnd, quotedIn } from "./quotes.ts";
import { colourIn, type SceneCamera } from "./rewrite.ts";
import { withoutMarks } from "./scenenames.ts";
import type { VideoCard } from "./videoscript.ts";
import { HANDOVERS, kindWords, said } from "./videowords.ts";

const HAN = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}";
const HAS_HAN = new RegExp(`[${HAN}]`, "u");
/** What a Chinese clause may end in, before a comma typed half-width. */
const BEFORE = `[${HAN}）」』》”"\\d%]`;
/** What may open the clause after it. */
const AFTER = `[${HAN}「『《（“"\\d]`;

/** A character that ends a sentence, with the quotes and brackets that close on it. */
const ENDED = /[.!?…。！？]["'”’)\]」』）》]*$/u;

/** One text in Chinese prose: half-width marks between Chinese made full-width, no dash set in spaces. */
function marks(part: string, opens: boolean): string {
  const wide: Record<string, string> = { ",": "，", ";": "；", ":": "：", "!": "！", "?": "？" };
  return (
    part
      .replace(
        new RegExp(`(${BEFORE})\\s*([,;:!?])\\s*(?=${AFTER}|$)`, "gu"),
        (_all, before: string, mark: string) =>
          // "16:9" and "1,000" are numbers.
          /\d/.test(before) ? `${before}${mark}` : `${before}${wide[mark] ?? mark}`,
      )
      .replace(new RegExp(`([${HAN}）」』》”])\\.(?=\\s*(?:${AFTER}|$))`, "gu"), "$1。")
      .replace(
        new RegExp(`(\\d|[A-Za-z])\\s*([,;])\\s+(?=[${HAN}])`, "gu"),
        (_all, a: string, m) => `${a}${wide[m as string] ?? ""}`,
      )
      .replace(new RegExp(`([${HAN}）」』》”%])\\s+[—–-]+\\s+`, "gu"), "$1，")
      .replace(new RegExp(`\\s+[—–-]+\\s+(?=[${HAN}])`, "gu"), "，")
      // "5 – 10" is a range.
      .replace(/(?<!\d)\s+[—–]+\s+|\s+[—–]+\s+(?!\d)/gu, ", ")
      .replace(/([，。；：！？、])[ \t]+/gu, "$1")
      .replace(opens ? /^\s+/u : /(?!)/u, "")
      .replace(/[ \t]+/g, " ")
  );
}

/**
 * A field's lines as one: what makes a list, a quote or a heading of a line
 * goes, and a line that ends in no mark is joined with a comma. "- 2 °C"
 * may be a reading below zero, so a mark before a number stays.
 */
export function oneLine(text: string): string {
  const bare = withoutMarks(text);
  // A line break inside a quote is a space of what is quoted, not a comma.
  const whole = quotedIn(bare).reduceRight(
    (made, [a, b]) =>
      made.slice(0, a) + made.slice(a, b).replace(/\s*[\r\n]+\s*/g, " ") + made.slice(b),
    bare,
  );
  const lines = whole
    .split(/\r\n|\r|\n/)
    .map((line) => {
      const text = line
        .trim()
        .replace(/^(?:#{1,6}\s+|>\s*|[-*+]\s+(?!\d))+/u, "")
        .trim();
      // A line that goes on in small letters was only wrapped there.
      return { text, wrapped: text === line.trim() && /^\p{Ll}/u.test(text) };
    })
    .filter(({ text }) => text !== "");
  return lines.reduce((made, { text: line, wrapped }) => {
    if (made === "") return line;
    if (wrapped && /[\p{L}\p{N}]$/u.test(made)) return `${made} ${line}`;
    if (/[，。；：！？、]["'”’)\]」』）》]*$/u.test(made)) return `${made}${line}`;
    if (/[,;:.!?…]["'”’)\]」』）》]*$/u.test(made)) return `${made} ${line}`;
    return HAS_HAN.test(made) ? `${made}，${line}` : `${made}, ${line}`;
  }, "");
}

/** A field's text for a paragraph of the model prompt: on one line, in the marks of Chinese prose; what it quotes stays. */
export function prose(text: string): string {
  const flat = oneLine(text);
  let made = "";
  let from = 0;
  for (const [a, b] of quotedIn(flat)) {
    made += marks(flat.slice(from, a), from === 0) + flat.slice(a, b);
    from = b;
    // A comma right after a quote belongs to the prose around it.
    const after = new RegExp(`^\\s*([,;])\\s*(?=[${HAN}])`, "u").exec(flat.slice(from));
    if (after) {
      made += after[1] === "," ? "，" : "；";
      from += after[0].length;
    }
  }
  made += marks(flat.slice(from), from === 0);
  return shotWords(made).trim();
}

/** "shot 3", as the scene reader writes it, is the third shot in Chinese too. */
function shotWords(text: string): string {
  let made = "";
  let from = 0;
  const put = (part: string): string =>
    HAS_HAN.test(text)
      ? part.replace(/\s*(?<![\p{L}\p{N}_-])shot (\d+)(?![\p{N}_-])\s*/giu, "第 $1 個鏡頭")
      : part;
  for (const [a, b] of quotedIn(text)) {
    made += put(text.slice(from, a)) + text.slice(a, b);
    from = b;
  }
  return made + put(text.slice(from));
}

/** A text without the mark it ends in, to be joined to more. */
export function open(text: string): string {
  return prose(text)
    .replace(/[\s.。．,，;；:：、]+$/u, "")
    .trim();
}

/** A text as a sentence of the paragraph: with a stop of its own script, once. */
export function stop(text: string): string {
  const made = text.trim().replace(/[\s,，;；:：、]+$/u, "");
  if (made === "") return "";
  if (ENDED.test(made)) return made;
  if (new RegExp(`[${HAN}」』）》】]$`, "u").test(made)) return `${made}。`;
  // A name in Latin letters at the end of a Chinese sentence ends it in a Chinese stop.
  const count = (form: RegExp): number => made.match(form)?.length ?? 0;
  return count(new RegExp(`[${HAN}]`, "gu")) >= count(/[A-Za-z]/g) / 2 ? `${made}。` : `${made}.`;
}

/** A field's text as a sentence of the paragraph. */
export const sentenceOf = (text: string): string => stop(prose(text));

/** Two texts of one paragraph, with a space after a Latin stop, and before a Latin text that follows a quote. */
export function glue(before: string, after: string): string {
  if (before === "" || after === "") return "";
  if (/[.!?]$/.test(before)) return " ";
  return /[.!?…"')\]]$/u.test(before) && /^[\p{Script=Latin}\d"'([]/u.test(after) ? " " : "";
}

export function joined(texts: readonly string[]): string {
  return texts.reduce((made, text) => `${made}${glue(made, text)}${text}`, "");
}

/** A stop before a number belongs to what comes next: "No. 5", "approx. 3 m". */
const SHORT_BEFORE =
  /(?<!\p{L})(?:Mr|Mrs|Ms|Dr|St|Mt|Prof|No|Fig|Vol|Chap|Sect|Bldg|approx|vs|etc|e\.g|i\.e|\p{Lu})$/iu;

/**
 * The sentences of a paragraph's text, in order. Nothing is split inside
 * quotes or brackets, and a text whose quote never closes is split no
 * further: the final pass cuts whole sentences only (D-95).
 */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const end = quoteEnd(text, i);
    if (end !== -1) {
      if (end === text.length) break;
      i = end + 1;
      continue;
    }
    const mark = /^(?:[。！？]+|[.!?]+(?=\s|$))/u.exec(text.slice(i))?.[0];
    if (mark === undefined) {
      i += 1;
      continue;
    }
    const rest = text.slice(i + mark.length);
    const goesOn =
      /^[.]/.test(mark) &&
      (/^\s+\p{Ll}/u.test(rest) || SHORT_BEFORE.test(text.slice(start, i)) || mark.length > 1);
    i += mark.length;
    if (goesOn && rest.trim() !== "") continue;
    out.push(text.slice(start, i).trim());
    start = i;
  }
  const last = text.slice(start).trim();
  if (last !== "") out.push(last);
  return out.filter((one) => one !== "");
}

/** What bungo calls the terms it knows, in Chinese: a whole field or its first words, never a word inside a text. */
const SIZES: Record<string, string> = {
  wide: "全景",
  "very wide": "大遠景",
  "extreme wide": "大遠景",
  full: "全身景",
  medium: "中景",
  "medium wide": "中全景",
  "medium full": "中全景",
  "medium close": "中近景",
  "medium close-up": "中近景",
  "close-up": "特寫",
  "close up": "特寫",
  closeup: "特寫",
  "extreme close-up": "大特寫",
  "extreme close up": "大特寫",
  long: "遠景",
  "extreme long": "大遠景",
  establishing: "交代環境的全景",
  two: "雙人鏡頭",
  three: "三人鏡頭",
  aerial: "空拍",
  insert: "插入特寫",
};
const MOVES: Record<string, string> = {
  "locked off": "鎖定機位",
  "locked-off": "鎖定機位",
  locked: "鎖定機位",
  static: "鎖定機位",
  "dolly in": "推近",
  "push in": "推近",
  "slow push in": "緩慢推近",
  "dolly out": "拉遠",
  "pull back": "拉遠",
  "pull out": "拉遠",
  "tilt up": "上搖",
  "tilt down": "下搖",
  "pan left": "向左搖",
  "pan right": "向右搖",
  "truck left": "向左橫移",
  "truck right": "向右橫移",
  "crane up": "升高",
  "crane down": "下降",
  orbit: "環繞",
  handheld: "手持",
  tracking: "跟拍",
  follow: "跟拍",
  "zoom in": "變焦拉近",
  "zoom out": "變焦拉開",
};
const LENSES: Record<string, string> = {
  wide: "廣角鏡頭",
  "wide-angle": "廣角鏡頭",
  "wide angle": "廣角鏡頭",
  "ultra-wide": "超廣角鏡頭",
  "ultra wide": "超廣角鏡頭",
  telephoto: "長焦鏡頭",
  long: "長焦鏡頭",
  normal: "標準鏡頭",
  standard: "標準鏡頭",
  fisheye: "魚眼鏡頭",
  macro: "微距鏡頭",
  anamorphic: "變形寬銀幕鏡頭",
  "tilt-shift": "移軸鏡頭",
};
const FOCUS: Record<string, string> = {
  deep: "深焦",
  shallow: "淺景深",
  soft: "柔焦",
  sharp: "焦點清晰",
  selective: "選擇性對焦",
  split: "分割對焦",
  follow: "跟焦",
};
const KNOBS: Record<string, string> = {
  dominant: "主色",
  accents: "點綴色",
  saturation: "飽和度",
  contrast: "對比",
  blacks: "暗部",
  highlights: "亮部",
};

/** A field whose first words are a known term, with that term in Chinese; any other as written. */
function inChinese(text: string, terms: Record<string, string>, word: RegExp): string {
  const flat = oneLine(text);
  const cut = flat.search(/[,;:(，；：（]|\s[—–]\s/u);
  const head = (cut === -1 ? flat : flat.slice(0, cut)).trim().replace(/[.。]$/u, "");
  const term = terms[head.toLowerCase().replace(word, "").trim()];
  return open(term === undefined ? flat : `${term}${cut === -1 ? "" : flat.slice(cut)}`);
}

/** A move by the name a script may give it in English, inside a text: "拍鈕起 crane up 隨吊籃上升" (D-101). */
const named = (...names: string[]): string => `(?<![A-Za-z])(?:${names.join("|")})(?![A-Za-z])`;

/** Still-camera names shared by deduplication and timing; a subject's stillness is not one. */
const FIXED_CAMERA = new RegExp(
  `鎖定|锁定|固定機位|固定机位|固定不動|固定不动|(?:機位|机位|鏡頭|镜头)固定|(?:機位|机位|鏡頭|镜头)(?:完全)?不[動动]|${named("locked[- ]off", "static", "does not move", "no movement")}`,
  "iu",
);

/**
 * The moves a segment names once (D-95): each with the other words for the
 * same one. A rise and a descent are moves too, and so is a move named in
 * English where a text does not open with it (D-101).
 */
const VERBS: readonly [name: string, form: RegExp][] = [
  ["鎖定", FIXED_CAMERA],
  ["推近", new RegExp(`推近|推進|推进|推鏡|推向|推到|推上|${named("push in", "dolly in")}`, "iu")],
  [
    "拉遠",
    new RegExp(
      `拉遠|拉远|後拉|后拉|拉開|拉开|拉出|拉寬|拉宽|${named("pull back", "pull out", "dolly out", "zoom out")}`,
      "iu",
    ),
  ],
  ["拉近", new RegExp(`拉近|${named("zoom in")}`, "iu")],
  ["上搖", new RegExp(`上搖|上摇|仰搖|${named("tilt up")}`, "iu")],
  ["下搖", new RegExp(`下搖|下摇|俯搖|${named("tilt down")}`, "iu")],
  ["左搖", new RegExp(`左搖|左摇|[向往]左(?:橫|横)?[搖摇]|${named("pan left")}`, "iu")],
  ["右搖", new RegExp(`右搖|右摇|[向往]右(?:橫|横)?[搖摇]|${named("pan right")}`, "iu")],
  ["橫搖", /(?<![向往][左右])(?:橫|横)[搖摇]/u],
  ["橫移", new RegExp(`橫移|横移|平移|側移|${named("truck (?:left|right)")}`, "iu")],
  ["跟拍", new RegExp(`跟拍|跟攝|跟隨拍攝|${named("tracking")}`, "iu")],
  ["環繞", new RegExp(`環繞|环绕|繞拍|${named("orbit")}`, "iu")],
  ["升高", new RegExp(`升高|上升|${named("crane up")}`, "iu")],
  ["下降", new RegExp(`下降|${named("crane down")}`, "iu")],
];

/** Moves a camera text rules out, with those listed after them: "不推近也不拉遠", "不要推近或拉遠". */
const NOT_MOVED = (() => {
  const not =
    "(?:不|沒有|没有|別|别|勿|無|无|未|避免|禁止|停止)(?:要|再|用|需|會|会|做|是|能|可以|任何)*";
  const move = `(?:${VERBS.map(([, form]) => form.source).join("|")})`;
  return new RegExp(
    `${not}${move}(?:(?:也|或者|或是|或|和|與|与|及|跟|、)*(?:${not})?${move})*`,
    "gu",
  );
})();

/**
 * The same moves by the words that are a camera's alone, whatever field they
 * stand in: "推到" and "拉開" may be what a hand does.
 */
const STRICT: readonly [name: string, form: RegExp][] = [
  ["鎖定", /鎖定|锁定/u],
  ["推近", /推近/u],
  ["拉遠", /拉遠|拉远|拉寬|拉宽/u],
  ["拉近", /拉近/u],
  ["上搖", /上搖|上摇/u],
  ["下搖", /下搖|下摇/u],
  ["左搖", /左搖|左摇|[向往]左(?:橫|横)?[搖摇]/u],
  ["右搖", /右搖|右摇|[向往]右(?:橫|横)?[搖摇]/u],
  ["橫搖", /(?<![向往][左右])(?:橫|横)[搖摇]/u],
  ["橫移", /橫移|横移|平移/u],
  ["跟拍", /跟拍/u],
  ["環繞", /環繞|环绕/u],
];
/**
 * A move that only says when something else is: "右搖後巷子往深處收", "焦點隨上搖
 * 移到臉" (D-98). It opens its clause, or follows "隨". A camera held still is none.
 */
const ANCHOR = (() => {
  const move = `(?:${STRICT.filter(([name]) => name !== "鎖定")
    .map(([, form]) => form.source)
    .join("|")})`;
  const done = "(?:停住|停下|停穩|停稳|結束|结束|完成|完)?";
  const when =
    "(?<after>之後|之后|以後|以后|[後后](?![退方面景仰來来的]))|(?<during>的?時候|的?时候|的同時|的同时|時(?![間候的])|时(?![间候的]))";
  return new RegExp(
    `^(?<lead>\\s*)(?:[當当等在]|隨著?|随着?)?(?<camera>鏡頭|镜头|機位|机位)?(?<move>${move})${done}(?:${when})[，,]?|(?<with>隨著?|随着?)(?:鏡頭|镜头|機位|机位)?(?<along>${move})(?![時时後后之以的])`,
    "u",
  );
})();

/** The move a clause only tells the time by, or null. */
function anchorIn(
  clause: string,
): { verb: string; after: boolean; without: (word: string) => string } | null {
  const hit = quotedIn(clause).length > 0 ? null : ANCHOR.exec(clause);
  const groups = hit?.groups;
  if (!hit || !groups) return null;
  const words = groups["move"] ?? groups["along"] ?? "";
  const verb = STRICT.find(([, form]) => form.test(words))?.[0];
  if (verb === undefined) return null;
  const [from, to] = [hit.index, hit.index + hit[0].length];
  return {
    verb,
    after: groups["after"] !== undefined,
    without: (word) =>
      groups["with"] === undefined
        ? `${groups["lead"] ?? ""}${word}，${groups["camera"] ?? ""}${clause.slice(to)}`
        : `${clause.slice(0, from)}跟著${clause.slice(to)}`,
  };
}

/** Whether a text tells the time by this camera move, which then has to be told before it (D-101). */
export const tellsTimeByMove = (text: string, move: string): boolean =>
  clausesOf(text).some((clause) => {
    const anchor = anchorIn(clause);
    return anchor !== null && verbsIn(move).includes(anchor.verb);
  });

/** A text without what it quotes and without the moves it rules out: a move that is denied is none (D-97). */
const moving = (text: string): string => outside(text).replace(NOT_MOVED, "");

const verbsIn = (text: string): string[] => {
  const bare = moving(text);
  return VERBS.filter(([, form]) => form.test(bare)).map(([name]) => name);
};

/** A text without what it quotes. */
function outside(text: string): string {
  let made = "";
  let from = 0;
  for (const [a, b] of quotedIn(text)) {
    made += text.slice(from, a);
    from = b;
  }
  return made + text.slice(from);
}

/** A camera text of a segment: the shot's own, or a beat's; `fixed` for the size, which is never dropped. */
export interface CameraText {
  from: string;
  text: string;
  fixed?: true;
  /** The beat that makes it, counted from 0; none for the shot's own. */
  beat?: number;
}

/** A telling of a move that another one stands for. */
export interface DroppedMove {
  from: string;
  text: string;
  /** Where its moves are told now. */
  at: string[];
  /** The field whose longer words are told there, when they are not that place's own. */
  words?: string;
  /** The beat's moment went with it: the move is told somewhere else in the shot. */
  late: boolean;
}

/** What joins a clause to the one before it: nothing, once that one is gone. */
const THEN = /^(?:然後|然后|接著|接着|隨後|随后|之後|之后|最後|最后|再(?![次度一]))+[，,\s]*/u;

/**
 * The camera texts of one segment with each move told once (D-95). A move
 * is its clause and the clauses after it that name no move ("推近，越過她
 * 的肩膀"). The rules are few, and keep a text wherever they do not fit (D-97):
 *
 * - A clause goes only when every move it names is told by another one. One
 *   that names a move told nowhere else stays whole, also when it says a
 *   second one again (`again`).
 * - Of two tellings the longer stays, and of two as long the later. A move
 *   that the shot and its first beat both name starts with the shot: one of
 *   those two stays, whatever a later beat says.
 * - A move the shot gives in more words than the beat that first names it is
 *   told in those words at that beat, which knows when (D-96). Only a whole
 *   telling of the very same moves goes there, and never a camera held still.
 * - A clause that only tells the time by a move ("推近後停在臉上") tells the move
 *   when nothing else in the segment does, and else none (D-98).
 */
export function eachMoveOnce(texts: readonly CameraText[]): {
  texts: string[];
  dropped: DroppedMove[];
  again: { from: string; text: string; moves: string[] }[];
  /** Each move, and which of the texts tells it. */
  told: Map<string, number>;
} {
  interface Piece {
    of: number;
    text: string;
    verbs: string[];
    keep: boolean;
    /** The field its words come from, when it is not its own. */
    words?: string;
  }
  const trimmed = (text: string): string => text.replace(/^[\s，；,;、]+|[\s，；,;、]+$/gu, "");
  const pieces: Piece[] = [];
  const byTime = (clause: string): string[] => {
    const anchor = anchorIn(clause);
    return anchor ? verbsIn(anchor.without("之後")) : verbsIn(clause);
  };
  const really = new Set(texts.flatMap(({ text }) => clausesOf(text).flatMap(byTime)));
  for (const [of, given] of texts.entries()) {
    let last: Piece | null = null;
    for (const clause of clausesOf(given.text)) {
      const anchor = anchorIn(clause);
      const anchored = anchor !== null && really.has(anchor.verb);
      const verbs = anchored ? byTime(clause) : verbsIn(clause);
      // What says no move goes on with the one before it, up to a half stop.
      if (
        last &&
        last.verbs.length > 0 &&
        verbs.length === 0 &&
        !anchored &&
        !/[；。;.]\s*$/u.test(last.text)
      )
        last.text += clause;
      else {
        last = { of, text: clause, verbs, keep: false };
        pieces.push(last);
      }
    }
  }
  const given = (piece: Piece): CameraText => texts[piece.of] as CameraText;
  const isShots = (piece: Piece): boolean =>
    given(piece).beat === undefined && given(piece).fixed !== true;
  const named = (piece: Piece, by: (one: Piece) => boolean): boolean =>
    pieces.some((one) => by(one) && one.verbs.some((verb) => piece.verbs.includes(verb)));
  const atStart = (piece: Piece): boolean =>
    (isShots(piece) && named(piece, (one) => given(one).beat === 0)) ||
    (given(piece).beat === 0 && named(piece, isShots));
  const told = new Map<string, Piece>();
  const again: { from: string; text: string; moves: string[] }[] = [];
  const order = [...pieces].sort(
    (a, b) =>
      Number(given(b).fixed === true) - Number(given(a).fixed === true) ||
      Number(atStart(b)) - Number(atStart(a)) ||
      Array.from(b.text).length - Array.from(a.text).length ||
      b.of - a.of,
  );
  for (const piece of order) {
    const twice = piece.verbs.filter((verb) => told.has(verb));
    piece.keep =
      given(piece).fixed === true || piece.verbs.length === 0 || twice.length < piece.verbs.length;
    if (!piece.keep) continue;
    if (twice.length > 0)
      again.push({ from: given(piece).from, text: trimmed(piece.text), moves: twice });
    for (const verb of piece.verbs) if (!told.has(verb)) told.set(verb, piece);
  }
  const gone = pieces
    .filter((piece) => !piece.keep)
    .map((piece) => ({ piece, text: trimmed(piece.text) }));
  for (const { piece } of gone) {
    const other = told.get(piece.verbs[0] ?? "");
    const first = pieces.find(
      (one) =>
        given(one).beat !== undefined && one.verbs.some((verb) => other?.verbs.includes(verb)),
    );
    if (
      !other ||
      !isShots(other) ||
      first !== piece ||
      other.verbs.includes("鎖定") ||
      other.verbs.join() !== piece.verbs.join() ||
      again.some(({ moves }) => moves.some((verb) => other.verbs.includes(verb)))
    )
      continue;
    const words = trimmed(other.text).replace(/[。.]$/u, "");
    piece.text = `${words}${/[\s，；。,;.、]*$/u.exec(piece.text)?.[0] ?? ""}`;
    piece.words = given(other).from;
    piece.keep = true;
    other.keep = false;
    for (const verb of other.verbs) told.set(verb, piece);
  }
  const dropped = gone.map(({ piece, text }): DroppedMove => {
    const here = piece.keep
      ? [piece]
      : [...new Set(piece.verbs.flatMap((verb) => told.get(verb) ?? []))];
    const words = here.find((one) => one.words !== undefined)?.words;
    return {
      from: given(piece).from,
      text,
      at: [...new Set(here.map((one) => given(one).from))],
      ...(words === undefined ? {} : { words }),
      late: (given(piece).beat ?? 0) > 0 && here.some((one) => one.of !== piece.of),
    };
  });
  return {
    texts: texts.map((one, of) => {
      const own = pieces.filter((piece) => piece.of === of);
      const kept = own.filter((piece) => piece.keep);
      const text = trimmed(kept.map((piece) => piece.text).join(""));
      // A text whose first clause went, or came from elsewhere, opens anew.
      if (text === "" || (kept[0] === own[0] && kept[0]?.words === undefined)) return text;
      const opened = text.replace(THEN, "");
      return one.beat === undefined ? opened : beatCamera(opened);
    }),
    dropped,
    again,
    told: new Map([...told].map(([verb, piece]) => [verb, piece.of])),
  };
}

/** A text of a segment, and when it is told: a shot's framing below 0, what goes with the n-th beat from n up to n + 1. */
export interface TimedText {
  text: string;
  at: number;
  /** It is the camera's, so a clause of it may go to the move it speaks of. */
  camera?: boolean;
  /** Something of it must stay where it is: the shot's size. */
  stays?: boolean;
}

/**
 * The texts of one segment without the moves that only say when (D-98):
 * the move is named where it is told, so after it "右搖後" is "之後" and
 * "右搖時" is "這時". What the camera's own fields say ahead of the move goes
 * right behind it (`moved`, by when the move is told), words and all. A
 * clause that neither fits, or that another move has come between, stays as written, and the count of the finished
 * segment tells the agent.
 */
export function withoutAnchors(
  texts: readonly TimedText[],
  toldAt: ReadonlyMap<string, number>,
): { texts: string[]; moved: { of: number; at: number; text: string }[] } {
  const moved: { of: number; at: number; text: string }[] = [];
  // The moves in the order they are told: "之後" and "這時" mean the last one only.
  const told = texts.flatMap(({ text, at }) =>
    clausesOf(text).flatMap((clause) => {
      const anchor = anchorIn(clause);
      if (anchor && toldAt.get(anchor.verb) !== at) return [];
      return STRICT.filter(([name]) => name !== "鎖定")
        .flatMap(([verb, form]) =>
          [...moving(clause).matchAll(new RegExp(form.source, "gu"))].map((hit) => ({
            verb,
            at,
            index: hit.index,
          })),
        )
        .sort((a, b) => a.index - b.index);
    }),
  );
  const lastBefore = (at: number): string | undefined =>
    told
      .filter((one) => one.at < at)
      .sort((a, b) => a.at - b.at)
      .at(-1)?.verb;
  const lastAt = (at: number): string | undefined =>
    told.filter((one) => one.at === at).at(-1)?.verb;
  const out = texts.map(({ text, at, camera, stays }, of) => {
    const groups: { text: string; to: number | null }[] = [];
    let open = false;
    for (const clause of clausesOf(text)) {
      const anchor = anchorIn(clause);
      const place = anchor ? toldAt.get(anchor.verb) : undefined;
      const last = groups.at(-1);
      if (!anchor || place === undefined) {
        // What follows a clause that goes is about it, up to a half stop or the next move.
        if (open && last && verbsIn(clause).length === 0) last.text += clause;
        else groups.push({ text: clause, to: null });
        open = open && verbsIn(clause).length === 0 && !/[；。;.]\s*$/u.test(clause);
        continue;
      }
      // "這時" is only right beside the one move it can mean; "之後" holds from there on.
      const near =
        (at - place < 1 || (place < 0 && at < 1)) &&
        told.filter((one) => (place < 0 ? one.at < at : one.at === place)).length === 1;
      const word = anchor.after ? "之後" : "這時";
      if (place < at && (anchor.after || near) && lastBefore(at) === anchor.verb) {
        groups.push({ text: anchor.without(word), to: null });
        open = false;
      } else if (place > at && camera === true && lastAt(place) === anchor.verb) {
        const rest = anchor.without(word);
        // "焦點…，右搖時移到車上": the clause leaves its subject behind.
        const focus = /^\s*焦/u.test(text) && !/焦/u.test(clause);
        groups.push({
          text: focus ? rest.replace(/，(?=[移換换轉转落停回到在跟])/u, "，焦點") : rest,
          to: place,
        });
        open = !/[；。;.]\s*$/u.test(clause);
      } else {
        groups.push({ text: clause, to: null });
        open = false;
      }
    }
    if (stays === true && groups.every(({ to }) => to !== null)) return text;
    for (const group of groups)
      if (group.to !== null)
        moved.push({
          of,
          at: group.to,
          text: group.text.replace(/^[\s，；,;、]+|[\s，；,;、]+$/gu, ""),
        });
    if (moved.every((one) => one.of !== of)) return groups.map((group) => group.text).join("");
    const left = groups
      .filter(({ to }) => to === null)
      .map((group) => group.text)
      .join("")
      .replace(/^[\s，；,;、]+|[\s，；,;、]+$/gu, "");
    return /[。.]\s*$/u.test(text) && left !== "" ? stop(left) : left;
  });
  return { texts: out, moved };
}

/** A text in its clauses, each with the mark after it; quotes and brackets are never split. */
function clausesOf(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const end = quoteEnd(text, i);
    if (end !== -1) {
      if (end === text.length) break;
      i = end;
    } else if (/[，；。]/u.test(text[i] ?? "") || /^[,;.]\s/.test(text.slice(i, i + 2))) {
      out.push(text.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (text.slice(start).trim() !== "") out.push(text.slice(start));
  return out;
}

/** The framing and the move of a shot's camera, in Chinese where they are terms bungo knows; null for one that says nothing. */
export function framing(camera: Pick<SceneCamera, "shot_size" | "camera_move">): {
  size: string | null;
  move: string | null;
} {
  return {
    size: said(camera.shot_size)
      ? inChinese(camera.shot_size, SIZES, /\s+(?:shot|framing)$/)
      : null,
    move: said(camera.camera_move) ? inChinese(camera.camera_move, MOVES, /\s+shot$/) : null,
  };
}

/** A camera text that holds the camera still: it has no moment of its own (D-96), so no seconds either (D-101). */
export const holdsStill = (text: string): boolean =>
  !verbsIn(text).some((verb) => verb !== "鎖定") &&
  (FIXED_CAMERA.test(moving(text)) ||
    clausesOf(moving(text)).some((clause) =>
      /^(?:鏡頭|镜头|機位|机位|畫面|画面)?(?:起幅)?(?:完全|停住)?不[動动](?:[，；。,;.]|$)/u.test(
        open(clause),
      ),
    ));

/**
 * A beat's camera text: a known term in Chinese, and "鏡頭" before a move
 * that names no camera. What the frame holds, said after the move ("升高：…都
 * 在畫面裡"), names none (D-101).
 */
export function beatCamera(text: string): string {
  const made = inChinese(text, MOVES, /\s+shot$/);
  const [head = ""] = made.split(/[，；。：,;:]/u);
  return HAS_HAN.test(made.slice(0, 1)) &&
    !/鏡頭|镜头|機位|机位/u.test(made) &&
    !/畫面|画面/u.test(head)
    ? `鏡頭${made}`
    : made;
}

/** What a camera says beside its framing and its move: lens, focus, light, effect and colour, a sentence each. Never its motivation (D-95). */
export function cameraSettings(camera: SceneCamera): string[] {
  const out: string[] = [];
  if (said(camera.lens)) {
    const lens = inChinese(camera.lens, LENSES, /\s+lens$/);
    out.push(stop(lens.replace(/^(\d+(?:\.\d+)?)\s?mm(?:\s+lens)?(?=$|[，；,;：])/u, "$1mm 鏡頭")));
  }
  if (said(camera.focus)) out.push(stop(inChinese(camera.focus, FOCUS, /\s+focus$/)));
  if (said(camera.light)) out.push(sentenceOf(camera.light));
  if (camera.vfx && said(camera.vfx.technique)) out.push(sentenceOf(camera.vfx.technique));
  const colour = colourIn(camera);
  if (colour) {
    const palette = [
      said(colour.dominant) ? `主色是${open(colour.dominant)}` : "",
      said(colour.accent) ? `點綴色是${open(colour.accent)}` : "",
      said(colour.rest) ? `其他顏色${open(colour.rest)}` : "",
      ...colour.departures
        .filter((d) => said(d.to))
        .map((d) => `${KNOBS[d.knob] ?? open(d.knob)}變成${open(d.to)}`),
    ].filter((one) => one !== "");
    if (palette.length > 0) out.push(stop(palette.join("，")));
  }
  return out;
}

/** The handovers bungo knows by name, in Chinese. */
const JOINS: Record<string, string> = {
  "hard cut": "硬切",
  "smash cut": "猛然硬切",
  "match cut": "匹配剪接",
  "jump cut": "跳切",
  "whip cut": "甩鏡接過去",
  "whip pan": "甩鏡接過去",
  "cross dissolve": "疊化",
  dissolve: "疊化",
  crossfade: "疊化",
  "fade to black": "淡出到黑",
  "fade from black": "從黑淡入",
  "fade in": "淡入",
  "fade out": "淡出",
  fade: "淡出淡入",
  wipe: "劃接",
  iris: "圈接",
  "cut to black": "切到黑",
  cut: "硬切",
  "continuous take": "不剪接，一鏡到底",
};
/** The same, as a Chinese text opens with them; the longer before the shorter. */
const JOINS_HERE = [
  "不剪接，一鏡到底",
  "猛然硬切",
  "匹配剪接",
  "甩鏡接過去",
  "交叉疊化",
  "一鏡到底",
  "淡出淡入",
  "淡出到黑",
  "從黑淡入",
  "切到黑",
  "硬切",
  "跳切",
  "疊化",
  "溶接",
  "淡入",
  "淡出",
  "劃接",
  "圈接",
];

/** A handover in two: the kind bungo knows, and what else it says. */
function handoverParts(text: string): { kind: string | null; rest: string } {
  const flat = open(text);
  const here = JOINS_HERE.find((kind) => flat.startsWith(kind));
  if (here !== undefined)
    return { kind: here, rest: flat.slice(here.length).replace(/^[\s，、：；,:;]+/u, "") };
  const bare = flat.replace(/^(?:a|an|the)\s+/i, "");
  const term = HANDOVERS.find(
    (one) =>
      bare.toLowerCase() === one ||
      // "Cut in from black" is no "cut": a short word is a kind only where it ends.
      (bare.toLowerCase().startsWith(one) &&
        (one.includes(" ") ? /^[\s,;:，；：]/u : /^\s*[,;:，；：]/u).test(bare.slice(one.length))),
  );
  return term === undefined
    ? { kind: null, rest: flat }
    : {
        kind: JOINS[term] ?? term,
        rest: bare.slice(term.length).replace(/^[\s，、：；,:;]+/u, ""),
      };
}

/** A way out of a shot as the next one's way in: "硬切到下一鏡" is "硬切", "剪到下一鏡" is "剪進來". */
function inward(text: string): string {
  return open(text)
    .replace(/這一鏡|这一镜|本鏡|本镜|這個鏡頭|这个镜头/gu, "上一鏡")
    .replace(
      new RegExp(
        `(${JOINS_HERE.join("|")})?[到進入往]+下一(?:個|个)?(?:鏡頭|镜头|鏡|镜)(?!的)`,
        "gu",
      ),
      (_all, kind?: string) => kind ?? "進來",
    )
    .replace(/下一(?:個|个)?(?:鏡頭|镜头|鏡|镜)/gu, "這一鏡");
}

/**
 * The one way into a segment (D-98): what the shot itself says of its
 * entry, and the seam. The exit of the shot before is told only where it
 * says all that the entry does ("硬切，在門關上的時候" beside "硬切"), or there
 * is no entry; it is then written as the way in. An exit that says more
 * beside an entry that does too is `unsaid`.
 */
export function cutInto(given: {
  entry: string | null | undefined;
  exit: string | null | undefined;
  /** The exit says all that the entry says. */
  exitSaysAll: boolean;
  seams: readonly string[];
}): { text: string; kinds: string[]; unsaid: string | null } {
  const entry = said(given.entry) ? given.entry : null;
  const exit = said(given.exit) ? given.exit : null;
  const way = entry === null ? null : handoverParts(entry);
  const before = exit === null ? null : handoverParts(exit);
  // "硬切" says nothing that "硬切，在門關上的時候" does not.
  const bare = way !== null && way.kind !== null && way.rest === "" && before?.kind === way.kind;
  if (entry === null || way === null || given.exitSaysAll || bare)
    return {
      ...handoverProse([
        ...(exit === null ? (entry === null ? [] : [entry]) : [inward(exit)]),
        ...given.seams,
      ]),
      unsaid: null,
    };
  // An entry that only says what it opens on takes the kind of cut from the exit.
  const lent = way.kind === null && !/[剪切接轉转化劃]|\b(?:cut|dissolve|fade|wipe)/iu.test(entry);
  return {
    ...handoverProse([...(lent && before?.kind ? [before.kind] : []), entry, ...given.seams]),
    unsaid:
      exit !== null &&
      before !== null &&
      (before.rest !== "" || before.kind === null) &&
      open(exit) !== open(entry)
        ? exit
        : null,
  };
}

/**
 * One cut from what is told of it (D-95): the kind is said once and what
 * each text adds after it, so a segment opens with its cut.
 */
export function handoverProse(texts: readonly string[]): { text: string; kinds: string[] } {
  const parts = texts.filter((text) => said(text)).map(handoverParts);
  const kinds = [...new Set(parts.flatMap(({ kind }) => (kind === null ? [] : [kind])))];
  const rests = [...new Set(parts.map(({ rest }) => rest).filter((rest) => rest !== ""))];
  // "硬切到她的右側" is one clause: what starts with where it cuts to comes first.
  const [to] = kinds.length > 0 ? rests.filter((rest) => /^(?:到|回|進|至)/u.test(rest)) : [];
  const text = [`${kinds.join("，")}${to ?? ""}`, ...rests.filter((rest) => rest !== to)]
    .filter((one) => one !== "")
    .join("，");
  return { text, kinds };
}

/** A seam's kind, what it carries across and the state it leaves, as handover texts. */
export function seamTexts(seam: { kind: string; carries: string; state: string }): string[] {
  return [
    said(seam.kind) ? kindWords(seam.kind) : "",
    said(seam.state) ? open(seam.state) : "",
    said(seam.carries) ? `由${open(seam.carries)}帶過去` : "",
  ].filter((one) => one !== "");
}

/** What opens a name of an expression in quotes, and what closes it. */
const QUOTES: [string, string][] = [
  ["「", "」"],
  ["『", "』"],
  ["“", "”"],
  ['"', '"'],
  ["‘", "’"],
  ["'", "'"],
];

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What makes a clause say that a face is not made: "不再當機", "沒有當機". */
const DENIES = /[不沒没未別别勿無无非]/u;

/** What a clause says when a name in it is a face's: the face itself, or what one does to wear one. */
const FACE =
  /臉|脸|表情|神情|神色|眼神|露出|擺出|摆出|擠出|挤出|\b(?:face|faces|expression|look|looks)\b/iu;
/**
 * Whose face a bare name is, where the words before it in its clause end in
 * it: a pronoun for a person, or a word for the face ("他", "兩人", "眉眼", "一臉").
 */
const WHOSE =
  /(?:(?<![其吉])他|她)(?:們|们)?$|(?:兩人|两人|兩個人|两个人|自己|對方|对方|大家|所有人|眉眼|眉目|眉宇|臉上?|脸上?|臉色|脸色|表情|神情|神色|眼神)$|(?<![A-Za-z])(?:he|she|they|face|faces|eyes|look|expression)$/iu;
/** What may stand between whose face it is and the name: "還是", "也", "is still". */
const STILL =
  /(?:\s*(?:還|还|仍然?|依然|依舊|依旧|也|都|又|再|就|則|则|卻|却|是|(?<![A-Za-z])(?:is|are|was|were|stays?|remains?|goes|looks?|still|also|just)))*\s*$/iu;
/** What a clause says when the quoted words in it are writing: a poster, a sign, a title. */
const WRITING =
  /寫著|写着|寫了|写了|寫上|写上|印著|印着|刻著|刻着|貼著|贴着|標示|标示|招牌(?!的?(?:表情|動作|动作|笑|臉|脸))|海報|海报|牌子|看板|標語|标语|布條|布条|標籤|标签|螢幕|屏幕|封面|字樣|字样|大字|個字|个字|二字|\b(?:reads|says|sign|poster|label|titled|written)\b/iu;

/** A part of the face, as a clause of a card's expression or of a field opens with it. */
const FACE_PART =
  /^(?:眉頭|眉头|眉毛|眉心|雙眉|双眉|眉眼|眉目|眉宇|眉|眼神|眼睛|眼皮|眼角|眼眶|雙眼|双眼|兩眼|两眼|瞳孔|視線|视线|目光|眼|嘴唇|嘴角|嘴巴|雙唇|双唇|嘴|唇|牙關|牙关|牙齒|牙齿|下巴|下顎|下颚|臉頰|脸颊|額頭|额头|鼻子|鼻翼|臉|脸)/u;
/** The part of the face a clause opens with, or null. */
const facePart = (clause: string): string | null => FACE_PART.exec(clause.trim())?.[0] ?? null;
/**
 * A word for the whole face that a face may stand without (D-101): "眉眼是",
 * "表情是", "臉上是" before what the brows, the eyes and the mouth do say it
 * twice. A bare 臉 is such a word only at the head of its clause or after
 * 的: "側臉" and "一臉" are words of their own.
 */
const FACE_WORD =
  "(?:眉眼|眉目|眉宇|表情|神情|神色|臉色|脸色|臉上|脸上|(?<=^|[，。；！？,;.!?\\s的])(?:臉|脸))";
/** What may stand between such a word and the face, and stays: "還", "也". */
const STILL_HAN = "(?:還|还|仍然?|依然|依舊|依旧|也|都|又|再|就|則|则|卻|却)*";

/**
 * A reader that gives a card's expression as what the face does (D-95):
 * the model is not given the names, so "臉變成「定住」" reads as the
 * definition. A name in quotes is the card's where its clause speaks of a
 * face, or anywhere in a field that tells how a face acts (`acts`), and
 * never where the clause speaks of writing (D-96): a poster that reads
 * 「決意」 shows those words. Where it speaks of both ("臉上寫著「決意」") the
 * name stays, and is told (D-97). One without quotes is the card's where it
 * is said of a face, or, in such a field, where it ends its clause and the
 * words before it there say whose face it is (D-99): nothing, or "是", "還是"
 * or "也" alone, or words that end in the name of a card that has a face,
 * a pronoun or a word for the face, with or without such a word after them:
 * "阿傑當機，捧著肉包的手停在胸口", "側臉對著鏡頭，是決意。", "婆婆還是理所當然，".
 * After any other word the name is a word ("語氣理所當然。", "收銀機當機，").
 * Such a one, one of a single character, one a clause goes on after
 * ("理所當然地開口") and one in a clause that may deny it stay, and are told.
 * A field that already says what the face does,
 * in the card's words, keeps its name and gets nothing added. With one name
 * on two cards the one whose subject the text names last before it is meant,
 * and in a card's own text (`own`) that card's.
 *
 * A face joins the words around it (D-101). A clause of it that opens with
 * a part of the face goes where the field's own clause right before or
 * after it opens with the same part ("…，下巴往前，下巴朝車尾抬起"): the field
 * says of that part itself. And a word for the whole face before a face that
 * opens with a part of it goes, with a bare 是 ("眉眼是眉頭壓低…"); a word
 * between ("還是") stays.
 */
export function expressionReader(cards: readonly VideoCard[]): {
  read: (text: string, as?: { acts?: boolean; own?: VideoCard }) => string;
  /** The names that still stand in a text and that only a card explains. */
  left: (text: string, acts?: boolean) => string[];
} {
  const known = cards.flatMap((card) =>
    (card.expressions ?? []).map((one) => ({
      of: card,
      card: card.names.split(/[,，(（]/u)[0]?.trim() ?? card.names,
      name: one.name.trim(),
      text: open(one.text),
    })),
  );
  const names = [...new Set(known.map((one) => one.name))].sort((a, b) => b.length - a.length);
  const meant = (name: string, before: string, own?: VideoCard): string | null => {
    const all = known.filter((one) => one.name === name);
    const mine = all.find((one) => one.of === own);
    if (mine) return mine.text;
    if (new Set(all.map((one) => one.text)).size === 1) return all[0]?.text ?? null;
    const [nearest] = all
      .map((one) => ({ one, at: before.lastIndexOf(one.card) }))
      .filter(({ at }) => at !== -1)
      .sort((a, b) => b.at - a.at);
    return nearest?.one.text ?? null;
  };
  /** The clause a place of a text stands in. */
  const clauseAt = (text: string, at: number, end: number): string =>
    `${/[^，。；！？,;!?\n]*$/u.exec(text.slice(0, at))?.[0] ?? ""}${text.slice(at, end)}${/^[^，。；！？,;!?\n]*/u.exec(text.slice(end))?.[0] ?? ""}`;
  const quoted = (name: string): string =>
    QUOTES.map(([a, b]) => `${escaped(a)}\\s*${escaped(name)}\\s*${escaped(b)}`).join("|");
  /** A name without quotes that is said of a face. */
  const ofFace = (name: string): string[] => {
    const form = escaped(name);
    const face = "(?:表情|臉|脸|臉色|神情)(?:還|还|仍然|也|都|又|再)*";
    const becomes = "(?:是|為|为|變成|变成|換成|换成|轉為|转为|回到|維持|维持|保持|：|:)";
    // One character is a part of many words ("好笑", "笑臉"): only one that stands alone is a name.
    return Array.from(name).length === 1
      ? [`(?<=${face}${becomes}\\s*)${form}(?=\\s*(?:[，。；,;.]|$))`]
      : [`(?<=${face}${becomes}?\\s*)${form}`, `${form}(?=的?(?:表情|臉|脸|神情))`];
  };
  /** A text without its marks and spaces: what a face does reads the same whatever joins it. */
  const compact = (text: string): string => text.replace(/[\s\p{P}]+/gu, "");
  /** Whether a text already says what a name's face does, in a card's words. */
  const saysFace = (text: string, name: string): boolean =>
    known.some((one) => one.name === name && compact(text).includes(compact(one.text)));
  /**
   * What a name is given as at a place: its face, or itself where the text
   * says the face already, as written or by a place read before (`given`).
   */
  const faceOf = (
    name: string,
    hit: string,
    made: string,
    at: number,
    given: Set<string>,
    own?: VideoCard,
  ): string => {
    const text = meant(name, made.slice(0, at), own);
    if (text === null || given.has(text) || compact(made).includes(compact(text))) return hit;
    given.add(text);
    const face = fitted(text, made, at, at + hit.length);
    written.add(face);
    return face;
  };
  /** The faces as they were written into a text, for the words that stand before them. */
  const written = new Set<string>();
  /**
   * A face without the clauses the field says again (D-101): one that opens
   * with the part of the face that the field's own clause right before or
   * right after the name opens with, in the same sentence. Never all of it.
   */
  const fitted = (face: string, made: string, at: number, end: number): string => {
    const clause = "[^，。；！？,;.!?\\n]*";
    const after = new RegExp(`^\\s*[，,]\\s*(${clause})`, "u").exec(made.slice(end))?.[1] ?? "";
    // The name's own clause when it has words of its own, else the one before the comma.
    const own = new RegExp(`${clause}$`, "u").exec(made.slice(0, at))?.[0] ?? "";
    const before =
      own.replace(STILL, "").trim() !== ""
        ? own
        : (new RegExp(`(${clause})[，,]\\s*$`, "u").exec(made.slice(0, at - own.length))?.[1] ??
          "");
    const said = new Set([facePart(before), facePart(after)].filter((part) => part !== null));
    if (said.size === 0) return face;
    const clauses = face.split(/(?<=[，,；;])/u);
    const kept = clauses.filter((one) => !said.has(facePart(one) ?? ""));
    return kept.length === 0 || kept.length === clauses.length
      ? face
      : kept.join("").replace(/[\s，,；;]+$/u, "");
  };
  /**
   * Whether the words before a name in its clause leave it a face's: none,
   * or ones that end in whose it is, a card that has a face among them.
   */
  const saidOf = (before: string): boolean => {
    const whose = before.replace(STILL, "").trim();
    return whose === "" || WHOSE.test(whose) || known.some((one) => whose.endsWith(one.card));
  };
  const quotedAt = (text: string, at: number): boolean =>
    quotedIn(text).some(([a, b]) => at >= a && at < b);
  /** A name that ends its clause where a face acts (D-99); "是" at the head of the clause goes with it. */
  const endsClause = (name: string): RegExp =>
    new RegExp(
      // A name in Latin letters is a word of its own: "deadpan" is not in "deadpanned".
      `(是)?${/^[A-Za-z\d]/.test(name) ? "(?<![A-Za-z\\d])" : ""}${escaped(name)}(?=\\s*(?:[，。；！？,;.!?]|$))`,
      "giu",
    );
  const read = (text: string, { acts = false, own }: { acts?: boolean; own?: VideoCard } = {}) => {
    /** The faces this text has been given: one face is told once in a field. */
    const given = new Set<string>();
    // "臉是「定住」" names a face by what it is; what the face does follows "臉上".
    let made = text.replace(
      /(臉|脸)((?:還|还|仍然|也|都|又|再)?)(?:是|為|为)(?=\s*["'「『“‘])/gu,
      (hit, face: string, still: string, at: number) =>
        names.some((name) =>
          text
            .slice(at + hit.length)
            .trimStart()
            .slice(1)
            .startsWith(name),
        )
          ? `${face}上${/[還还]/u.test(still) ? `${still}是` : still}`
          : hit,
    );
    for (const name of names) {
      const form = escaped(name);
      made = made.replace(new RegExp(quoted(name), "giu"), (hit, at: number) => {
        const clause = clauseAt(made, at, at + hit.length);
        return !WRITING.test(clause) && (acts || FACE.test(clause))
          ? faceOf(name, hit, made, at, given, own)
          : hit;
      });
      const forms = [
        ...ofFace(name),
        ...(acts && Array.from(name).length > 1 ? [`(?<=^\\s*)${form}(?=\\s*[.。]?\\s*$)`] : []),
      ];
      made = made.replace(new RegExp(`(?:${forms.join("|")})`, "giu"), (hit, at: number) =>
        faceOf(name, hit, made, at, given, own),
      );
      if (!acts || Array.from(name).length < 2) continue;
      made = made.replace(endsClause(name), (hit, is: string | undefined, at: number) => {
        if (quotedAt(made, at)) return hit;
        const before = /[^，。；！？,;!?\n]*$/u.exec(made.slice(0, at))?.[0] ?? "";
        // "不再當機" and "沒有當機" say that the face is not made.
        if (DENIES.test(before)) return hit;
        // "語氣理所當然" and "收銀機當機" say it of no face: the name is a word there.
        if (!saidOf(`${before}${is ?? ""}`)) return hit;
        const text = faceOf(name, hit, made, at, given, own);
        if (text === hit) return hit;
        // "，是決意" is the face itself; "眉眼是…" keeps its word.
        const kept = is !== undefined && before.trim() !== "" ? is : "";
        // A name that opened a Latin sentence leaves it its capital.
        return `${kept}${/^\p{Lu}/u.test(hit) ? text.replace(/^\p{Ll}/u, (c) => c.toUpperCase()) : text}`;
      });
    }
    // "眉眼是眉頭壓低…" says the face twice: the word for it goes, with a bare "是" (D-101).
    for (const face of written) {
      if (facePart(face) === null) continue;
      made = made.replace(
        new RegExp(`(的)?${FACE_WORD}(${STILL_HAN})(是|為|为)?\\s*(?=${escaped(face)})`, "gu"),
        // "婆婆的臉還是…" is "婆婆還是…": "的" has nothing left to join.
        (_all, of: string | undefined, still: string, is: string | undefined) =>
          still === "" ? (of ?? "") : `${still}${is ?? ""}`,
      );
    }
    written.clear();
    return made;
  };
  return {
    read,
    left: (text, acts = false) =>
      names.filter((name) => {
        // What the face does stands there in the card's words: the name explains itself.
        if (saysFace(text, name)) return false;
        // Writing that shows the same words is no name; where a face is spoken of too, nobody can tell.
        const inQuotes = [...text.matchAll(new RegExp(quoted(name), "giu"))].some((hit) => {
          const clause = clauseAt(text, hit.index, hit.index + hit[0].length);
          return acts || FACE.test(clause) || !WRITING.test(clause);
        });
        const bare = outside(text);
        return (
          inQuotes ||
          new RegExp(ofFace(name).join("|"), "iu").test(bare) ||
          (acts && Array.from(name).length > 1 && bare.toLowerCase().includes(name.toLowerCase()))
        );
      }),
  };
}

/** What opens a negative that says its own "no". */
const SAYS_NO =
  /^(?:不要|不可以|不可|不准|不得|不出現|不出现|不需要?|不使用|不用|不加|不放|不配|不帶|不带|禁止|避免|請勿|请勿|勿|別(?!人)|别(?!人)|(?:no|never|without|avoid|not|don['’]t|do not)\s)/iu;
/** What may say "no" or name a thing that lacks something: "沒有多餘的手指", "沒有臉的路人". */
const MAY_SAY_NO = /^(?:沒有|没有|不會|不会|不能|無|无)/u;

/** A negative as it is said in the last line, and whether nobody can tell that it is one. */
export function negativeSentence(negative: { text: string; except?: string | undefined }): {
  text: string;
  unsure: boolean;
} {
  const text = open(negative.text);
  // The exception as it is given (D-101): 時 only where it says when itself, once.
  const given =
    negative.except === undefined
      ? ""
      : open(negative.except).replace(
          /^(?:[當当](?=[他她它你我](?:們|们)?.+(?:時候|时候|時|时)$)|除了|除非|except\s+)/iu,
          "",
        );
  const when = /(?:的)?(?:時候|时候|時|时)$/u;
  const excepted = when.test(given) ? `${given.replace(when, "")}時` : given;
  const except =
    negative.except === undefined
      ? ""
      : `（${excepted}${/[A-Za-z\d]$/.test(excepted) ? " " : ""}除外）`;
  const unsure = MAY_SAY_NO.test(text);
  return {
    text: stop(
      `${SAYS_NO.test(text) || unsure ? "" : /^[A-Za-z]/.test(text) ? "不要 " : "不要"}${text}${except}`,
    ),
    unsure,
  };
}

const NO =
  "(?:不要|不可以有|不可有|不出現|不出现|不需要?|不使用|不採用|不采用|不用|不加|不放|不配|不帶|不带|不含|不會有|不会有|不(?=配[樂乐])|禁止|避免|請勿|请勿|毫無|毫无|沒有|没有|無|无|零)";
const ANY = "(?:有|加|放|出現|出现|任何|所有|形式的|種類的|语言的|語言的)*";
const SUBTITLES = new RegExp(
  `^(?:${NO})?${ANY}(?:螢幕|畫面|硬|燒錄)?字幕$|^(?:no |any |without )*(?:burned-in )?(?:subtitles?|captions?)(?:(?: or | and |, )(?:burned-in )?(?:subtitles?|captions?))*(?: of any kind| at all| anywhere)?$`,
  "iu",
);
const WHOLE =
  "(?:全片|[整這这本](?:支|部|個|个)?(?:影片|短片|片子|片)|也|並|并|全程|從頭到尾|从头到尾|完全|都|，|,|\\s)*";
const MUSIC =
  "(?:背景|任何)*(?:配樂|配乐|音樂|音乐)|(?:background )?(?:music|score)(?: at all| anywhere| throughout| of any kind)?";
const NO_MUSIC = new RegExp(`^${WHOLE}(?:${NO}${ANY}|(?:no|without)(?: any)? )(?:${MUSIC})$`, "iu");
const BARE_MUSIC = new RegExp(`^(?:any )?(?:${MUSIC})$`, "iu");
const NARRATION = new RegExp(
  `^(?:${NO})?${ANY}(?:旁白|旁白聲|旁白声)$|^(?:no |any )*(?:narration|voice-?over)$`,
  "iu",
);

/** A negative that the last line or the audio says in its own words: subtitles, background music, narration. */
export function standingBan(text: string): "subtitles" | "music" | "narration" | null {
  const bare = open(text);
  if (SUBTITLES.test(bare)) return "subtitles";
  if (NO_MUSIC.test(bare) || BARE_MUSIC.test(bare)) return "music";
  return NARRATION.test(bare) ? "narration" : null;
}

/** What a ban on music may list beside it: "沒有旁白和配樂", "no music or narration". */
const BESIDE =
  "(?:旁白|字幕|歌曲|歌聲|歌声|人聲|人声|對白|对白|解說|解说|narration|voice-?over|subtitles?|songs?|singing|dialogue)";
const AND = "\\s*(?:和|或|與|与|跟|及|、|or|and|nor)\\s*";
/** A clause that says there is no music: alone, in a list, or with what there is instead ("沒有配樂只有環境音"). */
const NO_MUSIC_CLAUSE = new RegExp(
  `^(?:(?:聲音|声音|音樂|音乐|配樂|配乐|sound|audio|music)\\s*[:：]\\s*)?${WHOLE}(?:there(?: is|'s|’s) )?(?:${NO}${ANY}|(?:no|without)(?: any)? )(?:${BESIDE}${AND})*(?:${MUSIC})(?:${AND}(?:${NO}|no )?${BESIDE})*(?:\\s*(?:只|僅|仅|而只|only |just ).*)?$`,
  "iu",
);
/** "音樂：無", "配樂全無", "配樂都不需要", "music: none". */
const MUSIC_NONE = new RegExp(
  `^${WHOLE}(?:背景)?(?:配樂|配乐|音樂|音乐|music|score)\\s*(?:[:：]|是|全|都|一概)?\\s*(?:${NO}有?|none|no)$`,
  "iu",
);
/** A field that is a "no" and nothing else: "無", "沒有", "不需要". */
const ONLY_NO = new RegExp(`^${WHOLE}(?:${NO}|不|沒|没|全無|全无)(?:有|任何)?$`, "iu");
/** Any word that may deny or end what its clause speaks of. Wide on purpose: it only makes a note (D-97). */
const MAY_DENY =
  /[不沒没無无零免勿未靜静停]|(?<![特個个分])[別别]|非(?!常)|拒絕|拒绝|取消|省略|拿掉|去掉|關掉|关掉|切斷|切断|\b(?:no|not|none|without|never|zero|silen\w*)\b/iu;
/** What holds the clause after it to a part of the piece: "切斷以後，沒有配樂". */
const LIMITS =
  /以後|以后|以前|之後|之后|之前|直到|等到|開始|开始|結束|结束|最後|最后|結尾|结尾|片頭|片头|片尾|開頭|开头|前半|後半|后半|中段|第.{0,3}[鏡镜段秒幕]|這一段|这一段|[那這这]一?刻|[時时]候?$|[後后前]$|除了|\b(?:until|till|after|before|when|while|once|from|except|during|unless|first|last|end|start|then)\b/iu;
/** What holds the clause before it to a part: "沒有配樂，直到他接住". */
const LIMITS_BEFORE =
  /^(?:一?直到|等到|除了|除非)|才|以前|之前|\b(?:until|till|except|unless|before|after)\b/iu;
/** Words for music that is heard. A drum or a piano in the scene reads the same, so what is found is told, never acted on. */
const MUSICAL =
  /配樂|配乐|(?:音樂|音乐)(?![盒課课教廳厅])|樂句|乐句|旋律|樂器|乐器|樂團|乐团|樂隊|乐队|主題曲|主题曲|歌曲|弦樂|弦乐|管弦|銅管|铜管|木管|合唱|交響|交响|鋼琴|钢琴|吉他|太鼓|大鼓|鼓聲|鼓声|鼓點|鼓点|小提琴|大提琴|貝斯|贝斯|合成器|\b(?:music(?! box)|melod(?:y|ies)|soundtrack|piano|guitars?|strings|orchestra\w*|choir|brass|synth\w*|violins?|cellos?|drums?|drumbeat|bassline)\b/iu;

/** What a sound text says of music. */
export interface MusicSaid {
  /** A clause says that there is none, and nothing in its sentence holds it to a part of the piece. */
  none: boolean;
  /** Music and a "no" in one clause that may be about a part, or a kind, of it. */
  unsure: boolean;
  /** Music is described. */
  some: boolean;
}

/** An instrument that is ruled out: no word on whether there is music. */
const NO_INSTRUMENT = new RegExp(`${NO}[有任何加放]*(?!${MUSIC})(?:${MUSICAL.source})`, "giu");

/**
 * What a sound text says of music, clause by clause (D-96): "全片沒有配樂，
 * 只有環境音。" says that there is none. Every other clause that has a word
 * for music and a word that may deny it is not sure (D-97): after a colon,
 * or beside a clause that sets a time ("切斷以後，沒有配樂"), it may hold for
 * a part only. Who reads this tells the agent, and guesses nothing.
 */
export function musicSaid(text: string): MusicSaid {
  const out: MusicSaid = { none: false, unsure: false, some: false };
  const all = text.split(/\r\n|\r|\n/).flatMap((line) => sentencesOf(line));
  for (const [n, sentence] of all.entries()) {
    const clauses = clausesOf(sentence).map((clause) =>
      clause.replace(/^[\s，；,;、]+|[\s，；。,;.、!！]+$/gu, ""),
    );
    const held = /[:：]\s*$/u.test(all[n - 1] ?? "。");
    for (const [c, clause] of clauses.entries()) {
      const none = NO_MUSIC_CLAUSE.test(clause) || MUSIC_NONE.test(clause);
      if (none) {
        const limited =
          held ||
          clauses.slice(0, c).some((one) => LIMITS.test(one)) ||
          clauses.slice(c + 1).some((one) => LIMITS_BEFORE.test(one)) ||
          /(?:until|till|except|unless|before|after|直到|除了)/iu.test(clause);
        if (limited) out.unsure = true;
        else out.none = true;
      }
      // "沒有配樂只有鋼琴": what follows "只有" is heard, whatever the "no" before it rules out.
      const parts = outside(clause).split(/(?=只|僅|仅|\bonly\b|\bjust\b)/iu);
      for (const part of none ? parts.slice(1) : parts) {
        const rest = part.replace(NO_INSTRUMENT, "");
        if (!MUSICAL.test(rest)) continue;
        if (MAY_DENY.test(rest)) out.unsure = true;
        else out.some = true;
      }
    }
  }
  return out;
}

/**
 * What a music field says (D-97). It speaks of music whatever its words, so
 * a "no" and nothing else is no music, one with a "no" in it that names no
 * music is not sure, and anything else is the music.
 */
export function musicField(text: string): MusicSaid & { bare: boolean } {
  const bare = ONLY_NO.test(open(text).replace(/[。.!！]$/u, ""));
  if (bare) return { none: true, unsure: false, some: false, bare };
  const told = musicSaid(text);
  if (told.none || told.unsure || told.some) return { ...told, bare };
  return MAY_DENY.test(outside(text))
    ? { none: false, unsure: true, some: false, bare }
    : { none: false, unsure: false, some: true, bare };
}

/** A look that is drawn or animated, as its words say. */
const DRAWN_WORDS =
  "賽璐珞|赛璐珞|動畫|动画|手繪|手绘|水彩|漫畫|漫画|黏土|剪紙|\\b(?:cel|cels|anime|animation|animated|cartoon|gouache|watercolou?r|hand[- ]drawn|claymation)\\b";
const DRAWN = new RegExp(DRAWN_WORDS, "iu");
const REALISTIC =
  /照片|寫實|写实|實拍|实拍|真人|算圖|\b(?:photo\w*|realis\w*|live[- ]action|3d|cgi)\b|3D/iu;
/** What a look says it is not, up to a mark, a "的" or what it is instead: "不是動畫，也不是手繪". */
const IS_NOT = new RegExp(
  `(?:不是|並非|并非|絕非|绝非|不像|不要|不用|避免|禁止|\\b(?:not|never|isn['’]t|rather than|instead of)\\b)(?:(?!而是|但|的|\\bbut\\b)[^，。；,.;\\n])*|(?:沒有|没有|無|无|\\b(?:no|without)\\b)\\s*(?:任何|any)?\\s*(?:${DRAWN_WORDS})`,
  "giu",
);
const itIs = (look: string): string => look.replace(IS_NOT, "");

/** A look that says it is drawn or animated; a word for it that the look denies is none (D-96). */
export const isDrawn = (look: string): boolean => DRAWN.test(itIs(look));
/** A look that says it is filmed, lifelike or rendered: nothing has to rule that out. */
export const isRealistic = (look: string): boolean => REALISTIC.test(itIs(look));
/** The exclusion Kling's guide asks an animation style for: no realistic texture. */
export const excludesRealism = (text: string): boolean => REALISTIC.test(text);

/** The frame a look names, of those the target makes; 16:9 when it names none. */
export function aspectOf(texts: readonly string[]): string {
  for (const text of texts) {
    const hit = /(?<![\d:：])(16|9|1)\s*[:：]\s*(16|9|1)(?![\d:：])/u.exec(text);
    const ratio = hit ? `${hit[1]}:${hit[2]}` : "";
    if (["16:9", "9:16", "1:1"].includes(ratio)) return ratio;
  }
  return "16:9";
}

/**
 * What in a finished prompt still goes against the target's format because
 * a field says it so (D-95): bungo rewrites no field, so the agent is told
 * and a new rewrite mends it. `kept` is text that is never changed, the
 * person's anchor.
 */
export function formatNotes(
  lines: readonly { lead: string; text: string }[],
  kept: readonly string[],
  stamps: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const brief = (text: string): string =>
    Array.from(text).length > 60 ? `${Array.from(text).slice(0, 59).join("")}…` : text;
  const foreign: string[] = [];
  for (const { lead, text } of lines) {
    const own = kept.reduce((left, one) => left.replace(one, ""), text);
    // A beat's own seconds are bungo's to write (D-99, D-101); a second in a field is not.
    // A stamp is taken off whole: "5 s，" is no part of "10.5 s，".
    const bare = stamps.reduce(
      (left, one) => left.replace(new RegExp(`(?<![\\d.–])${escaped(one)}`, "gu"), ""),
      outside(own),
    );
    const at = lead === "" ? "" : ` (${lead.replace(/：$/u, "")})`;
    const latin = [...new Set(bare.match(/[A-Za-z]{2,}(?:[ '’-]+[A-Za-z]+)*/gu) ?? [])].filter(
      (word) => word !== "mm",
    );
    foreign.push(...latin.map((word) => `"${brief(word)}"${at}`));
    const decimals = bare.match(/\d+\.\d+\s*(?:s(?![A-Za-z])|秒)/gu) ?? [];
    if (decimals.length > 0)
      out.push(
        `A field writes a second with a decimal${at}: ${decimals.map((one) => `"${one}"`).join(", ")}. Seconds belong in the beats' timing, never in a field: bungo writes the seconds of a beat, a move and a line itself.`,
      );
    if ((bare.match(/第\s*\d+\s*秒/gu) ?? []).length > 1)
      out.push(
        `A segment names more than one second${at}. Mark one beat as its keyframe and write no second into a field.`,
      );
    // The moves Kling's guide wants once in a segment, counted in the finished one.
    if (lead.endsWith(" s：")) {
      const twice = STRICT.flatMap(([name, form]) => {
        const n = [...moving(bare).matchAll(new RegExp(form.source, "gu"))].length;
        return n > 1 ? [`"${name}" ${n} times`] : [];
      });
      if (twice.length > 0)
        out.push(
          `A segment names a camera move more than once${at}: ${twice.join(", ")}. Say the shot's move once, in the scene's camera section or on the beat that makes it, and tell what comes with it on that beat, not as "右搖後…" in another field.`,
        );
    }
  }
  if (foreign.length > 0)
    out.unshift(
      `The model prompt has words that are not Chinese outside the spoken lines: ${foreign
        .slice(0, 8)
        .join(
          ", ",
        )}${foreign.length > 8 ? ` and ${foreign.length - 8} more` : ""}. Kling's format is written in Chinese here: the writer gives every field the model reads in Chinese, in a new rewrite.`,
    );
  return out;
}

/** A sentence that says how the narrator sounds: the sound of the piece, not its look (D-98). */
const NARRATOR = /^(?:旁白|畫外音|画外音|(?:the )?narrat(?:or|ion)\b)/iu;
export const namesNarrator = (text: string): boolean => NARRATOR.test(text.trim());
/** Words for how somebody sounds. */
const VOICE =
  /聲音|声音|[男女童人]聲|[男女童人]声|嗓|音色|口音|語速|语速|語氣|语气|口氣|口气|腔|\b(?:voice|accent|tone)\b/iu;
export const saysVoice = (text: string): boolean => VOICE.test(text);
/** Words for the straight face a gag is played with. */
export const saysStraightFace = (text: string): boolean =>
  /認真|认真|嚴肅|严肃|一本正經|一本正经|面無表情|面无表情|冷面|驚訝|惊讶|大驚小怪|大惊小怪|若無其事|若无其事|理所當然|理所当然|\b(?:deadpan|serious\w*|earnest\w*|straight[- ]faced?|surprised?)\b/iu.test(
    text,
  );
