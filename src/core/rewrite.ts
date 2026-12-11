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

/** One scene of a rewritten script. */
export interface ScriptScene {
  id: string;
  picture: string;
  voiceover: string;
  timing_seconds: string;
  on_screen: string | null;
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
 * The shape problems of a script, before any check against the base or the
 * material. A script with no scenes is not a script.
 */
export function validateScript(raw: unknown, goalId: string | null): string[] {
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
      if (!Array.isArray(facts[key]) || !facts[key].every((v) => typeof v === "string"))
        problems.push(`facts.${key} must be a list of text`);
    }
  const visuals = raw["visuals"];
  if (!isRecord(visuals) || !Array.isArray(visuals["mismatches"]))
    problems.push("visuals needs mismatches, even when there are none");
  if (!Array.isArray(raw["left_out"]) || !raw["left_out"].every((v) => typeof v === "string"))
    problems.push("left_out must be a list of claim ids");
  // Continuity, when the rewrite is an episode bound to a series bible:
  // checked after the facts and before the visuals, and a break is a
  // review failure the way a fact failure is. Absent for a plain rewrite.
  const continuity = raw["continuity"];
  if (continuity !== undefined) {
    if (!isRecord(continuity)) problems.push("continuity must be an object");
    else {
      if (fitOf(continuity["fit"]) === null)
        problems.push("continuity fit must be yes, partly or no");
      if (!nonEmpty(continuity["notes"])) problems.push("continuity needs notes");
      if (
        !Array.isArray(continuity["breaks"]) ||
        !continuity["breaks"].every((v) => typeof v === "string")
      )
        problems.push("continuity breaks must be a list of text");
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
  if (fit === null || !Array.isArray(continuity["breaks"])) return null;
  return {
    fit,
    notes: typeof continuity["notes"] === "string" ? continuity["notes"] : "",
    breaks: continuity["breaks"].filter((v): v is string => typeof v === "string"),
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
    .map((scene) => ({
      ...scene,
      timing_seconds: String(scene["timing_seconds"]),
    }));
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
      "List every gap the script left out, by claim id. " +
      "Last, visuals, secondary: each scene's visual direction must agree with its words, and an on-screen text is either spoken or flagged screen-only. " +
      "A mismatch is a note, not a refusal.",
    required: [ALIGNMENT_FILE],
    optional: ["notes.md"],
    shape: ALIGNMENT_SHAPE,
    network: false,
  },
];

/** The step def of a rewrite step, or undefined for a draft step. */
export function rewriteStep(id: DraftStepId): DraftStepDef | undefined {
  return REWRITE_STEPS.find((step) => step.id === id);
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
  } | null;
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
