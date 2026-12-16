/**
 * The two parts of a single-shot video prompt (D-82): the model prompt, the
 * only text pasted into a video model, and the alignment sheet, for the
 * person and never for the model.
 *
 * The model prompt is one list of shots in the order they play. A shot's
 * seconds stand in its heading, and its picture, action, camera,
 * performance, sound and lines stand under it, so no second is written
 * twice. bungo rewrites nothing: it places each field's text once, and
 * leaves out a text that is already said where it also holds. What it left
 * out is listed on the sheet, never dropped silently.
 */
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
import { fmtSeconds, type PieceSection, type SpokenItem, spokenOrder } from "./videoscript.ts";
import {
  cameraWords,
  handover,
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
  /** 1 for a line that belongs to the line above it (a beat of a scene). */
  level?: 1;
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

/** A text the model prompt leaves out, because another place says it (D-82). */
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
 * what current video models take, never a limit. A `max_chars` the person
 * set stands in for the upper end.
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
 * What the person should know before they paste (D-82, D-83), never a
 * refusal: a piece longer than the target makes in one request, a prompt
 * over the target's limit, one outside the length aimed for, and a label
 * that names something else than the target.
 */
export function targetWarnings(input: {
  seconds: number;
  markdown: string;
  label: string | null;
  /** The length the person set; it stands in for the guide. */
  max_chars?: number | undefined;
}): string[] {
  const found: string[] = [];
  const { name, max_seconds, max_chars } = VIDEO_TARGET;
  if (input.seconds > max_seconds + 1e-6)
    found.push(
      `The piece runs ${fmtSeconds(input.seconds)} s, and ${name} makes at most ${max_seconds} s in one request. Shorten it, or make it as more than one piece.`,
    );
  const { english, other, share } = targetShare(input.markdown);
  const characters = english + other;
  if (share > 1)
    found.push(
      `The model prompt is over ${name}'s prompt limit: ${grouped(english)} English characters of ${grouped(max_chars.english)} and ${grouped(other)} others of ${grouped(max_chars.other)} come to ${(Math.ceil(share * 100) / 100).toFixed(2)}, and together they may come to 1 at most. Cut it before it is pasted.`,
    );
  const { from, to } = MODEL_PROMPT_GUIDE;
  const aim = `the ${grouped(from)} to ${grouped(to)} aimed for (a guide, not a limit)`;
  if (input.max_chars === undefined && characters > to)
    found.push(
      `The model prompt has ${grouped(characters)} characters, over ${aim}. Longer is not better: cut what the picture does not need.`,
    );
  if (characters < from && (input.max_chars === undefined || input.max_chars >= from))
    found.push(
      `The model prompt has ${grouped(characters)} characters, under ${aim}. A short piece may need no more; check that every shot says what is seen and heard.`,
    );
  if (input.label !== null && !/\bkling\s*(video\s*)?v?4\.5\b/i.test(input.label))
    found.push(
      `The label says "${input.label.replace(/\s+/g, " ").trim()}", and bungo writes video prompts for ${name} text to video only: its format and limits are the ones used and checked here.`,
    );
  return found;
}

/** What a text is about: a short text repeats another only when both are about the same thing. */
export type About = "look" | "picture" | "camera" | "performance" | "sound" | "negative";

/** A line before it is placed: bungo's own lead words, then the field's text. */
export interface Line {
  from: string;
  lead?: string;
  text: string;
  about: About;
  /** Printed whole whatever repeats it: spoken lines, actions, timed cues, text on screen, the person's anchor and cards. */
  fixed?: boolean;
}

interface Fact {
  key: string;
  about: About;
  from: string;
}

/** A text as it is compared: letters and digits as written, case, spacing and outer punctuation aside. */
function keyOf(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;

/** Long enough to say something by itself: three words, or six characters of a script without spaces. */
function tells(key: string): boolean {
  const dense = [...key.matchAll(DENSE)].length;
  const words = key.replace(DENSE, " ").split(" ").filter(Boolean).length;
  return dense >= 6 || words >= 3 || (dense > 0 && words > 0 && dense / 2 + words >= 3);
}

/**
 * A text in its sentences, each with its own stop. A piece too short to
 * tell anything alone ("Mr.", "Hold;") stays with its neighbour, so no
 * half of a name or a list is ever taken for a repeat.
 */
function sentencesOf(text: string): string[] {
  const pieces = text.split(/(?<=[.!?…;]["'”’)\]]*)(?=\s)|(?<=[。！？；]["'”’)\]」』]*)|(?=\n)/u);
  const out: string[] = [];
  let held = "";
  for (const piece of pieces) {
    held += piece;
    if (!tells(keyOf(held))) continue;
    out.push(held);
    held = "";
  }
  if (held !== "") out.push(`${out.pop() ?? ""}${held}`);
  return out;
}

function factsOf(line: Line): Fact[] {
  return [...new Set([line.text, ...sentencesOf(line.text)].map(keyOf))]
    .filter((key) => key !== "")
    .map((key) => ({ key, about: line.about, from: line.from }));
}

/** The line's part, its lead words before the field's text. */
function part(line: Line, level?: 1): PromptPart {
  return {
    from: line.from,
    text: `${line.lead ?? ""}${line.text}`,
    ...(level ? { level } : {}),
  };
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

/**
 * Put the script's fields in the model prompt's order, each said once
 * (D-82). `look`, `cards` and `negatives` are the lines the full record
 * holds for those sections.
 */
export function buildModelPrompt(input: {
  script: Script;
  piece: PieceSection;
  total: number;
  digits: number;
  placed: readonly PlacedScene[];
  spoken: readonly SpokenItem[];
  look: readonly Omit<Line, "about">[];
  cards: readonly PromptPart[];
  negatives: readonly PromptPart[];
  /** A scene's text on screen, without the reviewer's marker. */
  onScreen: (scene: ScriptScene) => string;
}): ModelPrompt {
  const { script, piece, placed, digits } = input;
  const sec = (n: number): string => fmtSeconds(n, digits);
  const leftOut: LeftOut[] = [];
  const leave = (from: string, text: string, saidIn: string): void => {
    // Where it is still said: never a place that was itself left out.
    const via = leftOut.find((l) => l.from === saidIn && keyOf(l.text) === keyOf(text));
    leftOut.push({ from, text: text.trim(), said_in: via?.said_in ?? saidIn });
  };

  /** The line without what `facts` already say, or null when nothing is left of it. */
  const once = (line: Line, facts: readonly Fact[]): Line | null => {
    if (line.fixed) return line;
    const find = (text: string): Fact | undefined => {
      const key = keyOf(text);
      if (key === "") return undefined;
      return facts.find((f) => f.key === key && (f.about === line.about || tells(key)));
    };
    const whole = find(line.text);
    if (whole) {
      leave(line.from, line.text, whole.from);
      return null;
    }
    const kept: string[] = [];
    for (const piece of sentencesOf(line.text)) {
      const repeat = tells(keyOf(piece)) ? find(piece) : undefined;
      if (repeat) leave(line.from, piece, repeat.from);
      else kept.push(piece);
    }
    const text = kept
      .join("")
      .trim()
      .replace(/[;；]$/u, "");
    return text === "" ? null : { ...line, text };
  };
  /** Place lines in order, each without what the facts, or a line before it, already say. */
  const place = (lines: readonly Line[], facts: Fact[]): Line[] =>
    lines.flatMap((line) => {
      const kept = once(line, facts);
      facts.push(...factsOf(line));
      return kept ? [kept] : [];
    });

  // What holds for the whole piece is said once, before the shots.
  const whole: Fact[] = [];
  const look = place(
    input.look.map((line): Line => ({ ...line, about: "look" })),
    whole,
  );
  const cards = input.cards.map((p) => {
    whole.push(...factsOf({ ...p, about: "look" }));
    return p;
  });
  const shared = sharedCamera(script);
  const sounds = script.scenes.map(soundIn);
  const same = (pick: (s: (typeof sounds)[number]) => string | null | undefined): string | null => {
    const first = pick(sounds[0]);
    return sounds.length > 1 &&
      said(first) &&
      sounds.every((s) => keyOf(pick(s) ?? "") === keyOf(first))
      ? first
      : null;
  };
  const sharedBed = same((s) => s?.bed);
  const sharedMusic = same((s) => s?.music);
  const spokenHere = input.spoken.length > 0;
  const lines: Line[] = [];
  if (shared)
    lines.push({
      from: "scenes[*].camera",
      lead: "Camera in every shot: ",
      text: cameraWords(shared),
      about: "camera",
    });
  if (said(piece.performance))
    lines.push({
      from: "piece.performance",
      lead: "Performance throughout: ",
      text: piece.performance,
      about: "performance",
    });
  if (said(piece.sound))
    lines.push({
      from: "piece.sound",
      lead: "Throughout: ",
      text: piece.sound,
      about: "sound",
    });
  for (const [from, lead, text] of [
    ["sound.bed", "Sound bed: ", script.sound?.bed],
    ["scenes[*].sound.bed", "Sound bed: ", sharedBed],
    ["sound.music", "Music: ", script.sound?.music],
    ["scenes[*].sound.music", "Music: ", sharedMusic],
  ] as const)
    if (said(text)) lines.push({ from, lead, text, about: "sound" });
  const lock = piece.dialogue_lock;
  if (lock?.no_narration)
    lines.push({
      from: "piece.dialogue_lock.no_narration",
      text: "No narration.",
      about: "sound",
      fixed: true,
    });
  if (!spokenHere)
    lines.push({ from: "scenes", text: "No spoken words.", about: "sound", fixed: true });
  else if (lock)
    lines.push({
      from: "piece.dialogue_lock",
      text: "Only the lines given in the shots are spoken, word for word; nothing else is said.",
      about: "sound",
      fixed: true,
    });
  const throughout = place(lines, whole);

  const ordered = spokenOrder(input.spoken);
  let endedAs: Fact[] = [];
  const shots = placed.map((here, k): ModelShot => {
    const { scene, start, end, beats } = here;
    const from = (field: string): string => `scenes.${scene.id}.${field}`;
    const sceneBeats = beatsIn(script, scene);
    /** The beat a second falls in: the last one that has started, seconds within 1e-12 one second (D-81). */
    const beatAt = (second: number): number =>
      Math.max(
        beats.findLastIndex((b) => b.at[0] - second <= 1e-12),
        0,
      );
    /** The second inside its beat, only when it is not simply the beat's start. */
    const when = (second: number): string => {
      const beat = beats[beatAt(second)];
      if (beat && sec(second) === sec(beat.at[0])) return "";
      return sec(second) === sec(end) ? " as the shot ends" : ` at ${sec(second)} s`;
    };
    const timed: Line[][] = beats.map(() => []);
    const untimed: Line[] = [];
    /** A thing with no second of its own belongs to the shot, or to its only beat. */
    const put = (index: number | null, line: Line): void => {
      (index !== null ? timed[index] : beats.length === 1 ? timed[0] : untimed)?.push(line);
    };

    const camera: SceneCamera | null = scene.camera ? { ...scene.camera } : null;
    if (camera && shared) blank(camera, shared);
    for (const { index } of beats) {
      const beat = sceneBeats[index];
      if (!said(beat?.camera)) continue;
      const through = beat.camera_through;
      const last = through === "end" ? beats.length - 1 : (through ?? index);
      let move = beat.camera;
      if (camera && said(camera.camera_move) && keyOf(camera.camera_move) === keyOf(beat.camera)) {
        // The same move in both places: the shot says it when it runs the
        // whole shot, else the beat, which also says when.
        if (index === 0 && last === beats.length - 1) {
          leave(from(`beats[${index}].camera`), beat.camera, from("camera"));
          continue;
        }
        leave(from("camera.camera_move"), camera.camera_move, from(`beats[${index}].camera`));
        // What the move follows goes with it.
        if (said(camera.motivation)) move = `${inner(move)} — ${inner(camera.motivation)}`;
        camera.camera_move = "";
        camera.motivation = "";
      }
      const on = last - index;
      const runs =
        on <= 0
          ? ""
          : last === beats.length - 1
            ? ", on to the end of the shot"
            : on === 1
              ? ", on through the next beat"
              : `, on through the next ${on} beats`;
      put(index, {
        from: from(`beats[${index}].camera`),
        lead: `Camera${runs}: `,
        text: sentence(move),
        about: "camera",
      });
    }
    for (const { index } of beats) {
      const performance = sceneBeats[index]?.performance;
      if (said(performance))
        put(index, {
          from: from(`beats[${index}].performance`),
          lead: "Performance: ",
          text: performance,
          about: "performance",
        });
    }
    const spoken = ordered.filter((item) => item.scene === k);
    const secondOf = (item: SpokenItem): number | null =>
      // A line is shown inside the scene that speaks it (D-73).
      item.at === null ? null : Math.min(Math.max(item.at, start), end);
    const sound = soundIn(scene);
    for (const [c, cue] of (sound?.cues ?? []).entries()) {
      const second =
        typeof cue.at === "number"
          ? start + cue.at
          : (spoken
              .map((i) => (i.line.includes(cue.on ?? "") ? secondOf(i) : null))
              .find((s) => s !== null) ?? null);
      put(second === null ? null : beatAt(second), {
        from: from(`sound.cues[${c}]`),
        lead:
          typeof cue.at === "number"
            ? `Sound${when(start + cue.at)}: `
            : `Sound on "${cue.on ?? ""}": `,
        text: cue.sound,
        about: "sound",
        fixed: true,
      });
    }
    for (const { index } of beats) {
      const heard = sceneBeats[index]?.sound;
      if (said(heard))
        put(index, {
          from: from(`beats[${index}].sound`),
          lead: "Sound: ",
          text: heard,
          about: "sound",
        });
    }
    for (const item of spoken) {
      const second = secondOf(item);
      put(second === null ? null : beatAt(second), {
        from: item.kind === "narration" ? from("voiceover") : from(`dialogue[${item.entry ?? 0}]`),
        text: `${item.kind === "narration" ? "Narration" : (item.speaker ?? "")}${second === null ? "" : when(second)}: "${item.line}"`,
        about: "sound",
        fixed: true,
      });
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
      return {
        from: from(`camera.${field}`),
        ...(words.joined ? {} : { lead: own }),
        text: sentence(words.text),
        about: "camera",
        fixed: true,
      };
    };
    const before = placed[k - 1]?.scene;
    const entry = scene.camera?.transition_in;
    const exitBefore = before?.camera?.transition_out;
    const next = placed[k + 1]?.scene;
    const exit = scene.camera?.transition_out;
    const entryNext = next?.camera?.transition_in;
    // One cut is said once: by the shot that says more of it, else by the one it ends.
    const enter =
      before && covers(exitBefore, entry)
        ? (leave(
            from("camera.transition_in"),
            entry ?? "",
            `scenes.${before.id}.camera.transition_out`,
          ),
          null)
        : way("transition_in", "starts with", "Into this shot: ");
    const leaveBy =
      next && !covers(exit, entryNext) && covers(entryNext, exit)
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
        made.push({
          from: `seams[${n}]`,
          lead: `${at}: `,
          text: words,
          about: "camera",
          fixed: true,
        });
      if (said(seam.sound))
        made.push({
          from: `seams[${n}].sound`,
          lead: opens
            ? "Sound as it opens: "
            : seam.to === null
              ? "Sound as it ends: "
              : "Sound over the cut: ",
          text: seam.sound,
          about: "sound",
          fixed: true,
        });
      return made.map((line) => ({ line, opens }));
    });

    // What holds for the whole shot first, then each beat, then the
    // picture and the states, which leave out what a beat already shows.
    const facts = [...whole];
    const words = camera ? cameraWords({ ...camera, transition_in: "", transition_out: "" }) : "";
    const ofShot: Line[] = [];
    if (words !== "")
      ofShot.push({ from: from("camera"), lead: "Camera: ", text: words, about: "camera" });
    const onScreen = input.onScreen(scene);
    if (onScreen.trim() !== "")
      ofShot.push({
        from: from("on_screen"),
        lead: "On screen: ",
        text: onScreen,
        about: "picture",
        fixed: true,
      });
    for (const [field, lead] of [
      ["bed", "Sound bed: "],
      ["music", "Music: "],
    ] as const) {
      const text = sound?.[field];
      if (said(text) && !(field === "bed" ? sharedBed : sharedMusic))
        ofShot.push({ from: from(`sound.${field}`), lead, text, about: "sound" });
    }
    const held = place([...ofShot, ...untimed], facts);
    const beatParts: PromptPart[] = [];
    const shown: Fact[] = [];
    for (const [b, { at, index }] of beats.entries()) {
      const action: Line = {
        from: from(`beats[${index}].action`),
        lead: b === 0 ? "Action: " : `From ${sec(at[0])} s: `,
        text: sceneBeats[index]?.action ?? "",
        about: "picture",
        fixed: true,
      };
      const inBeat = [...facts];
      const [first, ...rest] = place([action, ...(timed[b] ?? [])], inBeat);
      if (first) beatParts.push(part(first), ...rest.map((line) => part(line, 1)));
      shown.push(...inBeat.slice(facts.length));
    }
    facts.push(...shown);
    const picture = place(
      [{ from: from("picture"), text: scene.picture, about: "picture" }],
      facts,
    );
    const state = stateIn(script, scene);
    const started = said(state?.start)
      ? place(
          [
            {
              from: from("state.start"),
              lead: "As the shot starts: ",
              text: state.start,
              about: "picture",
            },
          ],
          // A shot that starts as the one before it ended says so once.
          [...facts, ...endedAs],
        )
      : [];
    const endLine: Line | null = said(state?.end)
      ? { from: from("state.end"), lead: "As the shot ends: ", text: state.end, about: "picture" }
      : null;
    // A prop that ends the shot as it started it is said at the start.
    const startFacts: Fact[] = said(state?.start)
      ? factsOf({ from: from("state.start"), text: state.start, about: "picture" })
      : [];
    const ended = endLine ? place([endLine], [...facts, ...startFacts]) : [];
    endedAs = endLine ? factsOf(endLine) : [];
    const seamLines = (opens: boolean): Line[] =>
      seams.filter((s) => s.opens === opens).map((s) => s.line);
    return {
      title: `Shot ${k + 1} (${sec(start)}–${sec(end)} s)`,
      scene: scene.id,
      seconds: [start, end],
      parts: [
        ...[...picture, ...(enter ? [enter] : []), ...seamLines(true), ...held, ...started].map(
          (line) => part(line),
        ),
        ...beatParts,
        ...[...ended, ...(leaveBy ? [leaveBy] : []), ...seamLines(false)].map((line) => part(line)),
      ],
    };
  });

  // The negatives stay short: each thing once, the person's standing ones first.
  const forbidden: Fact[] = [];
  const negatives = place(
    input.negatives.map((p): Line => ({ from: p.from, text: inner(p.text), about: "negative" })),
    forbidden,
  );
  const ofKind = (heard: boolean): PromptPart[] =>
    throughout.filter((line) => (line.about === "sound") === heard).map((line) => part(line));
  const sections: ModelSection[] = [
    { key: "art-direction", title: "Art direction", parts: look.map((line) => part(line)) },
    { key: "cards", title: "Characters and props", parts: cards },
    { key: "shots", title: "Shots", parts: ofKind(false), shots },
    // Sound that holds for the whole piece has its own section, as the
    // target's own template has (D-83); a sound of a moment is in its shot.
    { key: "audio", title: "Audio", parts: ofKind(true) },
    { key: "negatives", title: "Negatives", parts: negatives.map((line) => part(line)) },
  ];
  const length = `One video of ${sec(input.total)} seconds`;
  return {
    opening:
      shots.length === 1
        ? `${length}: one continuous take, no cut.`
        : `${length}, ${shots.length} shots.`,
    sections: sections.filter((s) => s.parts.length > 0 || (s.shots ?? []).length > 0),
    left_out: leftOut,
  };
}

/** Whether a handover `a` says all that `b` does: the same words, or the same with more after them. */
function covers(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!said(a) || !said(b)) return false;
  const bare = (text: string): string => keyOf(kindWords(text)).replace(/^(a|an|the) /, "");
  return bare(a) === bare(b) || bare(a).startsWith(`${bare(b)} `);
}

const SHARED_FIELDS = ["lens", "focus", "light"] as const;

/** The camera settings every shot gives in the same words, or null: said once, not per shot. */
function sharedCamera(script: Script): SceneCamera | null {
  const cameras = script.scenes.map((scene) => scene.camera);
  const [first] = cameras;
  if (!first || cameras.length < 2 || cameras.some((c) => !c)) return null;
  const all = (key: (c: SceneCamera) => string): boolean =>
    key(first) !== "" && cameras.every((c) => key(c as SceneCamera) === key(first));
  const text = (value: string | null | undefined): string => (said(value) ? keyOf(value) : "");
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
function bullets(parts: readonly PromptPart[]): string[] {
  return parts.flatMap((p) => {
    const indent = p.level === 1 ? "  " : "";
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

/** A negative that already says no, in the words a model is given. */
const SAYS_NO =
  /^(no|not|never|none|nothing|nobody|without|avoid|do not|don['’]t)\b|^[不無无沒没禁別别勿]|^避免/i;

/**
 * The negatives on one short line (D-82, D-83). Things are listed as what
 * is not there; a text that says no itself ("no subtitles") stands as
 * written, so neither reads as its opposite.
 */
function negativeLine(texts: readonly string[]): string {
  const things = texts.filter((text) => !SAYS_NO.test(text));
  const said = texts.filter((text) => SAYS_NO.test(text));
  return [
    ...(things.length > 0 ? [sentence(`None of these, seen or heard: ${things.join("; ")}`)] : []),
    ...(said.length > 0 ? [sentence(said.join("; "))] : []),
  ].join(" ");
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
  /** The file that holds the model prompt. */
  paste: string;
}

/** The alignment sheet as Markdown: for the person, never for the model (D-82). */
export function alignmentMarkdown(input: AlignmentInput): string {
  const { model } = input;
  const shots = model.sections.flatMap((s) => s.shots ?? []);
  const plain = (texts: readonly string[]): string[] =>
    bullets(texts.map((text) => ({ from: "", text })));
  const lines = [
    `# ${input.title}`,
    "",
    `This sheet is for you, not for the video model. The text to paste is ${input.paste}.`,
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
      "## Left out of the model prompt, because it already says it",
      "",
      ...plain(model.left_out.map((l) => `"${l.text}" (${l.from}): said in ${l.said_in}`)),
    );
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
