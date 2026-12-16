/**
 * The final-pass copy of a model prompt (D-84, D-85): the agent's cut-only
 * copy of the assembled draft, the one text that is pasted. The check is of
 * structure, so that what it accepts is safe by how it is built and not by
 * a list of words: a line goes only with everything that stands under it,
 * and what goes out of a line is a whole sentence, or a whole part of one,
 * never a word out of a part that stays. Whether a cut lost meaning is for
 * the agent and the person, who are shown every cut.
 */
import { bullets, type ModelPrompt, NEGATIVES_LEAD, negativeText } from "./videoparts.ts";
import { quoteEnd } from "./quotes.ts";
import { noHeading } from "./videowords.ts";

/** One line of the draft that the copy shortened, or left out (`to` null). */
export interface FinalCut {
  from: string;
  to: string | null;
}

/** A line of a prompt, with the lines of its own text, and what stands under it. */
interface Block {
  /** 0 the prompt itself, 1 a section (and the opening), 2 a shot, 3 and more a line by its indent. */
  depth: number;
  raw: string[];
  /** Its text without the bullet, its lines kept apart. */
  body: string;
  kids: Block[];
  parent: Block | null;
  /** The blank lines before it. */
  gap: number;
  /** In the draft: what it is, when it is never cut. */
  whole?: string;
  /** In the draft: it goes on with the never-cut text of the line before. */
  inner?: true;
  /** In the draft: the lines, this one too, that one quote or bracket runs over (D-90). */
  quoted?: readonly Block[];
}

const linesOf = (text: string): string[] =>
  text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");

/** A line with nothing on it but spaces. */
const blank = (line: string): boolean => line.trim() === "";

/** What opens a line; in "-2 °C" the sign is the text's own (D-86). */
const BULLET = /^ *- /;

/** The indent of a line, with its bullet if it has one. */
const OPENS = /^ *(?:- )?/;

/** A line's text as it is written, but for the spaces each of its lines ends in, which are the page's. */
const written = (block: Block): string =>
  block.raw.map((line) => line.replace(/[ \t]+$/, "")).join("\n");

/** A prompt as a tree: a heading holds its section or shot, and a line the lines indented under it. */
function blocksOf(text: string): { root: Block; all: Block[]; at: Block[] } {
  const root: Block = { depth: 0, raw: [], body: "", kids: [], parent: null, gap: 0 };
  const all: Block[] = [];
  /** The block each line is in. */
  const at: Block[] = [];
  let last = root;
  let gap = 0;
  for (const line of text.split(/\r\n|\r|\n/)) {
    if (blank(line)) {
      gap += 1;
      continue;
    }
    const heading = /^(#{2,3}) /.exec(line)?.[1];
    const bullet = BULLET.test(line);
    const indent = /^ */.exec(line)?.[0].length ?? 0;
    if (heading === undefined && !bullet && last.depth > 2 && indent >= (last.depth - 3) * 2 + 2) {
      // A further line of the same text, and the blank lines inside it.
      last.raw.push(...Array.from<string>({ length: gap }).fill(""), line);
      gap = 0;
      at.push(last);
      continue;
    }
    const depth =
      heading !== undefined
        ? heading.length - 1
        : all.length === 0 && !bullet
          ? 1
          : // A text's own line after a list in that text stands under the same line by its indent.
            3 + Math.floor(indent / 2);
    let parent = last;
    while (parent.depth >= depth && parent.parent) parent = parent.parent;
    last = { depth, raw: [line], body: "", kids: [], parent, gap };
    gap = 0;
    parent.kids.push(last);
    all.push(last);
    at.push(last);
  }
  for (const block of all) block.body = bodyOf(block);
  return { root, all, at };
}

/**
 * A line's text without its indent and its bullet, and as it is written in
 * all else (D-94): the spaces after the bullet, the indent of each further
 * line and the spaces between words are part of it, so a copy that changes
 * one has another text. Only the blank lines outside quotes are set aside.
 */
function bodyOf(block: Block): string {
  const text = written(block).replace(block.depth > 2 ? OPENS : "", "");
  let made = "";
  let from = 0;
  for (const [a, b] of heldIn(text)) {
    made += text.slice(from, a).replace(/\n+/g, "\n") + text.slice(a, b + 1);
    from = b + 1;
  }
  return made + text.slice(from).replace(/\n+/g, "\n");
}

/**
 * Whether the copy's line stands where the draft's does on the page (D-93):
 * its indent and its "- " are the draft's, and so are the blank lines that
 * change what a line is. All other spaces are in its text.
 */
function placedAlike(from: Block, to: Block): boolean {
  const [was, is] = [from, to].map((block) => OPENS.exec(block.raw[0] ?? "")?.[0]);
  if (is !== was) return false;
  // A text's own line after a list in that text: without its blank line it is the list's.
  if (!was?.endsWith("- ") && (from.parent?.depth ?? 0) > 2 && from.gap > 0 !== to.gap > 0)
    return false;
  // A line set in four spaces or more is code after a blank line and text without one.
  const set = (from.depth - 3) * 2 + 2 + 4;
  const deep = [from, to].some((block) =>
    block.raw.slice(1).some((line) => !blank(line) && line.search(/\S/) >= set),
  );
  return !deep || from.raw.map(blank).join() === to.raw.map(blank).join();
}

/** What opens a line and says what it is or when: kept as long as the line is. */
const LEAD =
  /^(?:(?:From|At) [\d.]+ s(?:, [^:]*)?|As the shot (?:starts|ends)|Action|(?:Camera|Performance|Sound|Music)\b[^:]{0,80}|Into (?:this|the next) shot|Out of this shot|Opening|Ending|Throughout|[^:]{0,40}, kept across every cut):/u;

/**
 * The lead of a sound on quoted words (D-90). The words may hold a colon and
 * quotes of their own, so it runs to the last place it could end at: no cut
 * reaches into them.
 */
const CUE = /^Sound on "[\s\S]*":(?=\s|$)/u;

function leadOf(body: string): string {
  if (body.startsWith(NEGATIVES_LEAD.trim())) return NEGATIVES_LEAD.trim();
  const cue = CUE.exec(body)?.[0];
  if (cue !== undefined) return cue;
  const lead = LEAD.exec(body)?.[0] ?? "";
  // A colon inside a quote or a bracket ends no lead.
  return heldIn(body).some(([a, b]) => a < lead.length && lead.length <= b) ? "" : lead;
}

/** The stretches of a text that are never split: what stands in quotes or in brackets. */
function heldIn(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < text.length; i += 1) {
    const end = quoteEnd(text, i);
    if (end === -1) continue;
    out.push([i, end]);
    i = end;
  }
  return out;
}

/**
 * Words whose reach may go past their own part of a sentence: a "no", a
 * limit, a condition, a side. "No dog, cat or bird" without "No dog" says
 * the opposite, so a part with one of them goes only with its whole
 * sentence. The list is of English and Chinese, and not complete; it is a
 * second net under the structure, never the check itself.
 */
const REACHES =
  /(?<!\p{L})(?:no|not|non|never|none|nothing|nobody|nowhere|neither|nor|cannot|without|avoid|except|unless|until|only|but|if|when|while|hardly|barely|instead|rather|left|right)(?!\p{L})|n['’]t(?!\p{L})|[不沒没無无非未勿別别莫禁免只僅仅若但卻却左右]|除(?:了|非|外)|直到|如果|以外/iu;

/**
 * Chinese words that hold one of those characters and say nothing of the
 * kind (D-86): "very", "especially", "respectively", "stainless steel",
 * "wireless", and the simplified measure word in "two ducks". Each is
 * written so that no "no" can hide in it: "並非常見" is "not common", and
 * "無線條" is "no lines".
 */
const HARMLESS =
  /(?<![並并絕绝若除莫])非常(?![見见態态規规])|特[別别]|分[別别]|不[鏽銹锈][鋼钢]|[無无][線线](?:[電电網网]|耳[機机]|滑鼠|鼠[標标]|[麥麦]克|充[電电]|通[訊讯]|喇叭|音箱)|(?<=[\d一二两兩三四五六七八九十百幾几每半])只(?![有能是見见會会要用在])/gu;

const reaches = (text: string): boolean => REACHES.test(text.replace(HARMLESS, "□"));

/** A part of a sentence: what stands between two marks, with the mark that follows it. */
interface Clause {
  /** Its text, and its text without one or more of its asides in brackets. */
  forms: string[];
  mark: string;
  /** How far apart the mark sets it from the next: 1 a part, 2 a half-sentence (";"), 3 a sentence. */
  apart: 1 | 2 | 3;
  sentence: number;
  half: number;
  /** It goes only with its whole sentence. */
  tied: boolean;
}

const MARK = /(?:[.,;:!?…]+(?=\s|$)|[。，；：！？、…]+|\s+–(?=\s)|\s*—+|(?=\n))\s*/uy;

/** What ends in a stop that ends no sentence before a number: "No. 5", "approx. 3 steps", "e.g. 50mm". */
const SHORT_FOR_MORE =
  /(?<!\p{L})(?:\p{L}|nos?|nrs?|num|approx|appr|ca|circa|cf|vs|vols?|figs?|pp|pgs?|min|max|secs?|hrs?|est|abt|ave|chs?|scs?|eps?|pts?|art|incl|excl|inc|ext|int|temp|lat|dist|deg|avg|std|ref|etc|chaps?|sects?|subsects?|bldgs?|blvd|appx|appx?s|para|paras|eqns?|exhs?|tbls|illus|prob|vers|edns?|sched|seqs|segs|qtrs?|pkts?|tbsps?|tsps|serv|depts?|stns?|circ|equiv|aver|capt|corp|lieut|approxs|nums|mins|refs|temps|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)$/iu;
/** A focal length, as bungo's own camera line starts a sentence with: "50mm lens", "24-70 mm". */
const FOCAL = /^\d+(?:\.\d+)?(?:\s?[-–]\s?\d+(?:\.\d+)?)?\s?mm(?!\p{L})/iu;

/**
 * Whether a stop before a number ends its sentence (D-89): before a focal
 * length, and else after a word of four letters or more; never after a
 * number or what is short for more. Any other keeps the two one part, which
 * only refuses more.
 */
const endsBeforeNumber = (before: string, rest: string): boolean =>
  !SHORT_FOR_MORE.test(before) &&
  (FOCAL.test(rest) ? !/\d$/.test(before) : /\p{L}{4}$/u.test(before));

/**
 * A text in its sentences and their parts. What stands in quotes or in
 * brackets is never split. A stop before a small letter, after a title, or
 * before a number where `endsBeforeNumber` is not sure, ends nothing: the
 * text around it is then one part.
 */
function clausesOf(text: string, entries: boolean): Clause[] {
  const out: Clause[] = [];
  let start = 0;
  let asides: [number, number][] = [];
  let sentence = 0;
  let half = 0;
  const push = (end: number, mark: string): void => {
    const own = text.slice(start, end);
    const cutOut = (spans: readonly [number, number][]): string => {
      let made = "";
      let from = start;
      for (const [a, b] of spans) {
        made += text.slice(from, a).trimEnd();
        from = b;
      }
      return (made + text.slice(from, end)).trim();
    };
    // An aside that holds a word that reaches further stays in its part.
    const loose = asides.filter(([a, b]) => !reaches(text.slice(a, b))).slice(0, 4);
    const forms = [own.trim()];
    for (let pick = 1; pick < 1 << loose.length; pick += 1)
      forms.push(cutOut(loose.filter((_, n) => pick & (1 << n))));
    const stop = /[.!?。！？]/u.test(mark) && !/\.\.|…/u.test(mark);
    const apart = stop || (entries && /[;；]/u.test(mark)) ? 3 : /[;；]/u.test(mark) ? 2 : 1;
    out.push({
      forms: forms.filter((form) => form !== ""),
      mark,
      apart,
      sentence,
      half,
      tied: reaches(own) || /[:：]/u.test(mark),
    });
    if (apart === 3) sentence += 1;
    if (apart >= 2) half += 1;
    asides = [];
  };
  let i = 0;
  while (i < text.length) {
    const end = quoteEnd(text, i);
    if (end !== -1) {
      // What opens and never closes is not split to its end.
      if (end === text.length) break;
      if (/[(（]/.test(text[i] ?? "")) asides.push([i, end + 1]);
      i = end + 1;
      continue;
    }
    MARK.lastIndex = i;
    const mark = MARK.exec(text)?.[0] ?? "";
    const rest = text.slice(i + mark.length);
    const goesOn =
      /^[.!?]+\s/.test(mark) &&
      (/^\p{Ll}/u.test(rest) ||
        (/^\p{N}/u.test(rest) && !endsBeforeNumber(text.slice(0, i), rest)) ||
        /(?<!\p{L})(?:Mr|Mrs|Ms|Dr|St|Mt|Prof|\p{Lu})$/u.test(text.slice(0, i)));
    if (mark === "" || goesOn) {
      i += Math.max(mark.length, 1);
      continue;
    }
    push(i, mark);
    i += mark.length;
    start = i;
  }
  if (text.slice(start).trim() !== "") push(text.length, "");
  return out.filter((clause) => clause.forms.length > 0);
}

/** Whether `form` stands at `at`, exactly, or with a capital where a cut made it open its sentence (D-88). */
const stands = (text: string, form: string, at: number, mayCapital: boolean): boolean => {
  if (text.startsWith(form, at)) return true;
  const [first = ""] = form;
  const capital = first.toUpperCase();
  return mayCapital && capital !== first && text.startsWith(capital + form.slice(first.length), at);
};

/** Whether the parts between the kept ones `i` and `j` may go: -1 and the length stand for the ends. */
function mayGo(all: readonly Clause[], i: number, j: number): boolean {
  const before = all[i];
  const after = all[j];
  for (let k = i + 1; k < j; k += 1) {
    const gone = all[k] as Clause;
    const stays = (kept: Clause | undefined, by: "sentence" | "half"): boolean =>
      kept !== undefined && kept[by] === gone[by];
    if (gone.tied && (stays(before, "sentence") || stays(after, "sentence"))) return false;
    // The part that opens a sentence carries the rest of it.
    if (all[k - 1]?.half !== gone.half && stays(after, "half")) return false;
  }
  return true;
}

/** How many steps the reading of one line takes at most. */
const MOST_STEPS = 2_000_000;

/** Whether text `to` is text `from` with whole sentences, or whole parts of one, taken out. */
function cutsOnly(from: string, to: string, entries: boolean): boolean {
  const all = clausesOf(from, entries);
  let steps = 0;
  /** Where the copy can go on after part `i`, kept, whose text ends at `at`: the next part it keeps, and its end. */
  function* after(i: number, at: number): Generator<[number, number]> {
    const before = all[i];
    // What the parts gone so far say of the next that stays.
    let tied = -1;
    let opener = -1;
    let apart = 0;
    let joins = i < 0 ? [""] : [];
    // The line the next part stands on, where it is not the one part `i` ends on: its break and its indent.
    let line = "";
    for (let j = i + 1; j < all.length; j += 1) {
      steps += 1;
      const part = all[j] as Clause;
      const last = all[j - 1];
      if (last && j - 1 > i) {
        if (last.tied) {
          // It goes only with its whole sentence, and that of part `i` stays.
          if (last.sentence === before?.sentence) return;
          tied = last.sentence;
        }
        // The part that opens a sentence carries the rest of it.
        if (all[j - 2]?.half !== last.half) opener = last.half;
      }
      // Two parts that now meet stay as far apart as what stood between them.
      if (last && i >= 0) {
        if (last.apart > apart) joins = [];
        apart = Math.max(apart, last.apart);
        if (last.apart === apart && !joins.includes(last.mark)) joins.push(last.mark);
        const spaces = last.mark.slice(last.mark.trimEnd().length);
        if (spaces.includes("\n")) line = spaces;
      }
      if (part.sentence === tied || part.half === opener) continue;
      for (const mark of joins) {
        // What opens a line of the draft opens one in the copy, as far in (D-94).
        const join = line === "" ? mark : mark.trimEnd() + line;
        if (!to.startsWith(join, at)) continue;
        for (const form of part.forms) {
          // Only a part that did not open a sentence in the draft, and does now.
          const opened = j === 0 || last?.apart === 3;
          const asideGone = /^[(（]/.test(part.forms[0] ?? "") && !/^[(（]/.test(form);
          const opensNow = (i < 0 || /[.!?。！？]/u.test(join)) && (!opened || asideGone);
          const next = at + join.length;
          if (stands(to, form, next, opensNow)) yield [j, next + form.length];
        }
      }
    }
  }
  /** Whether the copy may end after part `i`: with its mark, the draft's last, or a stop. */
  const ends = (i: number, at: number): boolean => {
    const left = to.slice(at).trim();
    if (i < 0 || left.length > 8 || !mayGo(all, i, all.length)) return false;
    return ["", ".", "。"].includes(left)
      ? true
      : all
          .slice(i)
          .some((c, n, rest) => (c.apart === 3 || n === rest.length - 1) && c.mark.trim() === left);
  };
  const seen = new Set<string>();
  const open = [after(-1, 0)];
  while (open.length > 0) {
    // A line of very many parts that are alike can be read in more ways than
    // can be tried: past that it is no cut that can be told (D-93).
    if (steps > MOST_STEPS) return false;
    const next = open.at(-1)?.next();
    if (!next || next.done) {
      open.pop();
      continue;
    }
    const [j, at] = next.value;
    const key = `${j} ${at}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (ends(j, at)) return true;
    open.push(after(j, at));
  }
  return false;
}

/** A text that Markdown would read as more than text: a heading, a list, a quote, a rule, a code block. */
function makesStructure(line: string): boolean {
  return noHeading(line) !== line || /^(?:#|[-*+](?:\s|$)|\d+[.)]\s|>|```|~~~)/.test(line);
}

/** Whether `to` is `from`, whole ("same") or cut ("cut"), or neither. A heading and the opening are never cut. */
function fits(from: Block, to: Block): "same" | "cut" | null {
  if (from.depth !== to.depth) return null;
  // What is never cut is compared as it is written: its signs, its spaces
  // and the blank lines inside it (D-86, D-87). Only the spaces a line ends
  // in, and the blank lines around the whole text, are the page's.
  if (from.whole !== undefined)
    return written(from) === written(to) && (!from.inner || from.gap === to.gap) ? "same" : null;
  // "- 2 °C" in a list may be a reading below zero: its mark stays with it (D-92).
  if (from.depth > 2 && !placedAlike(from, to)) return null;
  if (from.body === to.body) return "same";
  if (from.depth < 3) return null;
  const lead = leadOf(from.body);
  if (!to.body.startsWith(lead)) return null;
  const rest = (body: string): string => body.slice(lead.length).trim();
  // Only what a line opens with may be left of it: "From 3 s:", for what stands under it.
  if (rest(to.body) === "") return lead === "" ? null : "cut";
  // Whatever part comes first in the copy, it stands as far from the bullet or the lead (D-94).
  const spaces = (body: string): string => /^\s*/.exec(body.slice(lead.length))?.[0] ?? "";
  if (spaces(from.body) !== spaces(to.body)) return null;
  return cutsOnly(rest(from.body), rest(to.body), lead === NEGATIVES_LEAD.trim()) ? "cut" : null;
}

/** Whether line `to` is line `from` with whole sentences, or whole parts of one, taken out. */
export function isCutOf(from: string, to: string): boolean {
  const [a, b] = [blocksOf(from).all, blocksOf(to).all];
  const [one, two] = [a[0], b[0]];
  return a.length === 1 && b.length === 1 && one !== undefined && two !== undefined
    ? /^\s*(?:- )?/.exec(from)?.[0] === /^\s*(?:- )?/.exec(to)?.[0] && fits(one, two) !== null
    : false;
}

/** The copy's lines on the draft's: in order, and each under the line it stands under in the draft. */
function align(draft: Block, copy: Block, wholeFirst = true): Map<Block, Block> {
  const known = new Map<Block, Map<Block, number>>();
  const table = (from: Block, to: Block): number[][] => {
    const best = Array.from({ length: to.kids.length + 1 }, () =>
      Array.from<number>({ length: from.kids.length + 1 }).fill(0),
    );
    for (let i = to.kids.length - 1; i >= 0; i -= 1)
      for (let j = from.kids.length - 1; j >= 0; j -= 1) {
        const [c, d] = [to.kids[i] as Block, from.kids[j] as Block];
        const score = scoreOf(d, c);
        (best[i] as number[])[j] = Math.max(
          best[i]?.[j + 1] ?? 0,
          best[i + 1]?.[j] ?? 0,
          score > 0 ? score + (best[i + 1]?.[j + 1] ?? 0) : 0,
        );
      }
    return best;
  };
  const scoreOf = (from: Block, to: Block): number => {
    const seen = known.get(from)?.get(to);
    if (seen !== undefined) return seen;
    const fit = fits(from, to);
    // A line that is never cut comes before any other: where the copy keeps one
    // of two equal lines, it is that one (D-91).
    const worth = wholeFirst && from.whole !== undefined ? 1_000_000 : fit === "same" ? 3000 : 2000;
    const score = fit === null ? 0 : worth + (table(from, to)[0]?.[0] ?? 0);
    known.set(from, (known.get(from) ?? new Map<Block, number>()).set(to, score));
    return score;
  };
  const matched = new Map<Block, Block>();
  const walk = (from: Block, to: Block): void => {
    matched.set(from, to);
    const best = table(from, to);
    let i = 0;
    let j = 0;
    while (i < to.kids.length && j < from.kids.length) {
      const [c, d] = [to.kids[i] as Block, from.kids[j] as Block];
      const score = scoreOf(d, c);
      const here = best[i]?.[j] ?? 0;
      if (score > 0 && here === score + (best[i + 1]?.[j + 1] ?? 0)) {
        walk(d, c);
        i += 1;
        j += 1;
      } else if (here === (best[i]?.[j + 1] ?? 0)) j += 1;
      else i += 1;
    }
  };
  walk(draft, copy);
  return matched;
}

/**
 * Say of the lines of one field which of them a quote or a bracket runs
 * over (D-90): a list inside a quote is the quote's, not the field's.
 */
function markQuoted(at: readonly Block[], text: string): void {
  const cue = CUE.exec(text)?.[0].length ?? 0;
  const held = [
    ...(cue > 0 ? [[0, cue] as [number, number]] : []),
    ...heldIn(text.slice(cue)).map(([a, b]): [number, number] => [a + cue, b + cue]),
  ];
  let n = 0;
  let start = 0;
  let run: Block[] = [];
  const close = (): void => {
    const lines = [...new Set(run)];
    if (lines.length > 1) for (const block of lines) block.quoted = lines;
    run = [];
  };
  for (const line of text.split("\n")) {
    const block = blank(line) && start > 0 ? undefined : at[n];
    if (!held.some(([a, b]) => a < start && b >= start)) close();
    if (block) {
      run.push(block);
      n += 1;
    }
    start += line.length + 1;
  }
  close();
}

/** Say of each line of the draft that is never cut what it is, from the model's own parts. */
function markWhole(at: readonly Block[], model: ModelPrompt): void {
  let n = 0;
  const take = (lines: number, what?: string): void => {
    for (let k = 0; k < lines; k += 1, n += 1) {
      const block = at[n];
      if (!block || what === undefined) continue;
      if (k > 0 && block.whole === undefined) block.inner = true;
      block.whole = what;
    }
  };
  take(1, "The opening sentence");
  for (const section of model.sections) {
    take(1);
    if (section.key === "negatives") {
      const text = negativeText(section.parts);
      markQuoted(at.slice(n), text);
      take(linesOf(text).length);
    } else
      for (const p of section.parts) {
        markQuoted(at.slice(n), p.text.replace(/\r\n?/g, "\n"));
        take(
          linesOf(bullets([p]).join("\n")).length,
          p.whole
            ? section.key === "cards"
              ? "A card"
              : section.key === "art-direction"
                ? "The person's anchor"
                : "The rule on what is spoken"
            : undefined,
        );
      }
    for (const shot of section.shots ?? []) {
      take(1, "A shot's heading");
      for (const p of shot.parts) {
        markQuoted(at.slice(n), p.text.replace(/\r\n?/g, "\n"));
        take(
          linesOf(bullets([p]).join("\n")).length,
          p.whole ? "A spoken line or text on screen" : undefined,
        );
      }
    }
  }
}

/** A camera line that runs on through beats after its own, and how many; null for any other. */
function runsThrough(body: string): number | null {
  const on = /^Camera, on through the next (?:beat|(\d+) beats):/.exec(body);
  return on ? Number(on[1] ?? 1) : null;
}

/**
 * The beats each running camera move of the copy needs (D-86): its line
 * counts them ("on through the next beat"), so with one of them cut it
 * would run over another.
 */
function movesOverCuts(draft: readonly Block[], matched: ReadonlyMap<Block, Block>): string[] {
  return draft.flatMap((move) => {
    const beats = runsThrough(move.body);
    const beat = move.parent;
    if (beats === null || !matched.has(move) || !beat?.parent) return [];
    const later = beat.parent.kids
      .slice(beat.parent.kids.indexOf(beat) + 1)
      .filter((one) => /^From [\d.]+ s:/.test(one.body));
    return later
      .slice(0, beats)
      .filter((one) => !matched.has(one))
      .map(
        (one) =>
          `"${one.body.replace(/\n/g, " ")}" is gone, and the camera move "${move.body.replace(/\n/g, " ")}" counts it: it would run over another beat. Keep that beat, or cut the move too.`,
      );
  });
}

/**
 * Check a final-pass copy against its draft (D-84, D-85). Each line of the
 * copy is a line of the draft, in the draft's order and under the line it
 * stands under there, whole or cut; the opening sentence, every shot's
 * heading, every spoken line, the text on screen, the person's anchor and
 * the cards are all there, whole.
 */
export function checkFinalPrompt(input: { draft: string; model: ModelPrompt; text: string }): {
  problems: string[];
  cuts: FinalCut[];
} {
  const draft = blocksOf(input.draft);
  const copy = blocksOf(input.text);
  markWhole(draft.at, input.model);
  let matched = align(draft.root, copy.root);
  // Where the copy kept the wrong one of two equal lines, the lines between
  // them have no place beside the never-cut one. Read line by line, only
  // that one is missing, and that is what is told (D-92).
  if (matched.size <= copy.all.length) {
    const plain = align(draft.root, copy.root, false);
    if (plain.size > matched.size) matched = plain;
  }
  const placed = new Set(matched.values());
  const shown = (block: Block): string => block.body.replace(/\s+/g, " ").trim();
  const problems: string[] = [];
  // A line that stays when the line it stands under is gone would be read
  // under another: another second, another shot, another section.
  const orphans = new Map<Block, Block[]>();
  const taken = new Set<Block>();
  for (const block of copy.all) {
    // What stands under a line that is not the draft's is told with that line.
    if (placed.has(block) || (block.parent && !placed.has(block.parent))) continue;
    const alike = draft.all.filter(
      (d) => !matched.has(d) && !taken.has(d) && d.body === block.body && d.depth === block.depth,
    );
    const orphan = alike.find((d) => d.parent && !matched.has(d.parent));
    if (orphan?.parent) {
      taken.add(orphan);
      orphans.set(orphan.parent, [...(orphans.get(orphan.parent) ?? []), block]);
      continue;
    }
    const spacesOnly = draft.all.some(
      (d) => !matched.has(d) && shown(d) === shown(block) && fits(d, block) === null,
    );
    problems.push(
      spacesOnly
        ? `"${shown(block)}" differs from the draft in its spaces, its indent or its "- " only: write it as the draft has it.`
        : alike.length > 0
          ? `"${shown(block)}" is not in the place it has in the draft.`
          : `"${shown(block)}" is not a line of the draft in its place, whole or with only whole sentences, or whole parts of one, cut.`,
    );
  }
  for (const [parent, left] of orphans) {
    const lead = leadOf(parent.body);
    problems.push(
      `"${shown(parent)}" is gone and ${left.length === 1 ? "a line" : `${left.length} lines`} that stood under it ${left.length === 1 ? "stays" : "stay"} ("${shown(left[0] as Block)}"), now under something else. A line goes only with everything under it${lead !== "" ? `; to cut its words alone, leave "- ${lead}"` : ""}.`,
    );
  }
  const still = new Set(copy.all.map((b) => `${b.depth} ${b.body}`));
  problems.push(...movesOverCuts(draft.all, matched));
  // What one quote runs over stays as it is, or goes with all its lines (D-90).
  for (const lines of new Set(draft.all.flatMap((b) => (b.quoted ? [b.quoted] : [])))) {
    const left = lines.filter((b) => matched.has(b));
    const asWritten = (b: Block, n: number): boolean => {
      const to = matched.get(b);
      return to !== undefined && written(to) === written(b) && (n === 0 || to.gap === b.gap);
    };
    if (left.length === 0 || lines.every(asWritten)) continue;
    problems.push(
      `A quote or a bracket runs over the lines ${lines.map((b) => `"${shown(b)}"`).join(", ")}, and only a part of them is left, or a sign or a space in them is not as it was: keep them all as they are, or cut them all.`,
    );
  }
  // Each section stands in the model prompt: a pass cuts in it, never all of it (D-86).
  for (const section of draft.root.kids)
    if (section.raw[0]?.startsWith("## ") && !matched.has(section) && !orphans.has(section))
      problems.push(
        `The section "${shown(section)}" is gone. A pass cuts in a section, never the whole of it: keep what it says that nothing else does, or its most exact line.`,
      );
  for (const block of draft.all)
    if (block.whole !== undefined && !matched.has(block)) {
      const at = draft.all.indexOf(block);
      const twin = draft.all.findIndex(
        (d) =>
          d.whole === undefined &&
          d.parent === block.parent &&
          d.depth === block.depth &&
          d.body === block.body &&
          matched.has(d),
      );
      if (twin !== -1) {
        problems.push(
          `${block.whole} is never cut, and "${shown(block)}" stands twice in the draft: keep the ${twin < at ? "later" : "earlier"} one, after "${shown(draft.all[at - 1] as Block)}", and cut the ${twin < at ? "earlier" : "later"} one, which may go.`,
        );
        continue;
      }
      // A line that stands elsewhere in the copy is told above.
      if (still.has(`${block.depth} ${block.body}`) && problems.length > 0) continue;
      problems.push(`${block.whole} is never cut, and this is missing: "${shown(block)}"`);
    }
  for (const [from, to] of matched) {
    if (from === draft.root) continue;
    const bare = to.depth < 3 || to.body === leadOf(to.body);
    if (bare && to.kids.length === 0 && (from.kids.length > 0 || from.body !== to.body))
      problems.push(`"${shown(to)}" has nothing left under it.`);
    // A cut never turns the draft's text into structure.
    const linesIn = (body: string): string[] => body.split("\n").map((line) => line.trim());
    const texts = linesIn(to.body);
    const before = new Set(linesIn(from.body));
    for (const line of texts)
      if (to.depth > 2 && !before.has(line) && makesStructure(line))
        problems.push(
          `"${line}" now opens with a mark that makes a heading, a list or a quote of it: leave the words before it, or cut it too.`,
        );
  }
  const cuts = draft.all.flatMap((from): FinalCut[] => {
    const to = matched.get(from);
    const raw = from.raw.join("\n");
    if (to === undefined) return [{ from: raw, to: null }];
    return to.body === from.body ? [] : [{ from: raw, to: to.raw.join("\n") }];
  });
  return { problems, cuts: problems.length > 0 ? [] : cuts };
}
