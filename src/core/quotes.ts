/**
 * Where quoted text ends (D-86 to D-88), for the two places that must not
 * touch it: the final-pass check, which never splits it, and the reader of
 * scene names, which never changes it. Wherever the marks can be read in
 * two ways the quoted text is taken as longer, which only refuses a cut or
 * leaves a name as it is.
 */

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

/** A letter or a number of a script that writes apostrophes inside its words. */
const JOINED = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{N}]/u;

/**
 * The end of text in single quotes from `at`. An apostrophe stands between
 * two letters of a script that has them, or after the last ("the cats'
 * bowl"); anywhere else a single quote opens a quote, spaces inside it or
 * not. Of several marks that could close it the last is taken, unless a
 * quote closed for certain and another opens.
 */
function singleEnd(text: string, at: number): number {
  let found = -1;
  let sure = false;
  let inWord = -1;
  for (let i = at + 1; i < text.length; i += 1) {
    const here = text[i] ?? "";
    const before = text[i - 1] ?? "";
    const after = text[i + 1] ?? "";
    const opens = here === "‘" || (here === "'" && /\s/.test(before) && JOINED.test(after));
    if (opens && sure && text[at] !== "‚") break;
    if (!/['’]/.test(here) && !(text[at] === "‚" && here === "‘")) continue;
    if (JOINED.test(after)) inWord = i;
    else {
      found = i;
      // "The cats' bowl" may go on: only such a mark is not sure to close.
      sure = !(/s/i.test(before) && /^\s+[\p{L}\p{N}]/u.test(text.slice(i + 1)));
    }
  }
  return found !== -1 ? found : inWord !== -1 ? inWord : text.length;
}

/**
 * Where text quoted or bracketed from `at` ends: the place of the mark that
 * closes it, the text's length when nothing does, or -1 when no quote and no
 * bracket opens there.
 */
export function quoteEnd(text: string, at: number): number {
  const open = text[at] ?? "";
  const before = text[at - 1] ?? "";
  if (/[‘‚]/.test(open) || (open === "'" && !JOINED.test(before))) return singleEnd(text, at);
  const close = CLOSES[open];
  if (close === undefined) return -1;
  // One mark for both ends: after a letter or a number (5" tile), or with one
  // too many of them, nobody can tell which are the pairs.
  if (close === open && (JOINED.test(before) || text.slice(at).split(open).length % 2 === 0))
    return text.length;
  let depth = 0;
  for (let i = at; i < text.length; i += 1) {
    const here = text[i] ?? "";
    if (i > at && close.includes(here)) {
      depth -= 1;
      if (depth === 0) return i;
    } else if (here === open) depth += 1;
  }
  return text.length;
}

/** The stretches of a text that stand in quotes, from the mark that opens each to the one that closes it; round brackets quote nothing. */
export function quotedIn(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < text.length; i += 1) {
    if (/[(（]/.test(text[i] ?? "")) continue;
    const end = quoteEnd(text, i);
    if (end === -1) continue;
    out.push([i, Math.min(end + 1, text.length)]);
    i = end;
  }
  return out;
}
