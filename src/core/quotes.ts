/**
 * Where quoted text ends (D-86 to D-94), for the places that must not
 * touch it: the final-pass check, which never splits it, the reader of
 * scene names, which never changes it, and the comparing of two texts,
 * which never sets its spaces aside. Wherever the marks can be read in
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

/** What a mark stands after when it may be an inch or a foot and close nothing: 5", 8 ″ as typed on a keyboard, 五" (D-91, D-92). */
const MEASURED = /[\p{N}〇一二三四五六七八九十百千兩两半]\s*$/u;

/** What may follow a mark that closes: the end, a space, a mark that ends or joins text, or one that closes what is around it. */
const ENDS = /^(?:$|[\s,;:!?。，．；：！？、·・)\]}）］｝」』》〉】〕〗〞〟”’›/／]|\.(?![.\d]))/u;

/** What stands before a mark that may open a quote with a space after it: a space, a colon, a dash, an opening bracket or quote. */
const LEADS_IN = /[\s:：，、;；—–\-([{（［｛「『《〈【〔〖〝“‘«‹]$/u;

/**
 * Whether the mark at `i` can do nothing but close the quote it stands in
 * (D-92), in any script. It may be an inch after a number, and it may open a
 * quote in the quote where text follows it at once ("今晚："紅茶"), or where a
 * space does after a space, a colon or the like.
 */
function onlyCloses(text: string, i: number): boolean {
  const before = text.slice(0, i);
  const after = text.slice(i + 1, i + 3);
  return (
    !MEASURED.test(before) && ENDS.test(after) && !(/^\s/.test(after) && LEADS_IN.test(before))
  );
}

/** The quotes with a mark for each end; the brackets that quote nothing are not of them. */
const PAIRED = new Set(["“", "„", "«", "‹", "「", "『", "《", "〈", "【", "〔", "〖", "〝"]);

/**
 * The end of text from `at` in quotes with one mark for both ends (D-91).
 * The first mark after it is taken only when it can do nothing but close.
 * Otherwise the text's last mark is taken, so what stands between is never
 * touched. With one mark too many nobody can tell which
 * are the pairs, and the quote runs to the end.
 */
function sameMarkEnd(text: string, at: number): number {
  const mark = text[at] ?? "";
  const spaced = /\s/.test(text[at + 1] ?? "");
  const first = text.indexOf(mark, at + 1);
  const inch = JOINED.test(text[at - 1] ?? "") || (spaced && MEASURED.test(text.slice(0, at)));
  if (first === -1 || inch || text.slice(at).split(mark).length % 2 === 0) return text.length;
  return onlyCloses(text, first) && !within(text, at, first) ? first : text.lastIndexOf(mark);
}

/**
 * Whether the mark at `at`, which no mark closes for certain, is an inch
 * beside something that `close` closes (D-94): it stands after a number, and
 * the next mark like it, if any, comes before anything that could close what
 * is around it. Any other, as the one in r"Type ]", opens a quote.
 */
function isInch(text: string, at: number, close: string): boolean {
  if (!MEASURED.test(text.slice(0, at))) return false;
  const next = text.indexOf(text[at] ?? "", at + 1);
  return next === -1 || !Array.from(text.slice(at + 1, next)).some((mark) => close.includes(mark));
}

/**
 * Where a quote that opens right after a letter or a number ends (D-94), as
 * in r'Type ]'; -1 when the mark is an apostrophe: a word's own ending
 * follows it, or nothing after it can close a quote.
 */
function prefixedEnd(text: string, at: number): number {
  const after = text.slice(at + 1);
  if (/^(?:\s|$|(?:s|t|d|m|ll|re|ve|n|em|clock)(?!\p{L}))/iu.test(after)) return -1;
  const end = singleEnd(text, at);
  return end === text.length ||
    (LETTER.test(text[end - 1] ?? "") && LETTER.test(text[end + 1] ?? ""))
    ? -1
    : end;
}

/**
 * Whether the place `i` stands in a quote or a bracket of another kind that
 * opened after `at` and closes after `i` (D-93): a mark there is that one's
 * text, as the bracket in “Type ], then Enter”.
 */
function within(text: string, at: number, i: number): boolean {
  const own = text[at] ?? "";
  for (let k = at + 1; k < i; k += 1) {
    const here = text[k] ?? "";
    if (here === own || (CLOSES[own] ?? (/[‘‚]/.test(own) ? "’‘" : own)).includes(here)) continue;
    const end = quoteEnd(text, k);
    if (end === -1) continue;
    if (end === text.length) {
      // Where it ends nobody can tell, so this mark may be its own (D-94).
      if (!/['‘‚]/.test(here) && !isInch(text, k, text[i] ?? "")) return true;
      continue;
    }
    if (end > i) return true;
    k = end;
  }
  return false;
}

/**
 * Whether the mark at `i`, which would close a quote with a mark for each
 * end, may stand inside it (D-91): a later mark closes a quote that nothing
 * opened, and it is not the inch and this one the quote's end.
 */
function maybeInside(text: string, i: number, open: string, close: string): boolean {
  let depth = 0;
  for (let j = i + 1; j < text.length; j += 1) {
    const here = text[j] ?? "";
    if (here === open) depth += 1;
    else if (close.includes(here)) {
      if (depth === 0 && (!onlyCloses(text, i) || !MEASURED.test(text.slice(0, j)))) return true;
      depth = Math.max(0, depth - 1);
    }
  }
  return false;
}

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
    sure = onlyCloses(text, i) && !SHORTENED.test(text.slice(0, i)) && !within(text, at, i);
    if (sure) depth -= 1;
    closed = sure && depth <= 0 && /[.,;:!?。，；：！？、]/u.test(after);
  }
  if (end === -1) return text.length;
  return sure ? end : Math.max(end, between);
}

/** The ends found in the text read last: one quote is asked for from many places. */
const found: { text: string; ends: Map<number, number> } = { text: "", ends: new Map() };

/**
 * Where text quoted or bracketed from `at` ends: the place of the mark that
 * closes it, the text's length when nothing does, or -1 when no quote and no
 * bracket opens there.
 */
export function quoteEnd(text: string, at: number): number {
  if (found.text !== text) {
    found.text = text;
    found.ends = new Map();
  }
  const { ends } = found;
  const known = ends.get(at);
  if (known !== undefined) return known;
  const end = endFrom(text, at);
  ends.set(at, end);
  return end;
}

function endFrom(text: string, at: number): number {
  const open = text[at] ?? "";
  const before = text[at - 1] ?? "";
  if (open === "'" && JOINED.test(before)) return prefixedEnd(text, at);
  if (/['‘‚]/.test(open)) return singleEnd(text, at);
  const close = CLOSES[open];
  if (close === undefined) return -1;
  if (close === open) return sameMarkEnd(text, at);
  const quotes = PAIRED.has(open);
  let depth = 1;
  for (let i = at + 1; i < text.length; i += 1) {
    const here = text[i] ?? "";
    if (close.includes(here)) {
      if (depth === 1 && quotes && maybeInside(text, i, open, close)) continue;
      depth -= 1;
      if (depth === 0) return i;
    } else if (here === open) depth += 1;
    else {
      // What another quote or bracket holds closes nothing out here (D-93).
      const inner = quoteEnd(text, i);
      if (inner === -1) continue;
      if (inner < text.length) i = inner;
      // Nobody can tell whether a bracket closes in a quote that never does.
      else if (!quotes && !isInch(text, i, close)) return text.length;
    }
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

/** A text with `change` made to what stands outside its quotes; what is quoted stays as it is written (D-93). */
export function outsideQuotes(text: string, change: (part: string) => string): string {
  let made = "";
  let from = 0;
  for (const [a, b] of quotedIn(text)) {
    made += change(text.slice(from, a)) + text.slice(a, b);
    from = b;
  }
  return made + change(text.slice(from));
}
