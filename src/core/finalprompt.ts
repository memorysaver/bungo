/**
 * The final-pass copy of a model prompt (D-84): the agent's cut-only copy
 * of the assembled draft, the one text that is pasted. The host checks that
 * nothing was added, reworded or moved, and that what is never cut still
 * stands; whether a cut lost meaning is for the agent and the person, who
 * are shown every cut.
 */
import { bullets, type ModelPrompt, NEGATIVES_LEAD } from "./videoparts.ts";

/** One line of the draft that the copy shortened, or left out (`to` null). */
export interface FinalCut {
  from: string;
  to: string | null;
}

const linesOf = (text: string): string[] =>
  text.split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");

/** What opens a line and says what it is or when: kept as long as the line is. */
const LEAD =
  /^\s*- (?:(?:From|At) [\d.]+ s(?:, [^:]*)?|As the shot (?:starts|ends)|Action|(?:Camera|Performance|Sound|Music)\b[^:]{0,80}|Into (?:this|the next) shot|Out of this shot|Opening|Ending|Throughout|[^:]{0,40}, kept across every cut):/u;

function leadOf(line: string): string {
  if (line.startsWith(NEGATIVES_LEAD)) return NEGATIVES_LEAD.trim();
  return LEAD.exec(line)?.[0].trim() ?? "";
}

/** A line in its clauses: what stands between two marks. A number's own point is no mark. */
function clausesOf(line: string): string[][] {
  return line
    .split(/[.,;:!?…—()]+(?=["'”’)\]]*(?:\s|$))|\s—\s|[。！？；，、：（）]/u)
    .map(
      (clause) =>
        clause.match(
          /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}'’])+|[^\s\p{L}\p{N}]/gu,
        ) ?? [],
    )
    .filter((clause) => clause.length > 0);
}

/**
 * A word that decides what its clause means: a "no", a limit, a side, a
 * number, a sign. It goes only with its whole clause, never out of one that stays.
 */
const DECIDES =
  /^(?:no|not|never|none|nothing|without|except|unless|until|only|but|hardly|barely|almost|nearly|left|right|\p{L}+n['’]t|.*\d.*|[+\-−±<>=%°]|[不沒没無无非未勿別别莫禁免除只僅仅才直到左右])$/iu;

const lower = (word: string): string => word.toLowerCase();

/** Whether clause `to` is clause `from` with words taken out, none of them a word that decides. */
function shortened(from: readonly string[], to: readonly string[]): boolean {
  let at = 0;
  for (const word of from) {
    if (at < to.length && lower(word) === lower(to[at] ?? "")) at += 1;
    else if (DECIDES.test(word)) return false;
  }
  return at === to.length;
}

/** Whether line `to` is line `from` with clauses, or words inside them, taken out. */
export function isCutOf(from: string, to: string): boolean {
  if (from.trim() === to.trim()) return /^\s*/.exec(from)?.[0] === /^\s*/.exec(to)?.[0];
  // A heading and the opening sentence are kept whole or go whole.
  if (from.startsWith("#") || to.startsWith("#") || from.startsWith("One video of ")) return false;
  if (/^\s*(?:- )?/.exec(from)?.[0] !== /^\s*(?:- )?/.exec(to)?.[0]) return false;
  if (!to.trim().startsWith(leadOf(from))) return false;
  const bare = (line: string): string => line.replace(/^\s*- /, "");
  const copy = clausesOf(bare(to));
  // An aside in brackets is a clause too, and what stood around it closes up.
  return [bare(from), bare(from).replace(/\s*(?:\([^()]*\)|（[^（）]*）)/gu, "")].some((line) => {
    const left = clausesOf(line);
    let at = 0;
    for (const clause of copy) {
      while (at < left.length && !shortened(left[at] ?? [], clause)) at += 1;
      if (at === left.length) return false;
      at += 1;
    }
    return true;
  });
}

/**
 * Check a final-pass copy against its draft. Each line of the copy is a
 * line of the draft, in the draft's order, whole or cut; the opening
 * sentence, every shot's heading, every spoken line, the text on screen,
 * the person's anchor and the cards are all there, whole.
 */
export function checkFinalPrompt(input: { draft: string; model: ModelPrompt; text: string }): {
  problems: string[];
  cuts: FinalCut[];
} {
  const draft = linesOf(input.draft);
  const copy = linesOf(input.text);
  const problems: string[] = [];
  // The most copy lines that fit, in order, with whole lines before cut
  // ones: best[i][j] is the score of copy[i..] against draft[j..].
  const best = Array.from({ length: copy.length + 1 }, () =>
    Array.from<number>({ length: draft.length + 1 }).fill(0),
  );
  const fit = copy.map((to) => draft.map((from) => (from === to ? 3 : isCutOf(from, to) ? 2 : 0)));
  for (let i = copy.length - 1; i >= 0; i -= 1)
    for (let j = draft.length - 1; j >= 0; j -= 1) {
      const row = best[i] as number[];
      const below = best[i + 1] as number[];
      const score = fit[i]?.[j] ?? 0;
      row[j] = Math.max(
        row[j + 1] ?? 0,
        below[j] ?? 0,
        score > 0 ? score * 1000 + (below[j + 1] ?? 0) : 0,
      );
    }
  const matched = new Map<number, string>();
  let i = 0;
  let j = 0;
  while (i < copy.length) {
    const line = copy[i] ?? "";
    if (j >= draft.length) {
      problems.push(`"${line.trim()}" is not a line of the draft in its place, whole or cut.`);
      i += 1;
      continue;
    }
    const here = best[i]?.[j] ?? 0;
    const score = fit[i]?.[j] ?? 0;
    if (score > 0 && here === score * 1000 + (best[i + 1]?.[j + 1] ?? 0)) {
      matched.set(j, line);
      i += 1;
      j += 1;
    } else if (here === (best[i]?.[j + 1] ?? 0)) j += 1;
    else {
      problems.push(`"${line.trim()}" is not a line of the draft in its place, whole or cut.`);
      i += 1;
    }
  }
  // What is never cut.
  const counts = new Map<string, number>();
  for (const line of copy) counts.set(line, (counts.get(line) ?? 0) + 1);
  const keep = (line: string, what: string): void => {
    const left = counts.get(line) ?? 0;
    if (left === 0) problems.push(`${what} is never cut, and this is missing: "${line.trim()}"`);
    else counts.set(line, left - 1);
  };
  keep(input.model.opening, "The opening sentence");
  for (const section of input.model.sections) {
    for (const p of section.parts.filter((one) => one.whole))
      for (const line of linesOf(bullets([p]).join("\n")))
        keep(
          line,
          section.key === "cards"
            ? "A card"
            : section.key === "art-direction"
              ? "The person's anchor"
              : "The rule on what is spoken",
        );
    for (const shot of section.shots ?? []) {
      keep(`### ${shot.title}`, "A shot's heading");
      for (const p of shot.parts.filter((one) => one.whole))
        for (const line of linesOf(bullets([p]).join("\n")))
          keep(line, "A spoken line or text on screen");
    }
  }
  // A heading with nothing left under it says nothing to the model.
  for (const [n, line] of copy.entries()) {
    const depth = /^#+/.exec(line)?.[0].length ?? 0;
    if (depth === 0) continue;
    const next = copy[n + 1];
    const nextDepth = next === undefined ? 1 : (/^#+/.exec(next)?.[0].length ?? 99);
    if (nextDepth <= depth) problems.push(`"${line}" has nothing left under it.`);
  }
  const cuts = draft.flatMap((from, n): FinalCut[] => {
    const to = matched.get(n);
    return to === undefined ? [{ from, to: null }] : to === from ? [] : [{ from, to }];
  });
  return { problems, cuts: problems.length > 0 ? [] : cuts };
}
