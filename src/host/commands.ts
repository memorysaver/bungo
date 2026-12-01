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
import { adapterFor, type AgentAdapter, SCRUBBED_ENV } from "../adapters/index.ts";
import {
  addedGatesFor,
  type Composition,
  composeRules,
  invocationLayer,
  type LayerRules,
  reviewLoopCap,
  setupRoute,
} from "../core/compose.ts";
import {
  attemptId,
  candidateDigest,
  DEFAULT_CANDIDATE_LIMITS,
  judgeCompletion,
  statedTargetVerdicts,
  validateContract,
  validateResult,
  validateReview,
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
  scoresDrafts,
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
  IN_FLIGHT,
  type LedgerRecord,
  type NextStep,
  type ReviewRecord,
  type Story,
} from "../core/next.ts";
import {
  buildPacket,
  buildSetupPacket,
  CONTRACT_HINTS,
  type PacketInput,
  type PacketRevision,
  type PacketSkill,
  renderPrompt,
  SETUP_DEFAULT_GOAL,
  type WorkPacket,
} from "../core/packet.ts";
import {
  type FlagStatus,
  flagsFromCheck,
  independentReview,
  isSetupTask,
  mergeFlags,
  openContradictions,
  parseChoice,
  parseLogAnswer,
  type ReviewOfRun,
  type SamplesDoc,
  SETUP_MODEL,
  SETUP_SCOPE,
  SETUP_TASKS,
  setupModelProblems,
  setupTaskDef,
  type SetupTaskId,
  type SkillText,
  skillsToCheck,
  validateSamples,
  validateVoiceCheck,
  validateVoiceLogProposal,
  VOICE_UPDATE_THRESHOLD,
  type VoiceCheckDecisionFile,
  type VoiceCheckRecord,
  type VoiceCheckState,
  voiceCheckState,
  type VoiceLogEntry,
  type VoiceLogFile,
  type VoiceLogProposal,
  type VoiceUpdateProposal,
  voiceUpdateProposals,
} from "../core/setup.ts";
import {
  type Bar,
  buildRevisionNotes,
  evidenceRefs,
  type Judgement,
  judgeScores,
  orderCandidates,
  parseBarAnswer,
  parseStandard,
  parseStandardChoice,
  SCORED_REVIEW_HINT,
  scoredTargetVerdicts,
  type ScoringStandard,
  STANDARD_SCHEMA,
  standardDigest,
  type StandardProposal,
  type StandardTweak,
  type StandardView,
  standardView,
  validateScores,
  validateStandardProposal,
} from "../core/standard.ts";
import {
  type HcClient,
  HcRpcError,
  type HcTerminal,
  HcTransportError,
  REQUIRED_METHODS,
} from "../hc/client.ts";
import { type Discoverable, scanDiscoverable } from "./discover.ts";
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
  loadSharedLayer,
  loadStory,
  openProject,
  type Project,
  ROADMAP_DIR,
  RULES_DIR,
  storyFile,
} from "./project.ts";
import {
  type AnyRun,
  candidateRel,
  frozenDir,
  isSetupRun,
  listRuns,
  listSetupRuns,
  loadAnyRun,
  loadRun,
  type RunStateFile,
  runsRoot,
  saveRun,
  type SetupRunFile,
  stateFile,
  summarize,
} from "./runs.ts";
import {
  checkSetup,
  contradictionStatus,
  loadSetup,
  loadStandard,
  personWords,
  type Setup,
  SETUP_REL,
  type SetupGoal,
  setupFiles,
  type SetupVoice,
  STANDARD_REL,
  skillText,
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
  /** The project's scoring standard; null when it has none. bungo has no standard of its own. */
  standard: ScoringStandard | null;
  /** The project's review-round cap; null when no layer sets one. */
  maxRounds: number | null;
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
  const standard = loadStandard(project);
  const maxRounds = reviewLoopCap(layers)?.max_rounds ?? null;
  const evaluator = createEvaluator({
    story,
    runs: runs.map(summarize),
    compositionDigest: (stage, role) => compose(stage, role).sha256,
    addedGates: (stage) => addedGatesFor(layers, stage),
    maxRounds,
    standardDigest: standard ? standardDigest(standard) : null,
  });
  return { project, story, layers, lock, runs, compose, evaluator, standard, maxRounds };
}

const STANDARD_FLOW =
  "To get one: `bungo setup assist standard` (an agent proposes a recommended standard and one or two alternatives), " +
  "`bungo setup assist standard-review` (an independent review of the proposal), then a person chooses at a terminal with `bungo setup standard`.";

function noStandard(stage: StageId): string {
  return (
    `Work of the "${stage}" stage is scored against the project's scoring standard, and this project has none (${STANDARD_REL}). ` +
    `bungo has no standard of its own, so the review cannot run and nothing is started. ${STANDARD_FLOW}`
  );
}

/**
 * A standard reaches the project either through `bungo setup standard`, which
 * records that a person chose it, or by being written into the rules dir like
 * a layer. bungo uses both and says which one it is looking at.
 */
function standardWarnings(standard: ScoringStandard | null): string[] {
  return standard && standard.source?.kind !== "human"
    ? [
        `The scoring standard in ${STANDARD_REL} carries no record of a person choosing it at a terminal; it was written into the rules dir by hand. bungo uses it as it is.`,
      ]
    : [];
}

const NO_ROUND_CAP =
  'No review-round cap is set. A review loop needs to know when the work goes to a person: add "review_loop": {"max_rounds": <n>} to a rules layer. bungo has no number of its own.';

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
    if (stageDef(step.stage).scored === true) {
      data["standard"] = ctx.standard
        ? {
            title: ctx.standard.title,
            sha256: standardDigest(ctx.standard),
            bars: ctx.standard.bars.map((b) => b.id),
          }
        : null;
      if (!ctx.standard) warnings.push(noStandard(step.stage));
      warnings.push(...standardWarnings(ctx.standard));
    }
    if (roleDef(step.stage, step.role).kind === "review") {
      const cap = reviewLoopCap(ctx.layers);
      data["review_loop"] = cap ?? null;
      if (!cap)
        warnings.push(`${NO_ROUND_CAP} \`bungo run\` refuses to dispatch a review until then.`);
    }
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
    if (!composition.route)
      warnings.push(
        `No agent route is configured for "${step.stage}.${step.role}". \`bungo run\` refuses to dispatch it until a rules layer names one; bungo does not pick a model.`,
      );
    if (lock.status !== "ok")
      text.push(
        `Lock: ${lock.status}${lock.drift.map((d) => `\n  ${d.id}: ${d.detail}`).join("")}`,
      );
    for (const blocker of setup.blockers) text.push(`Setup: ${blocker.message}`);
    if (ctx.standard && stageDef(step.stage).scored === true)
      text.push(
        `Scoring standard: "${ctx.standard.title}" (${ctx.standard.bars.map((b) => b.id).join(", ")})`,
      );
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
  // Like the route, the scoring standard and the review-round cap are the
  // project's. Without them the work is not dispatched; nothing is filled in.
  const standard = stageD.scored === true ? ctx.standard : null;
  if (stageD.scored === true && !standard) throw configError("no_standard", noStandard(stage));
  if (roleD.kind === "review" && ctx.maxRounds === null)
    throw configError("no_round_cap", NO_ROUND_CAP);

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
    if (first.code === "axis_lint_unresolved" || first.code === "voice_contradictions_unresolved")
      throw checkFailed(first.code, first.message, setup.blockers);
    throw notReady(first.code, setup.blockers.map((b) => b.message).join(" "), setup.blockers);
  }
  const warnings = [...closure.warnings, ...setup.warnings, ...standardWarnings(standard)];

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
  const texts: RunDirPlan["texts"] = [];
  const addText = (name: string, to: string, value: unknown): void => {
    const text = typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`;
    texts.push({ to, text });
    inputs.push({ name, path: to, sha256: sha256(text) });
  };
  if (goalJson !== null) addText("goal", "packet/inputs/goal.json", goalJson);
  const view = standard ? standardView(standard) : null;
  const standardSha = standard ? standardDigest(standard) : undefined;
  if (view) addText("standard", "packet/inputs/standard.json", view);

  // A rewrite carries the notes of the review that did not pass, and the attempt they are about.
  let revision: PacketRevision | undefined;
  const failedReview = roleD.kind === "review" ? null : ctx.evaluator.lastFailedReview(stage, role);
  if (failedReview) {
    const about = failedReview.targets.findLast((t) => t.role === role);
    const reviewer = roleDef(stage, failedReview.reviewer_role);
    const failedRounds = ctx.evaluator.failedReviews(stage, role).length;
    addText(
      "revision-notes",
      "packet/inputs/revision-notes.json",
      buildRevisionNotes({
        review: failedReview.id,
        reviewerRole: failedReview.reviewer_role,
        previousAttempt: about?.attempt_id ?? "",
        failedRounds,
        maxRounds: ctx.maxRounds,
        scores: failedReview.scores ?? [],
        standard: view,
        doc: readCandidateJson(
          path.join(project.root, ...failedReview.evidence.split("/"), "candidate"),
          reviewer.required[0] ?? "",
        ),
      }),
    );
    const previous = about ? frozenDir(project, about.run_id) : null;
    if (previous !== null && exists(previous)) addCandidate(`previous/${role}`, previous);
    revision = {
      review: failedReview.id,
      notes: "revision-notes",
      failed_rounds: failedRounds,
      max_rounds: ctx.maxRounds,
    };
  }
  const scores = scoresDrafts(stageD, roleD);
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
    inputs,
    inputsSha256: expected.sha256,
    reviewTargets: reviewTargets.map(({ run_id: _ignored, ...rest }) => rest),
    candidateDir,
    ...(view && standardSha !== undefined
      ? { standard: { view, sha256: standardSha, input: "standard", scores } }
      : {}),
    ...(revision ? { revision } : {}),
  });
  const identity = { run_id: runId, round: step.round, attempt: step.attempt };
  const prompt = renderPrompt(
    packet,
    package_sha256,
    scores ? SCORED_REVIEW_HINT : CONTRACT_HINTS[roleD.contract],
  );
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

  const terminalName = `bungo-${runId}-r${step.round}a${step.attempt}`;
  const labels = {
    bungo_run: runId,
    bungo_attempt: attemptId(identity),
    bungo_story: storyId,
    bungo_stage: stage,
    bungo_role: role,
  };
  const { runDir, discoverable } = prepareRunDir(
    deps,
    project,
    adapter,
    {
      runId,
      candidateDir,
      packet,
      prompt,
      texts,
      copies,
      skills,
      lock: ctx.lock,
      sources,
    },
    warnings,
  );
  const run: RunStateFile = {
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
    ...(standardSha !== undefined ? { standard_sha256: standardSha } : {}),
    discoverable,
    protected: {
      story_revision: ctx.story.revision,
      story_sha256: hashFile(storyFile(project, storyId)),
    },
    warnings,
    history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
  };
  writeJson(stateFile(project, runId), run);
  return dispatchResult(await startTerminal(deps, project, run), `${role} for ${stage}`, warnings);
}

interface RunDirPlan {
  runId: string;
  candidateDir: string;
  packet: WorkPacket;
  prompt: string;
  /** Files the host writes as text. Paths are relative to the run dir. */
  texts: { to: string; text: string }[];
  /** Files copied from host-owned storage. */
  copies: { from: string; to: string }[];
  /** Skills copied from their locked sources. */
  skills: PacketSkill[];
  lock: SkillsLock | null;
  sources: SkillSources | null;
}

/**
 * Write a run dir: the packet, its inputs and the frozen skills. The run dir
 * is the agent's cwd and must not sit inside the project. Adds to `warnings`.
 */
function prepareRunDir(
  deps: Deps,
  project: Project,
  adapter: AgentAdapter,
  plan: RunDirPlan,
  warnings: string[],
): { runDir: string; discoverable: Discoverable[] } {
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
  const runDir = path.join(root, plan.runId);
  const inRunDir = (rel: string): string => path.join(runDir, ...rel.split("/"));
  ensureDir(inRunDir(plan.candidateDir));
  writeJson(inRunDir("packet/work-packet.json"), plan.packet);
  writeFileAtomic(inRunDir("packet/prompt.md"), plan.prompt);
  for (const file of plan.texts) writeFileAtomic(inRunDir(file.to), file.text);
  for (const copy of plan.copies) {
    ensureDir(path.dirname(inRunDir(copy.to)));
    fs.copyFileSync(copy.from, inRunDir(copy.to));
  }
  for (const skill of plan.skills) {
    const entry = plan.lock?.skills[skill.id];
    if (!entry || !plan.sources) continue;
    const from = path.join(
      rootDir(project, plan.sources, entry.source.root),
      ...entry.source.path.split("/"),
    );
    copyFiles(
      from,
      inRunDir(skill.path),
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
  return { runDir, discoverable };
}

/**
 * Hand a prepared run to hc. The run state is already on disk, so whatever
 * happens here can be reconciled later by `collect`.
 */
async function startTerminal<T extends AnyRun>(
  deps: Deps,
  project: Project,
  prepared: T,
): Promise<T> {
  let run = prepared;
  const env: Record<string, string> = { [RUN_ENV]: run.run_id };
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
        { run_id: run.run_id },
      );
    }
    run = { ...run, hc: { version: hello.version, core_id: hello.core_id } };
    sent = true;
    const started = await hc.run({
      argv: run.argv,
      cwd: run.run_dir,
      name: run.terminal.name,
      labels: run.terminal.labels,
      env,
    });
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
  return run;
}

/** What `run` and `setup assist` report after handing a run to hc. Exit 3: the work is in progress. */
function dispatchResult(run: AnyRun, what: string, warnings: readonly string[]): CommandResult {
  const collect = `bungo collect --run ${run.run_id}`;
  const text =
    run.state === "dispatched"
      ? [
          `Dispatched ${what} as run ${run.run_id} (terminal ${run.terminal.address}).`,
          `The agent works in the background. Later: ${collect}`,
        ]
      : run.state === "delivery_uncertain"
        ? [
            `The connection dropped while starting run ${run.run_id}. It may or may not be running.`,
            `Do not start it again. Reconcile with: ${collect}`,
          ]
        : [
            `Run ${run.run_id} was not started: ${run.history[run.history.length - 1]?.note}`,
            `Fix the cause and run the same command again; a new attempt will be made.`,
          ];
  return {
    exit: 3,
    data: {
      run_id: run.run_id,
      attempt_id: attemptId(run),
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
  const runs: AnyRun[] =
    filter.run !== undefined
      ? [loadAnyRun(project, filter.run)]
      : filter.story !== undefined
        ? listRuns(project, filter.story)
        : [...listRuns(project), ...listSetupRuns(project)].sort((a, b) =>
            a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0,
          );
  const rows = runs.map((r) => ({
    run_id: r.run_id,
    story: isSetupRun(r) ? null : r.story,
    stage: isSetupRun(r) ? SETUP_SCOPE : r.stage,
    ...(isSetupRun(r) ? { setup_task: r.task } : {}),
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
        : rows.map(
            (r) =>
              `${r.run_id}  ${r.stage}/${r.setup_task !== undefined ? `${r.setup_task} (${r.role})` : r.role}  ${r.state}  ${r.last_note}`,
          ),
  };
}

function readCandidateJson(dir: string, file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

interface CollectSpec<T extends AnyRun> {
  required: readonly string[];
  optional: readonly string[];
  /** Problems with the main output file, judged once the listing is known to be safe. */
  contract: (candidateDir: string) => string[];
  /** Problems that do not come from the candidate dir itself. */
  environment: () => string[];
  /** What the host does once the candidate is frozen and held. */
  held: (
    run: T,
    frozen: string,
    at: string,
  ) => { run: T; lines: string[]; data: Record<string, unknown> };
  /** What to say when the run was collected before. */
  alreadyHeld: string;
}

/**
 * `bungo collect` (also `resume`): pick a run up again. Reconciles with hc,
 * checks the candidate dir, and freezes a valid candidate into host-owned
 * storage. Safe to repeat. Story runs and setup runs are collected the same
 * way; they differ in the contract and in what happens once the run is held.
 */
export async function cmdCollect(
  deps: Deps,
  projectDir: string | undefined,
  runId: string,
  options: { offline: boolean },
): Promise<CommandResult> {
  requireHost(deps.env, "Collecting a run");
  const project = openProject(projectDir ?? deps.cwd);
  const loaded = loadAnyRun(project, runId);
  if (isSetupRun(loaded))
    return collectRun(deps, project, loaded, options, setupCollectSpec(project, loaded));
  const role = roleDef(loaded.stage, loaded.role);
  const scored = scoresDrafts(stageDef(loaded.stage), role);
  return collectRun(deps, project, loaded, options, {
    required: role.required,
    optional: role.optional,
    contract: (candidateDir) => {
      const main = role.required[0];
      if (main === undefined || !main.endsWith(".json")) return [];
      const doc = readCandidateJson(candidateDir, main);
      return [
        ...validateContract(role.contract, doc, {
          goalId: loaded.goal_id,
          reviewTargets: loaded.review_targets.map(({ run_id: _ignored, ...rest }) => rest),
        }),
        ...(scored ? scoreProblems(project, loaded, doc) : []),
      ];
    },
    environment: () => {
      const story = loadStory(project, loaded.story);
      return story.revision === loaded.protected.story_revision &&
        hashFile(storyFile(project, loaded.story)) !== loaded.protected.story_sha256
        ? ["the story's ledger file changed while this run was in flight, without a host write"]
        : [];
    },
    held: (run, frozen) => {
      const next = loadContext(project, run.story).evaluator.derive().step;
      const judged = scored
        ? judgeRun(project, run, readCandidateJson(frozen, role.required[0] ?? ""))
        : null;
      return {
        run,
        lines: [
          ...(judged ? scoreLines(judged.view, judged.judgement) : []),
          ...describeStep(next),
        ],
        data: {
          next_action: next,
          ...(judged ? { verdict: judged.judgement.verdict, scores: judged.judgement.bars } : {}),
        },
      };
    },
    alreadyHeld: `Next: bungo next --story ${loaded.story}`,
  });
}

/** The project's standard, if it is still the one this run was given. */
function standardOfRun(project: Project, run: RunStateFile): StandardView | null {
  const standard = loadStandard(project);
  return standard && standardDigest(standard) === run.standard_sha256
    ? standardView(standard)
    : null;
}

function scoreProblems(project: Project, run: RunStateFile, doc: unknown): string[] {
  const view = standardOfRun(project, run);
  return view
    ? validateScores(doc, view)
    : [
        "the project's scoring standard changed since this review was dispatched; run the review again",
      ];
}

/**
 * Source refs recorded by the research this run reviewed, read from the
 * host's frozen copy of it. Evidence for a data-backed bar counts only when
 * it points at one of these: a reviewer cannot bring data of its own.
 */
function researchRefs(project: Project, run: RunStateFile): string[] {
  const docs: unknown[] = [];
  for (const target of run.review_targets) {
    const def = stageDef(run.stage).roles.find((r) => r.id === target.role);
    if (!def || def.contract !== "research") continue;
    const frozen = frozenDir(project, target.run_id);
    if (!exists(frozen) || candidateDigest(scanDir(frozen)) !== target.tree_sha256) continue;
    docs.push(readCandidateJson(frozen, def.required[0] ?? ""));
  }
  return evidenceRefs(docs);
}

/** The host's reading of a scored review. Null when the standard changed since it was dispatched. */
function judgeRun(
  project: Project,
  run: RunStateFile,
  doc: unknown,
): { view: StandardView; judgement: Judgement } | null {
  const view = standardOfRun(project, run);
  return view ? { view, judgement: judgeScores(doc, view, researchRefs(project, run)) } : null;
}

function scoreLines(view: StandardView, judgement: Judgement): string[] {
  return [
    `Scored against "${view.title}": ${judgement.verdict}.`,
    ...judgement.bars.map(
      (b) =>
        `  ${b.bar} [${b.kind}]: ${b.verdict}${b.host_note !== undefined ? ` — ${b.host_note}` : b.verdict === "fail" ? ` — ${b.notes}` : ""}`,
    ),
  ];
}

async function collectRun<T extends AnyRun>(
  deps: Deps,
  project: Project,
  loaded: T,
  options: { offline: boolean },
  spec: CollectSpec<T>,
): Promise<CommandResult> {
  let run = loaded;
  const runId = run.run_id;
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
    return done(0, [`Run ${runId} is already collected and held.`, spec.alreadyHeld]);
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
            `Run ${runId} never started (hc has no terminal for it). It is safe to start it again.`,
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

  const problems = verifyCandidate(entries, {
    required: spec.required,
    optional: spec.optional,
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
    problems.push(...spec.contract(candidateDir));
  }
  problems.push(...spec.environment());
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
  const after = spec.held(run, frozen, at);
  run = after.run;
  return done(
    0,
    [
      `Run ${runId} collected: candidate verified and held (tree ${tree.slice(0, 12)}).`,
      ...after.lines,
    ],
    { tree_sha256: tree, ...after.data },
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
  const scored = scoresDrafts(stageDef(run.stage), role);
  const contractProblems =
    main !== undefined && main.endsWith(".json")
      ? [
          ...validateContract(role.contract, doc, { goalId: run.goal_id, reviewTargets: targets }),
          ...(scored ? scoreProblems(project, run, doc) : []),
        ]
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
    standard_sha256: run.standard_sha256 ?? null,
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
  let judged: { view: StandardView; judgement: Judgement } | null = null;
  if (role.kind === "review") {
    // For a scored review the verdict is the host's reading of the scores:
    // a data-backed bar without evidence fails whatever the reviewer wrote.
    judged = scored ? judgeRun(project, run, doc) : null;
    const stated = statedTargetVerdicts(doc, targets);
    const verdicts = judged
      ? scoredTargetVerdicts(
          stated,
          judged.judgement,
          targets.map((t) => ({
            role: t.role,
            contract: roleDef(run.stage, t.role as RoleId).contract,
          })),
        )
      : stated;
    verdict = judged ? judged.judgement.verdict : (doc as { verdict: "pass" | "fail" }).verdict;
    const review: ReviewRecord = {
      type: "review",
      id,
      stage: run.stage,
      reviewer_role: run.role,
      reviewer_run_id: run.run_id,
      reviewer_attempt_id: attemptId(run),
      verdict: verdict as "pass" | "fail",
      targets: run.review_targets.map((t) => ({ ...t, verdict: verdicts[t.role] ?? "fail" })),
      ...(judged && run.standard_sha256 !== undefined
        ? { standard_sha256: run.standard_sha256, scores: judged.judgement.bars }
        : {}),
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
      ...(judged ? { scores: judged.judgement.bars } : {}),
      revision: story.revision,
      evidence,
      next_action: next,
    },
    text: [
      role.kind === "review"
        ? `Recorded the ${run.role}'s review of run ${runId}: ${verdict}.`
        : `Adopted run ${runId} (${run.role}, ${run.stage}).`,
      ...(judged ? scoreLines(judged.view, judged.judgement) : []),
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

function contradictionLines(flags: readonly FlagStatus[]): string[] {
  return flags.map(
    (f) =>
      `  ${f.id.slice(0, 12)}  voice: ${f.voice_sentence}\n      ${f.other_skill}: ${f.other_sentence}\n      problem: ${f.problem}\n      the reviewer suggests: ${f.recommendation}`,
  );
}

function proposalLines(proposals: readonly VoiceUpdateProposal[]): string[] {
  return proposals.map(
    (p) =>
      `${p.count} confirmed voice-log entries point the same way ("${p.direction}"). Consider updating the voice; then run \`bungo lock\` and \`bungo setup voice\`. Confirming the voice as it is also answers this.`,
  );
}

/** The latest setup run of a task whose candidate is held and not yet taken up by a person. */
function latestHeld(project: Project, task: SetupTaskId): SetupRunFile | null {
  const held = listSetupRuns(project, task).filter(
    (r) => r.state === "held" && r.tree_sha256 !== undefined,
  );
  return held[held.length - 1] ?? null;
}

/** Read a held setup candidate from host-owned storage, refusing one that changed since it was frozen. */
function frozenDoc(project: Project, run: SetupRunFile): unknown {
  const frozen = frozenDir(project, run.run_id);
  if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) {
    throw conflict(
      "frozen_changed",
      `The frozen candidate of run ${run.run_id} no longer matches its recorded digest. It will not be used.`,
    );
  }
  return readCandidateJson(frozen, setupTaskDef(run.task).required[0] ?? "");
}

interface SamplesReview extends ReviewOfRun {
  findings: { target?: string; problem?: string }[];
}

/** The setup task that reviews another setup task's candidate. */
function reviewTaskOf(task: SetupTaskId): SetupTaskId {
  const reviewer = SETUP_MODEL.find((t) => t.kind === "review" && t.reviews.includes(task));
  if (!reviewer) throw configError("invalid_setup_model", `No setup task reviews "${task}".`);
  return reviewer.id;
}

/**
 * The latest independent review of exactly this held proposal: a different
 * run, a different role, naming this attempt and these bytes. Null when none.
 */
function samplesReview(project: Project, samples: SetupRunFile): SamplesReview | null {
  const reviews: SamplesReview[] = [];
  for (const run of listSetupRuns(project, reviewTaskOf(samples.task))) {
    if ((run.state !== "held" && run.state !== "adopted") || run.tree_sha256 === undefined)
      continue;
    const targets = run.review_targets.map(({ run_id: _ignored, ...rest }) => rest);
    const doc = frozenDoc(project, run);
    if (validateReview(doc, targets).length > 0) continue;
    const review = doc as { verdict: "pass" | "fail"; findings: SamplesReview["findings"] };
    reviews.push({
      run_id: run.run_id,
      role: run.role,
      targets,
      verdict: review.verdict,
      findings: review.findings,
    });
  }
  return independentReview(
    {
      run_id: samples.run_id,
      role: samples.role,
      attempt_id: attemptId(samples),
      tree_sha256: samples.tree_sha256 as string,
    },
    reviews,
  );
}

/** The voice and the skills a voice-check run compared it with, read from disk; null when they changed since. */
function voiceCheckTexts(
  project: Project,
  run: SetupRunFile,
): { voice: SkillText; others: SkillText[] } | null {
  const voice = run.context.voice;
  const checked = run.context.checked ?? [];
  const lock = loadLock(project);
  if (!voice || !lock) return null;
  const all = [{ id: voice.skill, tree_sha256: voice.tree_sha256 }, ...checked];
  if (all.some((s) => lock.skills[s.id]?.tree_sha256 !== s.tree_sha256)) return null;
  const sources = loadSources(project);
  const ids = all.map((s) => s.id);
  if (verifyLock(lock, observeSkills(project, sources, ids), ids).length > 0) return null;
  return {
    voice: skillText(project, sources, { id: voice.skill, tree_sha256: voice.tree_sha256 }),
    others: checked.map((s) => skillText(project, sources, s)),
  };
}

function setupCollectSpec(project: Project, loaded: SetupRunFile): CollectSpec<SetupRunFile> {
  const task = setupTaskDef(loaded.task);
  const main = task.required[0] ?? "";
  return {
    required: task.required,
    optional: task.optional,
    contract: (candidateDir) => {
      const doc = readCandidateJson(candidateDir, main);
      switch (loaded.task) {
        case "samples":
          return validateSamples(doc);
        case "standard":
          return validateStandardProposal(doc);
        case "samples-review":
        case "standard-review":
          return validateReview(
            doc,
            loaded.review_targets.map(({ run_id: _ignored, ...rest }) => rest),
          );
        case "voice-log":
          return validateVoiceLogProposal(doc, loaded.context.refs ?? []);
        case "voice-check": {
          const expected = voiceCheckTexts(project, loaded);
          return expected
            ? validateVoiceCheck(doc, expected)
            : [
                "the voice or a skill it was compared with changed since this check was dispatched; run the check again",
              ];
        }
      }
    },
    environment: () => [],
    held: (run, frozen, at) => {
      switch (run.task) {
        case "samples":
          return {
            run,
            lines: [
              "The sample lines are held. They are not shown to anyone until an independent review passes.",
              "Next: bungo setup assist samples-review",
            ],
            data: {},
          };
        case "standard":
          return {
            run,
            lines: [
              "The proposed scoring standards are held. They are not shown to anyone until an independent review passes.",
              "Next: bungo setup assist standard-review",
            ],
            data: {},
          };
        case "samples-review":
        case "standard-review": {
          const review = readCandidateJson(frozen, main) as {
            verdict: "pass" | "fail";
            findings: { target?: string; problem?: string }[];
          };
          const words =
            run.task === "samples-review"
              ? { what: "the sample lines", choose: "choose", again: "samples (a new set)" }
              : {
                  what: "the proposed scoring standards",
                  choose: "standard",
                  again: "standard (a new proposal)",
                };
          return {
            run,
            lines:
              review.verdict === "pass"
                ? [
                    `The independent review of ${words.what} passed.`,
                    `Next, a person at a terminal: bungo setup ${words.choose}`,
                  ]
                : [
                    `The independent review of ${words.what} failed; they will not be shown:`,
                    ...review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`),
                    `Next: bungo setup assist ${words.again}`,
                  ],
            data: { verdict: review.verdict },
          };
        }
        case "voice-log":
          return {
            run,
            lines: [
              "The proposed voice-log entries are held. Nothing is recorded until a person confirms each one.",
              "Next, a person at a terminal: bungo setup log",
            ],
            data: {},
          };
        case "voice-check": {
          // Findings are recorded as flags right away: raising a flag needs no
          // confirmation, deciding one does.
          const voice = run.context.voice as { skill: string; tree_sha256: string };
          const setup = loadSetup(project);
          const sources = loadSources(project);
          const previous =
            setup.voiceCheck?.voice.skill === voice.skill
              ? contradictionStatus(project, sources, setup)
              : [];
          const record: VoiceCheckRecord = {
            schema: "bungo-voice-check-record/v1",
            voice,
            checked: run.context.checked ?? [],
            run_id: run.run_id,
            attempt_id: attemptId(run),
            recorded_at: at,
            flags: mergeFlags(
              previous,
              flagsFromCheck(readCandidateJson(frozen, main), voice.skill),
            ),
          };
          writeJson(setupFiles(project).voiceCheck, record);
          const recorded = saveRun(
            project,
            run,
            "adopted",
            `${record.flags.length} flag(s) recorded in ${SETUP_REL}/voice-check.json`,
            at,
          );
          const open = openContradictions(
            contradictionStatus(project, sources, { ...setup, voiceCheck: record }),
          );
          return {
            run: recorded,
            lines: [
              `Recorded the voice check: ${record.flags.length} contradiction(s) on record, ${open.length} undecided.`,
              ...contradictionLines(open),
              ...(open.length > 0
                ? [
                    "Undecided contradictions block composing the voice. A person decides each: bungo setup decide --flag <id prefix>",
                  ]
                : []),
            ],
            data: { flags: record.flags, unresolved: open.length },
          };
        }
      }
    },
    alreadyHeld: "Next: bungo setup status",
  };
}

/**
 * `bungo setup assist <task>`: dispatch one setup task to an agent. The
 * agent's candidate is a proposal. It becomes part of the project only
 * through the person: `setup choose`, `setup log`, `setup decide`.
 */
async function setupAssist(
  deps: Deps,
  project: Project,
  setup: Setup,
  options: SetupOptions,
): Promise<CommandResult> {
  const taskArg = options.task;
  if (taskArg === undefined || !isSetupTask(taskArg))
    throw configError(
      "unknown_setup_task",
      `setup assist needs a task: ${SETUP_TASKS.join(", ")}.`,
    );
  const modelProblems = setupModelProblems(SETUP_MODEL);
  if (modelProblems.length > 0)
    throw configError("invalid_setup_model", modelProblems.join("; "), modelProblems);
  const dryRun = options.dryRun === true;
  if (!dryRun) requireHost(deps.env, "Dispatching setup work");
  const task = setupTaskDef(taskArg);
  const shared = loadSharedLayer(project);
  const route = setupRoute(shared, task.role);
  if (!route) {
    throw configError(
      "no_route",
      `No agent route is configured for "${SETUP_SCOPE}.${task.role}" or "${task.role}" in ${RULES_DIR}/layers/shared.json. Add routing there; bungo does not pick a model.`,
    );
  }
  const adapter = adapterFor(route.kind);
  const earlier = listSetupRuns(project, task.id);
  const flying = earlier.find((r) => IN_FLIGHT.includes(r.state));
  if (flying) {
    throw notReady(
      "setup_run_in_flight",
      `Setup run ${flying.run_id} (${task.id}) is ${flying.state}. Pick it up first: bungo collect --run ${flying.run_id}`,
      { run_id: flying.run_id },
    );
  }

  const inputs: PacketInput[] = [];
  const texts: RunDirPlan["texts"] = [];
  const copies: RunDirPlan["copies"] = [];
  const context: SetupRunFile["context"] = {};
  let skills: PacketSkill[] = [];
  let goal: WorkPacket["goal"] = null;
  let reviewTargets: SetupRunFile["review_targets"] = [];
  let lock: SkillsLock | null = null;
  let sources: SkillSources | null = null;

  switch (task.id) {
    case "samples":
      if (!setup.goal)
        throw notReady(
          "setup_goal_missing",
          "Sample lines are written for the project's audience. Run `bungo setup goal` first.",
        );
      goal = {
        id: SETUP_DEFAULT_GOAL,
        answers: setup.goal.answers,
        recorded_at: setup.goal.recorded_at,
      };
      break;
    case "standard": {
      // Proposed from who the copy is for and what it should do, in the
      // person's words: one piece's confirmed goal, or the project's default.
      const from = standardGoal(project, setup, options.story);
      goal = { id: from.id, answers: from.answers, recorded_at: from.recorded_at };
      context.goal = from;
      break;
    }
    case "samples-review":
    case "standard-review": {
      const words =
        task.id === "samples-review"
          ? { code: "samples", what: "sample lines", make: "samples", choose: "choose" }
          : {
              code: "standard",
              what: "proposed scoring standards",
              make: "standard",
              choose: "standard",
            };
      const samples = latestHeld(project, task.reviews[0] as SetupTaskId);
      if (!samples)
        throw notReady(
          `${words.code}_missing`,
          `There are no collected ${words.what} to review. Run \`bungo setup assist ${words.make}\` and collect it first.`,
        );
      const reviewed = samplesReview(project, samples);
      if (reviewed) {
        throw notReady(
          `${words.code}_already_reviewed`,
          reviewed.verdict === "pass"
            ? `These ${words.what} already passed their independent review. A person can choose: \`bungo setup ${words.choose}\`.`
            : `These ${words.what} failed their independent review. Run \`bungo setup assist ${words.make}\` for a new set.`,
        );
      }
      if (samples.context.goal) {
        const from = samples.context.goal;
        goal = { id: from.id, answers: from.answers, recorded_at: from.recorded_at };
        context.goal = from;
      }
      // Refuses a frozen candidate that no longer matches its recorded digest.
      frozenDoc(project, samples);
      const frozen = frozenDir(project, samples.run_id);
      for (const entry of scanDir(frozen)) {
        if (entry.type !== "file" || entry.path === RESULT_FILE) continue;
        const to = `packet/inputs/${words.make}/${entry.path}`;
        copies.push({ from: path.join(frozen, ...entry.path.split("/")), to });
        inputs.push({
          name: `${words.make}/${entry.path}`,
          path: to,
          sha256: entry.sha256 as string,
        });
      }
      reviewTargets = [
        {
          role: samples.role,
          attempt_id: attemptId(samples),
          tree_sha256: samples.tree_sha256 as string,
          run_id: samples.run_id,
        },
      ];
      break;
    }
    case "voice-check": {
      const voiceSkill = options.skill ?? setup.voice?.skill;
      if (voiceSkill === undefined)
        throw configError(
          "skill_required",
          "setup assist voice-check needs --skill <id> before a voice is confirmed.",
        );
      lock = loadLock(project);
      const entry = lock?.skills[voiceSkill];
      if (!lock || !entry)
        throw conflict(
          "voice_not_locked",
          `Skill "${voiceSkill}" has no lock entry. Run \`bungo lock\` first.`,
        );
      if (entry.axis !== "style")
        throw configError(
          "voice_wrong_axis",
          `Skill "${voiceSkill}" is on the "${entry.axis}" axis; a voice belongs on "style".`,
        );
      const checked = skillsToCheck(lockedInfo(lock), voiceSkill);
      if (checked.length === 0)
        throw notReady(
          "nothing_to_check",
          "No principles or route skills are locked, so there is nothing to compare the voice with.",
        );
      sources = loadSources(project);
      const ids = [voiceSkill, ...checked.map((s) => s.id)];
      const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
      if (drift.length > 0) {
        throw conflict(
          "lock_drift",
          `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
          drift,
        );
      }
      const locked = lock;
      skills = ids.map((id) => {
        const item = locked.skills[id] as SkillsLock["skills"][string];
        return {
          id,
          axis: item.axis,
          why: "selected" as const,
          entry: item.entry,
          path: `packet/skills/${item.source.root}/${item.source.path}`,
          skill_sha256: item.skill_sha256,
          tree_sha256: item.tree_sha256,
        };
      });
      context.voice = { skill: voiceSkill, tree_sha256: entry.tree_sha256 };
      context.checked = checked;
      break;
    }
    case "voice-log": {
      const logged = new Set(setup.voiceLog.map((e) => e.origin.ref));
      const words = personWords(project, setup).filter((w) => !logged.has(w.ref));
      if (words.length === 0)
        throw notReady(
          "no_words",
          "Nothing a person said is on record that is not in the voice log already.",
        );
      const text = `${JSON.stringify(
        {
          schema: "bungo-person-words/v1",
          existing_directions: [...new Set(setup.voiceLog.map((e) => e.direction))],
          words,
        },
        null,
        2,
      )}\n`;
      const to = "packet/inputs/person-words.json";
      texts.push({ to, text });
      inputs.push({ name: "person-words", path: to, sha256: sha256(text) });
      context.refs = words.map((w) => w.ref);
      break;
    }
  }

  const now = deps.now().toISOString();
  const round = earlier.filter((r) => r.state === "held" || r.state === "adopted").length + 1;
  const attempt =
    earlier.filter((r) => r.round === round && (r.state === "failed" || r.state === "invalid"))
      .length + 1;
  const runId = `${now.slice(0, 10).replaceAll("-", "")}-${SETUP_SCOPE}-${task.id}-${deps.randomHex(8)}`;
  const nonce = deps.randomHex(32);
  const candidateDir = candidateRel(round, attempt);
  const { packet, package_sha256 } = buildSetupPacket({
    runId,
    round,
    attempt,
    nonce,
    task,
    route,
    hardRules: shared.hard_rules ?? [],
    skills,
    goal,
    inputs,
    reviewTargets: reviewTargets.map(({ run_id: _ignored, ...rest }) => rest),
    candidateDir,
  });
  const identity = { run_id: runId, round, attempt };
  const prompt = renderPrompt(packet, package_sha256, task.shape);
  const argv = adapter.buildArgv({
    model: route.model,
    effort: route.effort,
    // Only research looks things up; every other setup task works from its packet.
    permissions: { sandbox: "agent-default", network: task.role === "researcher" },
    firstMessage: `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`,
  });
  const what = `${task.role} for setup task ${task.id}`;
  if (dryRun) {
    return {
      exit: 0,
      data: { dry_run: true, packet, package_sha256, argv },
      text: [
        "Dry run: nothing was written and hc was not contacted.",
        `Would dispatch ${what} as ${attemptId(identity)}.`,
        `argv: ${JSON.stringify(argv)}`,
      ],
    };
  }

  const warnings: string[] = [];
  const { runDir, discoverable } = prepareRunDir(
    deps,
    project,
    adapter,
    { runId, candidateDir, packet, prompt, texts, copies, skills, lock, sources },
    warnings,
  );
  const run: SetupRunFile = {
    schema: "bungo-setup-run/v1",
    run_id: runId,
    task: task.id,
    role: task.role,
    round,
    attempt,
    nonce,
    package_sha256,
    state: "prepared",
    created_at: now,
    updated_at: now,
    run_dir: runDir,
    candidate_dir: candidateDir,
    route: packet.route,
    argv,
    terminal: {
      name: `bungo-${runId}-r${round}a${attempt}`,
      labels: {
        bungo_run: runId,
        bungo_attempt: attemptId(identity),
        bungo_stage: SETUP_SCOPE,
        bungo_task: task.id,
        bungo_role: task.role,
      },
    },
    skills,
    inputs: packet.inputs,
    review_targets: reviewTargets,
    discoverable,
    context,
    warnings,
    history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
  };
  writeJson(stateFile(project, runId), run);
  return dispatchResult(await startTerminal(deps, project, run), what, warnings);
}

/**
 * The goal a scoring standard is proposed for: the confirmed goal of one
 * piece when a story is named, else the project's default goal. Either way
 * it is something a person typed at a terminal.
 */
function standardGoal(
  project: Project,
  setup: Setup,
  storyId: string | undefined,
): NonNullable<SetupRunFile["context"]["goal"]> {
  if (storyId !== undefined) {
    const goals = loadStory(project, storyId).records.filter(
      (r): r is GoalRecord => r.type === "goal" && r.source?.kind === "human",
    );
    const goal = goals[goals.length - 1];
    if (!goal)
      throw notReady(
        "goal_missing",
        `Story "${storyId}" has no confirmed goal. A person records it with \`bungo goal --story ${storyId}\`.`,
      );
    return { id: goal.id, answers: goal.answers, recorded_at: goal.recorded_at, story: storyId };
  }
  if (!setup.goal)
    throw notReady(
      "goal_missing",
      "A scoring standard is proposed from who the copy is for and what it should do, in the person's words. " +
        "Record the project's default goal with `bungo setup goal`, or record one piece's goal with `bungo goal --story <id>` and pass `--story <id>` here.",
    );
  return {
    id: SETUP_DEFAULT_GOAL,
    answers: setup.goal.answers,
    recorded_at: setup.goal.recorded_at,
  };
}

function barLine(bar: Bar): string {
  return `     - ${bar.id} [${bar.kind}] ${bar.description}\n       passes when: ${bar.pass}${bar.evidence_source !== undefined ? `\n       evidence from: ${bar.evidence_source}` : ""}`;
}

export interface SetupOptions {
  /** `setup assist standard`: propose for this story's confirmed goal instead of the project's default. */
  story?: string;
  skill?: string;
  sentence?: string;
  /** `setup decide`: id prefix of the contradiction to decide. */
  flag?: string;
  /** `setup assist`: which task to hand to an agent. */
  task?: string;
  dryRun?: boolean;
}

export const SETUP_ACTIONS = [
  "status",
  "lint",
  "goal",
  "voice",
  "keep",
  "assist",
  "choose",
  "log",
  "decide",
  "standard",
] as const;

/**
 * `bungo setup <action>`: project setup for one channel and one language.
 * The person leads. `assist` hands a task to an agent, whose output is a
 * proposal; every other writing action needs the person at a terminal.
 */
export async function cmdSetup(
  deps: Deps,
  projectDir: string | undefined,
  action: string,
  options: SetupOptions,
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
    const contradictions = sources ? contradictionStatus(project, sources, setup) : [];
    const undecided = openContradictions(contradictions);
    const checkState: VoiceCheckState | null =
      voiceSkill !== undefined && lock !== null
        ? voiceCheckState(setup.voiceCheck, lockedInfo(lock), voiceSkill)
        : null;
    const checkCurrent = checkState === "current";
    const checkWords: Record<VoiceCheckState, string> = {
      current: "current",
      not_needed: "not needed (no principles or route skills are locked)",
      never_run: "never run: copy is blocked until `bungo setup assist voice-check` has run",
      stale: "out of date: copy is blocked until `bungo setup assist voice-check` has run again",
    };
    const proposals = voiceUpdateProposals(setup.voiceLog, setup.voice?.recorded_at ?? null);
    const setupRuns = listSetupRuns(project);
    const inFlight = setupRuns.filter((r) => IN_FLIGHT.includes(r.state));
    const waiting: string[] = [];
    for (const run of inFlight)
      waiting.push(
        `run ${run.run_id} (${run.task}) is ${run.state}: bungo collect --run ${run.run_id}`,
      );
    const samples = latestHeld(project, "samples");
    if (samples) {
      const review = samplesReview(project, samples);
      waiting.push(
        review === null
          ? "sample lines are held and not reviewed yet: bungo setup assist samples-review"
          : review.verdict === "pass"
            ? "sample lines passed their independent review; a person chooses: bungo setup choose"
            : "sample lines failed their independent review: bungo setup assist samples (a new set)",
      );
    }
    if (latestHeld(project, "voice-log"))
      waiting.push("proposed voice-log entries wait for a person: bungo setup log");
    const standard = loadStandard(project);
    const proposal = latestHeld(project, "standard");
    if (proposal) {
      const review = samplesReview(project, proposal);
      waiting.push(
        review === null
          ? "proposed scoring standards are held and not reviewed yet: bungo setup assist standard-review"
          : review.verdict === "pass"
            ? "proposed scoring standards passed their independent review; a person chooses: bungo setup standard"
            : "proposed scoring standards failed their independent review: bungo setup assist standard (a new proposal)",
      );
    }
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
            `  voice check: ${checkState === null ? "no voice named yet" : checkWords[checkState]}; ${contradictions.length} contradiction(s) on record, ${undecided.length} undecided`,
            ...contradictionLines(undecided),
            `  voice log: ${setup.voiceLog.length} confirmed entr${setup.voiceLog.length === 1 ? "y" : "ies"}`,
            ...(proposals.length > 0
              ? proposalLines(proposals).map((line) => `  voice update: ${line}`)
              : [
                  `  voice update: none proposed (needs ${VOICE_UPDATE_THRESHOLD} confirmed entries pointing the same way)`,
                ]),
            `  scoring standard: ${
              standard
                ? `"${standard.title}", ${standard.bars.length} bar(s) (${standard.bars.map((b) => b.id).join(", ")}), ${standard.source?.kind === "human" ? `chosen by a person ${standard.recorded_at ?? ""}`.trim() : "written into the rules dir by hand"}`
                : "none; scored work is not started without one. bungo has no standard of its own: bungo setup assist standard"
            }`,
            ...waiting.map((line) => `  waiting: ${line}`),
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
        voice_check: setup.voiceCheck
          ? { run_id: setup.voiceCheck.run_id, current: checkCurrent }
          : null,
        voice_check_state: checkState,
        contradictions,
        contradictions_unresolved: undecided.length,
        voice_log_entries: setup.voiceLog.length,
        voice_update_proposals: proposals,
        standard: standard
          ? {
              title: standard.title,
              sha256: standardDigest(standard),
              bars: standard.bars,
              chosen_by_person: standard.source?.kind === "human",
            }
          : null,
        waiting,
      },
      text,
    };
  }

  if (action === "assist") return setupAssist(deps, project, setup, options);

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
    const undecided =
      setup.voiceCheck?.voice.skill === voiceSkill
        ? openContradictions(contradictionStatus(project, sources, setup))
        : [];
    if (undecided.length > 0) {
      throw checkFailed(
        "voice_contradictions_unresolved",
        `${undecided.length} contradiction(s) between the voice and other skills are undecided. Decide each one first with \`bungo setup decide --flag <id prefix>\`:\n${contradictionLines(undecided).join("\n")}`,
        undecided,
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

  if (action === "choose") {
    requirePerson(deps.human, deps.env, "Recording which sample lines you prefer");
    const samples = latestHeld(project, "samples");
    if (!samples)
      throw notReady(
        "samples_missing",
        "No sample lines are waiting. An agent can propose some: `bungo setup assist samples`.",
      );
    const review = samplesReview(project, samples);
    if (!review)
      throw notReady(
        "samples_not_reviewed",
        "The sample lines have not passed an independent review, so they are not shown. Run `bungo setup assist samples-review` and collect it first.",
      );
    if (review.verdict !== "pass") {
      throw checkFailed(
        "samples_review_failed",
        `The sample lines failed their independent review, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup assist samples\` for a new set.`,
        review.findings,
      );
    }
    const doc = frozenDoc(project, samples);
    const contract = validateSamples(doc);
    if (contract.length > 0)
      throw checkFailed("contract", `The sample lines are not valid: ${contract.join("; ")}`);
    const pairs = (doc as SamplesDoc).pairs;
    deps.human.say(
      `${pairs.length} pair(s) of sample lines, written by an agent and reviewed independently. Both lines of a pair say the same thing; pick the one that sounds more like how you want this project to speak.`,
    );
    const entries: VoiceLogEntry[] = [];
    for (const pair of pairs) {
      deps.human.say(
        `${pair.id}: ${pair.says}\n  a) ${pair.a.text}   [${pair.a.trait}]\n  b) ${pair.b.text}   [${pair.b.trait}]`,
      );
      const answer = await deps.human.ask("Type a, b or neither. You can add why.");
      const choice = parseChoice(answer);
      if (choice === null)
        throw notReady(
          "choice_unclear",
          `"${answer}" is not a, b or neither. Nothing was recorded.`,
        );
      if (choice === "skip") continue;
      entries.push({
        id: `vl-${deps.randomHex(8)}`,
        kind: "choice",
        direction: pair[choice].trait,
        words: pair[choice].text,
        origin: {
          run_id: samples.run_id,
          pair: pair.id,
          chosen: choice,
          review_run_id: review.run_id,
        },
        confirmation: answer,
        source: HUMAN_SOURCE,
        recorded_at: at,
      });
    }
    const log: VoiceLogFile = {
      schema: "bungo-voice-log/v1",
      entries: [...setup.voiceLog, ...entries],
    };
    if (entries.length > 0) writeJson(files.voiceLog, log);
    saveRun(project, samples, "adopted", `${entries.length} choice(s) recorded by a person`, at);
    const proposals = voiceUpdateProposals(log.entries, setup.voice?.recorded_at ?? null);
    return {
      exit: 0,
      data: { recorded: entries, voice_update_proposals: proposals },
      text: [`Recorded ${entries.length} choice(s) in the voice log.`, ...proposalLines(proposals)],
    };
  }

  if (action === "standard") {
    requirePerson(deps.human, deps.env, "Choosing the project's scoring standard");
    const proposal = latestHeld(project, "standard");
    if (!proposal)
      throw notReady(
        "standard_missing",
        "No proposed scoring standards are waiting. An agent can propose some: `bungo setup assist standard`.",
      );
    const review = samplesReview(project, proposal);
    if (!review)
      throw notReady(
        "standard_not_reviewed",
        "The proposed scoring standards have not passed an independent review, so they are not shown. Run `bungo setup assist standard-review` and collect it first.",
      );
    if (review.verdict !== "pass") {
      throw checkFailed(
        "standard_review_failed",
        `The proposed scoring standards failed their independent review, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup assist standard\` for a new proposal.`,
        review.findings,
      );
    }
    const doc = frozenDoc(project, proposal);
    const contract = validateStandardProposal(doc);
    if (contract.length > 0)
      throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
    const shown = orderCandidates((doc as StandardProposal).candidates);
    deps.human.say(
      `${shown.length} scoring standards, proposed by an agent and reviewed independently. A standard says what a draft is scored against before it comes to you; it never replaces your approval.`,
    );
    for (const [i, candidate] of shown.entries()) {
      deps.human.say(
        `${i + 1}) ${candidate.title}${candidate.recommended === true ? "   (recommended)" : ""}\n   why: ${candidate.reason}\n${candidate.bars.map(barLine).join("\n")}`,
      );
    }
    const answer = await deps.human.ask(
      "Which one do you choose? Type its number, or none. You can add why.",
    );
    const choice = parseStandardChoice(answer, shown);
    if (choice === null)
      throw notReady(
        "choice_unclear",
        `"${answer}" is not one of the numbers shown, or none. Nothing was recorded.`,
      );
    if (choice === "none") {
      saveRun(project, proposal, "adopted", "a person chose none of the proposed standards", at);
      return {
        exit: 0,
        data: { recorded: null },
        text: [
          "Nothing was recorded; the project's scoring standard is unchanged.",
          "For a new proposal: bungo setup assist standard",
        ],
      };
    }
    // Confirm or tweak: each bar stays, goes, or gets the person's own pass criterion.
    const bars: Bar[] = [];
    const tweaks: StandardTweak[] = [];
    for (const bar of choice.bars) {
      deps.human.say(barLine(bar));
      const typed = await deps.human.ask(
        `Bar "${bar.id}": press Enter to keep it, type drop to leave it out, or type your own pass criterion.`,
      );
      const parsed = parseBarAnswer(typed);
      if (parsed.change === "dropped")
        tweaks.push({ bar: bar.id, change: "dropped", verbatim: typed });
      else if (parsed.change === "pass_rewritten") {
        bars.push({ ...bar, pass: parsed.pass });
        tweaks.push({ bar: bar.id, change: "pass_rewritten", verbatim: typed });
      } else bars.push(bar);
    }
    if (bars.length === 0)
      throw notReady("standard_empty", "A standard needs at least one bar. Nothing was recorded.");
    const confirm = await deps.human.ask(
      `Record "${choice.title}" with ${bars.length} bar(s) (${bars.map((b) => b.id).join(", ")}) as this project's scoring standard? Type yes to record.`,
    );
    if (confirm.trim().toLowerCase() !== "yes")
      throw notReady("standard_declined", "Not recorded.");
    const before = loadStandard(project);
    const standard: ScoringStandard = parseStandard(
      {
        ...standardView({
          schema: STANDARD_SCHEMA,
          title: choice.title,
          reason: choice.reason,
          bars,
        }),
        origin: {
          run_id: proposal.run_id,
          candidate: choice.id,
          recommended: choice.recommended === true,
          review_run_id: review.run_id,
          goal_ref: proposal.context.goal?.id ?? "",
        },
        tweaks,
        confirmation: answer,
        source: HUMAN_SOURCE,
        recorded_at: at,
      },
      STANDARD_REL,
    );
    writeJson(files.standard, standard);
    saveRun(project, proposal, "adopted", `a person chose "${choice.id}"`, at);
    return {
      exit: 0,
      data: { standard, sha256: standardDigest(standard) },
      text: [
        `Recorded the project's scoring standard in ${STANDARD_REL}: "${standard.title}", ${bars.length} bar(s).`,
        ...(before && standardDigest(before) !== standardDigest(standard)
          ? ["Work that was scored against the previous standard is now stale."]
          : []),
        "Passing it never publishes anything: your approval is still asked for before that.",
      ],
    };
  }

  if (action === "log") {
    requirePerson(deps.human, deps.env, "Recording voice-log entries");
    const run = latestHeld(project, "voice-log");
    if (!run)
      throw notReady(
        "no_proposals",
        "No proposed voice-log entries are waiting. An agent can propose some: `bungo setup assist voice-log`.",
      );
    const doc = frozenDoc(project, run);
    const contract = validateVoiceLogProposal(doc, run.context.refs ?? []);
    if (contract.length > 0)
      throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
    const onRecord = new Map(personWords(project, setup).map((w) => [w.ref, w]));
    const entries: VoiceLogEntry[] = [];
    deps.human.say(
      "An agent proposes these voice-log entries from words you already said. Only what you confirm is recorded.",
    );
    for (const proposal of (doc as { entries: VoiceLogProposal[] }).entries) {
      const words = onRecord.get(proposal.source_ref);
      if (!words) {
        deps.human.say(`Skipped: the record ${proposal.source_ref} is no longer there.`);
        continue;
      }
      deps.human.say(
        `You said (${words.ref}):\n  ${words.text}\nProposed direction: ${proposal.direction}\nThe agent's note: ${proposal.note}`,
      );
      const answer = await deps.human.ask(
        "Record this in the voice log? Type yes, or `direction: <your words>` to file it under a different direction. Anything else skips it.",
      );
      const parsed = parseLogAnswer(answer, proposal.direction);
      if (!parsed.record) continue;
      entries.push({
        id: `vl-${deps.randomHex(8)}`,
        kind: "feedback",
        direction: parsed.direction,
        words: words.text,
        origin: { run_id: run.run_id, ref: words.ref },
        agent_note: proposal.note,
        confirmation: answer,
        source: HUMAN_SOURCE,
        recorded_at: at,
      });
    }
    const log: VoiceLogFile = {
      schema: "bungo-voice-log/v1",
      entries: [...setup.voiceLog, ...entries],
    };
    if (entries.length > 0) writeJson(files.voiceLog, log);
    saveRun(project, run, "adopted", `${entries.length} entr(ies) confirmed by a person`, at);
    const proposals = voiceUpdateProposals(log.entries, setup.voice?.recorded_at ?? null);
    return {
      exit: 0,
      data: { recorded: entries, voice_update_proposals: proposals },
      text: [
        `Recorded ${entries.length} voice-log entr${entries.length === 1 ? "y" : "ies"}.`,
        ...proposalLines(proposals),
      ],
    };
  }

  if (action === "decide") {
    requirePerson(deps.human, deps.env, "Recording your decision about a contradiction");
    if (options.flag === undefined)
      throw configError(
        "flag_required",
        "setup decide needs --flag <id prefix>. See `bungo setup status`.",
      );
    const sources = loadSources(project);
    const hits = openContradictions(contradictionStatus(project, sources, setup)).filter((f) =>
      f.id.startsWith(options.flag as string),
    );
    const flag = hits[0];
    if (!flag || hits.length > 1) {
      throw configError(
        "flag_not_found",
        `"${options.flag}" does not name exactly one undecided contradiction. See \`bungo setup status\`.`,
      );
    }
    deps.human.say(
      `The voice and "${flag.other_skill}" disagree:\n  voice: ${flag.voice_sentence}\n  ${flag.other_skill}: ${flag.other_sentence}\nProblem: ${flag.problem}\nThe reviewer suggests: ${flag.recommendation}`,
    );
    const verbatim = await deps.human.ask(
      "What do you decide? Answer in your own words: for example that both stay as they are, or which one gives way.",
    );
    if (verbatim.trim() === "")
      throw notReady("decision_empty", "No answer was typed. Nothing was recorded.");
    const file: VoiceCheckDecisionFile = {
      schema: "bungo-voice-check-decisions/v1",
      decisions: [
        ...setup.decisions,
        {
          flag_id: flag.id,
          voice_skill: (setup.voiceCheck as VoiceCheckRecord).voice.skill,
          voice_sentence: flag.voice_sentence,
          other_skill: flag.other_skill,
          other_sentence: flag.other_sentence,
          verbatim,
          source: HUMAN_SOURCE,
          recorded_at: at,
        },
      ],
    };
    writeJson(files.decisions, file);
    return {
      exit: 0,
      data: { decided: flag },
      text: [
        "Recorded. This pair of sentences will not be flagged again unless the wording of either one changes.",
      ],
    };
  }

  throw configError(
    "unknown_action",
    `Unknown setup action "${action}". Use ${SETUP_ACTIONS.join(", ")}.`,
  );
}
