/**
 * The work packet: everything one role needs for one attempt, frozen before
 * dispatch. The prompt is rendered from the packet, so the agent is told exact
 * skill paths and digests instead of discovering skills on its own.
 */
import { MODEL_PROMPT_GUIDE, VIDEO_TARGET } from "./videoparts.ts";
import { type CheckedClaim, gapReason, type ReaderCard, TERM_PROBLEMS } from "./brief.ts";
import { attemptId, type AttemptIdentity, type ReviewTarget } from "./contracts.ts";
import type { Composition, HardRule, RouteSpec } from "./compose.ts";
import { digestJson } from "./digest.ts";
import {
  type CheckedBaseChange,
  DIRECTIONS,
  type DraftStepDef,
  type DraftStepId,
  OWN_TEXT_VARIANT,
  VARIANTS,
} from "./draft.ts";
import {
  type FillGap,
  snapshotNames,
  UNFILLED_REASONS,
  UNFILLED_TEXT,
  type UnfilledWhy,
} from "./fill.ts";
import {
  anchoredEntries,
  type BriefEntry,
  FEEDBACK_FIELDS,
  type FeedbackRecord,
  FIELD_TEXT,
  type Seed,
} from "./feedback.ts";
import {
  type Axis,
  BASE_DRAFT_KIND,
  CORE_GATE_INDEPENDENT_REVIEW,
  FEEL_ROLE,
  FEEL_SCOPE,
  FETCHED_KIND,
  REFRAME_ROLE,
  isDraftKind,
  type ModuleSwitches,
  PRIOR_DRAFT_KIND,
  RESULT_FILE,
  type RoleDef,
  type RoleId,
  type StageId,
} from "./model.ts";
import { aboutText, type PacketEarlierWords } from "./earlier.ts";
import type { GoalRecord } from "./next.ts";
import {
  NOTHING_REASONS,
  NOTHING_TEXT,
  proposedText,
  type ReframeBriefTerm,
  type ReframeFrom,
  type ReframeSource,
  type WordsPart,
} from "./reframe.ts";
import { TERM_BANK, TERM_CATEGORIES, termCategory, termText } from "./terms.ts";
import { type LimitPart, limitLines } from "./limits.ts";
import { SETUP_SCOPE, type SetupTaskDef, type SetupTaskId } from "./setup.ts";
import type { Bar, StandardView } from "./standard.ts";
import { SPEECH_PACE } from "./videoscript.ts";

/** How long a camera text should be when the person set no length (D-73): guidance, never checked. */
export const CAMERA_TEXT_GUIDE = 120;

/**
 * The project's scoring standard as a role is given it.
 *   score     this role scores the draft against it
 *   meet      this role's draft is scored against it
 *   evidence  this role fetches the data its data-backed bars are judged from
 *   know      the role works from material that was scored against it
 *   aim       draft loop: the writer is told what the person holds copy to
 *   notes     draft loop: the reviewer says in a note how the drafts stand
 *             against each bar; nothing is passed or failed
 */
export interface PacketStandard {
  sha256: string;
  title: string;
  bars: Bar[];
  use: "score" | "meet" | "evidence" | "know" | "aim" | "notes";
  /** Name of the packet input that holds it. */
  input: string;
}

/** Set when the packet answers a review that did not pass. */
export interface PacketRevision {
  /** The ledger record of that review. */
  review: string;
  /** Name of the packet input that holds the reviewer's notes. */
  notes: string;
  failed_rounds: number;
  max_rounds: number | null;
}

export interface PacketSkill {
  id: string;
  axis: Axis;
  /** "selected" by composition, or only "referenced" by a selected skill. */
  why: "selected" | "referenced";
  entry: string;
  /** Path of the skill folder inside the run dir. */
  path: string;
  skill_sha256: string;
  tree_sha256: string;
}

export interface PacketInput {
  name: string;
  /** Path inside the run dir. */
  path: string;
  sha256: string;
}

/** The genre a piece is written in, as the project's layers declare it. */
export interface PacketGenre {
  id: string;
  kind?: string;
  description?: string;
}

/** Set on the packets of a draft round. */
export interface PacketDraft {
  round: number;
  step: DraftStepId;
  /** Rounds written so far, this one included, and the project's cap. */
  rounds: { used: number; max: number };
  /** How many variants the writer hands in, and how many directions the reviewer offers. */
  variants: { min: number; max: number };
  directions: { min: number; max: number };
  modules: ModuleSwitches;
  /** The files the piece is written from: packet inputs, by name. */
  /** `decided_by` says who decided a direction recorded with `bungo direction` (D-58). */
  material: { input: string; kind: string; decided_by?: string }[];
  /** From the second round on: what the person said about the previous one. */
  reaction?: {
    /** Name of the packet input that holds it. */
    input: string;
    /** The person's own words, unedited. */
    words: string;
    /** The direction they chose, in a few words; null when they chose none. */
    direction: string | null;
    /** Prefix of the packet inputs that hold the previous round. */
    previous: string;
    /** Set when the words were replayed from elsewhere and nobody confirmed them at a terminal. */
    replayed_from?: string;
    /** The brief step only: the packet input that holds the previous round's reader card and material check. */
    brief?: string;
  };
  /**
   * The person's own text, which they accepted as the piece (D-58), for the
   * brief, write and review steps of a round written after it: the input
   * that holds the host's copy, and its digest.
   */
  own_text?: { input: string; sha256: string };
  /**
   * What the person said about this piece before the words this step answers,
   * and what they took and passed over, oldest first (D-105): the steps of a
   * round and of a rewrite. Absent when they had said nothing else.
   */
  earlier?: PacketEarlier;
  /** What that reaction comes down to, entry by entry, when it was taken apart. */
  feedback?: PacketFeedback;
  /** The reader card and the material check of this round, for the steps that come after the brief. */
  brief?: PacketBrief;
  /**
   * The fact-check step only: the person's own stance from this round's
   * checked brief (D-60). The fact check is not handed the brief; it is
   * told only which views are the person's, so it never calls one
   * unsupported.
   */
  stances?: CheckedClaim[];
  /** How the person read the material of similar pieces, offered as a start. */
  seeds?: { input: string; from: Pick<Seed, "story" | "because">[] };
  /** The fill step only: the gaps it is sent to the sources for. */
  fill?: PacketFill;
  /** The re-check step only: the gaps that got passages. */
  recheck?: PacketRecheck;
  /** The steps after the fill step: what was fetched in this round, and what was not. */
  fetched?: PacketFetched;
  /** The write and review steps: the technique principles the person picked, when they picked any. */
  techniques?: PacketTechniques;
  /**
   * The write and review steps: the terms the person confirmed for how the
   * piece should feel, each with the span of their words it names (D-27).
   */
  reframe?: PacketReframe;
  /**
   * The rewrite and align steps: the style word, the person to align to,
   * and the base copy it starts from. Absent for a draft round.
   */
  rewrite?: {
    style: string;
    align_to: string | null;
    base: { input: string; draft: string; variant: string };
    /**
     * The previous rewrite this one starts from (D-37); absent for the
     * first rewrite of a base variant.
     */
    from_rewrite?: string;
    /** Name of the packet input that holds the previous script in full. */
    previous_script?: string;
    /**
     * The series bible this rewrite is an episode of (D-39); absent for a
     * plain rewrite. The bible itself is the input named here, read from
     * the host's own copy; `previous_episode` names the input that holds
     * the previous episode's script in full, when one exists.
     */
    series?: {
      input: string;
      id: string;
      episode: number;
      previous_episode?: string;
      /**
       * Set when the previous episode was written against another bible of
       * the story than this one (D-58): that bible's id and digest.
       */
      previous_episode_bible?: { id: string; digest: string };
    };
    /**
     * The cinematography this rewrite is shot under (D-43 to D-47), when
     * its script type configures a cinematographer: the effects the
     * production pipeline can actually do, and the packet inputs that
     * hold the reference images. Absent for a plain rewrite.
     */
    cinematography?: {
      vfx_techniques: string[];
      reference_images: string[];
      /**
       * The shot book (D-50), when configured: the lock-cards input, the
       * anchor word for word, the cards by id, and the handover kinds.
       */
      shot_book?: {
        input: string;
        anchor: unknown;
        cards: { id: string; names: string }[];
        transition_kinds: string[];
      };
    };
    /**
     * The single-shot video prompt mode (D-67), when the style turns it
     * on: the label, the art-direction anchor word for word, the cards of
     * the layers by id, the packet inputs that hold the craft references,
     * and whether a cinematographer designs the camera after the writer.
     */
    video_prompt?: {
      label: string | null;
      anchor: string | null;
      /** The cards in force, whole: kind, names, text and expressions (D-68). */
      cards: {
        id: string;
        kind?: string;
        names: string;
        text: string;
        expressions?: { name: string; text: string }[];
      }[];
      /** The packet input that holds the same cards, hashed, with where each came from. */
      cards_input: string | null;
      /** The layers' standing negatives (D-71), when any are set. */
      negatives?: string[];
      /** The longest the whole model prompt should be, when the person set one (D-84). */
      max_chars?: number;
      /** The longest a camera text should be, when the person set one (D-73). */
      max_camera_chars?: number;
      /**
       * A camera round (D-73), for the cinematographer only: which round of
       * how many, and the inputs holding the reviewer's camera check and
       * the cinematographer's previous script.
       */
      camera_round?: { round: number; of: number; review: string; previous: string };
      references: string[];
      cinematographer: boolean;
      /** The rewrite also runs under a shot book (D-52): the scene look, sound, seams and frames are the cinematographer's. */
      shot_book: boolean;
    };
  };
  /**
   * The series and series-review steps: the base copy the bible is drafted
   * from. Absent for a draft round and for a rewrite.
   */
  series?: {
    base?: { input: string; draft: string; variant: string };
    /** The person's open reaction to the previous bible, when this draft answers one. */
    reaction?: { input: string; words: string; direction: string | null };
    /** The previous bible, when this draft answers the person's reaction to it. */
    previous_bible?: { input: string; id: string };
  };
  /**
   * The review step of a round with a base draft: every passage the writer
   * said a variant removed or rewrote, with whether the host found it in its
   * own copy of the base draft.
   */
  base_changes?: CheckedBaseChange[];
  /**
   * What the host rejected in the earlier attempts at this step of this
   * round, for exactly the same inputs: the validator's own words, most
   * recent first, bounded in number and length. Absent on a first attempt.
   */
  rejected_before?: string[];
}

/**
 * What the writer, the cinematographer and the reviewer of a single-shot
 * video prompt are told (D-67). bungo assembles the prompt from the
 * script's fields; the composed principle skills decide what is good.
 */
function videoPromptSection(
  v: NonNullable<NonNullable<PacketDraft["rewrite"]>["video_prompt"]>,
  step: string,
): string[] {
  const lines = [
    "## Single-shot video prompt",
    "",
    `This style makes one whole piece for ${VIDEO_TARGET.name}, text to video, as one generation request (several shots joined by cuts, or one continuous take)${v.label !== null ? ` (the person's label for it: ${v.label})` : ""}. ` +
      "After this rewrite, bungo assembles two texts from the script's fields. " +
      "The model prompt is all the video model is given, in the format of Kling's own prompt guide: the overall settings (the look, the camera's tone, the tone of the performance, the cards, what stays the same in every shot), then one paragraph of prose a shot in playing order, then the sound of the whole piece, and one last line of negatives. " +
      "The alignment sheet is for the person: the punchline section, the reasons (what an effect or a sound serves) and every warning; the model never sees it, nor a camera's motivation. " +
      "bungo adds no content of its own: what the prompt says is what these fields say.",
    "",
    // The target's format is prose (D-95): what a field has to be to stand in it.
    "Write every field the model reads in Chinese, names and camera terms too (硬切, 全景, 推近, 鎖定機位; a focal length as 35mm), and nothing in it in English but a spoken line or text on screen that is English. Each field is one or more whole sentences that can stand in a paragraph beside the others: no list, no label, no dash, no line break. " +
      "A shot's paragraph runs in this order: the cut into it, the framing and the move, what is in the frame, how it starts, each beat's action with its performance, its sound and its lines, and how it ends. A line is told after the action of the beat it starts in, so what a line causes is the next beat. " +
      "A shot lasts a whole number of seconds. Under them the model is told the seconds of every beat of a shot that has more than one (12–14 s, 9–10.5 s), of a move from the beat it starts on to the end of the last one it runs through (14–17 s), and of a line or a cue at its own second (4 s), so time each as it has to fall, and give a decimal only where the half second matters. The one beat of a shot you mark as its `keyframe`, which has to fall on its second and starts on a whole one, is told as that second (第 14 秒). Mark one only where the moment matters (a sound that cuts out, a hit on the music). " +
      "A performance says what can be seen on the face and the body (眼睛睜圓，嘴巴微微張開), never the name of a card's expression: the model is given no names, and bungo writes a name as its face only where it ends a clause of a performance or a state. " +
      "A camera move is said once in a shot, in the scene's camera section or on the beat that makes it; a second telling of the same move is left out, in whatever words (下降 and crane down are one move), and so is a second move of the same kind (two push-ins): split the shot, or give one of them another move. A move on a beat after the first is told after that beat's action, which starts it (he presses the button, then the camera rises), so write the action as what sets the move off. Never use the move to tell the time in another field (右搖後…, 拉遠時…): tell what comes with it on the beat that makes it. " +
      "A shot's transition_in says how it is cut to, seen from that shot (硬切, 以動作接續剪進來), and the model is given that one; what has to be seen before the cut is the last beat's action.",
    "",
    // The rule on what belongs where, and on saying it once (D-82).
    "Say each thing once, in the one field it belongs to: a move in a beat's camera or in the scene's camera section, not both; what holds for the whole piece in `piece`, never again in a scene; what happens in the beat's action, not again in the picture, the performance or the state. bungo leaves out almost nothing: what you write twice, the model reads twice. " +
      "So a shot never restates a rule of the whole piece. Not again in a scene, in any words: the look, the palette or the line work of the art direction; how a card says a character or a prop looks or behaves; the space, the light or the hands of piece.continuity; the register of piece.performance; the sound of piece.sound. A scene writes only what changes there. " +
      "The picture says in a few words how the frame is set, never a summary of its beats. The scene's camera section holds what is true for the whole shot, and a beat's camera only a move that starts there. A state names only what the next shot must match. Name another scene in a field only as `scene <its id>`, once for each scene and with a comma, a stop or the end of the field after it (strings enter at scene bridge, and stop at scene chorus): never the id alone, never a list of numbers (scene 3 and 4), never in quotes. The model is given shot numbers, and bungo puts the number there only when the name can mean nothing else; a name it is not sure of stays as you wrote it. A negative is a thing no other field rules out: never the opposite of a card, of the art direction or of a beat. " +
      "The punchline section explains the ending to the person and is not sent: the silence, the turn, the reaction and the callback reach the model only through the beats' own action, performance, camera and sound, so write them there. For comedy or satire, piece.performance says for the whole piece how it is played: the characters act with total seriousness, nobody reacts with surprise to the spectacle, and after the turn the actions become small. Never explain in a field why something is funny or why the order is what it is.",
    "",
    // What the target takes and how its maker says to write for it (D-83).
    `${VIDEO_TARGET.name} makes ${VIDEO_TARGET.min_seconds} to ${VIDEO_TARGET.max_seconds} seconds in one request, and here it is given text only, no reference image: the cards and the art direction carry the whole look. ` +
      'Write what it can show: light, material, position, action and the size of the frame, never a word of praise or mood alone ("cinematic", "premium"). Say what is there rather than what is not. Resolution and aspect ratio are settings, never prompt text. ' +
      "Write a spoken line in the language it is spoken in. Say how a character's voice sounds on their card, how the narrator's does in piece.sound (旁白是低沉的男聲，語速慢。), and in a beat's performance only what changes there. " +
      `Aim for a model prompt of about ${MODEL_PROMPT_GUIDE.from} to ${MODEL_PROMPT_GUIDE.to} characters in all, the anchor and the cards counted in; a short piece may need less, and longer is not better.` +
      (v.max_chars !== undefined
        ? ` The person set ${v.max_chars} characters as the most for this style: stay under it.`
        : ""),
    "",
    `The craft references are the inputs ${v.references.map((name) => `\`${name}\``).join(", ")}: a vocabulary of camera moves and angles, of animation performance and expression, of how a gag lands, and of generic negatives. ` +
      "Use their words by name where they fit. They are vocabulary, not taste: the composed principle skills, the goal and the person's words decide where they differ.",
    "",
    v.anchor !== null
      ? "The art-direction anchor of the rules layers, written by a person, word for word. It is placed first in the prompt as it is: never restate it, and write in piece.art_direction only what this piece adds."
      : "No art-direction anchor is set in the rules layers: piece.art_direction holds the whole piece's look.",
    ...(v.anchor !== null ? ["", ...quoted(v.anchor)] : []),
    "",
    ...(v.cards.length > 0
      ? [
          `Cards of the rules layers, written by a person, cited by id in piece.cards and placed in the prompt in their own words${v.cards_input !== null ? ` (the same cards, with where each came from, are the input \`${v.cards_input}\`)` : ""}. Never retype a card; name a subject the way its card does, and write an expression in a beat's performance as what its text says the face does, never by its name:`,
          "",
          ...v.cards.flatMap((card) => [
            `- \`${card.id}\`${card.kind !== undefined ? ` (${card.kind})` : ""}: ${card.names} — ${card.text}`,
            ...(card.expressions ?? []).map(
              (expression) => `  - expression \`${expression.name}\`: ${expression.text}`,
            ),
          ]),
        ]
      : [
          "No cards are set in the rules layers: a character or prop that must hold across shots goes in piece.extra_cards, once.",
        ]),
    "",
    ...(v.negatives !== undefined && v.negatives.length > 0
      ? [
          "Standing negatives of the rules layers, written by a person: the prompt lists them first in its negatives, word for word. Never repeat them in piece.negatives, which holds only what this piece adds, and may be empty:",
          "",
          ...v.negatives.map((negative) => `- ${negative}`),
          "",
        ]
      : []),
    // What a video model is given is what it can see (D-71): the same three
    // rules for the writer, the cinematographer and the reviewer.
    "Write only what the camera can see and hear: a face's expression reads only on the side turned to the camera, feet only in a framing that includes them, light from where it falls in frame. No inner thoughts, no reasons, nothing a viewer cannot see; a camera's motivation names the visible thing the move follows or reveals (a paw reaching, the toast rising), never a feeling or a reason. " +
      "Seconds live only in the beats' timing: never write a second or a time into camera, performance or sound text. " +
      "Keep each beat's camera to a short phrase: the move by name, and where it ends; when one move runs on over later beats, write it once, on the beat it starts, with camera_through (the index of the last beat it runs through, counting the scene's beats from 0, or \"end\" for the scene's end).",
    "",
    // What recurred in video models' readings of these prompts (D-73).
    v.max_camera_chars !== undefined
      ? `Each camera text — a beat's camera, or a scene's camera section as the prompt prints it — stays under ${v.max_camera_chars} characters: your person set that length, and bungo video-prompt warns past it.`
      : `Each camera text — a beat's camera, or a scene's camera section as the prompt prints it — stays short, about ${CAMERA_TEXT_GUIDE} characters at most; bungo video-prompt reports the longest.`,
    "",
    "Keep what the viewer sees the same across the cuts: piece.continuity names the space and which way the action moves on screen, where the light comes from relative to the set, and which hand holds what; each scene's state says what the objects, hands and props are as the shot starts and as it ends, so the next shot starts as this one ended. A prop never comes back reset, and a hand never changes what it holds without a beat that shows it.",
    "",
    `Give every spoken line the time it needs: said quickly, about ${SPEECH_PACE.characters} characters a second in a language written without spaces (4 to 5 is natural), about ${SPEECH_PACE.words} words a second otherwise (2.5 to 3 is natural). Lines that start together share their time, a line with no second of its own has its scene, and a scene's lines together fit its seconds. A beat shorter than about a second carries one or two things, never three of an action, a camera move (its own, or one that runs on through it), a change of performance and the start of a spoken line. bungo video-prompt warns of a line or a beat that does not fit.`,
    "",
    'A negative never rules out what a beat needs: when a beat needs what a negative forbids (a laugh, against "no mouth movement"), write that negative with its exception, { "text": "<what appears nowhere>", "except": "<when a beat needs it>" }.',
    "",
  ];
  // Where this mode asks for something the general task above does not,
  // the mode wins (D-68): a piece may be silent or have dialogue only.
  if (step === "rewrite")
    lines.push(
      "Write the script in the shape below. Put the whole piece once in `piece` — total_seconds, art_direction, the cards it uses, performance, sound, negatives and the punchline — and never put a global setting into scene 1 or any scene. " +
        "Give each scene a timing_seconds that is a whole number: the host refuses any other. Split every scene into beats: seconds from the scene's start, or a duration, from 0 to the scene's seconds with no gap or overlap (a beat may end on a decimal); the scenes add up to total_seconds. The host checks both and names the numbers when they do not add up. " +
        "Give each beat its action, and where it matters its camera move by name, its performance (the timing, and what the face and the body visibly do), and its sound. " +
        'At least one beat must give its performance: how a character times and shows it, never "none"; the host refuses a piece without one. ' +
        'Spoken lines go in each scene\'s dialogue, each with the second of its scene it starts at (at_seconds, before the scene\'s end). When the piece has fixed lines, lock them in piece.dialogue_lock; when the person\'s words or a direction in the material say "only these lines", "nothing else is said", "no narration" or "no voiceover", the piece has fixed lines and needs the lock (with no_narration true for the last two). In the lock, every spoken line is one of them, word for word, by the same speaker, spoken once, in its locked second when the lock gives one; with no_narration true, voiceover is null in every scene. When two locked lines have the same words, give each its second. The host checks the lock. ' +
        'Negatives are concrete things that must not appear: the ones this piece could really get wrong, each short and written as the thing itself (第二隻貓), not as a sentence. Every one is sent, as a sentence of the last line, so give none twice and none that a card or the look already rules out. "No subtitles" is always in it, and "no background music" when you say the piece has none, once: here (背景音樂), or as a sentence of its own in piece.sound (沒有配樂。), never in both. A drawn or animated look keeps one that rules out a realistic texture (照片質感或 3D 算圖質感的畫面). What can be said as what is there goes on the card or in the look. ' +
        "The punchline gives its seconds, its setup, the beat and the reaction held after it.",
      "In this mode the general task above reads this way: a scene's voiceover is null when nothing is narrated there, and a piece may have no narration at all. " +
        "On-screen text counts as spoken when it is spoken in that scene's voiceover or dialogue; only text spoken in neither is flagged screen-only (the marker is for the reviewer: bungo leaves it out of the prompt). " +
        "The rule for narration that flows applies to every spoken line, voiceover and dialogue, in time order; in a piece with no spoken words, the picture and sound carry each scene into the next.",
      v.shot_book
        ? "This rewrite also has a shot book: each scene's look, colour, sound section, the seams and the frames are the cinematographer's, as the shot book section says. The piece section is still yours, written once: piece.art_direction (only what this piece adds to the anchors), piece.sound (the whole piece's sound plan; the cinematographer places the cues), piece.negatives and the rest. A beat's camera may name the move that beat needs."
        : v.cinematographer
          ? "A cinematographer designs each scene's camera section after you; a beat's camera may name the move that beat needs. Write piece.continuity and each scene's state yourself; the cinematographer may make a scene's state more exact."
          : "No cinematographer follows: every scene needs its camera, on its beats.",
      "",
    );
  if (step === "cinematography" && v.camera_round !== undefined)
    lines.push(
      `Camera round ${v.camera_round.round} of ${v.camera_round.of}: the reviewer did not pass your camera. Its check, with its notes and every break quoted, is the input \`${v.camera_round.review}\`; your script as you handed it in is under \`${v.camera_round.previous}/\`. ` +
        "Hand it in again with a camera that mends each break, changing only what is yours: each scene's camera section (framing, move, motivation, lens, focus, light, handovers, effect) and its state" +
        (v.shot_book ? ", and the scene's sound, the seams and the frames" : "") +
        ". The beats are the writer's, their camera and camera_through included, and the host refuses a script whose beats changed: when a break is about a beat's own move, mend it in the scene's camera section and leave the beat as written. Keep the piece section, the beats and the dialogue word for word. The reviewer checks the new camera after you.",
      "",
    );
  if (step === "cinematography")
    lines.push(
      "Hand back the writer's piece section, beats and dialogue exactly as written; the host checks. Design each scene's camera with the camera-move vocabulary by name, so that your camera section and the beats' moves agree. " +
        "You may make a scene's state more exact (what is in which hand as the shot starts and ends); keep it true to the beats, and keep the camera on the side that shows what piece.continuity fixes. " +
        "A scene with no voiceover has no span to quote: time its sound cues with at, in seconds from the scene's start. " +
        (v.shot_book
          ? "A cue's on quotes the scene's voiceover only, never a dialogue line: time a cue on a spoken line with at. A sound that crosses a handover goes on that seam's sound; the prompt places it at the cut."
          : ""),
      "",
    );
  else if (step !== "rewrite")
    lines.push(
      "Check the video prompt into the alignment's video_prompt section, after the visuals: every beat says what happens and fits its seconds; camera moves are named from the vocabulary and motivated; performance has timing and says what the face and the body visibly do, never an expression's name; every field the model reads is in Chinese and reads as sentences of one paragraph; every spoken line stays inside the dialogue lock, with no narration where it says so; negatives are concrete; the punchline sets up, lands in the last seconds and holds the reaction; no global setting is written into a scene; every spoken line can be said in the seconds it has, a scene's lines together fit the scene, and no beat under about a second carries three of an action, a move (its own or one running through it), a performance and the start of a line; across every cut the space, the screen direction, the light and the hands stay as piece.continuity and the scenes' states say, a prop never comes back reset and a hand never changes what it holds without a beat; no negative forbids what a beat needs unless its except allows it; nothing is said twice, in the same words or others, across the piece section, a scene's picture, camera and state, and its beats: no scene restates the look, a card, the continuity, the performance or the sound of the piece, no picture sums up its beats, no camera move is told twice in a shot, and no negative says the opposite of a card or a rule; and what the punchline section tells the person is shown or heard in the beats, because the model is not given that section. Quote each break exactly, as a plain string in video_prompt.breaks.",
      "In this mode fluency reads what is spoken, in time order: the voiceover where there is narration, and the dialogue lines with it or in its place. " +
        "In a piece with no spoken words, give each transition its verdict on picture and sound: does the viewer carry subject, place, time and logic across without inventing a bridge. " +
        "On-screen text spoken in its scene's dialogue counts as spoken, not as a mismatch.",
      "",
    );
  return lines;
}

/**
 * The technique principles a person picked for a story, as the write and
 * review steps are told about them. The skills themselves travel with the
 * other principle skills (docs/design/bungo-design.md D-20).
 */
export interface PacketTechniques {
  /** Name of the packet input that holds the pick. */
  input: string;
  /** The technique-choice record the pick is. */
  choice: string;
  /** The effects the person wants the piece to have. */
  effects: string[];
  picked: { skill: string; title: string }[];
}

/** What the fill step is sent to fetch. */
export interface PacketFill {
  /** Name of the packet input that holds the gaps. */
  input: string;
  gaps: FillGap[];
  /** The day by the host's clock (UTC), for `retrieved_at`. */
  today: string;
}

/** What the re-check step is asked about. */
export interface PacketRecheck {
  /** Name of the packet input that holds the host's check of what was fetched. */
  input: string;
  /** The material input the fetched passages are in. */
  material: string;
  gaps: { id: string; claim: string; who: string | null; missing: string; passages: number }[];
}

/** What the writer and the reviewer are told about the fill step of their round. */
export interface PacketFetched {
  /** Name of the packet input that holds the host's check of what was fetched. */
  input: string;
  /** The material input the fetched passages are in; null when no passage held. */
  material: string | null;
  /** Ids of the gaps that got at least one passage. */
  filled: string[];
  unfilled: { id: string; why: UnfilledWhy }[];
}

/** The brief of a round as a later step is given it: the host's checked copy, never the agent's own file. */
export interface PacketBrief {
  /** Name of the packet input that holds it. */
  input: string;
  reader: ReaderCard;
  /** Every claim, after the host looked the cited passage up in its own copy of the material. */
  claims: CheckedClaim[];
}

/** What the person said earlier about the piece, and the input that holds it (D-105). */
export interface PacketEarlier {
  input: string;
  entries: PacketEarlierWords[];
}

export interface PacketFeedback {
  /** Name of the packet input that holds it. */
  input: string;
  /** "confirmed" by a person at a terminal, or an "unconfirmed-replay". */
  status: FeedbackRecord["status"];
  replayed_from?: string;
  entries: BriefEntry[];
}

/** The terms a person confirmed, as the write and review steps are given them. */
export interface PacketReframe {
  /** Name of the packet input that holds them. */
  input: string;
  terms: ReframeBriefTerm[];
}

/** Set on the packet of the reframer: the person's words it reads, and the bank it names them from. */
export interface PacketReframer {
  from: ReframeFrom;
  source: ReframeSource;
  /** Name of the packet input that holds the words. */
  input: string;
  /** The person's own words, unedited, by part. */
  parts: WordsPart[];
  /** Name of the packet input that holds the term bank. */
  bank: string;
}

/** Set on the packet of the extractor that reads a person's reaction. */
export interface PacketFeel {
  /** The reaction record the words belong to. */
  reaction: string;
  /** The round the person read. */
  round: number;
  /** Name of the packet input that holds the words. */
  input: string;
  /** The person's own words, unedited. */
  words: string;
  /** Prefix of the packet inputs that hold the round they read. */
  previous: string;
  replayed_from?: string;
}

export interface WorkPacket {
  schema: "bungo-work-packet/v1";
  identity: Omit<AttemptIdentity, "package_sha256"> & { attempt_id: string };
  /** Null for project setup work, which belongs to no story. */
  story: string | null;
  stage: StageId | typeof SETUP_SCOPE | typeof FEEL_SCOPE;
  /** Set for project setup work only. */
  setup_task?: SetupTaskId;
  role: RoleId;
  task: string;
  expected_revision: number;
  route: RouteSpec;
  skills: PacketSkill[];
  hard_rules: HardRule[];
  /**
   * The person's confirmed goal, in their own words, when the stage has one.
   * For setup work: the project's default goal.
   */
  goal: Pick<GoalRecord, "id" | "answers" | "recorded_at"> | null;
  /**
   * The story's material as a staged stage that writes from it is given it
   * (the outline, D-60): each file's input and kind, and for a direction who
   * decided it. A draft round lists its material in `draft` instead.
   */
  material?: { input: string; kind: string; decided_by?: string }[];
  /** What the piece is about, when the story says. A stage that needs a topic is not dispatched without one. */
  topic?: string | null;
  /** The genre the piece is written in; null when the project names none. */
  genre?: PacketGenre | null;
  /** Present on the packets of a draft round. */
  draft?: PacketDraft;
  /** Present on the packet of the extractor that reads a person's reaction. */
  feel?: PacketFeel;
  /** Present on the packet of the reframer. */
  reframe?: PacketReframer;
  /** voice-check: the grid that is compared, as the host laid it out. */
  scope?: { input: string; sentences: number; skills: number; known: number };
  /** Proposals of the same kind that did not pass review, for the next one to improve on. */
  earlier?: { input: string; failed: number };
  inputs: PacketInput[];
  inputs_sha256: string;
  /** For review roles: exactly what is being reviewed. */
  review_targets: ReviewTarget[];
  /** The project's scoring standard, for stages whose drafts are scored against it. */
  standard?: PacketStandard;
  /** Present when this is a rewrite after a failed review. */
  revision?: PacketRevision;
  /** What the worker may do. The host enforces this; agent flags are not relied on. */
  permissions: {
    write_root: string;
    ledger_write: false;
    approval_write: false;
    publish: false;
    subagents: false;
  };
  output: { dir: string; result: string; required: string[]; optional: string[] };
  /** Gates derived by core for the record. The host derives them again before adopting. */
  gates: { id: string; source: "core" | "config" }[];
}

export interface BuildPacketInput {
  runId: string;
  round: number;
  attempt: number;
  nonce: string;
  story: string;
  stage: StageId;
  role: RoleDef;
  expectedRevision: number;
  route: RouteSpec;
  composition: Composition;
  skills: PacketSkill[];
  goal: Pick<GoalRecord, "id" | "answers" | "recorded_at"> | null;
  /** The story's material, for a staged stage that writes from it (D-60). */
  material?: { input: string; kind: string; decided_by?: string }[];
  inputs: PacketInput[];
  inputsSha256: string;
  reviewTargets: ReviewTarget[];
  candidateDir: string;
  /** The project's standard and the input it travels as, when the stage is scored. */
  standard?: { view: StandardView; sha256: string; input: string; scores: boolean };
  revision?: PacketRevision;
  topic?: string | null;
  genre?: PacketGenre | null;
}

function standardUse(role: RoleDef, scores: boolean): PacketStandard["use"] {
  if (scores) return "score";
  if (role.kind === "content" && role.contract === "draft") return "meet";
  if (role.kind === "content" && role.contract === "research") return "evidence";
  return "know";
}

export function buildPacket(input: BuildPacketInput): {
  packet: WorkPacket;
  package_sha256: string;
} {
  const identity = {
    run_id: input.runId,
    round: input.round,
    attempt: input.attempt,
    nonce: input.nonce,
  };
  const packet: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { ...identity, attempt_id: attemptId(identity) },
    story: input.story,
    stage: input.stage,
    role: input.role.id,
    task: input.role.task,
    expected_revision: input.expectedRevision,
    route: {
      kind: input.route.kind,
      model: input.route.model,
      effort: input.route.effort,
      ...(input.route.permission_mode !== undefined
        ? { permission_mode: input.route.permission_mode }
        : {}),
    },
    skills: input.skills,
    hard_rules: input.composition.hard_rules.map((r) => ({ id: r.id, text: r.text })),
    goal: input.goal
      ? { id: input.goal.id, answers: input.goal.answers, recorded_at: input.goal.recorded_at }
      : null,
    ...(input.topic !== undefined ? { topic: input.topic } : {}),
    ...(input.genre !== undefined ? { genre: input.genre } : {}),
    ...(input.material !== undefined && input.material.length > 0
      ? { material: input.material }
      : {}),
    inputs: input.inputs,
    inputs_sha256: input.inputsSha256,
    review_targets: input.reviewTargets,
    ...(input.standard
      ? {
          standard: {
            sha256: input.standard.sha256,
            title: input.standard.view.title,
            bars: input.standard.view.bars,
            use: standardUse(input.role, input.standard.scores),
            input: input.standard.input,
          },
        }
      : {}),
    ...(input.revision ? { revision: input.revision } : {}),
    permissions: {
      write_root: input.candidateDir,
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: {
      dir: input.candidateDir,
      result: RESULT_FILE,
      required: [...input.role.required],
      optional: [...input.role.optional],
    },
    gates: [
      ...(input.role.kind === "content"
        ? [{ id: CORE_GATE_INDEPENDENT_REVIEW, source: "core" as const }]
        : []),
      ...input.composition.added_gates.map((id) => ({ id, source: "config" as const })),
    ],
  };
  return { packet, package_sha256: digestJson(packet) };
}

export interface BuildSetupPacketInput {
  runId: string;
  round: number;
  attempt: number;
  nonce: string;
  task: SetupTaskDef;
  route: RouteSpec;
  hardRules: readonly HardRule[];
  skills: PacketSkill[];
  /** The project's default goal, when the task works from it. */
  goal: WorkPacket["goal"];
  inputs: PacketInput[];
  reviewTargets: ReviewTarget[];
  candidateDir: string;
  genre?: PacketGenre | null;
  scope?: WorkPacket["scope"];
  earlier?: WorkPacket["earlier"];
}

/** A setup packet has the same shape and the same limits as any other packet. */
export function buildSetupPacket(input: BuildSetupPacketInput): {
  packet: WorkPacket;
  package_sha256: string;
} {
  const identity = {
    run_id: input.runId,
    round: input.round,
    attempt: input.attempt,
    nonce: input.nonce,
  };
  const packet: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { ...identity, attempt_id: attemptId(identity) },
    story: null,
    stage: SETUP_SCOPE,
    setup_task: input.task.id,
    role: input.task.role,
    task: input.task.task,
    expected_revision: 0,
    route: {
      kind: input.route.kind,
      model: input.route.model,
      effort: input.route.effort,
      ...(input.route.permission_mode !== undefined
        ? { permission_mode: input.route.permission_mode }
        : {}),
    },
    skills: input.skills,
    hard_rules: input.hardRules.map((r) => ({ id: r.id, text: r.text })),
    goal: input.goal,
    ...(input.genre !== undefined ? { genre: input.genre } : {}),
    ...(input.scope ? { scope: input.scope } : {}),
    ...(input.earlier ? { earlier: input.earlier } : {}),
    inputs: input.inputs,
    inputs_sha256: digestJson(input.inputs),
    review_targets: input.reviewTargets,
    permissions: {
      write_root: input.candidateDir,
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: {
      dir: input.candidateDir,
      result: RESULT_FILE,
      required: [...input.task.required],
      optional: [...input.task.optional],
    },
    gates:
      input.task.kind === "content"
        ? [{ id: CORE_GATE_INDEPENDENT_REVIEW, source: "core" as const }]
        : [],
  };
  return { packet, package_sha256: digestJson(packet) };
}

export interface BuildDraftPacketInput {
  runId: string;
  round: number;
  attempt: number;
  nonce: string;
  story: string;
  step: DraftStepDef;
  expectedRevision: number;
  route: RouteSpec;
  hardRules: readonly HardRule[];
  skills: PacketSkill[];
  goal: WorkPacket["goal"];
  topic: string | null;
  genre: PacketGenre | null;
  draft: PacketDraft;
  inputs: PacketInput[];
  reviewTargets: ReviewTarget[];
  candidateDir: string;
  /** The project's scoring standard, when it has one. A draft round does not need one. */
  standard?: { view: StandardView; sha256: string; input: string };
}

/**
 * The packet of one step of a draft round. Same shape and same limits as any
 * other packet; `attempt` counts attempts of this step in this round.
 */
export function buildDraftPacket(input: BuildDraftPacketInput): {
  packet: WorkPacket;
  package_sha256: string;
} {
  const identity = {
    run_id: input.runId,
    round: input.round,
    attempt: input.attempt,
    nonce: input.nonce,
  };
  const packet: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { ...identity, attempt_id: attemptId(identity) },
    story: input.story,
    stage: input.step.stage,
    role: input.step.role,
    task: input.step.task,
    expected_revision: input.expectedRevision,
    route: {
      kind: input.route.kind,
      model: input.route.model,
      effort: input.route.effort,
      ...(input.route.permission_mode !== undefined
        ? { permission_mode: input.route.permission_mode }
        : {}),
    },
    skills: input.skills,
    hard_rules: input.hardRules.map((r) => ({ id: r.id, text: r.text })),
    goal: input.goal,
    topic: input.topic,
    genre: input.genre,
    draft: input.draft,
    inputs: input.inputs,
    inputs_sha256: digestJson(input.inputs),
    review_targets: input.reviewTargets,
    ...(input.standard && (input.step.id === "write" || input.step.id === "review")
      ? {
          standard: {
            sha256: input.standard.sha256,
            title: input.standard.view.title,
            bars: input.standard.view.bars,
            use: input.step.id === "review" ? ("notes" as const) : ("aim" as const),
            input: input.standard.input,
          },
        }
      : {}),
    permissions: {
      write_root: input.candidateDir,
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: {
      dir: input.candidateDir,
      result: RESULT_FILE,
      required: [...input.step.required],
      optional: [...input.step.optional],
    },
    // Every draft is reviewed by a run that did not write it. This is derived
    // from the plan of the round, never from a setting.
    gates:
      input.step.kind === "content"
        ? [{ id: CORE_GATE_INDEPENDENT_REVIEW, source: "core" as const }]
        : [],
  };
  return { packet, package_sha256: digestJson(packet) };
}

/** What the extractor of `bungo feel` is asked to do. Process only: nothing here says what a reaction should hold. */
export const EXTRACTOR_TASK =
  "Read what the person said about the round of drafts, in their own words, and propose what it comes down to in the five fields below. " +
  "You propose and the person decides: they keep, reword or delete every entry, and nothing you write is recorded as their words. " +
  "Take only what their words hold. Every entry quotes the exact span it comes from; an entry without a span in their words is rejected. " +
  "Do not complete a thought they left open, do not fill in what they say they have not seen, and do not judge the drafts yourself. " +
  "For each field their words hold nothing for, ask one short question they can answer in a line or skip. " +
  "Write entries and questions in the language the person wrote in.";

export interface BuildFeelPacketInput {
  runId: string;
  round: number;
  attempt: number;
  nonce: string;
  story: string;
  expectedRevision: number;
  route: RouteSpec;
  skills: PacketSkill[];
  topic: string | null;
  genre: PacketGenre | null;
  feel: PacketFeel;
  inputs: PacketInput[];
  candidateDir: string;
}

/** The packet of the extractor. Same shape and same limits as any other packet. */
export function buildFeelPacket(input: BuildFeelPacketInput): {
  packet: WorkPacket;
  package_sha256: string;
} {
  const identity = {
    run_id: input.runId,
    round: input.round,
    attempt: input.attempt,
    nonce: input.nonce,
  };
  const packet: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { ...identity, attempt_id: attemptId(identity) },
    story: input.story,
    stage: FEEL_SCOPE,
    role: FEEL_ROLE,
    task: EXTRACTOR_TASK,
    expected_revision: input.expectedRevision,
    route: {
      kind: input.route.kind,
      model: input.route.model,
      effort: input.route.effort,
      ...(input.route.permission_mode !== undefined
        ? { permission_mode: input.route.permission_mode }
        : {}),
    },
    skills: input.skills,
    hard_rules: [],
    goal: null,
    topic: input.topic,
    genre: input.genre,
    feel: input.feel,
    inputs: input.inputs,
    inputs_sha256: digestJson(input.inputs),
    review_targets: [],
    permissions: {
      write_root: input.candidateDir,
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: {
      dir: input.candidateDir,
      result: RESULT_FILE,
      required: ["feedback.json"],
      optional: ["notes.md"],
    },
    // What the extractor hands in is a proposal. Its gate is the person, who
    // goes through every entry at a terminal; that is not a setting either.
    gates: [],
  };
  return { packet, package_sha256: digestJson(packet) };
}

/**
 * What the reframer is asked to do. Process only: which term fits is its
 * judgement and the person's call; the bank is data in its prompt.
 */
export const REFRAMER_TASK =
  'Read the person\'s words below and decide whether a part of them says how the piece should feel or read in open, vague words that name no technique ("make it grab people", "warmer", "not so flat"). That judgement is yours; bungo has no list of what counts as vague. ' +
  `If nothing in them is vague, say so: "reframe": "none" with one of the reasons (${NOTHING_REASONS.join(", ")}), and propose nothing. ` +
  "Otherwise propose 2 to 4 named terms from literary craft, rhetoric or visual design that say what those words could mean. Try the term bank below first. Offer a term outside the bank only when no bank term fits, and flag it `new`. " +
  "Every term quotes the exact span of the person's words it names; a term without a span in their words is rejected. " +
  "Name the term in Traditional Chinese first, with the English name its field uses alongside, and give one plain line of what it would mean here, in the language the person wrote in. " +
  "When one span could be two or three different devices, give those as the candidates, each with a short sign that tells it apart from the others. " +
  "Do not complete a thought the person left open, do not decide what effect the piece should have, do not pick a technique principle, and do not write or judge copy. You propose; the person keeps, rewords or drops each term, and nothing is kept unless they do.";

export interface BuildReframePacketInput {
  runId: string;
  round: number;
  attempt: number;
  nonce: string;
  story: string;
  expectedRevision: number;
  route: RouteSpec;
  skills: PacketSkill[];
  topic: string | null;
  genre: PacketGenre | null;
  reframe: PacketReframer;
  inputs: PacketInput[];
  candidateDir: string;
}

/** The packet of the reframer. Same shape and same limits as any other packet. */
export function buildReframePacket(input: BuildReframePacketInput): {
  packet: WorkPacket;
  package_sha256: string;
} {
  const identity = {
    run_id: input.runId,
    round: input.round,
    attempt: input.attempt,
    nonce: input.nonce,
  };
  const packet: WorkPacket = {
    schema: "bungo-work-packet/v1",
    identity: { ...identity, attempt_id: attemptId(identity) },
    story: input.story,
    stage: FEEL_SCOPE,
    role: REFRAME_ROLE,
    task: REFRAMER_TASK,
    expected_revision: input.expectedRevision,
    route: {
      kind: input.route.kind,
      model: input.route.model,
      effort: input.route.effort,
      ...(input.route.permission_mode !== undefined
        ? { permission_mode: input.route.permission_mode }
        : {}),
    },
    skills: input.skills,
    hard_rules: [],
    goal: null,
    topic: input.topic,
    genre: input.genre,
    reframe: input.reframe,
    inputs: input.inputs,
    inputs_sha256: digestJson(input.inputs),
    review_targets: [],
    permissions: {
      write_root: input.candidateDir,
      ledger_write: false,
      approval_write: false,
      publish: false,
      subagents: false,
    },
    output: {
      dir: input.candidateDir,
      result: RESULT_FILE,
      required: ["reframe.json"],
      optional: ["notes.md"],
    },
    // What the reframer hands in is a proposal; its gate is the person.
    gates: [],
  };
  return { packet, package_sha256: digestJson(packet) };
}

/** Where the words a reframer reads come from, in a few words. */
function reframeFromText(from: PacketReframer): string {
  const source = from.source;
  switch (source.kind) {
    case "feel":
      return `what the person said about draft round ${source.round}`;
    case "goal":
      return source.from === "story"
        ? "the person's goal for this piece"
        : "the project's default goal, in the person's words";
    case "direction":
      return `a note of the person's about this piece, attached as material \`${source.material}\``;
  }
}

/** The bank, as the reframer's prompt lists it: by category, each term with its id, meaning and hints. */
function bankLines(): string[] {
  const lines: string[] = [];
  for (const category of TERM_CATEGORIES) {
    lines.push(`### ${category.zh} (${category.en}) — category \`${category.id}\``, "");
    for (const term of TERM_BANK.filter((t) => t.category === category.id))
      lines.push(
        `- \`${term.id}\` ${termText(term)}: ${term.meaning} / ${term.meaning_en} — hints: ${term.hints.map((h) => `「${h}」`).join("")}`,
      );
    lines.push("");
  }
  return lines;
}

/** What the reframer is told about the words, the bank and how it is checked. */
function reframerSection(reframe: PacketReframer): string[] {
  const lines = [`## The person's words: ${reframeFromText(reframe)}`, ""];
  for (const part of reframe.parts) {
    if (reframe.parts.length > 1) lines.push(`\`${part.part}\`:`);
    lines.push(...quoted(part.text), "");
  }
  lines.push(
    `These are the person's own words (input \`${reframe.input}\`); quote from them exactly. Nothing else is their words.`,
    "",
    "## The term bank",
    "",
    `The bank is also the input \`${reframe.bank}\`. The hints are phrases a person might use for a term: they are hints for you, not rules, and nobody matches them against anything.`,
    "",
    ...bankLines(),
    "## How a proposal is checked",
    "",
    '- `origin: "bank"`: give the term\'s `bank_id`, and copy its `term_zh` and `term_en` exactly as the bank has them. A bank term under other names is rejected; it is not read as a new one.',
    '- `origin: "new"`: only when no bank term fits. Give its `category` (one of the ids above), the Traditional Chinese term and the English name its field uses. A term the bank already has under either name is rejected as `new`. It is shown and stored as new everywhere, so the person knows it is your term and not the bank\'s.',
    "- `quote`: the exact span of the person's words the term names, copied character for character. The host looks it up and rejects a term whose span is not there.",
    "- `meaning`: one plain line, in the language the person wrote in: what the term would mean for this piece. Say what they might have meant; do not add a feeling they did not have.",
    "- `sign`: only when you give two or three candidates for one span: what tells this one apart.",
    `- Nothing to reframe: \`"reframe": "none"\` with \`reason\` ${NOTHING_REASONS.map((r) => `\`${r}\` (${NOTHING_TEXT[r]})`).join(", ")}, and a short \`note\`.`,
    "- A term about a picture names how the person wants it to look. bungo writes copy; what is not copy becomes a note for whoever makes the picture. Propose it all the same when it is what their words mean.",
    "",
  );
  return lines;
}

/** The confirmed terms, as the write and review steps are told about them. */
function reframeSection(reframe: PacketReframe, step: DraftStepId): string[] {
  const lines = [
    "## How the person wants it to feel, in named terms",
    "",
    `The person confirmed these terms for their own words (input \`${reframe.input}\`). Each names a span of what they said; the span is their words, the term is a name for it they agreed to. Their words come first: the term is how to read them, not a replacement.`,
    "",
  ];
  for (const term of reframe.terms) {
    const category = termCategory(term.category);
    lines.push(
      `- \`${term.id}\` ${proposedText(term)}${category ? ` [${category.zh} (${category.en})]` : ""}${term.origin === "new" ? " — NEW: not in bungo's term bank; an agent proposed it and the person confirmed it" : ""}`,
      `  their words: > ${term.quote.replace(/\s+/g, " ")}`,
      `  what it means here, as the person confirmed it: ${term.meaning}`,
      `  from: ${term.from === "feel" ? "their reaction to the previous round" : term.from === "goal" ? "their goal" : "a note of theirs attached as direction"}`,
    );
  }
  lines.push("");
  const pictures = reframe.terms.filter((t) => t.picture);
  if (pictures.length > 0)
    lines.push(
      `${pictures.map((t) => `\`${t.id}\``).join(", ")} ${pictures.length === 1 ? "is a term" : "are terms"} about a picture. Apply ${pictures.length === 1 ? "it" : "them"} to what copy controls: cover or thumbnail text, on-screen text, its layout and line breaks, and the image the copy asks for. For anything else keep ${pictures.length === 1 ? "it" : "them"} as a note for whoever makes the picture, and do not claim the copy achieves it.`,
      "",
    );
  if (step === "write")
    lines.push(
      "Use each device only as far as its confirmed meaning allows, where it serves the goal and the material holds what it needs. A term is not an instruction to fill the piece with the device: the person's words say how strong the feeling is. A term is not a technique principle either, and it changes nothing about the effects of the goal.",
      "An independent reviewer says for every term and every variant whether the variant answers it.",
      "",
    );
  if (step === "review")
    lines.push(
      "In `reframe`, say for every term and for every variant whether the variant answers it: `answered`, `partly` or `not`, with a short note. Say where a variant overdoes a device beyond what the person's words and the confirmed meaning ask for, as well as where it is missing. These are notes like your others: nothing is passed or failed.",
      "",
    );
  return lines;
}

/** A person's words as a quoted block, line for line, without the empty lines a file ends on. */
function quoted(words: string): string[] {
  return words
    .replace(/\s+$/, "")
    .split("\n")
    .map((line) => `> ${line}`);
}

/** The entries of the person's feedback, as a prompt lists them. */
function feedbackLines(feedback: PacketFeedback): string[] {
  const lines: string[] = [];
  for (const entry of feedback.entries) {
    lines.push(`- \`${entry.id}\` [${FIELD_TEXT[entry.field].label}] ${entry.text}`);
    if (entry.quote !== null && entry.quote !== entry.text)
      lines.push(
        ...entry.quote.split("\n").map((line, i) => `  ${i === 0 ? "their words: " : ""}> ${line}`),
      );
    if (entry.anchor) {
      if (entry.anchor.description !== "")
        lines.push(`  tied to this condition: ${entry.anchor.description}`);
      lines.push(
        entry.anchor.requires_source_quote
          ? "  needs a source quote: every rhetorical line has to rest on a real quote in the material"
          : "  needs no source quote",
      );
    }
  }
  return lines;
}

/**
 * What the person said earlier about this piece (D-105). It is history: each
 * entry is about a text that may be gone, so it is never put as an order
 * for this step (LL-7), and what they said last outranks it.
 */
function earlierSection(earlier: PacketEarlier, step: DraftStepId, answers: boolean): string[] {
  const lines = [
    "## What the person said earlier about this piece",
    "",
    `Oldest first, in their own words, each with what it was said about (input \`${earlier.input}\`). ${answers ? "What they said last, above, is what this step answers and outranks all of it." : "Where two of them differ, the later one holds."}`,
    "",
  ];
  for (const entry of earlier.entries) {
    lines.push(
      `- ${aboutText(entry)}.${entry.read_in !== undefined ? ` The text they read: input \`${entry.read_in}\`.` : " The host has no copy of that text it can vouch for."}${entry.replayed_from !== undefined ? ` Replayed from ${entry.replayed_from}; the person has not confirmed these words.` : ""}`,
    );
    if (entry.words.trim() !== "") lines.push(...quoted(entry.words).map((line) => `  ${line}`));
    else lines.push("  They said nothing with it.");
    if (entry.direction)
      lines.push(
        entry.direction.from === "reviewer"
          ? `  The direction they chose then: ${entry.direction.label}: ${entry.direction.change}`
          : `  The direction they gave then: ${entry.direction.words}`,
      );
  }
  lines.push(
    "",
    "This is history, not a list of orders. Each was said about the text they had in front of them: a fault they named may be mended by now, so look at that text before you act on it.",
  );
  if (step === "brief")
    lines.push(
      "Who they said the reader is, and a part they took out of the piece, still hold unless they said otherwise since.",
    );
  else if (step === "write")
    lines.push(
      "What they liked stays, and what they took out stays out, unless they said otherwise since. Which version they took says that they took it, not why: do not make up a reason they did not give.",
    );
  else if (step === "review")
    lines.push(
      "Say in the notes on a variant where it loses something they said they liked, or brings back something they took out. Do not hold a variant to a fault that was in another text.",
    );
  else if (step === "align")
    lines.push(
      "Say in your notes where the script loses something they said they liked, or brings back something they took out. Do not hold it to a fault that was in another text.",
    );
  else
    lines.push(
      "What they said about the copy is mostly answered in the copy they took: it is no reason to change its words. Use it for what the copy leaves open here, such as what to put first, what to dwell on and how strong a moment is. What they said about another script or episode of this piece holds here too where the same thing would come back.",
    );
  lines.push("");
  return lines;
}

function feedbackStatusLine(feedback: PacketFeedback): string {
  return feedback.status === "confirmed"
    ? `The person went through these entries and kept, reworded or added each one (input \`${feedback.input}\`).`
    : `These entries were taken by an agent from words that were replayed from a record of what the person said elsewhere${feedback.replayed_from !== undefined ? ` (${feedback.replayed_from})` : ""}. The person has not confirmed them (input \`${feedback.input}\`). Work from them as a reading of the person's words, and say in your notes that they are unconfirmed.`;
}

function claimLine(claim: CheckedClaim): string {
  return `- \`${claim.id}\` ${claim.who !== null ? `${claim.who}: ` : ""}${claim.claim}`;
}

/** The person's own stance, as the fact check is shown it (D-60). */
function stanceSection(stances: readonly CheckedClaim[]): string[] {
  return [
    "## The person's own stance",
    "",
    `The person's own stance (${stances.length}). The host found each in the person's own words; it is theirs to say, needs no source and is never a gap:`,
    ...stances.flatMap((claim) => [
      claimLine(claim),
      `  ${claim.material ?? ""}: "${claim.quote ?? ""}"`,
    ]),
    "",
    "A sentence of the copy that says one of these, in its sense, is the person's view: check it as theirs, never mark it unsupported. A fact, a number or an event in the same sentence is still checked.",
    "",
  ];
}

/** The reader card and the material check, as the steps after the brief are shown them. */
function briefSection(brief: PacketBrief, step: DraftStepId): string[] {
  const reader = brief.reader;
  const lines = [
    "## The reader",
    "",
    `An agent wrote this card before the round, from the person's goal and the material (input \`${brief.input}\`). It is not the person's words. The person sees it next to the drafts and corrects it by saying so.`,
    "",
    `- Who reads it: ${reader.who}`,
    "- What they already know:",
    ...reader.knows.map((line) => `  - ${line}`),
    "- What they should walk away with:",
    ...reader.takeaways.map((line, i) => `  ${i + 1}. ${line}`),
    `- What the card rests on: ${reader.basis}`,
    "",
  ];
  if (step === "write")
    lines.push(
      "Write for this reader. Do not explain what they already know, and do not assume what they do not. Every paragraph gives them something they can use: the reviewer says, paragraph by paragraph, what that is.",
      "How a piece explains something well for this genre is for the principle skills to say, not for this packet. Apply them paragraph by paragraph.",
      "",
    );
  if (step === "review") lines.push("Read every variant as this reader.", "");
  if (step === "recheck")
    lines.push(
      "Something counts as explained when this reader could follow it. The material check below is the one made before anything was fetched.",
      "",
    );
  const explained = brief.claims.filter((c) => c.status === "explained");
  const gaps = brief.claims.filter((c) => c.status === "gap");
  const stances = brief.claims.filter((c) => c.status === "stance");
  lines.push("## What the material explains, and what it only names", "");
  if (brief.claims.length === 0)
    lines.push("The brief lists no stance, claim or term the piece leans on.", "");
  if (stances.length > 0) {
    lines.push(
      `The person's own stance (${stances.length}). The host found each in the person's own words; it is theirs to say, needs no source and is never a gap:`,
    );
    for (const claim of stances)
      lines.push(claimLine(claim), `  ${claim.material ?? ""}: "${claim.quote ?? ""}"`);
    lines.push("");
  }
  if (explained.length > 0) {
    lines.push(
      `Explained in the material (${explained.length}). The host found each passage in its own copy of the file:`,
    );
    for (const claim of explained)
      lines.push(claimLine(claim), `  ${claim.material ?? ""}: "${claim.quote ?? ""}"`);
    lines.push("");
  }
  if (gaps.length > 0) {
    lines.push(`Gaps: named, and not explained (${gaps.length}):`);
    for (const claim of gaps) {
      lines.push(claimLine(claim), `  missing: ${gapReason(claim)}`);
      if (claim.looked_in.length > 0) lines.push(`  looked in: ${claim.looked_in.join(", ")}`);
    }
    lines.push("");
  }
  if (step === "write")
    lines.push(
      'This list is where the brief looked; it is not a list of what you may say. The rule under "Hard rules" holds for everything you name.',
      "The person is shown the gaps. Nobody expects you to close them: a piece that leaves a gap out is right, and a piece that explains one made the explanation up.",
      ...(stances.length > 0
        ? [
            "Keep the person's own stance listed above: it is theirs, and leaving it out drops what they think. Say it as theirs, in their sense; do not dress it up as a fact.",
          ]
        : []),
      "",
    );
  if (step === "review")
    lines.push(
      "## Reader value",
      "",
      "For every variant, go through the copy the reader will read, paragraph by paragraph. A title, a line that stands alone and a block of running text each count as one. Leave out labels and notes that are only for the person.",
      "In `reader_value`, name each paragraph by its first words, copied exactly, and say whether the reader on the card gains something from it: `yes`, `partly` or `no`, with a short note that names the gain or what is missing.",
      `In \`rejected\`, list every term, name or stance a paragraph uses that this reader could not explain to someone else after reading the piece: \`${TERM_PROBLEMS[0]}\` when the piece never says concretely what it means or how it works, \`${TERM_PROBLEMS[1]}\` when the piece does explain it and the explanation is not in the material. The gaps above are the first place to look. Copy the term exactly as the variant has it. An empty list means you found none.`,
      "What counts as a gain, and how an idea has to be explained to count, is for the principle skills to say, not for this packet. Judge each paragraph by them, and say in the note which of their points it meets or misses.",
      "The person's own stance, listed as theirs above, is theirs to say: never reject it for having no source. A fact, a number or an event said with it still needs one.",
      "The host checks that every paragraph and every term you name is in the variant as written. These are notes like your others: the person reads the drafts either way, and sees what you rejected marked as rejected.",
      "",
    );
  return lines;
}

function rejectedBefore(problems: readonly string[] | undefined): string[] {
  if (problems === undefined || problems.length === 0) return [];
  return [
    "## An earlier attempt was rejected",
    "",
    "The host rejected what an earlier attempt at this step handed in, for the same inputs, for these reasons (the host's own words, most recent first). Fix every one; do not hand in the same thing again:",
    "",
    ...problems.map((problem) => `- ${problem}`),
    "",
  ];
}

/** What the fill step is sent to fetch, and how what it hands in is checked. */
function fillSection(fill: PacketFill): string[] {
  const names = snapshotNames();
  const lines = [
    "## The gaps to fetch for",
    "",
    `The brief of this round found that the material names these and does not explain them (input \`${fill.input}\`). Answer every one, each once, as \`filled\` or \`unfilled\`.`,
    "",
  ];
  for (const gap of fill.gaps) {
    lines.push(
      `- \`${gap.id}\` ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`,
      `  missing: ${gap.missing}`,
    );
    if (gap.get !== null) lines.push(`  to get: ${gap.get}`);
  }
  lines.push(
    "",
    "## How to fetch, and how it is checked",
    "",
    "You have network access and a shell. Search, open pages, download, and use command-line tools as you need.",
    "",
    "- Go to the original: the page, the comment, the talk or the episode itself. A summary, a repost or a search result's snippet is not the source.",
    `- Save the text of every source you take a passage from, as you retrieved it, to its own file in the output dir: \`${names[0]}\`, \`${names[1]}\`, and so on. For a page that is the text a reader sees; for a recording, its captions or transcript with the times. Plain text. Not a summary, not your notes, nothing typed from memory.`,
    "- `quote` is the exact words of the source: copy it out of the saved file, character for character, in the source's own language. The host looks every quote up in the saved file and rejects a passage it cannot find there.",
    "- Take a passage long enough to explain the thing by itself: how it works, what was done, the example, the number with what it counts. A line that only names the thing again fills nothing.",
    "- `where`: for a recording, the time the passage starts at, like `3:31`, and who is speaking when the source says; for a page, where on it: the heading, the comment's author and date, the paragraph.",
    `- \`retrieved_at\` is the day you fetched the source. The host's clock says today is ${fill.today} (UTC).`,
    '- How many passages and sources, and how long each may be, is under "Limits the host checks".',
    "- Never invent, complete, translate or tidy a passage. What you could not retrieve is `unfilled`.",
    "",
    `Mark a gap \`unfilled\` with one of these reasons, and say in \`note\` what you tried:`,
    "",
    ...UNFILLED_REASONS.map((why) => `- \`${why}\`: ${UNFILLED_TEXT[why]}`),
    "",
    "A gap that asks what the piece or the person should decide is `editorial`: no source holds the answer, and you do not decide it.",
    "The host attaches the passages that hold to the story as material, with their addresses. Another role then says whether they explain each gap; you do not.",
    "",
  );
  return lines;
}

/** What the re-check step is asked: the gaps that got passages, one answer each. */
function recheckSection(recheck: PacketRecheck): string[] {
  const lines = [
    "## The gaps to check again",
    "",
    `An agent fetched passages for these gaps. They are in the material input \`${recheck.material}\`, one section per gap, and the input \`${recheck.input}\` holds the host's check of them. Answer every one, each once, and no other claim.`,
    "",
  ];
  for (const gap of recheck.gaps)
    lines.push(
      `- \`${gap.id}\` ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`,
      `  was missing: ${gap.missing}`,
      `  fetched: ${gap.passages} passage(s)`,
    );
  lines.push(
    "",
    "## How the re-check is checked",
    "",
    "The host looks every `quote` up in its own copy of the file you name. Copy it character for character: a quote it cannot find there leaves the claim a gap.",
    "A passage that only repeats the name of the thing does not explain it. Quote the words that say how it works, what was done or what happened.",
    "That a passage was fetched does not make the claim explained. Where it still is not, say so: the gap is shown to the person as a gap and the writer leaves it out.",
    "",
  );
  return lines;
}

/** What the steps after the fill step are told about it. */
function fetchedSection(fetched: PacketFetched, step: DraftStepId): string[] {
  const lines = ["## Fetched in this round", ""];
  lines.push(
    fetched.material !== null
      ? `An agent fetched passages from the original sources for ${fetched.filled.length} gap(s) of the brief (${fetched.filled.map((id) => `\`${id}\``).join(", ")}). They are in the material input \`${fetched.material}\`, each with its address, and the host found each one in the copy of the source the agent saved. The input \`${fetched.input}\` holds the host's check.`
      : `An agent was sent to the original sources for the gaps of the brief and no passage it handed in held (input \`${fetched.input}\`).`,
  );
  if (fetched.unfilled.length > 0)
    lines.push(
      `Not filled, and still gaps: ${fetched.unfilled.map((gap) => `\`${gap.id}\` (${UNFILLED_TEXT[gap.why]})`).join(", ")}.`,
    );
  if (step === "write")
    lines.push(
      "The material check above is the one made after the fetch. A fetched passage is material like any other: what it says, the copy may say, and it stays the words of whoever said it. What is still a gap, leave out.",
    );
  else if (step === "review")
    lines.push(
      "The material check above is the one made after the fetch. A fetched passage counts as material: for what the copy may explain, and for a source quote.",
    );
  lines.push("");
  return lines;
}

/** The parts a review is asked for in this round, which decide which of its limits apply. */
function reviewParts(draft: PacketDraft): LimitPart[] {
  if (draft.step !== "review") return [];
  const parts: LimitPart[] = [];
  if (draft.brief) parts.push("reader");
  const entries = draft.feedback?.entries ?? [];
  if (entries.length > 0) parts.push("feedback");
  if (anchoredEntries(entries).length > 0) parts.push("rhetoric");
  if ((draft.reframe?.terms ?? []).length > 0) parts.push("reframe");
  return parts;
}

/**
 * The story's material as a staged stage that writes from it is shown it
 * (the outline, D-60): its writer works from the material about the
 * subject; an earlier draft and a base draft are told apart, as a draft
 * round tells them apart, and the reviewer is told what the writer was.
 */
function stagedMaterialSection(
  material: NonNullable<WorkPacket["material"]>,
  role: RoleId,
): string[] {
  const lines: string[] = [];
  const reviewer = role === "reviewer";
  const subject = material.filter((item) => !isDraftKind(item.kind));
  const prior = material.filter((item) => item.kind === PRIOR_DRAFT_KIND);
  const base = material.filter((item) => item.kind === BASE_DRAFT_KIND);
  if (subject.length > 0) {
    lines.push("## Material", "");
    for (const item of subject)
      lines.push(
        `- ${item.kind}: input \`${item.input}\`${item.decided_by !== undefined ? ` (${item.decided_by})` : ""}`,
      );
    lines.push(
      "",
      reviewer
        ? "This is what the story is written from, as the person attached it. The writer was told to work from it and from the goal, as well as from any adopted research: say where the outline leaves out or contradicts what it holds, and where it starts again from the topic although the material already holds a script or an outline."
        : "This is what the story is written from, as the person attached it. Work from it and from the goal, as well as from any adopted research: when it already holds a script or an outline, start from that.",
      "",
    );
    if (subject.some((item) => item.kind === FETCHED_KIND))
      lines.push(
        `Material of the kind \`${FETCHED_KIND}\` was not attached by the person. An agent fetched its passages from the original sources for gaps a brief found, and the host found each passage in the copy of the source that agent saved. Each passage says where it is from.`,
        "",
      );
  }
  if (prior.length > 0)
    lines.push(
      ...priorDraftSection(
        prior,
        "outline",
        reviewer
          ? "Judge the outline against the goal and the material, not against this draft. Say in your notes where it copies the draft's wording, structure or order of points instead of following the goal; what it says is not a source."
          : undefined,
      ),
    );
  if (base.length > 0)
    lines.push(
      ...baseDraftSection(
        base,
        "outline",
        undefined,
        reviewer
          ? "The writer was told to start from it and keep what the person did not ask to change. Say in your notes where the outline drops or reorders a part of it that nobody asked to change; it is not a source."
          : "Outline from it: keep its parts and their order where the person did not ask for a change, and change what the goal, the person's words and the direction ask for, and only that. It is not a source: that a fact is in it does not explain it.",
      ),
    );
  return lines;
}

/**
 * An earlier version of the piece among the material: what each step is told
 * about it. It is never a source of truth and never a template.
 */
function priorDraftSection(
  items: PacketDraft["material"],
  step: DraftStepId,
  /** What a reader of the staged outline is told instead of the step's own line. */
  note?: string,
): string[] {
  const lines = [
    "## An earlier draft of this piece",
    "",
    ...items.map((item) => `- ${PRIOR_DRAFT_KIND}: input \`${item.input}\``),
    "",
    "This is an earlier version of the piece, attached so you know what was tried before. It is not material about the subject and not a template.",
  ];
  if (note !== undefined) lines.push(note);
  else if (step === "brief" || step === "recheck")
    lines.push(
      "Do not cite it as the passage that explains a claim: what an earlier draft says is what someone once wrote, not evidence. The host turns a claim whose passage is in it into a gap. Do not list its sentences as claims either; list what the subject material says.",
    );
  else if (step === "write" || step === "outline")
    lines.push(
      "Do not copy its wording, its structure or its order of points, and do not take what it says as fact. Follow the goal, the person's words and the direction instead. A sentence of it may stay only where the goal and the direction call for exactly that, and then because they do.",
    );
  else if (step === "review")
    lines.push(
      "Judge the variants against the goal and the direction, not against this draft. Say in your notes where a variant copies its wording or structure instead of following the goal; a passage in it is not a source quote.",
    );
  else if (step === "fill") lines.push("Fetch nothing for it: it is not a source.");
  lines.push("");
  return lines;
}

/**
 * The version of the piece the person wants rewritten: what each step is told
 * about it. The writer starts from it and keeps what was not asked to change;
 * it is never evidence about the subject (D-24).
 */
function baseDraftSection(
  items: PacketDraft["material"],
  step: DraftStepId,
  changes: readonly CheckedBaseChange[] | undefined,
  /** What a reader of the staged outline is told instead of the step's own lines. */
  note?: string,
): string[] {
  const lines = [
    "## The base draft of this piece",
    "",
    ...items.map((item) => `- ${BASE_DRAFT_KIND}: input \`${item.input}\``),
    "",
    "The person chose this version of the piece as the base: it is to be rewritten, not replaced. The passages the person did not ask to change are ones they keep. What to change comes from the goal, the person's words and the direction they chose. It is the piece's own starting text, not material about the subject and not evidence.",
  ];
  if (note !== undefined) lines.push(note);
  else if (step === "brief" || step === "recheck")
    lines.push(
      "What it says about the subject is likely to stay in the piece: list those claims like any other the copy will state, and look for the passage that explains each one in the material, never in the base draft itself. Do not cite it as the passage that explains a claim: the host turns a claim whose passage is in it into a gap.",
    );
  else if (step === "write" || step === "outline")
    lines.push(
      "Start from it and revise it. Keep every passage the person did not ask to change as it is written; change what the goal, the person's words and the direction ask for, and only that. The variants are different revisions of this draft, not new pieces.",
      'It is not a source: that a fact is in it does not explain it. A claim the brief lists as a gap follows the rule for gaps under "Hard rules" even where the base draft states it; when you leave such a passage out, say so in its list with the gap.',
      ...(step === "write"
        ? [
            "In `variants.json`, give every variant `changes_from_base`: each passage of the base draft that variant removed or substantially rewrote, copied exactly as it is written in the base draft, with `change` (`removed` or `rewritten`) and `why`: what in the goal, in the person's words, in the direction or in a gap of the brief (name its claim id) asks for it. A small edit (a word, a mark, a line break) needs no entry. An empty list says the variant kept every passage. The reviewer compares each variant with the base draft and says where a passage went without a reason.",
          ]
        : []),
    );
  else if (step === "review") {
    lines.push(
      "Every variant is a revision of this draft. Compare each one with it, passage by passage. In `base_draft`, give one note per variant: name a passage of the base draft it removed or substantially rewrote and did not list in its `changes_from_base`; a listed change whose `why` is not in the goal, in the person's words, in the direction or in a gap of the brief; and say plainly when it kept what nobody asked to change. A passage in it is not a source quote.",
    );
    const missing = (changes ?? []).filter((c) => !c.found);
    if (changes !== undefined)
      lines.push(
        "",
        changes.length === 0
          ? "The writer listed no change to the base draft in any variant."
          : `The writer listed ${changes.length} change(s) to the base draft. The host looked each passage up in its own copy of the base draft${missing.length === 0 ? " and found every one." : `; ${missing.length} of them are not in it as written:`}`,
        ...missing.map(
          (c) => `- ${c.variant}: "${c.passage}" (${c.change}): not in the base draft`,
        ),
      );
  } else if (step === "fill") lines.push("Fetch nothing for it: it is not a source.");
  else lines.push("Do not take what it says as a source for any claim.");
  lines.push("");
  return lines;
}

/** Id a setup packet's goal carries when it is the project's default goal rather than one piece's. */
export const SETUP_DEFAULT_GOAL = "setup-default-goal";

const STANDARD_USE_TEXT: Record<PacketStandard["use"], string[]> = {
  score: [
    "Score the draft against every bar. In `scores`, write one entry per bar: `pass` or `fail`, and notes that say why in terms of this draft. The review passes only when every bar passes.",
    "A bar that names where its evidence comes from is judged from real fetched data only. Cite that data in `evidence`: each item gives the source `ref` exactly as the research you are reviewing records it, and what the data shows. When that research holds no such data, fail the bar and say what is missing. Never supply, round or estimate a number yourself: evidence that is not in the research you are reviewing does not count.",
    "Give each entry of `reviewed` its own `verdict`. Fail the draft when any bar fails. Fail the research only when the research itself falls short, for example when it holds no fetched data for a data-backed bar.",
    "The bars say how good the piece has to be, not how to build it. Do not ask for a fixed structure or formula; judge each piece against the goal.",
  ],
  meet: [
    "An independent reviewer scores your draft against these bars; it is adopted only when every bar passes.",
    "The bars say how good the piece has to be, not how to build it. There are no fixed copy or hook types, and every piece is still decided from the goal.",
  ],
  evidence: [
    "For every bar that names where its evidence comes from, fetch that data and record it in `examples` or as a finding, each with the `ref` it was fetched from. The reviewer may only use data you recorded with its source.",
    "When the data cannot be fetched, say so plainly. Never estimate or invent a number.",
  ],
  know: ["The draft you work from was scored against these bars by an independent reviewer."],
  aim: [
    "This is what the person holds this project's copy to. Aim at it.",
    "The bars say how good the piece has to be, not how to build it. There are no fixed copy or hook types, and every piece is still decided from the goal.",
  ],
  notes: [
    "Say in `bars` how the drafts stand against each bar, in one short note per bar. Nothing is passed or failed here: the person reads the drafts either way.",
    "Never supply, round or estimate a number yourself. When a bar needs data you were not given, say that it could not be judged.",
  ],
};

/** Shape of each contract's main output file, shown in the prompt. */
export const CONTRACT_HINTS: Record<RoleDef["contract"], string> = {
  research:
    '{"findings":[{"claim":"...","sources":[{"ref":"<url or citation>","note":"..."}]}],"examples":[{"text":"...","ref":"..."}]}',
  draft:
    '{"pieces":[{"id":"...","text":"...","serves_goal":"<which part of the confirmed goal this serves>"}],"open_questions":["<writing questions you could not settle>"]}',
  review:
    '{"verdict":"pass|fail","reviewed":[{"role":"<only to give one of the roles you review a verdict of its own>","verdict":"pass|fail"}],"findings":[{"target":"...","problem":"..."}],"cards":[{"target":"...","rewrite":"...","serves_goal":"<which confirmed goal the rewrite serves>"}]}',
  recommendations:
    '{"items":[{"question":"...","serves_goal":"...","default":{"text":"...","rationale":"..."},"sources":[{"ref":"...","note":"..."}],"no_data_reason":"<only when there are no sources>","alternatives":[{"text":"...","rationale":"..."}]}]}',
  generic: '{"schema":"<name>/v1", "...": "..."}',
};

/**
 * The whole of what a worker writes into result.json when it is done. It
 * repeats nothing the host knows: the host binds the file to the attempt.
 */
export const RESULT_DONE = '{"outcome":"done","blockers":[]}';

function nonBlank(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/** The optional files of a packet, with the saved copies of a fetch named as the run they are. */
function optionalFiles(optional: readonly string[]): string {
  const snapshots = snapshotNames();
  const others = optional.filter((file) => !snapshots.includes(file));
  const named = others.map((file) => `\`${file}\``);
  if (others.length < optional.length)
    named.push(`\`${snapshots[0]}\` to \`${snapshots[snapshots.length - 1]}\``);
  return named.join(", ") || "none";
}

/** The bounds a draft packet carries, in one place. */
export function draftBounds(): Pick<PacketDraft, "variants" | "directions"> {
  return {
    variants: { min: VARIANTS.min, max: VARIANTS.max },
    directions: { min: DIRECTIONS.min, max: DIRECTIONS.max },
  };
}

/** Render the first message for the agent. Paths are relative to the run dir, which is its cwd. */
export function renderPrompt(packet: WorkPacket, shape: string): string {
  const lines: string[] = [];
  const id = packet.identity;
  const setup = packet.setup_task !== undefined;
  const draft = packet.draft;
  const feel = packet.feel;
  lines.push(`# bungo work packet ${id.attempt_id}`, "");
  lines.push(
    setup
      ? `You are the **${packet.role}** for project setup, task \`${packet.setup_task}\`. ` +
          "The person leads this setup and you assist: what you write is a proposal, never their words or their choice."
      : draft
        ? `You are the **${packet.role}** for draft round ${draft.round} of story \`${packet.story}\` (step \`${draft.step}\`). ` +
          "A person reads what this round produces and says how it reads; nothing here is final until they accept it."
        : feel
          ? `You are the **${packet.role}** for what a person said about draft round ${feel.round} of story \`${packet.story}\`. ` +
            "What you write is a proposal the person goes through, entry by entry."
          : packet.reframe
            ? `You are the **${packet.role}** for words of the person's about story \`${packet.story}\`. ` +
              "What you write is a proposal the person goes through, term by term."
            : `You are the **${packet.role}** for the **${packet.stage}** stage of story \`${packet.story}\`.`,
    "",
  );
  lines.push("## Task", "", packet.task, "");
  if (nonBlank(packet.topic)) lines.push("## Topic", "", packet.topic, "");
  if (packet.genre) {
    const genre = packet.genre;
    lines.push("## Genre", "");
    lines.push(
      `\`${genre.id}\`${nonBlank(genre.kind) ? ` (kind: ${genre.kind})` : ""}${nonBlank(genre.description) ? `: ${genre.description}` : ""}`,
      "The genre is the project's own description of what it writes. Write and judge for this genre.",
      "",
    );
  } else if (draft) {
    lines.push(
      "## Genre",
      "",
      "The project names no genre for this piece. Work from the goal and the topic.",
      "",
    );
  }
  if (packet.goal) {
    lines.push(
      setup && packet.goal.id === SETUP_DEFAULT_GOAL
        ? "## The project's default goal, in the person's own words"
        : "## The goal, in the person's own words",
      "",
    );
    lines.push(`- Who it is for: ${packet.goal.answers.audience}`);
    lines.push(`- What they should do: ${packet.goal.answers.desired_action}`);
    lines.push(`- What they take away: ${packet.goal.answers.takeaway}`);
    lines.push("");
    if (!setup) {
      lines.push(
        "Decide every piece from this goal. There are no fixed copy or hook types.",
        "If something about how to write it is unclear, do not ask the person: record it as an open question.",
        "",
      );
    }
  }
  if (feel) {
    lines.push(`## What the person said about round ${feel.round}`, "");
    lines.push(...quoted(feel.words), "");
    lines.push(
      feel.replayed_from !== undefined
        ? `These words were replayed from a record of what the person said elsewhere (${feel.replayed_from}). They are the same words in the input \`${feel.input}\`; quote from them exactly.`
        : `These are the person's own words (input \`${feel.input}\`); quote from them exactly.`,
      `The round they read, its variants and the reviewer's notes, is among your inputs under \`${feel.previous}/\`, so you can tell what "v1" or "the second one" refers to. Take nothing from there as the person's words.`,
      "",
    );
    lines.push("## The five fields", "");
    for (const field of FEEDBACK_FIELDS) lines.push(`- \`${field}\`: ${FIELD_TEXT[field].means}`);
    lines.push(
      "",
      "A field may hold several entries, or none. One span of their words may feed entries in two fields.",
      "`rhetoric`: give the preference in `text` and what it is tied to in `anchor.description`. Set `anchor.requires_source_quote` to true only when the person ties the rhetoric to what the sources or the people in the material actually say.",
      "`anchor` belongs to `rhetoric` entries and to no other. Leave the key out of every other entry: do not add an empty one.",
      "`own_version`: `text` is their line itself, copied character for character. A version they only describe is not one; ask for it instead.",
      "`blind_spots`: only what they say they have not seen or do not know. Do not fill it in.",
      "For every field you found nothing for, give one question in `questions`. Keep it to one short line.",
      "",
    );
  }
  if (packet.reframe) lines.push(...reframerSection(packet.reframe));
  if (draft?.own_text) {
    lines.push(
      "## The person's own text",
      "",
      `The person wrote their own text and accepted it as the piece: it is the input \`${draft.own_text.input}\` (sha256 ${draft.own_text.sha256.slice(0, 12)}). It is theirs, word for word. ${draft.reaction ? "What they said below is about this text: read it first, and where their words name a part of it (an ending, a line, an opening), that part is in this text." : draft.step === "write" ? "Write this round from it: keep what it says and how it says it, and change only what the brief and the material give you reason to." : "This round is written from it."}`,
      "",
    );
  }
  if (draft?.reaction) {
    const reaction = draft.reaction;
    lines.push("## What the person said about the previous round", "");
    lines.push(...quoted(reaction.words), "");
    if (reaction.replayed_from !== undefined)
      lines.push(
        `These words were replayed from a record of what the person said elsewhere (${reaction.replayed_from}). The person has not confirmed them.`,
        "",
      );
    if (draft.step === "brief")
      lines.push(
        draft.rewrite?.from_rewrite !== undefined
          ? `These are the person's own words (input \`${reaction.input}\`). The script they read is among your inputs under \`${reaction.previous}/\`.`
          : `These are the person's own words (input \`${reaction.input}\`). The variants they read are among your inputs under \`${reaction.previous}/\`${reaction.brief !== undefined ? `, and the reader card and material check of that round are the input \`${reaction.brief}\`` : ""}.`,
        "Where their words say who the reader is, what the reader already knows or what the piece should give them, change the card to match and say so in `basis`. Where they say nothing about it, keep the card as it was.",
        "Where they say something was not explained, that is a claim to check again. Check the material as it is now: it may have been added to since.",
        ...(reaction.brief !== undefined
          ? [
              "That round's material check is history: its gaps were gaps in the material that round had. Look every claim up again in the material as it is now, and do not carry a gap over only because that round had it.",
            ]
          : []),
        "Where their words take a part out of the piece, or say what the piece is no longer about, do not list the claims only that part would lean on: what nobody will write is not a gap, also when the material still holds it.",
        "",
      );
    else
      lines.push(
        reaction.direction !== null
          ? `The direction they chose for this round: ${reaction.direction}`
          : "They chose no direction; their words above are the direction.",
        draft.rewrite?.from_rewrite !== undefined
          ? `These are the person's own words (input \`${reaction.input}\`). The previous script is among your inputs under \`${reaction.previous}/\`.`
          : `These are the person's own words (input \`${reaction.input}\`). The previous round's variants and the reviewer's notes on them are among your inputs under \`${reaction.previous}/\`.`,
        packet.review_targets.length > 0
          ? "This round was written in answer to those words. Say in your notes whether it answers them."
          : "Write this round from those words: keep what they liked and change what they did not. Their words outrank the reviewer's notes, and the material too: what their words take out of the piece stays out, also when the material still holds it.",
        "",
      );
  }
  if (draft?.earlier && draft.earlier.entries.length > 0)
    lines.push(...earlierSection(draft.earlier, draft.step, draft.reaction !== undefined));
  if (draft?.feedback && draft.feedback.entries.length > 0) {
    const feedback = draft.feedback;
    const anchored = anchoredEntries(feedback.entries);
    if (draft.step === "review") {
      lines.push("## The person's feedback, entry by entry", "");
      lines.push(feedbackStatusLine(feedback), "", ...feedbackLines(feedback), "");
      lines.push(
        "In `feedback`, say for every entry and for every variant whether the variant answered it: `answered`, `partly` or `not`, with a short note. These are notes like your others: nothing is passed or failed.",
      );
      if (anchored.length > 0)
        lines.push(
          `${anchored.map((e) => `\`${e.id}\``).join(", ")} need${anchored.length === 1 ? "s" : ""} a source quote. Go through every rhetorical line of every variant: a line that works by a figure of speech, a contrast, a claim put in someone's mouth, and not by plain statement.`,
          "In `rhetoric`, give each such line exactly as the variant has it, then either `traced` with the material input and the exact words in it that the line rests on, or `rejected` when the material has no such words.",
          "Copy every quote character for character. The host looks each one up in its own copy of the material, and a quote it cannot find there counts as made up. Do not stretch a quote to fit a line, and do not cite your own summary of the material.",
        );
      lines.push("");
    } else if (draft.step === "write") {
      lines.push("## What the person's feedback comes down to: answer each of these", "");
      lines.push(feedbackStatusLine(feedback), "", ...feedbackLines(feedback), "");
      for (const field of FEEDBACK_FIELDS) {
        if (feedback.entries.some((e) => e.field === field))
          lines.push(`[${FIELD_TEXT[field].label}] ${FIELD_TEXT[field].next}`);
      }
      lines.push(
        "",
        "Every variant answers every entry. An independent reviewer goes through them one by one and says, for each variant, whether it did.",
      );
      if (anchored.length > 0)
        lines.push(
          "The reviewer also looks up, for every rhetorical line, the real quote in the material it rests on, and the host checks that quote against the file. A rhetorical line with no such quote is rejected and shown to the person as rejected. Write only rhetoric you can point to a quote for.",
        );
      lines.push("");
    }
  }
  if (draft?.techniques && (draft.step === "write" || draft.step === "review")) {
    const t = draft.techniques;
    lines.push(
      "## Technique principles the person picked",
      "",
      `The person wants this piece to have ${t.effects.length === 1 ? "this effect" : "these effects"}: ${t.effects.join(", ")}. For that, they picked these technique principles (input \`${t.input}\`). Each one is a skill in your list, on the principles axis:`,
      ...t.picked.map((p) => `- \`${p.skill}\`: ${p.title}`),
      "",
      "A technique is advice for that effect, and the person chose to use it. The other principle skills, the goal and the person's words still come first.",
      draft.step === "write"
        ? "Use a technique only where the material holds what it needs. A title, a hook or an opening promises only what the piece then delivers. When the material does not hold what a technique needs, leave the technique out of that variant and say so in your notes."
        : "For every variant, say in your notes which picked technique it uses and where. Say plainly where a technique makes a title, a hook or an opening promise more than the piece delivers, or rests on something the material does not hold.",
      "",
    );
  }
  if (
    draft?.reframe &&
    draft.reframe.terms.length > 0 &&
    (draft.step === "write" || draft.step === "review")
  )
    lines.push(...reframeSection(draft.reframe, draft.step));
  if (draft?.seeds && draft.step === "write") {
    lines.push("## How the person read the material of similar pieces", "");
    for (const seed of draft.seeds.from)
      lines.push(
        `- story \`${seed.story}\`: same genre (\`${seed.because.genre}\`), and the topics share ${seed.because.terms.map((t) => `"${t}"`).join(", ")}`,
      );
    lines.push(
      "",
      `The input \`${draft.seeds.input}\` holds what the person confirmed about how they read the material of those pieces. It is about another piece: use it as a start where it fits this material, and leave it where it does not. What the person says about this piece outranks it.`,
      "",
    );
  }
  if (draft?.rewrite) {
    const r = draft.rewrite;
    lines.push(
      "## Rewrite",
      "",
      r.from_rewrite !== undefined
        ? `Rewrite the previous script (input \`${r.previous_script ?? r.base.input}\`, ${r.from_rewrite}) into a full script in the style \`${r.style}\`. The style is a word, not a fixed type: write for what it asks for. Start from that script: change only what the person asked to change, and keep everything else, including the voiceover where they asked for no change.`
        : `Rewrite the base copy (input \`${r.base.input}\`, ${r.base.variant === OWN_TEXT_VARIANT ? "the person's own text, which they accepted as the piece" : `${r.base.draft} variant ${r.base.variant}`}) into a full script in the style \`${r.style}\`. The style is a word, not a fixed type: write for what it asks for.`,
      r.align_to !== null
        ? `Align the rewrite to ${r.align_to}'s writing voice: their diction, rhythm, sentence shape and devices, as the composed voice skill describes them.`
        : "No person to align to is named for this rewrite: judge it by the genre, the goal, the facts and its visuals.",
      "",
      "The base is the piece's own starting text. Keep its words where nothing asks to change them.",
      "",
    );
  }
  if (
    draft?.rewrite?.series &&
    (draft.step === "rewrite" || draft.step === "cinematography" || draft.step === "align")
  ) {
    const s = draft.rewrite.series;
    lines.push(
      "## Series: this rewrite is one episode",
      "",
      `This script is episode ${s.episode} of the series bible \`${s.id}\` (input \`${s.input}\`): read the bible for this episode's hook, the details it owns, and the handoffs into and out of it.`,
      draft.step === "rewrite"
        ? "Write only this episode — one minute, one concept. Start it where the previous episode ended and end it where the next one starts. Explain only the details the bible gives this episode."
        : draft.step === "cinematography"
          ? "Design this episode's shots inside the bible's one continuous space: the opening shot starts where the previous episode ended, the closing shot hands over to the next, and no transition teleports the viewer out of that space."
          : "Check continuity after the facts and before the visuals: does the opening follow the previous episode's ending and this episode's hook, does the ending hand off to the next, and does it explain only the details the bible gives this episode? Quote the exact spans in the script each break rests on. " +
            (s.previous_episode !== undefined
              ? `The previous episode's script is the input \`${s.previous_episode}\`, read from the host's own copy.${s.previous_episode_bible !== undefined ? ` It was written against another bible of this story, \`${s.previous_episode_bible.id}\` (digest ${s.previous_episode_bible.digest.slice(0, 12)}), not \`${s.id}\`: where the two bibles differ, follow \`${s.id}\`, and say which of its handoff breaks come from that difference.` : ""}`
              : s.episode > 1
                ? `No script of episode ${s.episode - 1} is written yet, so there is none to read: check this episode's opening against the bible's handoff into it alone, and say so.`
                : "There is no previous episode: this is the first, so check its opening against the bible's handoffs alone and say so."),
      "",
    );
  }
  if (draft?.rewrite?.cinematography) {
    const c = draft.rewrite.cinematography;
    const images =
      c.reference_images.length > 0
        ? `The reference images are the inputs ${c.reference_images.map((name) => `\`${name}\``).join(", ")}: open and read each image file itself before designing or judging composition, depth, light and colour.`
        : "No reference images are configured for this script type: design from the script, the material and the composed skills, and say so where an image would have settled a choice.";
    const techniques =
      c.vfx_techniques.length > 0
        ? `An effect may only be one of these configured techniques, the ones this production pipeline can actually do: ${c.vfx_techniques.map((t) => `\`${t}\``).join(", ")}. Any other technique is rejected.`
        : "No technique list is configured for this script type: name only effects the production pipeline described in the material and skills can actually do.";
    lines.push(
      "## Cinematography",
      "",
      draft.step === "cinematography"
        ? c.shot_book
          ? "The writer's script is among your inputs under `rewrite/`. Hand it back as a v2 script with a camera and sound section on every scene, the seams, and a frames file, and change no copy: scene ids, picture, voiceover, timing and on-screen text exactly as written. Design the seams first, never write the look again, and write the frames last."
          : "The writer's script is among your inputs under `rewrite/`. Hand it back with a camera section on every scene and change no copy: scene ids, picture, voiceover, timing and on-screen text exactly as written. Every camera move needs its motivation, and every effect must serve the technical detail its scene explains."
        : draft.step === "align"
          ? c.shot_book
            ? "The cinematographed v2 script and its frames file are among your inputs under `cinematography/`, and the writer's script under `rewrite/`. Check the camera after continuity and before the visuals, one verdict per seam in camera.pairs, colour scene by scene into camera.breaks, then sound, then frames. List each failure as a plain string under its section's breaks."
            : "The cinematographed script is among your inputs under `cinematography/`, and the writer's script under `rewrite/`. Check the camera after continuity and before the visuals: no teleporting out of the continuous space, no effect contradicting the physics, every effect serving the detail it claims, every shot serving the hook. List each failure under `camera.breaks`."
          : "A cinematographer designs the shots after you: write the copy and the picture intent, and leave shot size, camera move, lens, focus, transitions, effects and light to that step.",
      images,
      techniques,
      "",
    );
    if (c.shot_book) {
      const book = c.shot_book;
      lines.push(
        "## Shot book: the locked look",
        "",
        `The lock cards are the input \`${book.input}\`, written by a person. The anchor below is word for word and does not change from scene to scene or episode to episode: cite it, never restate it in other words.`,
        "",
        "```json",
        JSON.stringify(book.anchor, null, 2),
        "```",
        "",
        book.cards.length > 0
          ? `Lock cards, cited by id in frames: ${book.cards.map((card) => `\`${card.id}\` (${card.names})`).join(", ")}. Their text is in the lock-cards input; the host resolves it word for word, so never retype a card.`
          : "No lock cards are named; the anchor alone locks the look.",
        book.transition_kinds.length > 0
          ? `A seam's kind may only be one of these configured transition kinds: ${book.transition_kinds.map((kind) => `\`${kind}\``).join(", ")}.`
          : "No transition kinds are configured: name each seam's kind in the production's own words.",
        draft.step === "rewrite"
          ? draft.rewrite?.video_prompt
            ? "Name a subject the way its card does, and leave each scene's look, colour, sound section, the seams and the frames to the cinematographer; the single-shot video prompt's piece section below is still yours."
            : "Name a subject the way its card does, and leave the look, colour, sound, seams and frames to the cinematographer."
          : "",
        "",
      );
    }
  }
  if (
    draft?.rewrite?.video_prompt &&
    (draft.step === "rewrite" || draft.step === "cinematography" || draft.step === "align")
  )
    lines.push(...videoPromptSection(draft.rewrite.video_prompt, draft.step));
  if (draft?.series) {
    const s = draft.series;
    lines.push(
      "## Series bible",
      "",
      draft.step === "series"
        ? `Draft the series bible for this story from the base copy (input \`${s.base?.input ?? "series-base"}\`, ${s.base?.draft ?? ""} variant ${s.base?.variant ?? ""}) and the person's words: the arc in one or two sentences, one episode per concept with its hook and the details it owns, the continuous space the episodes share, the handoffs between them, and the shared fact lock by reference to the material — never a second copy of the facts. Each episode opens with its impossibility and ends on its handoff to the next. Hand in the bible in the shape below.`
        : draft.step === "series-review"
          ? "The bible the writer drafted is among your inputs under `series/`. Check it against the goal, the material and the arc: each episode opens with its impossibility, owns only its own details, and ends on a handoff the next episode starts on; every fact it states is one the material sources, by reference. List every finding as a note, not a verdict, and hand in your review in the shape below."
          : `This round drafts the series bible for this story from the base copy (${s.base?.draft ?? ""} variant ${s.base?.variant ?? ""}) and the person's words: the arc in one or two sentences, one episode per concept with its hook and the details it owns, the continuous space the episodes share, the handoffs between them, and the shared fact lock by reference to the material — never a second copy of the facts.`,
      "",
    );
    if (s.reaction) {
      lines.push("## What the person said about the previous bible", "");
      lines.push(...quoted(s.reaction.words), "");
      lines.push(
        s.reaction.direction !== null
          ? `The direction they chose: ${s.reaction.direction}`
          : "They chose no direction; their words above are the direction.",
        s.previous_bible !== undefined
          ? `The previous bible is the input \`${s.previous_bible.input}\` (${s.previous_bible.id}). Start from it: change only what the person asked to change, and keep everything else.`
          : "",
        "",
      );
    }
  }
  if (packet.material && !draft) lines.push(...stagedMaterialSection(packet.material, packet.role));
  const priorDrafts = (draft?.material ?? []).filter((item) => item.kind === PRIOR_DRAFT_KIND);
  const baseDrafts = (draft?.material ?? []).filter((item) => item.kind === BASE_DRAFT_KIND);
  if (draft && draft.material.length > priorDrafts.length + baseDrafts.length) {
    lines.push("## Material", "");
    for (const item of draft.material)
      if (!isDraftKind(item.kind))
        lines.push(
          `- ${item.kind}: input \`${item.input}\`${item.decided_by !== undefined ? ` (${item.decided_by})` : ""}`,
        );
    lines.push(
      "",
      draft.step === "brief"
        ? "This is what the piece will be written from. Name a file in `material` and `looked_in` exactly as it is listed here."
        : draft.step === "fill"
          ? "This is what the piece is written from so far. It names the people, the titles, the dates and often the links of its sources: start from those to find each original."
          : draft.step === "recheck"
            ? "This is what the piece will be written from, with what was fetched. Name a file in `material` exactly as it is listed here."
            : "This is what the piece is written from. Use it directly: when it already holds a script or an outline, work from that instead of starting again from the topic.",
      "",
    );
    if (draft.material.some((item) => item.kind === FETCHED_KIND) && draft.step !== "fill")
      lines.push(
        `Material of the kind \`${FETCHED_KIND}\` was not attached by the person. An agent fetched its passages from the original sources for gaps a brief found, and the host found each passage in the copy of the source that agent saved. Each passage says where it is from.`,
        "",
      );
  } else if (draft?.step === "brief") {
    lines.push(
      "## Material",
      "",
      baseDrafts.length > 0
        ? "None about the subject is attached: only the base draft below, which is the piece's own text and explains nothing. Every stance or term the piece would lean on is then a gap; list the ones the base draft and the topic cannot do without, and leave `looked_in` empty."
        : "None is attached: the piece will be written from the topic and the goal alone. Every stance or term it would lean on is then a gap; list the ones a piece on this topic cannot do without, and leave `looked_in` empty.",
      "",
    );
  }
  if (draft && priorDrafts.length > 0) lines.push(...priorDraftSection(priorDrafts, draft.step));
  if (draft && baseDrafts.length > 0)
    lines.push(...baseDraftSection(baseDrafts, draft.step, draft.base_changes));
  if (draft?.step === "brief")
    lines.push(
      "## What goes into the material check, and what does not",
      "",
      "In: facts, stances, claims, names and terms about the subject that the copy is likely to state, each found in the material (explained) or only named there (a gap). `who` is whose it is in the material: a person, a source, a file.",
      "The person's own stance is theirs, never a gap: a view, an opinion or a reflection the person states in their own words, in material of the kind `direction` that they gave or of the kind `verbatim` (their own text). List it with `status` `stance`, `material` the file and `quote` their words, copied exactly. It needs no source, is never fetched and is kept in the piece.",
      "A stance is only a view. How something works, a number, an event, or what someone else said or did is a claim that needs a source, also when the person states it: explained by a passage, or a gap. A stance read out of anyone else's text, or out of a direction an agent decided, is not the person's: the host makes it a gap.",
      "Not in: the goal. What the person wants the reader to understand, feel, remember or do is the effect the piece aims at, and it is already the reader card. It is never a claim, never needs a source and is never a gap. The host rejects a claim whose `who` names the goal or whose text restates one of the goal's answers.",
      "Not in either: how to write the piece (tone, structure, length). That is for the principle and style skills, not for the material check.",
      "",
      "## How the brief is checked",
      "",
      "The host looks every `quote` up in its own copy of the file you name. Copy it character for character: a quote it cannot find there turns the claim into a gap, and the person is told that the cited passage does not exist.",
      "A passage that only repeats the name of a stance does not explain it. Quote the words that say how it works, what was done or what happened.",
      "The reader card is shown to the person as written by an agent. Do not put words in their mouth: `basis` says what is theirs (the goal) and what is your reading.",
      "",
    );
  if (draft?.brief) lines.push(...briefSection(draft.brief, draft.step));
  if (draft?.stances && draft.stances.length > 0) lines.push(...stanceSection(draft.stances));
  if (draft?.fill) lines.push(...fillSection(draft.fill));
  if (draft?.recheck) lines.push(...recheckSection(draft.recheck));
  if (draft?.fetched) lines.push(...fetchedSection(draft.fetched, draft.step));
  if (packet.scope && packet.setup_task === "principles-audit") {
    lines.push("## Scope of this audit", "");
    lines.push(
      `The input \`${packet.scope.input}\` lays out exactly what is audited: ${packet.scope.sentences} section(s) of ${packet.scope.skills} principle skill(s), each section with an id. Give every section exactly one verdict, by its id, and nothing else.`,
      "Quote a passage of the section exactly as it is written. The host looks every quote up and rejects an audit that misses a section or quotes what is not there.",
      packet.scope.known > 0
        ? `${packet.scope.known} finding(s) are on record from an earlier audit. A finding the person decided is not raised again while its wording stays the same.`
        : "No finding is on record yet.",
      "",
    );
  } else if (packet.scope) {
    lines.push("## Scope of this check", "");
    lines.push(
      `The input \`${packet.scope.input}\` lays out exactly what is compared: ${packet.scope.sentences} voice sentence(s), each with an id, against ${packet.scope.skills} skill(s). Go through every voice sentence against every skill, in that order, and nothing else.`,
      "Name a voice sentence by its id from that input, and quote the other sentence exactly as it is written, whole.",
      packet.scope.known > 0
        ? `${packet.scope.known} pair(s) are already on record there. When a pair you find is one of them, repeat it with the same quotes; do not report it again under different wording.`
        : "No pair is on record yet.",
      "",
    );
  }
  if (packet.earlier) {
    lines.push("## Earlier proposals that did not pass review", "");
    lines.push(
      `${packet.earlier.failed} earlier proposal(s) failed their independent review. The input \`${packet.earlier.input}\` holds each one with the reviewer's findings.`,
      "Read them first. Do not hand in the same thing again: answer every finding, and keep what the reviewer did not object to.",
      "",
    );
  }
  lines.push("## Skills to read", "");
  if (packet.skills.length === 0) lines.push("None were composed for this role.", "");
  for (const skill of packet.skills) {
    lines.push(
      `- [${skill.axis}] \`${skill.id}\` (${skill.why}): read \`${skill.path}/${skill.entry}\``,
    );
  }
  lines.push(
    "",
    packet.setup_task === "voice-check"
      ? "Read exactly these copies. Where the voice and another skill disagree is what you report; do not settle it."
      : packet.setup_task === "principles" ||
          packet.setup_task === "principles-review" ||
          packet.setup_task === "principles-audit"
        ? "Read exactly these copies. Where two of them, or an edit and one of them, disagree is what you declare or report; do not settle it: the person decides."
        : "Read exactly these copies. If two of them disagree, stop and report it as a blocker instead of choosing one.",
    "",
  );
  if (packet.skills.some((skill) => skill.axis === "persona" && skill.why === "selected"))
    lines.push(
      "A skill marked [persona] is about how you talk to the person in what they read from you: your notes, questions and read-backs. It is not about the copy, which follows the style and principles skills.",
      "",
    );
  if (packet.standard) {
    lines.push("## Scoring standard", "");
    lines.push(
      `The project's scoring standard is "${packet.standard.title}" (input \`${packet.standard.input}\`). It is the project's own; bungo has none.`,
      "",
    );
    for (const bar of packet.standard.bars) {
      lines.push(
        `- \`${bar.id}\` [${bar.kind}] ${bar.description} Passes when: ${bar.pass}${bar.evidence_source !== undefined ? ` Evidence comes from: ${bar.evidence_source}` : ""}`,
      );
    }
    lines.push("", ...STANDARD_USE_TEXT[packet.standard.use], "");
  }
  if (packet.revision) {
    const cap = packet.revision.max_rounds;
    lines.push("## This is a rewrite", "");
    lines.push(
      `An independent reviewer did not pass the previous attempt. Their notes are in the input \`${packet.revision.notes}\`, and the previous attempt is among your inputs under \`previous/\`.`,
      "Answer every failed bar and every finding. Change what the notes call for and keep what passed.",
      `${packet.revision.failed_rounds} review round(s) have failed${cap !== null ? ` of the ${cap} the project allows` : ""}. When the cap is reached the work goes to a person as it is.`,
      "",
    );
  }
  if (packet.hard_rules.length > 0) {
    lines.push("## Hard rules", "");
    for (const rule of packet.hard_rules) lines.push(`- (${rule.id}) ${rule.text}`);
    lines.push("");
  }
  lines.push("## Inputs", "");
  if (packet.inputs.length === 0) lines.push("None.");
  for (const input of packet.inputs) lines.push(`- ${input.name}: \`${input.path}\``);
  lines.push("");
  if (packet.review_targets.length > 0) {
    lines.push("## What you are reviewing", "");
    for (const target of packet.review_targets)
      lines.push(`- the work of the role \`${target.role}\``);
    lines.push(
      "",
      "Its files are among your inputs. The host binds your review to exactly the files it gave you; do not copy an attempt id or a digest.",
      "",
    );
  }
  if (draft) lines.push(...limitLines(draft.step, reviewParts(draft)));
  else if (feel) lines.push(...limitLines("feel"));
  else if (packet.reframe) lines.push(...limitLines("reframe"));
  if (draft) lines.push(...rejectedBefore(draft.rejected_before));
  lines.push("## Output", "");
  lines.push(
    `Write only inside \`${packet.output.dir}/\`. Anything written elsewhere is ignored and may fail the run.`,
  );
  lines.push(
    `Required: ${packet.output.required.map((f) => `\`${f}\``).join(", ")}. Optional: ${optionalFiles(packet.output.optional)}.`,
  );
  lines.push("No other files, no subfolders, no links.", "");
  if (draft?.step === "write")
    lines.push(
      `Hand in ${draft.variants.min} to ${draft.variants.max} variants. This is round ${draft.rounds.used} of the ${draft.rounds.max} the project allows.`,
      "",
    );
  if (draft?.step === "review")
    lines.push(
      `Offer ${draft.directions.min} to ${draft.directions.max} directions. Keep every note short: the person reads them next to the drafts.`,
      "",
    );
  if (draft?.step === "fill")
    lines.push(
      `Besides \`${packet.output.required[0] ?? ""}\`, the only files to hand in are the saved copies of the sources, flat in the output dir, and an optional \`notes.md\`.`,
      "",
    );
  if (draft?.step === "brief")
    lines.push(
      'Keep within "Limits the host checks" above. Write the card and the claims in the language the piece is written in.',
      "",
    );
  lines.push(
    `Shape of \`${packet.output.required[0] ?? "the output"}\`:`,
    "",
    "```json",
    shape,
    "```",
    "",
  );
  lines.push(
    `When you are done, write \`${packet.output.dir}/${packet.output.result}\` last, exactly:`,
    "",
    "```json",
    RESULT_DONE,
    "```",
    "",
  );
  lines.push(
    'Use outcome "blocked" with `blockers` filled in when you cannot finish. Do not start other agents.',
    "Write no run id, attempt, nonce or digest into any file: the host knows which attempt this is and binds your files to it itself.",
  );
  lines.push(
    "You cannot approve, adopt or publish anything: the host decides that after checking your files.",
    "",
  );
  return lines.join("\n");
}
