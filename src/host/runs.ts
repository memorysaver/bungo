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
import type { DraftStepId } from "../core/draft.ts";
import type { BriefEntry } from "../core/feedback.ts";
import type { FillGap } from "../core/fill.ts";
import { configError } from "../core/errors.ts";
import type { FEEL_SCOPE, GoalQuestion, RoleId, StageId } from "../core/model.ts";
import type { RunState, RunSummary } from "../core/next.ts";
import type { ReframeBriefTerm, ReframeSource, WordsPart } from "../core/reframe.ts";
import type { PacketInput, PacketSkill } from "../core/packet.ts";
import type { SetupTaskId } from "../core/setup.ts";
import type { Discoverable } from "./discover.ts";
import { exists, readJson, writeJson } from "./fsio.ts";
import { checkId, type Project } from "./project.ts";

/** A dir as its file system knows it: the same path made again is another dir. */
export interface DirIdentity {
  dev: string;
  ino: string;
}

/** What every run records, whether it works on a story or on project setup. */
export interface RunCore {
  run_id: string;
  role: RoleId;
  round: number;
  attempt: number;
  nonce: string;
  package_sha256: string;
  state: RunState;
  created_at: string;
  updated_at: string;
  /** The agent's cwd. Absolute; this file is runtime state, not a record. */
  run_dir: string;
  /** Relative to run_dir. */
  candidate_dir: string;
  route: RouteSpec;
  argv: string[];
  terminal: {
    name: string;
    labels: Record<string, string>;
    address?: string;
    /** Turn counter when the first message was delivered. */
    delivered_turn?: number;
    first_message_sent?: boolean;
    /** How the host saw that the agent started: its status, its screen or its first file. */
    started_by?: string;
    /** True when the host confirmed the agent's folder-trust dialog for this run dir. */
    trust_confirmed?: boolean;
  };
  hc?: { version: string; core_id: string | null };
  skills: PacketSkill[];
  inputs: PacketInput[];
  review_targets: (ReviewTarget & { run_id: string })[];
  /** What the agent could load on its own in the run dir. */
  discoverable: Discoverable[];
  /**
   * The candidate dir the host made, empty, for this attempt. The host binds
   * what is in it to this attempt by this, and not by anything a worker
   * repeats. Absent in runs an earlier bungo prepared: their dir is not checked.
   */
  candidate_bind?: DirIdentity;
  tree_sha256?: string;
  problems?: string[];
  /** The last lines of the agent's screen, kept when it did not start. */
  start_screen?: string[];
  /** The folder-trust or permission dialog that kept the agent from starting. */
  start_prompt?: string;
  /**
   * The agent timeouts in force when the run was started, in seconds, and
   * where each came from: a flag of the run, a rules layer, the machine's
   * config or the built-in default (D-60).
   */
  limits?: RunLimits;
  /**
   * Starts of this run's agent that failed before it produced anything, in
   * order. The host starts an agent once more after the first such failure
   * (D-60), so a run holds one or two.
   */
  start_failures?: StartFailure[];
  /**
   * Why a start that failed was not tried again (D-60): its terminal could
   * not be ended, or its candidate dir already holds files.
   */
  start_not_retried?: string;
  /** A terminal of this run bungo could not end and that may still be running (D-60). */
  left_running?: string;
  warnings: string[];
  history: { at: string; state: RunState; note: string }[];
}

/** The agent timeouts a run was started with (D-60). */
export interface RunLimits {
  start_seconds: number;
  wait_seconds: number;
  from: { start: string; wait: string };
}

/**
 * One start of an agent that failed before it produced anything (D-60).
 *   start_timeout  nothing happened within the start timeout
 *   boot_error     the program ended, or hc lost its terminal, before it produced anything
 */
export interface StartFailure {
  at: string;
  terminal: string;
  kind: "start_timeout" | "boot_error";
  reason: string;
  /** How long the host waited for this start, in seconds. */
  waited_seconds: number;
  screen: string[];
}

/** A run that works on one stage of one story. */
export interface RunStateFile extends RunCore {
  schema: "bungo-run/v1";
  story: string;
  stage: StageId;
  inputs_sha256: string;
  /** `--with` additions used for this run, so later derivations compose the same skills. */
  with: string[];
  goal_id: string | null;
  /** Digest of the project's scoring standard the run was given, for stages scored against it. */
  standard_sha256?: string;
  /** Story revision and file digest when the run was prepared. */
  protected: { story_revision: number; story_sha256: string };
}

/** A run that assists project setup. Its candidate is a proposal for the person. */
export interface SetupRunFile extends RunCore {
  schema: "bungo-setup-run/v1";
  task: SetupTaskId;
  /** The key of the shared layer's `routing` the route came from (D-109). Absent in runs of an earlier bungo. */
  route_key?: string;
  /** What the host needs again when it checks the candidate. */
  context: {
    /** voice-check: the voice and the skills it was compared with, as locked at dispatch. */
    voice?: { skill: string; tree_sha256: string };
    checked?: { id: string; tree_sha256: string }[];
    /** voice-log: the records whose words were handed out. */
    refs?: string[];
    /** principles: the voice-log entries handed out, and the principle skills that may be edited. */
    entries?: string[];
    /** principles: the single points among those entries, with their kind and the reaction each came from. */
    points?: { id: string; kind: string; reaction: string }[];
    principles?: { id: string; tree_sha256: string }[];
    /** principles: the person's directions handed out, by ref, with the digest of their words (D-59). */
    directions?: { ref: string; sha256: string }[];
    /** principles: every edit had to declare its conflicts and its scope (D-59). */
    declarations?: boolean;
    /** principles-review: the ids of the edits it gives a verdict on, one each (D-59). */
    edit_ids?: string[];
    /** standard, standard-review: the goal the standards are proposed for. */
    goal?: {
      id: string;
      answers: Record<GoalQuestion, string>;
      recorded_at: string;
      /** The story the goal belongs to; absent for the project's default goal. */
      story?: string;
    };
  };
}

/** A run of one step of a draft round. It is not part of the staged path. */
export interface DraftRunFile extends RunCore {
  schema: "bungo-draft-run/v1";
  story: string;
  step: DraftStepId;
  stage: StageId;
  /** Digest of everything the step was given. A held run is reused only for the same inputs. */
  inputs_sha256: string;
  goal_id: string | null;
  /** For the brief step: the goal's answers as the host handed them, so no claim restates one. */
  goal_answers?: Record<string, string>;
  /** Bar ids of the project's scoring standard the step was given; empty when it has none. */
  bar_ids: string[];
  /** For the steps that read the variants: their ids, as the host read them. */
  variant_ids: string[];
  /** Set once the round is on the ledger. */
  draft_record?: string;
  /** For the review of a round that answers feedback: the entries it has to speak to. */
  feedback_entries?: BriefEntry[];
  /** For the review of a round that has a brief: it has to say what each paragraph gives the reader. */
  reader_value?: boolean;
  /** For the write and review steps of a round with a base draft: the writer lists what it changed of it, the reviewer notes it per variant. */
  base_draft?: boolean;
  /** For the fill step: the gaps it was sent to fetch for, as the host handed them out. */
  fill_gaps?: FillGap[];
  /** For the re-check step: the gaps that got passages, which it has to speak to. */
  recheck_ids?: string[];
  /** For the review of a round given terms the person confirmed: the terms it has to speak to (D-27). */
  reframe_terms?: ReframeBriefTerm[];
  /** For the steps of a rewrite: the rewrite record they belong to. */
  rewrite_id?: string;
  /** For the steps of a series draft: the series record they belong to. */
  series_id?: string;
  /**
   * For the steps of a rewrite or a series draft: the digest of what the
   * command asked for (D-104). The same command, run again before anything is
   * filed, finds the unfinished one by it and goes on with it. Absent in runs
   * of an earlier bungo, which are never picked up again.
   */
  request_sha256?: string;
  /**
   * For the cinematography and align steps of a cinematographed rewrite:
   * the configured techniques effects may use (D-46). Its presence marks
   * the rewrite as cinematographed.
   */
  vfx_techniques?: string[];
  /**
   * For the cinematography and align steps under a shot book (D-50): where
   * the lock cards are, their digest, the handover kinds, and the reference
   * image input names frames may cite.
   */
  shot_book?: {
    lock_cards: string;
    lock_cards_sha256: string;
    transition_kinds: string[];
    reference_image_inputs: string[];
  };
  /**
   * For the rewrite, cinematography and align steps of a single-shot video
   * prompt (D-67): the ids of the cards in force, and whether the script
   * must state a camera on every scene. Its presence marks the mode.
   */
  video_prompt?: { card_ids: string[]; require_camera: boolean; standing_negatives?: boolean };
}

/** The run of the extractor that reads a person's reaction to a round (`bungo feel`). */
export interface FeelRunFile extends RunCore {
  schema: "bungo-feel-run/v1";
  story: string;
  stage: typeof FEEL_SCOPE;
  /** The reaction record whose words the run was given. */
  reaction: string;
  /** Digest of everything the run was given. A held run is reused only for the same inputs. */
  inputs_sha256: string;
  /** Set once what it proposed is on the ledger. */
  feedback_record?: string;
}

/**
 * The run of the reframer, which reads a person's words (a reaction, the
 * goal, a direction note) and proposes named terms for how the piece should
 * feel (`bungo reframe`, D-27). Its candidate is a proposal for the person.
 */
export interface ReframeRunFile extends RunCore {
  schema: "bungo-reframe-run/v1";
  story: string;
  stage: typeof FEEL_SCOPE;
  /** Where the words are: the record they were read from. */
  from: ReframeSource;
  /** Digest of the words as they were read. */
  words_sha256: string;
  /** The words, by part, as they were handed out: what the candidate's quotes are checked against. */
  parts: WordsPart[];
  /** Digest of everything the run was given. A held run is reused only for the same inputs. */
  inputs_sha256: string;
  /** Set once what the person decided about its proposal is on the ledger. */
  reframe_record?: string;
}

export type AnyRun = RunStateFile | SetupRunFile | DraftRunFile | FeelRunFile | ReframeRunFile;

export function runsDir(project: Project): string {
  return path.join(project.state, "runs");
}

export function stateFile(project: Project, runId: string): string {
  return path.join(runsDir(project), checkId("run", runId), "state.json");
}

export function frozenDir(project: Project, runId: string): string {
  return path.join(runsDir(project), checkId("run", runId), "frozen");
}

export function isSetupRun(run: AnyRun): run is SetupRunFile {
  return run.schema === "bungo-setup-run/v1";
}

export function isDraftRun(run: AnyRun): run is DraftRunFile {
  return run.schema === "bungo-draft-run/v1";
}

export function isFeelRun(run: AnyRun): run is FeelRunFile {
  return run.schema === "bungo-feel-run/v1";
}

export function isReframeRun(run: AnyRun): run is ReframeRunFile {
  return run.schema === "bungo-reframe-run/v1";
}

export function loadAnyRun(project: Project, runId: string): AnyRun {
  const file = stateFile(project, runId);
  if (!exists(file)) throw configError("unknown_run", `No run "${runId}" in this project.`);
  return readJson(file) as AnyRun;
}

/** Load a run that works on a story. Setup runs are not story runs and cannot be adopted. */
export function loadRun(project: Project, runId: string): RunStateFile {
  const run = loadAnyRun(project, runId);
  if (isSetupRun(run)) {
    throw configError(
      "setup_run",
      `Run "${runId}" assists project setup (${run.task}); it belongs to no story. See \`bungo setup status\`.`,
    );
  }
  if (isDraftRun(run)) {
    throw configError(
      "draft_run",
      `Run "${runId}" is the ${run.step} step of draft round ${run.round} of story "${run.story}". \`bungo draft --story ${run.story}\` picks it up.`,
    );
  }
  if (isFeelRun(run)) {
    throw configError(
      "feel_run",
      `Run "${runId}" reads what a person said about round ${run.round} of story "${run.story}". \`bungo feel --story ${run.story}\` picks it up.`,
    );
  }
  if (isReframeRun(run)) {
    throw configError(
      "reframe_run",
      `Run "${runId}" proposes named terms for a person's words about story "${run.story}". \`bungo reframe --story ${run.story}\` picks it up.`,
    );
  }
  return run;
}

export function saveRun<T extends AnyRun>(
  project: Project,
  run: T,
  state: RunState,
  note: string,
  at: string,
): T {
  const next: T = {
    ...run,
    state,
    updated_at: at,
    history: [...run.history, { at, state, note }],
  };
  writeJson(stateFile(project, run.run_id), next);
  return next;
}

function allRuns(project: Project): AnyRun[] {
  const dir = runsDir(project);
  if (!exists(dir)) return [];
  const runs: AnyRun[] = [];
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name, "state.json");
    if (exists(file)) runs.push(readJson(file) as AnyRun);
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

/** Story runs, oldest first. */
export function listRuns(project: Project, story?: string): RunStateFile[] {
  return allRuns(project).filter(
    (run): run is RunStateFile =>
      !isSetupRun(run) &&
      !isDraftRun(run) &&
      !isFeelRun(run) &&
      !isReframeRun(run) &&
      (story === undefined || run.story === story),
  );
}

/** Runs of the extractor, oldest first. */
export function listFeelRuns(project: Project, story?: string): FeelRunFile[] {
  return allRuns(project).filter(
    (run): run is FeelRunFile => isFeelRun(run) && (story === undefined || run.story === story),
  );
}

/** Runs of the reframer, oldest first. */
export function listReframeRuns(project: Project, story?: string): ReframeRunFile[] {
  return allRuns(project).filter(
    (run): run is ReframeRunFile =>
      isReframeRun(run) && (story === undefined || run.story === story),
  );
}

/** Runs of draft rounds, oldest first. */
export function listDraftRuns(project: Project, story?: string): DraftRunFile[] {
  return allRuns(project).filter(
    (run): run is DraftRunFile => isDraftRun(run) && (story === undefined || run.story === story),
  );
}

/** Setup runs, oldest first. */
export function listSetupRuns(project: Project, task?: SetupTaskId): SetupRunFile[] {
  return allRuns(project).filter(
    (run): run is SetupRunFile => isSetupRun(run) && (task === undefined || run.task === task),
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
