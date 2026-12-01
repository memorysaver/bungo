/**
 * Run state, persisted by the host before anything is sent to hc, so a run
 * can be picked up again after the calling shell or the connection is gone.
 *
 * Two places, on purpose:
 *   <project>/.bungo/runs/<run-id>/   host-owned: state.json and the frozen candidate
 *   <runs root>/<run-id>/             the agent's cwd: packet/ and attempts/<n>/candidate/
 * The agent's cwd is outside the project, so the ledger, the rules and the
 * host's own state are not under it.
 */
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { RouteSpec } from "../core/compose.ts";
import type { ReviewTarget } from "../core/contracts.ts";
import { configError } from "../core/errors.ts";
import type { RoleId, StageId } from "../core/model.ts";
import type { RunState, RunSummary } from "../core/next.ts";
import type { PacketInput, PacketSkill } from "../core/packet.ts";
import type { Discoverable } from "./discover.ts";
import { exists, readJson, writeJson } from "./fsio.ts";
import { checkId, type Project } from "./project.ts";

export interface RunStateFile {
  schema: "bungo-run/v1";
  run_id: string;
  story: string;
  stage: StageId;
  role: RoleId;
  round: number;
  attempt: number;
  nonce: string;
  package_sha256: string;
  inputs_sha256: string;
  state: RunState;
  created_at: string;
  updated_at: string;
  /** The agent's cwd. Absolute; this file is runtime state, not a record. */
  run_dir: string;
  /** Relative to run_dir. */
  candidate_dir: string;
  route: RouteSpec;
  argv: string[];
  /** `--with` additions used for this run, so later derivations compose the same skills. */
  with: string[];
  terminal: {
    name: string;
    labels: Record<string, string>;
    address?: string;
    /** Turn counter when the first message was delivered. */
    delivered_turn?: number;
    first_message_sent?: boolean;
  };
  hc?: { version: string; core_id: string | null };
  skills: PacketSkill[];
  inputs: PacketInput[];
  review_targets: (ReviewTarget & { run_id: string })[];
  goal_id: string | null;
  /** What the agent could load on its own in the run dir. */
  discoverable: Discoverable[];
  /** Story revision and file digest when the run was prepared. */
  protected: { story_revision: number; story_sha256: string };
  tree_sha256?: string;
  problems?: string[];
  warnings: string[];
  history: { at: string; state: RunState; note: string }[];
}

export function runsDir(project: Project): string {
  return path.join(project.state, "runs");
}

export function stateFile(project: Project, runId: string): string {
  return path.join(runsDir(project), checkId("run", runId), "state.json");
}

export function frozenDir(project: Project, runId: string): string {
  return path.join(runsDir(project), checkId("run", runId), "frozen");
}

export function loadRun(project: Project, runId: string): RunStateFile {
  const file = stateFile(project, runId);
  if (!exists(file)) throw configError("unknown_run", `No run "${runId}" in this project.`);
  return readJson(file) as RunStateFile;
}

export function saveRun(
  project: Project,
  run: RunStateFile,
  state: RunState,
  note: string,
  at: string,
): RunStateFile {
  const next: RunStateFile = {
    ...run,
    state,
    updated_at: at,
    history: [...run.history, { at, state, note }],
  };
  writeJson(stateFile(project, run.run_id), next);
  return next;
}

export function listRuns(project: Project, story?: string): RunStateFile[] {
  const dir = runsDir(project);
  if (!exists(dir)) return [];
  const runs: RunStateFile[] = [];
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name, "state.json");
    if (!exists(file)) continue;
    const run = readJson(file) as RunStateFile;
    if (story === undefined || run.story === story) runs.push(run);
  }
  return runs.sort((a, b) =>
    a.created_at < b.created_at
      ? -1
      : a.created_at > b.created_at
        ? 1
        : a.run_id < b.run_id
          ? -1
          : 1,
  );
}

export function summarize(run: RunStateFile): RunSummary {
  return {
    run_id: run.run_id,
    story: run.story,
    stage: run.stage,
    role: run.role,
    round: run.round,
    attempt: run.attempt,
    state: run.state,
    inputs_sha256: run.inputs_sha256,
    ...(run.tree_sha256 !== undefined ? { tree_sha256: run.tree_sha256 } : {}),
    created_at: run.created_at,
  };
}

/** Where isolated run dirs go: the configured root, or a per-project folder under the temp dir. */
export function runsRoot(project: Project): string {
  if (project.config.runs_root !== undefined)
    return path.resolve(project.root, project.config.runs_root);
  const tag = createHash("sha256").update(project.root).digest("hex").slice(0, 12);
  return path.join(os.tmpdir(), "bungo-runs", tag);
}

export function candidateRel(round: number, attempt: number): string {
  return `attempts/r${round}-a${attempt}/candidate`;
}
