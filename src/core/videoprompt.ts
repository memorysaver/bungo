/**
 * The single-shot video prompt (D-67): one generation request for a whole
 * piece, assembled by the host from a rewrite's script and the story's
 * layers, and given in two parts (D-82): the model prompt, the only text
 * pasted into the video model, and the alignment sheet, for the person.
 *
 * bungo assembles and checks; the routed writer (and cinematographer)
 * wrote every field. Every part of the prompt is a field's own text with
 * where it came from, the way the frame sheet's parts are (D-54); bungo
 * adds only titles, the seconds counted from the piece's start, and a few
 * fixed labels a field implies (a locked line, no narration, none). It
 * writes for one target, Kling 4.5 text to video (D-83), and calls no
 * model and no video API.
 */
import type { ResolvedVideoPromptSlots } from "./compose.ts";
import { digestJson, sha256 } from "./digest.ts";
import {
  beatsIn,
  type Script,
  type ScriptScene,
  scriptOf,
  soundIn,
  stateIn,
  validateScript,
} from "./rewrite.ts";
import {
  type AlignmentInput,
  buildModelPrompt,
  type GivenNegative,
  type Line,
  type ModelPrompt,
  modelPromptMarkdown,
  type PlacedScene,
  type PromptPart,
  reasonsOf,
  seamWords,
  VIDEO_TARGET,
} from "./videoparts.ts";
import {
  type DialogueLine,
  fmtSeconds,
  negativeOf,
  type PieceSection,
  resolveSpoken,
  spokenOrder,
  secondsOf,
  SPEECH_PACE,
  type SpokenItem,
  type VideoCard,
} from "./videoscript.ts";
import { cameraWords, inner, kindWords, moves, said, sentence } from "./videowords.ts";

export { cameraWords } from "./videowords.ts";
export type { PromptPart } from "./videoparts.ts";

/**
 * The marker a writer ends unspoken on-screen text with (the rewrite's
 * screen-only rule). It is an instruction to the reviewer, never text to
 * draw: the assembly leaves out every one in the field, however many
 * texts the field has (D-68).
 */
const SCREEN_ONLY = /[ \t]*\(screen-only\)/gi;

/** The model prompt as bungo assembles it, as Markdown: the draft the final pass is made on (D-82, D-84). */
export const VIDEO_PROMPT_FILE = "video-prompt.md";
/** The alignment sheet, as Markdown: for the person, never for the model (D-82). */
export const VIDEO_ALIGNMENT_FILE = "alignment.md";
/** The final-pass copy, as Markdown: the one text to paste (D-84). */
export const VIDEO_FINAL_FILE = "final-prompt.md";
/** Every field's text with where it came from, and both parts' structure. */
export const VIDEO_PROMPT_JSON_FILE = "video-prompt.json";

/**
 * The eight sections of the full record (video-prompt.json), in exactly
 * this order: every field as filed. The model prompt puts them together
 * shot by shot (D-82).
 */
export const VIDEO_PROMPT_SECTIONS = [
  { key: "art-direction", title: "Art direction" },
  { key: "cards", title: "Character and prop cards" },
  { key: "beats", title: "Beats, second by second" },
  { key: "camera", title: "Camera" },
  { key: "performance", title: "Performance timing" },
  { key: "sound-dialogue", title: "Sound and dialogue" },
  { key: "negatives", title: "Negatives" },
  { key: "punchline", title: "Punchline" },
] as const;
export type VideoPromptSectionKey = (typeof VIDEO_PROMPT_SECTIONS)[number]["key"];

/** The prompt as filed: `bungo-video-prompt/v1`. */
export interface VideoPrompt {
  schema: "bungo-video-prompt/v1";
  story: string;
  rewrite: string;
  style: string;
  label: string | null;
  total_seconds: number;
  /**
   * How many shots the one generation request holds (D-73): the script's
   * scenes, joined by the transitions of the camera section.
   */
  shots: number;
  /**
   * Whether a handover between two shots carries the take on without a
   * cut (a continuous take, a oner), so the header never says there is
   * none (D-74).
   */
  takes_on: boolean;
  locks: {
    script_sha256: string;
    art_direction: { from: string; sha256: string } | null;
    cards: { id: string; from: string; sha256: string }[];
  };
  sections: { key: VideoPromptSectionKey; title: string; parts: PromptPart[] }[];
  /** The video model it is written for (D-83). */
  target: string;
  /** The model prompt, shot by shot, with what it leaves out as already said (D-82). */
  model: ModelPrompt;
  /** Why an effect, a sound or a colour is there: on the alignment sheet only (D-82). */
  reasons: PromptPart[];
}

/** A video prompt on the story's ledger (D-67): hashes and references, never the prompt itself. */
export interface VideoPromptRecord {
  type: "video-prompt";
  id: string;
  /** The rewrite whose script it was assembled from. */
  rewrite: string;
  style: string;
  label: string | null;
  total_seconds: number;
  /** The section keys, in order. */
  sections: string[];
  /** The ids of the cards it holds, layer cards first. */
  cards: string[];
  /** Where the art-direction anchor came from, and its digest; null without one. */
  art_direction: { from: string; sha256: string } | null;
  script_sha256: string;
  /** sha256 of video-prompt.md (the model prompt) and of video-prompt.json as written. */
  prompt_sha256: string;
  json_sha256: string;
  /** sha256 of alignment.md as written; absent before 0.24.0, when video-prompt.md held both parts (D-82). */
  alignment_sha256?: string;
  /** The video model it is written for, and how much of its prompt limit the text takes (D-83). */
  target?: { model: string; share: number };
  /** The model prompt's length in characters (D-71). */
  characters?: number;
  /** What the rewrite's reviewer said of it, when a check did not pass (D-71). */
  review?: PromptReview;
  /** What may not fit in its seconds, as warned (D-73). */
  feasibility?: string[];
  /** The longest camera text, where it came from and its length (D-73); null with none. */
  camera_longest?: { from: string; characters: number } | null;
  evidence: string;
  recorded_at: string;
}

/**
 * The final-pass copy of a video prompt on the story's ledger (D-84): the
 * text the person pastes, checked to be the draft with cuts only.
 */
export interface VideoPromptFinalRecord {
  type: "video-prompt-final";
  id: string;
  /** The video prompt it is cut from, and the rewrite behind that. */
  video_prompt: string;
  rewrite: string;
  /** sha256 of the draft (video-prompt.md) and of the copy as written. */
  draft_sha256: string;
  final_sha256: string;
  /** Lengths in characters. */
  draft_characters: number;
  characters: number;
  /** How many sentences of the draft were left out; before 0.24.1, how many lines were shortened or left out. */
  cuts: number;
  target: { model: string; share: number };
  /** The copy's file, relative to the project root. */
  evidence: string;
  recorded_at: string;
}

/** A reviewer's verdict on one check of the rewrite a prompt is assembled from. */
export interface ReviewedCheck {
  check: "camera" | "video_prompt" | "frames" | "sound";
  fit: "yes" | "partly" | "no";
  notes: string;
  breaks: string[];
}

/**
 * What the rewrite's reviewer said of the checks a video prompt rests on
 * (D-71): the worst fit over the camera, video prompt, frames and sound
 * checks the alignment has, and every check that did not pass, with its
 * breaks. Null fit when the alignment has none of them.
 */
export interface PromptReview {
  fit: "yes" | "partly" | "no" | null;
  checks: ReviewedCheck[];
}

/** The review a prompt rests on, from a rewrite record's alignment (D-71). */
export function promptReviewOf(
  alignment: Partial<
    Record<ReviewedCheck["check"], Omit<ReviewedCheck, "check"> | undefined>
  > | null,
): PromptReview {
  const order = ["yes", "partly", "no"] as const;
  let fit: PromptReview["fit"] = null;
  const checks: ReviewedCheck[] = [];
  for (const check of ["camera", "video_prompt", "frames", "sound"] as const) {
    const verdict = alignment?.[check];
    if (verdict === undefined || !order.includes(verdict.fit)) continue;
    if (fit === null || order.indexOf(verdict.fit) > order.indexOf(fit)) fit = verdict.fit;
    if (verdict.fit !== "yes")
      checks.push({
        check,
        fit: verdict.fit,
        notes: verdict.notes ?? "",
        breaks: Array.isArray(verdict.breaks) ? verdict.breaks : [],
      });
  }
  return { fit, checks };
}

/** Every video prompt record of a story, oldest first. */
export function videoPromptsOf(records: readonly { type: string }[]): VideoPromptRecord[] {
  return records.filter((r): r is VideoPromptRecord => r.type === "video-prompt");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * The fewest decimals, six or more, that keep every distinct second of the
 * list apart when printed (D-74); at most 15.
 */
export function secondsDigits(seconds: readonly number[]): number {
  const sorted = [...seconds].sort((a, b) => a - b);
  for (let digits = 6; digits < 15; digits += 1) {
    const apart = sorted.every((n, i) => {
      const next = sorted[i + 1];
      return (
        next === undefined ||
        next - n <= 1e-12 ||
        fmtSeconds(n, digits) !== fmtSeconds(next, digits)
      );
    });
    if (apart) return digits;
  }
  return 15;
}

/** A scene's text on screen, without the reviewer's marker (D-68). */
function onScreenOf(scene: ScriptScene): string {
  return (scene.on_screen ?? "").replace(SCREEN_ONLY, "");
}

function provenance(from: { layer: string; layer_id: string; scope: string }): string {
  return `${from.layer}/${from.layer_id}: ${from.scope}`;
}

function cardDigest(card: VideoCard): string {
  return digestJson({
    id: card.id,
    kind: card.kind ?? null,
    names: card.names,
    text: card.text,
    expressions: card.expressions ?? [],
  });
}

function cardParts(card: VideoCard, from: string): PromptPart[] {
  return [
    { from, text: `${card.names}${card.kind ? ` (${card.kind})` : ""}: ${card.text}` },
    ...(card.expressions ?? []).map((expression) => ({
      from: `${from}.expressions.${expression.name}`,
      text: `Expression "${expression.name}": ${expression.text}`,
      level: 1 as const,
    })),
  ];
}

/**
 * Check a rewrite's script in the mode and assemble its prompt (D-67). Any
 * problem returns the problems and nothing else: a prompt is never built
 * from a script that does not hold.
 */
export function buildVideoPrompt(input: {
  story: string;
  rewrite: { id: string; style: string };
  script: unknown;
  slots: ResolvedVideoPromptSlots;
  label: string | null;
}):
  | { ok: false; problems: string[] }
  | {
      ok: true;
      prompt: VideoPrompt;
      /** The model prompt: the text to paste (D-82). */
      markdown: string;
      /** The alignment sheet, all but what the command measures and warns of (D-82). */
      alignment: Omit<AlignmentInput, "measures" | "warnings">;
      warnings: string[];
      /**
       * What goes against the target's format because a field says it so, or
       * was left out for it (D-95): for the agent, never on the sheet.
       */
      notes: string[];
      /** The model prompt's length in characters (D-71). */
      characters: number;
      /**
       * What may not fit in its seconds (D-73): a line too long to say in
       * its time, a beat too short for all it carries. Also in warnings.
       */
      feasibility: string[];
      /** Every camera text of the prompt, with where it came from and its length (D-73). */
      camera_texts: { from: string; characters: number }[];
    } {
  const raw = input.script;
  if (!isRecord(raw)) return { ok: false, problems: ["script.json is not a JSON object"] };
  const goalRef = typeof raw["goal_ref"] === "string" ? raw["goal_ref"] : null;
  const problems = validateScript(raw, goalRef, {
    readBack: true,
    videoPrompt: {
      requireCamera: true,
      cardIds: input.slots.cards.map((card) => card.id),
      standingNegatives: input.slots.negatives.length > 0,
    },
  });
  if (problems.length > 0) return { ok: false, problems };

  const script = scriptOf(raw);
  // The section as the host holds it: null fields left out (D-68).
  const piece: PieceSection = script.piece ?? {};
  const total = piece.total_seconds as number;
  // Where each scene sits in the piece: every scene's seconds are numbers here.
  let cursor = 0;
  const placed = script.scenes.map((scene): PlacedScene => {
    const seconds = secondsOf(scene.timing_seconds) as number;
    const start = cursor;
    cursor += seconds;
    const beats: { at: [number, number]; index: number }[] = [];
    // A beat is shown inside its scene (D-73): seconds the check took as
    // equal within its tolerance never print past the scene's edges.
    const inside = (n: number): number => Math.min(Math.max(n, start), start + seconds);
    // A beat runs from where the one before it ends to its own end, the
    // same edges the check measured (D-76): a range's declared end, or a
    // duration after the beat before; small differences never add up.
    let at = start;
    for (const [index, beat] of beatsIn(script, scene).entries()) {
      const end = beat.seconds ? start + beat.seconds[1] : at + (beat.duration as number);
      beats.push({ at: [inside(at), inside(end)], index });
      at = end;
    }
    return { scene, start, end: start + seconds, beats };
  });
  const sceneFrom = (id: string, field: string): string => `scenes.${id}.${field}`;
  const resolved = resolveSpoken(raw);
  // The punchline's window, inside the piece: an end the check took as equal
  // within its tolerance prints as the piece's end (D-76).
  const landing = piece.punchline
    ? ([piece.punchline.seconds[0], Math.min(piece.punchline.seconds[1], total)] as const)
    : null;
  // Seconds are printed as finely as it takes to keep apart every edge the
  // checks keep apart (D-74): six decimals, more only where rounding would
  // make two different seconds one, so no beat prints with no length.
  const digits = secondsDigits([
    ...placed.flatMap((p) => [p.start, p.end, ...p.beats.flatMap((b) => b.at)]),
    ...resolved.items.flatMap((item) => (item.at !== null ? [item.at] : [])),
    ...(landing ?? []),
    // A cue at a second prints apart from every other second (D-78).
    ...placed.flatMap((p) =>
      (soundIn(p.scene)?.cues ?? []).flatMap((cue) =>
        typeof cue.at === "number" ? [p.start + cue.at] : [],
      ),
    ),
  ]);
  const sec = (n: number): string => fmtSeconds(n, digits);
  const range = (from: number, to: number): string => `${sec(from)}–${sec(to)} s`;

  const sections = new Map<VideoPromptSectionKey, PromptPart[]>(
    VIDEO_PROMPT_SECTIONS.map((section) => [section.key, []]),
  );
  const push = (key: VideoPromptSectionKey, part: PromptPart): void => {
    sections.get(key)?.push(part);
  };

  // 1. Art direction: the anchor of the layers, then what this piece adds.
  const anchor = input.slots.art_direction;
  if (anchor) push("art-direction", { from: provenance(anchor.from), text: anchor.text });
  if (nonEmpty(piece.art_direction))
    push("art-direction", { from: "piece.art_direction", text: piece.art_direction });
  // What stays the same across the cuts (D-73), under bungo's own labels.
  const continuityLabels: [keyof NonNullable<PieceSection["continuity"]>, string][] = [
    ["space", "Space and screen direction, kept across every cut"],
    ["light", "Light, from where it falls on the set, kept across every cut"],
    ["hands", "Hands and what they hold, kept across every cut"],
  ];
  const kept = continuityLabels.flatMap(([key, label]): Line[] => {
    const text = piece.continuity?.[key];
    return said(text) ? [{ from: `piece.continuity.${key}`, lead: `${label}: `, text }] : [];
  });
  for (const { from, lead, text } of kept)
    push("art-direction", { from, text: `${lead ?? ""}${text}` });
  const look: Line[] = [
    // The person's own anchor stays word for word.
    ...(anchor ? [{ from: provenance(anchor.from), text: anchor.text, whole: true as const }] : []),
    ...(nonEmpty(piece.art_direction)
      ? [{ from: "piece.art_direction", text: piece.art_direction }]
      : []),
    ...kept,
  ];

  // 2. Cards: the layers' cards the piece names (all of them when it names
  // none), word for word, then the piece's own.
  const named = piece.cards;
  const layerCards =
    named === undefined
      ? input.slots.cards
      : named.flatMap((id) => input.slots.cards.filter((card) => card.id === id));
  const subjects: { from: string; card: VideoCard }[] = [];
  for (const card of layerCards) {
    const { from, ...plain } = card;
    subjects.push({ from: provenance(from), card: plain });
    for (const part of cardParts(plain, provenance(from))) push("cards", part);
  }
  for (const card of piece.extra_cards ?? []) {
    subjects.push({ from: `piece.extra_cards.${card.id}`, card });
    for (const part of cardParts(card, `piece.extra_cards.${card.id}`)) push("cards", part);
  }

  // 3. Beats: each scene where it sits in the piece, and its beats inside it.
  for (const { scene, start, end, beats } of placed) {
    push("beats", {
      from: sceneFrom(scene.id, "picture"),
      text: `${range(start, end)} · ${scene.id}: ${scene.picture}`,
    });
    const onScreen = onScreenOf(scene);
    if (onScreen.trim() !== "")
      push("beats", {
        from: sceneFrom(scene.id, "on_screen"),
        text: `On screen: ${onScreen}`,
        level: 1,
      });
    // What the shot's objects and hands are as it starts and ends (D-73).
    const state = stateIn(script, scene);
    if (said(state?.start))
      push("beats", {
        from: sceneFrom(scene.id, "state.start"),
        text: `As the shot starts: ${state.start}`,
        level: 1,
      });
    for (const { at, index } of beats)
      push("beats", {
        from: sceneFrom(scene.id, `beats[${index}].action`),
        text: `${range(at[0], at[1])}: ${beatsIn(script, scene)[index]?.action ?? ""}`,
        level: 1,
      });
    if (said(state?.end))
      push("beats", {
        from: sceneFrom(scene.id, "state.end"),
        text: `As the shot ends: ${state.end}`,
        level: 1,
      });
  }

  // 4. Camera, as a video model reads it (D-71): each scene's camera
  // section over the scene's seconds, each beat's move over the seconds it
  // runs, and each handover at its second; no field names, no scene ids.
  const sceneAt = new Map(placed.map((p) => [p.scene.id, p]));
  const cameraWarnings: string[] = [];
  for (const { scene, start, end, beats } of placed) {
    const words = scene.camera ? cameraWords(scene.camera) : "";
    const sceneBeats = beatsIn(script, scene);
    // A placeholder ("none", "n/a") is left out, like an empty field (D-72).
    const moves = beats.filter(({ index }) => said(sceneBeats[index]?.camera));
    // Two moves over the same seconds read as noise (D-72): told, never refused.
    let runsUntil = -1;
    let runningFrom = -1;
    for (const { index } of moves) {
      if (index <= runsUntil)
        cameraWarnings.push(
          `In scene ${scene.id}, beat ${index}'s camera starts while the move of beat ${runningFrom} still runs (camera_through ${String(sceneBeats[runningFrom]?.camera_through)}): two moves over the same seconds. Keep one.`,
        );
      const through = sceneBeats[index]?.camera_through;
      const last = through === "end" ? beats.length - 1 : (through ?? index);
      if (last > runsUntil) {
        runsUntil = last;
        runningFrom = index;
      }
    }
    if (words !== "")
      push("camera", {
        from: sceneFrom(scene.id, "camera"),
        text: `${range(start, end)}: ${words}`,
      });
    else if (moves.length === 0) continue;
    for (const { at, index } of moves) {
      const beat = sceneBeats[index];
      const through = beat?.camera_through;
      const until =
        through === "end" ? end : through !== undefined ? (beats[through]?.at[1] ?? at[1]) : at[1];
      push("camera", {
        from: sceneFrom(scene.id, `beats[${index}].camera`),
        text: `${range(at[0], until)}: ${sentence(beat?.camera ?? "")}`,
        ...(words !== "" ? { level: 1 as const } : {}),
      });
    }
  }
  for (const [k, seam] of (script.seams ?? []).entries()) {
    const second =
      seam.to !== null
        ? (sceneAt.get(seam.to)?.start ?? 0)
        : seam.from !== null
          ? (sceneAt.get(seam.from)?.end ?? total)
          : 0;
    const words = seamWords(seam);
    if (words === "") continue;
    push("camera", {
      from: `seams[${k}]`,
      text: `${sec(second)} s: ${words}`,
    });
  }
  // A scene with nothing a model can shoot from is refused by the script
  // check above (D-72): a placeholder is no camera, so none is left here.

  // 5. Performance timing: the piece's register, then each beat's.
  if (said(piece.performance))
    push("performance", { from: "piece.performance", text: piece.performance });
  for (const { scene, beats } of placed)
    for (const { at, index } of beats) {
      const performance = beatsIn(script, scene)[index]?.performance;
      if (said(performance))
        push("performance", {
          from: sceneFrom(scene.id, `beats[${index}].performance`),
          text: `${range(at[0], at[1])}: ${performance}`,
        });
    }

  // 6. Sound and dialogue: the piece's sound, each scene's and beat's, the
  // handover sounds of the seams, then every spoken line in time order,
  // under the lock when there is one.
  if (nonEmpty(piece.sound)) push("sound-dialogue", { from: "piece.sound", text: piece.sound });
  if (script.sound?.bed)
    push("sound-dialogue", { from: "sound.bed", text: `Bed: ${script.sound.bed}` });
  if (script.sound?.music)
    push("sound-dialogue", { from: "sound.music", text: `Music: ${script.sound.music}` });
  for (const { scene, start, end, beats } of placed) {
    const sound = soundIn(scene);
    if (sound) {
      const cues = sound.cues
        .map((cue) =>
          typeof cue.at === "number"
            ? `${sec(start + cue.at)} s ${cue.sound}`
            : `on "${cue.on ?? ""}" ${cue.sound}`,
        )
        .join("; ");
      push("sound-dialogue", {
        from: sceneFrom(scene.id, "sound"),
        text: `${range(start, end)} · ${scene.id}: bed ${sound.bed}${cues ? `; ${cues}` : ""}${sound.music ? `; music ${sound.music}` : ""}`,
      });
    }
    for (const { at, index } of beats) {
      const sound = beatsIn(script, scene)[index]?.sound;
      if (said(sound))
        push("sound-dialogue", {
          from: sceneFrom(scene.id, `beats[${index}].sound`),
          text: `${range(at[0], at[1])}: ${sound}`,
        });
    }
  }
  // A sound that crosses a handover is written on its seam (D-52): placed
  // at the second the next scene starts (0 for the opening, the end for
  // the ending).
  for (const [k, seam] of (script.seams ?? []).entries()) {
    if (!said(seam.sound)) continue;
    const second =
      seam.to !== null
        ? (sceneAt.get(seam.to)?.start ?? 0)
        : seam.from !== null
          ? (sceneAt.get(seam.from)?.end ?? total)
          : 0;
    push("sound-dialogue", {
      from: `seams[${k}].sound`,
      text: `${sec(second)} s · handover ${seam.from ?? "opening"} to ${seam.to ?? "ending"}: ${seam.sound}`,
    });
  }
  // Where each line is spoken comes from the same resolution the lock was
  // checked with (D-68): its own second, else its lock line's, else its scene.
  const lock = piece.dialogue_lock;
  // In the one order every reader uses (D-81).
  const spoken = spokenOrder(resolved.items).map((item) => {
    const placedScene = placed[item.scene];
    const window = placedScene ? range(placedScene.start, placedScene.end) : "";
    // A line is shown inside the scene that speaks it (D-73).
    const at =
      item.at !== null && placedScene
        ? Math.min(Math.max(item.at, placedScene.start), placedScene.end)
        : item.at;
    const when = at !== null ? `${sec(at)} s` : window;
    const sceneId = placedScene?.scene.id ?? `${item.scene}`;
    return {
      part: {
        from:
          item.kind === "narration"
            ? sceneFrom(sceneId, "voiceover")
            : sceneFrom(sceneId, `dialogue[${item.entry ?? 0}]`),
        text:
          item.kind === "narration"
            ? `${when} · narration: "${item.line}"`
            : `${when} · ${item.speaker ?? ""}: "${item.line}"`,
        ...(lock ? { level: 1 as const } : {}),
      },
    };
  });
  if (lock?.no_narration)
    push("sound-dialogue", { from: "piece.dialogue_lock.no_narration", text: "No narration." });
  if (spoken.length === 0) push("sound-dialogue", { from: "scenes", text: "No spoken words." });
  else {
    if (lock)
      push("sound-dialogue", {
        from: "piece.dialogue_lock",
        text: "Only these lines are spoken, word for word; nothing else is said.",
      });
    for (const { part } of spoken) push("sound-dialogue", part);
  }

  // 7. Negatives: the layers' standing ones first (D-71), then the piece's, as written.
  const negatives: GivenNegative[] = [];
  const forbid = (given: GivenNegative): void => {
    negatives.push(given);
    push("negatives", { from: given.from, text: given.text });
  };
  for (const negative of input.slots.negatives)
    forbid({ from: provenance(negative.from), text: negative.text, plain: negative.text });
  // A negative with an exception says when it does not hold (D-73).
  for (const [k, given] of (piece.negatives ?? []).entries()) {
    const negative = negativeOf(given);
    forbid({
      from: `piece.negatives[${k}]`,
      text:
        negative.except !== undefined
          ? `${inner(negative.text)}, except ${inner(negative.except).replace(/^except\s+/i, "")}`
          : negative.text,
      plain: negative.text,
      ...(negative.except !== undefined ? { except: negative.except } : {}),
    });
  }

  // 8. Punchline: how the last seconds land.
  const punchline = piece.punchline;
  if (punchline) {
    const [from, to] = landing ?? punchline.seconds;
    push("punchline", { from: "piece.punchline.seconds", text: range(from, to) });
    const labelled: [keyof typeof punchline, string][] = [
      ["setup", "Setup"],
      ["escalation", "Escalation"],
      ["silence", "Silence before the beat"],
      ["beat", "The beat"],
      ["reaction", "Reaction hold"],
      ["callback", "Callback"],
    ];
    for (const [field, label] of labelled) {
      const text = punchline[field];
      if (nonEmpty(text))
        push("punchline", {
          from: `piece.punchline.${field}`,
          text: `${label}: ${text}`,
          level: 1,
        });
    }
  }

  // The model prompt puts the same fields together shot by shot (D-82).
  const own = (key: VideoPromptSectionKey): PromptPart[] => [...(sections.get(key) ?? [])];
  const {
    model,
    warnings: unread,
    notes,
  } = buildModelPrompt({
    script,
    piece,
    total,
    digits,
    placed,
    spoken: resolved.items,
    look,
    cards: own("cards"),
    subjects,
    negatives,
    onScreen: onScreenOf,
  });

  // A section a piece leaves empty says so, so the eight stay in place.
  for (const parts of sections.values())
    if (parts.length === 0) parts.push({ from: "none", text: "None." });

  const prompt: VideoPrompt = {
    schema: "bungo-video-prompt/v1",
    story: input.story,
    rewrite: input.rewrite.id,
    style: input.rewrite.style,
    label: input.label,
    total_seconds: total,
    shots: script.scenes.length,
    takes_on: takesOn(script),
    locks: {
      script_sha256: digestJson(raw),
      art_direction: anchor ? { from: provenance(anchor.from), sha256: sha256(anchor.text) } : null,
      cards: layerCards.map((card) => {
        const { from, ...plain } = card;
        return { id: card.id, from: provenance(from), sha256: cardDigest(plain) };
      }),
    },
    sections: VIDEO_PROMPT_SECTIONS.map((section) => ({
      key: section.key,
      title: section.title,
      parts: sections.get(section.key) ?? [],
    })),
    target: VIDEO_TARGET.name,
    model,
    reasons: reasonsOf(script),
  };
  const warnings = [
    ...resolved.unspoken.map(
      (line: DialogueLine) =>
        `The dialogue lock's line "${line.speaker}: ${line.line}" is spoken in no scene.`,
    ),
    ...cameraWarnings,
    ...unread,
  ];
  // A punchline lands at the end of the piece; one that ends earlier is
  // told, never refused (D-71).
  if (punchline && Math.abs(punchline.seconds[1] - total) > 1e-6)
    warnings.push(
      `The punchline ends at ${sec(punchline.seconds[1])} s; the piece runs ${sec(total)} s. A punchline usually lands in the last seconds: check that the time after it is the reaction held, not a new beat.`,
    );
  const feasibility = feasibilityOf(script, placed, resolved.items, digits);
  warnings.push(...feasibility);
  const markdown = modelPromptMarkdown(model);
  return {
    ok: true,
    prompt,
    markdown,
    alignment: {
      title: `One video, ${sec(total)} seconds, in one generation request`,
      shape: shapeSentence(prompt, digits),
      label: input.label,
      model,
      punchline: sections.get("punchline") ?? [],
      reasons: prompt.reasons,
      draft: VIDEO_PROMPT_FILE,
      final: VIDEO_FINAL_FILE,
    },
    warnings,
    notes,
    characters: promptCharacters(markdown),
    feasibility,
    camera_texts: (sections.get("camera") ?? [])
      .filter((part) => part.from !== "none")
      .map((part) => ({
        from: part.from,
        characters: Array.from(part.text.replace(/^[^:]*: /, "")).length,
      })),
  };
}

/** The seconds a line needs at the quick end of a natural pace (D-73). */
export function speakingSeconds(line: string): number {
  const dense = Array.from(
    line.matchAll(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu),
  ).length;
  const rest = line
    .replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  return dense / SPEECH_PACE.characters + rest / SPEECH_PACE.words;
}

/** A beat shorter than this carries one thing at most (D-73). */
export const CROWDED_BEAT_SECONDS = 1;

/**
 * What may not fit in its seconds (D-73), as warnings, never refusals.
 * Lines placed at a second (their own, or the lock's) are measured to the
 * next later start in their scene or the scene's end, and lines that start
 * together share that time. A line with no second is measured against its
 * whole scene, and every line of a scene together against the scene. A
 * beat shorter than about a second is crowded when it carries three of: an
 * action, a camera move (its own, or one that runs through it with
 * camera_through), a performance, and the start of a spoken line.
 */
function feasibilityOf(
  script: Script,
  placed: {
    scene: ScriptScene;
    start: number;
    end: number;
    beats: { at: [number, number]; index: number }[];
  }[],
  items: readonly SpokenItem[],
  digits: number,
): string[] {
  const found: string[] = [];
  const sec = (n: number): string => fmtSeconds(n, digits);
  const range = (from: number, to: number): string => `${sec(from)}–${sec(to)} s`;
  const who = (item: SpokenItem): string =>
    item.kind === "narration" ? "The narration" : `${item.speaker ?? "A"}'s line`;
  const pace = `even said quickly (about ${SPEECH_PACE.characters} characters or ${SPEECH_PACE.words} words a second)`;
  const tenths = (n: number): string => fmtSeconds(Math.round(n * 10) / 10);
  for (const [i, place] of placed.entries()) {
    const spoken = items.filter((item) => item.scene === i);
    // In the one order every reader uses (D-81).
    const timed = spokenOrder(spoken)
      .filter((item) => item.at !== null)
      .map((item) => ({ item, from: item.at as number }));
    const untimed = spoken.filter((item) => item.at === null);
    const sceneLength = place.end - place.start;
    let warned = false;
    // Lines that start together share the time to the next start. Starts
    // are grouped once, with the tolerance the checks use, so two seconds
    // that differ only by arithmetic are one start (D-75).
    const groups: (typeof timed)[] = [];
    for (const t of timed) {
      const open = groups.at(-1);
      if (open !== undefined && t.from - (open[0] as (typeof timed)[number]).from <= 1e-6)
        open.push(t);
      else groups.push([t]);
    }
    for (const [k, group] of groups.entries()) {
      const from = (group[0] as (typeof timed)[number]).from;
      const next = groups[k + 1]?.[0]?.from;
      const until = next ?? place.end;
      const has = until - from;
      const needs = group.reduce((sum, t) => sum + speakingSeconds(t.item.line), 0);
      if (needs <= has + 1e-6) continue;
      warned = true;
      const to = next !== undefined ? "to the next line" : "to the end of its scene";
      found.push(
        group.length === 1
          ? `${who(group[0]?.item as SpokenItem)} "${group[0]?.item.line}" in scene ${place.scene.id} needs at least ${tenths(needs)} s ${pace}, and has ${sec(has)} s from ${sec(from)} s ${to}. Shorten the line or give it more time.`
          : `${group.length} lines start together at ${sec(from)} s in scene ${place.scene.id} (${group.map((t) => `"${t.item.line}"`).join(", ")}); said one after another they need at least ${tenths(needs)} s ${pace}, and have ${sec(has)} s ${to}. Give each its own second, shorten them, or give them more time.`,
      );
    }
    for (const item of untimed) {
      const needs = speakingSeconds(item.line);
      if (needs <= sceneLength + 1e-6) continue;
      warned = true;
      found.push(
        `${who(item)} "${item.line}" in scene ${place.scene.id} has no second of its own and needs at least ${tenths(needs)} s ${pace}; the whole scene is ${sec(sceneLength)} s. Shorten the line or give the scene more time.`,
      );
    }
    // Every line of the scene together, when none alone was warned of.
    const total = spoken.reduce((sum, item) => sum + speakingSeconds(item.line), 0);
    if (!warned && spoken.length > 1 && total > sceneLength + 1e-6)
      found.push(
        `The ${spoken.length} spoken lines of scene ${place.scene.id} need at least ${tenths(total)} s together ${pace}, and the scene is ${sec(sceneLength)} s. Shorten them, drop one, or give the scene more time.`,
      );
    // Crowded beats: a move that runs on through a beat counts there too.
    const beats = beatsIn(script, place.scene);
    const moving = new Set<number>();
    for (const [index, beat] of beats.entries()) {
      if (!moves(beat.camera)) continue;
      const through = beat.camera_through;
      const last = through === "end" ? beats.length - 1 : (through ?? index);
      for (let j = index; j <= last; j += 1) moving.add(j);
    }
    for (const { at, index } of place.beats) {
      const beat = beats[index];
      if (beat === undefined) continue;
      const length = at[1] - at[0];
      if (length >= CROWDED_BEAT_SECONDS - 1e-6) continue;
      const lineStarts = timed.filter(
        (t) => t.from >= at[0] - 1e-6 && t.from < at[1] - 1e-6,
      ).length;
      const things = [
        ...(said(beat.action) ? ["an action"] : []),
        ...(moves(beat.camera)
          ? ["a camera move"]
          : moving.has(index)
            ? ["a camera move that runs through it"]
            : []),
        ...(said(beat.performance) ? ["a performance"] : []),
        ...(lineStarts > 0
          ? [
              lineStarts === 1
                ? "the start of a spoken line"
                : `the start of ${lineStarts} spoken lines`,
            ]
          : []),
      ];
      if (things.length < 3) continue;
      found.push(
        `Beat ${index} (counting from 0) of scene ${place.scene.id} (${range(at[0], at[1])}) is shorter than a second and carries ${things.slice(0, -1).join(", ")} and ${things.at(-1)} at once; a video model rarely shows them all in that time. Give it more time, or move one of them to the next beat.`,
      );
    }
  }
  return found;
}

/** Words that say a handover carries the take on without a cut (D-74). */
const TAKE_ON =
  /\b(continuous (take|shot|move)|one take|single take|oner|no cut|without a cut|unbroken (take|shot))\b/gi;

/**
 * A word right before a take's name that denies it (D-75, D-76): "not a
 * continuous take", "no continuous take", "rather than one take". Between
 * them only an article, "one", "in" or a word that sizes the take
 * ("single", "long", "true", "real", D-77): "not in one take", "never a
 * long continuous take". A word further back is about something else:
 * "not a cut but one continuous take" names one.
 */
const DENIED =
  /\b(not|never|no|no longer|instead of|rather than)\s+((a|an|the|one|in|single|long|true|real)\s+)*$/i;
/**
 * The same, for words that end a take: "ends the long oner". Never for
 * "no cut" (D-76, D-77), and never with "in" between: a push that "ends in
 * one continuous take" names one (D-78).
 */
const ENDED = /\b(ends?|ending|breaks?|broken)\s+((a|an|the|one|single|long|true|real)\s+)*$/i;

/** Whether a handover's text names a continuous take it does not deny (D-74, D-75). */
function namesTake(text: string | null | undefined): boolean {
  if (!said(text)) return false;
  const words = kindWords(text);
  return [...words.matchAll(TAKE_ON)].some((match) => {
    const before = words.slice(0, match.index);
    const noCut = /^(no cut|without a cut)$/i.test(match[0]);
    return !DENIED.test(before) && (noCut || !ENDED.test(before));
  });
}

/**
 * Whether a handover between two of the script's shots carries the take on
 * (D-74): a seam between two scenes, or a scene's handover to or from a
 * neighbour, that names a continuous take. The first shot's way in and the
 * last one's way out join no two shots.
 */
function takesOn(script: Script): boolean {
  const last = script.scenes.length - 1;
  const fromCamera = script.scenes.some(
    (scene, i) =>
      (i > 0 && namesTake(scene.camera?.transition_in)) ||
      (i < last && namesTake(scene.camera?.transition_out)),
  );
  const fromSeams = (script.seams ?? []).some(
    (seam) =>
      seam.from !== null && seam.to !== null && (namesTake(seam.kind) || namesTake(seam.carries)),
  );
  return fromCamera || fromSeams;
}

/** The sheet's fixed sentence under its title (D-71, D-73, D-74). */
function shapeSentence(prompt: VideoPrompt, digits: number): string {
  const seconds = fmtSeconds(prompt.total_seconds, digits);
  const shots = prompt.shots;
  const shape =
    shots === 1
      ? `One continuous take of ${seconds} seconds, with no cut.`
      : prompt.takes_on
        ? `${shots} shots over ${seconds} seconds, generated together as one video and joined as the shots say, some handovers carrying the take on without a cut.`
        : `${shots} shots over ${seconds} seconds, generated together as one video and joined by the cuts and transitions the shots give; not one continuous take.`;
  return `${shape} Every second in the model prompt counts from the start of the video.`;
}

/** The length of a prompt in characters, as a person counts them (D-71). */
export function promptCharacters(markdown: string): number {
  return Array.from(markdown).length;
}

/** The section keys of a prompt, in order: what a record keeps. */
export function sectionKeys(prompt: VideoPrompt): string[] {
  return prompt.sections.map((section) => section.key);
}
