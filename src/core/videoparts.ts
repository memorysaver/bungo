/**
 * The two parts of a single-shot video prompt (D-82): the model prompt, the
 * only text pasted into a video model, and the alignment sheet, for the
 * person and never for the model.
 *
 * The model prompt is one list of shots in the order they play. A shot's
 * seconds stand in its heading, and its picture, action, camera,
 * performance, sound and lines stand under it, so no second is written
 * twice. bungo rewrites nothing: it places each field's text, and leaves
 * out a whole field only where the same words already stand in the same
 * role over the same time (D-84). What it left out is listed on the sheet,
 * never dropped silently; a likely repeat in other words, another role or
 * at another time is only pointed to there, for the final pass.
 */
import { quotedInMaterial } from "./feedback.ts";
import { nearRepeats, type NearRepeat, type RepeatUnit } from "./nearrepeats.ts";
import {
  beatsIn,
  colourIn,
  type SceneCamera,
  type Script,
  type ScriptScene,
  type Seam,
  soundIn,
  stateIn,
} from "./rewrite.ts";
import {
  asOneSecond,
  fmtSeconds,
  type PieceSection,
  type SpokenItem,
  spokenOrder,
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
  /** 1 for a line under the line above it (a beat of a scene), 2 for one under a level-1 line. */
  level?: 1 | 2;
  /** Never cut in the final pass: a spoken line, text on screen, the person's anchor, a card (D-84). */
  whole?: true;
}

/** One shot of the model prompt: its heading, its scene, its seconds in the piece, its lines in playing order. */
export interface ModelShot {
  title: string;
  scene: string;
  seconds: [number, number];
  parts: PromptPart[];
}

/** A section of the model prompt; the shots section also holds the shots. */
export interface ModelSection {
  key: "art-direction" | "cards" | "shots" | "audio" | "negatives";
  title: string;
  parts: PromptPart[];
  shots?: ModelShot[];
}

/** A field the model prompt leaves out, because the same words stand in the same role over the same time (D-82, D-84). */
export interface LeftOut {
  from: string;
  text: string;
  /** Where the model prompt says it. */
  said_in: string;
}

/** The text a video model is given (D-82). A section with nothing in it is left out. */
export interface ModelPrompt {
  /** The one sentence on length and shots. */
  opening: string;
  sections: ModelSection[];
  left_out: LeftOut[];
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
 * The one target bungo writes video prompts for (D-83): text to video, with
 * the limits its maker publishes. A length counts as `ascii` characters
 * over the English limit plus every other character over the limit for
 * other languages, at most 1 together.
 */
export const VIDEO_TARGET = {
  name: "Kling 4.5",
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

/**
 * Whether a piece and its prompt are within what the target takes (D-86):
 * its seconds, and its prompt limit. What is not is filed all the same, and
 * is never called ready to paste.
 */
export function withinTarget(
  seconds: number,
  markdown: string,
): { seconds: boolean; prompt: boolean } {
  return {
    seconds: seconds <= VIDEO_TARGET.max_seconds + 1e-6,
    prompt: targetShare(markdown).share <= 1,
  };
}

/**
 * What to know before the prompt is pasted (D-82 to D-84), never a refusal:
 * a piece longer than the target makes in one request, a prompt over the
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
  /** The length the person set, and where. */
  max_chars?: { characters: number; from: string } | undefined;
  /** The commands that get a shorter rewrite, for the agent. */
  again: string;
}): Told[] {
  const found: Told[] = [];
  const { name, max_seconds, max_chars } = VIDEO_TARGET;
  const what = input.stage === "draft" ? "The assembled draft" : "The final-pass copy";
  const within = withinTarget(input.seconds, input.markdown);
  if (!within.seconds)
    found.push(
      toldBoth(
        `The piece runs ${fmtSeconds(input.seconds)} s, and ${name} makes at most ${max_seconds} s in one request. Shorten it, or make it as more than one piece.`,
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
            person: `${size} ${over("you set")}, after the final pass. Cuts alone will not do it: say how the piece reads and that it should be shorter, and it is written again with that length as the aim.${within.seconds && within.prompt ? " You can paste it as it is." : ""}`,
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

/**
 * A text as it is compared (D-84). Two texts are the same only when every
 * word, number and symbol is: what is set aside is the spacing, one full
 * stop at the end, and whether the first letter is a capital. "-2 EV" and
 * "+2 EV" are never the same.
 */
export function sameKey(text: string): string {
  const tight = text.normalize("NFC").replace(/\s+/g, " ").trim();
  const bare = /(?:\.\.|…)$/.test(tight) ? tight : tight.replace(/[.。．]$/u, "").trimEnd();
  const [first = ""] = bare;
  return first.toLowerCase() + bare.slice(first.length);
}

function same(a: string | null | undefined, b: string | null | undefined): boolean {
  return said(a) && said(b) && sameKey(a) === sameKey(b);
}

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

/** The line's part, its lead words before the field's text. */
function part(line: Line, level?: 1 | 2): PromptPart {
  return {
    from: line.from,
    text: `${line.lead ?? ""}${line.text}`,
    ...(level ? { level } : {}),
    ...(line.whole ? { whole: true as const } : {}),
  };
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The scene a text names, as it names it: one shot, or several when it could be any of them. */
type Named = (said: string, shots: readonly number[]) => string;

/**
 * The script's scene ids as the shot numbers the model is given (D-84 to
 * D-86): a field may name a scene by its id ("strings enter at scene-2"),
 * and no id stands in the model prompt. Only what can be nothing else is
 * read as a scene: an id that itself says "scene" or "shot" ("scene-2",
 * also "scene 2"), and any other id right after the word "scene" ("scene
 * bridge", "scene A1"), but not after "the scene" or "this scene", where
 * the next word may go on with the sentence. "Tile A1" and "kitchen hum"
 * stay as written. The whole reference is read ("scene scene-2" is shot 2).
 *
 * The id as it is written comes first. Another spelling of it (its case,
 * its hyphen, a zero before its number) is read only when one scene alone
 * could be meant; else the text stays, and `as` is given every shot it
 * could be.
 */
export function shotNames(ids: readonly string[]): (text: string, as?: Named) => string {
  const numberOf = (id: string): [string, string] | null => {
    const [, kind, n] = /^(scene|shot)[-_ ]?0*(\d+)$/i.exec(id) ?? [];
    return kind !== undefined && n !== undefined ? [kind.toLowerCase(), n] : null;
  };
  const loose = (id: string): string => numberOf(id)?.join(" ") ?? id.toLowerCase();
  const own = (id: string): boolean => /^(?:scene|shot)[-_ ]?(?:\d+$|(?<=[-_]).)/i.test(id);
  const longest = (list: readonly string[]): string =>
    [...new Set(list)].sort((a, b) => b.length - a.length).join("|") || "(?!)";
  const selves = ids.filter(own).flatMap((id) => {
    const numbered = numberOf(id);
    return [escaped(id), ...(numbered ? [`${numbered[0]}[-_ ]?0*${numbered[1]}`] : [])];
  });
  const plain = ids.filter((id) => !own(id)).map(escaped);
  const edge = String.raw`\p{Script=Latin}\d_`;
  const before =
    "at|in|from|to|until|till|over|into|of|and|then|with|through|after|before|by|on|for|across|during|since|between";
  const any = new RegExp(
    `(?<![${edge}-])(?:(?:scenes?\\s+)?(?:${longest(selves)})|(?:(?<!\\p{L}\\s)|(?<=\\b(?:${before})\\s))scene\\s+(?:${longest(plain)}))(?![${edge}]|-[${edge}]|\\.\\d)`,
    "giu",
  );
  const shotsOf = (said: string): number[] => {
    const short = said.replace(/^scenes?\s+/i, "");
    const at = (test: (id: string) => boolean): number[] =>
      ids.flatMap((id, k) => (test(id) ? [k + 1] : []));
    const whole = at((id) => id === said);
    if (whole.length > 0) return whole;
    const spelled = at(
      (id) => loose(id) === loose(said) || (short !== said && loose(id) === loose(short)),
    );
    // "scene A1" beside an id "a1" is A1; "scene 1" beside an id "scene-1" may be either.
    const exact = at((id) => id === short && short !== said);
    const others = at((id) => loose(id) === loose(said) && id !== short);
    const found = exact.length > 0 && others.length === 0 ? exact : spelled;
    // "Shot 2" is the model's own second shot: only the id as it is written names another.
    return found.filter((n) => {
      const numbered = numberOf(ids[n - 1] ?? "");
      return (
        exact.includes(n) ||
        numbered?.[0] !== "shot" ||
        Number(numbered[1]) === n ||
        ids[n - 1]?.toLowerCase() === short.toLowerCase()
      );
    });
  };
  return (text, as) =>
    text.replace(any, (said: string) => {
      const shots = shotsOf(said);
      if (shots.length === 0) return said;
      if (as) return as(said, shots);
      return shots.length === 1 ? `${/^\p{Lu}/u.test(said) ? "Shot" : "shot"} ${shots[0]}` : said;
    });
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

/** Whether a text has an id in it that stands alone. */
function names(text: string, id: string): boolean {
  return new RegExp(
    `(?<![\\p{Script=Latin}\\d_-])${escaped(id)}(?![\\p{Script=Latin}\\d_-])`,
    "iu",
  ).test(text);
}

/** One thing heard in a shot: its second in the piece, and its line once it is known how the second is said. */
interface Heard {
  second: number;
  what: "sound" | "line";
  say: (when: string) => Line;
}

/**
 * Put the script's fields in the model prompt's order (D-82). `look`,
 * `cards` and `negatives` are the lines the full record holds for those
 * sections.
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
  negatives: readonly PromptPart[];
  /** A scene's text on screen, without the reviewer's marker. */
  onScreen: (scene: ScriptScene) => string;
}): { model: ModelPrompt; warnings: string[] } {
  const { script, piece, placed, digits } = input;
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
  const leftOut: LeftOut[] = [];
  const leave = (from: string, text: string, saidIn: string): void => {
    leftOut.push({ from, text: text.trim(), said_in: saidIn });
  };
  const ids = script.scenes.map((scene) => scene.id);
  const shotName = shotNames(ids);
  /** The writer's text with each scene it names as its shot; what is kept whole stays as written. */
  const named = (line: Line): Line => {
    if (line.whole) return line;
    watch(line.from, line.text);
    return { ...line, text: shotName(line.text) };
  };
  /**
   * An id that could also be a word is not read as a scene, and is told
   * (D-85): one with a number or a hyphen anywhere, a plain word where it
   * can only be a place in the piece: after "scene", in the music, which
   * the writer is asked to place by scene, and after "at" or "until" in
   * the sound.
   */
  const unread = new Map<string, string>();
  const watch = (from: string, text: string): void => {
    const left = shotName(text, (said, shots) => {
      if (shots.length > 1) {
        const which = shots.map((n) => `shot ${n}`).join(" or ");
        unread.set(
          `${said} ${from}`,
          `The model prompt says "${said}" (${from}), which could be the scene of ${which}: the ids differ only in how they are written. It is left as written. It has to name the id exactly, in a new rewrite.`,
        );
      }
      return "\u0000";
    });
    for (const [k, id] of ids.entries()) {
      const [, n] = /^shot[-_ ]?(\d+)$/i.exec(id) ?? [];
      const placed = (before: string): boolean =>
        new RegExp(
          `(?<!\\p{L})(?:${before})[-_\\s]+${escaped(id)}(?![\\p{Script=Latin}\\d_-])`,
          "iu",
        ).test(left);
      const told =
        (/[-_\d]/.test(id) && /\p{L}/u.test(id) && names(left, id)) ||
        (n !== undefined && Number(n) !== k + 1 && names(left, `shot ${n}`)) ||
        placed("scenes?") ||
        new RegExp(
          `(?<!\\p{L})scenes\\s[^.!?。！？]*(?<![\\p{Script=Latin}\\d_-])${escaped(id)}(?![\\p{Script=Latin}\\d_-])`,
          "iu",
        ).test(left) ||
        (from.endsWith("sound.music") && names(left, id)) ||
        (/(?:^|\.)sound(?:\.|$)/.test(from) && placed("at|until|till"));
      if (told)
        unread.set(
          `${id} ${from}`,
          `The model prompt says "${id}", which is also the id of shot ${k + 1} (${from}). The model is given shot numbers only: if the text means that shot, it has to say "shot ${k + 1}", in a new rewrite.`,
        );
    }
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
  for (const line of input.look.map(named)) {
    const twin = look.find((l) => l.lead === line.lead && same(l.text, line.text));
    if (twin) leave(line.from, line.text, twin.from);
    else look.push(line);
  }
  for (const line of look) note("Art direction", line, { kind: "piece" });
  const cards = input.cards.map((p): PromptPart => ({ ...p, whole: true }));
  for (const line of [...input.look.filter((l) => l.whole), ...cards]) watch(line.from, line.text);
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
      lead: "Camera in every shot: ",
      text: cameraWords(shared),
    });
  if (said(piece.performance))
    forShots.push({
      from: "piece.performance",
      lead: "Performance throughout: ",
      text: piece.performance,
    });
  // The sound of the whole piece. A bed is the same thing said twice when
  // the piece's sound, or its bed, is in the same words; music never is one.
  const audio: Line[] = [];
  if (said(piece.sound))
    audio.push({ from: "piece.sound", lead: "Throughout: ", text: piece.sound });
  for (const [from, lead, text, twins] of [
    ["sound.bed", "Sound bed: ", script.sound?.bed, ["piece.sound"]],
    ["scenes[*].sound.bed", "Sound bed in every shot: ", sharedBed, ["piece.sound", "sound.bed"]],
    ["sound.music", "Music: ", script.sound?.music, []],
    ["scenes[*].sound.music", "Music in every shot: ", sharedMusic, ["sound.music"]],
  ] as const) {
    if (!said(text)) continue;
    const twin = audio.find(
      (l) => (twins as readonly string[]).includes(l.from) && same(l.text, text),
    );
    if (twin) leave(from, text, twin.from);
    else audio.push({ from, lead, text });
  }
  const lock = piece.dialogue_lock;
  if (lock?.no_narration)
    audio.push({ from: "piece.dialogue_lock.no_narration", text: "No narration.", whole: true });
  if (input.spoken.length === 0)
    audio.push({ from: "scenes", text: "No spoken words.", whole: true });
  else if (lock)
    audio.push({
      from: "piece.dialogue_lock",
      text: "Only the lines given in the shots are spoken, word for word; nothing else is said.",
      whole: true,
    });
  const throughout = forShots.map(named);
  const heardThroughout = audio.map(named);
  for (const line of throughout) note("Shots, for every shot", line, { kind: "piece" });
  for (const line of heardThroughout) note("Audio", line, { kind: "piece" });

  const ordered = spokenOrder(input.spoken);
  const shots = placed.map((here, k): ModelShot => {
    const { scene, start, end, beats } = here;
    const from = (field: string): string => `scenes.${scene.id}.${field}`;
    const sceneBeats = beatsIn(script, scene);
    const title = `Shot ${k + 1}`;
    // `when`: the second of an event, or null when it has none of its own.
    const inShot = (what: string, line: Line, move?: string, when?: number | null): Line => {
      const made = named(line);
      const event = when === undefined ? {} : { event: when === null ? null : one(when) };
      // A sound or a line at a second of its own is found by it (D-86).
      const second =
        typeof when === "number" && (what === "sound" || what === "line")
          ? ` at ${sec(when)} s`
          : "";
      note(
        `${title}${second}, ${what}`,
        made,
        { kind: "shot", shot: k, field: what, ...event },
        move,
      );
      return made;
    };
    const inBeat = (b: number, what: string, line: Line, move?: string, when?: number): Line => {
      const made = named(line);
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
        made,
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
      return made;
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
      return [{ index, last: through === "end" ? beats.length - 1 : (through ?? index), text }];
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
    const loose: { line: Line; what: Heard["what"] }[] = [];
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
    const put = (second: number | null, what: Heard["what"], say: Heard["say"]): void => {
      if (second !== null) heard[beatAt(second)]?.push({ second, what, say });
      else if (onlyBeat) heard[0]?.push({ second: start, what, say });
      else loose.push({ line: say(""), what });
    };
    const sound = soundIn(scene);
    for (const [c, cue] of (sound?.cues ?? []).entries()) {
      const line = { from: from(`sound.cues[${c}]`), text: cue.sound };
      if (typeof cue.at === "number") {
        put(start + cue.at, "sound", (when) => ({ ...line, lead: `Sound${when}: ` }));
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
      put(apart ? null : (seconds[0] ?? null), "sound", () => ({
        ...line,
        lead: `Sound on "${on}": `,
      }));
    }
    for (const { index } of beats) {
      const text = sceneBeats[index]?.sound;
      const at = beats[index]?.at[0] ?? start;
      if (said(text))
        heard[index]?.push({
          second: at,
          what: "sound",
          say: () => ({ from: from(`beats[${index}].sound`), lead: "Sound: ", text }),
        });
    }
    for (const item of spoken) {
      const say = (when: string): Line => ({
        from: item.kind === "narration" ? from("voiceover") : from(`dialogue[${item.entry ?? 0}]`),
        lead: `${item.kind === "narration" ? "Narration" : (item.speaker ?? "")}${when}: `,
        text: `"${item.line}"`,
        whole: true,
      });
      if (lifted.has(item)) loose.push({ line: say(" as the shot starts"), what: "line" });
      else put(secondOf(item), "line", say);
    }

    // How the shot is entered and left, from its camera or the seams.
    const way = (
      field: "transition_in" | "transition_out",
      lead: string,
      own: string,
    ): Line | null => {
      const text = scene.camera?.[field];
      if (!said(text)) return null;
      const words = handover(text, lead);
      return inShot(field === "transition_in" ? "entry" : "exit", {
        from: from(`camera.${field}`),
        ...(words.joined ? {} : { lead: own }),
        text: sentence(words.text),
      });
    };
    const before = placed[k - 1]?.scene;
    const entry = scene.camera?.transition_in;
    const exitBefore = before?.camera?.transition_out;
    const next = placed[k + 1]?.scene;
    const exit = scene.camera?.transition_out;
    const entryNext = next?.camera?.transition_in;
    // One cut is said once: by the shot that says more of it, else by the one it ends.
    const enter =
      before && saysCut(exitBefore, entry)
        ? (leave(
            from("camera.transition_in"),
            entry ?? "",
            `scenes.${before.id}.camera.transition_out`,
          ),
          null)
        : way("transition_in", "starts with", "Into this shot: ");
    const leaveBy =
      next && !saysCut(exit, entryNext) && saysCut(entryNext, exit)
        ? (leave(
            from("camera.transition_out"),
            exit ?? "",
            `scenes.${next.id}.camera.transition_in`,
          ),
          null)
        : way("transition_out", "ends with", "Out of this shot: ");
    const seams = (script.seams ?? []).flatMap((seam, n) => {
      const opens = seam.from === null && seam.to === scene.id;
      if (!opens && seam.from !== scene.id) return [];
      const words = seamWords(seam);
      const at = opens ? "Opening" : seam.to === null ? "Ending" : "Into the next shot";
      const made: Line[] = [];
      if (words !== "")
        made.push(
          inShot(opens ? "entry" : "exit", { from: `seams[${n}]`, lead: `${at}: `, text: words }),
        );
      if (said(seam.sound))
        made.push(
          inShot(
            "sound",
            {
              from: `seams[${n}].sound`,
              lead: opens
                ? "Sound as it opens: "
                : seam.to === null
                  ? "Sound as it ends: "
                  : "Sound over the cut: ",
              text: seam.sound,
            },
            undefined,
            opens ? start : end,
          ),
        );
      return made.map((line) => ({ line, opens }));
    });

    const ofShot: Line[] = [];
    // With one beat, the picture and its action are the same seconds.
    const only = onlyBeat ? sceneBeats[0]?.action : undefined;
    if (only !== undefined && same(scene.picture, only))
      leave(from("picture"), scene.picture, from("beats[0].action"));
    else ofShot.push(inShot("picture", { from: from("picture"), text: scene.picture }));
    if (enter) ofShot.push(enter);
    ofShot.push(...seams.filter((s) => s.opens).map((s) => s.line));
    const words = camera ? cameraWords({ ...camera, transition_in: "", transition_out: "" }) : "";
    if (words !== "")
      ofShot.push(
        inShot(
          "camera",
          { from: from("camera"), lead: "Camera: ", text: words },
          camera?.camera_move,
        ),
      );
    const onScreen = input.onScreen(scene);
    if (onScreen.trim() !== "")
      ofShot.push(
        inShot("text on screen", {
          from: from("on_screen"),
          lead: "On screen: ",
          text: onScreen,
          whole: true,
        }),
      );
    if (said(sound?.bed) && sharedBed === null)
      ofShot.push(
        inShot("sound bed", { from: from("sound.bed"), lead: "Sound bed: ", text: sound.bed }),
      );
    if (said(sound?.music) && sharedMusic === null)
      ofShot.push(
        inShot("music", { from: from("sound.music"), lead: "Music: ", text: sound.music }),
      );
    ofShot.push(...loose.map(({ line, what }) => inShot(what, line, undefined, null)));
    // A shot that starts as the one before it ended says so once: the cut is one moment.
    const state = stateIn(script, scene);
    const endedAs = before ? stateIn(script, before)?.end : undefined;
    if (same(state?.start, endedAs))
      leave(from("state.start"), state?.start ?? "", `scenes.${before?.id ?? ""}.state.end`);
    else if (said(state?.start))
      ofShot.push(
        inShot(
          "state as it starts",
          {
            from: from("state.start"),
            lead: "As the shot starts: ",
            text: state.start,
          },
          undefined,
          start,
        ),
      );

    const beatParts = beats.flatMap(({ at, index }, b): PromptPart[] => {
      const beat = sceneBeats[index];
      const parts = [
        part(
          inBeat(b, "action", {
            from: from(`beats[${index}].action`),
            lead: b === 0 ? "Action: " : `From ${sec(at[0])} s: `,
            text: beat?.action ?? "",
          }),
        ),
      ];
      for (const move of cameras.filter((m) => m.index === index)) {
        const on = move.last - index;
        const runs =
          on <= 0
            ? ""
            : move.last === beats.length - 1
              ? ", on to the end of the shot"
              : on === 1
                ? ", on through the next beat"
                : `, on through the next ${on} beats`;
        parts.push(
          part(
            inBeat(
              b,
              "camera",
              {
                from: from(`beats[${index}].camera`),
                lead: `Camera${runs}: `,
                text: sentence(move.text),
              },
              move.text,
            ),
            1,
          ),
        );
      }
      if (said(beat?.performance))
        parts.push(
          part(
            inBeat(b, "performance", {
              from: from(`beats[${index}].performance`),
              lead: "Performance: ",
              text: beat.performance,
            }),
            1,
          ),
        );
      // In the order they are heard; what falls at one second is given
      // under that second once, and the beat's own start is not given again.
      const bySecond = new Map<string, Heard[]>();
      const inOrder = [...(heard[b] ?? [])].sort((x, y) => one(x.second) - one(y.second));
      for (const item of inOrder)
        bySecond.set(sec(item.second), [...(bySecond.get(sec(item.second)) ?? []), item]);
      for (const [second, together] of bySecond) {
        const starts = second === sec(at[0]);
        const ends = second === sec(end);
        const apart = !starts && together.length > 1;
        if (apart)
          parts.push({
            from: from(`beats[${index}]`),
            text: ends ? "As the shot ends:" : `At ${second} s:`,
            level: 1,
          });
        const when = starts || apart ? "" : ends ? " as the shot ends" : ` at ${second} s`;
        for (const item of together)
          parts.push(
            part(inBeat(b, item.what, item.say(when), undefined, item.second), apart ? 2 : 1),
          );
      }
      return parts;
    });

    const after: Line[] = [];
    if (said(state?.end))
      after.push(
        inShot(
          "state as it ends",
          {
            from: from("state.end"),
            lead: "As the shot ends: ",
            text: state.end,
          },
          undefined,
          end,
        ),
      );
    if (leaveBy) after.push(leaveBy);
    after.push(...seams.filter((s) => !s.opens).map((s) => s.line));
    return {
      title: `${title} (${sec(start)}–${sec(end)} s)`,
      scene: scene.id,
      seconds: [start, end],
      parts: [
        ...ofShot.map((line) => part(line)),
        ...beatParts,
        ...after.map((line) => part(line)),
      ],
    };
  });

  // The negatives, the person's standing ones first: each text once, and a
  // ban that a line of the whole piece already gives as its own sentence
  // stands there.
  const everywhere = [...look, ...throughout, ...heardThroughout];
  const negatives: Line[] = [];
  for (const given of input.negatives) {
    const line = named({ from: given.from, text: inner(given.text) });
    const twin =
      negatives.find((l) => same(l.text, line.text)) ??
      (FORBIDS.test(line.text)
        ? everywhere.find((l) =>
            l.text
              .split(/(?<=[.!?])\s+|(?<=[。！？])|\n/u)
              .some((sentence) => same(sentence, line.text)),
          )
        : undefined);
    if (twin) leave(given.from, given.text, twin.from);
    else negatives.push(line);
  }
  for (const line of negatives) note("Negatives", line, { kind: "negative" });

  const sections: ModelSection[] = [
    { key: "art-direction", title: "Art direction", parts: look.map((line) => part(line)) },
    { key: "cards", title: "Characters and props", parts: cards },
    { key: "shots", title: "Shots", parts: throughout.map((line) => part(line)), shots },
    // Sound that holds for the whole piece has its own section, as the
    // target's own template has (D-83); a sound of a moment is in its shot.
    { key: "audio", title: "Audio", parts: heardThroughout.map((line) => part(line)) },
    { key: "negatives", title: "Negatives", parts: negatives.map((line) => part(line)) },
  ];
  const length = `One video of ${sec(input.total)} seconds`;
  const model: ModelPrompt = {
    opening:
      shots.length === 1
        ? `${length}: one continuous take, no cut.`
        : `${length}, ${shots.length} shots.`,
    sections: sections.filter((s) => s.parts.length > 0 || (s.shots ?? []).length > 0),
    left_out: leftOut,
    near_repeats: nearRepeats(units, sameKey),
  };
  return {
    model,
    warnings: [...unread.values()],
  };
}

/**
 * Whether the handover `a` says all that `b` does, for the one cut both are
 * about (D-84): the same words; or `b` is only a known kind of cut and `a`
 * is that kind, alone or "on" a moment ("hard cut on the click" says "hard
 * cut"). "Fade to black and white" is not a "fade to black".
 */
function saysCut(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!said(a) || !said(b)) return false;
  if (same(a, b)) return true;
  const bare = (text: string): string =>
    kindWords(sameKey(text).toLowerCase()).replace(/^(a|an|the) /, "");
  return (
    HANDOVERS.includes(bare(b)) && (bare(a) === bare(b) || bare(a).startsWith(`${bare(b)} on `))
  );
}

const SHARED_FIELDS = ["lens", "focus", "light"] as const;

/** The camera settings every shot gives in the same words, or null: said once, not per shot. */
function sharedCamera(script: Script): SceneCamera | null {
  const cameras = script.scenes.map((scene) => scene.camera);
  const [first] = cameras;
  if (!first || cameras.length < 2 || cameras.some((c) => !c)) return null;
  const all = (key: (c: SceneCamera) => string): boolean =>
    key(first) !== "" && cameras.every((c) => key(c as SceneCamera) === key(first));
  const text = (value: string | null | undefined): string => (said(value) ? sameKey(value) : "");
  const colour = (c: SceneCamera): string => {
    const given = colourIn(c);
    return given ? JSON.stringify(given) : "";
  };
  const shared: SceneCamera = {
    shot_size: "",
    camera_move: "",
    motivation: "",
    lens: "",
    focus: "",
    light: "",
    vfx: null,
  };
  for (const field of SHARED_FIELDS) if (all((c) => text(c[field]))) shared[field] = first[field];
  if (all((c) => text(c.vfx?.technique))) shared.vfx = first.vfx;
  const palette = colourIn(first);
  if (palette && all(colour)) shared.colour = palette;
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

/**
 * What opens the negatives (D-84). It says how to read both a thing ("a
 * second cat") and a text that says no itself, in any language, so bungo
 * never has to tell them apart and none reads as its opposite.
 */
export const NEGATIVES_LEAD =
  'Not allowed, seen or heard (an entry that itself says "no" is the same ban, never its opposite): ';

/** The negatives on one line, as written and in their order (D-82, D-84). */
function negativeLine(texts: readonly string[]): string {
  const list = texts.join("; ");
  return `${NEGATIVES_LEAD}${/[.!?…。！？]["'”’)\]」』]*$/u.test(list) ? list : `${list}.`}`;
}

/** The model prompt as it is pasted: the opening sentence, then its sections (D-82). */
export function modelPromptMarkdown(model: ModelPrompt): string {
  const lines = [model.opening];
  for (const section of model.sections) {
    lines.push("", `## ${section.title}`);
    if (section.key === "negatives")
      lines.push("", negativeLine(section.parts.map((p) => oneLine(p.text))));
    else if (section.parts.length > 0) lines.push("", ...bullets(section.parts));
    for (const shot of section.shots ?? [])
      lines.push("", `### ${shot.title}`, "", ...bullets(shot.parts));
  }
  return `${lines.join("\n")}\n`;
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
    `This sheet is for you, not for the video model. The text to paste is the final-pass copy, filed beside this sheet once the pass is made: ${input.final}, or, when the pass was made again, the copy with the highest number (${input.final.replace(/\.md$/, "-2.md")} comes after it). ${input.draft} is the assembled draft it is cut from: do not paste that one.`,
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
          for (const a of r.again) {
            const key = a.same_words ? "in the same words" : `as "${brief(a.text)}"`;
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
