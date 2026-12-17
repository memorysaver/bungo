/**
 * The final-pass copy of a model prompt (D-84, D-95): the agent's cut-only
 * copy of the assembled draft, the one text that is pasted. The prompt is
 * prose, so what a pass cuts is a whole sentence and nothing smaller: the
 * check is of structure, and needs no list of words that say "no" or set a
 * limit. Whether a cut lost meaning is for the agent and the person, who
 * are shown every cut.
 */
import { type ModelLine, type ModelPrompt, type ModelSection } from "./videoparts.ts";
import { glue, sentencesOf } from "./videoprose.ts";

/** One sentence of the draft that the copy leaves out, and the line it stood in. */
export interface FinalCut {
  /** What opens the line ("5–10 s："), or the name of its block. */
  at: string;
  from: string;
  /** Always null: a sentence goes whole or stays (D-95). */
  to: null;
}

/** A sentence of a line of the draft. */
interface Unit {
  text: string;
  /** What it is, when it is never cut. */
  whole: string | null;
}

/** A line of the draft as the copy is held to it. */
interface DraftLine {
  /** How a message names it. */
  name: string;
  /** A block's header, or a line of text. */
  header: boolean;
  lead: string;
  units: Unit[];
  /** The line must stay, whatever goes of it. */
  needed: boolean;
}

/** A shot's line by what opens it: "5–10 s：". */
const SEGMENT = /^\d+–\d+ s：/u;
/** Kling's headers. */
const HEADER = /^\[[^\]]+\]$/u;

/** What a never-cut sentence is, in words. */
function wholeName(section: ModelSection, line: number, part: number): string {
  if (section.key === "events") return "A spoken line or text on screen";
  if (section.key === "audio") return "The rule on what is spoken";
  if (section.key === "negative") return "A standing negative";
  return line > 0 ? "A card" : part === 0 ? "The opening sentence" : "The person's anchor";
}

/** The draft's lines from the model's own parts, so nothing has to be read out of the text. */
function draftLines(model: ModelPrompt): DraftLine[] {
  const unitsOf = (section: ModelSection, line: ModelLine, n: number): Unit[] =>
    line.parts.flatMap((part, p): Unit[] =>
      part.whole
        ? [{ text: part.text, whole: wholeName(section, n, p) }]
        : sentencesOf(part.text).map((text) => ({ text, whole: null })),
    );
  return model.sections.flatMap((section) => {
    const block = section.title === "" ? "the negatives" : section.title;
    return [
      ...(section.title === ""
        ? []
        : [{ name: block, header: true, lead: section.title, units: [], needed: true }]),
      ...[...section.lines, ...(section.shots ?? [])].map((line, n): DraftLine => {
        const units = unitsOf(section, line, n);
        return {
          name: line.lead === "" ? block : line.lead,
          header: false,
          lead: line.lead,
          units,
          // Each shot keeps its line, and so does what holds a sentence that is never cut.
          needed: section.key === "events" || units.some((unit) => unit.whole !== null),
        };
      }),
    ];
  });
}

/**
 * The sentences of a draft line that a copy's text keeps, in their order, or
 * null when the text is not some of them as they are written. `mayMiss` lets
 * a never-cut one be missing, to say which it is.
 */
function keptIn(units: readonly Unit[], text: string, mayMiss: boolean): number[] | null {
  const dead = new Set<string>();
  const from = (n: number, at: number, last: string): number[] | null => {
    if (at === text.length && units.slice(n).every((unit) => mayMiss || unit.whole === null))
      return [];
    if (n >= units.length) return null;
    const key = `${n} ${at} ${last.slice(-1)}`;
    if (dead.has(key)) return null;
    const unit = units[n] as Unit;
    const next = `${glue(last, unit.text)}${unit.text}`;
    // The earlier of two equal sentences is the one that stays, unless that loses a never-cut one.
    if (text.startsWith(next, at)) {
      const rest = from(n + 1, at + next.length, unit.text);
      if (rest) return [n, ...rest];
    }
    const skipped = mayMiss || unit.whole === null ? from(n + 1, at, last) : null;
    if (!skipped) dead.add(key);
    return skipped;
  };
  return from(0, 0, "");
}

const brief = (text: string): string => {
  const all = Array.from(text.replace(/\s+/g, " ").trim());
  return all.length > 120 ? `${all.slice(0, 119).join("")}…` : all.join("");
};

/** Whether a sentence of the copy is a part of one of the draft's: words were taken out of it. */
function partOf(whole: string, text: string): boolean {
  const bare = (one: string): string => one.replace(/[\s，、；：,;:。.!?！？]+/gu, "");
  const [all, some] = [Array.from(bare(whole)), Array.from(bare(text))];
  if (some.length < 2 || some.length >= all.length) return false;
  let n = 0;
  for (const c of all) if (c === some[n]) n += 1;
  return n === some.length;
}

/** A copy's text in the draft's sentences where it has them, and in its own where it does not. */
function saidIn(text: string, known: readonly string[]): string[] {
  const out: string[] = [];
  const longest = [...known].sort((a, b) => b.length - a.length);
  let own = "";
  for (let at = 0; at < text.length;) {
    // A sentence of the draft starts where the copy's last one ended.
    const opens = own.trim() === "" || /[.!?。！？]["'”’」』）)]*\s*$/u.test(own);
    const hit = opens ? longest.find((one) => text.startsWith(one, at)) : undefined;
    if (hit === undefined) {
      own += text[at] ?? "";
      at += 1;
      continue;
    }
    out.push(...sentencesOf(own), hit);
    own = "";
    at += hit.length;
  }
  return [...out, ...sentencesOf(own)];
}

/** What is wrong with a line of the copy that is not its draft line with whole sentences cut. */
function whyNot(line: DraftLine, text: string): string[] {
  const missing = keptIn(line.units, text, true);
  if (missing)
    return line.units.flatMap((unit, n) =>
      unit.whole !== null && !missing.includes(n)
        ? [`${unit.whole} is never cut, and this is missing (${line.name}): "${brief(unit.text)}"`]
        : [],
    );
  const here = new Set(line.units.map((unit) => unit.text));
  // A never-cut text may hold several sentences: they are known by their parts too.
  const parts = new Set(line.units.flatMap((unit) => sentencesOf(unit.text)));
  const told = saidIn(text, [...here, ...parts])
    .filter((one) => !here.has(one) && !parts.has(one))
    .map((one) => {
      if (line.units.some((unit) => unit.text.replace(/\s+/g, "") === one.replace(/\s+/g, "")))
        return `"${brief(one)}" (${line.name}) differs from the draft in its spaces only: write it as the draft has it.`;
      const cut = line.units.find((unit) => partOf(unit.text, one));
      return cut
        ? `"${brief(one)}" (${line.name}) is a part of "${brief(cut.text)}": a sentence goes whole or stays whole.`
        : `"${brief(one)}" (${line.name}) is not a sentence of the draft's line: a pass adds and rewords nothing.`;
    });
  const gone = line.units
    .filter((unit) => unit.whole !== null && !text.includes(unit.text))
    .map(
      (unit) =>
        `${unit.whole} is never cut, and this is missing (${line.name}): "${brief(unit.text)}"`,
    );
  return told.length + gone.length > 0
    ? [...told, ...gone]
    : [
        `The line "${brief(`${line.lead}${text}`)}" does not have the draft's sentences as they stand there: each once, in their order, with no space added between them.`,
      ];
}

/**
 * Check a final-pass copy against its draft (D-84, D-95). It has the
 * draft's lines in the draft's order: every header, every shot's line with
 * the seconds that open it, and the negatives last. What goes out of a line
 * is whole sentences; no header and no shot's seconds are left with nothing
 * after them; and the opening sentence, the person's anchor, the cards,
 * every spoken line, the text on screen, the rule on what is spoken and the
 * standing negatives are all there.
 */
export function checkFinalPrompt(input: { model: ModelPrompt; text: string }): {
  problems: string[];
  cuts: FinalCut[];
} {
  const draft = draftLines(input.model);
  const copy = input.text
    .split(/\r\n|\r|\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line !== "");
  const problems: string[] = [];
  const found = new Map<DraftLine, string>();
  const isLead = (text: string): string | null =>
    HEADER.test(text)
      ? text
      : (SEGMENT.exec(text)?.[0] ??
        draft.find((line) => !line.header && line.lead !== "" && text.startsWith(line.lead))
          ?.lead ??
        null);
  let at = 0;
  for (const text of copy) {
    const lead = isLead(text);
    // A line that opens with nothing of its own is the next such line of the draft it fits, before the next header.
    const until = draft.findIndex((line, n) => n >= at && line.header);
    const here = draft.slice(at, until === -1 ? draft.length : until);
    const n =
      lead !== null
        ? draft.findIndex((line, k) => k >= at && line.lead === lead)
        : (() => {
            const open = here.filter((line) => line.lead === "");
            const fit = open.find((line) => keptIn(line.units, text, false) !== null);
            const near = open.find((line) =>
              line.units.some((unit) => text.includes(unit.text.slice(0, 12))),
            );
            const line = fit ?? near ?? open[0];
            return line === undefined ? -1 : draft.indexOf(line);
          })();
    if (n === -1) {
      problems.push(
        draft.some((line) => line.lead === lead && lead !== null)
          ? `"${brief(text)}" is not in the place it has in the draft.`
          : `"${brief(text)}" is not a line of the draft in its place.`,
      );
      continue;
    }
    found.set(draft[n] as DraftLine, text);
    at = n + 1;
  }
  const cuts: FinalCut[] = [];
  for (const [n, line] of draft.entries()) {
    const text = found.get(line);
    if (line.header) {
      // A header goes with nothing, and never stands over nothing.
      const under = draft.slice(n + 1);
      const next = under.findIndex((one) => one.header || one.name === "the negatives");
      const own = next === -1 ? under : under.slice(0, next);
      if (text === undefined)
        problems.push(
          `The header "${line.lead}" is gone. A pass cuts sentences, never a block: keep the header and what the block says that nothing else does.`,
        );
      else if (!own.some((one) => found.has(one)))
        problems.push(`"${line.lead}" has no sentence left under it.`);
      continue;
    }
    if (text === undefined) {
      if (line.needed)
        problems.push(
          SEGMENT.test(line.lead)
            ? `The line of the shot at ${line.lead.replace(/：$/u, "")} is gone. Every shot keeps its line, with at least one sentence.`
            : `A line that is never cut whole is missing (${line.name}): "${brief(line.units.find((unit) => unit.whole !== null)?.text ?? "")}"`,
        );
      else for (const unit of line.units) cuts.push({ at: line.name, from: unit.text, to: null });
      continue;
    }
    const body = text.slice(line.lead.length);
    if (body.trim() === "") {
      problems.push(`"${line.lead}" has no sentence left after it. Keep one, or keep the line.`);
      continue;
    }
    const kept = keptIn(line.units, body, false);
    if (!kept) {
      problems.push(...whyNot(line, body));
      continue;
    }
    for (const [k, unit] of line.units.entries())
      if (!kept.includes(k)) cuts.push({ at: line.name, from: unit.text, to: null });
  }
  return { problems, cuts: problems.length > 0 ? [] : cuts };
}
