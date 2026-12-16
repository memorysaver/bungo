/**
 * The words a single-shot video prompt is put in (D-71 to D-80): a field's
 * text as a sentence, a camera section as plain shot description, a
 * handover with its article, and lines that can never make a heading. Both
 * parts of the prompt (D-82) are written with these.
 */
import { colourIn, type SceneCamera } from "./rewrite.ts";
import { meaningful } from "./videoscript.ts";

/** A value that says something to show (D-71, D-72): see `meaningful`. */
export function said(value: string | null | undefined): value is string {
  return meaningful(value);
}

function capitalised(text: string): string {
  const trimmed = text.trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * A sentence: capitalised, ending in a stop unless it ends in one already,
 * in any script, before a closing quote or bracket (D-72).
 */
export function sentence(text: string): string {
  const trimmed = capitalised(text);
  if (/[.!?…。！？]["'”’)\]」』]*$/u.test(trimmed)) return trimmed;
  // A text in a script written without spaces ends in its own stop (D-73).
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(trimmed)
    ? `${trimmed}。`
    : `${trimmed}.`;
}

/** Bare shot sizes that read as a framing only with "shot" after them. */
const BARE_SIZES = new Set([
  "wide",
  "very wide",
  "extreme wide",
  "full",
  "medium",
  "medium wide",
  "medium full",
  "medium close",
  "long",
  "extreme long",
  "establishing",
  "cowboy",
  "two",
  "three",
  "aerial",
  "master",
  "insert",
]);
/** Bare lens terms that read as a lens only with "lens" after them. */
const BARE_LENSES = new Set([
  "wide",
  "wide-angle",
  "wide angle",
  "ultra-wide",
  "ultra wide",
  "telephoto",
  "long",
  "normal",
  "standard",
  "fisheye",
  "macro",
  "anamorphic",
  "tilt-shift",
]);
/** Bare focus terms that read as focus only with "focus" after them. */
const BARE_FOCUS = new Set(["deep", "shallow", "soft", "sharp", "selective", "split", "follow"]);
/** Handover terms that take an article: "starts with a hard cut". */
export const HANDOVERS: readonly string[] = [
  "hard cut",
  "smash cut",
  "match cut",
  "jump cut",
  "whip cut",
  "whip pan",
  "cross dissolve",
  "dissolve",
  "crossfade",
  "fade to black",
  "fade from black",
  "fade in",
  "fade out",
  "fade",
  "wipe",
  "iris",
  "cut to black",
  "cut",
  "continuous take",
];

/**
 * The field's text with a naming word after its first words when they are
 * a known bare term (D-72): "35mm, the whole counter" reads "35mm lens, the
 * whole counter", "deep" reads "deep focus". Any other text is printed as
 * written, whatever its language.
 */
function named(text: string, bare: (head: string) => boolean, word: string): string {
  const trimmed = text.trim();
  const cut = trimmed.search(/[;,(—]/);
  const head = (cut === -1 ? trimmed : trimmed.slice(0, cut)).trim();
  const rest = cut === -1 ? "" : trimmed.slice(cut);
  return bare(head.toLowerCase()) ? `${head} ${word}${rest}` : trimmed;
}

const focalLength = (head: string): boolean => /^\d+(\.\d+)?\s?mm$/.test(head);

/** A handover with "starts with a ..." when it opens with a known term, else its own sentence. */
export function handover(text: string, lead: string): { joined: boolean; text: string } {
  // A leading article and a trailing stop are not part of the term (D-73).
  const core = inner(text).replace(/^(a|an|the)\s+/i, "");
  const lower = core.toLowerCase();
  const term = HANDOVERS.find(
    (t) => lower === t || (lower.startsWith(t) && /^[\s,;]/.test(lower.slice(t.length))),
  );
  if (term === undefined) return { joined: false, text: sentence(text) };
  const rest = core.slice(term.length);
  return { joined: true, text: `${lead} ${/^[aeiou]/i.test(term) ? "an" : "a"} ${term}${rest}` };
}

/**
 * A text that is joined to more text (D-73): trimmed, without one
 * trailing full stop of any script, so the sentence it joins ends once.
 */
export function inner(text: string): string {
  return text
    .trim()
    .replace(/[.。．]$/u, "")
    .trim();
}

/**
 * A scene's camera section as plain sentences a video model reads (D-71,
 * D-72): the framing and the move, what the move follows, the lens, the
 * focus, the light, the effect, the colour and the handovers, each only
 * when the field says something. No field names, no ids, no "none". A
 * naming word or an article is added only to a known bare term; any other
 * text is the field's own, as written.
 */
export function cameraWords(camera: SceneCamera): string {
  const parts: string[] = [];
  const size = said(camera.shot_size)
    ? named(inner(camera.shot_size), (head) => BARE_SIZES.has(head), "shot")
    : null;
  const move = said(camera.camera_move) ? inner(camera.camera_move) : null;
  const opening = [size, move].filter((p): p is string => p !== null).join(", ");
  if (opening !== "")
    parts.push(
      sentence(`${opening}${said(camera.motivation) ? ` — ${inner(camera.motivation)}` : ""}`),
    );
  if (said(camera.lens))
    parts.push(
      sentence(
        named(inner(camera.lens), (head) => focalLength(head) || BARE_LENSES.has(head), "lens"),
      ),
    );
  if (said(camera.focus))
    parts.push(sentence(named(inner(camera.focus), (head) => BARE_FOCUS.has(head), "focus")));
  if (said(camera.light)) parts.push(sentence(camera.light));
  if (camera.vfx && said(camera.vfx.technique)) parts.push(sentence(camera.vfx.technique));
  const colour = colourIn(camera);
  if (colour) {
    const palette = [
      said(colour.dominant) ? `mostly ${inner(colour.dominant)}` : null,
      said(colour.accent) ? `${inner(colour.accent)} accents` : null,
      said(colour.rest) ? `${inner(colour.rest)} for the rest` : null,
    ].filter((p): p is string => p !== null);
    const shifts = colour.departures
      .filter((d) => said(d.to))
      .map((d) => `${inner(d.knob)} goes ${inner(d.to)}`);
    if (palette.length + shifts.length > 0)
      parts.push(sentence(`Colour ${[...palette, ...shifts].join(", ")}`));
  }
  const handovers = [
    said(camera.transition_in) ? handover(camera.transition_in, "starts with") : null,
    said(camera.transition_out) ? handover(camera.transition_out, "ends with") : null,
  ].filter((p): p is { joined: boolean; text: string } => p !== null);
  // The entry always before the exit (D-73): two known handovers share one
  // sentence; otherwise each is its own, in that order.
  if (handovers.length === 2 && handovers.every((h) => h.joined))
    parts.push(sentence(handovers.map((h) => h.text).join("; ")));
  else for (const h of handovers) parts.push(h.joined ? sentence(h.text) : h.text);
  return parts.join(" ");
}

/** A transition's kind as words: "continuous-take" reads "continuous take" (D-72, D-75). */
export function kindWords(kind: string): string {
  return kind.replace(/[-_]+/g, " ").trim();
}

/**
 * Text with every HTML heading tag's "<" written as "&lt;" (D-80), so no
 * tag makes a heading, inside a raw HTML block too, where a backslash is
 * no escape; also a bare "<h2" at the end of a line, its attributes on
 * the next.
 */
export function noHtmlHeading(text: string): string {
  return text.replace(/<(?=\/?h[1-6](?:[\s>/]|$))/gim, "&lt;");
}

/**
 * A line of a field's text that can never make a heading of the prompt
 * (D-79). A heading marker ("## ") at the line's start, also after the
 * markers of a quote or a list, and a setext underline ("===", "---") are
 * escaped with a backslash, an HTML heading tag with an entity (D-80);
 * any other text is left as written.
 */
export function noHeading(line: string): string {
  const prefix = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)))*[ \t]*/.exec(line)?.[0] ?? "";
  const rest = line.slice(prefix.length);
  const quoted = /^[ \t]*(?:>[ \t]*)*/.exec(line)?.[0] ?? "";
  const escaped = /^#{1,6}(?:[ \t]|$)/.test(rest)
    ? `${prefix}\\${rest}`
    : /^(?:=+|-+)[ \t]*$/.test(line.slice(quoted.length))
      ? `${quoted}\\${line.slice(quoted.length)}`
      : line;
  return noHtmlHeading(escaped);
}

/** A camera that says it stays still (D-75): the vocabulary's "locked off" and its kin. */
const STATIC_CAMERA =
  /\b(locked[- ]?off|static|still frame|fixed (frame|camera|shot)|no (camera )?move(ment)?)\b/i;
/**
 * Words of a move, which a camera that also says it is still still makes.
 * Words that are also nouns or another subject's verb count only where a
 * move is said (D-77, D-78): at the start of a clause, an "-ly" word
 * allowed, or after "then", "camera", "it", "we" or "lens". So "truck
 * left", "then trucking right", "slowly rising over the counter" and "the
 * camera rises" are moves, and "the delivery truck in the rain", "two
 * delivery trucks" and "steam rises" are not. "Leading" is never "leading
 * lines".
 */
const CAMERA_MOVING = new RegExp(
  String.raw`\b(pans?|panning|tilts?|tilting|push(es|ing)?|pull(s|ing)?|tracks?|tracking|dolly|dollies|zooms?|zooming|cranes?|whip|orbits?|follows?|following|leading(?!\s+lines?\b)|handheld|arcs?|booms?|drifts?|creeps?|swings?)\b` +
    String.raw`|(?<=(?:^|[,;:.]\s*|\b(?:then|camera|it|we|lens)\s+)(?:\w+ly\s+)?)(truck\s+(left|right|in|out|alongside|back|forward|with)|trucks|trucking|rises|rising|sinks|sinking)\b`,
  "i",
);

/**
 * Whether a beat's camera moves (D-75): it says something, and not only
 * that the camera stays still. "Locked off wide" is no move; "locked off,
 * then a whip pan" is one. A crowded beat counts a move, never a still frame.
 */
export function moves(camera: string | null | undefined): camera is string {
  return said(camera) && !(STATIC_CAMERA.test(camera) && !CAMERA_MOVING.test(camera));
}
