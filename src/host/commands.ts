/**
 * The commands, as functions of injected dependencies. The CLI wires real
 * ones in; tests pass fakes for hc, the person and the clock.
 *
 * Who writes what:
 * - Workers write only inside their attempt's candidate dir.
 * - Only this module writes the ledger, the lock, setup files and evidence,
 *   and only after checking what the worker left.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { adapterFor, SCRUBBED_ENV } from "../adapters/index.ts";
import {
  addedGatesFor,
  type Composition,
  composeRules,
  invocationLayer,
  type LayerRules,
} from "../core/compose.ts";
import {
  attemptId,
  candidateDigest,
  DEFAULT_CANDIDATE_LIMITS,
  judgeCompletion,
  validateContract,
  validateResult,
  verifyCandidate,
} from "../core/contracts.ts";
import { type AxisFlag, unresolved } from "../core/axislint.ts";
import { sha256 } from "../core/digest.ts";
import {
  BungoError,
  checkFailed,
  configError,
  conflict,
  type ExitCode,
  notReady,
} from "../core/errors.ts";
import {
  buildLock,
  type Drift,
  lockedInfo,
  skillClosure,
  type SkillsLock,
  verifyLock,
} from "../core/lock.ts";
import {
  assertModel,
  GOAL_QUESTION_TEXT,
  GOAL_QUESTIONS,
  type GoalQuestion,
  isRole,
  isStage,
  RESULT_FILE,
  type RoleId,
  roleDef,
  stageDef,
  type StageId,
  STAGES,
} from "../core/model.ts";
import {
  type AdoptionRecord,
  type ApprovalRecord,
  createEvaluator,
  type Evaluator,
  type GoalRecord,
  type LedgerRecord,
  type NextStep,
  type ReviewRecord,
  type Story,
} from "../core/next.ts";
import { buildPacket, type PacketInput, type PacketSkill, renderPrompt } from "../core/packet.ts";
import {
  type HcClient,
  HcRpcError,
  type HcTerminal,
  HcTransportError,
  REQUIRED_METHODS,
} from "../hc/client.ts";
import { scanDiscoverable } from "./discover.ts";
import {
  copyFiles,
  ensureDir,
  exists,
  hashFile,
  readJson,
  scanDir,
  writeFileAtomic,
  writeJson,
} from "./fsio.ts";
import { HUMAN_SOURCE, type HumanInput, requireHost, requirePerson, RUN_ENV } from "./human.ts";
import {
  externalDigest,
  loadSources,
  lockPolicy,
  observeSkills,
  rootDir,
  type SkillSources,
} from "./lock-io.ts";
import {
  appendRecords,
  type BungoConfig,
  loadLayers,
  loadLock,
  loadStory,
  openProject,
  type Project,
  ROADMAP_DIR,
  RULES_DIR,
  storyFile,
} from "./project.ts";
import {
  candidateRel,
  frozenDir,
  listRuns,
  loadRun,
  type RunStateFile,
  runsRoot,
  saveRun,
  stateFile,
  summarize,
} from "./runs.ts";
import {
  checkSetup,
  loadSetup,
  type SetupGoal,
  setupFiles,
  type SetupVoice,
  voiceFlags,
  type WaiverFile,
} from "./setup.ts";

export interface Deps {
  cwd: string;
  env: Record<string, string | undefined>;
  home: string;
  now: () => Date;
  /** Random lowercase hex of the given length. */
  randomHex: (length: number) => string;
  connectHc: (config: NonNullable<BungoConfig["hc"]>) => Promise<HcClient>;
  human: HumanInput;
}

export interface CommandResult {
  exit: ExitCode;
  data: Record<string, unknown>;
  /** Lines for people; `--json` prints `data` instead. */
  text: string[];
}

interface Context {
  project: Project;
  story: Story;
  layers: LayerRules[];
  lock: SkillsLock | null;
  runs: RunStateFile[];
  compose: (stage: StageId, role: RoleId) => Composition;
  evaluator: Evaluator;
}

function loadContext(
  project: Project,
  storyId: string,
  invocation?: { stage: StageId; role: RoleId; flags: string[] },
): Context {
  assertModel();
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const lock = loadLock(project);
  const locked = lockedInfo(lock);
  const runs = listRuns(project, storyId);
  const flagsFor = (stage: StageId, role: RoleId): string[] => {
    if (invocation && invocation.stage === stage && invocation.role === role)
      return invocation.flags;
    const prior = runs.filter(
      (r) => r.stage === stage && r.role === role && r.state !== "failed" && r.state !== "invalid",
    );
    return prior[prior.length - 1]?.with ?? [];
  };
  const compose = (stage: StageId, role: RoleId): Composition => {
    const extra = invocationLayer(flagsFor(stage, role), stage, role);
    return composeRules(extra ? [...layers, extra] : layers, stage, role, locked);
  };
  const evaluator = createEvaluator({
    story,
    runs: runs.map(summarize),
    compositionDigest: (stage, role) => compose(stage, role).sha256,
    addedGates: (stage) => addedGatesFor(layers, stage),
  });
  return { project, story, layers, lock, runs, compose, evaluator };
}

function describeStep(step: NextStep): string[] {
  switch (step.kind) {
    case "human":
      return [
        `Next: a person has to answer (${step.gate}, stage ${step.stage}).`,
        ...step.questions.map((q) => `  - ${q}`),
        `Run in a terminal: ${step.command}`,
      ];
    case "dispatch":
      return [
        `Next: dispatch the ${step.role} for stage ${step.stage} (round ${step.round}, attempt ${step.attempt}, ${step.reason}).`,
        `Run: ${step.command}`,
      ];
    case "wait":
      return [
        `Next: run ${step.run_id} (${step.role}, ${step.stage}) is ${step.state}.`,
        `Run: ${step.command}`,
      ];
    case "adopt":
      return [
        `Next: adopt run ${step.run_id} (${step.role}, ${step.stage}).`,
        `Run: ${step.command}`,
      ];
    case "blocked":
      return [`Blocked at stage ${step.stage}: ${step.reason}`];
    case "unsupported":
      return [`Stage ${step.stage}: ${step.reason}`];
    case "complete":
      return ["Every stage is complete."];
  }
}

function sourcesOrNull(project: Project): SkillSources | null {
  return exists(project.sourcesFile) ? loadSources(project) : null;
}

function lockStatus(
  project: Project,
  lock: SkillsLock | null,
  ids: readonly string[],
): { status: string; drift: Drift[] } {
  if (!lock) return { status: "missing", drift: [] };
  const sources = sourcesOrNull(project);
  if (!sources) return { status: "no_sources", drift: [] };
  const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
  return { status: drift.length > 0 ? "drift" : "ok", drift };
}

/** `bungo next`: read state, say what comes next. Never connects to hc, never writes. */
export function cmdNext(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
): CommandResult {
  const project = openProject(projectDir ?? deps.cwd);
  const ctx = loadContext(project, storyId);
  const derivation = ctx.evaluator.derive();
  const step = derivation.step;
  const data: Record<string, unknown> = {
    story: ctx.story.id,
    revision: ctx.story.revision,
    stage: derivation.stage,
    next_action: step,
    stages: derivation.stages,
  };
  const text = [
    `Story ${ctx.story.id} (revision ${ctx.story.revision}), stage: ${derivation.stage ?? "done"}`,
    ...describeStep(step),
  ];
  const warnings: string[] = [];
  if (step.kind === "dispatch") {
    const composition = ctx.compose(step.stage, step.role);
    const ids = composition.skills.map((s) => s.id);
    const lock = lockStatus(project, ctx.lock, ids);
    const setup = checkSetup(
      project,
      loadSetup(project),
      ctx.lock,
      sourcesOrNull(project),
      step.stage,
      ids,
    );
    warnings.push(...setup.warnings);
    data["skills"] = composition.skills;
    data["skills_removed"] = composition.removed;
    data["hard_rules"] = composition.hard_rules;
    data["route"] = composition.route ?? null;
    data["lock"] = lock;
    data["setup_blockers"] = setup.blockers;
    text.push("Skills it will apply:");
    for (const skill of composition.skills) {
      const from = skill.provenance.map((p) => `${p.layer}:${p.layer_id}`).join(", ");
      text.push(`  [${skill.axis}] ${skill.id}  (from ${from})`);
    }
    if (composition.skills.length === 0) text.push("  none");
    text.push(
      composition.route
        ? `Route: ${composition.route.kind} ${composition.route.model} (${composition.route.effort})`
        : "Route: not configured for this role",
    );
    if (lock.status !== "ok")
      text.push(
        `Lock: ${lock.status}${lock.drift.map((d) => `\n  ${d.id}: ${d.detail}`).join("")}`,
      );
    for (const blocker of setup.blockers) text.push(`Setup: ${blocker.message}`);
  }
  for (const warning of warnings) text.push(`Warning: ${warning}`);
  data["warnings"] = warnings;
  return { exit: 0, data, text };
}

function notNext(step: NextStep, wanted: string): BungoError {
  return notReady("not_next", `${wanted} is not what comes next. ${describeStep(step).join(" ")}`, {
    next_action: step,
  });
}

export interface RunOptions {
  role?: string;
  with: string[];
  dryRun: boolean;
}

/** `bungo run <stage>`: build the next role's packet, save the intent, hand it to hc, return at once. */
export async function cmdRun(
  deps: Deps,
  projectDir: string | undefined,
  stageArg: string,
  storyId: string,
  options: RunOptions,
): Promise<CommandResult> {
  if (!isStage(stageArg))
    throw configError(
      "unknown_stage",
      `Unknown stage "${stageArg}". Stages: ${STAGES.join(", ")}.`,
    );
  const stage = stageArg;
  if (options.role !== undefined && !isRole(options.role))
    throw configError("unknown_role", `Unknown role "${options.role}".`);
  if (!options.dryRun) requireHost(deps.env, "Dispatching a run");
  const project = openProject(projectDir ?? deps.cwd);
  let ctx = loadContext(project, storyId);
  const derivation = ctx.evaluator.derive();
  const step = derivation.step;
  if (derivation.stage !== stage) throw notNext(step, `Stage "${stage}"`);
  if (step.kind !== "dispatch") throw notNext(step, `Dispatching for stage "${stage}"`);
  if (options.role !== undefined && options.role !== step.role)
    throw notNext(step, `Role "${options.role}"`);
  const role = step.role;
  if (options.with.length > 0)
    ctx = loadContext(project, storyId, { stage, role, flags: options.with });
  const roleD = roleDef(stage, role);
  const stageD = stageDef(stage);
  const composition = ctx.compose(stage, role);
  if (!composition.route) {
    throw configError(
      "no_route",
      `No agent route is configured for "${stage}.${role}". Add routing in a rules layer; bungo does not pick a model.`,
    );
  }
  const adapter = adapterFor(composition.route.kind);

  if (!ctx.lock)
    throw conflict(
      "no_lock",
      `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
    );
  const sources = loadSources(project);
  const closure = skillClosure(
    ctx.lock,
    composition.skills.map((s) => s.id),
  );
  const needed = [...closure.selected, ...closure.referenced];
  const drift = verifyLock(ctx.lock, observeSkills(project, sources, needed), needed);
  if (drift.length > 0) {
    throw conflict(
      "lock_drift",
      `Skills differ from the lock. \`run\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
      drift,
    );
  }
  const setup = checkSetup(project, loadSetup(project), ctx.lock, sources, stage, closure.selected);
  const first = setup.blockers[0];
  if (first) {
    if (first.code === "axis_lint_unresolved")
      throw checkFailed(first.code, first.message, setup.blockers);
    throw notReady(first.code, setup.blockers.map((b) => b.message).join(" "), setup.blockers);
  }
  const warnings = [...closure.warnings, ...setup.warnings];

  const expected = ctx.evaluator.expectedInputs(stage, role);
  const missing = Object.entries(expected.items).filter(([, value]) => value === "missing");
  if (missing.length > 0)
    throw notReady("inputs_missing", `Inputs are missing: ${missing.map(([k]) => k).join(", ")}.`);

  const now = deps.now().toISOString();
  const runId = `${now.slice(0, 10).replaceAll("-", "")}-${stage}-${role}-${deps.randomHex(8)}`;
  const nonce = deps.randomHex(32);
  const candidateDir = candidateRel(step.round, step.attempt);
  const goal = stageD.before.some((g) => g.kind === "goal") ? ctx.evaluator.goalOf(stage) : null;

  // Plan the files that go into the packet. Nothing is written yet.
  const copies: { from: string; to: string }[] = [];
  const inputs: PacketInput[] = [];
  const addCandidate = (label: string, dir: string): void => {
    for (const entry of scanDir(dir)) {
      if (entry.type !== "file" || entry.path === RESULT_FILE) continue;
      const to = `packet/inputs/${label}/${entry.path}`;
      copies.push({ from: path.join(dir, ...entry.path.split("/")), to });
      inputs.push({ name: `${label}/${entry.path}`, path: to, sha256: entry.sha256 as string });
    }
  };
  for (const need of new Set([...roleD.needs, ...roleD.needsAdopted])) {
    const candidate = ctx.evaluator.candidateOf(stage, need);
    const adopted = ctx.evaluator.validAdoption(stage, need);
    if (adopted) {
      addCandidate(
        `${stage}/${need}`,
        path.join(project.root, ...adopted.evidence.split("/"), "candidate"),
      );
    } else if (candidate) addCandidate(`${stage}/${need}`, frozenDir(project, candidate.run_id));
  }
  // Adopted work from earlier stages is read from the evidence the host copied at adoption.
  for (const earlier of STAGES.slice(0, STAGES.indexOf(stage))) {
    for (const earlierRole of stageDef(earlier).roles) {
      if (earlierRole.kind === "review") continue;
      const adoption = ctx.evaluator.validAdoption(earlier, earlierRole.id);
      if (!adoption) continue;
      addCandidate(
        `${earlier}/${earlierRole.id}`,
        path.join(project.root, ...adoption.evidence.split("/"), "candidate"),
      );
    }
  }
  const targets = roleD.kind === "review" ? (ctx.evaluator.reviewTargets(stage, role) ?? []) : [];
  const reviewTargets = targets.map((t) => ({
    role: t.role,
    attempt_id: t.attempt_id,
    tree_sha256: t.tree_sha256,
    run_id: t.run_id,
  }));

  const skills: PacketSkill[] = needed.map((id) => {
    const entry = (ctx.lock as SkillsLock).skills[id];
    if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
    return {
      id,
      axis: entry.axis,
      why: closure.selected.includes(id) ? "selected" : "referenced",
      entry: entry.entry,
      path: `packet/skills/${entry.source.root}/${entry.source.path}`,
      skill_sha256: entry.skill_sha256,
      tree_sha256: entry.tree_sha256,
    };
  });

  const goalJson = goal
    ? `${JSON.stringify({ id: goal.id, answers: goal.answers, recorded_at: goal.recorded_at }, null, 2)}\n`
    : null;
  const { packet, package_sha256 } = buildPacket({
    runId,
    round: step.round,
    attempt: step.attempt,
    nonce,
    story: storyId,
    stage,
    role: roleD,
    expectedRevision: ctx.story.revision,
    route: composition.route,
    composition,
    skills,
    goal,
    inputs:
      goalJson !== null
        ? [...inputs, { name: "goal", path: "packet/inputs/goal.json", sha256: sha256(goalJson) }]
        : inputs,
    inputsSha256: expected.sha256,
    reviewTargets: reviewTargets.map(({ run_id: _ignored, ...rest }) => rest),
    candidateDir,
  });
  const identity = { run_id: runId, round: step.round, attempt: step.attempt };
  const prompt = renderPrompt(packet, package_sha256, roleD.contract);
  const firstMessage = `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`;
  const argv = adapter.buildArgv({
    model: composition.route.model,
    effort: composition.route.effort,
    permissions: {
      sandbox: "agent-default",
      network: role === "researcher" || role === "trend-checker",
    },
    firstMessage,
  });

  if (options.dryRun) {
    return {
      exit: 0,
      data: { dry_run: true, packet, package_sha256, argv, warnings },
      text: [
        `Dry run: nothing was written and hc was not contacted.`,
        `Would dispatch ${role} for ${stage} as ${attemptId(identity)}.`,
        `argv: ${JSON.stringify(argv)}`,
        ...warnings.map((w) => `Warning: ${w}`),
      ],
    };
  }

  // From here on the host writes. The run dir is the agent's cwd and must not sit inside the project.
  const root = runsRoot(project);
  const insideProject = path.relative(project.root, root);
  if (
    insideProject === "" ||
    (!insideProject.startsWith("..") && !path.isAbsolute(insideProject))
  ) {
    throw configError(
      "runs_root_in_project",
      "runs_root must be outside the project, so the ledger and rules are not under an agent's cwd.",
    );
  }
  const runDir = path.join(root, runId);
  ensureDir(path.join(runDir, ...candidateDir.split("/")));
  writeJson(path.join(runDir, "packet", "work-packet.json"), packet);
  writeFileAtomic(path.join(runDir, "packet", "prompt.md"), prompt);
  if (goalJson !== null)
    writeFileAtomic(path.join(runDir, "packet", "inputs", "goal.json"), goalJson);
  for (const copy of copies) {
    ensureDir(path.dirname(path.join(runDir, ...copy.to.split("/"))));
    fs.copyFileSync(copy.from, path.join(runDir, ...copy.to.split("/")));
  }
  for (const skill of skills) {
    const entry = ctx.lock.skills[skill.id];
    if (!entry) continue;
    const from = path.join(
      rootDir(project, sources, entry.source.root),
      ...entry.source.path.split("/"),
    );
    copyFiles(
      from,
      path.join(runDir, ...skill.path.split("/")),
      entry.files.map((f) => f.path),
    );
  }

  const discoverable = scanDiscoverable(runDir, deps.home, adapter.discovery);
  const ancestors = discoverable.filter((d) => d.scope === "ancestor");
  if (ancestors.length > 0) {
    const message = `The run dir is not isolated: the agent would load ${ancestors.map((d) => d.path).join(", ")} on its own.`;
    if (project.config.isolation !== "warn")
      throw configError(
        "run_dir_not_isolated",
        `${message} Set runs_root in .bungo/config.json to a clean location.`,
      );
    warnings.push(message);
  }
  const ambient = discoverable.filter((d) => d.scope === "home");
  if (ambient.length > 0)
    warnings.push(
      `Visible to the agent besides the packet: ${ambient.map((d) => d.path).join(", ")} (recorded in the run state).`,
    );

  const terminalName = `bungo-${runId}-r${step.round}a${step.attempt}`;
  const labels = {
    bungo_run: runId,
    bungo_attempt: attemptId(identity),
    bungo_story: storyId,
    bungo_stage: stage,
    bungo_role: role,
  };
  let run: RunStateFile = {
    schema: "bungo-run/v1",
    run_id: runId,
    story: storyId,
    stage,
    role,
    round: step.round,
    attempt: step.attempt,
    nonce,
    package_sha256,
    inputs_sha256: expected.sha256,
    state: "prepared",
    created_at: now,
    updated_at: now,
    run_dir: runDir,
    candidate_dir: candidateDir,
    route: packet.route,
    argv,
    with: options.with,
    terminal: { name: terminalName, labels },
    skills,
    inputs: packet.inputs,
    review_targets: reviewTargets,
    goal_id: goal?.id ?? null,
    discoverable,
    protected: {
      story_revision: ctx.story.revision,
      story_sha256: hashFile(storyFile(project, storyId)),
    },
    warnings,
    history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
  };
  writeJson(stateFile(project, runId), run);

  const env: Record<string, string> = { [RUN_ENV]: runId };
  for (const name of SCRUBBED_ENV) env[name] = "";
  let hc: HcClient | null = null;
  let sent = false;
  try {
    hc = await deps.connectHc(project.config.hc ?? { executable: "hc" });
    const hello = await hc.hello();
    const lacking = REQUIRED_METHODS.filter((m) => !hello.methods.includes(m));
    if (lacking.length > 0) {
      run = saveRun(
        project,
        run,
        "failed",
        `hc ${hello.version} lacks ${lacking.join(", ")}; nothing was started`,
        deps.now().toISOString(),
      );
      throw notReady(
        "hc_capability",
        `hc ${hello.version} does not offer ${lacking.join(", ")}. Nothing was started.`,
        { run_id: runId },
      );
    }
    run = { ...run, hc: { version: hello.version, core_id: hello.core_id } };
    sent = true;
    const started = await hc.run({ argv, cwd: runDir, name: terminalName, labels, env });
    run = {
      ...run,
      terminal: {
        ...run.terminal,
        address: started.address,
        delivered_turn: started.first_message?.turn ?? started.turn,
        ...(started.first_message ? { first_message_sent: started.first_message.sent } : {}),
      },
    };
    run = saveRun(
      project,
      run,
      "dispatched",
      `hc terminal ${started.address}`,
      deps.now().toISOString(),
    );
  } catch (error) {
    if (error instanceof BungoError) throw error;
    const at = deps.now().toISOString();
    if (error instanceof HcTransportError && sent) {
      run = saveRun(
        project,
        run,
        "delivery_uncertain",
        `connection lost while starting: ${error.message}`,
        at,
      );
    } else {
      const note =
        error instanceof HcRpcError
          ? `hc refused: ${error.kind} — ${error.message}`
          : `could not reach hc: ${error instanceof Error ? error.message : String(error)}`;
      run = saveRun(project, run, "failed", `${note}; nothing was started`, at);
    }
  } finally {
    if (hc) await hc.close().catch(() => undefined);
  }

  const collect = `bungo collect --run ${runId}`;
  const text =
    run.state === "dispatched"
      ? [
          `Dispatched ${role} for ${stage} as run ${runId} (terminal ${run.terminal.address}).`,
          `The agent works in the background. Later: ${collect}`,
        ]
      : run.state === "delivery_uncertain"
        ? [
            `The connection dropped while starting run ${runId}. It may or may not be running.`,
            `Do not start it again. Reconcile with: ${collect}`,
          ]
        : [
            `Run ${runId} was not started: ${run.history[run.history.length - 1]?.note}`,
            `Fix the cause and run the same command again; a new attempt will be made.`,
          ];
  return {
    exit: 3,
    data: {
      run_id: runId,
      attempt_id: attemptId(identity),
      run_state: run.state,
      next_action: run.state === "failed" ? "retry" : "collect",
      command: collect,
      warnings,
    },
    text: [...text, ...warnings.map((w) => `Warning: ${w}`)],
  };
}

/** `bungo status`: the host's own run states. Never connects to hc. */
export function cmdStatus(
  deps: Deps,
  projectDir: string | undefined,
  filter: { story?: string; run?: string },
): CommandResult {
  const project = openProject(projectDir ?? deps.cwd);
  const runs =
    filter.run !== undefined ? [loadRun(project, filter.run)] : listRuns(project, filter.story);
  const rows = runs.map((r) => ({
    run_id: r.run_id,
    story: r.story,
    stage: r.stage,
    role: r.role,
    attempt_id: attemptId(r),
    state: r.state,
    terminal: r.terminal.address ?? null,
    updated_at: r.updated_at,
    problems: r.problems ?? [],
    last_note: r.history[r.history.length - 1]?.note ?? "",
  }));
  return {
    exit: 0,
    data: { runs: rows },
    text:
      rows.length === 0
        ? ["No runs."]
        : rows.map((r) => `${r.run_id}  ${r.stage}/${r.role}  ${r.state}  ${r.last_note}`),
  };
}

function readCandidateJson(dir: string, file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * `bungo collect` (also `resume`): pick a run up again. Reconciles with hc,
 * checks the candidate dir, and freezes a valid candidate into host-owned
 * storage. Safe to repeat.
 */
export async function cmdCollect(
  deps: Deps,
  projectDir: string | undefined,
  runId: string,
  options: { offline: boolean },
): Promise<CommandResult> {
  requireHost(deps.env, "Collecting a run");
  const project = openProject(projectDir ?? deps.cwd);
  let run = loadRun(project, runId);
  const done = (
    exit: ExitCode,
    lines: string[],
    extra: Record<string, unknown> = {},
  ): CommandResult => ({
    exit,
    data: {
      run_id: run.run_id,
      attempt_id: attemptId(run),
      run_state: run.state,
      problems: run.problems ?? [],
      ...extra,
    },
    text: lines,
  });
  if (run.state === "held")
    return done(0, [
      `Run ${runId} is already collected and held.`,
      `Next: bungo next --story ${run.story}`,
    ]);
  if (run.state === "adopted") return done(0, [`Run ${runId} is already adopted.`]);
  if (run.state === "invalid")
    return done(1, [
      `Run ${runId} was collected and rejected:`,
      ...(run.problems ?? []).map((p) => `  - ${p}`),
    ]);
  if (run.state === "failed")
    return done(1, [`Run ${runId} failed: ${run.history[run.history.length - 1]?.note ?? ""}`]);

  const candidateDir = path.join(run.run_dir, ...run.candidate_dir.split("/"));
  let terminal: HcTerminal | null = null;
  if (!options.offline) {
    let hc: HcClient | null = null;
    try {
      hc = await deps.connectHc(project.config.hc ?? { executable: "hc" });
      await hc.hello();
      if (run.terminal.address === undefined) {
        // The start was never confirmed. Look for it before deciding anything.
        const found = await hc.list({ bungo_attempt: attemptId(run) });
        const match = found[0];
        if (match) {
          run = { ...run, terminal: { ...run.terminal, address: match.address } };
          run = saveRun(
            project,
            run,
            "dispatched",
            `reconciled: found terminal ${match.address} by label`,
            deps.now().toISOString(),
          );
          terminal = match;
        } else if (!exists(path.join(candidateDir, RESULT_FILE))) {
          run = saveRun(
            project,
            run,
            "failed",
            "reconciled: hc has no terminal for this attempt; it never started",
            deps.now().toISOString(),
          );
          return done(1, [
            `Run ${runId} never started (hc has no terminal for it). It is safe to run the stage again.`,
          ]);
        }
      } else {
        terminal = await hc.get(run.terminal.address);
      }
    } catch (error) {
      if (error instanceof HcRpcError && error.kind === "not_found") terminal = null;
      else if (error instanceof BungoError) throw error;
      else {
        return done(3, [
          `Could not reach hc (${error instanceof Error ? error.message : String(error)}). The run state is unchanged.`,
          `Try again, or judge from the files alone with: bungo collect --run ${runId} --offline`,
        ]);
      }
    } finally {
      if (hc) await hc.close().catch(() => undefined);
    }
  }

  const entries = scanDir(candidateDir);
  const resultPresent = entries.some((e) => e.type === "file" && e.path === RESULT_FILE);
  const verdict = judgeCompletion(
    resultPresent,
    terminal ? { state: terminal.state, status: terminal.status } : null,
  );
  if (verdict === "running") {
    return done(
      3,
      [
        `Run ${runId} is still working${terminal ? ` (terminal ${terminal.address}, ${terminal.status ?? "no status reported"})` : ""}.`,
        `Check again later: bungo collect --run ${runId}`,
      ],
      {
        terminal,
      },
    );
  }
  if (verdict === "ended_without_result") {
    run = saveRun(
      project,
      run,
      "failed",
      `terminal ended (${terminal?.state}) without a result file for this attempt`,
      deps.now().toISOString(),
    );
    return done(1, [`Run ${runId} ended without a result for attempt ${attemptId(run)}.`]);
  }

  const role = roleDef(run.stage, run.role);
  const problems = verifyCandidate(entries, {
    required: role.required,
    optional: role.optional,
    ...DEFAULT_CANDIDATE_LIMITS,
  });
  if (problems.length === 0) {
    const present = entries.filter((e) => e.type === "file").map((e) => e.path);
    const identity = {
      run_id: run.run_id,
      round: run.round,
      attempt: run.attempt,
      nonce: run.nonce,
      package_sha256: run.package_sha256,
    };
    problems.push(
      ...validateResult(readCandidateJson(candidateDir, RESULT_FILE), identity, present),
    );
    const main = role.required[0];
    if (main !== undefined && main.endsWith(".json")) {
      const targets = run.review_targets.map(({ run_id: _ignored, ...rest }) => rest);
      problems.push(
        ...validateContract(role.contract, readCandidateJson(candidateDir, main), {
          goalId: run.goal_id,
          reviewTargets: targets,
        }),
      );
    }
  }
  const story = loadStory(project, run.story);
  if (
    story.revision === run.protected.story_revision &&
    hashFile(storyFile(project, run.story)) !== run.protected.story_sha256
  ) {
    problems.push(
      "the story's ledger file changed while this run was in flight, without a host write",
    );
  }
  const at = deps.now().toISOString();
  if (problems.length > 0) {
    run = saveRun(
      project,
      { ...run, problems },
      "invalid",
      `rejected: ${problems.length} problem(s)`,
      at,
    );
    return done(1, [`Run ${runId} was rejected:`, ...problems.map((p) => `  - ${p}`)]);
  }

  // Freeze: copy the verified regular files into host-owned storage and re-hash the copy.
  const frozen = frozenDir(project, runId);
  fs.rmSync(frozen, { recursive: true, force: true });
  copyFiles(
    candidateDir,
    frozen,
    entries.filter((e) => e.type === "file").map((e) => e.path),
  );
  const tree = candidateDigest(entries);
  if (candidateDigest(scanDir(frozen)) !== tree) {
    run = saveRun(
      project,
      { ...run, problems: ["candidate changed while it was being frozen"] },
      "invalid",
      "rejected: changed during freeze",
      at,
    );
    return done(1, [`Run ${runId} was rejected: the candidate changed while it was being copied.`]);
  }
  run = saveRun(
    project,
    { ...run, tree_sha256: tree, problems: [] },
    "held",
    `candidate verified and frozen (${tree.slice(0, 12)})`,
    at,
  );
  const next = loadContext(project, run.story).evaluator.derive().step;
  return done(
    0,
    [
      `Run ${runId} collected: candidate verified and held (tree ${tree.slice(0, 12)}).`,
      ...describeStep(next),
    ],
    { tree_sha256: tree, next_action: next },
  );
}

function evidenceRel(story: string, runId: string): string {
  return `${ROADMAP_DIR}/stories/${story}/evidence/runs/${runId}`;
}

/**
 * `bungo adopt`: the only path from a candidate into the ledger. Gates are
 * derived again here from the ledger; nothing the packet or the worker says
 * about them is used.
 */
export function cmdAdopt(
  deps: Deps,
  projectDir: string | undefined,
  runId: string,
  expect: number | undefined,
): CommandResult {
  requireHost(deps.env, "Adopting a run");
  if (expect === undefined)
    throw configError("expect_required", "adopt needs --expect <revision> (see `bungo next`).");
  const project = openProject(projectDir ?? deps.cwd);
  const run = loadRun(project, runId);
  const ctx = loadContext(project, run.story);
  if (ctx.story.revision !== expect) {
    throw conflict(
      "revision_conflict",
      `Story "${run.story}" is at revision ${ctx.story.revision}, expected ${expect}. Re-run \`bungo next\`.`,
    );
  }
  if (run.state === "adopted")
    return {
      exit: 0,
      data: { run_id: runId, run_state: "adopted" },
      text: [`Run ${runId} is already adopted.`],
    };
  const problems = ctx.evaluator.adoptionProblems(summarize(run));
  if (problems.length > 0) {
    const stale = problems.some((p) => p.startsWith("stale"));
    const message = `Run ${runId} cannot be adopted:\n${problems.map((p) => `  - ${p}`).join("\n")}`;
    throw stale
      ? conflict("stale_run", message, problems)
      : notReady("gates_unmet", message, problems);
  }
  const frozen = frozenDir(project, runId);
  const entries = scanDir(frozen);
  if (candidateDigest(entries) !== run.tree_sha256) {
    throw conflict(
      "frozen_changed",
      `The frozen candidate of run ${runId} no longer matches its recorded digest. It will not be adopted.`,
    );
  }
  const role = roleDef(run.stage, run.role);
  const main = role.required[0];
  const doc = main !== undefined ? readCandidateJson(frozen, main) : undefined;
  const targets = run.review_targets.map(({ run_id: _ignored, ...rest }) => rest);
  const contractProblems =
    main !== undefined && main.endsWith(".json")
      ? validateContract(role.contract, doc, { goalId: run.goal_id, reviewTargets: targets })
      : [];
  if (contractProblems.length > 0)
    throw checkFailed(
      "contract",
      `Run ${runId} fails its contract: ${contractProblems.join("; ")}`,
      contractProblems,
    );

  const evidence = evidenceRel(run.story, runId);
  const evidenceDir = path.join(project.root, ...evidence.split("/"));
  copyFiles(
    frozen,
    path.join(evidenceDir, "candidate"),
    entries.filter((e) => e.type === "file").map((e) => e.path),
  );
  writeJson(path.join(evidenceDir, "manifest.json"), {
    schema: "bungo-run-evidence/v1",
    run_id: run.run_id,
    attempt_id: attemptId(run),
    story: run.story,
    stage: run.stage,
    role: run.role,
    route: run.route,
    argv: run.argv,
    package_sha256: run.package_sha256,
    inputs_sha256: run.inputs_sha256,
    tree_sha256: run.tree_sha256,
    hc: run.hc ?? null,
    skills_selected_by_bungo: run.skills,
    visible_in_environment: run.discoverable,
    inputs: run.inputs,
    review_targets: run.review_targets,
    write_boundary: "host-verified candidate dir; agent sandbox flags are not relied on",
    warnings: run.warnings,
  });

  const at = deps.now().toISOString();
  const id = `${role.kind === "review" ? "review" : "adoption"}-${runId}`;
  let record: LedgerRecord;
  let verdict: string | null = null;
  if (role.kind === "review") {
    verdict = (doc as { verdict: "pass" | "fail" }).verdict;
    const review: ReviewRecord = {
      type: "review",
      id,
      stage: run.stage,
      reviewer_role: run.role,
      reviewer_run_id: run.run_id,
      reviewer_attempt_id: attemptId(run),
      verdict: verdict as "pass" | "fail",
      targets: run.review_targets,
      evidence,
      recorded_at: at,
    };
    record = review;
  } else {
    const adoption: AdoptionRecord = {
      type: "adoption",
      id,
      stage: run.stage,
      role: run.role,
      run_id: run.run_id,
      attempt_id: attemptId(run),
      tree_sha256: run.tree_sha256 as string,
      inputs_sha256: run.inputs_sha256,
      package_sha256: run.package_sha256,
      evidence,
      recorded_at: at,
    };
    record = adoption;
  }
  const story = appendRecords(project, run.story, expect, [record]);
  saveRun(project, run, "adopted", `recorded as ${record.type} at revision ${story.revision}`, at);
  const next = loadContext(project, run.story).evaluator.derive().step;
  return {
    exit: 0,
    data: {
      run_id: runId,
      run_state: "adopted",
      record: record.type,
      verdict,
      revision: story.revision,
      evidence,
      next_action: next,
    },
    text: [
      role.kind === "review"
        ? `Recorded the ${run.role}'s review of run ${runId}: ${verdict}.`
        : `Adopted run ${runId} (${run.role}, ${run.stage}).`,
      `Story ${run.story} is now at revision ${story.revision}. Evidence: ${evidence}`,
      ...describeStep(next),
    ],
  };
}

/** `bungo lock`: the only writer of the skills lock. `--check` verifies without writing. */
export function cmdLock(
  deps: Deps,
  projectDir: string | undefined,
  options: { check: boolean },
): CommandResult {
  const project = openProject(projectDir ?? deps.cwd);
  const sources = loadSources(project);
  const previous = loadLock(project);
  const lockRel = `${RULES_DIR}/skills-lock.json`;
  if (options.check) {
    if (!previous) throw conflict("no_lock", `${lockRel} does not exist.`);
    const observed = observeSkills(project, sources);
    const ids = [...new Set([...Object.keys(previous.skills), ...Object.keys(sources.skills)])];
    const drift = verifyLock(previous, observed, ids);
    return {
      exit: drift.length > 0 ? 4 : 0,
      data: { lock: lockRel, status: drift.length > 0 ? "drift" : "ok", drift },
      text:
        drift.length > 0
          ? [
              `${lockRel} does not match the skills on disk:`,
              ...drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`),
            ]
          : [`${lockRel} matches the skills on disk.`],
    };
  }
  requireHost(deps.env, "Updating the skills lock");
  const observed = observeSkills(project, sources, undefined, true);
  const absent = Object.keys(sources.skills).filter((id) => !observed.some((s) => s.id === id));
  if (absent.length > 0)
    throw configError(
      "missing_source",
      `Registered skills were not found on disk: ${absent.join(", ")}.`,
    );
  const { lock, warnings } = buildLock(observed, {
    policy: lockPolicy(sources),
    nameAliases: sources.name_aliases ?? {},
    digestOf: externalDigest(project, sources),
  });
  const before = previous?.skills ?? {};
  const added = Object.keys(lock.skills).filter((id) => !before[id]);
  const removed = Object.keys(before).filter((id) => !lock.skills[id]);
  const changed = Object.keys(lock.skills).filter(
    (id) => before[id] && before[id].tree_sha256 !== lock.skills[id]?.tree_sha256,
  );
  writeJson(project.lockFile, lock);
  return {
    exit: 0,
    data: {
      lock: lockRel,
      skills: Object.keys(lock.skills).length,
      added,
      changed,
      removed,
      warnings,
    },
    text: [
      `Wrote ${lockRel}: ${Object.keys(lock.skills).length} skill(s); ${added.length} added, ${changed.length} changed, ${removed.length} removed.`,
      ...changed.map((id) => `  changed: ${id}`),
      ...warnings.map((w) => `Warning: ${w}`),
      "Review the diff and commit it. Work built on changed skills is now stale.",
    ],
  };
}

async function askAnswers(
  human: HumanInput,
  defaults: Record<GoalQuestion, string> | null,
): Promise<{ answers: Record<GoalQuestion, string>; fromDefault: GoalQuestion[] }> {
  const answers = {} as Record<GoalQuestion, string>;
  const fromDefault: GoalQuestion[] = [];
  for (const question of GOAL_QUESTIONS) {
    const fallback = defaults?.[question];
    if (fallback !== undefined)
      human.say(
        `Project default: ${fallback}\n(press Enter to keep it, or type what you want for this piece)`,
      );
    const typed = await human.ask(GOAL_QUESTION_TEXT[question]);
    if (typed.trim() === "") {
      if (fallback === undefined)
        throw notReady(
          "goal_incomplete",
          `No answer for "${GOAL_QUESTION_TEXT[question]}". Nothing was recorded.`,
        );
      answers[question] = fallback;
      fromDefault.push(question);
    } else answers[question] = typed;
  }
  return { answers, fromDefault };
}

/** `bungo goal`: record the person's goal for a piece, in their own words. Required before any copy draft. */
export async function cmdGoal(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  stageArg: string,
): Promise<CommandResult> {
  if (!isStage(stageArg)) throw configError("unknown_stage", `Unknown stage "${stageArg}".`);
  const project = openProject(projectDir ?? deps.cwd);
  if (!stageDef(stageArg).before.some((g) => g.kind === "goal")) {
    throw configError("no_goal_gate", `Stage "${stageArg}" does not take a goal.`);
  }
  requirePerson(deps.human, deps.env, "Recording a goal");
  const story = loadStory(project, storyId);
  const setup = loadSetup(project);
  deps.human.say(
    `Goal for story ${storyId}, stage ${stageArg}. Your words are recorded exactly as typed.`,
  );
  const { answers, fromDefault } = await askAnswers(deps.human, setup.goal?.answers ?? null);
  const at = deps.now().toISOString();
  const record: GoalRecord & { kept_project_default: GoalQuestion[] } = {
    type: "goal",
    id: `goal-${stageArg}-${deps.randomHex(8)}`,
    stage: stageArg,
    answers,
    kept_project_default: fromDefault,
    source: HUMAN_SOURCE,
    recorded_at: at,
  };
  const next = appendRecords(project, storyId, story.revision, [record]);
  return {
    exit: 0,
    data: { story: storyId, goal: record, revision: next.revision },
    text: [
      `Recorded goal ${record.id}. Story ${storyId} is now at revision ${next.revision}.`,
      `Next: bungo next --story ${storyId}`,
    ],
  };
}

/** `bungo approve`: record a person's decision for the human gate that is pending now. */
export async function cmdApprove(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  gate: string,
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  requirePerson(deps.human, deps.env, "Recording an approval");
  const ctx = loadContext(project, storyId);
  const step = ctx.evaluator.derive().step;
  if (step.kind !== "human" || step.record !== "approval" || step.gate !== gate)
    throw notNext(step, `Gate "${gate}"`);
  for (const role of stageDef(step.stage).roles) {
    if (role.kind !== "synthesis") continue;
    const adoption = ctx.evaluator.validAdoption(step.stage, role.id);
    const file = adoption
      ? path.join(
          project.root,
          ...adoption.evidence.split("/"),
          "candidate",
          role.required[0] ?? "",
        )
      : null;
    if (file && exists(file)) {
      const doc = readJson(file) as {
        items?: {
          question?: string;
          default?: { text?: string; rationale?: string };
          alternatives?: { text?: string }[];
        }[];
      };
      deps.human.say("Recommended (you only need to confirm or say what to change):");
      for (const item of doc.items ?? []) {
        deps.human.say(
          `- ${item.question ?? ""}\n    default: ${item.default?.text ?? ""}\n    why: ${item.default?.rationale ?? ""}`,
        );
        for (const alternative of item.alternatives ?? [])
          deps.human.say(`    or: ${alternative.text ?? ""}`);
      }
    }
  }
  const verbatim = await deps.human.ask(step.questions.join("\n"));
  if (verbatim.trim() === "")
    throw notReady("approval_empty", "No answer was typed. Nothing was recorded.");
  const confirm = await deps.human.ask(
    `Record these words as passing gate "${gate}"? Type yes to record.`,
  );
  if (confirm.trim().toLowerCase() !== "yes") throw notReady("approval_declined", "Not recorded.");
  const record: ApprovalRecord = {
    type: "approval",
    id: `approval-${gate}-${deps.randomHex(8)}`,
    stage: step.stage,
    gate,
    verbatim,
    bound_sha256: ctx.evaluator.seal(step.stage),
    source: HUMAN_SOURCE,
    recorded_at: deps.now().toISOString(),
  };
  const next = appendRecords(project, storyId, ctx.story.revision, [record]);
  return {
    exit: 0,
    data: { story: storyId, approval: record, revision: next.revision },
    text: [
      `Recorded ${record.id}. Story ${storyId} is now at revision ${next.revision}.`,
      `Next: bungo next --story ${storyId}`,
    ],
  };
}

function flagLines(flags: readonly AxisFlag[]): string[] {
  return flags.map(
    (f) =>
      `  ${f.sentence_sha256.slice(0, 12)}  ${f.file}:${f.line}  [${f.matched.join(", ")}]${f.resolved ? "  (stays, by decision)" : ""}\n      ${f.sentence}`,
  );
}

/** `bungo setup <status|lint|goal|voice|keep>`: project setup for one channel and one language. */
export async function cmdSetup(
  deps: Deps,
  projectDir: string | undefined,
  action: string,
  options: { skill?: string; sentence?: string },
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  const setup = loadSetup(project);
  const files = setupFiles(project);
  const at = deps.now().toISOString();
  const voiceSkill = options.skill ?? setup.voice?.skill;

  if (action === "status" || action === "lint") {
    const sources = sourcesOrNull(project);
    const flags =
      sources && voiceSkill !== undefined ? voiceFlags(project, sources, voiceSkill, setup) : [];
    const open = unresolved(flags);
    const lock = loadLock(project);
    const voiceCurrent = setup.voice
      ? lock?.skills[setup.voice.skill]?.tree_sha256 === setup.voice.confirmed_tree_sha256
      : null;
    const text =
      action === "lint"
        ? [
            voiceSkill === undefined
              ? "No voice skill named; pass --skill <id>."
              : `Axis lint for ${voiceSkill}: ${flags.length} flagged, ${open.length} unresolved.`,
            ...flagLines(flags),
          ]
        : [
            setup.started
              ? "Project setup:"
              : "Project setup has not been run. Copy work is allowed with a warning until it is.",
            `  default goal: ${setup.goal ? `confirmed ${setup.goal.recorded_at} (${setup.goal.project.channel}, ${setup.goal.project.language})` : "not confirmed"}`,
            `  voice: ${setup.voice ? `${setup.voice.skill}, ${voiceCurrent ? "confirmed text is current" : "CHANGED since it was confirmed"}` : "not confirmed"}`,
            `  axis lint: ${flags.length} flagged, ${open.length} unresolved`,
          ];
    return {
      exit: action === "lint" && open.length > 0 ? 1 : 0,
      data: {
        started: setup.started,
        goal: setup.goal,
        voice: setup.voice,
        voice_current: voiceCurrent,
        flags,
        unresolved: open.length,
      },
      text,
    };
  }

  if (action === "goal") {
    requirePerson(deps.human, deps.env, "Recording the project's default goal");
    deps.human.say(
      "Project setup: default goal. You lead; your words are recorded exactly as typed.",
    );
    const channel =
      setup.goal?.project.channel ?? (await deps.human.ask("Which channel is this project for?"));
    const language =
      setup.goal?.project.language ?? (await deps.human.ask("Which language does it publish in?"));
    if (channel.trim() === "" || language.trim() === "")
      throw notReady(
        "setup_incomplete",
        "Channel and language are required. Nothing was recorded.",
      );
    const { answers } = await askAnswers(deps.human, setup.goal?.answers ?? null);
    const goal: SetupGoal = {
      schema: "bungo-setup-goal/v1",
      project: { channel, language },
      answers,
      source: HUMAN_SOURCE,
      recorded_at: at,
    };
    writeJson(files.goal, goal);
    return {
      exit: 0,
      data: { goal },
      text: ["Recorded the project's default goal. Each piece still gets its own confirmation."],
    };
  }

  if (action === "voice") {
    requirePerson(deps.human, deps.env, "Recording the voice confirmation");
    if (voiceSkill === undefined)
      throw configError("skill_required", "setup voice needs --skill <id> the first time.");
    const lock = loadLock(project);
    const entry = lock?.skills[voiceSkill];
    if (!entry)
      throw conflict(
        "voice_not_locked",
        `Skill "${voiceSkill}" has no lock entry. Run \`bungo lock\` first.`,
      );
    if (entry.axis !== "style")
      throw configError(
        "voice_wrong_axis",
        `Skill "${voiceSkill}" is on the "${entry.axis}" axis; a voice belongs on "style".`,
      );
    const sources = loadSources(project);
    const drift = verifyLock(lock as SkillsLock, observeSkills(project, sources, [voiceSkill]), [
      voiceSkill,
    ]);
    if (drift.length > 0)
      throw conflict(
        "lock_drift",
        `The voice on disk differs from the lock. Run \`bungo lock\` first.`,
        drift,
      );
    const open = unresolved(voiceFlags(project, sources, voiceSkill, setup));
    if (open.length > 0) {
      throw checkFailed(
        "axis_lint_unresolved",
        `${open.length} sentence(s) in the voice read like rules. Decide each one first:\n${flagLines(open).join("\n")}`,
        open,
      );
    }
    const verbatim = await deps.human.ask(
      `Is the text of "${voiceSkill}" how you want this project to speak? Answer in your own words.`,
    );
    const confirm = await deps.human.ask(
      "Record these words as your confirmation of the voice? Type yes to record.",
    );
    if (verbatim.trim() === "" || confirm.trim().toLowerCase() !== "yes")
      throw notReady("voice_declined", "Not recorded.");
    const voice: SetupVoice = {
      schema: "bungo-setup-voice/v1",
      skill: voiceSkill,
      confirmed_tree_sha256: entry.tree_sha256,
      verbatim,
      source: HUMAN_SOURCE,
      recorded_at: at,
    };
    writeJson(files.voice, voice);
    return {
      exit: 0,
      data: { voice },
      text: [
        `Recorded the voice "${voiceSkill}" as confirmed at tree ${entry.tree_sha256.slice(0, 12)}.`,
      ],
    };
  }

  if (action === "keep") {
    requirePerson(deps.human, deps.env, 'Recording "this sentence stays"');
    if (voiceSkill === undefined || options.sentence === undefined)
      throw configError(
        "sentence_required",
        "setup keep needs --sentence <sha256 prefix> (and --skill <id> before a voice is confirmed).",
      );
    const sources = loadSources(project);
    const hits = unresolved(voiceFlags(project, sources, voiceSkill, setup)).filter((f) =>
      f.sentence_sha256.startsWith(options.sentence as string),
    );
    const flag = hits[0];
    if (!flag || hits.some((f) => f.sentence_sha256 !== flag.sentence_sha256)) {
      throw configError(
        "sentence_not_found",
        `"${options.sentence}" does not name exactly one unresolved flagged sentence. See \`bungo setup lint\`.`,
      );
    }
    deps.human.say(`Flagged as rule-like (${flag.matched.join(", ")}):\n  ${flag.sentence}`);
    const verbatim = await deps.human.ask(
      "Why does this sentence stay in the voice? Answer in your own words.",
    );
    if (verbatim.trim() === "")
      throw notReady("keep_empty", "No answer was typed. Nothing was recorded.");
    const file: WaiverFile = {
      schema: "bungo-axis-waivers/v1",
      waivers: [
        ...setup.waivers,
        {
          skill: voiceSkill,
          sentence_sha256: flag.sentence_sha256,
          sentence: flag.sentence,
          verbatim,
          source: HUMAN_SOURCE,
          recorded_at: at,
        },
      ],
    };
    writeJson(files.waivers, file);
    return {
      exit: 0,
      data: { kept: flag },
      text: ["Recorded. This sentence will not be flagged again unless its wording changes."],
    };
  }

  throw configError(
    "unknown_action",
    `Unknown setup action "${action}". Use status, lint, goal, voice or keep.`,
  );
}
