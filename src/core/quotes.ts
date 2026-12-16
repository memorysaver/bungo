/**
 * Where quoted text ends (D-86 to D-89), for the two places that must not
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

/** A letter of such a script. */
const LETTER = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u;

/** What a word ends in where a mark after it may be an apostrophe: "the kids' club", "goin' home", "rock 'n' roll". */
const SHORTENED = /(?:s|in|(?<!\p{L})(?:n|o|th|an|wi|ol|lil|po|mo|cap))$/iu;

/**
 * The end of text in single quotes from `at`: the longest that is plausible
 * (D-89). An apostrophe stands between two letters of a script that has
 * them, or where a word is shortened; anywhere else a single quote opens or
 * closes a quote, spaces inside it or not. The last mark that could close it
 * is taken, unless the quote closed for certain and another opens. A quote
 * whose only other marks stand between two letters has no certain end.
 */
function singleEnd(text: string, at: number): number {
  const low = text[at] === "‚";
  let end = -1;
  let between = -1;
  let sure = false;
  // Whether the mark at `end` closed the quote with a comma or a stop behind it.
  let closed = false;
  // How many quotes are open: one in another closes before the outer one does.
  let depth = 1;
  for (let i = at + 1; i < text.length; i += 1) {
    const here = text[i] ?? "";
    const before = text[i - 1] ?? "";
    const after = text[i + 1] ?? "";
    if ((here === "‘" && !low) || (here === "'" && /\s/.test(before) && JOINED.test(after))) {
      if (sure && depth <= 0) break;
      depth += 1;
      if (here === "‘") continue;
    }
    if (!/['’]/.test(here) && !(low && here === "‘")) continue;
    if (LETTER.test(before) && LETTER.test(after)) {
      between = i;
      continue;
    }
    // After 'hot', the mark in "the dogs' bowl" is a plural's and closes
    // nothing (D-90); one further on that can only close still counts.
    if (closed && /s/i.test(before) && /^\s\p{L}/u.test(text.slice(i + 1))) continue;
    end = i;
    sure = !JOINED.test(after) && !SHORTENED.test(text.slice(0, i));
    if (sure) depth -= 1;
    closed = sure && depth <= 0 && /[.,;:!?。，；：！？、]/u.test(after);
  }
  if (end === -1) return text.length;
  return sure ? end : Math.max(end, between);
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
