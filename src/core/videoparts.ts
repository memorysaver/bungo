/**
 * The two parts of a single-shot video prompt (D-82): the model prompt, the
 * only text pasted into a video model, and the alignment sheet, for the
 * person and never for the model.
 *
 * The model prompt follows the template of Kling's own prompt guide (D-95):
 * [Overall Settings], [Sequence of Events] with one line of prose a shot,
 * [Audio], and a last line of negatives. bungo rewords no field: it places
 * each field's text, and leaves out a whole field only where the same words
 * already stand in the same role over the same time (D-84). What it left
 * out for that is listed on the sheet; a likely repeat in other words,
 * another role or at another time is only pointed to there, for the final
 * pass. What the template has no place for (a camera's reason, an
 * expression's name bungo could not read, a move told twice) is kept in
 * `not_sent`, or stays as written, and is told to the agent.
 */
import { quotedInMaterial } from "./feedback.ts";
import { nearRepeats, type NearRepeat, type RepeatUnit } from "./nearrepeats.ts";
import {
  beatsIn,
  linesIn,
  colourIn,
  type SceneCamera,
  type Script,
  type ScriptScene,
  type Seam,
  soundIn,
  stateIn,
} from "./rewrite.ts";
import { outsideQuotes } from "./quotes.ts";
import { sceneReader, withoutMarks } from "./scenenames.ts";
import {
  aspectOf,
  beatCamera,
  cameraSettings,
  type CameraText,
  eachMoveOnce,
  excludesRealism,
  expressionReader,
  formatNotes,
  framing,
  cutInto,
  holdsStill,
  handoverProse,
  isDrawn,
  joined,
  negativeSentence,
  oneLine as onePlainLine,
  open,
  prose,
  isRealistic,
  musicField,
  musicSaid,
  type MusicSaid,
  namesNarrator,
  saysStraightFace,
  saysVoice,
  seamTexts,
  sentencesOf,
  withoutAnchors,
  standingBan,
  stop,
  tellsTimeByMove,
} from "./videoprose.ts";
import {
  asOneSecond,
  fmtSeconds,
  type PieceSection,
  sameLine,
  type SpokenItem,
  spokenOrder,
  type VideoCard,
} from "./videoscript.ts";
import {
  cameraWords,
  handover,
  HANDOVERS,
  inner,
  kindWords,
  noHeading,
  noHtmlHeading,
  said,
  sentence,
} from "./videowords.ts";

/** One line of a section: a field's text, where it came from, and whether it sits under the line before. */
export interface PromptPart {
  from: string;
  text: string;
  /** 1 for a line under the line above it (a beat of a scene); the record and the sheet only. */
  level?: 1;
  /** Never cut in the final pass: a spoken line, text on screen, the person's anchor, a card (D-84). */
  whole?: true;
}

/** One line of the model prompt (D-95): what opens it and is never cut ("5–10 s：", "全片一致："), and its sentences. */
export interface ModelLine {
  lead: string;
  parts: PromptPart[];
}

/** One shot of the model prompt: one line of prose. Its title and its scene are for the sheet. */
export interface ModelShot extends ModelLine {
  title: string;
  scene: string;
  seconds: [number, number];
}

/** A block of the model prompt (D-95); the last one, the negatives, has no header. */
export interface ModelSection {
  key: "settings" | "events" | "audio" | "negative";
  /** Its header as written, "[Overall Settings]"; empty for the negatives. */
  title: string;
  lines: ModelLine[];
  /** The lines of the sequence of events, one a shot. */
  shots?: ModelShot[];
}

/** A field the model prompt leaves out, because the same words stand in the same role over the same time (D-82, D-84). */
export interface LeftOut {
  from: string;
  text: string;
  /** Where the model prompt says it. */
  said_in: string;
}

/** What the target's template has no place for (D-95): why it is not in the model prompt. */
export interface NotSent {
  from: string;
  text: string;
  why:
    | "move told twice"
    | "the next shot says how it is cut to"
    | "said in the audio"
    | "the piece has music";
}

/** The text a video model is given (D-82, D-95). */
export interface ModelPrompt {
  /** The first sentence: length, frame, shots and how they are joined. */
  opening: string;
  sections: ModelSection[];
  left_out: LeftOut[];
  not_sent: NotSent[];
  /** Likely repeats it did not touch, for the final pass (D-84). */
  near_repeats: NearRepeat[];
}

/** Where a scene sits in the piece, and each of its beats. */
export interface PlacedScene {
  scene: ScriptScene;
  start: number;
  end: number;
  beats: { at: [number, number]; index: number }[];
}

/**
 * The length a model prompt aims for, in characters (D-82): a guide from
 * what current video models take, never a limit, and told whatever
 * `max_chars` a style sets (D-84).
 */
export const MODEL_PROMPT_GUIDE = { from: 4000, to: 7000 } as const;

/**
 * The length of the last line past which the agent is told (D-99), in
 * characters: a guide, never a limit. Every negative of the piece is sent,
 * each once (D-95 took three); Kling's guide says a long list makes errors
 * likelier, and the final pass may cut any of the piece's own.
 */
export const NEGATIVES_GUIDE = { characters: 400 } as const;

/**
 * The one target bungo writes video prompts for (D-83): text to video, with
 * the limits its maker publishes. A length counts as `ascii` characters
 * over the English limit plus every other character over the limit for
 * other languages, at most 1 together.
 */
export const VIDEO_TARGET = {
  name: "Kling 4.5",
  min_seconds: 3,
  max_seconds: 45,
  max_chars: { english: 52_000, other: 22_000 },
} as const;

/** How much of the target's prompt limit a text takes: 1 is all of it (D-83). */
export function targetShare(markdown: string): { english: number; other: number; share: number } {
  const all = Array.from(markdown);
  const english = all.filter((c) => (c.codePointAt(0) as number) < 128).length;
  const other = all.length - english;
  const { max_chars } = VIDEO_TARGET;
  return { english, other, share: english / max_chars.english + other / max_chars.other };
}

const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ",");

/**
 * A warning in two wordings (D-84): for the person, on their sheet, and for
 * the agent that runs the command, with the commands to run.
 */
export interface Told {
  person: string;
  agent: string;
}

/** A warning that reads the same for both. */
export function toldBoth(text: string): Told {
  return { person: text, agent: text };
}

/** Which way a piece is outside the seconds the target makes, in words (D-88); null when it is not. */
export function outsideSeconds(seconds: number): { is: string; mend: string } | null {
  const { name, min_seconds, max_seconds } = VIDEO_TARGET;
  if (seconds > max_seconds + 1e-6)
    return { is: `over ${name}'s ${max_seconds} s`, mend: "shortened or split" };
  if (seconds < min_seconds - 1e-6)
    return { is: `under ${name}'s ${min_seconds} s`, mend: "made longer" };
  return null;
}

/**
 * Whether a piece and its prompt are within what the target takes (D-86):
 * its seconds, the fewest and the most, and its prompt limit. What is not is filed all the same, and
 * is never called ready to paste.
 */
export function withinTarget(
  seconds: number,
  markdown: string,
): { seconds: boolean; prompt: boolean } {
  return {
    seconds:
      seconds >= VIDEO_TARGET.min_seconds - 1e-6 && seconds <= VIDEO_TARGET.max_seconds + 1e-6,
    prompt: targetShare(markdown).share <= 1,
  };
}

/**
 * What to know before the prompt is pasted (D-82 to D-84), never a refusal:
 * a piece longer or shorter than the target makes in one request, a prompt over the
 * target's limit, one outside the length aimed for or over the length the
 * person set (one warning for both), and a label that names something else
 * than the target. `stage` says whether the text is the assembled draft or
 * the final-pass copy; a draft over the length has the pass still to come.
 */
export function targetWarnings(input: {
  seconds: number;
  markdown: string;
  label: string | null;
  stage: "draft" | "final";
  /** A copy that is only checked, not filed: it can be pasted once it is (D-92). */
  dry_run?: boolean | undefined;
  /** The length the person set, and where. */
  max_chars?: { characters: number; from: string } | undefined;
  /** The commands that get a shorter rewrite, for the agent. */
  again: string;
}): Told[] {
  const found: Told[] = [];
  const { name, min_seconds, max_seconds, max_chars } = VIDEO_TARGET;
  const what = input.stage === "draft" ? "The assembled draft" : "The final-pass copy";
  const within = withinTarget(input.seconds, input.markdown);
  if (!within.seconds)
    found.push(
      toldBoth(
        input.seconds > max_seconds
          ? `The piece runs ${fmtSeconds(input.seconds)} s, and ${name} makes at most ${max_seconds} s in one request. Shorten it, or make it as more than one piece.`
          : `The piece runs ${fmtSeconds(input.seconds)} s, and ${name} makes at least ${min_seconds} s in one request. Make it longer, or make it as part of another piece.`,
      ),
    );
  const { english, other, share } = targetShare(input.markdown);
  const characters = english + other;
  if (!within.prompt)
    found.push(
      toldBoth(
        `${what} is over ${name}'s prompt limit: ${grouped(english)} English characters of ${grouped(max_chars.english)} and ${grouped(other)} others of ${grouped(max_chars.other)} come to ${(Math.ceil(share * 100) / 100).toFixed(2)}, and together they may come to 1 at most. It has to be shorter before it is pasted.`,
      ),
    );
  const { from, to } = MODEL_PROMPT_GUIDE;
  const aim = `the ${grouped(from)} to ${grouped(to)} aimed for (a guide, not a limit)`;
  const own = input.max_chars;
  const overGuide = characters > to;
  const overOwn = own !== undefined && characters > own.characters;
  if (overGuide || overOwn) {
    const over = (set: string): string =>
      [
        ...(overGuide ? [aim] : []),
        ...(overOwn && own ? [`the ${grouped(own.characters)} ${set}`] : []),
      ].join(" and ");
    const size = `${what} has ${grouped(characters)} characters, over`;
    found.push(
      input.stage === "draft"
        ? {
            person: `${size} ${over("you set")}. First the final pass cuts what is said twice. If its copy is still over, cuts alone will not do it: say how the piece reads and that it should be shorter, and it is written again with that length as the aim.`,
            agent: `${size} ${over(`your person set (${own?.from ?? ""})`)}. First make the final pass (bungo --skill video-prompt). If its copy is still over, cuts alone will not do it: ${input.again}. The writer is told the length to aim for.`,
          }
        : {
            person: `${size} ${over("you set")}, after the final pass. Cuts alone will not do it: say how the piece reads and that it should be shorter, and it is written again with that length as the aim.${within.seconds && within.prompt ? (input.dry_run ? " You can paste it as it is once it is filed." : " You can paste it as it is.") : ""}`,
            agent: `${size} ${over(`your person set (${own?.from ?? ""})`)}, after the final pass. Cuts alone will not do it: ${input.again}. The writer is told the length to aim for.`,
          },
    );
  }
  // Told whatever the person's own limit is (D-85): it is a guide, not theirs.
  if (characters < from)
    found.push(
      toldBoth(
        `${what} has ${grouped(characters)} characters, under ${aim}. A short piece may need no more; check that every shot says what is seen and heard.`,
      ),
    );
  if (input.label !== null && !/\bkling\s*(video\s*)?v?4\.5\b/i.test(input.label))
    found.push(
      toldBoth(
        `The label says "${input.label.replace(/\s+/g, " ").trim()}", and bungo writes video prompts for ${name} text to video only: its format and limits are the ones used and checked here.`,
      ),
    );
  return found;
}

/** A line before it is placed: bungo's own lead words, then the field's text. */
export interface Line {
  from: string;
  lead?: string;
  text: string;
  /** Never cut, by bungo or in the final pass. */
  whole?: true;
}

/** A text with one space for each run of them; in its quotes they are what is seen: “NO  ENTRY”, “NO / ENTRY” on two lines. */
const spaced = (text: string): string => outsideQuotes(text, (part) => part.replace(/\s+/g, " "));

/**
 * How a text is compared (D-84). Two texts are the same only when every
 * word, number and symbol is, its capitals too: what is set aside is the
 * spacing outside its quotes (D-93) and one full stop at the end. "-2 EV" and "+2 EV" are never the
 * same, nor are "mA" and "MA". No capital is set aside, not even a first
 * word's (D-90): "Mochi on the plate" is the cat and "mochi on the plate"
 * the food, and no rule can tell every such pair. Texts that differ in one
 * both stay, and are listed for the final pass.
 */
export function sameKey(text: string): string {
  const tight = spaced(text.normalize("NFC").replace(/\r\n?/g, "\n")).trim();
  return /(?:\.\.|…)$/.test(tight) ? tight : tight.replace(/[.。．]$/u, "").trimEnd();
}

const same = (a: string | null | undefined, b: string | null | undefined): boolean =>
  said(a) && said(b) && sameKey(a) === sameKey(b);

/**
 * A ban that means one thing wherever it is said, because what it names is
 * only ever heard or only ever seen as text (D-85): no music, no narration,
 * no subtitles, no watermark. Only such a ban in the negatives and in a
 * whole-piece line is one rule said twice. "No bells" under the sound
 * forbids a sound, and in the negatives the bells in the picture too, so it
 * stays in both places, as a thing does ("no-name labels", "無臉的路人").
 */
const FORBIDS =
  /^(?:no|never any|without) (?:background music|music|narration|voice-?over|subtitles|captions|watermarks?|logos?)$|^(?:不要|請勿|请勿|禁止|不出現|不出现|無|无|沒有|没有)(?:任何)?(?:字幕|旁白|配樂|配乐|音樂|音乐|背景音樂|背景音乐|浮水印|水印)$/iu;

/**
 * Whether two texts are one such ban. Only here is a capital set aside, the
 * one of its "no" (D-90): all of both is a phrase of the list above, so
 * "No music" under the sound and "no music" in the negatives cannot be two
 * things.
 */
const sameBan = (a: string, b: string): boolean => {
  const [one, two] = [sameKey(a), sameKey(b)];
  const small = (text: string): string => text.slice(0, 1).toLowerCase() + text.slice(1);
  return FORBIDS.test(one) && FORBIDS.test(two) && small(one) === small(two);
};

/** Such a ban on what is heard; the others are on what is seen. */
const HEARD = /music|narration|voice|旁白|配[樂乐]|音[樂乐]/iu;

/**
 * Where a ban stands that holds for the whole piece in every way (D-89): the
 * art direction for what is seen, the piece's sound and the rule on
 * narration for what is heard. The space, the light, the hands, the
 * performance, a sound bed and the music are each a part of it only.
 */
const holdsBan = (line: Line, ban: string): boolean =>
  (HEARD.test(ban)
    ? ["piece.sound", "piece.dialogue_lock.no_narration"]
    : ["piece.art_direction"]
  ).includes(line.from);

/** The sentence of a text that has a ban's words in it, whatever stands around them, or null. */
function sentenceWith(text: string, ban: string): string | null {
  const words = ban
    .trim()
    .replace(/[.。]$/u, "")
    .split(/\s+/)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const form = new RegExp(
    `(?<![\\p{Script=Latin}\\d])${words.join("\\s+")}(?![\\p{Script=Latin}\\d])`,
    "iu",
  );
  return text.split(/(?<=[.!?])\s+|(?<=[。！？])|\n\s*\n/u).find((one) => form.test(one)) ?? null;
}

/** A seam's handover in words, without its sound; each clause only when its field says something (D-72). */
export function seamWords(seam: Seam): string {
  const bare = (text: string): string => text.trim().replace(/[.。]$/u, "");
  const kind = said(seam.kind) ? kindWords(seam.kind) : "";
  const where =
    seam.from === null ? "into the first shot" : seam.to === null ? "out of the last shot" : "";
  const head = [kind, where].filter((p) => p !== "").join(" ");
  const tail = [
    said(seam.state) ? bare(seam.state) : "",
    said(seam.carries) ? `carrying ${bare(seam.carries)}` : "",
  ]
    .filter((p) => p !== "")
    .join(", ");
  if (kind === "" && tail === "") return "";
  return sentence(tail === "" ? head : head === "" ? tail : `${head} — ${tail}`);
}

/** Keys of a scene or a sound that hold no text for the model: seconds, quoted words, reasons. */
const NOT_SENT: ReadonlySet<string> = new Set(["at", "on", "serves", "why", "seconds"]);

/** Every text in a value. */
function textsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(textsOf) : [];
}

/** A value of the script with `change` made to every text of it that the model may be given. */
function eachText<T>(value: T, where: string, change: (text: string, from: string) => string): T {
  if (typeof value === "string") return change(value, where) as T;
  if (Array.isArray(value))
    return value.map((one, n) => eachText(one as unknown, `${where}[${n}]`, change)) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, one]) => [
      key,
      NOT_SENT.has(key) ? one : eachText(one as unknown, `${where}.${key}`, change),
    ]),
  ) as T;
}

/** One thing heard in a shot: its second in the piece, its line for the sheet, and how the paragraph says it. */
interface Heard {
  second: number;
  what: "sound" | "line";
  line: Line;
  text: string;
  /** Said of a spoken line, so it stands after it. */
  after?: true;
  /** It has a second of its own, which its sentence says (D-99, D-101). */
  own?: true;
}

/** What a shot says of a cut, for the line that opens with it. */
interface Cut {
  from: string;
  texts: string[];
}

/** A shot whose line is made but for the cut it opens with. */
interface Drafted {
  shot: Omit<ModelShot, "parts">;
  /** How it is cut to and how it is left, in the script's words. */
  entry: string | null | undefined;
  exit: string | null | undefined;
  /** The ways into it and out of it that it says itself. */
  into: Cut[];
  out: Cut[];
  /** What is heard over its first and its last cut. */
  intoSound: PromptPart[];
  outSound: PromptPart[];
  /** The framing and the move, one clause each. */
  frame: { from: string; text: string } | null;
  rest: PromptPart[];
}

/** A negative as the script has it: what the record prints, and its two texts. */
export interface GivenNegative extends PromptPart {
  plain: string;
  except?: string | undefined;
}

/**
 * Put the script's fields in the model prompt's order (D-82, D-95). `look`,
 * `cards` and `negatives` are the lines the full record holds for those
 * sections; the repeats are looked for in them, as the script has them,
 * whatever the template says of a text.
 *
 * A field is left out only when the same words already stand in the same
 * role over the same time (D-84), and always the whole field, never a
 * sentence of it: the sentences around it may lean on it. The cases are
 * written out one by one below, each with `leave`; everything else that
 * reads alike is a pointer on the sheet (`near_repeats`).
 */
export function buildModelPrompt(input: {
  script: Script;
  piece: PieceSection;
  total: number;
  digits: number;
  placed: readonly PlacedScene[];
  spoken: readonly SpokenItem[];
  look: readonly Line[];
  cards: readonly PromptPart[];
  /** The same cards whole, for the one sentence each gets. */
  subjects: readonly { from: string; card: VideoCard }[];
  negatives: readonly GivenNegative[];
  /** A scene's text on screen, without the reviewer's marker. */
  onScreen: (scene: ScriptScene) => string;
}): {
  model: ModelPrompt;
  /** For the person and the agent: a scene's name nobody can resolve. */
  warnings: string[];
  /** For the agent alone: what goes against the target's format (D-95). */
  notes: string[];
} {
  const { digits } = input;
  // The scenes the fields name become shots first, in the text as it was
  // written (D-87): a capital, a shortened field or a comparison that came
  // before it could make one id another. What is kept word for word, what
  // is quoted and what the model is not given stay as they are.
  // Nor is a name a reference where the piece shows or says the same words
  // as text, a slate that reads "Scene 1" (D-88).
  const scenes = sceneReader(
    input.script.scenes.map((scene) => scene.id),
    {
      shown: [
        ...input.script.scenes.flatMap((scene) => textsOf([scene.on_screen, scene.voiceover])),
        ...input.script.scenes.flatMap((scene) => textsOf(linesIn(input.script, scene))),
        ...textsOf(input.piece.dialogue_lock),
      ],
      fields: textsOf([input.script, input.piece, input.look, input.cards, input.negatives]),
    },
  );
  const unresolved = new Set<string>();
  const named = (text: string, from: string): string => {
    const { text: made, told } = scenes.read(text, from);
    for (const one of told) unresolved.add(one);
    return made;
  };
  const namedLine = <T extends Line | PromptPart>(line: T): T => {
    if (!line.whole) return { ...line, text: named(line.text, line.from) };
    for (const one of scenes.kept(line.text, line.from)) unresolved.add(one);
    return line;
  };
  const script: Script = {
    ...input.script,
    ...(input.script.sound ? { sound: eachText(input.script.sound, "sound", named) } : {}),
    ...(input.script.seams
      ? {
          seams: input.script.seams.map((seam, n) => ({
            ...seam,
            kind: eachText(seam.kind, `seams[${n}].kind`, named),
            carries: eachText(seam.carries, `seams[${n}].carries`, named),
            state: eachText(seam.state, `seams[${n}].state`, named),
            sound: eachText(seam.sound, `seams[${n}].sound`, named),
          })),
        }
      : {}),
    scenes: input.script.scenes.map((scene) => {
      const of = <K extends keyof ScriptScene>(key: K): Pick<ScriptScene, K> | object =>
        scene[key] === undefined
          ? {}
          : { [key]: eachText(scene[key], `scenes.${scene.id}.${key}`, named) };
      return {
        ...scene,
        ...of("picture"),
        ...of("camera"),
        ...of("sound"),
        ...of("state"),
        ...of("beats"),
      };
    }),
  };
  const piece: PieceSection = {
    ...input.piece,
    ...(said(input.piece.performance)
      ? { performance: named(input.piece.performance, "piece.performance") }
      : {}),
    ...(said(input.piece.sound) ? { sound: named(input.piece.sound, "piece.sound") } : {}),
  };
  const placed = input.placed.map((here) => ({
    ...here,
    scene: script.scenes[input.script.scenes.indexOf(here.scene)] ?? here.scene,
  }));
  // Seconds that differ only by arithmetic are one second wherever they are
  // compared, ordered or written (D-81).
  const one = asOneSecond([
    ...placed.flatMap((p) => [p.start, p.end, ...p.beats.flatMap((b) => b.at)]),
    ...input.spoken.flatMap((item) => (item.at === null ? [] : [item.at])),
    ...placed.flatMap((p) =>
      (soundIn(p.scene)?.cues ?? []).flatMap((cue) =>
        typeof cue.at === "number" ? [p.start + cue.at] : [],
      ),
    ),
  ]);
  const sec = (n: number): string => fmtSeconds(one(n), digits);
  /** The seconds bungo writes into a segment itself, as written. */
  const stamps = new Set<string>();
  const faces = expressionReader(input.subjects.map(({ card }) => card));
  const unread = new Map<string, Set<string>>();
  /** A field's text as a sentence of the paragraph it stands in. */
  const told = (from: string, text: string, before = ""): PromptPart => {
    // A name that is a common word ("笑") is looked for only where a face acts.
    const acts = /(?:performance|\.state\.(?:start|end))$/u.test(from);
    const read = faces.read(text, { acts });
    for (const name of faces.left(read, acts))
      unread.set(name, (unread.get(name) ?? new Set()).add(from));
    return { from, text: stop(`${before}${prose(read)}`) };
  };
  const notSent: NotSent[] = [];
  const notes: string[] = [];
  const leftOut: LeftOut[] = [];
  const leave = (from: string, text: string, saidIn: string): void => {
    leftOut.push({ from, text: text.trim(), said_in: saidIn });
  };
  const units: RepeatUnit[] = [];
  const note = (
    where: string,
    line: Line,
    scope: RepeatUnit["scope"],
    move?: string | null,
  ): void => {
    units.push({
      from: line.from,
      where,
      text: line.text,
      scope,
      ...(said(move) ? { move } : {}),
    });
  };

  // What holds for the whole piece: one field equal to another is said once
  // only where both are the look itself. The space, the light and the hands
  // each say what their own words are about ("Screen left"), so the same
  // words under two of them are two rules (D-85).
  const look: Line[] = [];
  for (const line of input.look.map(namedLine)) {
    const twin = look.find((l) => l.lead === line.lead && same(l.text, line.text));
    if (twin) leave(line.from, line.text, twin.from);
    else look.push(line);
  }
  for (const line of look) note("Art direction", line, { kind: "piece" });
  const cards = input.cards.map((p): PromptPart => namedLine({ ...p, whole: true }));
  for (const card of cards) note("Characters and props", card, { kind: "card" });

  const shared = sharedCamera(script);
  const beds = script.scenes.map((scene) => soundIn(scene)?.bed);
  const musics = script.scenes.map((scene) => soundIn(scene)?.music);
  const inEvery = (texts: readonly (string | null | undefined)[]): string | null =>
    texts.length > 1 && texts.every((text) => same(text, texts[0])) ? (texts[0] ?? null) : null;
  const sharedBed = inEvery(beds);
  const sharedMusic = inEvery(musics);
  const forShots: Line[] = [];
  if (shared)
    forShots.push({
      from: "scenes[*].camera",
      text: cameraWords(shared),
    });
  if (said(piece.performance))
    forShots.push({
      from: "piece.performance",
      text: piece.performance,
    });
  // The sound of the whole piece. A bed is the same thing said twice when
  // the piece's sound, or its bed, is in the same words; music never is one.
  const audio: Line[] = [];
  if (said(piece.sound)) audio.push({ from: "piece.sound", text: piece.sound });
  for (const [from, text, twins] of [
    ["sound.bed", script.sound?.bed, ["piece.sound"]],
    ["scenes[*].sound.bed", sharedBed, ["piece.sound", "sound.bed"]],
    ["sound.music", script.sound?.music, []],
    ["scenes[*].sound.music", sharedMusic, ["sound.music"]],
  ] as const) {
    if (!said(text)) continue;
    const twin = audio.find(
      (l) => (twins as readonly string[]).includes(l.from) && same(l.text, text),
    );
    if (twin) leave(from, text, twin.from);
    else audio.push({ from, text });
  }
  // The rules on what is spoken, as the repeats are looked for in them; the
  // prompt says them in the one sentence the audio ends with (`spokenRule`).
  const lock = piece.dialogue_lock;
  const rules: Line[] = [];
  if (lock?.no_narration)
    rules.push({ from: "piece.dialogue_lock.no_narration", text: "No narration.", whole: true });
  if (input.spoken.length === 0)
    rules.push({ from: "scenes", text: "No spoken words.", whole: true });
  else if (lock)
    rules.push({
      from: "piece.dialogue_lock",
      text: "Only the lines given in the shots are spoken, word for word; nothing else is said.",
      whole: true,
    });
  const throughout = forShots;
  const heardThroughout = [...audio, ...rules];
  for (const line of throughout) note("Shots, for every shot", line, { kind: "piece" });
  for (const line of heardThroughout) note("Audio", line, { kind: "piece" });

  const ordered = spokenOrder(input.spoken);
  const drafted = placed.map((here, k): Drafted => {
    const { scene, start, end, beats } = here;
    const from = (field: string): string => `scenes.${scene.id}.${field}`;
    const sceneBeats = beatsIn(script, scene);
    const title = `Shot ${k + 1}`;
    // `when`: the second of an event, or null when it has none of its own.
    const inShot = (what: string, line: Line, move?: string, when?: number | null): Line => {
      const event = when === undefined ? {} : { event: when === null ? null : one(when) };
      // A sound or a line at a second of its own is found by it (D-86).
      const second =
        typeof when === "number" && (what === "sound" || what === "line")
          ? ` at ${sec(when)} s`
          : "";
      note(
        `${title}${second}, ${what}`,
        line,
        { kind: "shot", shot: k, field: what, ...event },
        move,
      );
      return line;
    };
    const inBeat = (b: number, what: string, line: Line, move?: string, when?: number): Line => {
      const at = beats[b]?.at[0] ?? start;
      const event = when === undefined ? {} : { event: one(when) };
      const where = `${title}${
        when !== undefined && sec(when) !== sec(at)
          ? ` at ${sec(when)} s`
          : b === 0
            ? ""
            : ` from ${sec(at)} s`
      }, ${what}${b === 0 && what === "camera" ? " of its first beat" : ""}`;
      note(
        where,
        line,
        {
          kind: "beat",
          shot: k,
          beat: b,
          field: what,
          ...event,
          span: [one(at), one(beats[b]?.at[1] ?? end)],
        },
        move,
      );
      return line;
    };
    /** The beat a second falls in: the last one that has started, seconds within 1e-12 one second (D-81). */
    const beatAt = (second: number): number =>
      Math.max(
        beats.findLastIndex((b) => one(b.at[0]) <= one(second)),
        0,
      );

    // The camera of the shot, and of each beat.
    const camera: SceneCamera | null = scene.camera ? { ...scene.camera } : null;
    if (camera && shared) blank(camera, shared);
    const moves = beats.flatMap(({ index }) => {
      const text = sceneBeats[index]?.camera;
      if (!said(text)) return [];
      const through = sceneBeats[index]?.camera_through;
      const last = through === "end" ? beats.length - 1 : (through ?? index);
      // `move`: the beat's own words; `text` gets the reason of a shot's move that goes with it.
      return [{ index, last, text, move: text }];
    });
    const copies = moves.filter((m) => same(camera?.camera_move, m.text));
    const [copy] = copies;
    let cameras = moves;
    // One move given for the shot and on one beat is the same thing at the
    // same time in two cases only: the beat's runs the whole shot, or every
    // other second of the shot has a camera of its own. In any other case
    // both stay: the shot's move holds where the beat's does not, and the
    // beat says when.
    if (camera && copy && copies.length === 1) {
      const others = moves.filter((m) => m !== copy);
      const runs = (m: (typeof moves)[number], b: number): boolean => b >= m.index && b <= m.last;
      const outside = beats.map((_, b) => b).filter((b) => !runs(copy, b));
      if (outside.length === 0 && others.length === 0) {
        leave(from(`beats[${copy.index}].camera`), copy.text, from("camera"));
        cameras = [];
      } else if (outside.length > 0 && outside.every((b) => others.some((m) => runs(m, b)))) {
        leave(from("camera.camera_move"), camera.camera_move, from(`beats[${copy.index}].camera`));
        // What the move follows goes with it.
        const text = said(camera.motivation)
          ? `${inner(copy.text)} — ${inner(camera.motivation)}`
          : copy.text;
        cameras = moves.map((m) => (m === copy ? { ...copy, text } : m));
        camera.camera_move = "";
        camera.motivation = "";
      }
    }

    // What is heard, each at its second; what has none of its own stands
    // with the shot, or in its only beat.
    const heard: Heard[][] = beats.map(() => []);
    const loose: Heard[] = [];
    const spoken = ordered.filter((item) => item.scene === k);
    const secondOf = (item: SpokenItem): number | null =>
      // A line is shown inside the scene that speaks it (D-73).
      item.at === null ? null : Math.min(Math.max(item.at, start), end);
    const onlyBeat = beats.length === 1;
    const atStart = (second: number | null): boolean =>
      second !== null && sec(second) === sec(start);
    // Lines keep the one spoken order (D-81). A line with no second of its
    // own is given before the beats, so a line spoken as the shot starts
    // that comes before it is given there too, with its second in words.
    const lastLoose = spoken.findLastIndex((item) => secondOf(item) === null);
    const lifted = new Set(
      onlyBeat ? [] : spoken.filter((item, n) => n < lastLoose && atStart(secondOf(item))),
    );
    const put = (second: number | null, one: Omit<Heard, "second">): void => {
      if (second !== null) heard[beatAt(second)]?.push({ second, own: true, ...one });
      else if (onlyBeat) heard[0]?.push({ second: start, ...one });
      // The paragraph tells things in their order: what has no second says so.
      else loose.push({ second: start, ...one, text: `這一段裡，${one.text}` });
    };
    const sound = soundIn(scene);
    for (const [c, cue] of (sound?.cues ?? []).entries()) {
      const line = { from: from(`sound.cues[${c}]`), text: cue.sound };
      const text = told(line.from, cue.sound).text;
      if (typeof cue.at === "number") {
        put(start + cue.at, { what: "sound", line, text });
        continue;
      }
      // A cue on quoted words stands with the line that says them, found as
      // the check finds it; under a shot book only narration is quoted
      // (D-52). Words said at more than one second name no one second: the
      // cue then stands with the shot, and says its words (D-84).
      const on = cue.on ?? "";
      const quoted = spoken.filter(
        (item) =>
          (script.schema !== "bungo-script/v2" || item.kind === "narration") &&
          quotedInMaterial(item.line, on),
      );
      const seconds = [...new Set(quoted.map((i) => (lifted.has(i) ? null : secondOf(i))))];
      const apart = new Set(seconds.map((n) => (n === null ? "" : sec(n)))).size > 1;
      // Right after the one line it is on, "this line" is that line; else its words are given.
      const second = seconds[0] ?? null;
      const alone =
        quoted.length === 1 &&
        sameLine(quoted[0]?.line ?? "", on) &&
        spoken.filter((item) => secondOf(item) === second).length === 1;
      put(apart ? null : second, {
        what: "sound",
        line,
        text: `${alone && second !== null ? "說這句時" : `說到"${onePlainLine(on)}"時`}，${text}`,
        after: true,
      });
    }
    for (const { index } of beats) {
      const text = sceneBeats[index]?.sound;
      const at = beats[index]?.at[0] ?? start;
      if (said(text))
        heard[index]?.push({
          second: at,
          what: "sound",
          line: { from: from(`beats[${index}].sound`), text },
          text: told(from(`beats[${index}].sound`), text).text,
        });
    }
    for (const item of spoken) {
      const line: Line = {
        from: item.kind === "narration" ? from("voiceover") : from(`dialogue[${item.entry ?? 0}]`),
        text: `"${item.line}"`,
        whole: true,
      };
      const who = item.kind === "narration" ? "旁白" : prose(item.speaker ?? "");
      // Its own words, as written: only a line break in them is a space here.
      const words = item.line.trim().replace(/\s*[\r\n]+\s*/g, " ");
      const text = `${who}說："${words}"${/[.!?…。！？]["'”’)\]」』]*$/u.test(words) ? "" : "。"}`;
      if (lifted.has(item))
        loose.push({ second: start, what: "line", line, text: `這一段一開始，${text}` });
      else put(secondOf(item), { what: "line", line, text });
    }

    // How the shot is entered and left, from its camera or the seams. The
    // cut is said once, by the line it opens (D-95): what the shot before
    // says of it goes there too.
    const into: Cut[] = [];
    const out: Cut[] = [];
    const way = (field: "transition_in" | "transition_out", lead: string): void => {
      const text = scene.camera?.[field];
      if (!said(text)) return;
      inShot(field === "transition_in" ? "entry" : "exit", {
        from: from(`camera.${field}`),
        text: sentence(handover(text, lead).text),
      });
      (field === "transition_in" ? into : out).push({
        from: from(`camera.${field}`),
        texts: [faces.read(text)],
      });
    };
    const before = placed[k - 1]?.scene;
    const entry = scene.camera?.transition_in;
    const exitBefore = before?.camera?.transition_out;
    const next = placed[k + 1]?.scene;
    const exit = scene.camera?.transition_out;
    const entryNext = next?.camera?.transition_in;
    // One cut is said once: by the shot that says more of it, else by the one it ends.
    if (before && saysCut(exitBefore, entry))
      leave(from("camera.transition_in"), entry ?? "", `scenes.${before.id}.camera.transition_out`);
    else way("transition_in", "starts with");
    if (next && !saysCut(exit, entryNext) && saysCut(entryNext, exit))
      leave(from("camera.transition_out"), exit ?? "", `scenes.${next.id}.camera.transition_in`);
    else way("transition_out", "ends with");
    const intoSound: PromptPart[] = [];
    const outSound: PromptPart[] = [];
    for (const [n, seam] of (script.seams ?? []).entries()) {
      const opens = seam.from === null && seam.to === scene.id;
      if (!opens && seam.from !== scene.id) continue;
      const words = seamWords(seam);
      if (words !== "") {
        inShot(opens ? "entry" : "exit", { from: `seams[${n}]`, text: words });
        (opens ? into : out).push({
          from: `seams[${n}]`,
          texts: seamTexts(seam).map((text) => faces.read(text)),
        });
      }
      if (said(seam.sound)) {
        const line = { from: `seams[${n}].sound`, text: seam.sound };
        inShot("sound", line, undefined, opens ? start : end);
        (opens ? intoSound : outSound).push(
          told(
            line.from,
            line.text,
            opens ? "一開始，" : seam.to === null ? "結尾時，" : "剪接的時候，",
          ),
        );
      }
    }

    // The paragraph (D-95), in one order: the framing with the move, what
    // the frame holds and how it starts, the beats, and how it ends.
    const opening: PromptPart[] = [];
    // With one beat, the picture and its action are the same seconds.
    const only = onlyBeat ? sceneBeats[0]?.action : undefined;
    if (only !== undefined && same(scene.picture, only))
      leave(from("picture"), scene.picture, from("beats[0].action"));
    else {
      inShot("picture", { from: from("picture"), text: scene.picture });
      opening.push(told(from("picture"), scene.picture));
    }
    const words = camera ? cameraWords({ ...camera, transition_in: "", transition_out: "" }) : "";
    if (words !== "") inShot("camera", { from: from("camera"), text: words }, camera?.camera_move);
    // Each move once in a shot, wherever the script says it.
    const { size, move } = camera ? framing(camera) : { size: null, move: null };
    const texts: CameraText[] = [
      // Each move is named once, at the moment its beat gives it.
      { from: from("camera.shot_size"), text: faces.read(size ?? ""), fixed: true },
      { from: from("camera.camera_move"), text: faces.read(move ?? "") },
      ...cameras.map((m) => ({
        from: from(`beats[${m.index}].camera`),
        text: beatCamera(faces.read(m.move)),
        beat: m.index,
      })),
    ];
    const once = eachMoveOnce(texts);
    for (const { from, text, at, words, late } of once.dropped) {
      notSent.push({ from, text, why: "move told twice" });
      const stays =
        words === undefined
          ? `It is told in ${at.join(" and ")}.${late ? " The moment this beat gave it is lost with it." : ""}`
          : `It is told at the moment of ${at.join(" and ")}, in the longer words of ${words}.${late ? " The moment this beat gave it is lost with it." : ""}`;
      notes.push(
        `${title} tells one camera move more than once: "${text}" (${from}) is left out of the model prompt, which names a move once. ${stays} If it is the same move, say it once, on the beat that makes it; if it is a second one, split the shot or give it another kind of move, in a new rewrite.`,
      );
    }
    for (const { from, text, moves } of once.again)
      notes.push(
        `${title} names ${moves.map((one) => `"${one}"`).join(" and ")} more than once, and "${text}" (${from}) stays, because it also names a move told nowhere else. Kling's format names a move once in a shot: say each one once, in a new rewrite.`,
      );
    const [sized = "", shotMove = "", ...ofBeats] = once.texts;
    /**
     * The seconds a beat or a move opens with (D-99, D-101): its own, whole
     * or not, from the piece's start. None for what runs the whole shot: the
     * line has just said those.
     */
    const stampOf = (a: number, b: number): string => {
      if (sec(a) === sec(start) && sec(b) === sec(end)) return "";
      const stamp = `${sec(a)}–${sec(b)} s，`;
      stamps.add(stamp);
      return stamp;
    };
    const beatMoves = new Map<number, PromptPart[]>();
    for (const [n, { index, last }] of cameras.entries()) {
      const text = ofBeats[n] ?? "";
      if (text === "") continue;
      // A move says the seconds it runs: from its beat to the end of the last one it runs
      // through. A camera held still has no moment, so none.
      const since = beats.find((b) => b.index === index)?.at[0] ?? start;
      const until = (beats.find((b) => b.index === last) ?? beats[last])?.at[1] ?? end;
      const stamp = holdsStill(text) ? "" : stampOf(since, until);
      beatMoves.set(index, [
        ...(beatMoves.get(index) ?? []),
        { from: from(`beats[${index}].camera`), text: stop(`${stamp}${text}`) },
      ]);
    }
    const settings = camera
      ? cameraSettings(camera).map((text) => ({ from: from("camera"), text: faces.read(text) }))
      : [];
    const onScreen = input.onScreen(scene);
    if (onScreen.trim() !== "") {
      inShot("text on screen", { from: from("on_screen"), text: onScreen, whole: true });
      const text = onePlainLine(onScreen);
      opening.push({
        from: from("on_screen"),
        text: stop(`畫面上有文字${/[「」]/u.test(text) ? `：${text}` : `「${text}」`}`),
        whole: true,
      });
    }
    if (said(sound?.bed) && sharedBed === null) {
      inShot("sound bed", { from: from("sound.bed"), text: sound.bed });
      opening.push(bedPart(told, from("sound.bed"), sound.bed));
    }
    if (said(sound?.music) && sharedMusic === null) {
      inShot("music", { from: from("sound.music"), text: sound.music });
      opening.push(musicPart(told, from("sound.music"), sound.music));
    }
    for (const { line, what, text } of loose) {
      inShot(what, line, undefined, null);
      opening.push({ from: line.from, text, ...(line.whole ? { whole: true as const } : {}) });
    }
    // A shot that starts as the one before it ended says so once: the cut is one moment.
    const state = stateIn(script, scene);
    const endedAs = before ? stateIn(script, before)?.end : undefined;
    if (same(state?.start, endedAs))
      leave(from("state.start"), state?.start ?? "", `scenes.${before?.id ?? ""}.state.end`);
    else if (said(state?.start)) {
      const line = { from: from("state.start"), text: state.start };
      inShot("state as it starts", line, undefined, start);
      opening.push(told(line.from, line.text));
    }

    /** The parts that are a beat's moves: each is told at its beat's own moment. */
    const moveParts = new Set<PromptPart>();
    const beatParts = beats.map(({ at, index }, b): PromptPart[] => {
      const beat = sceneBeats[index];
      const parts: PromptPart[] = [];
      const action = beat?.action ?? "";
      inBeat(b, "action", { from: from(`beats[${index}].action`), text: action });
      for (const m of cameras.filter((m) => m.index === index))
        inBeat(
          b,
          "camera",
          { from: from(`beats[${index}].camera`), text: sentence(m.text) },
          m.text,
        );
      // The first beat's move opens the shot. A later one follows the action
      // that starts it (D-101): "拍下按鈕" is told before the rise it sets off.
      // Only an action that tells the time by the move ("推近後，他轉身") has it first.
      const moves = b > 0 ? (beatMoves.get(index) ?? []) : [];
      for (const move of moves) moveParts.add(move);
      const ahead = moves.some((move) => tellsTimeByMove(action, move.text));
      // The beat says its seconds (D-99, D-101); the one the script marks says its whole second (D-95).
      const opens =
        beat?.keyframe === true && b > 0
          ? `第 ${Math.round(one(at[0]))} 秒，`
          : stampOf(at[0], at[1]);
      const acted = told(from(`beats[${index}].action`), action);
      if (ahead) {
        // The move's own seconds start with the beat: said once, by the move.
        const [first, ...others] = moves;
        const marked =
          first && beat?.keyframe === true
            ? { ...first, text: `${opens}${first.text.replace(/^\S+ s，/u, "")}` }
            : first;
        if (marked && marked !== first) {
          moveParts.delete(first as PromptPart);
          moveParts.add(marked);
        }
        parts.push(...(marked ? [marked] : []), ...others, acted);
      } else parts.push({ ...acted, text: `${opens}${acted.text}` }, ...moves);
      if (said(beat?.performance)) {
        const line = { from: from(`beats[${index}].performance`), text: beat.performance };
        inBeat(b, "performance", line);
        parts.push(told(line.from, line.text));
      }
      // In the order they are heard; a sound on a line's words stands after the line.
      const inOrder = [...(heard[b] ?? [])].sort((x, y) => one(x.second) - one(y.second));
      for (const item of inOrder) inBeat(b, item.what, item.line, undefined, item.second);
      const rank = (item: Heard): number => (item.after ? 2 : item.what === "line" ? 1 : 0);
      const asTold = inOrder.sort((x, y) => one(x.second) - one(y.second) || rank(x) - rank(y));
      // A line says the second it is said at, and a cue inside its beat its own,
      // whole or not, once for all that is heard at it (D-99, D-101). A sound
      // from the beat's start has the beat's seconds.
      let stamped: number | null = null;
      for (const item of asTold) {
        const second = one(item.second);
        const own =
          item.own === true &&
          !item.after &&
          second !== stamped &&
          (item.what === "line" || second !== one(at[0]));
        if (own) stamped = second;
        const stamp = own ? `${sec(item.second)} s，` : "";
        if (own) stamps.add(stamp);
        parts.push({
          from: item.line.from,
          text: `${stamp}${item.text}`,
          ...(item.line.whole ? { whole: true as const } : {}),
        });
      }
      return parts;
    });

    const after: PromptPart[] = [];
    if (said(state?.end)) {
      const line = { from: from("state.end"), text: state.end };
      inShot("state as it ends", line, undefined, end);
      after.push(told(line.from, line.text, /^最[後后]/u.test(line.text.trim()) ? "" : "最後，"));
    }
    // Each move is named where it is told; a clause that only tells the time by one is put there (D-98).
    const toldAt = new Map(
      [...once.told].map(([verb, n]): [string, number] => [
        verb,
        n < 2 ? n - 2 : (cameras[n - 2]?.index ?? 0),
      ]),
    );
    const told0 = beatMoves.get(0) ?? [];
    const timed: { part: PromptPart; at: number; camera?: boolean }[] = [
      ...told0.map((part) => ({ part, at: 0 })),
      ...settings.map((part) => ({ part, at: 0.5, camera: true })),
      ...opening.map((part) => ({ part, at: 0.6 })),
      ...beatParts.flatMap((parts, b) =>
        parts.map((part) => ({ part, at: moveParts.has(part) ? b : b + 0.7 })),
      ),
      ...after.map((part) => ({ part, at: beats.length + 0.7 })),
    ];
    const plainly = withoutAnchors(
      [
        { text: sized, at: -2, camera: true, stays: true },
        { text: shotMove, at: -1, camera: true },
        ...timed.map(({ part, at, camera: own }) => ({
          text: part.whole ? "" : part.text,
          at,
          ...(own ? { camera: true } : {}),
        })),
      ],
      toldAt,
    );
    const [framed = "", moved = "", ...plain] = plainly.texts;
    const clauses = [framed, moved].filter((text) => text !== "");
    const behind = (since: number, until: number): PromptPart[] =>
      plainly.moved
        .filter((one) => one.at >= since && one.at < until)
        .map((one) => ({
          from: timed[one.of - 2]?.part.from ?? from("camera"),
          text: stop(one.text),
        }));
    const rest = timed.flatMap(({ part, at }, n): PromptPart[] => {
      const text = part.whole ? part.text : (plain[n] ?? part.text);
      const own = text === "" ? [] : [{ ...part, text }];
      // Right behind the move, at its beat's own moment.
      const last = Number.isInteger(at) && timed[n + 1]?.at !== at;
      return last ? [...own, ...behind(at, at + 1)] : own;
    });
    return {
      shot: {
        // The sheet's name for it; the model is given the seconds.
        title: `${title} (${sec(start)}–${sec(end)} s)`,
        scene: scene.id,
        seconds: [start, end],
        lead: `${Math.round(start)}–${Math.round(end)} s：`,
      },
      entry: scene.camera?.transition_in,
      exit: scene.camera?.transition_out,
      into,
      out,
      intoSound,
      outSound,
      frame:
        clauses.length > 0
          ? { from: from("camera"), text: clauses.join(/[。.]$/u.test(framed) ? "" : "，") }
          : null,
      rest: [...behind(-2, 0), ...rest],
    };
  });

  // Each shot opens with its cut, from everything both its shots say of it.
  const joins: string[][] = [];
  const unsaidCuts: string[] = [];
  const shots = drafted.map(
    ({ shot, entry, into, intoSound, outSound, out, frame, rest }, k): ModelShot => {
      const last = drafted[k - 1];
      const cuts = [...(last?.out ?? []), ...into];
      const ofSeams = cuts
        .filter((one) => one.from.startsWith("seams["))
        .flatMap((one) => one.texts);
      const { unsaid, ...cut } = cutInto({
        entry: said(entry) ? faces.read(entry) : null,
        exit: said(last?.exit) ? faces.read(last.exit) : null,
        exitSaysAll: saysCut(last?.exit, entry),
        seams: ofSeams,
      });
      if (unsaid !== null && last) {
        const field = `scenes.${last.shot.scene}.camera.transition_out`;
        notSent.push({ from: field, text: unsaid, why: "the next shot says how it is cut to" });
        unsaidCuts.push(field);
      }
      // Two shots that say nothing of it are joined by a plain cut.
      const way = k > 0 && cut.text === "" ? { text: "硬切", kinds: ["硬切"] } : cut;
      if (k > 0) joins.push(way.kinds);
      const bare = way.text !== "" && way.text === way.kinds.join("，");
      const from = cuts[0]?.from ?? `scenes.${shot.scene}`;
      const opens: PromptPart[] =
        way.text === ""
          ? frame
            ? [{ from: frame.from, text: stop(frame.text) }]
            : []
          : bare && frame
            ? [{ from: frame.from, text: stop(`${way.text}，${frame.text}`) }]
            : [
                { from, text: stop(way.text) },
                ...(frame ? [{ from: frame.from, text: stop(frame.text) }] : []),
              ];
      const ends = k === drafted.length - 1 ? handoverProse(out.flatMap((one) => one.texts)) : null;
      return {
        ...shot,
        parts: [
          ...opens,
          ...(last?.outSound ?? []),
          ...intoSound,
          ...rest,
          ...(ends !== null && ends.text !== ""
            ? [{ from: out[0]?.from ?? shot.scene, text: stop(`結尾${ends.text}`) }]
            : []),
          ...(k === drafted.length - 1 ? outSound : []),
        ],
      };
    },
  );

  if (unsaidCuts.length > 0)
    notes.push(
      `A segment opens with its own way in only, so what the shot before says of its way out is left out of the model prompt where both are given: ${unsaidCuts.join(", ")} (\`model.not_sent\` has the words). If something has to be seen before the cut, tell it in the last beat's action, in a new rewrite.`,
    );

  // The negatives, the person's standing ones first: each text once. A ban
  // is left out only where the piece's art direction or sound is that ban and
  // nothing else: beside other words ("From shot 4 to the end: / No music.", "A hum.
  // No music.") it may hold for less than the piece, so it stays, and the
  // place is listed for the final pass (D-88).
  const everywhere = [...look, ...throughout, ...heardThroughout];
  const negatives: (Line & { given: GivenNegative })[] = [];
  const alsoThere: NearRepeat[] = [];
  for (const given of input.negatives) {
    // On one line, as it is written below: a ban wrapped in its field is that ban (D-90).
    // What a quote in it holds stays as it is, its lines too (D-94).
    const text = onOneLine(inner(named(given.text, given.from)));
    const line = { from: given.from, text, given };
    const ban = FORBIDS.test(line.text);
    const twin =
      negatives.find((l) => same(l.text, line.text) || sameBan(l.text, line.text)) ??
      everywhere.find((l) => holdsBan(l, line.text) && sameBan(l.text, line.text));
    if (ban && !twin)
      for (const said of everywhere) {
        const sentence = sentenceWith(said.text, line.text);
        if (sentence === null) continue;
        alsoThere.push({
          from: said.from,
          where: units.find((unit) => unit.from === said.from)?.where ?? said.from,
          text: onOneLine(sentence),
          again: [{ from: line.from, where: "Negatives", text: line.text, same_words: false }],
        });
      }
    if (twin) leave(given.from, given.text, twin.from);
    else negatives.push(line);
  }
  for (const line of negatives) note("Negatives", line, { kind: "negative" });

  // [Overall Settings]: the length and the shots, the look, what every
  // shot's camera shares and the tone it is all played in; who and what is
  // in it; and what stays the same in every shot.
  const total = Math.round(input.total);
  const kinds = [...new Set(joins.flat())];
  const alike = kinds.length === 1 && joins.every((one) => one.length === 1);
  const how =
    shots.length === 1
      ? "，一鏡到底，中間不剪接"
      : alike
        ? /一鏡到底/u.test(kinds[0] ?? "")
          ? "，鏡頭之間不剪接，一鏡到底"
          : `，鏡頭之間${kinds[0]}`
        : "，鏡頭之間怎麼接寫在每一段開頭";
  const opening = `${total} 秒，${aspectOf(look.map((line) => line.text))}，${shots.length} 個鏡頭${how}。`;
  const plain = (line: Line): PromptPart =>
    line.whole
      ? { from: line.from, text: stop(onePlainLine(line.text)), whole: true }
      : told(line.from, line.text);
  const keeps = look.filter((line) => line.from.startsWith("piece.continuity."));
  // How the narrator sounds is sound, wherever the script says it (D-98); the person's anchor is never touched.
  const narrated = input.spoken.some((item) => item.kind === "narration");
  const voices: PromptPart[] = [];
  const unvoiced = (part: PromptPart): PromptPart[] => {
    if (!narrated || part.whole) return [part];
    const all = sentencesOf(part.text);
    const own = all.filter((one) => namesNarrator(one) && saysVoice(one));
    if (own.length === 0) return [part];
    voices.push({ ...part, text: joined(own) });
    const text = joined(all.filter((one) => !own.includes(one)));
    return text === "" ? [] : [{ ...part, text }];
  };
  const isNarrators = (card: VideoCard): boolean => narrated && namesNarrator(card.names);
  const subjects = input.subjects.map(({ from, card }) => {
    // A card may name its own expression ("平常都是「決意」的臉"), which nothing else explains (D-96).
    const text = faces.read(card.text, { own: card });
    for (const name of faces.left(text, true))
      unread.set(name, (unread.get(name) ?? new Set()).add(from));
    return { from, card: { ...card, text } };
  });
  const settings: ModelLine[] = [
    {
      lead: "",
      parts: [
        { from: "piece.total_seconds", text: opening, whole: true },
        ...look
          .filter((line) => !keeps.includes(line))
          .map(plain)
          .flatMap(unvoiced),
        ...(shared
          ? cameraSettings(shared).map((text) => ({
              from: "scenes[*].camera",
              text: faces.read(text),
            }))
          : []),
        ...(said(piece.performance) ? unvoiced(told("piece.performance", piece.performance)) : []),
      ],
    },
    { lead: "", parts: subjectParts(subjects.filter(({ card }) => !isNarrators(card))) },
    { lead: "全片一致：", parts: keeps.map(plain) },
  ];
  voices.push(
    ...subjects
      .filter(({ card }) => isNarrators(card))
      .map(({ from, card }) => ({
        from,
        text: stop(`${open(card.names)}，${prose(card.text)}`),
        whole: true as const,
      })),
  );
  // Who speaks and is nowhere given a voice: the model would choose one.
  const speakers = [
    ...(narrated ? ["旁白"] : []),
    ...new Set(
      input.spoken.flatMap((item) =>
        item.kind !== "narration" && said(item.speaker) ? [item.speaker.trim()] : [],
      ),
    ),
  ];
  const voiced = (who: string): boolean =>
    who === "旁白" && narrated
      ? voices.some(({ text }) => saysVoice(text)) ||
        [...look, ...audio].some(({ text }) =>
          sentencesOf(text).some((one) => /旁白|narrat/iu.test(one) && saysVoice(one)),
        )
      : subjects.some(
          ({ card }) =>
            card.names.toLowerCase().includes(who.toLowerCase()) && saysVoice(card.text),
        ) || audio.some(({ text }) => text.includes(who) && saysVoice(text));
  const mute = speakers.filter((who) => !voiced(who));
  if (mute.length > 0)
    notes.push(
      `The model prompt does not say how ${mute.map((who) => `"${who}"`).join(", ")} ${mute.length > 1 ? "sound" : "sounds"}. Give a character's voice on their card, and the narrator's in piece.sound (旁白是低沉的男聲，語速慢。), in a new rewrite.`,
    );
  // A gag is played straight, and only the piece's performance can say so for every shot.
  const tone = said(piece.performance)
    ? sentencesOf(piece.performance).filter((one) => !namesNarrator(one))
    : [];
  if (piece.punchline && !tone.some(saysStraightFace))
    notes.push(
      "The piece has a punchline, and piece.performance does not say how straight it is played. For comedy or satire write it there for the whole piece: the characters act with total seriousness, nobody is surprised by the spectacle, and after the turn every movement becomes small. Do so in a new rewrite.",
    );
  // [Audio]: the sound of the whole piece, how the narrator sounds, then the one rule on what is spoken.
  const heardAll = audio.map((line) =>
    line.from.endsWith("bed")
      ? bedPart(told, line.from, line.text)
      : line.from.endsWith("music")
        ? musicPart(told, line.from, line.text)
        : told(line.from, line.text),
  );
  // Music is a field of its own, or words in the piece's sound, a shot's or a beat's.
  const heard = soundTexts(script, piece).map(({ from, text }) => ({
    from,
    ...(from.endsWith(".music") ? musicField(text) : musicSaid(text)),
  }));
  // Every shot says for itself that it has none.
  const silent = script.scenes.every((scene) =>
    heard.some(
      ({ from, none }) =>
        none && from.startsWith(`scenes.${scene.id}.sound.`) && !/cues/u.test(from),
    ),
  );
  const last = lastLine({
    negatives: input.negatives.map((given) => ({
      ...given,
      // On one line, as it is compared above: a wrapped "no music" is that ban (D-90).
      plain: onOneLine(named(given.plain, given.from)),
      kept: negatives.some((line) => line.given === given),
    })),
    heard,
    silent,
    look: look.map((line) => line.text).join("\n"),
    narrated: input.spoken.some((item) => item.kind === "narration"),
  });
  notSent.push(...last.notSent);
  notes.push(...last.notes);
  for (const one of last.same) leave(one.from, one.text, one.said_in);
  for (const [name, places] of unread)
    notes.push(
      `The model prompt says "${name}", a name only a card explains (${[...places].join(", ")}), and the model is not given the names. Write what the face does there, in a new rewrite.`,
    );

  const sections: ModelSection[] = [
    {
      key: "settings",
      title: "[Overall Settings]",
      lines: settings.filter((line) => line.parts.length > 0),
    },
    { key: "events", title: "[Sequence of Events]", lines: [], shots },
    {
      key: "audio",
      title: "[Audio]",
      lines: [{ lead: "", parts: [...heardAll, ...voices, spokenRule(input.spoken)] }],
    },
    { key: "negative", title: "", lines: [{ lead: "", parts: last.parts }] },
  ];
  const repeats = nearRepeats(units, sameKey);
  const model: ModelPrompt = withoutMarks({
    opening,
    sections,
    left_out: leftOut,
    not_sent: notSent,
    near_repeats: [
      ...repeats,
      ...alsoThere.filter(
        (ban) =>
          !repeats.some(
            (n) =>
              [n.from, ...n.again.map((a) => a.from)].includes(ban.from) &&
              n.again.some((a) => a.from === ban.again[0]?.from),
          ),
      ),
    ],
  });
  const anchors = look.flatMap((line) => (line.whole ? [onePlainLine(line.text)] : []));
  notes.push(
    ...formatNotes(
      modelLines(model).map(({ lead, parts }) => ({
        lead,
        text: joined(parts.map((p) => p.text)),
      })),
      anchors,
      [...stamps],
    ),
  );
  return { model, warnings: [...unresolved], notes };
}

/** How a field's text is made a sentence of the prompt. */
type ToldAs = (from: string, text: string, before?: string) => PromptPart;

/** A sound bed as a sentence; the word for it only where the text does not say it. */
const bedPart = (told: ToldAs, from: string, text: string): PromptPart =>
  told(from, text, /環境|环境|背景/u.test(text.slice(0, 6)) ? "" : "環境音是");

/** The music as a sentence; one that already speaks of music, or says there is none, stands as it is. */
const musicPart = (told: ToldAs, from: string, text: string): PromptPart => {
  const { none, unsure, bare } = musicField(text);
  // "無" is an answer to the field, and no sentence of a prompt (D-97).
  if (bare) return told(from, /^scenes\.(?!\[)/u.test(from) ? "這一段沒有配樂" : "沒有配樂");
  return told(from, text, none || unsure || /[配音][樂乐]/u.test(text) ? "" : "音樂是");
};

/** Every text of the script that says what is heard, with its field. */
function soundTexts(script: Script, piece: PieceSection): { from: string; text: string }[] {
  const of = (from: string, text: string | null | undefined): { from: string; text: string }[] =>
    said(text) ? [{ from, text }] : [];
  return [
    ...of("piece.sound", piece.sound),
    ...of("sound.bed", script.sound?.bed),
    ...of("sound.music", script.sound?.music),
    ...script.scenes.flatMap((scene) => {
      const sound = soundIn(scene);
      const at = `scenes.${scene.id}`;
      return [
        ...of(`${at}.sound.bed`, sound?.bed),
        ...of(`${at}.sound.music`, sound?.music),
        ...(sound?.cues ?? []).flatMap((cue, n) => of(`${at}.sound.cues[${n}]`, cue.sound)),
        ...beatsIn(script, scene).flatMap((beat, n) => of(`${at}.beats[${n}].sound`, beat.sound)),
      ];
    }),
    ...(script.seams ?? []).flatMap((seam, n) => of(`seams[${n}].sound`, seam.sound)),
  ];
}

/** What a card's subject is, by its free word: the Chinese for the words an English card uses. */
function kindOf(card: VideoCard): string {
  const kind = (card.kind ?? "").trim();
  if (/角色|人物|^(?:characters?|persons?|people|animals?|cast)$/iu.test(kind)) return "角色";
  if (/道具|^(?:props?|objects?|things?)$/iu.test(kind)) return "道具";
  if (/場景|场景|地點|地点|^(?:places?|locations?|sets?)$/iu.test(kind)) return "場景";
  return kind === "" ? "角色與道具" : open(kind);
}

/** Who and what is in the piece, by kind, each card's own sentence (D-95). Its expressions are read where a face makes them. */
function subjectParts(subjects: readonly { from: string; card: VideoCard }[]): PromptPart[] {
  const kinds = [...new Set(subjects.map(({ card }) => kindOf(card)))];
  const order = ["角色", "道具", "場景"];
  const rank = (kind: string): number =>
    order.includes(kind) ? order.indexOf(kind) : order.length;
  return kinds
    .sort((a, b) => rank(a) - rank(b))
    .flatMap((kind) =>
      subjects
        .filter(({ card }) => kindOf(card) === kind)
        .map(({ from, card }, n): PromptPart => ({
          from,
          text: stop(`${n === 0 ? `${kind}：` : ""}${open(card.names)}，${prose(card.text)}`),
          whole: true,
        })),
    );
}

/** The sentence the audio ends with: what is spoken, and nothing else (D-95). */
function spokenRule(spoken: readonly SpokenItem[]): PromptPart {
  const narrated = spoken.some((item) => item.kind === "narration");
  const lines = spoken.some((item) => item.kind !== "narration");
  return {
    from: "piece.dialogue_lock",
    text: !narrated
      ? lines
        ? "沒有旁白，只說上面引號裡的台詞。"
        : "沒有旁白，也沒有人說話。"
      : lines
        ? "只說上面引號裡的旁白和台詞，沒有其他說話聲。"
        : "只說上面引號裡的旁白，沒有其他說話聲。",
    whole: true,
  };
}

/**
 * A list that opens with subtitles: "字幕、片名、浮水印", "subtitles, titles or watermarks".
 * The word that joins the rest to them after a mark goes with them: "字幕，或任何文字".
 */
const SUBTITLES_FIRST =
  /^(?:字幕\s*(?:(?:、|，|,)\s*(?:或者?|和|及|以及)?|或者?|和|及|與|与)\s*(?=\S)|(?:subtitles?|captions?)\s*(?:,\s*(?:(?:or|and)\s+)?|(?:or|and)\s+)(?=\S))/iu;

/**
 * The last line (D-95, D-99): no subtitles, no background music where the
 * piece has none, and every negative of its own, the layers' first, each a
 * sentence and each once. Two in the same words are one, with or without
 * a 不要 of their own, and the one with an exception stays; a list that
 * opens with subtitles goes on without them, because the line has just
 * said so.
 * Nothing is left out for its number: the agent is told when the line gets
 * long, and the final pass may cut any of the piece's own.
 */
function lastLine(input: {
  negatives: readonly (GivenNegative & { kept: boolean })[];
  /** What every sound field of the script says of music. */
  heard: readonly ({ from: string } & MusicSaid)[];
  /** Every shot says for itself that it has no music. */
  silent: boolean;
  look: string;
  narrated: boolean;
}): { parts: PromptPart[]; notSent: NotSent[]; notes: string[]; same: LeftOut[] } {
  const notSent: NotSent[] = [];
  const notes: string[] = [];
  const same: LeftOut[] = [];
  const standing = new Map<string, GivenNegative>();
  const own: (GivenNegative & { text: string })[] = [];
  for (const given of input.negatives) {
    const ban = standingBan(given.plain);
    if (ban === "narration" && !input.narrated)
      notSent.push({ from: given.from, text: given.text, why: "said in the audio" });
    else if (ban === "subtitles" || ban === "music") {
      if (!standing.has(ban) || given.except !== undefined) standing.set(ban, given);
    } else if (given.kept) own.push(given);
  }
  const banned = (kind: "subtitles" | "music", text: string): PromptPart => {
    const given = standing.get(kind);
    return {
      from: given?.from ?? "target",
      text:
        given?.except === undefined
          ? text
          : negativeSentence({ ...given, text: text.slice(0, -1) }).text,
      whole: true,
    };
  };
  const given = standing.get("music");
  const fields = (which: (one: { from: string } & MusicSaid) => boolean): string[] =>
    input.heard.filter(which).map(({ from }) => from);
  const few = (from: readonly string[]): string =>
    `${from.slice(0, 6).join(", ")}${from.length > 6 ? ` and ${from.length - 6} more` : ""}`;
  // Only a field that holds for the whole piece speaks for it; a shot's speaks for the shot.
  const [whole] = fields(({ from, none }) => none && !from.startsWith("scenes."));
  const without = whole ?? (input.silent ? "every scene's sound" : null);
  const noMusic = given !== undefined || without !== null;
  // A music field that gives music is the one thing that sets a ban aside.
  const music = fields(({ from, some }) => some && from.endsWith(".music")).length > 0;
  if (noMusic && music && given !== undefined && given.except === undefined) {
    notSent.push({ from: given.from, text: given.text, why: "the piece has music" });
    notes.push(
      `"${given.text}" (${given.from}) is left out of the model prompt, because the script also gives the piece music. Keep one of the two, in a new rewrite.`,
    );
  }
  // A radio in the scene and no background music go together, and no word
  // tells one music from the other: the ban stays, and the agent is told.
  else if (noMusic && given?.except === undefined) {
    const played = fields(({ some, unsure }) => some || unsure);
    if (played.length > 0)
      notes.push(
        `${given ? `"${given.text}" (${given.from})` : without} says that the piece has no background music, and the script describes music, or may: ${few(played)}. Where someone in the scene plays it or a radio does, both are right. Otherwise the model is told two opposite things: keep one of the two, in a new rewrite.`,
      );
  }
  // Whatever else may say that there is none is asked about, never guessed and never passed over (D-97).
  const unsure = fields((one) => one.unsure || one.none);
  if (!noMusic && unsure.length > 0 && fields(({ some }) => some).length === 0)
    notes.push(
      `${few(unsure)} may say that the piece has no music, or that a part of it has none, so the model prompt does not say 不要背景音樂。 If the whole piece has none, write 沒有配樂。 as a sentence of its own in piece.sound, in a new rewrite.`,
    );
  const drawn = isDrawn(input.look);
  const realism = drawn ? own.find((one) => excludesRealism(one.plain)) : undefined;
  if (drawn && !realism && !isRealistic(input.look))
    notes.push(
      'The look is drawn or animated, and no negative rules out a realistic texture. Kling\'s guide asks for that one by name with an animation style: give it in the negatives ("照片質感或 3D 算圖質感的畫面"), in a new rewrite.',
    );
  // Each as its sentence. The line opens with 不要字幕。, so a list need not open with them again.
  const written = own.map((one) => {
    const plain =
      standing.get("subtitles")?.except === undefined
        ? one.plain.replace(SUBTITLES_FIRST, "")
        : one.plain;
    return { one, plain, ...negativeSentence({ text: plain, except: one.except }) };
  });
  // Two that name the same thing in the same words are one: the first, or the one with an
  // exception. What a quote holds stays as it is, its spaces and lines too (D-94).
  const key = (one: (typeof written)[number]): string =>
    sameKey(one.plain.replace(/^不要\s*/u, ""));
  const sent = written.filter((mine, n) => {
    const twin = written.find(
      (other, k) =>
        k !== n &&
        key(other) === key(mine) &&
        ((other.one.except === undefined) === (mine.one.except === undefined)
          ? k < n && other.one.except === mine.one.except
          : other.one.except !== undefined),
    );
    if (twin) same.push({ from: mine.one.from, text: mine.one.text, said_in: twin.one.from });
    return twin === undefined;
  });
  for (const { one, unsure } of sent)
    if (unsure)
      notes.push(
        `The negative "${onOneLine(one.text)}" (${one.from}) may say "no" itself or name a thing that lacks something, so it stands as written. Write it as a thing that must not appear, or open it with "不要".`,
      );
  const parts = [
    banned("subtitles", "不要字幕。"),
    ...(noMusic && (!music || given?.except !== undefined)
      ? [banned("music", "不要背景音樂。")]
      : []),
    ...sent.map(({ one, text }): PromptPart => ({ from: one.from, text })),
  ];
  const length = Array.from(joined(parts.map((p) => p.text))).length;
  if (length > NEGATIVES_GUIDE.characters)
    notes.push(
      `The line of negatives has ${length} characters in ${parts.length} sentences, over the ${NEGATIVES_GUIDE.characters} aimed for (a guide, not a limit). Every one is sent; Kling's guide says a long list makes errors likelier. In the final pass, cut one of the piece's own only where a card or the look already rules the thing out; to say fewer, write fewer in a new rewrite.`,
    );
  return { parts, notSent, notes, same };
}

/**
 * Whether the handover `a` says all that `b` does, for the one cut both are
 * about (D-84): the same words; or `b` is only a known kind of cut and `a`
 * is that kind, alone or "on" a moment ("hard cut on the click" says "hard
 * cut"). "Fade to black and white" is not a "fade to black". Capitals count
 * for nothing here only: all of `b` is one of the few kinds bungo knows.
 */
function saysCut(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!said(a) || !said(b)) return false;
  if (same(a, b)) return true;
  const bare = (text: string): string =>
    kindWords(
      text
        .replace(/\s+/g, " ")
        .trim()
        .replace(/[.。．]$/u, "")
        .toLowerCase(),
    ).replace(/^(a|an|the) /, "");
  return (
    HANDOVERS.includes(bare(b)) && (bare(a) === bare(b) || bare(a).startsWith(`${bare(b)} on `))
  );
}

const SHARED_FIELDS = ["lens", "focus", "light"] as const;

/**
 * The camera settings every shot gives in the same words, or null: said
 * once, not per shot. They are compared as the prompt prints them (D-91),
 * which opens each with a capital: "Morning light" and "morning light" are
 * one text there, so two copies would protect nothing.
 */
function sharedCamera(script: Script): SceneCamera | null {
  const cameras = script.scenes.map((scene) => scene.camera);
  const [first] = cameras;
  if (!first || cameras.length < 2 || cameras.some((c) => !c)) return null;
  const all = (key: (c: SceneCamera) => string): boolean =>
    key(first) !== "" && cameras.every((c) => key(c as SceneCamera) === key(first));
  const none: SceneCamera = {
    shot_size: "",
    camera_move: "",
    motivation: "",
    lens: "",
    focus: "",
    light: "",
    vfx: null,
  };
  const printed = (one: Partial<SceneCamera>): string => sameKey(cameraWords({ ...none, ...one }));
  const shared: SceneCamera = { ...none };
  for (const field of SHARED_FIELDS)
    if (all((c) => printed({ [field]: c[field] }))) shared[field] = first[field];
  if (all((c) => printed({ vfx: c.vfx }))) shared.vfx = first.vfx;
  const palette = colourIn(first);
  if (palette && all((c) => printed({ colour: colourIn(c) ?? undefined }))) shared.colour = palette;
  return cameraWords(shared) === "" ? null : shared;
}

/** Take out of a shot's camera what is said for every shot. */
function blank(camera: SceneCamera, shared: SceneCamera): void {
  for (const field of SHARED_FIELDS) if (said(shared[field])) camera[field] = "";
  if (shared.vfx) camera.vfx = null;
  if (shared.colour) delete camera.colour;
}

/**
 * Lines as Markdown bullets. A text of several lines stays inside its
 * bullet (D-68), whatever its newlines (D-78), and no line of a field's
 * text makes a heading (D-79).
 */
export function bullets(parts: readonly PromptPart[]): string[] {
  return parts.flatMap((p) => {
    const indent = "  ".repeat(p.level ?? 0);
    const [first, ...rest] = p.text.split(/\r\n|\r|\n/).map(noHeading);
    return [
      `${indent}- ${first ?? ""}`,
      ...rest.map((line) => (line.trim() === "" ? "" : `${indent}  ${line}`)),
    ];
  });
}

/** A text on one line, with no heading in it. */
function oneLine(text: string): string {
  return noHtmlHeading(text.replace(/\s+/g, " ").trim());
}

/** A text with its lines joined and one space for each run of them, but for what it quotes (D-94). */
function onOneLine(text: string): string {
  return outsideQuotes(text.replace(/\r\n?/g, "\n"), (part) => part.replace(/\s+/g, " ")).trim();
}

/** Every line of a model prompt that says something, in order: the settings, the shots, the audio, the negatives. */
export function modelLines(model: ModelPrompt): ModelLine[] {
  return model.sections.flatMap((section) => [...section.lines, ...(section.shots ?? [])]);
}

/** A line as it is written: what opens it, then its sentences. */
export function lineText(line: ModelLine): string {
  return `${line.lead}${joined(line.parts.map((p) => p.text))}`;
}

/** Whether a filed prompt's structure is of the format in force (D-95); one from 0.24.0 is not. */
export function inThisFormat(model: ModelPrompt): boolean {
  return model.sections.every((section) => Array.isArray(section.lines));
}

/** The model prompt as it is pasted (D-95): Kling's three headers, a line for each shot, and the negatives last. */
export function modelPromptMarkdown(model: ModelPrompt): string {
  return `${model.sections
    .map((section) =>
      [
        ...(section.title === "" ? [] : [section.title]),
        ...[...section.lines, ...(section.shots ?? [])].map(lineText),
      ].join("\n"),
    )
    .join("\n\n")}\n`;
}

/** What the alignment sheet is made from: everything about the piece that is for the person (D-82). */
export interface AlignmentInput {
  /** The opening lines: one request of so many seconds, and its shots. */
  title: string;
  shape: string;
  label: string | null;
  model: ModelPrompt;
  punchline: readonly PromptPart[];
  reasons: readonly PromptPart[];
  /** Facts on the model prompt, one line each: its length, its longest camera text. */
  measures: readonly string[];
  warnings: readonly string[];
  /** Why nothing can be pasted yet, or null (D-86). */
  hold?: string | null;
  /** The file the assembled draft is in, and the one the final-pass copy is filed as (D-84). */
  draft: string;
  final: string;
}

/** How many near-repeats the sheet lists; the rest are counted there and kept in video-prompt.json. */
const SHEET_REPEATS = 40;

/** The alignment sheet as Markdown: for the person, never for the model (D-82). */
export function alignmentMarkdown(input: AlignmentInput): string {
  const { model } = input;
  const shots = model.sections.flatMap((s) => s.shots ?? []);
  const plain = (texts: readonly string[]): string[] =>
    bullets(texts.map((text) => ({ from: "", text })));
  const lines = [
    `# ${input.title}`,
    "",
    `This sheet is for you, not for the video model. The text to paste is the final-pass copy, filed beside this sheet once the pass is made: ${input.final}, or, when the pass was made again, the copy bungo filed last (${input.final.replace(/\.md$/, "-2.md")} comes after it). bungo gives the path of each copy it files; a file here that it never said it filed is not one to paste. ${input.draft} is the assembled draft it is cut from: do not paste that one.`,
    ...(input.hold ? ["", input.hold] : []),
    "",
    input.shape,
  ];
  // The label is one line, whatever it was given as (D-69), and no heading (D-80).
  if (input.label !== null) lines.push("", `For: ${oneLine(input.label)}`);
  lines.push("", ...plain([...shots.map((s) => `${s.title}: ${s.scene}`), ...input.measures]));
  lines.push("", "## To check", "");
  lines.push(
    ...(input.warnings.length === 0
      ? ["- Nothing was flagged."]
      : plain(input.warnings.map((w) => `Warning: ${w}`))),
  );
  lines.push("", "## Punchline", "", ...bullets(input.punchline));
  if (input.punchline.some((p) => p.from !== "none"))
    lines.push(
      "- The model is not given this section: the shots over these seconds have to show it.",
    );
  if (model.left_out.length > 0)
    lines.push(
      "",
      "## Left out of the model prompt: the same words, for the same thing at the same time",
      "",
      ...plain(model.left_out.map((l) => `"${l.text}" (${l.from}): said in ${l.said_in}`)),
    );
  if (model.near_repeats.length > 0) {
    const brief = (text: string): string => {
      const all = Array.from(text.replace(/\s+/g, " ").trim());
      return all.length > 100 ? `${all.slice(0, 99).join("")}…` : all.join("");
    };
    const shown = model.near_repeats.slice(0, SHEET_REPEATS);
    const more = model.near_repeats.length - shown.length;
    lines.push(
      "",
      "## Said more than once? Pointers for the final pass",
      "",
      "These read alike, and bungo cut none of them: only a reader can tell whether they mean the same. Where they do, the final pass keeps the most exact one.",
      "",
      ...plain(
        shown.map((r) => {
          // The places that say it in one wording are listed together.
          const wordings = new Map<string, string[]>();
          const flat = (text: string): string => sameKey(text.replace(/\s+/g, " "));
          for (const a of r.again) {
            const key = a.same_words
              ? "in the same words"
              : flat(a.text) === flat(r.text) && sameKey(a.text) !== sameKey(r.text)
                ? "in the same words, but with other spaces or lines inside its quotes, so it may be another thing to see"
                : `as "${brief(a.text)}"`;
            wordings.set(key, [...(wordings.get(key) ?? []), a.where]);
          }
          return `${r.where}: "${brief(r.text)}". Again, ${[...wordings].map(([how, where]) => `${how}: ${where.join("; ")}`).join(". Again, ")}.`;
        }),
      ),
      ...(more > 0 ? [`- And ${more} more, in video-prompt.json (model.near_repeats).`] : []),
    );
  }
  if (input.reasons.length > 0)
    lines.push("", "## Why, as the script gives it", "", ...bullets(input.reasons));
  return `${lines.join("\n")}\n`;
}

/** The reasons a script gives (what an effect or a sound serves, why a colour departs): for the person only (D-82). */
export function reasonsOf(script: Script): PromptPart[] {
  return script.scenes.flatMap((scene) => {
    const from = (field: string): string => `scenes.${scene.id}.${field}`;
    const out: PromptPart[] = [];
    const add = (field: string, what: string, why: string | undefined): void => {
      if (said(why)) out.push({ from: from(field), text: `${scene.id}, ${inner(what)}: ${why}` });
    };
    if (scene.camera?.vfx && said(scene.camera.vfx.technique))
      add("camera.vfx.serves", scene.camera.vfx.technique, scene.camera.vfx.serves);
    const colour = scene.camera ? colourIn(scene.camera) : undefined;
    for (const [k, d] of (colour?.departures ?? []).entries())
      add(`camera.colour.departures[${k}].why`, `${d.knob} to ${d.to}`, d.why);
    for (const [k, cue] of (soundIn(scene)?.cues ?? []).entries())
      add(`sound.cues[${k}].serves`, cue.sound, cue.serves);
    return out;
  });
}
