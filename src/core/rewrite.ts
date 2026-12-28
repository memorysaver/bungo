/**
 * Rewrite: from the base copy already accepted (or a draft variant), write
 * the piece again in another genre, aligned to a named person's voice.
 * D-33, D-34, D-35.
 *
 * The style is a word told to the agents, never a hard-coded list and never
 * branched on in code. Alignment is the reviewer's own run: it checks the
 * script reads in the named person's voice first — concrete markers, with
 * exact spans the host looks up in its own copy of the script — then the
 * goal, the fact gate, and, second, visual consistency. A marker with no
 * composed voice skill behind it stays unconfirmed, never a pass.
 */
import { type DraftStepDef, type DraftStepId, type ReactionRecord } from "./draft.ts";
import { digestJson } from "./digest.ts";
import { quotedInMaterial } from "./feedback.ts";
import { fromPerson, type Story } from "./next.ts";
import {
  type Beat,
  beatsOf,
  colourOk,
  type DialogueLine,
  dialogueOf,
  fmtSeconds,
  type PieceSection,
  pieceOf,
  resolveSpoken,
  type SceneState,
  sceneSoundOf,
  spokenOrder,
  secondsOf,
  stateOf,
  type VideoModeOptions,
  videoScriptProblems,
} from "./videoscript.ts";

/** The file the rewrite step hands in. */
export const SCRIPT_FILE = "script.json";
/** The file the align step hands in. */
export const ALIGNMENT_FILE = "alignment.json";
/** The frames file the cinematographer hands in under a shot book (D-54). */
export const FRAMES_FILE = "frames.json";
/** The frame sheet the host files with a shot-book rewrite (D-54). */
export const FRAME_SHEET_FILE = "frame-sheet.json";

/** The shape of a script, as the agents are told it. */
export const REWRITE_SCRIPT_SHAPE =
  "{\n" +
  '  "schema": "bungo-script/v1",\n' +
  '  "goal_ref": "<the id of the goal the script is for>",\n' +
  '  "scenes": [\n' +
  "    {\n" +
  '      "id": "scene-1",\n' +
  '      "picture": "<what the viewer sees>",\n' +
  '      "voiceover": "<the words spoken over it, or null when nothing is narrated>",\n' +
  '      "timing_seconds": "<how long it lasts, in seconds, as a number>",\n' +
  '      "on_screen": "<text shown on screen, or null>"\n' +
  "    }\n" +
  "  ]\n" +
  "}";

/**
 * The script shape of the single-shot video prompt mode (D-67): the v1
 * script with its whole-piece section, beats inside every scene, spoken
 * dialogue and the dialogue lock. bungo assembles the prompt from these
 * fields; the writer never writes the prompt text itself.
 */
export const REWRITE_SCRIPT_SHAPE_VIDEO =
  "{\n" +
  '  "schema": "bungo-script/v1",\n' +
  '  "goal_ref": "<the id of the goal the script is for>",\n' +
  '  "piece": {\n' +
  '    "total_seconds": "<the whole piece, in whole seconds, as a number: the scenes add up to it>",\n' +
  '    "art_direction": "<what this piece adds to the art-direction anchor, once for the whole piece, never in a scene>",\n' +
  '    "cards": ["<the id of a card of the rules layers that appears in the piece>"],\n' +
  '    "extra_cards": [{ "id": "<short id>", "kind": "<a free word: character, prop, place>", "names": "<who or what>", "text": "<how it looks and moves, once>", "expressions": [{ "name": "<a free word>", "text": "<how the face reads>" }] }],\n' +
  '    "performance": "<the acting register and timing of the whole piece>",\n' +
  '    "sound": "<the sound of the whole piece: ambience, music, what is never heard>",\n' +
  '    "negatives": ["<a concrete thing that appears nowhere in the piece>", { "text": "<a thing that appears nowhere>", "except": "<when a beat needs it, or null>" }],\n' +
  '    "continuity": { "space": "<the layout of the place and which way the action moves on screen, kept across cuts, or null>", "light": "<where the light comes from, relative to the set, or null>", "hands": "<which hand holds what, or null>" },\n' +
  '    "dialogue_lock": { "no_narration": true, "lines": [{ "speaker": "<who>", "line": "<the exact words>", "at_seconds": "<optional: the second of the piece it is spoken in>" }] },\n' +
  '    "punchline": { "seconds": ["<from>", "<to>"], "setup": "<what the viewer is led to expect>", "escalation": "<how it builds, or null>", "silence": "<the pause before the beat, or null>", "beat": "<the turn that lands>", "reaction": "<the reaction held after it>", "callback": "<what earlier it pays off, or null>" }\n' +
  "  },\n" +
  '  "scenes": [\n' +
  "    {\n" +
  '      "id": "scene-1",\n' +
  '      "picture": "<what the viewer sees in this shot>",\n' +
  '      "voiceover": "<the words narrated over it, or null when nothing is narrated>",\n' +
  '      "timing_seconds": "<how long it lasts, as a whole number of seconds>",\n' +
  '      "on_screen": "<text shown on screen, or null>",\n' +
  '      "state": { "start": "<objects, hands and props as the shot starts, or null>", "end": "<as it ends, or null>" },\n' +
  '      "beats": [\n' +
  '        { "seconds": [0, 2], "action": "<what happens, as the camera sees it>", "camera": "<the move, by its name, in a short phrase, no seconds; or null>", "camera_through": "<null; or the index of a later beat of this scene, counting from 0, or \\"end\\", when the move runs on>", "performance": "<what the face and the body visibly do, and when; or null>", "sound": "<what is heard, or null>", "keyframe": "<true on the one beat of the scene that has to fall on its second, a whole one; else null>" },\n' +
  '        { "duration": "<seconds, as a number>", "action": "<what happens next>", "camera": null, "performance": null, "sound": null }\n' +
  "      ],\n" +
  '      "dialogue": [{ "speaker": "<who>", "line": "<the exact words, as locked>", "at_seconds": "<seconds from the scene\'s start>" }]\n' +
  "    }\n" +
  "  ]\n" +
  "}";

/** The camera section of one scene, as the cinematographer is told it (D-46). */
export const CAMERA_SHAPE =
  '      "camera": {\n' +
  '        "shot_size": "<extreme close-up, close-up, medium, wide, extreme wide, ...>",\n' +
  '        "camera_move": "<dolly in, truck left, crane up, orbit, locked off, ...>",\n' +
  '        "motivation": "<what the move follows or reveals>",\n' +
  '        "lens": "<focal length or field of view, and what it does to the space>",\n' +
  '        "focus": "<where focus sits and how it moves; depth behaviour>",\n' +
  '        "transition_in": "<how this shot is entered from the previous one>",\n' +
  '        "transition_out": "<how it hands over to the next>",\n' +
  '        "vfx": { "technique": "<one of the configured techniques>", "serves": "<the technical detail it explains>" },\n' +
  '        "light": "<light source, direction and colour behaviour>"\n' +
  "      }";

/** The script shape with a camera section on every scene (D-43, D-46). */
export const REWRITE_SCRIPT_SHAPE_WITH_CAMERA = REWRITE_SCRIPT_SHAPE.replace(
  '      "on_screen": "<text shown on screen, or null>"\n',
  '      "on_screen": "<text shown on screen, or null>",\n' + CAMERA_SHAPE + "\n",
);

/** The v2 camera section under a shot book (D-51): colour named, seams own handovers. */
export const CAMERA_V2_SHAPE =
  '      "camera": {\n' +
  '        "shot_size": "<extreme close-up, close-up, medium, wide, extreme wide, ...>",\n' +
  '        "camera_move": "<dolly in, truck left, crane up, orbit, locked off, ...>",\n' +
  '        "motivation": "<what the move follows or reveals>",\n' +
  '        "lens": "<focal length or field of view, and what it does to the space>",\n' +
  '        "focus": "<where focus sits and how it moves; depth behaviour>",\n' +
  '        "vfx": { "technique": "<one of the configured techniques>", "serves": "<the technical detail it explains>" },\n' +
  '        "light": "<this scene\'s source and direction, and the surfaces it falls on>",\n' +
  '        "colour": {\n' +
  '          "dominant": "<what owns the frame in this scene, in the anchor\'s own colour words>",\n' +
  '          "accent": "<what only punctuates, and where in frame>",\n' +
  '          "rest": "<what every other colour does here>",\n' +
  '          "departures": [{ "knob": "<dominant|accents|saturation|contrast|blacks|highlights>", "to": "<what it becomes>", "why": "<what in this scene asks for it>" }]\n' +
  "        }\n" +
  "      }";

/** The v2 script shape under a shot book (D-51 to D-53). */
export const REWRITE_SCRIPT_SHAPE_V2 =
  "{\n" +
  '  "schema": "bungo-script/v2",\n' +
  '  "goal_ref": "<the id of the goal the script is for>",\n' +
  '  "sound": { "bed": "<the ambience under the whole piece, or null>", "music": "<where music enters, is fullest and leaves, by scene id, or null>" },\n' +
  '  "seams": [\n' +
  '    { "from": null, "to": "scene-1", "kind": "<one of the configured transition kinds>", "carries": "<what takes the eye or ear across>", "state": "<the one state the first scene starts in>", "sound": "<the sound across the seam, or null>" }\n' +
  "  ],\n" +
  '  "scenes": [\n' +
  "    {\n" +
  '      "id": "scene-1",\n' +
  '      "picture": "<what the viewer sees, exactly as the writer wrote it>",\n' +
  '      "voiceover": "<exactly as the writer wrote it>",\n' +
  '      "timing_seconds": "<exactly as the writer wrote it>",\n' +
  '      "on_screen": "<exactly as the writer wrote it, or null>",\n' +
  '      "sound": { "bed": "<what the bed does under this scene>", "cues": [{ "at": 2, "sound": "<what is heard>", "serves": "<what it carries>" }, { "on": "<exact words from the voiceover>", "sound": "<what is heard>", "serves": "<what it carries>" }], "music": "<enters, holds, ducks, leaves, or null>" },\n' +
  CAMERA_V2_SHAPE +
  "\n    }\n  ]\n}";

/** The frames file shape under a shot book (D-54). */
export const FRAMES_SHAPE =
  "{\n" +
  '  "schema": "bungo-frames/v1",\n' +
  '  "goal_ref": "<the id of the goal the script is for>",\n' +
  '  "frames": [\n' +
  "    {\n" +
  '      "id": "scene-1.start (end frames scene-1.end, key frames scene-1.key-<word>)", "scene": "scene-1", "moment": "start", "at_seconds": 0, "same_as": null,\n' +
  '      "cards": ["<lock card id>"], "reference_images": ["<reference image input name>"],\n' +
  '      "composition": "<shot size, camera height and direction, where each subject sits, what is left empty; lens as its effect on the space>",\n' +
  '      "content": "<what is in the frame at this instant, each subject, position, facing, lit and dark>",\n' +
  '      "depth": "<foreground, midground, background>",\n' +
  '      "light": "<this frame\'s source and direction, and the surfaces it falls on>",\n' +
  '      "colour": { "dominant": "<as the scene>", "accent": "<as the scene>", "rest": "<as the scene>" },\n' +
  '      "keep_clear": "<the region left empty for on-screen text, or null>",\n' +
  '      "negatives": ["<a concrete thing that must not appear in this frame>"]\n' +
  "    }\n  ]\n}";

/** The one transition the alignment shape shows when no script is known; replaced by the script's own list. */
const TRANSITION_EXAMPLE =
  '[{ "from": null, "to": "scene-1", "holds": "yes", "note": "<short; when no, what the listener cannot carry across>" }]';

/** One handover between two scenes; null stands for the opening or the ending. */
export interface Handover {
  from: string | null;
  to: string | null;
}

/** Every handover of a script, in order: the opening, each adjacent pair, the ending (D-57). */
export function handoversOf(scenes: readonly string[]): Handover[] {
  return [null, ...scenes].map((from, i) => ({ from, to: scenes[i] ?? null }));
}

/** The handovers as the reviewer is to hand them in, one line each. */
function handoverList(handovers: readonly Handover[], note: string): string {
  const lines = handovers.map(
    (pair) =>
      `      { "from": ${JSON.stringify(pair.from)}, "to": ${JSON.stringify(pair.to)}, "holds": "<yes|no>", "note": "${note}" }`,
  );
  return `[\n${lines.join(",\n")}\n    ]`;
}

/**
 * One end of a handover as a reviewer wrote it (D-103). The opening and the
 * ending are null; left out, or named by the word the host itself uses for
 * them, they mean the same, unless a scene of the script has that very id.
 * Undefined is something that names no end at all.
 */
function handoverEnd(
  value: unknown,
  word: "opening" | "ending",
  scenes: readonly string[],
): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return undefined;
  return !scenes.includes(value) && value.trim().toLowerCase() === word ? null : value;
}

/**
 * What is wrong with a list of verdicts that needs one per handover. A
 * verdict that is there under another name says so, so the next attempt
 * mends that and not something else (D-103).
 */
function handoverProblems(
  entries: readonly unknown[],
  expected: readonly Handover[],
  words: { list: string; seam: string; opening: string; ending: string },
): string[] {
  const scenes = expected.flatMap((pair) => (pair.from === null ? [] : [pair.from]));
  const read = entries.filter(isRecord).map((entry) => ({
    entry,
    from: handoverEnd(entry["from"], "opening", scenes),
    to: handoverEnd(entry["to"], "ending", scenes),
  }));
  const problems: string[] = [];
  for (const pair of expected) {
    const name = `${pair.from ?? words.opening} -> ${pair.to ?? words.ending}`;
    const found = read.find((e) => e.from === pair.from && e.to === pair.to);
    if (found === undefined) {
      const near = read.find(
        (e) =>
          e.from === pair.from &&
          !expected.some((other) => other.from === e.from && other.to === e.to),
      );
      problems.push(
        `alignment ${words.list} has no verdict for ${words.seam}${name}${
          near === undefined
            ? ""
            : `: the entry from ${pair.from ?? words.opening} has "to": ${shown(near.entry["to"])}, and it must be "to": ${JSON.stringify(pair.to)}`
        }`,
      );
    } else if (holdsOf(found.entry["holds"]) === null || !nonEmpty(found.entry["note"]))
      problems.push(
        `alignment ${words.list} verdict for ${name} needs holds yes or no, and a note`,
      );
  }
  return problems;
}

/** A value an agent handed in, short enough to be quoted back in a problem. */
function shown(value: unknown): string {
  const text = value === undefined ? "nothing" : JSON.stringify(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

/** The shape of an alignment, as the agents are told it. */
export const ALIGNMENT_SHAPE =
  "{\n" +
  '  "schema": "bungo-alignment/v1",\n' +
  '  "goal_ref": "<the id of the goal the rewrite is for>",\n' +
  '  "voice": {\n' +
  '    "fit": "<yes|partly|no>",\n' +
  '    "notes": "<short>",\n' +
  '    "markers": [\n' +
  "      {\n" +
  '        "marker": "<diction, rhythm, sentence shape or device>",\n' +
  '        "found": "<the exact span in the script it rests on, or null>",\n' +
  '        "note": "<short>"\n' +
  "      }\n" +
  "    ]\n" +
  "  },\n" +
  '  "goal": { "fit": "<yes|partly|no>", "notes": "<short>" },\n' +
  '  "facts": {\n' +
  '    "kept": ["<a fact-locked number or claim, as written in the script>"],\n' +
  '    "missing": ["<a fact-locked number or claim the script dropped>"],\n' +
  '    "invented": ["<a claim the script states that the material does not source>"]\n' +
  "  },\n" +
  '  "fluency": {\n' +
  '    "fit": "<yes|partly|no>",\n' +
  '    "notes": "<short: read the whole voiceover aloud in order; does it flow as speech?>",\n' +
  '    "breaks": ["<a fragment sentence, a missing logic bridge, an unclear pronoun or negation, tense or modality that overstates, or a repetition, quoted exactly>"],\n' +
  `    "transitions": ${TRANSITION_EXAMPLE}\n` +
  "  },\n" +
  '  "visuals": { "mismatches": ["<a visual direction the words contradict, or an on-screen text nobody says or shows>"] },\n' +
  '  "left_out": ["<a gap the script left out, by claim id>"]\n' +
  "}";

/** The continuity section an alignment gains when the rewrite is bound to a series bible (D-39, D-42). */
export const ALIGNMENT_CONTINUITY_SHAPE =
  '  "continuity": {\n' +
  '    "fit": "<yes|partly|no>",\n' +
  '    "notes": "<short>",\n' +
  '    "breaks": [\n' +
  '      "<an opening that does not follow the previous episode\'s ending, an ending that does not hand off to the next, or a detail this episode explains that the bible gives to another>"\n' +
  "    ]\n" +
  "  }";

/** The alignment shape with its continuity section, for an episode rewrite. */
export const ALIGNMENT_SHAPE_WITH_CONTINUITY = `${ALIGNMENT_SHAPE.slice(0, -1)},\n${ALIGNMENT_CONTINUITY_SHAPE}\n}`;

/** The camera section an alignment gains when the rewrite was cinematographed (D-47). */
export const ALIGNMENT_CAMERA_SHAPE =
  '  "camera": {\n' +
  '    "fit": "<yes|partly|no>",\n' +
  '    "notes": "<short>",\n' +
  '    "breaks": [\n' +
  '      "<a shot that teleports out of the continuous space, an effect that contradicts the physics, or a shot that does not serve the hook>"\n' +
  "    ]\n" +
  "  }";

/** The sound and frames sections an alignment gains under a shot book (D-52, D-54). */
export const ALIGNMENT_SOUND_SHAPE =
  '  "sound": { "fit": "<yes|partly|no>", "notes": "<short>", "breaks": ["<a bed that breaks, a cue serving nothing, a sound stating an unsourced fact>"] }';
export const ALIGNMENT_FRAMES_SHAPE =
  '  "frames": { "fit": "<yes|partly|no>", "notes": "<short>", "breaks": ["<a frame adding what the picture does not have, restating the look, or holding legible text>"] }';

/** The section an alignment gains in the single-shot video prompt mode (D-67). */
export const ALIGNMENT_VIDEO_PROMPT_SHAPE =
  '  "video_prompt": { "fit": "<yes|partly|no>", "notes": "<short>", "breaks": ["<a beat off its seconds, a camera move named loosely or unmotivated, a performance with no timing, a line outside the lock, a vague negative, a punchline that does not land in the last seconds, a global setting written into a scene>"] }';

/** The alignment shape for a cinematographed rewrite, with continuity when it is also an episode. */
export function alignmentShape(has: {
  continuity: boolean;
  camera: boolean;
  shotBook?: boolean;
  videoPrompt?: boolean;
  /** The scenes of the script being aligned, in order: every handover is then listed (D-103). */
  scenes?: readonly string[];
}): string {
  const listed = has.scenes !== undefined && has.scenes.length > 0 ? handoversOf(has.scenes) : null;
  const parts = [
    (listed === null
      ? ALIGNMENT_SHAPE
      : ALIGNMENT_SHAPE.replace(TRANSITION_EXAMPLE, () =>
          handoverList(listed, "<short; when no, what the listener cannot carry across>"),
        )
    ).slice(0, -1),
  ];
  if (has.continuity) parts.push(ALIGNMENT_CONTINUITY_SHAPE);
  if (has.camera) {
    // Under a shot book the camera section gains one verdict per seam
    // (D-53); pairs is the alignment's only list of objects.
    parts.push(
      has.shotBook
        ? ALIGNMENT_CAMERA_SHAPE.replace(
            "    ]\n  }",
            () =>
              `    ],\n    "pairs": ${
                listed === null
                  ? '[{ "from": null, "to": "scene-1", "holds": "yes", "note": "<short; when no, what does not carry>" }]'
                  : handoverList(listed, "<short; when no, what does not carry>")
              }\n  }`,
          )
        : ALIGNMENT_CAMERA_SHAPE,
    );
  }
  if (has.shotBook) parts.push(ALIGNMENT_SOUND_SHAPE, ALIGNMENT_FRAMES_SHAPE);
  if (has.videoPrompt) parts.push(ALIGNMENT_VIDEO_PROMPT_SHAPE);
  return `${parts.join(",\n")}\n}`;
}

/** One scene's colour under a shot book (D-51): who owns the frame. */
export interface SceneColour {
  dominant: string;
  accent: string;
  rest: string;
  departures: { knob: string; to: string; why: string }[];
}

/** How one scene is shot, as the cinematographer designs it (D-46, D-51). */
export interface SceneCamera {
  shot_size: string;
  camera_move: string;
  motivation: string;
  lens: string;
  focus: string;
  /** v1 only; under a shot book the seam owns the handover (D-53). */
  transition_in?: string;
  transition_out?: string;
  /** The effect and the technical detail it explains; null when the shot needs none. */
  vfx: { technique: string; serves: string } | null;
  light: string;
  /** v2 only (D-51). */
  colour?: SceneColour;
}

/** One sound cue in a scene (D-52): at a second, or on a quoted voiceover span. */
export interface SoundCue {
  /** Seconds from the scene start; a quoted span here is read as on. */
  at?: number | string;
  on?: string;
  sound: string;
  serves: string;
}

/** One scene's sound under a shot book (D-52). */
export interface SceneSound {
  bed: string;
  cues: SoundCue[];
  music: string | null;
}

/** The piece's sound under a shot book (D-52). */
export interface ScriptSound {
  bed: string | null;
  music: string | null;
}

/** One handover between adjacent scenes (D-53); n scenes have n + 1 seams. */
export interface Seam {
  from: string | null;
  to: string | null;
  kind: string;
  carries: string;
  state: string;
  sound: string | null;
}

/** One scene of a rewritten script. */
export interface ScriptScene {
  id: string;
  picture: string;
  voiceover: string;
  timing_seconds: string;
  on_screen: string | null;
  /** How the scene is shot; present when a cinematographer designed it (D-43). */
  camera?: SceneCamera;
  /** The scene's sound; present under a shot book (D-52). */
  sound?: SceneSound;
  /**
   * What happens inside the scene, second by second (D-67), and the lines
   * spoken in it. Held as filed: read them only through `beatsIn` and
   * `linesIn`, which give them only for a script that carries `piece`
   * (D-71); outside that, they are another key the host passes through
   * and never reads, as 0.22.1 did.
   */
  beats?: unknown;
  dialogue?: unknown;
  /**
   * What the scene's objects, hands and props are at its start and end
   * (D-73). Held as filed; read it only through `stateIn`.
   */
  state?: unknown;
}

/** A scene's state, when its script carries `piece` (D-73); else none. */
export function stateIn(script: Pick<Script, "piece">, scene: ScriptScene): SceneState | undefined {
  return script.piece === undefined ? undefined : stateOf(scene.state);
}

/** A scene's beats, when its script carries `piece` (D-71); else none. */
export function beatsIn(script: Pick<Script, "piece">, scene: ScriptScene): Beat[] {
  return script.piece === undefined ? [] : (beatsOf(scene.beats) ?? []);
}

/**
 * A scene's spoken lines, when its script carries `piece` (D-71); else
 * none. Outside it a line nobody checked never becomes copy: not in the
 * script's text, the fact check or the accepted copy.
 */
export function linesIn(script: Pick<Script, "piece">, scene: ScriptScene): DialogueLine[] {
  return script.piece === undefined ? [] : (dialogueOf(scene.dialogue) ?? []);
}

/** One spoken thing of a scene, as a person reads it (D-78). */
export type SpokenLine =
  | { kind: "narration"; line: string }
  | { kind: "dialogue"; entry: DialogueLine };

/**
 * A scene's narration and spoken lines in the order they are spoken (D-78).
 * On a script that carries `piece`, by the second the dialogue lock's
 * resolution places each at (the scene's start when only the scene is
 * known), as the prompt orders them; equal seconds keep the order below.
 * On any other script, and wherever the resolution does not account for
 * every line, as before: the narration, then the dialogue.
 */
export function spokenIn(script: Script, index: number): SpokenLine[] {
  const scene = script.scenes[index];
  if (!scene) return [];
  const lines = linesIn(script, scene);
  const asWritten: SpokenLine[] = [
    // On a script that carries piece, a voiceover of only spaces narrates
    // nothing, as the lock's resolution reads it (D-79); any other script
    // shows its voiceover as before.
    ...((script.piece === undefined ? scene.voiceover : scene.voiceover.trim()) !== ""
      ? [{ kind: "narration" as const, line: scene.voiceover }]
      : []),
    ...lines.map((entry) => ({ kind: "dialogue" as const, entry })),
  ];
  if (script.piece === undefined || asWritten.length < 2) return asWritten;
  // In the one order the prompt and every reader use (D-81).
  const items = spokenOrder(
    resolveSpoken(script as unknown as Record<string, unknown>).items,
  ).filter((item) => item.scene === index);
  if (items.length !== asWritten.length) return asWritten;
  const ordered = items.map((item) =>
    asWritten.find((spoken) =>
      item.kind === "narration"
        ? spoken.kind === "narration"
        : spoken.kind === "dialogue" && lines[item.entry ?? -1] === spoken.entry,
    ),
  );
  return ordered.every((spoken) => spoken !== undefined) ? (ordered as SpokenLine[]) : asWritten;
}

/** A rewritten script: scenes, picture, voiceover, timing, on-screen text. */
export interface Script {
  schema: "bungo-script/v1" | "bungo-script/v2";
  goal_ref: string | null;
  scenes: ScriptScene[];
  /** v2 only (D-52). */
  sound?: ScriptSound;
  /** v2 only (D-53). */
  seams?: Seam[];
  /** The whole-piece section (D-67): global settings, written once. */
  piece?: PieceSection;
}

/** The anchor of a lock-cards file (D-50): the look, written once by a person. */
export interface LockAnchor {
  format: string;
  light: string;
  colour: {
    dominant: string;
    accents: string;
    saturation: string;
    contrast: string;
    blacks: string;
    highlights: string;
  };
  texture: string;
  sound: string | null;
  negatives: string[];
}

/** One lock card (D-50): a recurring subject, place or graphic, locked in text and pictures. */
export interface LockCard {
  id: string;
  names: string;
  text: string;
  reference_images: string[];
}

/** A project's lock-cards file (D-50). */
export interface LockCards {
  schema: "bungo-lock-cards/v1";
  anchor: LockAnchor;
  cards: LockCard[];
}

/** One frame of the frames file (D-54): a still the scene starts, ends or passes through. */
export interface Frame {
  id: string;
  scene: string;
  moment: "start" | "end" | "key";
  at_seconds: number;
  same_as: string | null;
  cards?: string[];
  reference_images?: string[];
  composition?: string;
  content?: string;
  depth?: string;
  light?: string;
  colour?: { dominant: string; accent: string; rest: string };
  keep_clear?: string | null;
  negatives?: string[];
}

/** One voice marker the alignment rests on. */
export interface VoiceMarker {
  marker: string;
  found: string | null;
  note: string;
}

/** What the align step says about a rewrite. */
export interface Alignment {
  schema: "bungo-alignment/v1";
  goal_ref: string | null;
  voice: { fit: "yes" | "partly" | "no"; notes: string; markers: VoiceMarker[] };
  goal: { fit: "yes" | "partly" | "no"; notes: string };
  facts: { kept: string[]; missing: string[]; invented: string[] };
  visuals: { mismatches: string[] };
  left_out: string[];
  /**
   * Narration fluency and scene-to-scene transitions (D-57): read aloud
   * in order, does the voiceover flow, and does each handover carry?
   * Required of every new alignment; absent only in records filed
   * before it existed.
   */
  fluency?: {
    fit: "yes" | "partly" | "no";
    notes: string;
    breaks: string[];
    transitions: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
  };
  /**
   * Continuity with the series bible, when the rewrite is an episode bound
   * to one (D-39, D-42). Absent for a plain rewrite.
   */
  continuity?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
  /**
   * The camera check, when the rewrite was cinematographed (D-47).
   * Absent for a rewrite with no cinematographer configured.
   */
  camera?: {
    fit: "yes" | "partly" | "no";
    notes: string;
    breaks: string[];
    /** One verdict per seam, under a shot book (D-53). */
    pairs?: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
  };
  /** The sound check, under a shot book (D-52). */
  sound?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
  /** The frames check, under a shot book (D-54). */
  frames?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
  /** The single-shot video prompt check, in the mode (D-67). */
  video_prompt?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function fitOf(value: unknown): "yes" | "partly" | "no" | null {
  return value === "yes" || value === "partly" || value === "no" ? value : null;
}

/**
 * A list of text as an agent handed it in, normalised (D-48). The shape
 * asked for is a list of plain strings. The common wrong shape — a list
 * of objects carrying the text in a field — is read for its text instead
 * of discarding a whole review over a formatting slip. Anything else
 * (a bare string, numbers, objects with no text field) is not a list of
 * text and stays a shape problem.
 */
const TEXT_FIELDS = ["text", "note", "detail", "description", "message", "break", "finding"];

export function textListOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      out.push(entry);
      continue;
    }
    if (!isRecord(entry)) return null;
    const field = TEXT_FIELDS.find((name) => nonEmpty(entry[name]));
    if (field === undefined) return null;
    out.push(entry[field] as string);
  }
  return out;
}

const CAMERA_FIELDS = [
  "shot_size",
  "camera_move",
  "motivation",
  "lens",
  "focus",
  "transition_in",
  "transition_out",
  "light",
] as const;

const CAMERA_V2_FIELDS = [
  "shot_size",
  "camera_move",
  "motivation",
  "lens",
  "focus",
  "light",
] as const;

/** The six anchor colour fields a departure may name (D-50, D-51). */
export const COLOUR_KNOBS = [
  "dominant",
  "accents",
  "saturation",
  "contrast",
  "blacks",
  "highlights",
] as const;

/** The shape problems of one scene's camera section (D-46, D-51). */
export function cameraProblems(raw: unknown, index: number, shotBook = false): string[] {
  if (!isRecord(raw)) return [`scenes[${index}] needs a camera section`];
  const problems: string[] = [];
  for (const field of shotBook ? CAMERA_V2_FIELDS : CAMERA_FIELDS)
    if (!nonEmpty(raw[field])) problems.push(`scenes[${index}].camera needs ${field}`);
  if (shotBook) {
    // The seam owns the handover; a second description can disagree (D-53).
    for (const field of ["transition_in", "transition_out"] as const)
      if (raw[field] !== undefined)
        problems.push(
          `scenes[${index}].camera.${field} does not belong in a v2 script; the seam states the handover`,
        );
    const colour = raw["colour"];
    if (!isRecord(colour)) problems.push(`scenes[${index}].camera needs colour`);
    else {
      for (const field of ["dominant", "accent", "rest"] as const)
        if (!nonEmpty(colour[field]))
          problems.push(`scenes[${index}].camera.colour needs ${field}`);
      const departures = colour["departures"];
      if (!Array.isArray(departures))
        problems.push(`scenes[${index}].camera.colour.departures must be a list`);
      else
        for (const [j, departure] of departures.entries()) {
          if (
            !isRecord(departure) ||
            typeof departure["knob"] !== "string" ||
            !(COLOUR_KNOBS as readonly string[]).includes(departure["knob"]) ||
            !nonEmpty(departure["to"]) ||
            !nonEmpty(departure["why"])
          )
            problems.push(
              `scenes[${index}].camera.colour.departures[${j}] needs a knob (${COLOUR_KNOBS.join("|")}), to and why`,
            );
        }
    }
  }
  const vfx = raw["vfx"];
  if (vfx !== null && vfx !== undefined) {
    if (!isRecord(vfx) || !nonEmpty(vfx["technique"]) || !nonEmpty(vfx["serves"]))
      problems.push(
        `scenes[${index}].camera.vfx needs a technique and the detail it serves, or null`,
      );
  }
  return problems;
}

function nullableText(value: unknown): boolean {
  return value === null || nonEmpty(value);
}

/** The shape problems of a v2 script's sound, seams and scene sound (D-52, D-53). */
function shotBookScriptProblems(raw: Record<string, unknown>, scenes: unknown[]): string[] {
  const problems: string[] = [];
  const sound = raw["sound"];
  if (!isRecord(sound) || !nullableText(sound["bed"]) || !nullableText(sound["music"]))
    problems.push("script needs sound with bed and music, each text or null");
  const ids = scenes.map((scene) =>
    isRecord(scene) && typeof scene["id"] === "string" ? scene["id"] : null,
  );
  const seams = raw["seams"];
  if (!Array.isArray(seams)) problems.push("script needs seams");
  else {
    if (seams.length !== scenes.length + 1)
      problems.push(
        `script needs ${scenes.length + 1} seams for ${scenes.length} scenes; it has ${seams.length}`,
      );
    for (const [i, seam] of seams.entries()) {
      const from = i === 0 ? null : (ids[i - 1] ?? undefined);
      const to = i === scenes.length ? null : (ids[i] ?? undefined);
      if (!isRecord(seam)) {
        problems.push(`seams[${i}] is not an object`);
        continue;
      }
      if (seam["from"] !== from || seam["to"] !== to)
        problems.push(
          `seams[${i}] must run from ${from ?? "null"} to ${to ?? "null"}, in scene order`,
        );
      for (const field of ["kind", "carries", "state"] as const)
        if (!nonEmpty(seam[field])) problems.push(`seams[${i}] needs ${field}`);
      if (!nullableText(seam["sound"])) problems.push(`seams[${i}].sound must be text or null`);
    }
  }
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    const sceneSound = scene["sound"];
    if (!isRecord(sceneSound)) {
      problems.push(`scenes[${i}] needs a sound section`);
      continue;
    }
    if (!nonEmpty(sceneSound["bed"])) problems.push(`scenes[${i}].sound needs bed`);
    if (!nullableText(sceneSound["music"]))
      problems.push(`scenes[${i}].sound.music must be text or null`);
    const cues = sceneSound["cues"];
    if (!Array.isArray(cues)) problems.push(`scenes[${i}].sound.cues must be a list`);
    else
      for (const [j, cue] of cues.entries()) {
        if (!isRecord(cue) || !nonEmpty(cue["sound"]) || !nonEmpty(cue["serves"])) {
          problems.push(`scenes[${i}].sound.cues[${j}] needs sound and serves`);
          continue;
        }
        const hasAt = cue["at"] !== undefined;
        const hasOn = cue["on"] !== undefined;
        if (hasAt === hasOn)
          problems.push(`scenes[${i}].sound.cues[${j}] needs at or on, never both`);
        if (
          hasAt &&
          !((typeof cue["at"] === "number" && Number.isFinite(cue["at"])) || nonEmpty(cue["at"]))
        )
          problems.push(
            `scenes[${i}].sound.cues[${j}].at must be a number of seconds, or the exact voiceover span it lands on`,
          );
        if (hasOn && !nonEmpty(cue["on"]))
          problems.push(`scenes[${i}].sound.cues[${j}].on must quote the voiceover`);
      }
  }
  return problems;
}

/**
 * The shape problems of a script, before any check against the base or the
 * material. A script with no scenes is not a script. Under a shot book the
 * script is v2 (D-51 to D-53); without one it is v1 exactly as before, and
 * a v2 script handed in there is a shape problem.
 */
export function validateScript(
  raw: unknown,
  goalId: string | null,
  options: {
    camera?: boolean;
    shotBook?: boolean;
    readBack?: boolean;
    /** The single-shot video prompt mode (D-67): its fields are required. */
    videoPrompt?: VideoModeOptions;
  } = {},
): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["script.json is not a JSON object"];
  const wantSchema = options.shotBook ? "bungo-script/v2" : "bungo-script/v1";
  // A filed script read back may be either version (D-55 compatibility):
  // with no camera requirement, both schemas read.
  const readingBack = options.readBack === true;
  if (
    readingBack
      ? raw["schema"] !== "bungo-script/v1" && raw["schema"] !== "bungo-script/v2"
      : raw["schema"] !== wantSchema
  )
    problems.push(
      `script schema must be ${readingBack ? "bungo-script/v1 or bungo-script/v2" : wantSchema}`,
    );
  const shotBook =
    options.shotBook === true || (readingBack && raw["schema"] === "bungo-script/v2");
  if (raw["goal_ref"] !== goalId) problems.push("script goal_ref must name the goal it is for");
  const scenes = raw["scenes"];
  if (!Array.isArray(scenes) || scenes.length === 0) {
    problems.push("script needs at least one scene");
    return problems;
  }
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) {
      problems.push(`scenes[${i}] is not an object`);
      continue;
    }
    if (!nonEmpty(scene["id"])) problems.push(`scenes[${i}] needs an id`);
    if (!nonEmpty(scene["picture"])) problems.push(`scenes[${i}] needs a picture`);
    // The voiceover is optional (D-67): absent, null or empty is a scene
    // nothing is narrated over.
    const voiceover = scene["voiceover"];
    if (voiceover !== undefined && voiceover !== null && typeof voiceover !== "string")
      problems.push(`scenes[${i}] voiceover must be text or null`);
    const timing = scene["timing_seconds"];
    if (typeof timing !== "string" && typeof timing !== "number")
      problems.push(`scenes[${i}] needs timing_seconds`);
    else if (typeof timing === "number" && !Number.isFinite(timing))
      problems.push(`scenes[${i}] needs timing_seconds`);
    else if (typeof timing === "string" && timing.trim().length === 0)
      problems.push(`scenes[${i}] needs timing_seconds`);
    if (
      scene["on_screen"] !== null &&
      scene["on_screen"] !== undefined &&
      typeof scene["on_screen"] !== "string"
    )
      problems.push(`scenes[${i}] on_screen must be text or null`);
    if (options.camera === true || options.shotBook === true || scene["camera"] !== undefined)
      problems.push(...cameraProblems(scene["camera"], i, shotBook));
  }
  if (shotBook) problems.push(...shotBookScriptProblems(raw, scenes));
  // The video fields (D-67, D-68): required in the mode; outside it checked
  // only on a script that carries a whole-piece section. A script read back
  // outside the mode is never refused for them: it was filed before they
  // were checked, or by a style outside the mode, and scenesOf leaves out
  // what does not read.
  if (!readingBack || options.videoPrompt !== undefined)
    problems.push(...videoScriptProblems(raw, options.videoPrompt));
  // In the mode a scene's sound cues are placed in the prompt, so they are
  // checked as a shot book's are (D-52, D-68): a second inside the scene,
  // or words the scene really speaks, looked up in this script. Under a
  // shot book the cinematography check does it already.
  if (options.videoPrompt !== undefined && !shotBook) problems.push(...modeCueProblems(scenes));
  return problems;
}

/** The sound cues of a mode script that sit outside their scene or quote words nobody speaks. */
function modeCueProblems(scenes: unknown[]): string[] {
  const problems: string[] = [];
  for (const [i, scene] of scenes.entries()) {
    if (!isRecord(scene)) continue;
    const sound = sceneSoundOf(scene["sound"]);
    if (sound === undefined) continue;
    const seconds = secondsOf(scene["timing_seconds"]);
    const voiceover = typeof scene["voiceover"] === "string" ? scene["voiceover"] : "";
    const spoken = [
      voiceover,
      ...(dialogueOf(scene["dialogue"]) ?? []).map((line) => line.line),
    ].filter((text) => text.trim() !== "");
    for (const [j, cue] of sound.cues.entries()) {
      if (typeof cue.at === "number") {
        if (seconds !== null && (cue.at < 0 || cue.at > seconds))
          problems.push(
            `scenes[${i}].sound.cues[${j}].at ${cue.at} is outside the scene's ${fmtSeconds(seconds)} seconds`,
          );
        continue;
      }
      // A cue timed to words under at is read as on (D-48).
      const on = typeof cue.at === "string" ? cue.at : cue.on;
      if (typeof on === "string" && !spoken.some((text) => quotedInMaterial(text, on)))
        problems.push(
          spoken.length === 0
            ? `scenes[${i}].sound.cues[${j}].on "${on}" quotes words, and nothing is spoken in the scene: time it with at, in seconds`
            : `scenes[${i}].sound.cues[${j}].on "${on}" is not in the scene's voiceover or dialogue`,
        );
    }
  }
  return problems;
}

/**
 * The shape problems of an alignment. Whether its voice markers are really
 * in the script, and whether its facts are really kept, is checked by the
 * host after this, against its own copy of the script.
 */
export function validateAlignment(
  raw: unknown,
  goalId: string | null,
  options: {
    /** The handovers of a shot book's script (D-53). Absent outside a shot book, where sound and frames are not checked (D-103). */
    seams?: readonly Handover[];
    /** Scene ids in order: fluency transitions must cover opening, each pair, ending (D-57). */
    scenes?: readonly string[];
    /** The rewrite ran in the single-shot video prompt mode (D-67): its section is required. */
    videoPrompt?: boolean;
  } = {},
): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["alignment.json is not a JSON object"];
  if (raw["schema"] !== "bungo-alignment/v1")
    problems.push("alignment schema must be bungo-alignment/v1");
  if (raw["goal_ref"] !== goalId) problems.push("alignment goal_ref must name the goal it is for");
  const voice = raw["voice"];
  if (!isRecord(voice)) problems.push("alignment needs a voice verdict");
  else {
    if (fitOf(voice["fit"]) === null) problems.push("voice fit must be yes, partly or no");
    if (!nonEmpty(voice["notes"])) problems.push("voice needs notes");
    if (!Array.isArray(voice["markers"]))
      problems.push("voice needs markers, even when it has none");
    else
      for (const [i, marker] of voice["markers"].entries()) {
        if (!isRecord(marker) || !nonEmpty(marker["marker"]))
          problems.push(`voice markers[${i}] needs a marker`);
        else if (
          marker["found"] !== null &&
          marker["found"] !== undefined &&
          typeof marker["found"] !== "string"
        )
          problems.push(`voice markers[${i}] found must be text or null`);
      }
  }
  const goal = raw["goal"];
  if (!isRecord(goal) || fitOf(goal["fit"]) === null)
    problems.push("alignment needs a goal fit of yes, partly or no");
  else if (!nonEmpty(goal["notes"])) problems.push("goal needs notes");
  const facts = raw["facts"];
  if (!isRecord(facts)) problems.push("alignment needs facts");
  else
    for (const key of ["kept", "missing", "invented"] as const) {
      if (textListOf(facts[key]) === null) problems.push(`facts.${key} must be a list of text`);
    }
  const visuals = raw["visuals"];
  if (!isRecord(visuals) || textListOf(visuals["mismatches"]) === null)
    problems.push("visuals needs mismatches, even when there are none");
  if (textListOf(raw["left_out"]) === null) problems.push("left_out must be a list of claim ids");
  // Continuity, when the rewrite is an episode bound to a series bible:
  // checked after the facts and before the visuals, and a break is a
  // review failure the way a fact failure is. Absent for a plain rewrite.
  // Fluency (D-57): required whenever the host knows the scenes, which
  // is every real align run; validated whenever present.
  if (options.scenes !== undefined && raw["fluency"] === undefined)
    problems.push(
      "alignment needs a fluency section: narration flow and transitions are checked every rewrite",
    );
  if (options.videoPrompt === true && raw["video_prompt"] === undefined)
    problems.push(
      "alignment needs a video_prompt section: this rewrite is a single-shot video prompt",
    );
  // The video_prompt section is read only in the mode (D-68): outside it
  // the key is ignored, as any key bungo does not ask for always was. So
  // are sound and frames outside a shot book, which nobody asked for (D-103).
  for (const section of [
    "fluency",
    "continuity",
    "camera",
    ...(options.seams !== undefined ? (["sound", "frames"] as const) : []),
    ...(options.videoPrompt === true ? (["video_prompt"] as const) : []),
  ] as const) {
    const value = raw[section];
    if (value === undefined) continue;
    if (!isRecord(value)) problems.push(`${section} must be an object`);
    else {
      if (fitOf(value["fit"]) === null) problems.push(`${section} fit must be yes, partly or no`);
      if (!nonEmpty(value["notes"])) problems.push(`${section} needs notes`);
      if (textListOf(value["breaks"]) === null)
        problems.push(`${section} breaks must be a list of text`);
    }
  }
  // Under a shot book every seam gets one verdict, named by its pair
  // (D-53): an alignment that skips a pair is a shape problem.
  if (options.seams !== undefined) {
    for (const section of ["sound", "frames"] as const)
      if (raw[section] === undefined)
        problems.push(
          `alignment needs a ${section} section: this rewrite was shot under a shot book`,
        );
    const camera = raw["camera"];
    const pairs = isRecord(camera) ? camera["pairs"] : undefined;
    if (!Array.isArray(pairs)) problems.push("alignment camera needs pairs, one verdict per seam");
    else
      problems.push(
        ...handoverProblems(pairs, options.seams, {
          list: "camera.pairs",
          seam: "the seam ",
          opening: "null",
          ending: "null",
        }),
      );
  }
  if (options.scenes !== undefined && isRecord(raw["fluency"])) {
    const transitions = raw["fluency"]["transitions"];
    if (!Array.isArray(transitions))
      problems.push("alignment fluency needs transitions, one verdict per scene handover");
    else
      problems.push(
        ...handoverProblems(transitions, handoversOf(options.scenes), {
          list: "fluency.transitions",
          seam: "",
          opening: "opening",
          ending: "ending",
        }),
      );
  }
  return problems;
}

/** A seam verdict, read leniently the way D-48 reads lists of text. */
function holdsOf(value: unknown): "yes" | "no" | null {
  if (value === "yes" || value === true) return "yes";
  if (value === "no" || value === false) return "no";
  return null;
}

/** One fit/notes/breaks section of an alignment, as the host holds it. */
function sectionOf(
  raw: unknown,
  section: string,
): { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] } | null {
  if (!isRecord(raw) || !isRecord(raw[section])) return null;
  const value = raw[section] as Record<string, unknown>;
  const fit = fitOf(value["fit"]);
  const breaks = textListOf(value["breaks"]);
  if (fit === null || breaks === null) return null;
  return {
    fit,
    notes: typeof value["notes"] === "string" ? value["notes"] : "",
    breaks,
  };
}

/** The continuity of an alignment, as the host holds it; null for a plain rewrite. */
export function continuityOf(raw: unknown) {
  return sectionOf(raw, "continuity");
}

/** The fluency check of an alignment (D-57); null in records filed before it. */
export function fluencyCheckOf(
  raw: unknown,
  /** The scenes of the script it is about, so its opening and ending are held as null however they were written (D-103). */
  scenes: readonly string[] = [],
): {
  fit: "yes" | "partly" | "no";
  notes: string;
  breaks: string[];
  transitions: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
} | null {
  const base = sectionOf(raw, "fluency");
  if (base === null || !isRecord(raw) || !isRecord(raw["fluency"])) return null;
  const transitions = (raw["fluency"] as Record<string, unknown>)["transitions"];
  if (!Array.isArray(transitions)) return { ...base, transitions: [] };
  return {
    ...base,
    transitions: transitions.flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const holds = holdsOf(entry["holds"]);
      if (holds === null) return [];
      return [
        {
          from: handoverEnd(entry["from"], "opening", scenes) ?? null,
          to: handoverEnd(entry["to"], "ending", scenes) ?? null,
          holds,
          note: typeof entry["note"] === "string" ? entry["note"] : "",
        },
      ];
    }),
  };
}

/** The sound check of an alignment, under a shot book (D-52). */
export function soundCheckOf(raw: unknown) {
  return sectionOf(raw, "sound");
}

/** The frames check of an alignment, under a shot book (D-54). */
export function framesCheckOf(raw: unknown) {
  return sectionOf(raw, "frames");
}

/** The single-shot video prompt check of an alignment, in the mode (D-67). */
export function videoPromptCheckOf(raw: unknown) {
  return sectionOf(raw, "video_prompt");
}

/** The camera check of an alignment, as the host holds it; null when not cinematographed. */
export function cameraCheckOf(
  raw: unknown,
  /** The scenes of the script it is about, as for fluencyCheckOf (D-103). */
  scenes: readonly string[] = [],
): {
  fit: "yes" | "partly" | "no";
  notes: string;
  breaks: string[];
  pairs?: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
} | null {
  const base = sectionOf(raw, "camera");
  if (base === null || !isRecord(raw) || !isRecord(raw["camera"])) return base;
  const pairs = (raw["camera"] as Record<string, unknown>)["pairs"];
  if (!Array.isArray(pairs)) return base;
  const held = pairs.flatMap((pair) => {
    if (!isRecord(pair)) return [];
    const holds = holdsOf(pair["holds"]);
    if (holds === null) return [];
    return [
      {
        from: handoverEnd(pair["from"], "opening", scenes) ?? null,
        to: handoverEnd(pair["to"], "ending", scenes) ?? null,
        holds,
        note: typeof pair["note"] === "string" ? pair["note"] : "",
      },
    ];
  });
  return { ...base, pairs: held };
}

/** The scenes of a script, as the host holds them. */
export function scenesOf(raw: unknown): ScriptScene[] {
  if (!isRecord(raw) || !Array.isArray(raw["scenes"])) return [];
  // Only a script with a readable piece takes part in the video fields
  // (D-71): outside it, beats and dialogue are held exactly as filed.
  const takesPart = pieceOf(raw["piece"]) !== undefined;
  return raw["scenes"]
    .filter(
      (scene): scene is ScriptScene =>
        isRecord(scene) &&
        typeof scene["id"] === "string" &&
        typeof scene["picture"] === "string" &&
        (scene["voiceover"] === undefined ||
          scene["voiceover"] === null ||
          typeof scene["voiceover"] === "string") &&
        (typeof scene["timing_seconds"] === "string" ||
          typeof scene["timing_seconds"] === "number"),
    )
    .map((scene) => {
      const {
        camera,
        sound: rawSound,
        beats: rawBeats,
        dialogue: rawDialogue,
        ...rest
      } = scene as ScriptScene & Record<string, unknown>;
      // With piece, beats or lines whose shape does not read are left out,
      // as a camera that does not read is (D-68); without it they are held
      // as filed and never read (D-71).
      const beats = takesPart ? beatsOf(rawBeats) : undefined;
      const dialogue = takesPart ? dialogueOf(rawDialogue) : undefined;
      // A cue timed to words under at is read as on (the D-48 pattern:
      // normalise the common wrong shape, never discard the design).
      const asOn = (cue: unknown): unknown =>
        isRecord(cue) && typeof cue["at"] === "string"
          ? { on: cue["at"], sound: cue["sound"], serves: cue["serves"] }
          : cue;
      // With piece, a sound whose shape does not read is left out (D-68).
      // Without it, the sound is held as 0.22.1 held it (D-73): as filed,
      // absent or null cues read as none and a cue's words under at as on;
      // whoever renders it reads it through soundIn, never as filed.
      const typedSound = sceneSoundOf(rawSound);
      const heldSound: unknown = takesPart
        ? typedSound
          ? { ...typedSound, cues: typedSound.cues.map(asOn) }
          : undefined
        : // As 0.22.1 normalised it (D-74): a missing or empty sound is
          // none; any other value is spread into an object with its cues,
          // so a sound given as text or a list keeps the shape it had.
          !rawSound
          ? undefined
          : {
              ...(rawSound as object),
              cues:
                isRecord(rawSound) && Array.isArray(rawSound["cues"])
                  ? rawSound["cues"].map(asOn)
                  : isRecord(rawSound)
                    ? (rawSound["cues"] ?? [])
                    : [],
            };
      const readable =
        camera !== undefined &&
        camera !== null &&
        (cameraProblems(camera, 0).length === 0 || cameraProblems(camera, 0, true).length === 0);
      // With piece, a colour whose shape does not read is left out of the
      // camera it is in; a null colour is kept and read as none (D-72).
      // Without piece, the camera is held as filed (D-73), its colour
      // included, and rendered through colourIn.
      const heldCamera =
        takesPart &&
        readable &&
        camera.colour !== undefined &&
        camera.colour !== null &&
        !colourOk(camera.colour)
          ? (({ colour: _colour, ...kept }) => kept)(camera)
          : camera;
      return {
        ...(rest as Omit<ScriptScene, "camera" | "sound" | "beats" | "dialogue">),
        // Nothing narrated (D-67) reads as an empty voiceover.
        voiceover: typeof rest.voiceover === "string" ? rest.voiceover : "",
        ...(heldSound ? { sound: heldSound as SceneSound } : {}),
        ...(takesPart
          ? { ...(beats ? { beats } : {}), ...(dialogue ? { dialogue } : {}) }
          : {
              ...(rawBeats !== undefined ? { beats: rawBeats } : {}),
              ...(rawDialogue !== undefined ? { dialogue: rawDialogue } : {}),
            }),
        timing_seconds: String(scene["timing_seconds"]),
        ...(readable ? { camera: heldCamera as SceneCamera } : {}),
      };
    });
}

/** Whether a v2 script's own sound reads: a bed and music, each text or null. */
function scriptSoundOk(raw: unknown): boolean {
  return isRecord(raw) && nullableText(raw["bed"]) && nullableText(raw["music"]);
}

/** Whether a v2 script's seams read: each names its scenes, kind, state and what it carries. */
function seamsOk(raw: unknown): boolean {
  return (
    Array.isArray(raw) &&
    raw.every(
      (seam) =>
        isRecord(seam) &&
        (seam["from"] === null || typeof seam["from"] === "string") &&
        (seam["to"] === null || typeof seam["to"] === "string") &&
        nonEmpty(seam["kind"]) &&
        nonEmpty(seam["state"]) &&
        nonEmpty(seam["carries"]) &&
        (seam["sound"] === undefined || nullableText(seam["sound"])),
    )
  );
}

/**
 * A scene's sound as a renderer reads it (D-73): its typed shape, or none
 * when the sound held as filed does not read. The filed sound itself
 * stays in the script's JSON unchanged.
 */
export function soundIn(scene: ScriptScene): SceneSound | undefined {
  return sceneSoundOf(scene.sound) as SceneSound | undefined;
}

/** A camera's colour as a renderer reads it (D-73): its typed shape, or none. */
export function colourIn(camera: SceneCamera): SceneColour | undefined {
  return camera.colour !== undefined && camera.colour !== null && colourOk(camera.colour)
    ? camera.colour
    : undefined;
}

/** A script as the host holds it, either version (D-55 compatibility). */
export function scriptOf(raw: unknown): Script {
  const scenes = scenesOf(raw);
  // A whole-piece section that does not read is left out (D-68).
  const piece = isRecord(raw) ? pieceOf(raw["piece"]) : undefined;
  if (!isRecord(raw)) return { schema: "bungo-script/v1", goal_ref: null, scenes };
  const v2 = raw["schema"] === "bungo-script/v2";
  return {
    schema: v2 ? "bungo-script/v2" : "bungo-script/v1",
    goal_ref: typeof raw["goal_ref"] === "string" ? raw["goal_ref"] : null,
    scenes,
    ...(v2 && scriptSoundOk(raw["sound"]) ? { sound: raw["sound"] as unknown as ScriptSound } : {}),
    ...(v2 && seamsOk(raw["seams"]) ? { seams: raw["seams"] as Seam[] } : {}),
    ...(piece ? { piece } : {}),
  };
}

/**
 * The voiceover of a script, one scene after another, for looking quotes
 * up in. On a script that carries piece, a scene's narration and lines
 * stand in the order they are spoken (D-80), so a quote follows the lock:
 * the picture, the spoken things, then the on-screen text. Any other
 * script reads as before.
 */
export function scriptText(script: Script): string {
  return script.scenes
    .map((scene, index) =>
      script.piece !== undefined
        ? [
            scene.picture,
            ...spokenIn(script, index).map((said) =>
              said.kind === "narration" ? said.line : said.entry.line,
            ),
            scene.on_screen ?? "",
          ].join("\n")
        : `${scene.picture}\n${scene.voiceover}\n${scene.on_screen ?? ""}` +
          // Spoken lines are copy too (D-67), in a script with piece (D-71).
          linesIn(script, scene)
            .map((entry) => `\n${entry.line}`)
            .join(""),
    )
    .join("\n");
}

/** The markers of an alignment, as the host holds them. */
export function markersOf(raw: unknown): VoiceMarker[] {
  if (!isRecord(raw) || !isRecord(raw["voice"]) || !Array.isArray(raw["voice"]["markers"]))
    return [];
  return raw["voice"]["markers"].filter(
    (marker): marker is VoiceMarker =>
      isRecord(marker) &&
      typeof marker["marker"] === "string" &&
      (marker["found"] === null ||
        marker["found"] === undefined ||
        typeof marker["found"] === "string"),
  );
}

/**
 * A number token in a text: a figure with its unit or scale, the way a
 * fact-locked number is written (550 AU, 10 km, 100 billion, $2M). A bare
 * number on its own is not a locked number.
 */
const NUMBER_TOKEN =
  /-?\d[\d,]*(\.\d+)?\s*(AU|km|billion|million|trillion|%|light-years|years|seconds|minutes)/gi;
/** A money figure: $2M, $40 billion. */
const MONEY_TOKEN = /\$\d[\d,]*(\.\d+)?\s*(billion|million|M|B)?\b/gi;

export function numberTokens(text: string): string[] {
  const found = new Map<string, { start: number; end: number }>();
  for (const match of text.matchAll(MONEY_TOKEN)) {
    if (match.index === undefined) continue;
    found.set(match[0].trim(), { start: match.index, end: match.index + match[0].length });
  }
  for (const match of text.matchAll(NUMBER_TOKEN)) {
    if (match.index === undefined) continue;
    const start = match.index;
    const end = start + match[0].length;
    // A figure that is part of a money figure is the money figure, not a second token.
    if ([...found.values()].some((span) => start >= span.start && end <= span.end)) continue;
    found.set(match[0].trim(), { start, end });
  }
  return [...found.entries()].sort((a, b) => a[1].start - b[1].start).map(([token]) => token);
}

/**
 * What the host can check mechanically about a rewrite's facts, from its
 * own copies of the script, the base and the material. A locked number is a
 * number token the base states and the material states too: the script must
 * keep it. A number token the script states that neither the base nor the
 * material states is invented by the script. Nothing here knows any
 * particular claim; the claims are whatever the material and the base say.
 */
export function checkScriptFacts(input: { script: string; base: string; material: string }): {
  kept: string[];
  missing: string[];
  invented: string[];
} {
  const inBase = new Set(numberTokens(input.base));
  const inMaterial = new Set(numberTokens(input.material));
  const locked = [...inBase].filter((token) => inMaterial.has(token));
  const inScript = new Set(numberTokens(input.script));
  return {
    kept: locked.filter((token) => inScript.has(token)),
    missing: locked.filter((token) => !inScript.has(token)),
    invented: [...inScript].filter((token) => !inBase.has(token) && !inMaterial.has(token)),
  };
}

/**
 * Which of an alignment's voice markers the host could find in its own copy
 * of the script. A marker whose span is null is not a claim about the text;
 * a marker whose span the host cannot find is reported as rejected, the way
 * a review's line references are.
 */
export function checkVoiceMarkers(input: { script: string; markers: readonly VoiceMarker[] }): {
  found: VoiceMarker[];
  missing: VoiceMarker[];
} {
  const found: VoiceMarker[] = [];
  const missing: VoiceMarker[] = [];
  for (const marker of input.markers) {
    if (marker.found === null || marker.found === undefined) continue;
    if (quotedInMaterial(input.script, marker.found)) found.push(marker);
    else missing.push(marker);
  }
  return { found, missing };
}

/** The shape problems of a lock-cards file (D-50). */
export function validateLockCards(
  raw: unknown,
  configuredImages: readonly string[] = [],
): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["lock cards file is not a JSON object"];
  if (raw["schema"] !== "bungo-lock-cards/v1")
    problems.push("lock cards schema must be bungo-lock-cards/v1");
  const anchor = raw["anchor"];
  if (!isRecord(anchor)) problems.push("lock cards need an anchor");
  else {
    for (const field of ["format", "light", "texture"] as const)
      if (!nonEmpty(anchor[field])) problems.push(`anchor needs ${field}`);
    const colour = anchor["colour"];
    if (!isRecord(colour)) problems.push("anchor needs colour");
    else
      for (const knob of COLOUR_KNOBS)
        if (!nonEmpty(colour[knob])) problems.push(`anchor.colour needs ${knob}`);
    if (!nullableText(anchor["sound"])) problems.push("anchor.sound must be text or null");
    if (textListOf(anchor["negatives"]) === null)
      problems.push("anchor.negatives must be a list of text");
  }
  const cards = raw["cards"];
  if (!Array.isArray(cards)) problems.push("lock cards need cards, even when it has none");
  else {
    const seen = new Set<string>();
    for (const [i, card] of cards.entries()) {
      if (!isRecord(card)) {
        problems.push(`cards[${i}] is not an object`);
        continue;
      }
      if (!nonEmpty(card["id"])) problems.push(`cards[${i}] needs an id`);
      else if (seen.has(card["id"] as string))
        problems.push(`cards[${i}] id "${card["id"]}" is used twice`);
      else seen.add(card["id"] as string);
      if (!nonEmpty(card["names"])) problems.push(`cards[${i}] needs names`);
      if (!nonEmpty(card["text"])) problems.push(`cards[${i}] needs text`);
      const images = card["reference_images"];
      if (
        !Array.isArray(images) ||
        images.some((image) => typeof image !== "string" || image.trim() === "")
      )
        problems.push(`cards[${i}].reference_images must be a list of image paths`);
      else
        for (const image of images as string[])
          if (!configuredImages.includes(image))
            problems.push(
              `cards[${i}] reference image "${image}" is not one of the script type's configured reference_images`,
            );
    }
  }
  return problems;
}

/** A lock-cards file as the host holds it; null when it does not read as one. */
export function lockCardsOf(raw: unknown): LockCards | null {
  return validateLockCards(raw, []).length === 0 ||
    (isRecord(raw) && raw["schema"] === "bungo-lock-cards/v1" && isRecord(raw["anchor"]))
    ? (raw as unknown as LockCards)
    : null;
}

/** The frames of a frames file, as the host holds them. */
export function framesOf(raw: unknown): Frame[] {
  if (!isRecord(raw) || !Array.isArray(raw["frames"])) return [];
  return raw["frames"]
    .filter(
      (frame): frame is Frame =>
        isRecord(frame) &&
        typeof frame["id"] === "string" &&
        typeof frame["scene"] === "string" &&
        (frame["moment"] === "start" ||
          frame["moment"] === "end" ||
          frame["moment"] === "key" ||
          (typeof frame["moment"] === "string" && frame["moment"].startsWith("key-"))),
    )
    .map((frame) => ({
      ...frame,
      // moment "key-<word>" is read as key; the word lives in the id.
      moment: (frame.moment as string).startsWith("key-") ? ("key" as const) : frame.moment,
    }));
}

const FRAME_TEXT_FIELDS = ["composition", "content", "depth", "light", "keep_clear"] as const;

/**
 * The shape problems of a frames file against its script (D-54): one start
 * and one end per scene, ids from scene and moment, same_as only at the
 * previous scene's end, cited cards and images that exist, no figure in any
 * frame text, and a keep_clear region where on-screen text will sit.
 */
export function validateFrames(
  raw: unknown,
  goalId: string | null,
  scenes: readonly ScriptScene[],
  cards: readonly LockCard[],
  imageNames: readonly string[],
): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["frames.json is not a JSON object"];
  if (raw["schema"] !== "bungo-frames/v1") problems.push("frames schema must be bungo-frames/v1");
  if (raw["goal_ref"] !== goalId) problems.push("frames goal_ref must name the goal it is for");
  if (!Array.isArray(raw["frames"]) || raw["frames"].length === 0) {
    problems.push("frames needs at least one frame");
    return problems;
  }
  const frames = raw["frames"] as unknown[];
  const cardIds = new Set(cards.map((card) => card.id));
  const byId = new Map<string, Record<string, unknown>>();
  for (const [i, frame] of frames.entries()) {
    if (!isRecord(frame)) {
      problems.push(`frames[${i}] is not an object`);
      continue;
    }
    const id = frame["id"];
    if (!nonEmpty(id)) problems.push(`frames[${i}] needs an id`);
    else if (byId.has(id)) problems.push(`frame id "${id}" is used twice`);
    else byId.set(id, frame);
    const sceneIndex = scenes.findIndex((scene) => scene.id === frame["scene"]);
    if (sceneIndex === -1) {
      problems.push(
        `frames[${i}] names scene "${String(frame["scene"])}", which is not in the script`,
      );
      continue;
    }
    const scene = scenes[sceneIndex] as ScriptScene;
    const rawMoment = frame["moment"];
    const moment =
      typeof rawMoment === "string" && rawMoment.startsWith("key-") ? "key" : rawMoment;
    if (moment !== "start" && moment !== "end" && moment !== "key") {
      problems.push(`frames[${i}].moment must be start, end or key`);
      continue;
    }
    const idPattern =
      moment === "key"
        ? new RegExp(
            `^${scene.id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.key-[a-z0-9][a-z0-9-]*$`,
          )
        : null;
    if (
      nonEmpty(id) &&
      (moment === "key" ? !(idPattern as RegExp).test(id) : id !== `${scene.id}.${moment}`)
    )
      problems.push(
        `frame id "${id}" must be ${moment === "key" ? `${scene.id}.key-<word>` : `${scene.id}.${moment}`}`,
      );
    const timing = Number.parseFloat(scene.timing_seconds);
    const at = frame["at_seconds"];
    if (typeof at !== "number" || !Number.isFinite(at))
      problems.push(`frames[${i}].at_seconds must be a number`);
    else if (moment === "start" && at !== 0)
      problems.push(`frame ${String(id)} starts at 0 seconds`);
    else if (moment === "end" && Number.isFinite(timing) && at !== timing)
      problems.push(`frame ${String(id)} ends at the scene's ${scene.timing_seconds} seconds`);
    else if (moment === "key" && Number.isFinite(timing) && (at <= 0 || at >= timing))
      problems.push(`frame ${String(id)} sits strictly inside its scene`);
    const sameAs = frame["same_as"];
    if (sameAs !== null && sameAs !== undefined) {
      const previous = scenes[sceneIndex - 1];
      if (moment !== "start" || previous === undefined || sameAs !== `${previous.id}.end`)
        problems.push(`frame ${String(id)} same_as may only name the previous scene's end frame`);
      continue;
    }
    for (const field of ["composition", "content", "depth", "light"] as const)
      if (!nonEmpty(frame[field])) problems.push(`frame ${String(id)} needs ${field}`);
    const colour = frame["colour"];
    if (!isRecord(colour)) problems.push(`frame ${String(id)} needs colour`);
    else
      for (const field of ["dominant", "accent", "rest"] as const)
        if (!nonEmpty(colour[field])) problems.push(`frame ${String(id)}.colour needs ${field}`);
    if (!nullableText(frame["keep_clear"]))
      problems.push(`frame ${String(id)}.keep_clear must be text or null`);
    if (textListOf(frame["negatives"]) === null)
      problems.push(`frame ${String(id)}.negatives must be a list of text`);
    const cited = frame["cards"];
    if (!Array.isArray(cited) || cited.some((card) => typeof card !== "string"))
      problems.push(`frame ${String(id)}.cards must be a list of lock card ids`);
    else
      for (const card of cited as string[])
        if (!cardIds.has(card))
          problems.push(`frame ${String(id)} cites card "${card}", which is not in the lock cards`);
    const images = frame["reference_images"];
    if (!Array.isArray(images) || images.some((image) => typeof image !== "string"))
      problems.push(`frame ${String(id)}.reference_images must be a list of input names`);
    else
      for (const image of images as string[])
        if (!imageNames.includes(image))
          problems.push(`frame ${String(id)} cites image "${image}", which is not an input`);
    // No figure reaches a generated plate (D-54): numbers come to the
    // screen once, from on_screen.
    const texts: string[] = [];
    for (const field of FRAME_TEXT_FIELDS)
      if (typeof frame[field] === "string") texts.push(frame[field] as string);
    if (isRecord(colour))
      for (const field of ["dominant", "accent", "rest"])
        if (typeof colour[field] === "string") texts.push(colour[field] as string);
    for (const negative of textListOf(frame["negatives"]) ?? []) texts.push(negative);
    for (const text of texts)
      for (const token of numberTokens(text))
        problems.push(
          `frame ${String(id)} holds the figure "${token}"; no figure belongs in a frame`,
        );
  }
  for (const scene of scenes) {
    for (const moment of ["start", "end"] as const)
      if (!byId.has(`${scene.id}.${moment}`))
        problems.push(`scene ${scene.id} needs a ${moment} frame`);
    if (scene.on_screen !== null && scene.on_screen !== undefined && scene.on_screen !== "") {
      const clear = frames.some((frame) => {
        if (!isRecord(frame) || frame["scene"] !== scene.id) return false;
        const resolved = typeof frame["same_as"] === "string" ? byId.get(frame["same_as"]) : frame;
        return resolved !== undefined && nonEmpty(resolved["keep_clear"]);
      });
      if (!clear)
        problems.push(
          `scene ${scene.id} has on-screen text but no frame keeps a region clear for it`,
        );
    }
  }
  return problems;
}

/** One part of a frame sheet frame, with where its words came from (D-54). */
export interface FramePart {
  from: string;
  text: string;
}

/** The frame sheet the host files with a shot-book rewrite (D-54, D-55). */
export interface FrameSheet {
  schema: "bungo-frame-sheet/v1";
  story: string;
  rewrite: string;
  series: { id: string; episode: number; bible_digest: string } | null;
  locks: {
    script_sha256: string;
    frames_sha256: string;
    lock_cards: {
      path: string;
      sha256: string;
      anchor_sha256: string;
      cards: { id: string; sha256: string }[];
    };
    reference_images: { path: string; sha256: string }[];
    pairing_digest: string;
  };
  frames: {
    id: string;
    scene: string;
    moment: string;
    at_seconds: number;
    sha256: string;
    images: { path: string; sha256: string }[];
    parts: FramePart[];
    negatives: FramePart[];
  }[];
}

/**
 * Build the frame sheet (D-54): every frame as ordered text parts the host
 * resolved itself — anchor and card words byte-identical, never retyped by
 * the cinematographer — with the images it rests on and a digest per frame.
 */
export function buildFrameSheet(input: {
  story: string;
  rewrite: string;
  series: { id: string; episode: number; bible_digest: string } | null;
  script: unknown;
  frames: unknown;
  lockCards: LockCards;
  lockCardsPath: string;
  lockCardsSha256: string;
  referenceImages: readonly { path: string; sha256: string; input?: string }[];
  pairingDigest: string;
}): FrameSheet {
  const { anchor, cards } = input.lockCards;
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const imageByName = new Map<string, { path: string; sha256: string }>();
  for (const image of input.referenceImages) {
    imageByName.set(image.path, { path: image.path, sha256: image.sha256 });
    if (image.input) imageByName.set(image.input, { path: image.path, sha256: image.sha256 });
  }
  const frames = framesOf(input.frames);
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const resolve = (frame: Frame): Frame => {
    let current = frame;
    const seen = new Set<string>();
    while (current.same_as && byId.has(current.same_as) && !seen.has(current.id)) {
      seen.add(current.id);
      current = byId.get(current.same_as) as Frame;
    }
    return current;
  };
  const sheetFrames = frames.map((frame) => {
    const held = resolve(frame);
    const parts: FramePart[] = [
      { from: "anchor.format", text: anchor.format },
      { from: "anchor.light", text: anchor.light },
      ...COLOUR_KNOBS.map((knob) => ({
        from: `anchor.colour.${knob}`,
        text: anchor.colour[knob],
      })),
      { from: "anchor.texture", text: anchor.texture },
      { from: "frame.composition", text: held.composition ?? "" },
    ];
    const images: { path: string; sha256: string }[] = [];
    const addImage = (name: string): void => {
      const image = imageByName.get(name);
      if (image && !images.some((heldImage) => heldImage.path === image.path)) images.push(image);
    };
    for (const name of held.reference_images ?? []) addImage(name);
    for (const cardId of held.cards ?? []) {
      const card = cardById.get(cardId);
      if (!card) continue;
      parts.push({ from: `card:${card.id}`, text: card.text });
      for (const name of card.reference_images) addImage(name);
    }
    parts.push(
      { from: "frame.content", text: held.content ?? "" },
      { from: "frame.depth", text: held.depth ?? "" },
      { from: "frame.light", text: held.light ?? "" },
      { from: "frame.colour.dominant", text: held.colour?.dominant ?? "" },
      { from: "frame.colour.accent", text: held.colour?.accent ?? "" },
      { from: "frame.colour.rest", text: held.colour?.rest ?? "" },
    );
    if (held.keep_clear) parts.push({ from: "frame.keep_clear", text: held.keep_clear });
    const negatives: FramePart[] = [
      ...anchor.negatives.map((text) => ({ from: "anchor", text })),
      ...(held.negatives ?? []).map((text) => ({ from: "frame", text })),
    ];
    return {
      id: frame.id,
      scene: frame.scene,
      moment: frame.moment,
      at_seconds: frame.at_seconds,
      sha256: digestJson({ parts, negatives, images }),
      images,
      parts,
      negatives,
    };
  });
  return {
    schema: "bungo-frame-sheet/v1",
    story: input.story,
    rewrite: input.rewrite,
    series: input.series,
    locks: {
      script_sha256: digestJson(input.script),
      frames_sha256: digestJson(input.frames),
      lock_cards: {
        path: input.lockCardsPath,
        sha256: input.lockCardsSha256,
        anchor_sha256: digestJson(anchor),
        cards: cards.map((card) => ({ id: card.id, sha256: digestJson(card) })),
      },
      reference_images: input.referenceImages.map((image) => ({
        path: image.path,
        sha256: image.sha256,
      })),
      pairing_digest: input.pairingDigest,
    },
    frames: sheetFrames,
  };
}

/** The two steps of a rewrite, and how the host runs them. The style and the person to align to are words in the packet, not in the task: the defs stay the same for every rewrite. */
export const REWRITE_STEPS: readonly DraftStepDef[] = [
  {
    id: "rewrite",
    module: "rewrite",
    stage: "script",
    role: "writer",
    kind: "content",
    task:
      "Rewrite the base copy into a full script in the style the person asked for (see the Rewrite section of this packet). " +
      "Write scenes with a picture, a voiceover, timing and on-screen text. " +
      "When the packet hands you a previous script instead of a draft variant, start from that script: change only what the person asked to change, and keep everything else, including the voiceover where they asked for no change. " +
      "Keep every fact the material explains, as written; leave out anything the material does not source, " +
      "and never restate a claim the material says is wrong. " +
      'On-screen text is either spoken in that scene\'s voiceover or flagged screen-only by ending it with " (screen-only)"; ' +
      "check every scene for this before you hand in, because unflagged unspoken text is a mismatch. " +
      "When this episode must mention a detail the series bible gives to another episode so the piece stands alone, " +
      "mention it accurately and minimally: never restate it in a form the material contradicts, and do not explain it here. " +
      "Write narration that flows when read aloud in scene order: every sentence complete or a deliberate beat the ear can land, " +
      "each scene handing its subject, tense and logic to the next with a bridge the listener does not have to invent; " +
      "no fragment negation whose target is unclear, no pronoun without a named antecedent, no present tense for what only could happen, " +
      "and no word or image repeated where the repetition does no work. " +
      "Keep the base's words where the person did not ask to change them: " +
      "the base is the piece's own starting text. " +
      "When a person to align to is named, write in their voice — their diction, rhythm, sentence shape and devices, as the composed voice skill describes them — " +
      "and name the markers you are writing to, so the alignment step can check them.",
    required: [SCRIPT_FILE],
    optional: ["notes.md"],
    shape: REWRITE_SCRIPT_SHAPE,
    network: false,
  },
  {
    id: "align",
    module: "rewrite",
    stage: "script",
    role: "reviewer",
    kind: "review",
    task:
      "Check the rewritten script against the goal, the material and the base. You run in your own context and you are never its author. " +
      "First, voice: does it read in the voice of the person named for alignment? " +
      "Name concrete markers — diction, rhythm, sentence shape, devices — and quote the exact span in the script each marker rests on. " +
      "Say plainly when a marker rests on no composed voice skill, so it stays unconfirmed. " +
      "Then the goal, then the facts: every fact-locked number the material explains must be kept, as written; " +
      "a claim the material says is wrong must not reappear; a claim the material does not source is invented. " +
      "When the packet binds this episode to a series bible, check continuity after the facts and before the visuals: " +
      "does its opening follow the previous episode's ending and its hook, does its ending hand off to the next, " +
      "and does it explain only the details the bible gives this episode? Quote the exact spans, and say so when there is no previous episode. " +
      "A mention of another episode's detail, kept so the piece stands alone, is not a break when it is accurate and minimal; " +
      "worded in a form the material contradicts, it is a break, quoted exactly. " +
      "List every gap the script left out, by claim id. " +
      "Then fluency, before continuity, camera and visuals: read the whole voiceover aloud in scene order as one piece of speech. " +
      "Check fragment sentences that leave the ear hanging (a bare negation, a lone adverb beat, a sudden-resolution claim), " +
      "missing logic bridges between sentences and scenes, pronouns or negations whose target is unclear, " +
      "tense or modality that overstates what exists or will happen, verbs that exaggerate the sourced process, and repetitions that do no work; " +
      'quote the exact span in every break. Give one verdict per narration transition in fluency.transitions — opening into scene one, each adjacent pair, last scene into the ending; the opening is "from": null and the ending is "to": null, and the output shape lists every one this script needs — ' +
      "holds yes only when a listener hearing it once can carry subject, place, time and logic across without inventing a bridge; a no is also listed in fluency.breaks, quoted. " +
      "When the script carries a camera section on its scenes, check the camera after continuity and before the visuals: " +
      "does it stay inside the continuous space with no teleporting between shots, does no effect contradict the physics being explained, " +
      "does every effect serve the technical detail it claims, and does each shot serve the hook? A move with no motivation is a break. " +
      "Check scale honesty: no shot may visually contradict the distance or scale the episode is built on; " +
      "a shot that shows an event arriving while its scale cue still reads near is a break. " +
      "Check staging: pages, graphics and diagrams belong inside the continuous space unless the bible allows leaving it; " +
      "an interior or cutaway is a break even when its match-cut is motivated. " +
      "Check camera geometry: every surface the design calls visible must face the stated camera position; " +
      "light behaviour written on a surface the camera cannot see is a break. " +
      "When the script was shot under a shot book (a v2 script with seams, sound and a frames file), check every seam by name in camera.pairs, one verdict per seam in order: " +
      "does the first scene really end in the seam's state and the second really start there, do left and right hold, does the colour carry or depart as declared, " +
      "does something take the eye across any jump of shot size or scale honestly, is the seam the kind it claims, does the sound cross, is anything skipped a viewer cannot fill in, " +
      "and does the first scene reach its end state inside its own timing? A no on any of these is holds no with the reason, and the break is also listed under camera.breaks, quoted. " +
      "Colour, scene by scene, into camera.breaks: one owner per frame, the accent only punctuates, rest says what happens to everything else, every anchor knob holds unless a departure earns its reason from that scene, " +
      "no scene text restates the anchor in other words or contradicts it, and a colour the principles give a meaning keeps that meaning. " +
      "Then sound: the bed runs under the whole piece and changes only when the space does, every cue serves what it claims, no sound states a fact the material does not source or the physics forbids, " +
      "nothing competes with the voiceover and music ducks under speech. Then frames, with the reference images open: each frame agrees with its scene's picture, camera and neighbouring seam, " +
      "adds no object, place or event the picture does not have, restates no look, holds no legible text, cites the card of any subject that has one without contradicting it, " +
      "lights only surfaces facing the stated camera, names concrete negatives, and keeps keep_clear off the subject. " +
      "Last, visuals, secondary: each scene's visual direction must agree with its words. " +
      "Every on-screen text that is not spoken in its scene and not flagged screen-only is named as a mismatch, every time, scene by scene; none is passed over. " +
      "A mismatch is a note, not a refusal. " +
      "Write alignment.json in exactly the shape given, with a sound or a frames section only when the shape shows one (under a shot book): every list in it — facts.kept, facts.missing, facts.invented, " +
      "visuals.mismatches, left_out, fluency.breaks, continuity.breaks, camera.breaks, sound.breaks, frames.breaks — is a list of plain strings, never a list of objects; fluency.transitions and camera.pairs alone are lists of objects, exactly as shaped. " +
      'For example "breaks": ["scene 2 leaves the continuous space"], not "breaks": [{ "text": "scene 2 leaves the continuous space" }].',
    required: [ALIGNMENT_FILE],
    optional: ["notes.md"],
    shape: ALIGNMENT_SHAPE,
    network: false,
  },
];

/**
 * The cinematographer step (D-43, D-44): between the writer and the
 * reviewer, only when the script type configures a cinematographer. It
 * hands back the writer's script with a camera section on every scene and
 * changes no copy; the host checks that mechanically.
 */
export const CINEMATOGRAPHY_STEP: DraftStepDef = {
  id: "cinematography",
  module: "rewrite",
  stage: "script",
  role: "cinematographer",
  kind: "content",
  task:
    "Design how this script is shot. You are the cinematographer: the writer wrote the copy and the picture intent, and you decide the shot language. " +
    "Read every reference image among your inputs before you design: judge composition, depth, light and colour from the images themselves, not from their names. " +
    "Hand back the writer's script with a camera section on every scene: shot size, camera move and its motivation, lens, focus and depth behaviour, " +
    "the transition in and out, the effect if the shot needs one, and the light. " +
    "Change nothing else: scene ids, picture, voiceover, timing and on-screen text come back exactly as the writer wrote them; the host checks. " +
    "Every move needs a motivation — what it follows or reveals. An effect may only be one of the configured techniques, and it must serve the technical detail " +
    "being explained in that scene, never decoration; when a shot needs no effect, say so with null. " +
    "Keep the camera inside the one continuous space the script and any series bible name: transitions carry the viewer through it, never teleport. " +
    "Scale honesty: a shot must not visually contradict the distance or scale the episode is built on. " +
    "If a move cannot cover the scale, end the shot before the event and let a later shot own it; never show the event arriving while its scale cue still reads near. " +
    "Continuous-space staging: pages, graphics and diagrams are staged inside that space, on the sightline the bible names, " +
    "unless the bible explicitly allows leaving it; an interior or cutaway is a break even when its match-cut is motivated. " +
    "Camera geometry: state the camera position relative to the subject's facing, and check that every surface you call visible actually faces it " +
    "before writing light behaviour on that surface. " +
    "Check the writer's on-screen text as you design: each one is spoken in its scene or flagged screen-only; " +
    "you may not change the copy, so name any unflagged unspoken text in notes.md for the reviewer. " +
    "Design for the hook first: the opening shot earns the next second, and every shot after it earns its place.",
  required: [SCRIPT_FILE],
  optional: ["notes.md"],
  shape: REWRITE_SCRIPT_SHAPE_WITH_CAMERA,
  network: false,
};

/**
 * The cinematographer step under a shot book (D-50 to D-54): the same role,
 * handing back a v2 script and the frames file. The look is never retyped:
 * the anchor and cards are cited, and the host resolves their words.
 */
export const CINEMATOGRAPHY_SHOT_BOOK_STEP: DraftStepDef = {
  ...CINEMATOGRAPHY_STEP,
  task:
    "Design how this script is shot under the project's shot book. You are the cinematographer: the writer wrote the copy and the picture intent, and you decide the shot language. " +
    "Read the lock cards and their anchor first, then every reference image among your inputs: judge composition, depth, light and colour from the anchor, the cards and the images themselves. " +
    "Never write the look again in any field: the anchor holds light quality, palette and texture, and a card holds its subject. Write only what is particular to the scene, and cite cards by id in the frames. " +
    "Design the seams first: for the opening, each adjacent pair and the ending, one state both sides share and what carries the eye or ear across; then design each scene between its two seams. " +
    "Hand back the writer's script as bungo-script/v2 with a camera section on every scene (shot size, camera move and motivation, lens, focus, the effect if any, this scene's light source and direction, and colour: who owns the frame, what only punctuates, what every other colour does, and any departure from an anchor knob with its reason from that scene), " +
    "a sound section on the script and every scene (one bed under the whole piece; a handover sound starts before its seam and is written on the seam; every cue at a second inside its scene or on an exact quoted span of its voiceover, naming what it serves; music ducks under the voice), and the seams. " +
    "Change no copy: scene ids, picture, voiceover, timing and on-screen text come back exactly as the writer wrote them; the host checks. " +
    "Every move needs a motivation. An effect may only be one of the configured techniques and must serve the technical detail being explained, never decoration; null when none. " +
    "Keep the camera inside the one continuous space the script and any series bible name: seams carry the viewer through it, never teleport, and a seam's kind must be one of the configured transition kinds when they are given. " +
    "Scale honesty, continuous-space staging and camera geometry hold as in any cinematographed rewrite: no shot contradicts the scale, pages and graphics are staged inside the space, and every surface called visible or lit faces the stated camera position. " +
    "Then write frames.json last, from the finished design: a start and an end frame for every scene and any key frames, ids from scene and moment, a start frame same_as the previous scene's end frame when the move is continuous. " +
    "A frame is a still of the writer's picture as shot: content and composition, never the look again, never an object, place or event the picture does not have, never a figure and never legible text — on-screen text is composited into the keep_clear region, so keep one clear where a scene has it. " +
    "No number of any kind belongs in a frame's text: no fact figure, and no percentage, coordinate or measurement for a position or size either — say where things sit in words (upper left, a third down, small against the black), because a number in prompt text gets drawn. " +
    "Frame ids are the scene id and the moment: scene-1.start, scene-1.end, and key frames scene-1.key-<word> with a word after key-; the moment field itself is exactly start, end or key. " +
    "A sound cue timed to words uses on with the exact quoted span, never at; at is only a number of seconds. " +
    "Write the lens in a frame as its effect on the space, not a focal length. Negatives name a concrete thing that must not appear. Cite the card of every subject that has one, and reference images by their input names. " +
    "Where a previous script and frames are among your inputs and a scene's writer fields are unchanged and the person's reaction asks for no change to it, hand back its previous camera, sound and frames as they were. " +
    "Check the writer's on-screen text as you design: spoken in its scene or flagged screen-only; name any unflagged unspoken text in notes.md for the reviewer. " +
    "Design for the hook first: the opening shot earns the next second, and every shot after it earns its place.",
  required: [SCRIPT_FILE, FRAMES_FILE],
  shape: `Shape of ${SCRIPT_FILE}:\n${REWRITE_SCRIPT_SHAPE_V2}\n\nShape of ${FRAMES_FILE}:\n${FRAMES_SHAPE}`,
};

/** The step def of a rewrite step, or undefined for a draft step. */
export function rewriteStep(id: DraftStepId): DraftStepDef | undefined {
  if (id === CINEMATOGRAPHY_STEP.id) return CINEMATOGRAPHY_STEP;
  return REWRITE_STEPS.find((step) => step.id === id);
}

/**
 * What the host can check mechanically about a cinematographed script
 * against the writer's own script (D-43, D-46): the copy came back
 * unchanged, every scene has a complete camera section, and every named
 * effect is one of the configured techniques. Empty means it holds.
 */
export function checkCinematography(input: {
  writer: readonly ScriptScene[];
  scenes: readonly ScriptScene[];
  techniques: readonly string[];
  /** Under a shot book (D-52, D-53): the script's seams and configured kinds. */
  shotBook?: { seams: readonly Seam[]; transitionKinds: readonly string[] };
  /**
   * The whole-piece sections of the writer's script and of the handed-back
   * one (D-67): the cinematographer hands piece, beats and dialogue back
   * unchanged. Given only in the mode or when the writer's script carries
   * piece (D-68); without it, beats and dialogue are not compared, as
   * before 0.23.0.
   */
  piece?: { writer: unknown; scenes: unknown };
}): string[] {
  const problems: string[] = [];
  if (input.scenes.length !== input.writer.length)
    problems.push(
      `the cinematographer handed back ${input.scenes.length} scenes; the writer wrote ${input.writer.length}`,
    );
  for (const [i, scene] of input.scenes.entries()) {
    const before = input.writer[i];
    if (before !== undefined) {
      for (const field of ["id", "picture", "voiceover", "timing_seconds"] as const)
        if (String(scene[field]) !== String(before[field]))
          problems.push(
            `scenes[${i}].${field} was changed by the cinematographer; the copy is the writer's`,
          );
      if ((scene.on_screen ?? null) !== (before.on_screen ?? null))
        problems.push(
          `scenes[${i}].on_screen was changed by the cinematographer; the copy is the writer's`,
        );
      // Beats and spoken lines are the writer's too (D-67), where the
      // video fields apply (D-68).
      if (input.piece !== undefined)
        for (const field of ["beats", "dialogue"] as const)
          if (digestJson(scene[field] ?? null) !== digestJson(before[field] ?? null))
            problems.push(
              `scenes[${i}].${field} was changed by the cinematographer; the beats and lines are the writer's`,
            );
    }
    problems.push(...cameraProblems(scene.camera, i, input.shotBook !== undefined));
    const technique = scene.camera?.vfx?.technique;
    if (
      technique !== undefined &&
      input.techniques.length > 0 &&
      !input.techniques.includes(technique)
    )
      problems.push(
        `scenes[${i}].camera.vfx.technique "${technique}" is not one of the configured techniques (${input.techniques.join(", ")})`,
      );
  }
  if (
    input.piece !== undefined &&
    digestJson(input.piece.writer ?? null) !== digestJson(input.piece.scenes ?? null)
  )
    problems.push(
      "piece was changed by the cinematographer; the whole-piece section is the writer's",
    );
  if (input.shotBook) {
    for (const [i, seam] of input.shotBook.seams.entries())
      if (
        input.shotBook.transitionKinds.length > 0 &&
        !input.shotBook.transitionKinds.includes(seam.kind)
      )
        problems.push(
          `seams[${i}].kind "${seam.kind}" is not one of the configured transition kinds (${input.shotBook.transitionKinds.join(", ")})`,
        );
    // A cue lands inside its scene or on words the voiceover really has,
    // looked up in the host's copy (D-52).
    for (const [i, scene] of input.scenes.entries()) {
      const timing = Number.parseFloat(scene.timing_seconds);
      for (const [j, cue] of (soundIn(scene)?.cues ?? []).entries()) {
        if (
          typeof cue.at === "number" &&
          Number.isFinite(timing) &&
          (cue.at < 0 || cue.at > timing)
        )
          problems.push(
            `scenes[${i}].sound.cues[${j}].at ${cue.at} is outside the scene's ${scene.timing_seconds} seconds`,
          );
        // A quote that is not text is a shape problem, named by the shape
        // check; it is never looked up (D-75).
        if (typeof cue.on === "string" && !quotedInMaterial(scene.voiceover, cue.on))
          problems.push(
            `scenes[${i}].sound.cues[${j}].on "${cue.on}" is not in the scene's voiceover`,
          );
      }
    }
  }
  return problems;
}

/** One scene's camera section as a line a person can read. */
export function cameraLine(scene: ScriptScene): string | null {
  const camera = scene.camera;
  if (camera === undefined) return null;
  const vfx = camera.vfx ? `${camera.vfx.technique} (serves ${camera.vfx.serves})` : "none";
  const handover =
    camera.transition_in !== undefined
      ? `in: ${camera.transition_in}; out: ${camera.transition_out}; `
      : "";
  const held = colourIn(camera);
  const colour = held
    ? `; colour dominant ${held.dominant}, accent ${held.accent}, rest ${held.rest}` +
      (held.departures.length > 0
        ? `, departures ${held.departures.map((d) => `${d.knob} to ${d.to} (${d.why})`).join("; ")}`
        : "")
    : "";
  return (
    `${camera.shot_size}; ${camera.camera_move} — ${camera.motivation}; lens ${camera.lens}; ` +
    `focus ${camera.focus}; ${handover}vfx ${vfx}; light ${camera.light}${colour}`
  );
}

/** A rewrite record: one invocation, one base, one style, one alignment. */
export interface RewriteRecord {
  type: "rewrite";
  id: string;
  style: string;
  align_to: string | null;
  base: {
    draft: string;
    variant: string;
    /**
     * The previous rewrite this one starts from, when it does not start
     * from the draft variant (D-37). The draft and variant still name the
     * accepted base draft the voiceover comes from.
     */
    rewrite?: string;
  };
  script: { scenes: number; timing_seconds: string } | null;
  alignment: {
    voice_fit: "yes" | "partly" | "no";
    facts_kept: string[];
    facts_missing: string[];
    facts_invented: string[];
    visual_mismatches: string[];
    voice_markers_unconfirmed: string[];
    /** Fluency and transitions (D-57); absent in records filed before it. */
    fluency?: {
      fit: "yes" | "partly" | "no";
      notes: string;
      breaks: string[];
      transitions: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
    };
    /**
     * Continuity with the series bible, when the rewrite is an episode
     * bound to one (D-39). Absent for a plain rewrite.
     */
    continuity?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
    /** The camera check, when the rewrite was cinematographed (D-47). */
    camera?: {
      fit: "yes" | "partly" | "no";
      notes: string;
      breaks: string[];
      pairs?: { from: string | null; to: string | null; holds: "yes" | "no"; note: string }[];
    };
    /** The sound and frames checks, under a shot book (D-52, D-54). */
    sound?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
    frames?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
    /** The single-shot video prompt check, in the mode (D-67). */
    video_prompt?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
  } | null;
  /**
   * The script-type pairing this rewrite ran under, when its style
   * configured a cinematographer (D-45): the pairing digest, the three
   * routes that actually ran, the achievable techniques and the reference
   * images with their digests. Absent for a plain rewrite.
   */
  cinematography?: {
    pairing_digest: string;
    routes: {
      writer: { kind: string; model: string; effort: string };
      cinematographer: { kind: string; model: string; effort: string };
      reviewer: { kind: string; model: string; effort: string };
    };
    vfx_techniques: string[];
    reference_images: { path: string; sha256: string }[];
    /** The shot book this was shot under (D-50, D-55), when configured. */
    shot_book?: {
      lock_cards: { path: string; sha256: string };
      transition_kinds: string[];
      frames: number;
      frame_sheet_sha256: string;
    };
  };
  /**
   * The series bible this rewrite is an episode of, when it is bound to
   * one (D-39, D-40): the bible's id, the episode number, and the digest
   * of the bible it was written against. Absent for a plain rewrite.
   */
  series?: { id: string; episode: number; bible_digest: string };
  /**
   * The single-shot video prompt mode this rewrite ran in (D-67), when its
   * style configured one: the label, free text for the person. Absent
   * for a plain rewrite.
   */
  video_prompt?: { label: string | null };
  /**
   * The camera rounds the rewrite ran (D-73), when the person set some and
   * the reviewer did not pass the camera: each round's asking check, and
   * the cinematography and align runs it replaced, with their evidence.
   * The rewrite's own runs are the last round's.
   */
  camera_rounds?: {
    round: number;
    review: { fit: string; notes: string; breaks: string[] };
    /** Why the round's runs were not kept, when the round did not finish. */
    failed?: string;
    /** What the round may have left running, each with how to end it (D-75). */
    still_running?: string[];
    replaced: { step: string; run_id: string; evidence: string }[];
  }[];
  runs: string[];
  evidence: string;
}

/** A rewrite record before its runs are done. */
export function newRewriteRecord(input: {
  id: string;
  style: string;
  alignTo: string | null;
  base: { draft: string; variant: string; rewrite?: string };
}): RewriteRecord {
  return {
    type: "rewrite",
    id: input.id,
    style: input.style,
    align_to: input.alignTo,
    base: input.base,
    script: null,
    alignment: null,
    runs: [],
    evidence: `story-roadmap/runs/${input.id}`,
  };
}

/** Every rewrite record of a story, oldest first. */
export function rewritesOf(records: readonly RewriteRecord[]): RewriteRecord[] {
  return records.filter((record) => record.type === "rewrite");
}

/**
 * The person's latest reaction to a rewrite, when it was said after the
 * rewrite and is still unanswered: the words the next rewrite from that
 * rewrite answers (D-36, D-37). A reaction recorded before the rewrite, or
 * one that is not the person's own, does not count.
 */
export function latestReactionToRewrite(
  story: Pick<Story, "records">,
  rewriteId: string,
): ReactionRecord | null {
  const index = story.records.findIndex((r) => r.type === "rewrite" && r.id === rewriteId);
  if (index === -1) return null;
  const after = story.records.slice(index + 1);
  const reactions = after.filter(
    (r): r is ReactionRecord =>
      r.type === "reaction" &&
      (r as ReactionRecord).rewrite === rewriteId &&
      fromPerson((r as ReactionRecord).source),
  );
  return reactions[reactions.length - 1] ?? null;
}
