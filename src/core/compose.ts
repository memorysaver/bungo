/**
 * Three-axis skill composition over layered rules.
 *
 * Layers apply from the outside in: shared -> brand -> series -> story, then an
 * optional invocation layer (the `--with` flag). Inside each layer the general
 * settings apply first, then the stage settings, then the role settings.
 *
 * - Lists are unions. A skill missing from one layer never removes it.
 * - Removal needs an explicit `skills_remove` entry with a reason.
 * - Hard rules and required gates only grow.
 * - The same skill pinned to two digests, or placed on two axes, is an error.
 *
 * The layers also carry the project's own choices that bungo never fills in:
 * agent routes, the review-round cap, the genres it writes in, which optional
 * modules run, and how many reactions make a principles update due.
 */
import { configError } from "./errors.ts";
import { digestJson } from "./digest.ts";
import {
  AXES,
  type Axis,
  CORE_GATE_INDEPENDENT_REVIEW,
  FEEL_ROLE,
  REFRAME_ROLE,
  FETCHED_KIND,
  FEEL_SCOPE,
  isModule,
  isRole,
  isStage,
  type ModuleId,
  MODULES,
  modulesOff,
  type ModuleSwitches,
  type RoleId,
  roleDef,
  type StageId,
} from "./model.ts";
import { SETUP_SCOPE, setupRoles } from "./setup.ts";
import { cardOf, type VideoCard, videoCardsProblems } from "./videoscript.ts";

export type SkillRef = string | { id: string; digest?: string };
export type SkillSet = Partial<Record<Axis, SkillRef[]>>;

export interface SkillRemoval {
  id: string;
  reason: string;
}

export interface ScopeRules {
  skills?: SkillSet;
  skills_remove?: SkillRemoval[];
}

export interface HardRule {
  id: string;
  text: string;
}

export interface RouteSpec {
  /** Agent adapter name, e.g. "claude", "codex", "agy". */
  kind: string;
  model: string;
  /** Reasoning effort, or "model-encoded" when the model id already carries it. */
  effort: string;
  /**
   * How the agent may act without asking: "auto", "acceptEdits" or
   * "bypassPermissions". Optional; when a route names none, the mode is
   * "auto". "bypassPermissions" is explicit only and is never invented.
   */
  permission_mode?: string;
}

export const LAYER_KINDS = ["shared", "brand", "series", "story", "invocation"] as const;
export type LayerKind = (typeof LAYER_KINDS)[number];

export interface StageRules extends ScopeRules {
  roles?: Partial<Record<RoleId, ScopeRules>>;
}

/**
 * A genre the project writes in. Everything about it is the project's: its
 * name, its kind, the principle skills that belong to it and the modules it
 * switches. bungo knows no genre of its own.
 */
export interface GenreDef {
  /** A free word for what sort of writing this is, e.g. "fiction". Told to the agents; never matched in code. */
  kind?: string;
  description?: string;
  /** Skills composed for every role of a story in this genre. */
  skills?: SkillSet;
  /** Modules this genre switches on or off, over the project's own switches. */
  modules?: Partial<ModuleSwitches>;
}

/** A file a story is written from: an existing script, an outline, notes. */
export interface MaterialRef {
  /** Relative to the project root. */
  path: string;
  /** A free word for what it is, e.g. "script", "outline", "notes". */
  kind?: string;
}

export interface LayerRules extends ScopeRules {
  schema: "bungo-layer/v1";
  layer: LayerKind;
  id: string;
  /** Genres this layer declares, by id. */
  genres?: Record<string, GenreDef>;
  /** The genre that applies. The latest layer that names one wins. */
  genre?: string;
  /** Optional modules this layer switches on or off. They are off unless a layer says otherwise. */
  modules?: Partial<ModuleSwitches>;
  /** Story layer only: what the piece is about. */
  topic?: string;
  /** Story layer only: files the piece is written from. */
  material?: MaterialRef[];
  /**
   * When a principles update is due: after this many reactions in the voice
   * log since the last update. There is no built-in number; without it bungo
   * only reports the count. `offer_on_iterate: false` switches off the offer
   * of principle convergence after `feel` and the person's `direction`
   * (D-59); the count and the manual command remain. Either key may stand
   * alone.
   */
  compounding?: {
    reactions_before_update?: number;
    offer_on_iterate?: boolean;
    /** Whether accepting a piece drafts a principles proposal and has it reviewed (D-107). */
    propose_on_accept?: boolean;
  };
  hard_rules?: HardRule[];
  /** Extra human gates per stage. Additive only. */
  required_gates?: Partial<Record<StageId, string[]>>;
  /**
   * Agent route per role, keyed "<stage>.<role>" or "<role>"; "setup.<role>"
   * for project setup work, and "feel.extractor" for the role that reads a
   * person's reaction. This is the only place a model is ever named:
   * bungo has no default route, and a role without one is not dispatched.
   */
  routing?: Record<string, RouteSpec>;
  /** Script type pairings by style word (D-45): roles to models, achievable effects, reference images. */
  script_types?: Record<string, ScriptTypeDef>;
  /**
   * The single-shot video prompt slots (D-67): the art-direction anchor
   * (the brand layer's place) and character, prop and expression cards
   * (the series layer's place). A person's settings; bungo ships none.
   */
  video_prompt?: VideoPromptSlots;
  /**
   * How many failed review rounds send work back before it goes to a person.
   * Like routing, this is the project's to set: bungo has no number of its
   * own, and a review is not dispatched while no layer sets one.
   */
  review_loop?: ReviewLoopRules;
  /**
   * What the fill step of a draft round may spend, when the `fill` module is
   * on. Like the round cap it is the project's to set: bungo has no number of
   * its own, and no agent is sent to fetch anything while no layer sets one.
   */
  fill?: FillRules;
  /**
   * How long the host gives a coding agent to show that it started, and how
   * long it waits for one step, in seconds (D-60). Each key is optional; the
   * latest layer that sets one wins for that key. Without either the host
   * uses the machine's `.bungo/config.json`, then its built-in default.
   */
  timeouts?: TimeoutRules;
  stages?: Partial<Record<StageId, StageRules>>;
  /**
   * Technique principles this layer offers, by skill id: skills on the
   * principles axis whose entry file has a `technique:` block. Lists are
   * unions over the layers. Offering one composes it nowhere; only a
   * person's pick puts it into a round (docs/design/bungo-design.md D-20).
   */
  techniques?: string[];
}

/**
 * One script type's pairing (D-45): which model writes, which designs the
 * shots, which reviews, the effects the production pipeline can actually
 * do, and the reference images the cinematographer reads. Keyed in a layer
 * by the exact style word a rewrite is asked for; bungo has no list of its
 * own and never branches on the word's meaning.
 */
export interface ScriptTypeDef {
  writer?: RouteSpec;
  cinematographer?: RouteSpec;
  reviewer?: RouteSpec;
  vfx_techniques?: string[];
  reference_images?: string[];
  /** The shot book (D-50): lock cards and handover kinds; opt-in. */
  shot_book?: { lock_cards: string; transition_kinds?: string[] };
  /**
   * The single-shot video prompt mode (D-67); opt-in. The label is free
   * text shown on the alignment sheet; without one it is the target bungo
   * writes for, Kling 4.5 (D-83).
   */
  video_prompt?: VideoPromptMode;
}

/**
 * A style's video prompt settings (D-67, D-71, D-73): a label, and three
 * numbers a person may set. max_chars and max_camera_chars are lengths
 * the prompt and its camera texts are warned about past, never held to;
 * camera_rounds is how many more passes the cinematographer gets when
 * the reviewer does not pass the camera (0, the default, none).
 */
export interface VideoPromptMode {
  label?: string;
  max_chars?: number;
  max_camera_chars?: number;
  camera_rounds?: number;
}

/** The most camera rounds a person may set (D-73): each round is a routed step. */
export const MAX_CAMERA_ROUNDS = 3;

/** Absent, or a whole number from min to max (D-73). */
function wholeIn(value: unknown, min: number, max: number): boolean {
  return (
    value === undefined ||
    (typeof value === "number" && Number.isInteger(value) && value >= min && value <= max)
  );
}

/** The video prompt slots of one rules layer (D-67). */
export interface VideoPromptSlots {
  art_direction?: string;
  cards?: VideoCard[];
  /**
   * Standing negatives (D-71): things no piece of this layer's work shows,
   * placed first in the prompt's negatives, before the piece's own.
   */
  negatives?: string[];
}

/** The video prompt slots resolved over a story's layers, with where each came from. */
export interface ResolvedVideoPromptSlots {
  art_direction: { text: string; from: Provenance } | null;
  cards: (VideoCard & { from: Provenance })[];
  /** Standing negatives in layer order, each once (D-71). */
  negatives: { text: string; from: Provenance }[];
}

/** The roles a script type can route. */
export const SCRIPT_TYPE_ROLES = ["writer", "cinematographer", "reviewer"] as const;
export type ScriptTypeRole = (typeof SCRIPT_TYPE_ROLES)[number];

/** A script type resolved over the layers, with where each part came from. */
export interface ResolvedScriptType {
  style: string;
  writer?: RouteSpec & { from: Provenance };
  cinematographer?: RouteSpec & { from: Provenance };
  reviewer?: RouteSpec & { from: Provenance };
  vfx_techniques: string[];
  reference_images: string[];
  /** The resolved shot book (D-50), when a layer configured one. */
  shot_book?: { lock_cards: string; transition_kinds: string[] };
  /**
   * The single-shot video prompt mode (D-67), when a layer turned it on;
   * max_chars, when a person set one, is a length the prompt is warned
   * about past, never held to (D-71).
   */
  video_prompt?: { label: string | null } & Omit<VideoPromptMode, "label">;
  /** One digest over the resolved pairing: changing a model changes it. */
  digest: string;
}

export interface ReviewLoopRules {
  max_rounds: number;
}

export interface TimeoutRules {
  /** Seconds an agent has to show that it started before the start counts as failed. */
  start_seconds?: number;
  /** Seconds the host waits for one step before it stops waiting (the agent keeps working). */
  wait_seconds?: number;
}

/** The keys of `timeouts`, in the order they are shown. */
export const TIMEOUT_KEYS = ["start_seconds", "wait_seconds"] as const;

export interface FillRules {
  /** How many times one round may send an agent to fetch, counting attempts whose result was rejected. */
  max_attempts: number;
  /** How many gaps one fetch is given. Gaps beyond that stay gaps and are reported as not attempted. */
  max_gaps: number;
}

/** What the lock knows about a skill, as far as composition cares. */
export interface LockedSkillInfo {
  axis: Axis;
  removable: boolean;
  tree_sha256: string;
}

export interface Provenance {
  layer: LayerKind;
  layer_id: string;
  scope: string;
}

export interface ComposedSkill {
  id: string;
  axis: Axis;
  /** Digest pinned by a layer, when one did. */
  pinned?: string;
  provenance: Provenance[];
}

export interface AppliedRemoval extends SkillRemoval {
  by: Provenance;
  applied: boolean;
}

export interface Composition {
  stage: StageId;
  role: RoleId;
  skills: ComposedSkill[];
  removed: AppliedRemoval[];
  hard_rules: (HardRule & { from: Provenance })[];
  /** Human gates added by configuration for this stage. */
  added_gates: string[];
  route?: RouteSpec & { from: Provenance };
  /** Set when the role has no route yet, only a placeholder a person still has to fill in. */
  route_placeholder?: string;
  /** One digest over everything above that changes what the agent is told. */
  sha256: string;
}

const LAYER_KEYS = new Set([
  "schema",
  "layer",
  "id",
  "skills",
  "skills_remove",
  "hard_rules",
  "required_gates",
  "routing",
  "script_types",
  "video_prompt",
  "review_loop",
  "fill",
  "timeouts",
  "stages",
  "genres",
  "genre",
  "modules",
  "topic",
  "material",
  "compounding",
  "techniques",
]);

const GENRE_ID = /^[a-z0-9][a-z0-9-]*$/;

/**
 * Keys that would weaken a gate or a hard rule. They are rejected by name.
 * Optional modules are switched with `modules`; independent review of a
 * draft is not a module and has no switch.
 */
const WEAKENING_KEYS = new Set([
  "independent_review",
  "adopt_after_independent_review",
  "required_gates_remove",
  "gates_remove",
  "disable_gates",
  "hard_rules_remove",
  "skip_review",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function refId(ref: SkillRef): string {
  return typeof ref === "string" ? ref : ref.id;
}

function checkSkillSet(skills: unknown, where: string): void {
  if (skills === undefined) return;
  if (!isRecord(skills)) throw configError("invalid_layer", `${where}.skills: expected an object.`);
  for (const [axis, list] of Object.entries(skills)) {
    if (!(AXES as readonly string[]).includes(axis)) {
      throw configError(
        "invalid_layer",
        `${where}.skills: unknown axis "${axis}". Axes: ${AXES.join(", ")}.`,
      );
    }
    if (!Array.isArray(list))
      throw configError("invalid_layer", `${where}.skills.${axis}: expected a list.`);
    for (const ref of list) {
      const ok =
        (typeof ref === "string" && ref.length > 0) ||
        (isRecord(ref) && typeof ref["id"] === "string" && ref["id"].length > 0);
      if (!ok)
        throw configError(
          "invalid_layer",
          `${where}.skills.${axis}: each entry is an id or {id, digest}.`,
        );
    }
  }
}

function checkModules(raw: unknown, where: string): void {
  if (raw === undefined) return;
  if (!isRecord(raw)) throw configError("invalid_layer", `${where}: expected an object.`);
  for (const [name, value] of Object.entries(raw)) {
    if (!isModule(name))
      throw configError(
        "unknown_module",
        `${where}: unknown module "${name}". Modules: ${MODULES.join(", ")}.`,
      );
    if (typeof value !== "boolean")
      throw configError("invalid_layer", `${where}.${name}: expected true or false.`);
  }
}

function checkScope(raw: unknown, where: string, allowed: Set<string>): void {
  if (!isRecord(raw)) throw configError("invalid_layer", `${where}: expected an object.`);
  for (const key of Object.keys(raw)) {
    if (WEAKENING_KEYS.has(key)) {
      throw configError(
        "gate_cannot_be_weakened",
        `${where}: "${key}" is not a setting. Required gates and hard rules can only be strengthened.`,
      );
    }
    if (!allowed.has(key)) throw configError("invalid_layer", `${where}: unknown key "${key}".`);
  }
  checkSkillSet(raw["skills"], where);
  const removals = raw["skills_remove"];
  if (removals !== undefined) {
    if (!Array.isArray(removals))
      throw configError("invalid_layer", `${where}.skills_remove: expected a list.`);
    for (const item of removals) {
      if (!isRecord(item) || typeof item["id"] !== "string") {
        throw configError("invalid_layer", `${where}.skills_remove: each entry needs an id.`);
      }
      if (typeof item["reason"] !== "string" || item["reason"].trim() === "") {
        throw configError(
          "removal_needs_reason",
          `${where}.skills_remove: removing "${item["id"]}" needs a stated reason.`,
        );
      }
    }
  }
}

/** One route as a layer writes it: kind, model and effort, or a placeholder. */
function checkRouteSpec(spec: unknown, at: string): void {
  const blank = (value: unknown): boolean => typeof value !== "string" || value.trim() === "";
  // A route with all three left empty is a placeholder, as `bungo init`
  // writes it. It names nothing, so it routes nothing: the role is not
  // dispatched until a person fills it in.
  if (isPlaceholderRoute(spec)) return;
  if (!isRecord(spec) || blank(spec["kind"]) || blank(spec["model"]) || blank(spec["effort"])) {
    throw configError(
      "invalid_layer",
      `${at}: needs kind, model and effort. bungo does not fill any of them in.`,
    );
  }
  for (const key of Object.keys(spec)) {
    if (!["kind", "model", "effort", "permission_mode"].includes(key))
      throw configError("invalid_layer", `${at}: unknown key "${key}".`);
  }
  if (
    spec["permission_mode"] !== undefined &&
    (typeof spec["permission_mode"] !== "string" ||
      !["auto", "acceptEdits", "bypassPermissions"].includes(spec["permission_mode"]))
  ) {
    throw configError(
      "invalid_layer",
      `${at}: permission_mode must be "auto", "acceptEdits" or "bypassPermissions". bungo does not substitute another mode.`,
    );
  }
}

/** Parse and validate one layer file. Throws a config error on anything odd. */
export function parseLayer(raw: unknown, where: string): LayerRules {
  checkScope(raw, where, LAYER_KEYS);
  const layer = raw as Record<string, unknown>;
  if (layer["schema"] !== "bungo-layer/v1") {
    throw configError("invalid_layer", `${where}: schema must be "bungo-layer/v1".`);
  }
  if (
    typeof layer["layer"] !== "string" ||
    !(LAYER_KINDS as readonly string[]).includes(layer["layer"])
  ) {
    throw configError("invalid_layer", `${where}: layer must be one of ${LAYER_KINDS.join(", ")}.`);
  }
  if (typeof layer["id"] !== "string" || layer["id"] === "") {
    throw configError("invalid_layer", `${where}: id is required.`);
  }
  if (layer["layer"] === "invocation" && layer["skills_remove"] !== undefined) {
    throw configError("invocation_cannot_remove", `${where}: the --with flag can only add skills.`);
  }
  const hard = layer["hard_rules"];
  if (hard !== undefined) {
    if (!Array.isArray(hard))
      throw configError("invalid_layer", `${where}.hard_rules: expected a list.`);
    for (const rule of hard) {
      if (!isRecord(rule) || typeof rule["id"] !== "string" || typeof rule["text"] !== "string") {
        throw configError("invalid_layer", `${where}.hard_rules: each rule needs id and text.`);
      }
    }
  }
  const gates = layer["required_gates"];
  if (gates !== undefined) {
    if (!isRecord(gates))
      throw configError("invalid_layer", `${where}.required_gates: expected an object.`);
    for (const [stage, list] of Object.entries(gates)) {
      if (!isStage(stage))
        throw configError("unknown_stage", `${where}.required_gates: unknown stage "${stage}".`);
      if (!Array.isArray(list) || list.some((g) => typeof g !== "string" || g === "")) {
        throw configError(
          "invalid_layer",
          `${where}.required_gates.${stage}: expected a list of gate ids.`,
        );
      }
    }
  }
  const routing = layer["routing"];
  if (routing !== undefined) {
    if (!isRecord(routing))
      throw configError("invalid_layer", `${where}.routing: expected an object.`);
    for (const [key, spec] of Object.entries(routing)) {
      checkRouteKey(key, `${where}.routing`);
      checkRouteSpec(spec, `${where}.routing.${key}`);
    }
  }
  const scriptTypes = layer["script_types"];
  if (scriptTypes !== undefined) {
    if (!isRecord(scriptTypes))
      throw configError("invalid_layer", `${where}.script_types: expected an object.`);
    for (const [style, def] of Object.entries(scriptTypes)) {
      const at = `${where}.script_types.${style}`;
      if (style.trim() === "" || !isRecord(def))
        throw configError("invalid_layer", `${at}: expected an object for a style word.`);
      for (const key of Object.keys(def)) {
        if (
          ![
            ...SCRIPT_TYPE_ROLES,
            "vfx_techniques",
            "reference_images",
            "shot_book",
            "video_prompt",
          ].includes(key)
        )
          throw configError("invalid_layer", `${at}: unknown key "${key}".`);
      }
      for (const role of SCRIPT_TYPE_ROLES)
        if (def[role] !== undefined) checkRouteSpec(def[role], `${at}.${role}`);
      for (const key of ["vfx_techniques", "reference_images"] as const) {
        const list = def[key];
        if (
          list !== undefined &&
          (!Array.isArray(list) ||
            list.some((v) => typeof v !== "string" || v.trim() === "") ||
            new Set(list).size !== list.length)
        )
          throw configError("invalid_layer", `${at}.${key}: expected a list of words, each once.`);
      }
      const shotBook = def["shot_book"];
      if (shotBook !== undefined) {
        if (
          !isRecord(shotBook) ||
          Object.keys(shotBook).some((key) => key !== "lock_cards" && key !== "transition_kinds") ||
          typeof shotBook["lock_cards"] !== "string" ||
          shotBook["lock_cards"].trim() === ""
        )
          throw configError(
            "invalid_layer",
            `${at}.shot_book: needs lock_cards, a path inside the project, and optionally transition_kinds.`,
          );
        const kinds = shotBook["transition_kinds"];
        if (
          kinds !== undefined &&
          (!Array.isArray(kinds) ||
            kinds.some((v) => typeof v !== "string" || v.trim() === "") ||
            new Set(kinds).size !== kinds.length)
        )
          throw configError(
            "invalid_layer",
            `${at}.shot_book.transition_kinds: expected a list of words, each once.`,
          );
      }
      const mode = def["video_prompt"];
      if (
        mode !== undefined &&
        (!isRecord(mode) ||
          Object.keys(mode).some(
            (key) => !["label", "max_chars", "max_camera_chars", "camera_rounds"].includes(key),
          ) ||
          (mode["label"] !== undefined &&
            (typeof mode["label"] !== "string" ||
              mode["label"].trim() === "" ||
              /[\r\n]/.test(mode["label"]))) ||
          !wholeIn(mode["max_chars"], 1, Number.MAX_SAFE_INTEGER) ||
          !wholeIn(mode["max_camera_chars"], 1, Number.MAX_SAFE_INTEGER) ||
          !wholeIn(mode["camera_rounds"], 0, MAX_CAMERA_ROUNDS))
      )
        throw configError(
          "invalid_layer",
          `${at}.video_prompt: expected an object with an optional label (free text, one line), an optional max_chars and max_camera_chars (each a whole number of at least 1) and an optional camera_rounds (a whole number from 0 to ${MAX_CAMERA_ROUNDS}).`,
        );
    }
  }
  const videoPrompt = layer["video_prompt"];
  if (videoPrompt !== undefined) {
    const at = `${where}.video_prompt`;
    if (
      !isRecord(videoPrompt) ||
      Object.keys(videoPrompt).some(
        (key) => key !== "art_direction" && key !== "cards" && key !== "negatives",
      )
    )
      throw configError(
        "invalid_layer",
        `${at}: expected an object with art_direction (text), cards (a list) and negatives (a list of text), each optional.`,
      );
    const negatives = videoPrompt["negatives"];
    if (
      negatives !== undefined &&
      (!Array.isArray(negatives) || negatives.some((n) => typeof n !== "string" || n.trim() === ""))
    )
      throw configError("invalid_layer", `${at}.negatives: expected a list of text.`);
    const art = videoPrompt["art_direction"];
    if (art !== undefined && (typeof art !== "string" || art.trim() === ""))
      throw configError("invalid_layer", `${at}.art_direction: expected text.`);
    if (videoPrompt["cards"] !== undefined) {
      const problems = videoCardsProblems(videoPrompt["cards"], `${at}.cards`);
      if (problems.length > 0) throw configError("invalid_layer", `${problems.join("; ")}.`);
    }
  }
  const techniques = layer["techniques"];
  if (
    techniques !== undefined &&
    (!Array.isArray(techniques) ||
      techniques.some((t) => typeof t !== "string" || t.trim() === "") ||
      new Set(techniques).size !== techniques.length)
  )
    throw configError(
      "invalid_layer",
      `${where}.techniques: expected a list of skill ids, each once.`,
    );
  const loop = layer["review_loop"];
  if (loop !== undefined) {
    const rounds = isRecord(loop) ? loop["max_rounds"] : undefined;
    if (
      !isRecord(loop) ||
      Object.keys(loop).some((key) => key !== "max_rounds") ||
      typeof rounds !== "number" ||
      !Number.isInteger(rounds) ||
      rounds < 1
    ) {
      throw configError(
        "invalid_layer",
        `${where}.review_loop: needs max_rounds, a whole number of at least 1, and nothing else. bungo does not fill it in.`,
      );
    }
  }
  const fill = layer["fill"];
  if (fill !== undefined) {
    const whole = (value: unknown): boolean =>
      typeof value === "number" && Number.isInteger(value) && value >= 1;
    if (
      !isRecord(fill) ||
      Object.keys(fill).some((key) => key !== "max_attempts" && key !== "max_gaps") ||
      !whole(fill["max_attempts"]) ||
      !whole(fill["max_gaps"])
    ) {
      throw configError(
        "invalid_layer",
        `${where}.fill: needs max_attempts and max_gaps, each a whole number of at least 1, and nothing else. bungo does not fill either in.`,
      );
    }
  }
  const timeouts = layer["timeouts"];
  if (timeouts !== undefined) {
    const keys = isRecord(timeouts) ? Object.keys(timeouts) : [];
    if (
      !isRecord(timeouts) ||
      keys.length === 0 ||
      keys.some((key) => !(TIMEOUT_KEYS as readonly string[]).includes(key)) ||
      keys.some((key) => {
        const value = timeouts[key];
        return typeof value !== "number" || !Number.isInteger(value) || value < 1;
      })
    ) {
      throw configError(
        "invalid_layer",
        `${where}.timeouts: takes start_seconds and wait_seconds, either or both, each a whole number of seconds of at least 1, and nothing else.`,
      );
    }
  }
  const genres = layer["genres"];
  if (genres !== undefined) {
    if (!isRecord(genres))
      throw configError("invalid_layer", `${where}.genres: expected an object.`);
    for (const [id, def] of Object.entries(genres)) {
      const at = `${where}.genres.${id}`;
      if (!GENRE_ID.test(id))
        throw configError(
          "invalid_layer",
          `${at}: a genre id uses lowercase letters, digits and "-".`,
        );
      if (!isRecord(def)) throw configError("invalid_layer", `${at}: expected an object.`);
      for (const key of Object.keys(def)) {
        if (!["kind", "description", "skills", "modules"].includes(key))
          throw configError("invalid_layer", `${at}: unknown key "${key}".`);
      }
      for (const key of ["kind", "description"]) {
        if (def[key] !== undefined && (typeof def[key] !== "string" || def[key].trim() === ""))
          throw configError("invalid_layer", `${at}.${key}: expected some text.`);
      }
      checkSkillSet(def["skills"], at);
      checkModules(def["modules"], `${at}.modules`);
    }
  }
  if (layer["genre"] !== undefined && (typeof layer["genre"] !== "string" || layer["genre"] === ""))
    throw configError("invalid_layer", `${where}.genre: expected a genre id.`);
  checkModules(layer["modules"], `${where}.modules`);
  for (const key of ["topic", "material"]) {
    if (layer[key] !== undefined && layer["layer"] !== "story")
      throw configError(
        "invalid_layer",
        `${where}.${key}: only a story layer says what one piece is about and what it is written from.`,
      );
  }
  if (
    layer["topic"] !== undefined &&
    (typeof layer["topic"] !== "string" || layer["topic"].trim() === "")
  )
    throw configError("invalid_layer", `${where}.topic: expected some text.`);
  const material = layer["material"];
  if (material !== undefined) {
    if (!Array.isArray(material))
      throw configError("invalid_layer", `${where}.material: expected a list.`);
    for (const [i, item] of material.entries()) {
      const ok =
        isRecord(item) &&
        typeof item["path"] === "string" &&
        item["path"].trim() !== "" &&
        (item["kind"] === undefined || (typeof item["kind"] === "string" && item["kind"] !== "")) &&
        Object.keys(item).every((key) => key === "path" || key === "kind");
      if (!ok)
        throw configError(
          "invalid_layer",
          `${where}.material[${i}]: each entry is {path, kind?}, with the path relative to the project root.`,
        );
      if (item["kind"] === FETCHED_KIND)
        throw configError(
          "invalid_layer",
          `${where}.material[${i}]: kind "${FETCHED_KIND}" is for what bungo's own fill step fetched. Use another word for a file you attach.`,
        );
    }
  }
  const compounding = layer["compounding"];
  if (compounding !== undefined) {
    const count = isRecord(compounding) ? compounding["reactions_before_update"] : undefined;
    const offer = isRecord(compounding) ? compounding["offer_on_iterate"] : undefined;
    const propose = isRecord(compounding) ? compounding["propose_on_accept"] : undefined;
    if (
      !isRecord(compounding) ||
      Object.keys(compounding).length === 0 ||
      Object.keys(compounding).some(
        (key) =>
          key !== "reactions_before_update" &&
          key !== "offer_on_iterate" &&
          key !== "propose_on_accept",
      ) ||
      (count !== undefined &&
        (typeof count !== "number" || !Number.isInteger(count) || count < 1)) ||
      (offer !== undefined && typeof offer !== "boolean") ||
      (propose !== undefined && typeof propose !== "boolean")
    ) {
      throw configError(
        "invalid_layer",
        `${where}.compounding: holds reactions_before_update (a whole number of at least 1), offer_on_iterate (true or false) and propose_on_accept (true or false), each of them optional, at least one, and nothing else. bungo does not fill any of them in.`,
      );
    }
  }
  const stages = layer["stages"];
  if (stages !== undefined) {
    if (!isRecord(stages))
      throw configError("invalid_layer", `${where}.stages: expected an object.`);
    for (const [stage, stageRules] of Object.entries(stages)) {
      if (!isStage(stage))
        throw configError("unknown_stage", `${where}.stages: unknown stage "${stage}".`);
      checkScope(
        stageRules,
        `${where}.stages.${stage}`,
        new Set(["skills", "skills_remove", "roles"]),
      );
      const roles = (stageRules as Record<string, unknown>)["roles"];
      if (roles !== undefined) {
        if (!isRecord(roles))
          throw configError("invalid_layer", `${where}.stages.${stage}.roles: expected an object.`);
        for (const [role, roleRules] of Object.entries(roles)) {
          if (!isRole(role)) {
            throw configError(
              "unknown_role",
              `${where}.stages.${stage}.roles: unknown role "${role}".`,
            );
          }
          roleDef(stage, role);
          if (
            layer["layer"] === "invocation" &&
            isRecord(roleRules) &&
            roleRules["skills_remove"] !== undefined
          ) {
            throw configError(
              "invocation_cannot_remove",
              `${where}: the --with flag can only add skills.`,
            );
          }
          checkScope(
            roleRules,
            `${where}.stages.${stage}.roles.${role}`,
            new Set(["skills", "skills_remove"]),
          );
        }
      }
    }
  }
  return raw as LayerRules;
}

/** True for a route a person has not filled in yet: kind, model and effort all empty. */
export function isPlaceholderRoute(spec: unknown): boolean {
  return (
    isRecord(spec) &&
    Object.keys(spec).length === 3 &&
    ["kind", "model", "effort"].every((field) => spec[field] === "")
  );
}

function checkRouteKey(key: string, where: string): void {
  const parts = key.split(".");
  if (parts.length === 1 && isRole(key)) return;
  const [stage, role] = parts;
  if (parts.length === 2 && stage === FEEL_SCOPE) {
    if (role === FEEL_ROLE || role === REFRAME_ROLE) return;
    throw configError(
      "unknown_role",
      `${where}: "${FEEL_SCOPE}" has two roles, "${FEEL_ROLE}" and "${REFRAME_ROLE}"; "${key}" is not a route.`,
    );
  }
  if (parts.length === 2 && stage === SETUP_SCOPE && role !== undefined && isRole(role)) {
    if (setupRoles().includes(role)) return;
    throw configError(
      "unknown_role",
      `${where}: project setup has no role "${role}". Roles: ${setupRoles().join(", ")}.`,
    );
  }
  if (
    parts.length === 2 &&
    stage !== undefined &&
    role !== undefined &&
    isStage(stage) &&
    isRole(role)
  ) {
    roleDef(stage, role);
    return;
  }
  throw configError(
    "unknown_role",
    `${where}: "${key}" is not "<role>", "<stage>.<role>", "${SETUP_SCOPE}.<role>", "${FEEL_SCOPE}.${FEEL_ROLE}" or "${FEEL_SCOPE}.${REFRAME_ROLE}".`,
  );
}

/**
 * The route for project setup work. Setup belongs to the project, not to a
 * story, so only the shared layer is read: "setup.<role>", else "<role>".
 * Undefined when the project configured neither; there is no fallback.
 */
export function setupRoute(shared: LayerRules, role: RoleId): RouteSpec | undefined {
  return setupRouteChoice(shared, role)?.route;
}

/**
 * The routes a setup role falls back to, in order, when the shared layer
 * routes neither `setup.<role>` nor a bare `<role>`. The reviewer takes the
 * copy stage's: a project that reviews its copy has said who reviews (D-23).
 * The writer takes the setup reviewer's, so that principles are proposed with
 * no route of their own (D-109); never `copy.writer`. Each is a key of the
 * project's own routing, never a model.
 */
export const SETUP_ROUTE_FALLBACK: Readonly<Partial<Record<RoleId, readonly string[]>>> = {
  reviewer: ["copy.reviewer"],
  writer: [`${SETUP_SCOPE}.reviewer`, "reviewer", "copy.reviewer"],
};

/**
 * A setup role's route and the key of the shared layer's `routing` it came
 * from: `setup.<role>` first, then `<role>`, then the role's fallbacks, if
 * it has any. A placeholder is skipped. Undefined when none is set.
 */
export function setupRouteChoice(
  shared: LayerRules,
  role: RoleId,
): { route: RouteSpec; key: string } | undefined {
  const keys = [`${SETUP_SCOPE}.${role}`, role, ...(SETUP_ROUTE_FALLBACK[role] ?? [])];
  for (const key of keys) {
    const spec = shared.routing?.[key];
    if (spec === undefined || isPlaceholderRoute(spec)) continue;
    return {
      route: {
        kind: spec.kind,
        model: spec.model,
        effort: spec.effort,
        ...(spec.permission_mode !== undefined ? { permission_mode: spec.permission_mode } : {}),
      },
      key,
    };
  }
  return undefined;
}

/**
 * The project's review-round cap: the latest layer that sets one wins.
 * Undefined when no layer does; there is no fallback.
 */
export function reviewLoopCap(
  layers: readonly LayerRules[],
): { max_rounds: number; from: Provenance } | undefined {
  let cap: { max_rounds: number; from: Provenance } | undefined;
  for (const layer of layers) {
    if (layer.review_loop === undefined) continue;
    cap = {
      max_rounds: layer.review_loop.max_rounds,
      from: { layer: layer.layer, layer_id: layer.id, scope: "review_loop" },
    };
  }
  return cap;
}

/**
 * What the fill step may spend: the latest layer that sets it wins.
 * Undefined when no layer does; there is no fallback.
 */
export function fillCaps(
  layers: readonly LayerRules[],
): { max_attempts: number; max_gaps: number; from: Provenance } | undefined {
  let caps: { max_attempts: number; max_gaps: number; from: Provenance } | undefined;
  for (const layer of layers) {
    if (layer.fill === undefined) continue;
    caps = {
      max_attempts: layer.fill.max_attempts,
      max_gaps: layer.fill.max_gaps,
      from: { layer: layer.layer, layer_id: layer.id, scope: "fill" },
    };
  }
  return caps;
}

/**
 * The agent timeouts the rules layers set: for each key, the latest layer
 * that sets it wins. A key no layer sets is absent; the host then falls back
 * to the machine's config and its built-in default (D-60).
 */
export function agentTimeouts(layers: readonly LayerRules[]): {
  start_seconds?: { value: number; from: Provenance };
  wait_seconds?: { value: number; from: Provenance };
} {
  const out: {
    start_seconds?: { value: number; from: Provenance };
    wait_seconds?: { value: number; from: Provenance };
  } = {};
  for (const layer of layers) {
    for (const key of TIMEOUT_KEYS) {
      const value = layer.timeouts?.[key];
      if (value === undefined) continue;
      out[key] = { value, from: { layer: layer.layer, layer_id: layer.id, scope: "timeouts" } };
    }
  }
  return out;
}

export interface ResolvedGenre {
  id: string;
  kind?: string;
  description?: string;
  skills: SkillSet;
  modules: Partial<ModuleSwitches>;
  /** The layer that declares the genre. */
  from: Provenance;
  /** The layer that says this genre applies. */
  chosen_by: Provenance;
}

/**
 * The genre that applies: the one named by the latest layer that names one,
 * as the latest layer that declares it describes it. Null when no layer
 * names a genre. A named genre that no layer declares is a config error:
 * bungo has no genre list of its own to look it up in.
 */
export function resolveGenre(layers: readonly LayerRules[]): ResolvedGenre | null {
  let chosen: { id: string; by: Provenance } | undefined;
  for (const layer of layers) {
    if (layer.genre !== undefined)
      chosen = {
        id: layer.genre,
        by: { layer: layer.layer, layer_id: layer.id, scope: "genre" },
      };
  }
  if (!chosen) return null;
  let found: { def: GenreDef; from: Provenance } | undefined;
  for (const layer of layers) {
    const def = layer.genres?.[chosen.id];
    if (def)
      found = {
        def,
        from: { layer: layer.layer, layer_id: layer.id, scope: `genres.${chosen.id}` },
      };
  }
  if (!found) {
    const declared = [...new Set(layers.flatMap((l) => Object.keys(l.genres ?? {})))];
    throw configError(
      "unknown_genre",
      `${chosen.by.layer}:${chosen.by.layer_id} names genre "${chosen.id}", which no rules layer declares under "genres". Declared: ${declared.join(", ") || "none"}.`,
    );
  }
  return {
    id: chosen.id,
    ...(found.def.kind !== undefined ? { kind: found.def.kind } : {}),
    ...(found.def.description !== undefined ? { description: found.def.description } : {}),
    skills: found.def.skills ?? {},
    modules: found.def.modules ?? {},
    from: found.from,
    chosen_by: chosen.by,
  };
}

export interface ResolvedModules {
  switches: ModuleSwitches;
  /** Where each switch was last set; "off by default" when no layer set it. */
  from: Record<ModuleId, string>;
}

/**
 * Which optional modules run. Every module is off unless a layer switches
 * it. The project's layers apply first (shared, brand, series), then the
 * genre, then the story's own layer and the invocation: the more specific
 * setting wins, so a genre can rule a module out for everything written in
 * it and one story can still say otherwise.
 */
export function resolveModules(
  layers: readonly LayerRules[],
  genre: ResolvedGenre | null = resolveGenre(layers),
): ResolvedModules {
  const switches = modulesOff();
  const from = Object.fromEntries(MODULES.map((m) => [m, "off by default"])) as Record<
    ModuleId,
    string
  >;
  const apply = (set: Partial<ModuleSwitches> | undefined, source: string): void => {
    for (const id of MODULES) {
      const value = set?.[id];
      if (value === undefined) continue;
      switches[id] = value;
      from[id] = source;
    }
  };
  const specific = (layer: LayerRules): boolean =>
    layer.layer === "story" || layer.layer === "invocation";
  for (const layer of layers.filter((l) => !specific(l)))
    apply(layer.modules, `${layer.layer}:${layer.id}`);
  if (genre) apply(genre.modules, `genre ${genre.id}`);
  for (const layer of layers.filter(specific)) apply(layer.modules, `${layer.layer}:${layer.id}`);
  return { switches, from };
}

/** What the story's own layer says the piece is about and is written from. */
export function storyBrief(layers: readonly LayerRules[]): {
  topic: string | null;
  material: MaterialRef[];
} {
  const story = layers.find((l) => l.layer === "story");
  return { topic: story?.topic ?? null, material: story?.material ?? [] };
}

/**
 * How many reactions make a principles update due: the latest layer that
 * sets it wins. Undefined when no layer does; there is no fallback.
 */
export function compoundingThreshold(layers: readonly LayerRules[]): number | undefined {
  let threshold: number | undefined;
  for (const layer of layers) {
    const count = layer.compounding?.reactions_before_update;
    if (count !== undefined) threshold = count;
  }
  return threshold;
}

/**
 * Whether principle convergence is offered after the steps that add the
 * person's words (`feel`, `direction --decided-by person`): on unless the
 * latest layer that says so switches it off (D-59). Switching it off keeps
 * the count and the manual command.
 */
export function offerOnIterate(layers: readonly LayerRules[]): boolean {
  let offer = true;
  for (const layer of layers) {
    const value = layer.compounding?.offer_on_iterate;
    if (value !== undefined) offer = value;
  }
  return offer;
}

/**
 * Whether accepting a piece drafts a principles proposal from the person's
 * pending words and has it reviewed (D-107): on unless the latest layer that
 * says so switches it off. A project that switched the offer off
 * (`offer_on_iterate: false`) and says nothing of this one has it off too.
 */
export function proposeOnAccept(layers: readonly LayerRules[]): boolean {
  let propose: boolean | undefined;
  for (const layer of layers) {
    const value = layer.compounding?.propose_on_accept;
    if (value !== undefined) propose = value;
  }
  return propose ?? offerOnIterate(layers);
}

function checkOrder(layers: readonly LayerRules[]): void {
  let last = -1;
  for (const layer of layers) {
    const at = LAYER_KINDS.indexOf(layer.layer);
    if (at <= last) {
      throw configError(
        "layer_order",
        `Layers must be given once each, in the order ${LAYER_KINDS.join(" -> ")}; got "${layer.layer}" out of order.`,
      );
    }
    last = at;
  }
}

/**
 * The pairing for one style word, resolved over the layers (D-45): a later
 * layer's route for a role replaces an earlier one, the technique and
 * reference-image lists are unions in layer order, and a placeholder route
 * routes nothing. Null when no layer names the style.
 */
export function resolveScriptType(
  layers: readonly LayerRules[],
  style: string,
): ResolvedScriptType | null {
  let found = false;
  const routes: Partial<Record<ScriptTypeRole, RouteSpec & { from: Provenance }>> = {};
  const techniques: string[] = [];
  const images: string[] = [];
  let shotBook: { lock_cards: string; transition_kinds: string[] } | undefined;
  let videoPrompt: ResolvedScriptType["video_prompt"];
  for (const layer of layers) {
    const def = layer.script_types?.[style];
    if (def === undefined) continue;
    found = true;
    for (const role of SCRIPT_TYPE_ROLES) {
      const spec = def[role];
      if (spec === undefined || isPlaceholderRoute(spec)) continue;
      routes[role] = {
        kind: spec.kind,
        model: spec.model,
        effort: spec.effort,
        ...(spec.permission_mode !== undefined ? { permission_mode: spec.permission_mode } : {}),
        from: { layer: layer.layer, layer_id: layer.id, scope: `script_types.${style}.${role}` },
      };
    }
    for (const technique of def.vfx_techniques ?? [])
      if (!techniques.includes(technique)) techniques.push(technique);
    for (const image of def.reference_images ?? []) if (!images.includes(image)) images.push(image);
    if (def.shot_book !== undefined) {
      // A later layer's lock-cards path replaces an earlier one; the
      // transition kinds are a union in layer order (D-50).
      const kinds = shotBook?.transition_kinds ?? [];
      for (const kind of def.shot_book.transition_kinds ?? [])
        if (!kinds.includes(kind)) kinds.push(kind);
      shotBook = { lock_cards: def.shot_book.lock_cards, transition_kinds: kinds };
    }
    if (def.video_prompt !== undefined)
      // A later layer's label replaces an earlier one; one without a label keeps it (D-67).
      // Each number likewise (D-71, D-73).
      videoPrompt = {
        label: def.video_prompt.label ?? videoPrompt?.label ?? null,
        ...Object.fromEntries(
          (["max_chars", "max_camera_chars", "camera_rounds"] as const).flatMap((key) => {
            const value = def.video_prompt?.[key] ?? videoPrompt?.[key];
            return value !== undefined ? [[key, value]] : [];
          }),
        ),
      };
  }
  if (!found) return null;
  const plain = (route: (RouteSpec & { from: Provenance }) | undefined) =>
    route === undefined
      ? null
      : {
          kind: route.kind,
          model: route.model,
          effort: route.effort,
          permission_mode: route.permission_mode ?? null,
        };
  return {
    style,
    ...routes,
    vfx_techniques: techniques,
    reference_images: images,
    ...(shotBook ? { shot_book: shotBook } : {}),
    ...(videoPrompt ? { video_prompt: videoPrompt } : {}),
    digest: digestJson({
      style,
      writer: plain(routes.writer),
      cinematographer: plain(routes.cinematographer),
      reviewer: plain(routes.reviewer),
      vfx_techniques: techniques,
      reference_images: images,
      // Only when configured, so a pairing without a shot book digests
      // exactly as it did before D-50 (D-55).
      ...(shotBook ? { shot_book: shotBook } : {}),
      // Likewise only when configured (D-67); max_chars and
      // max_camera_chars are warning thresholds for the assembled prompt,
      // and camera_rounds a number of extra passes, never part of what a
      // role is routed to write (D-71, D-73).
      ...(videoPrompt ? { video_prompt: { label: videoPrompt.label } } : {}),
    }),
  };
}

/**
 * The video prompt slots over a story's layers (D-67): the latest layer's
 * art direction wins; cards are a union by id in layer order, a later
 * layer's card with the same id replacing the earlier one in its place.
 */
export function resolveVideoPromptSlots(layers: readonly LayerRules[]): ResolvedVideoPromptSlots {
  let art: ResolvedVideoPromptSlots["art_direction"] = null;
  const cards: ResolvedVideoPromptSlots["cards"] = [];
  const negatives: ResolvedVideoPromptSlots["negatives"] = [];
  for (const layer of layers) {
    const slots = layer.video_prompt;
    if (slots === undefined) continue;
    if (slots.art_direction !== undefined)
      art = {
        text: slots.art_direction,
        from: { layer: layer.layer, layer_id: layer.id, scope: "video_prompt.art_direction" },
      };
    for (const card of slots.cards ?? []) {
      const held = {
        ...cardOf(card),
        from: { layer: layer.layer, layer_id: layer.id, scope: `video_prompt.cards.${card.id}` },
      };
      const at = cards.findIndex((c) => c.id === card.id);
      if (at === -1) cards.push(held);
      else cards[at] = held;
    }
    for (const [k, text] of (slots.negatives ?? []).entries())
      if (!negatives.some((n) => n.text.trim() === text.trim()))
        negatives.push({
          text,
          from: { layer: layer.layer, layer_id: layer.id, scope: `video_prompt.negatives[${k}]` },
        });
  }
  return { art_direction: art, cards, negatives };
}

export function composeRules(
  layers: readonly LayerRules[],
  stage: StageId,
  role: RoleId,
  locked: Readonly<Record<string, LockedSkillInfo>> = {},
): Composition {
  roleDef(stage, role);
  return { stage, role, ...composeScoped(layers, locked, { stage, role }) };
}

/** What is composed for the role that reads a person's reaction to a round. */
export type FeelComposition = Omit<Composition, "stage" | "added_gates">;

/**
 * Composition for the extractor of `bungo feel`. It belongs to no stage, so
 * only what the layers and the genre say for every role applies to it, and
 * it writes no copy: of those skills it is given the ones on the persona
 * axis, which say how to talk to the person. Its route is "extractor" or
 * "feel.extractor"; there is no fallback.
 */
export function composeFeel(
  layers: readonly LayerRules[],
  locked: Readonly<Record<string, LockedSkillInfo>> = {},
): FeelComposition {
  const { added_gates: _unused, ...composed } = composeScoped(layers, locked, {
    stage: null,
    role: FEEL_ROLE,
    keep: (axis) => axis === "persona",
  });
  return { role: FEEL_ROLE, ...composed };
}

/** The keys the reframer's route is looked up by, in order: its own, then the extractor's. */
export const REFRAME_ROUTE_KEYS = [
  `${FEEL_SCOPE}.${REFRAME_ROLE}`,
  REFRAME_ROLE,
  `${FEEL_SCOPE}.${FEEL_ROLE}`,
  FEEL_ROLE,
] as const;

/** The routing key a role's route came from, as composition reads the layers: the last one set wins. */
function routeKeyOf(layers: readonly LayerRules[], role: RoleId): string | undefined {
  let found: string | undefined;
  for (const layer of layers)
    for (const key of [role, `${FEEL_SCOPE}.${role}`]) {
      const spec = layer.routing?.[key];
      if (spec !== undefined && !isPlaceholderRoute(spec)) found = key;
    }
  return found;
}

/**
 * Composition for the reframer of `bungo reframe` and `bungo feel`. Like the
 * extractor it belongs to no stage, writes no copy and is given only the
 * persona skills. Its route is its own ("feel.reframer" or "reframer"); on
 * demand (`bungo reframe`), a project that routes neither has it read by the
 * extractor's route ("feel.extractor" or "extractor"), and `route_key` says
 * which key it was. With `fallback: false` (the run after `bungo feel`) only
 * its own route counts.
 * With none of them set it has no route and is not dispatched (rule 9).
 */
export function composeReframer(
  layers: readonly LayerRules[],
  locked: Readonly<Record<string, LockedSkillInfo>> = {},
  options: { fallback?: boolean } = {},
): FeelComposition & { route_key?: string } {
  const { added_gates: _unused, ...own } = composeScoped(layers, locked, {
    stage: null,
    role: REFRAME_ROLE,
    keep: (axis) => axis === "persona",
  });
  if (own.route) return { role: REFRAME_ROLE, ...own, route_key: routeKeyOf(layers, REFRAME_ROLE) };
  // The run after `bungo feel` is the project's opt-in: only its own route
  // starts it. The extractor's route serves `bungo reframe`, asked for on demand.
  if (options.fallback === false) return { role: REFRAME_ROLE, ...own };
  const extractor = composeFeel(layers, locked);
  if (extractor.route) {
    const { route_placeholder: _none, ...rest } = own;
    return {
      role: REFRAME_ROLE,
      ...rest,
      route: extractor.route,
      route_key: routeKeyOf(layers, FEEL_ROLE),
    };
  }
  return {
    role: REFRAME_ROLE,
    ...own,
    ...(own.route_placeholder === undefined && extractor.route_placeholder !== undefined
      ? { route_placeholder: extractor.route_placeholder }
      : {}),
  };
}

function composeScoped(
  layers: readonly LayerRules[],
  locked: Readonly<Record<string, LockedSkillInfo>>,
  target: { stage: StageId | null; role: RoleId; keep?: (axis: Axis) => boolean },
): Omit<Composition, "stage" | "role"> {
  const { stage, role } = target;
  const scope = stage ?? FEEL_SCOPE;
  checkOrder(layers);
  const genre = resolveGenre(layers);

  const skills = new Map<string, ComposedSkill>();
  const removed: AppliedRemoval[] = [];
  const hardRules = new Map<string, HardRule & { from: Provenance }>();
  const addedGates: string[] = [];
  let route: (RouteSpec & { from: Provenance }) | undefined;
  let placeholder: string | undefined;

  const applyScope = (scope: ScopeRules | undefined, from: Provenance): void => {
    if (!scope) return;
    for (const axis of AXES) {
      for (const ref of scope.skills?.[axis] ?? []) {
        const id = refId(ref);
        const pinned = typeof ref === "string" ? undefined : ref.digest;
        const lockInfo = locked[id];
        if (lockInfo && lockInfo.axis !== axis) {
          throw configError(
            "skill_axis_conflict",
            `Skill "${id}" is listed under "${axis}" in ${from.layer}:${from.layer_id} but the lock says "${lockInfo.axis}".`,
          );
        }
        if (lockInfo && pinned !== undefined && pinned !== lockInfo.tree_sha256) {
          throw configError(
            "skill_digest_conflict",
            `Skill "${id}" is pinned to ${pinned} in ${from.layer}:${from.layer_id} but the lock has ${lockInfo.tree_sha256}.`,
          );
        }
        const existing = skills.get(id);
        if (!existing) {
          skills.set(id, {
            id,
            axis,
            ...(pinned !== undefined ? { pinned } : {}),
            provenance: [from],
          });
          continue;
        }
        if (existing.axis !== axis) {
          throw configError(
            "skill_axis_conflict",
            `Skill "${id}" is listed under both "${existing.axis}" and "${axis}".`,
          );
        }
        if (pinned !== undefined && existing.pinned !== undefined && existing.pinned !== pinned) {
          throw configError(
            "skill_digest_conflict",
            `Skill "${id}" appears with two digests (${existing.pinned} and ${pinned}). bungo does not pick one.`,
          );
        }
        if (pinned !== undefined) existing.pinned = pinned;
        existing.provenance.push(from);
      }
    }
    for (const removal of scope.skills_remove ?? []) {
      const lockInfo = locked[removal.id];
      if (lockInfo && !lockInfo.removable) {
        throw configError(
          "skill_not_removable",
          `Skill "${removal.id}" is marked not removable; ${from.layer}:${from.layer_id} cannot remove it.`,
        );
      }
      const applied = skills.delete(removal.id);
      removed.push({ id: removal.id, reason: removal.reason, by: from, applied });
    }
  };

  for (const layer of layers) {
    const base: Provenance = { layer: layer.layer, layer_id: layer.id, scope: "base" };
    applyScope(layer, base);
    // A genre's skills join where the genre is declared, so a later layer can
    // still remove one with a stated reason.
    if (genre && genre.from.layer === layer.layer && genre.from.layer_id === layer.id)
      applyScope({ skills: genre.skills }, genre.from);
    if (stage !== null) {
      const stageRules = layer.stages?.[stage];
      applyScope(stageRules, { ...base, scope: `stages.${stage}` });
      applyScope(stageRules?.roles?.[role], { ...base, scope: `stages.${stage}.roles.${role}` });
    }

    for (const rule of layer.hard_rules ?? []) {
      const existing = hardRules.get(rule.id);
      if (existing && existing.text !== rule.text) {
        throw configError(
          "hard_rule_conflict",
          `Hard rule "${rule.id}" is defined twice with different text (${existing.from.layer}:${existing.from.layer_id} and ${layer.layer}:${layer.id}). Hard rules can be added, not replaced.`,
        );
      }
      if (!existing) hardRules.set(rule.id, { ...rule, from: base });
    }
    for (const gate of stage !== null ? (layer.required_gates?.[stage] ?? []) : []) {
      if (gate === CORE_GATE_INDEPENDENT_REVIEW) continue;
      if (!addedGates.includes(gate)) addedGates.push(gate);
    }
    for (const key of [role, `${scope}.${role}`]) {
      const spec = layer.routing?.[key];
      if (spec === undefined) continue;
      if (isPlaceholderRoute(spec)) {
        placeholder = `"${key}" in ${layer.layer}:${layer.id}`;
        continue;
      }
      placeholder = undefined;
      route = {
        kind: spec.kind,
        model: spec.model,
        effort: spec.effort,
        ...(spec.permission_mode !== undefined ? { permission_mode: spec.permission_mode } : {}),
        from: { ...base, scope: "routing" },
      };
    }
  }

  const keep = target.keep;
  const composed = [...skills.values()].filter((s) => keep === undefined || keep(s.axis));
  const sha256 = digestJson({
    skills: composed.map((s) => ({
      id: s.id,
      axis: s.axis,
      digest: locked[s.id]?.tree_sha256 ?? s.pinned ?? null,
    })),
    hard_rules: [...hardRules.values()].map((r) => ({ id: r.id, text: r.text })),
    added_gates: addedGates,
  });
  return {
    skills: composed,
    removed,
    hard_rules: [...hardRules.values()],
    added_gates: addedGates,
    ...(route ? { route } : {}),
    ...(!route && placeholder !== undefined ? { route_placeholder: placeholder } : {}),
    sha256,
  };
}

/**
 * The technique principles a story's layers offer, outside in, each once,
 * with every layer that lists it. Nothing here composes them.
 */
export function offeredTechniques(
  layers: readonly LayerRules[],
): { skill: string; offered_by: string[] }[] {
  const out = new Map<string, string[]>();
  for (const layer of layers)
    for (const skill of layer.techniques ?? [])
      out.set(skill, [...(out.get(skill) ?? []), `${layer.layer}:${layer.id}`]);
  return [...out.entries()].map(([skill, offered_by]) => ({ skill, offered_by }));
}

/**
 * The layer a person's pick of technique principles becomes for the write
 * and review steps of a draft round: it adds the picked skills on the
 * principles axis for the writer and the reviewer of the copy stage, and
 * nothing else. The brief, fill and re-check steps are not given it.
 */
export function techniqueLayer(choiceId: string, skills: readonly string[]): LayerRules {
  return {
    schema: "bungo-layer/v1",
    layer: "invocation",
    id: `technique-pick:${choiceId}`,
    stages: {
      copy: {
        roles: {
          writer: { skills: { principles: [...skills] } },
          reviewer: { skills: { principles: [...skills] } },
        },
      },
    },
  };
}

/** Human gates configuration added to a stage, across all layers. */
export function addedGatesFor(layers: readonly LayerRules[], stage: StageId): string[] {
  const out: string[] = [];
  for (const layer of layers) {
    for (const gate of layer.required_gates?.[stage] ?? []) {
      if (gate !== CORE_GATE_INDEPENDENT_REVIEW && !out.includes(gate)) out.push(gate);
    }
  }
  return out;
}

/** Turn `--with axis=id` flags into the invocation layer. */
export function invocationLayer(
  flags: readonly string[],
  stage: StageId,
  role: RoleId,
): LayerRules | null {
  if (flags.length === 0) return null;
  const skills: SkillSet = {};
  for (const flag of flags) {
    const at = flag.indexOf("=");
    const axis = at === -1 ? "" : flag.slice(0, at);
    const id = at === -1 ? "" : flag.slice(at + 1);
    if (!(AXES as readonly string[]).includes(axis) || id === "") {
      throw configError(
        "invalid_with",
        `--with expects <axis>=<skill id> with axis one of ${AXES.join(", ")}; got "${flag}".`,
      );
    }
    (skills[axis as Axis] ??= []).push(id);
  }
  return {
    schema: "bungo-layer/v1",
    layer: "invocation",
    id: "cli",
    stages: { [stage]: { roles: { [role]: { skills } } } },
  };
}
