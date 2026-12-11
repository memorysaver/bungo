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
import { quotedInMaterial } from "./feedback.ts";
import { fromPerson, type Story } from "./next.ts";

/** The file the rewrite step hands in. */
export const SCRIPT_FILE = "script.json";
/** The file the align step hands in. */
export const ALIGNMENT_FILE = "alignment.json";

/** The shape of a script, as the agents are told it. */
export const REWRITE_SCRIPT_SHAPE =
  "{\n" +
  '  "schema": "bungo-script/v1",\n' +
  '  "goal_ref": "<the id of the goal the script is for>",\n' +
  '  "scenes": [\n' +
  "    {\n" +
  '      "id": "scene-1",\n' +
  '      "picture": "<what the viewer sees>",\n' +
  '      "voiceover": "<the words spoken over it>",\n' +
  '      "timing_seconds": "<how long it lasts, in seconds, as a number>",\n' +
  '      "on_screen": "<text shown on screen, or null>"\n' +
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

/** The alignment shape for a cinematographed rewrite, with continuity when it is also an episode. */
export function alignmentShape(has: { continuity: boolean; camera: boolean }): string {
  const parts = [ALIGNMENT_SHAPE.slice(0, -1)];
  if (has.continuity) parts.push(ALIGNMENT_CONTINUITY_SHAPE);
  if (has.camera) parts.push(ALIGNMENT_CAMERA_SHAPE);
  return `${parts.join(",\n")}\n}`;
}

/** How one scene is shot, as the cinematographer designs it (D-46). */
export interface SceneCamera {
  shot_size: string;
  camera_move: string;
  motivation: string;
  lens: string;
  focus: string;
  transition_in: string;
  transition_out: string;
  /** The effect and the technical detail it explains; null when the shot needs none. */
  vfx: { technique: string; serves: string } | null;
  light: string;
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
}

/** A rewritten script: scenes, picture, voiceover, timing, on-screen text. */
export interface Script {
  schema: "bungo-script/v1";
  goal_ref: string | null;
  scenes: ScriptScene[];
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
   * Continuity with the series bible, when the rewrite is an episode bound
   * to one (D-39, D-42). Absent for a plain rewrite.
   */
  continuity?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
  /**
   * The camera check, when the rewrite was cinematographed (D-47).
   * Absent for a rewrite with no cinematographer configured.
   */
  camera?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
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

/** The shape problems of one scene's camera section (D-46). */
export function cameraProblems(raw: unknown, index: number): string[] {
  if (!isRecord(raw)) return [`scenes[${index}] needs a camera section`];
  const problems: string[] = [];
  for (const field of CAMERA_FIELDS)
    if (!nonEmpty(raw[field])) problems.push(`scenes[${index}].camera needs ${field}`);
  const vfx = raw["vfx"];
  if (vfx !== null && vfx !== undefined) {
    if (!isRecord(vfx) || !nonEmpty(vfx["technique"]) || !nonEmpty(vfx["serves"]))
      problems.push(
        `scenes[${index}].camera.vfx needs a technique and the detail it serves, or null`,
      );
  }
  return problems;
}

/**
 * The shape problems of a script, before any check against the base or the
 * material. A script with no scenes is not a script.
 */
export function validateScript(
  raw: unknown,
  goalId: string | null,
  options: { camera?: boolean } = {},
): string[] {
  const problems: string[] = [];
  if (!isRecord(raw)) return ["script.json is not a JSON object"];
  if (raw["schema"] !== "bungo-script/v1") problems.push("script schema must be bungo-script/v1");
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
    if (!nonEmpty(scene["voiceover"])) problems.push(`scenes[${i}] needs a voiceover`);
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
    if (options.camera === true || scene["camera"] !== undefined)
      problems.push(...cameraProblems(scene["camera"], i));
  }
  return problems;
}

/**
 * The shape problems of an alignment. Whether its voice markers are really
 * in the script, and whether its facts are really kept, is checked by the
 * host after this, against its own copy of the script.
 */
export function validateAlignment(raw: unknown, goalId: string | null): string[] {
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
  for (const section of ["continuity", "camera"] as const) {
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
  return problems;
}

/** The continuity of an alignment, as the host holds it; null for a plain rewrite. */
export function continuityOf(
  raw: unknown,
): { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] } | null {
  if (!isRecord(raw) || !isRecord(raw["continuity"])) return null;
  const continuity = raw["continuity"];
  const fit = fitOf(continuity["fit"]);
  const breaks = textListOf(continuity["breaks"]);
  if (fit === null || breaks === null) return null;
  return {
    fit,
    notes: typeof continuity["notes"] === "string" ? continuity["notes"] : "",
    breaks,
  };
}

/** The camera check of an alignment, as the host holds it; null when not cinematographed. */
export function cameraCheckOf(
  raw: unknown,
): { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] } | null {
  if (!isRecord(raw) || !isRecord(raw["camera"])) return null;
  const camera = raw["camera"];
  const fit = fitOf(camera["fit"]);
  const breaks = textListOf(camera["breaks"]);
  if (fit === null || breaks === null) return null;
  return {
    fit,
    notes: typeof camera["notes"] === "string" ? camera["notes"] : "",
    breaks,
  };
}

/** The scenes of a script, as the host holds them. */
export function scenesOf(raw: unknown): ScriptScene[] {
  if (!isRecord(raw) || !Array.isArray(raw["scenes"])) return [];
  return raw["scenes"]
    .filter(
      (scene): scene is ScriptScene =>
        isRecord(scene) &&
        typeof scene["id"] === "string" &&
        typeof scene["picture"] === "string" &&
        typeof scene["voiceover"] === "string" &&
        (typeof scene["timing_seconds"] === "string" ||
          typeof scene["timing_seconds"] === "number"),
    )
    .map((scene) => {
      const { camera, ...rest } = scene as ScriptScene;
      return {
        ...rest,
        timing_seconds: String(scene["timing_seconds"]),
        ...(camera !== undefined && cameraProblems(camera, 0).length === 0 ? { camera } : {}),
      };
    });
}

/** The voiceover of a script, one scene after another, for looking quotes up in. */
export function scriptText(script: Script): string {
  return script.scenes
    .map((scene) => `${scene.picture}\n${scene.voiceover}\n${scene.on_screen ?? ""}`)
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
      "When the script carries a camera section on its scenes, check the camera after continuity and before the visuals: " +
      "does it stay inside the continuous space with no teleporting between shots, does no effect contradict the physics being explained, " +
      "does every effect serve the technical detail it claims, and does each shot serve the hook? A move with no motivation is a break. " +
      "Check scale honesty: no shot may visually contradict the distance or scale the episode is built on; " +
      "a shot that shows an event arriving while its scale cue still reads near is a break. " +
      "Check staging: pages, graphics and diagrams belong inside the continuous space unless the bible allows leaving it; " +
      "an interior or cutaway is a break even when its match-cut is motivated. " +
      "Check camera geometry: every surface the design calls visible must face the stated camera position; " +
      "light behaviour written on a surface the camera cannot see is a break. " +
      "Last, visuals, secondary: each scene's visual direction must agree with its words. " +
      "Every on-screen text that is not spoken in its scene and not flagged screen-only is named as a mismatch, every time, scene by scene; none is passed over. " +
      "A mismatch is a note, not a refusal. " +
      "Write alignment.json in exactly the shape given: every list in it — facts.kept, facts.missing, facts.invented, " +
      "visuals.mismatches, left_out, continuity.breaks, camera.breaks — is a list of plain strings, never a list of objects. " +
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
    }
    problems.push(...cameraProblems(scene.camera, i));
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
  return problems;
}

/** One scene's camera section as a line a person can read. */
export function cameraLine(scene: ScriptScene): string | null {
  const camera = scene.camera;
  if (camera === undefined) return null;
  const vfx = camera.vfx ? `${camera.vfx.technique} (serves ${camera.vfx.serves})` : "none";
  return (
    `${camera.shot_size}; ${camera.camera_move} — ${camera.motivation}; lens ${camera.lens}; ` +
    `focus ${camera.focus}; in: ${camera.transition_in}; out: ${camera.transition_out}; ` +
    `vfx ${vfx}; light ${camera.light}`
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
    /**
     * Continuity with the series bible, when the rewrite is an episode
     * bound to one (D-39). Absent for a plain rewrite.
     */
    continuity?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
    /** The camera check, when the rewrite was cinematographed (D-47). */
    camera?: { fit: "yes" | "partly" | "no"; notes: string; breaks: string[] };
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
  };
  /**
   * The series bible this rewrite is an episode of, when it is bound to
   * one (D-39, D-40): the bible's id, the episode number, and the digest
   * of the bible it was written against. Absent for a plain rewrite.
   */
  series?: { id: string; episode: number; bible_digest: string };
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
