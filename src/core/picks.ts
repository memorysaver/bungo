/**
 * A relayed pick names an item by its content: the text of the item as the
 * person was shown it. bungo matches that text against the latest reviewed
 * proposal and records the pick only when it names exactly one item there.
 * A number or an id says where an item stood in a listing; text says what
 * the person agreed to, and it stops matching when the proposal changes
 * between showing and relaying (project-designs/bungo-design.md D-14).
 *
 * Matching is exact after whitespace is normalized: trimmed, and every run of
 * whitespace (as JavaScript's `\s` has it: spaces, tabs, line breaks, the
 * ideographic space) read as one space. No case folding, no substring and
 * nothing fuzzy, so the same input always gives the same answer.
 */

/** How a relayed pick was matched, as it is stored beside what was recorded. */
export interface ContentPick {
  /** The item's text as the proposal holds it and the listing showed it, byte for byte. */
  text: string;
  matched_by: "content";
}

export function contentPick(text: string): ContentPick {
  return { text, matched_by: "content" };
}

/** Trimmed, with every run of whitespace read as one space. */
export function normalizeItemText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export type TextMatch =
  | { kind: "match"; index: number }
  | { kind: "none" }
  | { kind: "ambiguous"; indexes: number[] };

/**
 * Which item a text names. `items` holds each item's text, or null for an
 * item that cannot be picked; an item is found when its text and the given
 * one are equal once normalized. Two or more items with that text are
 * ambiguous: nothing tells them apart, so neither is picked.
 */
export function matchItemText(items: readonly (string | null)[], supplied: string): TextMatch {
  const wanted = normalizeItemText(supplied);
  if (wanted === "") return { kind: "none" };
  const indexes = items.flatMap((text, i) =>
    text !== null && normalizeItemText(text) === wanted ? [i] : [],
  );
  if (indexes.length === 0) return { kind: "none" };
  if (indexes.length > 1) return { kind: "ambiguous", indexes };
  return { kind: "match", index: indexes[0] as number };
}

export type EditMatch =
  | { kind: "match"; index: number; words: string }
  | { kind: "none" }
  | { kind: "ambiguous"; indexes: number[] }
  | { kind: "no_words" };

/**
 * An item named together with the person's words for it: "<item text>=<their
 * words>". An item's text or their words may hold "=" themselves, so every
 * "=" is tried as the divider, and the one whose left side is an item's text
 * is taken. When more than one divider names an item, or the one that does
 * names two, it is ambiguous. Their words are returned as given.
 */
export function matchEditText(items: readonly (string | null)[], supplied: string): EditMatch {
  const found: { index: number; words: string }[] = [];
  let at = supplied.indexOf("=");
  if (at === -1) return { kind: "no_words" };
  while (at !== -1) {
    const left = supplied.slice(0, at);
    const match = matchItemText(items, left);
    if (match.kind === "ambiguous") return match;
    if (match.kind === "match") found.push({ index: match.index, words: supplied.slice(at + 1) });
    at = supplied.indexOf("=", at + 1);
  }
  if (found.length === 0) return { kind: "none" };
  if (found.length > 1) return { kind: "ambiguous", indexes: found.map((f) => f.index) };
  const only = found[0] as { index: number; words: string };
  if (only.words.trim() === "") return { kind: "no_words" };
  return { kind: "match", ...only };
}
