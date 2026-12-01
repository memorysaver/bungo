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
 */
import { configError } from "./errors.ts";
import { digestJson } from "./digest.ts";
import {
  AXES,
  type Axis,
  CORE_GATE_INDEPENDENT_REVIEW,
  isRole,
  isStage,
  type RoleId,
  roleDef,
  type StageId,
} from "./model.ts";
import { SETUP_SCOPE, setupRoles } from "./setup.ts";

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
}

export const LAYER_KINDS = ["shared", "brand", "series", "story", "invocation"] as const;
export type LayerKind = (typeof LAYER_KINDS)[number];

export interface StageRules extends ScopeRules {
  roles?: Partial<Record<RoleId, ScopeRules>>;
}

export interface LayerRules extends ScopeRules {
  schema: "bungo-layer/v1";
  layer: LayerKind;
  id: string;
  hard_rules?: HardRule[];
  /** Extra human gates per stage. Additive only. */
  required_gates?: Partial<Record<StageId, string[]>>;
  /**
   * Agent route per role, keyed "<stage>.<role>" or "<role>"; "setup.<role>"
   * for project setup work. This is the only place a model is ever named:
   * bungo has no default route, and a role without one is not dispatched.
   */
  routing?: Record<string, RouteSpec>;
  /**
   * How many failed review rounds send work back before it goes to a person.
   * Like routing, this is the project's to set: bungo has no number of its
   * own, and a review is not dispatched while no layer sets one.
   */
  review_loop?: ReviewLoopRules;
  stages?: Partial<Record<StageId, StageRules>>;
}

export interface ReviewLoopRules {
  max_rounds: number;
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
  "review_loop",
  "stages",
]);

/** Keys that would weaken a gate or a hard rule. They are rejected by name. */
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
  const skills = raw["skills"];
  if (skills !== undefined) {
    if (!isRecord(skills))
      throw configError("invalid_layer", `${where}.skills: expected an object.`);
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
      const blank = (value: unknown): boolean => typeof value !== "string" || value.trim() === "";
      if (!isRecord(spec) || blank(spec["kind"]) || blank(spec["model"]) || blank(spec["effort"])) {
        throw configError(
          "invalid_layer",
          `${where}.routing.${key}: needs kind, model and effort. bungo does not fill any of them in.`,
        );
      }
    }
  }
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

function checkRouteKey(key: string, where: string): void {
  const parts = key.split(".");
  if (parts.length === 1 && isRole(key)) return;
  const [stage, role] = parts;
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
    `${where}: "${key}" is not "<role>", "<stage>.<role>" or "${SETUP_SCOPE}.<role>".`,
  );
}

/**
 * The route for project setup work. Setup belongs to the project, not to a
 * story, so only the shared layer is read: "setup.<role>", else "<role>".
 * Undefined when the project configured neither; there is no fallback.
 */
export function setupRoute(shared: LayerRules, role: RoleId): RouteSpec | undefined {
  const spec = shared.routing?.[`${SETUP_SCOPE}.${role}`] ?? shared.routing?.[role];
  return spec ? { kind: spec.kind, model: spec.model, effort: spec.effort } : undefined;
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

export function composeRules(
  layers: readonly LayerRules[],
  stage: StageId,
  role: RoleId,
  locked: Readonly<Record<string, LockedSkillInfo>> = {},
): Composition {
  roleDef(stage, role);
  checkOrder(layers);

  const skills = new Map<string, ComposedSkill>();
  const removed: AppliedRemoval[] = [];
  const hardRules = new Map<string, HardRule & { from: Provenance }>();
  const addedGates: string[] = [];
  let route: (RouteSpec & { from: Provenance }) | undefined;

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
    const stageRules = layer.stages?.[stage];
    applyScope(stageRules, { ...base, scope: `stages.${stage}` });
    applyScope(stageRules?.roles?.[role], { ...base, scope: `stages.${stage}.roles.${role}` });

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
    for (const gate of layer.required_gates?.[stage] ?? []) {
      if (gate === CORE_GATE_INDEPENDENT_REVIEW) continue;
      if (!addedGates.includes(gate)) addedGates.push(gate);
    }
    const spec = layer.routing?.[`${stage}.${role}`] ?? layer.routing?.[role];
    if (spec)
      route = {
        kind: spec.kind,
        model: spec.model,
        effort: spec.effort,
        from: { ...base, scope: "routing" },
      };
  }

  const composed = [...skills.values()];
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
    stage,
    role,
    skills: composed,
    removed,
    hard_rules: [...hardRules.values()],
    added_gates: addedGates,
    ...(route ? { route } : {}),
    sha256,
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
