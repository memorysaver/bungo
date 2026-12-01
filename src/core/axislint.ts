/**
 * Axis lint for a voice (style) skill.
 *
 * A voice file says how to speak. Sentences that read like rules (pass/fail
 * conditions, ordering, layout, model routing) belong on the principles or
 * route axis. This lint only flags such sentences. A flag blocks composition
 * while it is unresolved; the person resolves it by moving the sentence or by
 * deciding "this sentence stays", which is recorded so the same sentence is
 * not flagged again.
 *
 * Contradictions between a voice and the principles or route skills need a
 * reader's judgement. They are not detected here: an independent reviewer
 * looks for them in the `voice-check` setup task (see setup.ts).
 */
import { sha256 } from "./digest.ts";

/** Words that usually mark a rule rather than a description of how to speak. */
export const DEFAULT_RULE_TERMS: readonly string[] = [
  "先放",
  "必須",
  "不得",
  "最多",
  "順序",
  "位置",
  "must",
  "must not",
  "never",
  "always",
  "at most",
  "at least",
  "required",
  "in this order",
];

/** Ordering rules written as "put/place/comes ... first". */
const ORDERING = /\b(?:put|puts|place|places|go|goes|come|comes)\b[^.。]*\bfirst\b/i;

/** Model names are routing, which never belongs in a voice. */
const MODEL_NAME = /\b(?:claude|opus|sonnet|haiku|gpt|gemini|grok|codex)[\w.[\]-]*/i;

export interface AxisFlag {
  file: string;
  line: number;
  sentence: string;
  /** Identity of the sentence, independent of where it sits in the file. */
  sentence_sha256: string;
  matched: string[];
  /** True when the person decided the sentence stays. */
  resolved: boolean;
}

export interface AxisWaiver {
  skill: string;
  sentence_sha256: string;
  sentence: string;
}

function normalize(sentence: string): string {
  return sentence.replace(/\s+/g, " ").trim();
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9]/.test(char);
}

function matches(sentence: string, term: string): boolean {
  const hay = sentence.toLowerCase();
  const needle = term.toLowerCase();
  let from = 0;
  for (;;) {
    const at = hay.indexOf(needle, from);
    if (at === -1) return false;
    const ascii = /^[\x20-\x7e]+$/.test(needle);
    if (!ascii || (!isWordChar(hay[at - 1]) && !isWordChar(hay[at + needle.length]))) return true;
    from = at + 1;
  }
}

export function lintVoice(
  skill: string,
  files: readonly { path: string; text: string }[],
  waivers: readonly AxisWaiver[],
  extraTerms: readonly string[] = [],
): AxisFlag[] {
  const terms = [...DEFAULT_RULE_TERMS, ...extraTerms];
  const waived = new Set(waivers.filter((w) => w.skill === skill).map((w) => w.sentence_sha256));
  const flags: AxisFlag[] = [];
  for (const file of files) {
    let inFence = false;
    let inFrontmatter = false;
    const lines = file.text.split(/\r?\n/);
    for (const [index, raw] of lines.entries()) {
      const trimmed = raw.trim();
      if (index === 0 && trimmed === "---") {
        inFrontmatter = true;
        continue;
      }
      if (inFrontmatter) {
        if (trimmed === "---") inFrontmatter = false;
        continue;
      }
      if (trimmed.startsWith("```")) {
        inFence = !inFence;
        continue;
      }
      if (inFence || trimmed === "" || trimmed.startsWith("#")) continue;
      const body = trimmed.replace(/^(?:[-*+]|\d+[.)])\s+/, "").replace(/^>\s*/, "");
      for (const part of body.split(/(?<=[。！？!?])\s*|(?<=\.)\s+/)) {
        const sentence = normalize(part);
        if (sentence === "") continue;
        const matched = terms.filter((term) => matches(sentence, term));
        if (ORDERING.test(sentence)) matched.push("ordering (… first)");
        const model = MODEL_NAME.exec(sentence);
        if (model) matched.push(`model name "${model[0]}"`);
        if (matched.length === 0) continue;
        const digest = sha256(sentence);
        flags.push({
          file: file.path,
          line: index + 1,
          sentence,
          sentence_sha256: digest,
          matched,
          resolved: waived.has(digest),
        });
      }
    }
  }
  return flags;
}

export function unresolved(flags: readonly AxisFlag[]): AxisFlag[] {
  return flags.filter((f) => !f.resolved);
}

/** The `axis:` value in a markdown frontmatter block, when there is one. */
export function frontmatterAxis(text: string): string | null {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!block || block[1] === undefined) return null;
  const line = /^\s*axis:\s*["']?([A-Za-z-]+)["']?\s*$/m.exec(block[1]);
  return line?.[1] ?? null;
}
