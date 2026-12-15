/**
 * Where things live in a project that uses bungo, and how the host reads and
 * writes them. Only the host writes the ledger, the lock and the setup files.
 *
 *   story-rules/     active rules: layers, skill sources, skills lock, setup
 *   story-ledger/    the single source of state (stories/, and workflows/: the
 *                    process a series or the project went through, D-63)
 *   story-roadmap/   plans, outputs and per-run evidence
 *   .bungo/          host config and run states (runtime)
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { type LayerRules, parseLayer } from "../core/compose.ts";
import { conflict, configError } from "../core/errors.ts";
import { parseLock, type SkillsLock } from "../core/lock.ts";
import type { LedgerRecord, Story } from "../core/next.ts";
import {
  currentRecord,
  parseWorkflow,
  type WorkflowRecord,
  type WorkflowScope,
} from "../core/workflow.ts";
import { exists, readJson, readJsonIfExists, writeJson } from "./fsio.ts";

export const RULES_DIR = "story-rules";
export const LEDGER_DIR = "story-ledger";
export const ROADMAP_DIR = "story-roadmap";
export const STATE_DIR = ".bungo";

export interface HcConfig {
  executable: string;
  args?: string[];
  /** Extra labels put on every terminal bungo starts, next to its own `bungo_*` labels. */
  labels?: Record<string, string>;
  /** How long an agent may take to show that it started, before the run is failed. */
  start_timeout_seconds?: number;
  /** How long `bungo draft` waits for one step before it stops waiting. The run keeps going. */
  wait_timeout_seconds?: number;
  /** How often the host looks at a terminal while it waits. */
  poll_seconds?: number;
  /** Leave a draft step's terminal open after its result was collected. */
  keep_terminals?: boolean;
}

export interface BungoConfig {
  hc?: HcConfig;
  /** Where isolated run dirs are created. Defaults to a folder under the system temp dir. */
  runs_root?: string;
  /** "strict" refuses to run where an agent would discover instructions on its own. */
  isolation?: "strict" | "warn";
}

export interface Project {
  root: string;
  rules: string;
  ledger: string;
  roadmap: string;
  state: string;
  lockFile: string;
  sourcesFile: string;
  setupDir: string;
  config: BungoConfig;
}

/** Find the project by walking up from `start` until a story-rules/ folder is found. */
export function openProject(start: string): Project {
  let dir = path.resolve(start);
  for (;;) {
    if (exists(path.join(dir, RULES_DIR))) break;
    const parent = path.dirname(dir);
    if (parent === dir) {
      throw configError(
        "no_project",
        `No ${RULES_DIR}/ folder found in ${start} or any parent. Use --project <dir>.`,
      );
    }
    dir = parent;
  }
  const state = path.join(dir, STATE_DIR);
  const config = (readJsonIfExists(path.join(state, "config.json")) ?? {}) as BungoConfig;
  checkConfig(config);
  const rules = path.join(dir, RULES_DIR);
  return {
    root: dir,
    rules,
    ledger: path.join(dir, LEDGER_DIR),
    roadmap: path.join(dir, ROADMAP_DIR),
    state,
    lockFile: path.join(rules, "skills-lock.json"),
    sourcesFile: path.join(rules, "skill-sources.json"),
    setupDir: path.join(rules, "setup"),
    config,
  };
}

const LABEL_KEY = /^[a-z][a-z0-9_-]{0,31}$/;

function checkConfig(config: BungoConfig): void {
  const where = `${STATE_DIR}/config.json`;
  const labels: unknown = config.hc?.labels;
  if (labels !== undefined) {
    if (labels === null || typeof labels !== "object" || Array.isArray(labels))
      throw configError("invalid_config", `${where}: hc.labels must be an object of text values.`);
    for (const [key, value] of Object.entries(labels as Record<string, unknown>)) {
      if (!LABEL_KEY.test(key) || typeof value !== "string" || value === "")
        throw configError(
          "invalid_config",
          `${where}: hc.labels.${key} must be a short lowercase key with a text value.`,
        );
      if (key.startsWith("bungo_"))
        throw configError(
          "invalid_config",
          `${where}: hc.labels.${key}: labels starting with "bungo_" are bungo's own.`,
        );
    }
  }
  for (const key of ["start_timeout_seconds", "wait_timeout_seconds", "poll_seconds"] as const) {
    const value: unknown = config.hc?.[key];
    if (value !== undefined && (typeof value !== "number" || !(value > 0)))
      throw configError("invalid_config", `${where}: hc.${key} must be a number above 0.`);
  }
}

/** The hc settings of a project, with the executable defaulting to `hc` on the path. */
export function hcConfig(project: Project): HcConfig {
  return project.config.hc ?? { executable: "hc" };
}

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function checkId(kind: string, id: string): string {
  if (!SAFE_ID.test(id))
    throw configError(
      "invalid_id",
      `${kind} id "${id}" may only use letters, digits, ".", "_" and "-".`,
    );
  return id;
}

export function storyFile(project: Project, id: string): string {
  return path.join(project.ledger, "stories", `${checkId("story", id)}.json`);
}

export function loadStory(project: Project, id: string): Story {
  const file = storyFile(project, id);
  if (!exists(file))
    throw configError("unknown_story", `No story "${id}" in ${LEDGER_DIR}/stories/.`);
  const story = readJson(file) as Story;
  if (
    story.schema !== "bungo-story/v1" ||
    story.id !== id ||
    !Array.isArray(story.records) ||
    typeof story.revision !== "number"
  ) {
    throw configError(
      "invalid_story",
      `${LEDGER_DIR}/stories/${id}.json is not a bungo story (schema "bungo-story/v1").`,
    );
  }
  return story;
}

/**
 * Change a story. The write happens only if the story on disk is still at
 * `expectedRevision`; the revision is then bumped by one.
 */
export function updateStory(
  project: Project,
  id: string,
  expectedRevision: number,
  change: (story: Story) => Story,
): Story {
  const current = loadStory(project, id);
  if (current.revision !== expectedRevision) {
    throw conflict(
      "revision_conflict",
      `Story "${id}" is at revision ${current.revision}, expected ${expectedRevision}. Re-run \`bungo next\` and try again.`,
    );
  }
  const next: Story = { ...change(current), id: current.id, revision: current.revision + 1 };
  writeJson(storyFile(project, id), next);
  return next;
}

/** Append records to a story, under the same revision check. */
export function appendRecords(
  project: Project,
  id: string,
  expectedRevision: number,
  records: LedgerRecord[],
): Story {
  return updateStory(project, id, expectedRevision, (story) => ({
    ...story,
    records: [...story.records, ...records],
  }));
}

/** Where the host keeps its copies of a story's material: in the story's evidence, relative to the project root. */
export function materialRel(story: string): string {
  return `${ROADMAP_DIR}/stories/${story}/evidence/material`;
}

function loadLayer(file: string, expected: LayerRules["layer"], label: string): LayerRules {
  const layer = parseLayer(readJson(file), label);
  if (layer.layer !== expected) {
    throw configError(
      "invalid_layer",
      `${label}: layer is "${layer.layer}", expected "${expected}" for this location.`,
    );
  }
  return layer;
}

/** The shared layer. Project setup reads its routing and hard rules from here only. */
export function loadSharedLayer(project: Project): LayerRules {
  const where = `${RULES_DIR}/layers/shared.json`;
  const shared = path.join(project.rules, "layers", "shared.json");
  if (!exists(shared)) throw configError("missing_layer", `${where} is required.`);
  return loadLayer(shared, "shared", where);
}

/** Layers for a story, outside in: shared, then brand, series and story when they exist. */
export function loadLayers(project: Project, story: Story): LayerRules[] {
  const base = path.join(project.rules, "layers");
  const rel = (...parts: string[]): string => [RULES_DIR, "layers", ...parts].join("/");
  const layers = [loadSharedLayer(project)];
  if (story.brand !== undefined) {
    const file = path.join(base, "brand", `${checkId("brand", story.brand)}.json`);
    if (!exists(file))
      throw configError(
        "missing_layer",
        `Story names brand "${story.brand}" but ${rel("brand", `${story.brand}.json`)} does not exist.`,
      );
    layers.push(loadLayer(file, "brand", rel("brand", `${story.brand}.json`)));
  }
  if (story.series !== undefined) {
    const file = path.join(base, "series", `${checkId("series", story.series)}.json`);
    if (!exists(file))
      throw configError(
        "missing_layer",
        `Story names series "${story.series}" but ${rel("series", `${story.series}.json`)} does not exist.`,
      );
    layers.push(loadLayer(file, "series", rel("series", `${story.series}.json`)));
  }
  const own = path.join(base, "story", `${story.id}.json`);
  if (exists(own)) layers.push(loadLayer(own, "story", rel("story", `${story.id}.json`)));
  return layers;
}

export function loadLock(project: Project): SkillsLock | null {
  if (!exists(project.lockFile)) return null;
  return parseLock(readJson(project.lockFile), `${RULES_DIR}/skills-lock.json`);
}

export function listStoryIds(project: Project): string[] {
  const dir = path.join(project.ledger, "stories");
  if (!exists(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .sort();
}

/**
 * Where the workflow record of a scope lives (D-63), relative to the
 * project root: beside the stories on the ledger, one file per series as
 * the rules keep one layer per series, and one for the whole project.
 */
export function workflowRel(scope: WorkflowScope): string {
  return scope.kind === "series"
    ? `${LEDGER_DIR}/workflows/series/${checkId("series", scope.id)}.json`
    : `${LEDGER_DIR}/workflows/project.json`;
}

/** The workflow record of a scope, or null when none was derived yet. */
export function loadWorkflow(project: Project, scope: WorkflowScope): WorkflowRecord | null {
  const rel = workflowRel(scope);
  const value = readJsonIfExists(path.join(project.root, ...rel.split("/")));
  // A record from before 0.23.0 is read as this release reads it (D-70).
  return value === null || value === undefined ? null : currentRecord(parseWorkflow(value, rel));
}

/** Every story of the project, loaded. */
export function loadStories(project: Project): Story[] {
  return listStoryIds(project).map((id) => loadStory(project, id));
}
