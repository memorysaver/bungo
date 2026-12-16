/**
 * The final-pass copy of a model prompt (D-84, D-85): the agent's cut-only
 * copy of the assembled draft, the one text that is pasted. The check is of
 * structure, so that what it accepts is safe by how it is built and not by
 * a list of words: a line goes only with everything that stands under it,
 * and what goes out of a line is a whole sentence, or a whole part of one,
 * never a word out of a part that stays. Whether a cut lost meaning is for
 * the agent and the person, who are shown every cut.
 */
import { bullets, type ModelPrompt, NEGATIVES_LEAD } from "./videoparts.ts";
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
}

const linesOf = (text: string): string[] =>
  text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");

/** A line with nothing on it but spaces. */
const blank = (line: string): boolean => line.trim() === "";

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
    // Only "- " opens a line: in "-2 °C" the sign is the text's own (D-86).
    const bullet = /^ *- /.test(line);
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
  for (const block of all)
    block.body = block.raw
      .filter((line) => !blank(line))
      .map((line, n) => (n === 0 ? line.replace(/^ *- /, "") : line).replace(/[ \t]+/g, " ").trim())
      .join("\n");
  return { root, all, at };
}

/** What opens a line and says what it is or when: kept as long as the line is. */
const LEAD =
  /^(?:(?:From|At) [\d.]+ s(?:, [^:]*)?|As the shot (?:starts|ends)|Action|(?:Camera|Performance|Sound|Music)\b[^:]{0,80}|Into (?:this|the next) shot|Out of this shot|Opening|Ending|Throughout|[^:]{0,40}, kept across every cut):/u;

function leadOf(body: string): string {
  if (body.startsWith(NEGATIVES_LEAD.trim())) return NEGATIVES_LEAD.trim();
  return LEAD.exec(body)?.[0] ?? "";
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

/** What closes each mark that opens quoted or bracketed text. */
const CLOSES: Record<string, string> = {
  '"': '"',
  "＂": "＂",
  "`": "`",
  "“": "”",
  "”": "”",
  "„": "“”",
  "«": "»",
  "»": "«",
  "‹": "›",
  "›": "‹",
  "「": "」",
  "『": "』",
  "《": "》",
  "〈": "〉",
  "【": "】",
  "〔": "〕",
  "〖": "〗",
  "〝": "〞〟",
  "[": "]",
  "［": "］",
  "{": "}",
  "(": ")",
  "（": "）",
};

/** Where text quoted or bracketed from `at` ends, the same marks inside it counted; -1 when nothing closes it. */
function closeOf(text: string, at: number): number {
  const open = text[at] ?? "";
  const close = CLOSES[open] ?? "";
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    const here = text[i] ?? "";
    if (i > at && close.includes(here)) {
      depth -= 1;
      if (depth === 0) return i;
    } else if (here === open) depth += 1;
  }
  return -1;
}

/** A letter or a number of a script that writes apostrophes inside its words. */
const JOINED = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{N}]/u;

/**
 * Where text in single quotes from `at` ends, or -1 when the mark is an
 * apostrophe (D-86, D-87). An apostrophe stands between two letters of a
 * script that has them, or after the last ("the cats' bowl"); next to
 * Chinese, Japanese or Korean text a single quote is a quote. "‘" always
 * opens one. Of several marks that could close it, the last before the next
 * quote opens is taken, so a quote may be read as too long, which only
 * refuses more, and never as too short.
 */
function singleCloseOf(text: string, at: number): number {
  const opens = (i: number): boolean =>
    /\S/.test(text[i + 1] ?? "") &&
    (/[‘‚]/.test(text[i] ?? "") || (text[i] === "'" && !JOINED.test(text[i - 1] ?? "")));
  if (!opens(at)) return -1;
  let found = -1;
  let inWord = -1;
  for (let i = at + 2; i < text.length; i += 1) {
    const mark = /['’]/.test(text[i] ?? "") || (text[at] === "‚" && text[i] === "‘");
    if (mark && /\S/.test(text[i - 1] ?? "")) {
      if (!JOINED.test(text[i + 1] ?? "")) found = i;
      else inWord = i;
    } else if (found !== -1 && opens(i)) break;
  }
  // A curly quote that opened, and closes against a word, closed all the same.
  return found === -1 && text[at] !== "'" ? inWord : found;
}

const MARK = /(?:[.,;:!?…]+(?=\s|$)|[。，；：！？、…]+|\s+–(?=\s)|\s*—+|(?=\n))\s*/uy;

/**
 * A text in its sentences and their parts. What stands in quotes or in
 * brackets is never split. A stop before a small letter or a number, or
 * after a title, ends nothing: the text around it is then one part.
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
    const single = singleCloseOf(text, i);
    if (single !== -1) {
      i = single + 1;
      continue;
    }
    if (CLOSES[text[i] ?? ""] !== undefined) {
      const end = closeOf(text, i);
      // What opens and never closes is not split to its end.
      if (end === -1) break;
      if (/[(（]/.test(text[i] ?? "")) asides.push([i, end + 1]);
      i = end + 1;
      continue;
    }
    MARK.lastIndex = i;
    const mark = MARK.exec(text)?.[0] ?? "";
    const rest = text.slice(i + mark.length);
    const goesOn =
      /^[.!?]+\s/.test(mark) &&
      (/^(?:\p{Ll}|\p{N})/u.test(rest) ||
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

const opens = (text: string, form: string, at: number): boolean => {
  const given = text.slice(at, at + form.length);
  const [a = ""] = given;
  const [b = ""] = form;
  // A part that now opens its sentence may take a capital.
  return a.toLowerCase() === b.toLowerCase() && given.slice(a.length) === form.slice(b.length);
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

/** Whether text `to` is text `from` with whole sentences, or whole parts of one, taken out. */
function cutsOnly(from: string, to: string, entries: boolean): boolean {
  const all = clausesOf(from, entries);
  const flat = (mark: string): string[] =>
    mark.trim() === "" ? [mark] : [mark, mark.replace(/\n/g, " ")];
  const failed = new Set<string>();
  const go = (i: number, at: number): boolean => {
    const key = `${i} ${at}`;
    if (failed.has(key)) return false;
    // The copy may end here, with its last part's mark, the draft's last, or a stop.
    const left = to.slice(at).trim();
    if (i >= 0 && mayGo(all, i, all.length)) {
      const ends = all.slice(i).filter((c) => c.apart === 3 || c === all.at(-1));
      if (["", ".", "。", ...ends.map((c) => c.mark.trim())].includes(left)) return true;
    }
    for (let j = i + 1; j < all.length; j += 1) {
      if (!mayGo(all, i, j)) continue;
      // Two parts that now meet stay as far apart as what stood between them.
      const between = i < 0 ? [] : all.slice(i, j);
      const apart = Math.max(...between.map((c) => c.apart));
      const joins =
        i < 0
          ? [""]
          : [...new Set(between.filter((c) => c.apart === apart).flatMap((c) => flat(c.mark)))];
      for (const join of joins) {
        if (!to.startsWith(join, at)) continue;
        for (const form of all[j]?.forms ?? [])
          if (opens(to, form, at + join.length) && go(j, at + join.length + form.length))
            return true;
      }
    }
    failed.add(key);
    return false;
  };
  return go(-1, 0);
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
    return from.raw.length === to.raw.length &&
      (!from.inner || from.gap === to.gap) &&
      from.raw.every((line, n) => line.replace(/[ \t]+$/, "") === to.raw[n]?.replace(/[ \t]+$/, ""))
      ? "same"
      : null;
  if (from.body === to.body) return "same";
  if (from.depth < 3) return null;
  const lead = leadOf(from.body);
  if (!to.body.startsWith(lead)) return null;
  const rest = (body: string): string => body.slice(lead.length).trim();
  // Only what a line opens with may be left of it: "From 3 s:", for what stands under it.
  if (rest(to.body) === "") return lead === "" ? null : "cut";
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
function align(draft: Block, copy: Block): Map<Block, Block> {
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
    const score =
      fit === null ? 0 : (fit === "same" ? 3 : 2) * 1000 + (table(from, to)[0]?.[0] ?? 0);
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
    if (section.key === "negatives") take(1);
    else
      for (const p of section.parts)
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
    for (const shot of section.shots ?? []) {
      take(1, "A shot's heading");
      for (const p of shot.parts)
        take(
          linesOf(bullets([p]).join("\n")).length,
          p.whole ? "A spoken line or text on screen" : undefined,
        );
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
  const matched = align(draft.root, copy.root);
  const placed = new Set(matched.values());
  const shown = (block: Block): string => block.body.replace(/\n/g, " ");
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
    problems.push(
      alike.length > 0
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
  // Each section stands in the model prompt: a pass cuts in it, never all of it (D-86).
  for (const section of draft.root.kids)
    if (section.raw[0]?.startsWith("## ") && !matched.has(section) && !orphans.has(section))
      problems.push(
        `The section "${shown(section)}" is gone. A pass cuts in a section, never the whole of it: keep what it says that nothing else does, or its most exact line.`,
      );
  for (const block of draft.all)
    if (block.whole !== undefined && !matched.has(block)) {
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
    const texts = to.body.split("\n");
    const before = new Set(from.body.split("\n"));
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
