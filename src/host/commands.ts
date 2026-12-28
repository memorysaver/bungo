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
import {
  adapterFor,
  type AgentAdapter,
  resolvePermissionMode,
  SCRUBBED_ENV,
} from "../adapters/index.ts";
import {
  addedGatesFor,
  type Composition,
  composeFeel,
  composeReframer,
  composeRules,
  compoundingThreshold,
  fillCaps,
  offerOnIterate,
  proposeOnAccept,
  invocationLayer,
  type LayerRules,
  offeredTechniques,
  REFRAME_ROUTE_KEYS,
  techniqueLayer,
  type ResolvedGenre,
  type ResolvedModules,
  resolveGenre,
  resolveModules,
  resolveScriptType,
  type ResolvedScriptType,
  resolveVideoPromptSlots,
  type ResolvedVideoPromptSlots,
  agentTimeouts,
  parseLayer,
  reviewLoopCap,
  type RouteSpec,
  SETUP_ROUTE_FALLBACK,
  setupRouteChoice,
  storyBrief,
} from "../core/compose.ts";
import {
  type ContentPick,
  contentPick,
  matchEditText,
  matchItemText,
  normalizeItemText,
} from "../core/picks.ts";
import {
  attemptId,
  candidateDigest,
  DEFAULT_CANDIDATE_LIMITS,
  judgeCompletion,
  statedTargetVerdicts,
  validateContract,
  checkResult,
  validateReview,
  verifyCandidate,
} from "../core/contracts.ts";
import { type AxisFlag, unresolved } from "../core/axislint.ts";
import {
  BRIEF_FILE,
  briefView,
  checkBrief,
  ownWords,
  claimsOf,
  EXPLAIN_OR_LEAVE_OUT,
  gapReason,
  readerOf,
  readerValueOf,
  type CheckedClaim,
  type RoundBrief,
  TERM_PROBLEM_TEXT,
  validateBrief,
} from "../core/brief.ts";
import { digestJson, sha256, treeDigest } from "../core/digest.ts";
import { type EarlierWords, earlierWords } from "../core/earlier.ts";
import {
  applyRecheck,
  checkFill,
  fetchedName,
  FILL_FILE,
  type FillGap,
  type FillOutcome,
  fillView,
  gapsToFill,
  PASSAGE_PROBLEM_TEXT,
  RECHECK_FILE,
  renderFetched,
  type RoundFill,
  snapshotNames,
  unfetched,
  UNFILLED_TEXT,
  validateFill,
  validateRecheck,
} from "../core/fill.ts";
import {
  type AcceptanceRecord,
  OWN_TEXT_VARIANT,
  type Direction,
  directionLabel,
  type DraftRecord,
  leftOut,
  type LeftOut,
  draftReviewShape,
  type DraftReviewDoc,
  type DraftRunRef,
  draftPlan,
  draftPlanProblems,
  type DraftState,
  draftState,
  draftStep,
  type HabitCheck,
  habitOf,
  openQuestionsOf,
  type DraftStepDef,
  type DraftStepId,
  type FactCheckDoc,
  parseDirection,
  parseVariant,
  principlesUpdate,
  type ReactionRecord,
  rewriteBrief,
  terminalName,
  validateDraftReview,
  validateFactCheck,
  validateOutline,
  validateVariants,
  WRITE_SHAPE_WITH_BASE,
  checkBaseChanges,
  type CheckedBaseChange,
  type ChosenDirection,
  type Variant,
  variantsOf,
} from "../core/draft.ts";
import {
  type AnchorLine,
  anchoredEntries,
  anchorReason,
  checkAnchors,
  disowned,
  EXTRACTION_SHAPE,
  extractionOf,
  type ExtractionRef,
  FEEDBACK_FIELDS,
  feedbackBrief,
  feedbackConfirmed,
  type FeedbackEntry,
  type FeedbackField,
  feedbackOf,
  type FeedbackRecord,
  FIELD_TEXT,
  isAccumulating,
  kindsToCompare,
  materialReadings,
  parseAddition,
  reviewFeedbackOf,
  reviewRhetoricOf,
  type RhetoricAnchor,
  type Seed,
  seedReason,
  unconfirmedReplays,
  validateExtraction,
} from "../core/feedback.ts";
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
  applyModules,
  assertModel,
  DIRECTION_KIND,
  FEEL_ROLE,
  FEEL_SCOPE,
  FETCHED_KIND,
  looksLikeDraft,
  REFRAME_ROLE,
  PRIOR_DRAFT_KIND,
  BASE_DRAFT_KIND,
  VERBATIM_KIND,
  draftKindProblem,
  isDraftKind,
  GOAL_QUESTION_TEXT,
  GOAL_QUESTIONS,
  type GoalQuestion,
  LANGUAGE_FORMAT,
  PROJECT_QUESTION_TEXT,
  SETUP_GOAL_COMMAND,
  isRole,
  isStage,
  type ModuleId,
  MODULES,
  RESULT_FILE,
  type RoleId,
  roleDef,
  scoresDrafts,
  STAGE_MODEL,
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
  type MaterialRemovalRecord,
  type NextStep,
  type ReplaySource,
  type ReviewRecord,
  type StageGoal,
  type Story,
  type FetchedProvenance,
  fromPerson,
  goalFallbacks,
  latestGoal,
  type PersonSource,
  type RelayedSource,
  type StoryMaterial,
  deciderText,
  type DirectionDecider,
  type LimitsRecord,
} from "../core/next.ts";
import {
  ALIGNMENT_FILE,
  type Alignment,
  alignmentShape,
  buildFrameSheet,
  cameraCheckOf,
  cameraLine,
  checkCinematography,
  CINEMATOGRAPHY_SHOT_BOOK_STEP,
  CINEMATOGRAPHY_STEP,
  checkScriptFacts,
  checkVoiceMarkers,
  continuityOf,
  fluencyCheckOf,
  FRAME_SHEET_FILE,
  FRAMES_FILE,
  framesCheckOf,
  latestReactionToRewrite,
  type LockCards,
  markersOf,
  newRewriteRecord,
  REWRITE_SCRIPT_SHAPE_VIDEO,
  REWRITE_STEPS,
  rewriteStep,
  type RewriteRecord,
  scenesOf,
  soundIn,
  beatsIn,
  spokenIn,
  SCRIPT_FILE,
  type Script,
  scriptOf,
  scriptText,
  soundCheckOf,
  textListOf,
  validateAlignment,
  validateFrames,
  validateLockCards,
  validateScript,
  videoPromptCheckOf,
} from "../core/rewrite.ts";
import {
  bibleDigest,
  bibleOf,
  checkContinuity,
  episodeOf,
  latestAcceptedSeries,
  latestReactionToSeries,
  newSeriesRecord,
  SERIES_BIBLE_FILE,
  SERIES_REVIEW_FILE,
  SERIES_STEPS,
  seriesStep,
  type SeriesBible,
  type SeriesRecord,
  type SeriesReview,
  validateBible,
  validateSeriesReview,
} from "../core/series.ts";
import {
  buildDraftPacket,
  buildFeelPacket,
  buildPacket,
  buildSetupPacket,
  CONTRACT_HINTS,
  draftBounds,
  type PacketBrief,
  type PacketDraft,
  type PacketEarlier,
  type PacketFeedback,
  type PacketFetched,
  type PacketFill,
  type PacketRecheck,
  type PacketGenre,
  type PacketTechniques,
  type PacketInput,
  type PacketReframe,
  buildReframePacket,
  type PacketRevision,
  type PacketSkill,
  renderPrompt,
  SETUP_DEFAULT_GOAL,
  type WorkPacket,
} from "../core/packet.ts";
import {
  type AuditDecision,
  type AuditDecisionFile,
  type AuditDecisionInput,
  type AcceptanceWords,
  acceptanceRef,
  auditDecisionRef,
  type AuditFinding,
  auditFindings,
  composedBy,
  conflictFlags,
  type ConvergenceOffer,
  directionRef,
  offerLines,
  pendingConvergence,
  pendingParts,
  type PersonDirection,
  type PrincipleConflictDecision,
  type PrincipleConflictDecisionFile,
  type PrincipleConflictFlag,
  type PrincipleConflictRecord,
  type PrinciplesAuditRecord,
  principleSections,
  type ProposalStage,
  validatePrinciplesAudit,
} from "../core/convergence.ts";
import {
  applyPrincipleEdit,
  currentDecision,
  decisionId,
  type DecisionState,
  decisionStates,
  askedAgain,
  type DroppedEdit,
  droppedEdits,
  editOutcomes,
  repeatedEdits,
  heldBackFindings,
  editsOf,
  editVerdictProblems,
  type FlagStatus,
  flagsFromCheck,
  independentReview,
  isSetupTask,
  linkedGroups,
  mergeFlags,
  openContradictions,
  parseChoice,
  parseLogAnswer,
  pointsSinceUpdate,
  type PrincipleEdit,
  type PrinciplesUpdate,
  type PrinciplesUpdateFile,
  reactionsSinceUpdate,
  type ReviewOfRun,
  type SamplesDoc,
  scopedSentences,
  SETUP_MODEL,
  SETUP_SCOPE,
  SETUP_TASKS,
  setupModelProblems,
  setupTaskDef,
  type SetupTaskId,
  type SkillText,
  skillsToCheck,
  validatePrinciplesProposal,
  validateSamples,
  validateVoiceCheck,
  validateVoiceLogProposal,
  VOICE_UPDATE_THRESHOLD,
  voiceCheckScope,
  type VoiceCheckDecision,
  type VoiceCheckDecisionFile,
  type VoiceCheckFlag,
  type VoiceCheckRecord,
  type VoiceCheckState,
  voiceCheckState,
  type VoiceLogEntry,
  type VoiceLogFile,
  type VoiceLogProposal,
  type VoiceUpdateProposal,
  voiceUpdateProposals,
} from "../core/setup.ts";
import { closestIds } from "../core/suggest.ts";
import {
  findInParts,
  isReframeFrom,
  latestReframe,
  MAX_MEANING,
  type NothingReason,
  NOTHING_TEXT,
  type ProposedTerm,
  proposalOf,
  proposedText,
  REFRAME_FROM,
  REFRAME_SHAPE,
  REFRAME_TERMS,
  type ReframeBriefTerm,
  type ReframeFrom,
  type ReframeProposal,
  type ReframeRecord,
  type ReframeSource,
  type ReframeTerm,
  reframeBrief,
  reframesInForce,
  reviewReframeOf,
  sourceKey,
  validateReframeProposal,
  type WordsPart,
  wordsName,
  wordsSha256,
} from "../core/reframe.ts";
import {
  type BankTerm,
  TERM_BANK,
  TERM_CATEGORIES,
  termCategory,
  termText,
} from "../core/terms.ts";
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
  type StandardCandidate,
  type StandardPick,
  type StandardTweak,
  type StandardView,
  standardView,
  validateScores,
  validateStandardProposal,
} from "../core/standard.ts";
import {
  type HcClient,
  HcRpcError,
  type HcRunResult,
  type HcTerminal,
  HcTransportError,
  REQUIRED_METHODS,
} from "../hc/client.ts";
import { hcVersionWarning } from "../hc/version.ts";
import { CRAFT_REFERENCES } from "../skill/index.ts";
import {
  buildVideoPrompt,
  promptReviewOf,
  sectionKeys,
  VIDEO_ALIGNMENT_FILE,
  VIDEO_PROMPT_FILE,
  VIDEO_PROMPT_JSON_FILE,
  VIDEO_FINAL_FILE,
  type VideoPrompt,
  type VideoPromptFinalRecord,
  type VideoPromptRecord,
  promptCharacters,
  videoPromptsOf,
} from "../core/videoprompt.ts";
import { checkFinalPrompt } from "../core/finalprompt.ts";
import {
  alignmentMarkdown,
  inThisFormat,
  targetShare,
  outsideSeconds,
  targetWarnings,
  withinTarget,
  type Told,
  toldBoth,
  VIDEO_TARGET,
} from "../core/videoparts.ts";
import { fmtSeconds } from "../core/videoscript.ts";
import { clock, elapsed, stamp } from "./clock.ts";
import { type Discoverable, scanDiscoverable } from "./discover.ts";
import {
  copyFiles,
  ensureDir,
  exists,
  hashFile,
  listFiles,
  listSkillFiles,
  readJson,
  readJsonIfExists,
  readSkillFile,
  scanDir,
  writeFileAtomic,
  writeJson,
} from "./fsio.ts";
import {
  HUMAN_SOURCE,
  type HumanInput,
  relayedSource,
  requireHost,
  requirePerson,
  requireRelay,
  RUN_ENV,
  sourceText,
} from "./human.ts";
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
  checkId,
  type HcConfig,
  hcConfig,
  LEDGER_DIR,
  listStoryIds,
  loadLayers,
  loadLock,
  loadSharedLayer,
  loadStories,
  loadStory,
  loadWorkflow,
  materialRel,
  openProject,
  type Project,
  ROADMAP_DIR,
  RULES_DIR,
  STATE_DIR,
  storyFile,
  updateStory,
  workflowRel,
} from "./project.ts";
import {
  type AnyRun,
  candidateRel,
  type DirIdentity,
  type DraftRunFile,
  type FeelRunFile,
  frozenDir,
  type ReframeRunFile,
  isDraftRun,
  isFeelRun,
  isReframeRun,
  isSetupRun,
  listDraftRuns,
  listFeelRuns,
  listReframeRuns,
  listRuns,
  listSetupRuns,
  loadAnyRun,
  loadRun,
  type RunLimits,
  type RunStateFile,
  runsRoot,
  saveRun,
  type StartFailure,
  type SetupRunFile,
  stateFile,
  summarize,
} from "./runs.ts";
import {
  checkSetup,
  contradictionStatus,
  GOAL_PARTIAL_REL,
  loadSetup,
  loadStandard,
  personWords,
  type PersonWords,
  type Setup,
  type SetupGoalPartial,
  type SetupGoalContribution,
  SETUP_REL,
  type SetupGoal,
  setupFiles,
  type SetupVoice,
  skillMarkdown,
  STANDARD_REL,
  skillText,
  voiceFlags,
  type WaiverFile,
  type WaiverRecord,
} from "./setup.ts";
import { brief, confirm, heading, keepEditDelete, recorded, yesNo } from "./ux.ts";
import {
  confirmStarted,
  retryUnavailable,
  screenTail,
  WATCH_DEFAULTS,
  waitForResult,
} from "./watch.ts";
import {
  effectsOf,
  latestTechniqueChoice,
  matchEffects,
  parseTechnique,
  type HistoryStory,
  type PersonText,
  type Suggestion,
  type SuggestResult,
  suggestionLines,
  suggestTechniques,
  type Technique,
  type TechniqueChoiceRecord,
  type TechniqueItem,
} from "../core/technique.ts";
import {
  makeBuild,
  makeHandoff,
  makeReaction,
  makeRelease,
  productionLine,
  productionRecordsOf,
  type ProductionRecord,
} from "../core/production.ts";
import {
  buildRecord,
  arg,
  flag,
  legacyNames,
  recordedChange,
  checkChange,
  derive as deriveWorkflow,
  inScope,
  type MissingRecord,
  notWorkflowRecord,
  parseStage,
  type PieceView,
  scopeFlag,
  scopeText,
  staleFor,
  stageLine,
  viewPiece,
  type WorkflowChange,
  type WorkflowEdit,
  type WorkflowRecord,
  type WorkflowScope,
} from "../core/workflow.ts";

export interface Deps {
  cwd: string;
  env: Record<string, string | undefined>;
  home: string;
  now: () => Date;
  /** Random lowercase hex of the given length. */
  randomHex: (length: number) => string;
  connectHc: (config: HcConfig) => Promise<HcClient>;
  human: HumanInput;
  /** Wait between two looks at a terminal. */
  sleep: (ms: number) => Promise<void>;
  /** Lines shown while a long command works. They go to stderr; the result goes to stdout. */
  progress: (line: string) => void;
  /** The zone times are shown in. The system's own when absent. */
  timeZone?: string;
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
  /** The genre the story is written in; null when no layer names one. */
  genre: ResolvedGenre | null;
  /** Which optional modules are on for this story. */
  modules: ResolvedModules;
  /** What the piece is about; null when neither the story nor its layer says. */
  topic: string | null;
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
  const genre = resolveGenre(layers);
  const modules = resolveModules(layers, genre);
  const evaluator = createEvaluator({
    story,
    runs: runs.map(summarize),
    compositionDigest: (stage, role) => compose(stage, role).sha256,
    addedGates: (stage) => addedGatesFor(layers, stage),
    maxRounds,
    standardDigest: standard ? standardDigest(standard) : null,
    ...projectGoalFor(project),
    // Optional modules that are off take their stage, or their role, out of the staged path.
    model: applyModules(STAGE_MODEL, modules.switches),
  });
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  return {
    project,
    story,
    layers,
    lock,
    runs,
    compose,
    evaluator,
    standard,
    maxRounds,
    genre,
    modules,
    topic,
  };
}

/**
 * The project's default goal as a stage reads it (D-102): a person's own
 * words confirm the goal gate of a piece that has no goal of its own. Null
 * when the project has none. A setup file that cannot be read says nothing:
 * the gate then asks for the piece's own goal, as before.
 */
function projectGoalFor(project: Project): { projectGoal?: StageGoal | null } {
  let setup: Setup;
  try {
    setup = loadSetup(project);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return {};
  }
  return {
    projectGoal:
      setup.goal && fromPerson(setup.goal.source)
        ? {
            id: SETUP_DEFAULT_GOAL,
            answers: setup.goal.answers,
            recorded_at: setup.goal.recorded_at,
          }
        : null,
  };
}

function packetGenre(genre: ResolvedGenre | null): PacketGenre | null {
  return genre
    ? {
        id: genre.id,
        ...(genre.kind !== undefined ? { kind: genre.kind } : {}),
        ...(genre.description !== undefined ? { description: genre.description } : {}),
      }
    : null;
}

function moduleLine(modules: ResolvedModules): string {
  return MODULES.map(
    (id) =>
      `${id} ${modules.switches[id] ? "on" : "off"}${modules.from[id] === "off by default" ? "" : ` (${modules.from[id]})`}`,
  ).join(" · ");
}

/** The module a stage of the staged path belongs to, when it is one that can be off. */
const STAGE_MODULE: Partial<Record<StageId, ModuleId>> = { topic: "research", outline: "outline" };

const STANDARD_FLOW =
  "To get one: `bungo setup assist standard` (an agent proposes a recommended standard and one or two alternatives), " +
  "`bungo setup assist standard-review` (an independent review of the proposal), then a person chooses with `bungo setup standard`, at a terminal or relayed (`--relayed-from`, `--pick`, `--verbatim`).";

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
  return standard && !fromPerson(standard.source)
    ? [
        `The scoring standard in ${STANDARD_REL} carries no record of a person choosing it, at a terminal or relayed; it was written into the rules dir by hand. bungo uses it as it is.`,
      ]
    : [];
}

const NO_ROUND_CAP =
  'No review-round cap is set. A review loop needs to know when the work goes to a person: add "review_loop": {"max_rounds": <n>} to a rules layer. bungo has no number of its own.';

function describeStep(step: NextStep): string[] {
  switch (step.kind) {
    case "human": {
      const answers = `--relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}`;
      // No goal of the project: its goal is asked for, and the piece's own is the other way.
      if (step.record === "goal" && step.alternative !== undefined)
        return [
          `Next: a person has to answer (${step.gate}, stage ${step.stage}).`,
          ...step.questions.map((q) => `  - ${q}`),
          `The person, at a terminal: ${step.command}`,
          `Or relay their exact words: ${SETUP_GOAL_RELAY}`,
          `That is the project's goal, which holds for every piece. For this piece alone (the last three questions): ${step.alternative} ${answers}`,
        ];
      return [
        `Next: a person has to answer (${step.gate}, stage ${step.stage}).`,
        ...step.questions.map((q) => `  - ${q}`),
        `The person, at a terminal: ${step.command}`,
        `Or relay their exact words: ${step.command} ${step.record === "goal" ? answers : RELAY_HINT}`,
      ];
    }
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

const INIT_COMMAND = "bungo init --brand <brand>";
const ADD_STORY_COMMAND = "bungo story add --story <id>";

/**
 * What `next` says where it has no story to speak of (D-102): no project is
 * laid out here, or the project has no story. It names the one command that
 * comes first, and is no error: asking where things stand is how one starts.
 */
function nextWithout(what: "project" | "story"): CommandResult {
  const command = what === "project" ? INIT_COMMAND : ADD_STORY_COMMAND;
  return {
    exit: 0,
    data: {
      ...(what === "project" ? { project: null } : {}),
      story: null,
      next_action: { kind: what === "project" ? "init" : "story", command },
      recommended: command,
      warnings: [],
    },
    text:
      what === "project"
        ? [
            `No bungo project here yet: there is no ${RULES_DIR}/ folder in this folder or any parent.`,
            `Next: lay one out, with a first story: ${INIT_COMMAND}`,
            "  --brand names the brand the first story is written for, and may be left out; bungo init --help lists what else it takes. For a project in another folder: bungo next --project <dir>",
          ]
        : ["This project has no story yet.", `Next: add one: ${ADD_STORY_COMMAND}`],
  };
}

/** `bungo next`: read state, say what comes next. Never connects to hc, never writes. */
export function cmdNext(
  deps: Deps,
  projectDir: string | undefined,
  storyArg: string | undefined,
): CommandResult {
  let project: Project;
  try {
    project = openProject(projectDir ?? deps.cwd);
  } catch (error) {
    // Asked with no story where nothing is laid out: say how to start.
    if (storyArg === undefined && error instanceof BungoError && error.code === "no_project")
      return nextWithout("project");
    throw error;
  }
  // Without --story, the project's only story is the one meant (D-102).
  let storyId = storyArg;
  if (storyId === undefined) {
    const ids = listStoryIds(project);
    if (ids.length === 0) return nextWithout("story");
    if (ids.length > 1)
      throw configError(
        "missing_option",
        `--story is required: this project has ${ids.length} stories (${ids.join(", ")}). Name one: bungo next --story <id>`,
        { stories: ids },
      );
    storyId = ids[0] as string;
  }
  const ctx = loadContext(project, storyId);
  const derivation = ctx.evaluator.derive();
  const step = derivation.step;
  const loop = draftState(ctx.story, ctx.maxRounds);
  // What `bungo draft` would refuse for, when a round is what comes next (D-102).
  const blockers = loop.next === "draft" ? draftBlockers(project, ctx.story) : [];
  const data: Record<string, unknown> = {
    story: ctx.story.id,
    story_from: storyArg === undefined ? "only-story" : "option",
    revision: ctx.story.revision,
    stage: derivation.stage,
    next_action: step,
    stages: derivation.stages,
    genre: packetGenre(ctx.genre),
    modules: ctx.modules.switches,
    draft: {
      rounds: loop.rounds.length,
      max_rounds: ctx.maxRounds,
      next: loop.next,
      command: draftNextCommand(ctx.story.id, loop),
      runnable: blockers.length === 0,
      blockers,
      ...leftOutNow(ctx.story, loop),
    },
  };
  // A first round needs a goal: `draft.goal` says whose it is written for,
  // null when neither the piece nor the project has one. Own text accepted
  // before any round asks for nothing: the piece is accepted, and a round is
  // only an option (D-58).
  if (loop.next === "draft" && !loop.latest) {
    let from: DraftGoal["from"] | null = null;
    try {
      from = draftGoal(ctx.story, loadSetup(project)).from;
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
    }
    (data["draft"] as Record<string, unknown>)["goal"] = from;
  }
  // The staged path is offered only where it can run: every role of the
  // stage it stands at has a route (D-58). bungo picks no model, so a role
  // without one is never recommended to `bungo run`.
  const stagedStage = derivation.stage;
  const missingRoutes =
    stagedStage === null
      ? []
      : stageDef(stagedStage, applyModules(STAGE_MODEL, ctx.modules.switches))
          .roles.filter((role) => !ctx.compose(stagedStage, role.id).route)
          .map((role) => `${stagedStage}.${role.id}`);
  // Only a step that would start something, or ask the person for the
  // stage's goal, hangs on those routes: a run already dispatched to a
  // routed role is waited for, adopted or approved as before.
  const startsSomething =
    step.kind === "dispatch" || (step.kind === "human" && step.record === "goal");
  const stagedSetUp = missingRoutes.length === 0 || !startsSomething;
  data["staged"] = {
    stage: stagedStage,
    set_up: stagedSetUp,
    missing_routes: missingRoutes,
  };
  // The derived step stays as it is, marked as nothing to run. A gate that
  // asks for the project's goal is not the staged path's alone: that command
  // runs, and it is what is recommended.
  const asksProjectGoal = step.kind === "human" && step.alternative !== undefined;
  if (!stagedSetUp && !asksProjectGoal) data["next_action"] = { ...step, runnable: false };
  const recommended = recommendedCommand(ctx.story, loop, blockers);
  data["recommended"] = recommended;
  // D-63: the recorded process recommends the next stage where the draft
  // loop has nothing to run, and warns about a stage this piece went on
  // past without. It never blocks anything. A round that waits for a file
  // to be filled in has no command, and is still what comes first.
  const workflow = workflowForNext(
    project,
    ctx.story,
    recommended === null && blockers.length > 0 ? BLOCKED_FIRST : recommended,
  );
  data["workflow"] = workflow.data;
  if (workflow.recommends !== null) data["recommended"] = workflow.recommends;
  // D-59: `next` names pending principle convergence too. It is an offer:
  // the command it names is the agent's to run with the person.
  const convergence = offerOnIterate(ctx.layers) ? convergenceOffer(project, ctx.story) : null;
  data["principles_convergence"] = convergence
    ? {
        pending: convergence.pending,
        stage: convergence.stage,
        between_pieces: convergence.between_pieces,
        house_rule: convergence.house_rule,
        basis_questions: convergence.basis_questions,
        audit_findings: convergence.audit_findings,
      }
    : { offer_on_iterate: false };
  // D-85: a filed draft is not the text to paste; the pass is named until its copy is filed.
  const pending = finalPassPending(ctx.story.records);
  data["video_prompt_final"] =
    pending === null
      ? null
      : {
          pending: pending.id,
          command: `bungo video-prompt ${flag("story", ctx.story.id)} ${flag("final", pending.id)} --text-file <your copy>`,
        };
  const text = [
    `Story ${ctx.story.id} (revision ${ctx.story.revision}), stage: ${derivation.stage ?? "done"}${storyArg === undefined ? " · the project's only story, taken because --story was not given" : ""}`,
    ...draftLoopLines(ctx.story.id, loop, ctx.maxRounds, ctx.story, blockers),
    ...acceptedPieceLines(ctx.story),
    ...workflow.lines,
    ...(pending === null
      ? []
      : [
          `Video prompt ${pending.id} has no final-pass copy yet, and its draft is not to be pasted. Make the pass (bungo --skill video-prompt, "The final pass") and file it: bungo video-prompt ${flag("story", ctx.story.id)} ${flag("final", pending.id)} --text-file <your copy>`,
        ]),
    ...(convergence ? offerLines(convergence) : []),
    `Modules: ${moduleLine(ctx.modules)}`,
    "Staged path (optional; `bungo draft` does not need it):",
    ...(stagedSetUp
      ? describeStep(step).map((line) => `  ${line}`)
      : [
          `  not set up for stage ${stagedStage}: no route for ${missingRoutes.join(", ")}. Nothing on it can run, so nothing on it is recommended, and it asks for nothing; the draft loop above is the way on. To use it, a person names those routes in a rules layer; bungo picks no model.`,
          ...(step.kind === "dispatch" && !ctx.compose(step.stage, step.role).route
            ? ["  Route: not configured for this role"]
            : []),
        ]),
  ];
  const warnings: string[] = [...workflow.warnings];
  if (!stagedSetUp && step.kind === "dispatch")
    data["route"] = ctx.compose(step.stage, step.role).route ?? null;
  if (missingRoutes.length > 0) {
    warnings.push(
      `No agent route is configured for ${missingRoutes.map((r) => `"${r}"`).join(", ")}. \`bungo run\` refuses to dispatch a role without one until a rules layer names it; bungo does not pick a model.`,
    );
  }
  if (step.kind === "dispatch" && stagedSetUp) {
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
    text.push("  Skills it will apply:");
    for (const skill of composition.skills) {
      const from = [...new Set(skill.provenance.map((p) => `${p.layer}:${p.layer_id}`))];
      text.push(`    [${skill.axis}] ${skill.id}  (from ${from.join(", ")})`);
    }
    if (composition.skills.length === 0) text.push("    none");
    text.push(
      composition.route
        ? `Route: ${composition.route.kind} ${composition.route.model} (${composition.route.effort})`
        : composition.route_placeholder !== undefined
          ? `Route: still a placeholder (${composition.route_placeholder})`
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

/** What an acceptance accepted, in a few words: a variant of a round, or the person's own text. */
function acceptedText(acceptance: AcceptanceRecord | null, round: number): string {
  if (acceptance === null) return "the piece";
  const piece = acceptance.piece;
  if (piece?.kind === "own-text")
    return `the person's own text (sha256 ${piece.sha256.slice(0, 12)})${acceptance.round > 0 ? ` at round ${acceptance.round}` : ""}`;
  if (piece?.kind === "rewrite") return `rewrite ${piece.rewrite}`;
  return `variant ${acceptance.variant} of round ${round}`;
}

/**
 * The accepted piece when it is not what the draft loop line says: an
 * accepted rewrite, which never moves the draft loop (D-58).
 */
function acceptedPieceLines(story: Story): string[] {
  const latest = story.records.findLast(
    (r): r is AcceptanceRecord => r.type === "acceptance" && fromPerson(r.source),
  );
  if (!latest || latest.piece?.kind !== "rewrite") return [];
  return [
    `Accepted: rewrite ${latest.piece.rewrite} is the piece (${latest.id}); its script is in ${latest.output}.${handedOff(story, latest) ? "" : ` For production: bungo production handoff --story ${story.id} --rewrite ${latest.piece.rewrite} ...`}`,
  ];
}

/** Whether the accepted rewrite was handed off to production, before or after it was accepted: a handoff names it once. */
function handedOff(story: Story, acceptance: AcceptanceRecord): boolean {
  if (acceptance.piece?.kind !== "rewrite") return false;
  const rewrite = acceptance.piece.rewrite;
  return story.records.some(
    (r) => r.type === "production-handoff" && (r as { rewrite?: string }).rewrite === rewrite,
  );
}

/**
 * The command `next` recommends (D-58). An accepted rewrite that nothing
 * came after (no round, reaction or rewrite) is the piece: its handoff,
 * also when the draft loop itself was never accepted, unless a handoff
 * of that rewrite is on record (before or after the acceptance); then
 * null. Otherwise the goal the draft loop waits for, else the draft loop's
 * step; for a piece the person accepted (a variant or their own text, also
 * before any round) there is nothing to run, so null: their words reopen
 * it, and text accepted before any round can also be drafted from with
 * `bungo draft`.
 */
function recommendedCommand(
  story: Story,
  loop: DraftState,
  blockers: readonly DraftBlocker[],
): string | null {
  const latest = story.records.findLast(
    (r) =>
      r.type === "draft" ||
      r.type === "reaction" ||
      r.type === "rewrite" ||
      (r.type === "acceptance" && fromPerson((r as AcceptanceRecord).source)),
  );
  if (latest?.type === "acceptance") {
    const acceptance = latest as AcceptanceRecord;
    const piece = acceptance.piece;
    if (piece?.kind === "rewrite")
      return handedOff(story, acceptance)
        ? null
        : `bungo production handoff --story ${story.id} --rewrite ${piece.rewrite} --design-tokens-sha256 <sha256> --producer "<who or what>"`;
  }
  // A round that cannot be written is not recommended (D-102): the first
  // thing it needs is, where a command gives it; a route or a cap is written
  // into a rules layer, so there is none, and `draft.blockers` says what.
  const first = blockers[0];
  if (first !== undefined) return first.command ?? null;
  return loop.next === "accepted" ? null : draftNextCommand(story.id, loop);
}

/** What next is said to recommend, to the workflow, where a round waits for a file to be filled in. */
const BLOCKED_FIRST = "what the draft loop still needs (above)";

function draftNextCommand(storyId: string, loop: DraftState): string {
  switch (loop.next) {
    case "draft":
      return `bungo draft --story ${storyId}`;
    case "feel":
      return `bungo feel --story ${storyId}`;
    case "cap":
      return `bungo accept --story ${storyId}`;
    case "accepted":
      return loop.latest ? `bungo feel --story ${storyId}` : `bungo draft --story ${storyId}`;
  }
}

/** Where a story stands in the draft loop, in a line or two. */
function draftLoopLines(
  storyId: string,
  loop: DraftState,
  maxRounds: number | null,
  story: Story,
  blockers: readonly DraftBlocker[] = [],
): string[] {
  const replays = unconfirmedReplays(story);
  const setAside = loop.latest
    ? replayNotes(story, loop.latest, storyId).filter((line) => line.includes("NOT yours"))
    : [];
  const { left_out: dropped, previous_left_out: before } = leftOutNow(story, loop);
  return [
    ...loopLines(storyId, loop, maxRounds, blockers.length > 0),
    ...blockerLines(storyId, blockers),
    ...(dropped && loop.next !== "accepted" ? leftOutLines(storyId, dropped, "Draft loop: ") : []),
    ...(before ? leftOutHistoryLines(storyId, before, "Draft loop: ") : []),
    ...setAside.map((line) => `Draft loop: round ${loop.rounds.length}: ${line}`),
    ...replays.map(
      (r) =>
        `Draft loop: what was said about round ${r.round} is a replay${r.source.kind === "replay" ? ` (from "${r.source.said_at}")` : ""} that nobody confirmed. The person confirms it or sets it aside: bungo feel --story ${storyId} (at a terminal, or relayed with --replayed-words)`,
    ),
  ];
}

/**
 * What a round still needs, numbered in the order a project is filled in,
 * then the round, then the one thing that comes first as `Next:`.
 */
function blockerLines(storyId: string, blockers: readonly DraftBlocker[]): string[] {
  const first = blockers[0];
  if (first === undefined) return [];
  return [
    ...blockers.flatMap((blocker, i) => [
      `  ${i + 1}. ${blocker.message}`,
      ...(blocker.alternative !== undefined
        ? [
            `     or for this piece alone: ${blocker.alternative} --relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}`,
          ]
        : []),
    ]),
    `  Then: bungo draft --story ${storyId}`,
    `Next: ${first.command ?? first.message}`,
  ];
}

function loopLines(
  storyId: string,
  loop: DraftState,
  maxRounds: number | null,
  blocked = false,
): string[] {
  const of = maxRounds !== null ? ` of ${maxRounds}` : "";
  const needs = "What it still needs, in this order:";
  switch (loop.next) {
    case "draft":
      return loop.latest
        ? [
            `Draft loop: round ${loop.rounds.length}${of} has ${loop.reaction?.source.kind === "replay" ? "a replayed reaction" : "your reaction"}. ${blocked ? `The next round cannot be written yet. ${needs}` : `For the next round: bungo draft --story ${storyId}`}`,
          ]
        : [
            blocked
              ? `Draft loop: no round yet, and one cannot be written yet. ${needs}`
              : `Draft loop: no round yet. To write one: bungo draft --story ${storyId}`,
          ];
    case "feel":
      return [
        `Draft loop: round ${loop.rounds.length}${of} waits for you. Say how it reads: bungo feel --story ${storyId} (or accept one: bungo accept --story ${storyId})`,
      ];
    case "cap":
      return [
        `Draft loop: ${loop.rounds.length} round(s) written, which is the project's cap. Accept the current draft: bungo accept --story ${storyId}, or, when your person wants another round, raise this story's cap: ${raiseCapCommand(storyId, loop.rounds.length + 1)}`,
      ];
    case "accepted":
      return [
        loop.latest
          ? `Draft loop: you accepted ${acceptedText(loop.acceptance, loop.rounds.length)}. Publishing is still yours to do. To reopen it, say what should change: bungo feel --story ${storyId}`
          : `Draft loop: you accepted ${acceptedText(loop.acceptance, 0)} before any round. Publishing is still yours to do. To have bungo draft it: bungo draft --story ${storyId}`,
      ];
  }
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
  const stageModule = STAGE_MODULE[stage];
  if (stageModule !== undefined && !ctx.modules.switches[stageModule]) {
    throw configError(
      "module_off",
      `Stage "${stage}" is the "${stageModule}" module, which is off for this story (${ctx.modules.from[stageModule]}). ` +
        `Switch it on with "modules": {"${stageModule}": true} in a rules layer, or write without it: bungo draft --story ${storyId}`,
    );
  }
  if (derivation.stage !== stage) throw notNext(step, `Stage "${stage}"`);
  if (step.kind !== "dispatch") throw notNext(step, `Dispatching for stage "${stage}"`);
  if (options.role !== undefined && options.role !== step.role)
    throw notNext(step, `Role "${options.role}"`);
  const role = step.role;
  if (options.with.length > 0)
    ctx = loadContext(project, storyId, { stage, role, flags: options.with });
  const model = applyModules(STAGE_MODEL, ctx.modules.switches);
  const roleD = roleDef(stage, role, model);
  const stageD = stageDef(stage, model);
  const composition = ctx.compose(stage, role);
  if (!composition.route) throw noRoute(composition, `"${stage}.${role}"`);
  const adapter = adapterFor(composition.route.kind);
  // Like the route, the scoring standard and the review-round cap are the
  // project's. Without them the work is not dispatched; nothing is filled in.
  const standard = stageD.scored === true ? ctx.standard : null;
  if (stageD.scored === true && !standard) throw configError("no_standard", noStandard(stage));
  if (roleD.kind === "review" && ctx.maxRounds === null)
    throw configError("no_round_cap", NO_ROUND_CAP);
  // A stage that researches a topic is not dispatched without one.
  if (stage === "topic" && ctx.topic === null) throw notReady("topic_missing", noTopic(storyId));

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
  // The staged outline writes from the story's goal and material, as a draft
  // round does (D-60, from PR #34): the copy goal, else the project's default.
  const writesFromStory = stage === "outline";
  const goal: Pick<GoalRecord, "id" | "answers" | "recorded_at"> | null = stageD.before.some(
    (g) => g.kind === "goal",
  )
    ? ctx.evaluator.goalOf(stage)
    : writesFromStory
      ? goalOrNone(ctx.story, project)
      : null;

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
    for (const earlierRole of stageDef(earlier, model).roles) {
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
  const material: { input: string; kind: string; decided_by?: string }[] = [];
  if (writesFromStory) {
    for (const item of resolveMaterial(project, ctx.story, ctx.layers, !options.dryRun)) {
      const to = `packet/inputs/${MATERIAL_INPUT}${item.name}`;
      copies.push({ from: item.file, to });
      inputs.push({ name: `${MATERIAL_INPUT}${item.name}`, path: to, sha256: item.sha256 });
      material.push({
        input: `${MATERIAL_INPUT}${item.name}`,
        kind: item.kind,
        ...(item.decided_by !== undefined ? { decided_by: item.decided_by } : {}),
      });
    }
  }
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
    topic: ctx.topic,
    genre: packetGenre(ctx.genre),
    ...(material.length > 0 ? { material } : {}),
  });
  const identity = { run_id: runId, round: step.round, attempt: step.attempt };
  const prompt = renderPrompt(packet, scores ? SCORED_REVIEW_HINT : CONTRACT_HINTS[roleD.contract]);
  const firstMessage = `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`;
  const argv = adapter.buildArgv({
    model: composition.route.model,
    effort: composition.route.effort,
    permissionMode: resolvePermissionMode(composition.route.permission_mode),
    permissions: {
      sandbox: "agent-default",
      network: role === "researcher" || role === "trend-checker",
    },
    firstMessage,
    cwd: runDirOf(project, runId),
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

  const labels = {
    ...hcConfig(project).labels,
    bungo_run: runId,
    bungo_attempt: attemptId(identity),
    bungo_story: storyId,
    bungo_stage: stage,
    bungo_role: role,
  };
  const { runDir, discoverable, candidateBind } = prepareRunDir(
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
    terminal: {
      name: terminalName(`${stage}-${role}`, runId, step.round, step.attempt),
      labels,
    },
    skills,
    inputs: packet.inputs,
    review_targets: reviewTargets,
    goal_id: goal?.id ?? null,
    ...(standardSha !== undefined ? { standard_sha256: standardSha } : {}),
    discoverable,
    candidate_bind: candidateBind,
    protected: {
      story_revision: ctx.story.revision,
      story_sha256: hashFile(storyFile(project, storyId)),
    },
    warnings,
    history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
  };
  writeJson(stateFile(project, runId), run);
  const started = await startTerminal(deps, project, run);
  return dispatchResult(deps, started, `${role} for ${stage}`, started.warnings);
}

/**
 * Why a role cannot be dispatched: no route at all, or only a placeholder
 * nobody filled in. The message names the key to add and shows its shape with
 * placeholders; it names no model.
 */
function noRoute(composition: Composition, what: string): BungoError {
  const key = `${composition.stage}.${composition.role}`;
  const example = `"${key}": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"}`;
  const scope =
    composition.stage === "copy"
      ? `A bare "${composition.role}" key applies to the ${composition.role} of every stage.`
      : `"${composition.stage}.*" routes do not inherit "copy.*"; a bare "${composition.role}" key applies to the ${composition.role} of every stage.`;
  return composition.route_placeholder !== undefined
    ? configError(
        "route_not_filled",
        `The route for ${what} is still a placeholder: ${composition.route_placeholder} in ${RULES_DIR}/layers/. Fill in kind (the agent CLI), model and effort, for example: ${example}. ${scope} bungo does not pick a model.`,
      )
    : configError(
        "no_route",
        `No agent route is configured for ${what}. Add "${key}" to "routing" in a rules layer, for example: ${example}. ${scope} bungo does not pick a model.`,
      );
}

function noTopic(storyId: string): string {
  return (
    `Story "${storyId}" has no topic, and this work needs one. Say what the piece is about: ` +
    `bungo story topic --story ${storyId} "<what it is about>", or set "topic" in ${RULES_DIR}/layers/story/${storyId}.json.`
  );
}

/** The agent's cwd for a run: a folder the host makes for it, outside the project. */
function runDirOf(project: Project, runId: string): string {
  return path.join(runsRoot(project), checkId("run", runId));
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
): { runDir: string; discoverable: Discoverable[]; candidateBind: DirIdentity } {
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
  const runDir = runDirOf(project, plan.runId);
  const inRunDir = (rel: string): string => path.join(runDir, ...rel.split("/"));
  // The candidate dir is made here, empty, for this attempt alone. What is in
  // it at collect time was handed in to this attempt: the host binds it, so
  // no worker has to repeat an id or a digest (see src/core/echo.ts).
  const candidate = inRunDir(plan.candidateDir);
  if (exists(candidate) && fs.readdirSync(candidate).length > 0)
    throw conflict(
      "candidate_dir_not_empty",
      `The candidate dir of run ${plan.runId} already holds files; the host dispatches only into an empty dir it made itself.`,
    );
  ensureDir(candidate);
  const candidateBind = dirIdentity(candidate);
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
    const changed = (): never => {
      throw conflict(
        "lock_drift",
        `Skill "${skill.id}" changed while freezing its files. Run \`bungo lock\` and review the diff.`,
      );
    };
    if (treeDigest(listSkillFiles(from, project.root, skill.id)) !== entry.tree_sha256) changed();
    for (const file of entry.files) {
      const content = readSkillFile(from, project.root, file.path, skill.id);
      if (content.length !== file.size || sha256(content) !== file.sha256) changed();
      writeFileAtomic(inRunDir(`${skill.path}/${file.path}`), content);
    }
    if (treeDigest(listFiles(inRunDir(skill.path))) !== entry.tree_sha256) changed();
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
  return { runDir, discoverable, candidateBind };
}

/** Which dir this is on its file system: the same path made again is another dir. */
function dirIdentity(dir: string): DirIdentity {
  const stat = fs.statSync(dir, { bigint: true });
  return { dev: stat.dev.toString(), ino: stat.ino.toString() };
}

/**
 * Bind what is in a candidate dir to the attempt the host dispatched: the dir
 * is the one the host made for it, and the packet beside it is the one the
 * host recorded. This is what a worker once proved by copying the run id, the
 * nonce and the package digest; the host now checks it itself.
 */
function bindingProblems(run: AnyRun, candidateDir: string): string[] {
  const problems: string[] = [];
  if (run.candidate_bind !== undefined && exists(candidateDir)) {
    const now = dirIdentity(candidateDir);
    if (now.dev !== run.candidate_bind.dev || now.ino !== run.candidate_bind.ino)
      problems.push(
        "the candidate dir is not the one the host made for this attempt (it was replaced); files are read only from the dir the host dispatched into",
      );
  }
  const packetFile = path.join(run.run_dir, "packet", "work-packet.json");
  let packetDigest: string | null = null;
  try {
    packetDigest = digestJson(readJson(packetFile));
  } catch {
    packetDigest = null;
  }
  if (packetDigest !== run.package_sha256)
    problems.push(
      packetDigest === null
        ? "the packet the host dispatched for this attempt is gone from the run dir"
        : "the packet in the run dir is not the one the host dispatched for this attempt",
    );
  return problems;
}

/** How long the host gives an agent to start and waits for it, and where each number comes from (D-60). */
interface WatchOptions {
  startTimeoutMs: number;
  waitTimeoutMs: number;
  pollMs: number;
  from: { start: string; wait: string };
}

/** Agent timeouts given for one run, in seconds (`--start-timeout`, `--wait-timeout`). */
export interface LimitOverride {
  startSeconds?: number;
  waitSeconds?: number;
}

/**
 * The agent timeouts in force (D-60). For each of the two, the first that
 * says one: the run's own flag, the rules layers (the latest layer that sets
 * it), the machine's `.bungo/config.json`, then the built-in default.
 */
function watchOptions(
  project: Project,
  layers: readonly LayerRules[] = [],
  override: LimitOverride = {},
): WatchOptions {
  const hc = hcConfig(project);
  const ms = (seconds: number | undefined, fallback: number): number =>
    seconds !== undefined ? Math.round(seconds * 1000) : fallback;
  const layered = agentTimeouts(layers);
  const pick = (
    flag: number | undefined,
    flagName: string,
    layer: { value: number; from: { layer: string; layer_id: string } } | undefined,
    key: string,
    config: number | undefined,
    configKey: string,
    fallback: number,
  ): { ms: number; from: string } => {
    if (flag !== undefined) return { ms: flag * 1000, from: `${flagName} for this run` };
    if (layer !== undefined)
      return {
        ms: layer.value * 1000,
        from: `rules layer ${layer.from.layer}:${layer.from.layer_id} (timeouts.${key})`,
      };
    if (config !== undefined)
      return { ms: ms(config, fallback), from: `${STATE_DIR}/config.json (hc.${configKey})` };
    return { ms: fallback, from: "built-in default" };
  };
  const start = pick(
    override.startSeconds,
    "--start-timeout",
    layered.start_seconds,
    "start_seconds",
    hc.start_timeout_seconds,
    "start_timeout_seconds",
    WATCH_DEFAULTS.startTimeoutMs,
  );
  const wait = pick(
    override.waitSeconds,
    "--wait-timeout",
    layered.wait_seconds,
    "wait_seconds",
    hc.wait_timeout_seconds,
    "wait_timeout_seconds",
    WATCH_DEFAULTS.waitTimeoutMs,
  );
  return {
    startTimeoutMs: start.ms,
    waitTimeoutMs: wait.ms,
    pollMs: ms(hc.poll_seconds, WATCH_DEFAULTS.pollMs),
    from: { start: start.from, wait: wait.from },
  };
}

/** The limits as a run records them. */
function runLimits(watch: WatchOptions): RunLimits {
  return {
    start_seconds: Math.round(watch.startTimeoutMs / 1000),
    wait_seconds: Math.round(watch.waitTimeoutMs / 1000),
    from: watch.from,
  };
}

/**
 * The agent timeouts for a run that was not handed any: those of its
 * story's rules layers when it works on a story, else the machine's config
 * and the defaults. A story whose layers cannot be read gets the latter; the
 * command that reads them says what is wrong with them.
 */
function watchFor(project: Project, run: AnyRun): WatchOptions {
  const storyId = "story" in run && typeof run.story === "string" ? run.story : null;
  try {
    // Work that belongs to no story (project setup) reads the shared layer.
    const layers =
      storyId === null
        ? [loadSharedLayer(project)]
        : loadLayers(project, loadStory(project, storyId));
    return watchOptions(project, layers);
  } catch {
    return watchOptions(project);
  }
}

/** The command whose flags set this run's timeouts, or null when none does: only draft and rewrite take them. */
function timeoutCommandOf(run: AnyRun): string | null {
  if (!isDraftRun(run)) return null;
  if (run.step === "rewrite" || run.step === "cinematography" || run.step === "align")
    return "bungo rewrite";
  if (run.step === "series" || run.step === "series-review") return null;
  return "bungo draft";
}

/** A number of seconds as a person reads it. */
function secondsText(seconds: number): string {
  if (seconds < 120 || seconds % 60 !== 0) return `${seconds} seconds`;
  return `${seconds / 60} minutes`;
}

/** One failed start, in a few words: what happened and how long was waited. */
function startFailureText(failure: StartFailure): string {
  return failure.kind === "start_timeout"
    ? `start timeout: ${failure.reason}`
    : `boot error: ${failure.reason}, after ${secondsText(failure.waited_seconds)}`;
}

/** The labels that find this start of a run's agent: its attempt, and which start it is when it is not the first. */
function startLabels(run: AnyRun): Record<string, string> {
  const start = run.terminal.labels["bungo_start"];
  return { bungo_attempt: attemptId(run), ...(start !== undefined ? { bungo_start: start } : {}) };
}

/**
 * End a terminal the host started, tried again while hc answers
 * `unavailable` (hc 0.1.23 lists that kind for terminal.kill). Null when
 * it is gone: ended now, or no longer known to hc. Otherwise why it could
 * not be ended; callers say so, and do not start another agent beside a
 * program that may still be running.
 */
async function endTerminal(
  deps: Deps,
  project: Project,
  hc: HcClient,
  address: string,
): Promise<string | null> {
  try {
    await retryUnavailable(() => hc.kill(address), deps, watchOptions(project).pollMs);
    return null;
  } catch (error) {
    if (error instanceof HcRpcError && error.kind === "not_found") return null;
    return error instanceof HcRpcError
      ? `${error.kind} — ${error.message}`
      : error instanceof Error
        ? error.message
        : String(error);
  }
}

/**
 * The same run, made ready to start again in a terminal of its own after
 * its first start failed (D-60): its name and a start label tell it from the
 * first, so a lookup by label never takes the ended terminal for this one.
 */
function prepareStartAgain<T extends AnyRun>(
  deps: Deps,
  project: Project,
  run: T,
  failure: StartFailure,
  ended: string,
): T {
  const again = saveRun(
    project,
    {
      ...run,
      terminal: {
        name: `${run.terminal.name.slice(0, 29).replace(/-+$/, "")}-s2`,
        labels: { ...run.terminal.labels, bungo_start: "2" },
      },
    },
    "prepared",
    `the agent did not start (${startFailureText(failure)}); ${ended}; starting it once more`,
    failure.at,
  );
  say(
    deps,
    `${run.route.kind} agent did not start (${startFailureText(failure)}); starting it once more`,
  );
  return again;
}

/**
 * What became of a terminal bungo ended, as `endTerminal` said, for a run's
 * history. `exited` says the program was already seen to have ended: then a
 * kill hc refused leaves nothing running.
 */
function endedText(address: string, notEnded: string | null, exited = false): string {
  if (notEnded === null) return `its terminal ${address} was ended`;
  return exited
    ? `its program had already ended; hc did not close its terminal ${address} (${notEnded})`
    : `its terminal ${address} could not be ended (${notEnded}) and may still be running: end it with \`hc kill ${address}\``;
}

/** The files an agent left in a candidate dir, by name; none when it is missing. */
function filesIn(dir: string): string[] {
  try {
    return fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** One progress line, with the local time and its zone in front. */
function say(deps: Deps, line: string): void {
  deps.progress(`[${clock(deps.now(), deps.timeZone)}] ${line}`);
}

/**
 * Start a prepared run in a terminal of an open hc connection, then look at
 * the terminal until the agent shows it is at work. An agent that sits at a
 * dialog is not waited for: the run is failed with what is on its screen.
 * The run state is already on disk, so whatever happens here can be
 * reconciled later by `collect`.
 */
async function launchRun<T extends AnyRun>(
  deps: Deps,
  project: Project,
  hc: HcClient,
  prepared: T,
  given?: WatchOptions,
): Promise<T> {
  let run = prepared;
  const env: Record<string, string> = { [RUN_ENV]: run.run_id };
  for (const name of SCRUBBED_ENV) env[name] = "";
  let sent = false;
  try {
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
    // An older core is not refused: the protocol is the same. The run says so.
    const tooOld = hcVersionWarning(hello.version);
    if (tooOld !== null && !run.warnings.includes(tooOld))
      run = { ...run, warnings: [...run.warnings, tooOld] };
    sent = true;
    const watch = given ?? watchFor(project, run);
    run = { ...run, limits: runLimits(watch) };
    // An agent that does not start is started once more (D-60): on a busy
    // machine a boot that is only slow, or that failed once, usually works
    // the second time. A dialog that asks a person is not: it comes back.
    // A run whose first start already failed (seen after it, while waiting:
    // D-60) is at its second start.
    for (let start = (run.start_failures?.length ?? 0) + 1; ; start += 1) {
      let started: HcRunResult;
      let startNote: string | null = null;
      try {
        started = await hc.run({
          argv: run.argv,
          cwd: run.run_dir,
          name: run.terminal.name,
          labels: run.terminal.labels,
          env,
        });
      } catch (error) {
        if (!(error instanceof HcRpcError)) throw error;
        // hc can answer terminal.run with an error although the program
        // started (since 0.1.23, when saving its registry fails). Look for this
        // attempt's terminal before deciding anything; never start it again.
        let found: HcTerminal[];
        try {
          found = await retryUnavailable(() => hc.list(startLabels(run)), deps, watch.pollMs);
        } catch (listError) {
          return saveRun(
            project,
            run,
            "delivery_uncertain",
            `hc refused the start (${error.kind} — ${error.message}) and its terminals could not be listed (${listError instanceof Error ? listError.message : String(listError)}); it may or may not be running`,
            deps.now().toISOString(),
          );
        }
        const match = found[0];
        if (!match)
          throw new HcRpcError(
            error.kind,
            error.rpcCode,
            `${error.message}; hc lists no terminal for this attempt`,
          );
        started = { ...match, first_message: null };
        startNote = `hc answered the start with ${error.kind} (${error.message}), but lists terminal ${match.address} for this attempt (${match.state}); that terminal is this run's, and nothing was started again`;
      }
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
        startNote ?? `hc terminal ${started.address}`,
        deps.now().toISOString(),
      );
      // A terminal that exists is not an agent at work. Look before waiting.
      const began = deps.now().getTime();
      const check = await confirmStarted(
        hc,
        {
          address: started.address,
          runId: run.run_id,
          candidateDir: path.join(run.run_dir, ...run.candidate_dir.split("/")),
        },
        adapterFor(run.route.kind),
        deps,
        { timeoutMs: watch.startTimeoutMs, pollMs: watch.pollMs },
      );
      if (check.started) {
        run = {
          ...run,
          terminal: {
            ...run.terminal,
            ...(check.by !== null ? { started_by: check.by } : {}),
            ...(check.trustConfirmed ? { trust_confirmed: true } : {}),
          },
        };
        run = saveRun(
          project,
          run,
          "dispatched",
          `the agent started (seen by its ${check.by})${check.trustConfirmed ? "; the host confirmed its folder-trust dialog for this run dir" : ""}${start > 1 ? `, at start ${start}` : ""}`,
          deps.now().toISOString(),
        );
        break;
      }
      const notEnded = await endTerminal(deps, project, hc, started.address);
      // A program seen to have ended is not running, whatever hc said to the kill.
      const exited = check.ended === true;
      const ended = endedText(started.address, notEnded, exited);
      // A terminal that may still be running is named in the message, not only in the history.
      const left = notEnded !== null && !exited ? { left_running: started.address } : {};
      const at = deps.now().toISOString();
      const screen = screenTail(check.screen);
      if (check.prompt !== undefined) {
        run = saveRun(
          project,
          { ...run, ...left, start_screen: screen, start_prompt: check.prompt },
          "failed",
          `the agent did not start: ${check.reason ?? "unknown"}; ${ended}`,
          at,
        );
        break;
      }
      const failure: StartFailure = {
        at,
        terminal: started.address,
        kind: check.timedOut === true ? "start_timeout" : "boot_error",
        reason: check.reason ?? "unknown",
        waited_seconds:
          check.timedOut === true
            ? Math.round(watch.startTimeoutMs / 1000)
            : Math.max(0, Math.round((new Date(at).getTime() - began) / 1000)),
        screen,
      };
      run = { ...run, start_failures: [...(run.start_failures ?? []), failure] };
      // Started again only when nothing of the first start is left: a
      // terminal that could not be ended, or files in the candidate dir,
      // would mean two agents at one candidate dir.
      const files = filesIn(path.join(run.run_dir, ...run.candidate_dir.split("/")));
      const notAgain =
        notEnded !== null && !exited
          ? `bungo did not start it again, so that two agents never work in one run dir`
          : files.length > 0
            ? `bungo did not start it again, because its candidate dir already holds ${files.join(", ")}, so that two agents never write one candidate dir`
            : null;
      if (start === 1 && notAgain !== null) {
        run = saveRun(
          project,
          { ...run, ...left, start_screen: screen, start_not_retried: notAgain },
          "failed",
          `the agent did not start (${startFailureText(failure)}); ${ended}; ${notAgain}`,
          at,
        );
        break;
      }
      if (start === 1) {
        run = prepareStartAgain(deps, project, run, failure, ended);
        continue;
      }
      run = saveRun(
        project,
        { ...run, ...left, start_screen: screen },
        "failed",
        `the agent did not start, twice: ${(run.start_failures ?? []).map(startFailureText).join("; then ")}; ${ended}`,
        at,
      );
      break;
    }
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
      const address = run.terminal.address;
      if (address === undefined) {
        run = saveRun(project, run, "failed", `${note}; nothing was started`, at);
      } else {
        // The terminal exists. A run that is given up on does not leave its agent behind.
        const notEnded = await endTerminal(deps, project, hc, address);
        run = saveRun(
          project,
          { ...run, ...(notEnded !== null ? { left_running: address } : {}) },
          "failed",
          `${note}, after terminal ${address} had started; ${endedText(address, notEnded)}`,
          at,
        );
      }
    }
  }
  return run;
}

/** Connect to hc, hand it one prepared run, and close the connection again. */
async function startTerminal<T extends AnyRun>(
  deps: Deps,
  project: Project,
  prepared: T,
): Promise<T> {
  let hc: HcClient | null = null;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    return saveRun(
      project,
      prepared,
      "failed",
      `could not reach hc: ${error instanceof Error ? error.message : String(error)}; nothing was started`,
      deps.now().toISOString(),
    );
  }
  try {
    return await launchRun(deps, project, hc, prepared);
  } finally {
    await hc.close().catch(() => undefined);
  }
}

/** Why a run that was not started was not, with the agent's screen when the host saw one. */
function notStartedLines(run: AnyRun): string[] {
  const failures = run.start_failures ?? [];
  if (failures.length > 1 && run.start_prompt === undefined) return startFailureLines(run);
  const screen = run.start_screen ?? [];
  return [
    `Run ${run.run_id} was not started: ${run.history[run.history.length - 1]?.note}`,
    ...(screen.length > 0
      ? ["What was on the agent's screen:", ...screen.map((line) => `  | ${line}`)]
      : []),
    ...(run.start_prompt !== undefined ? trustPromptLines(run) : []),
    ...leftRunningLines(run),
    // A start timeout that was not tried again: how to give the next start longer.
    ...(run.start_prompt === undefined && failures.some((f) => f.kind === "start_timeout")
      ? raiseStartLines(
          run,
          "On a busy machine an agent can need longer to boot. To give it longer:",
        )
      : []),
  ];
}

/** A terminal bungo could not end, named so the person ends it before anything runs again. */
function leftRunningLines(run: AnyRun): string[] {
  return run.left_running !== undefined
    ? [
        `Terminal ${run.left_running} could not be ended and may still be running. End it first: hc kill ${run.left_running}`,
      ]
    : [];
}

/** The start timeout in force, and every place it can be raised that applies to this run. */
function raiseStartLines(run: AnyRun, intro: string): string[] {
  const story = "story" in run && typeof run.story === "string" ? run.story : null;
  const command = timeoutCommandOf(run);
  return [
    ...(run.limits !== undefined
      ? [
          `Start timeout in force: ${secondsText(run.limits.start_seconds)} (${run.limits.from.start}).`,
        ]
      : []),
    intro,
    ...(command !== null
      ? [`  for this run:        ${command} ... --start-timeout <seconds>`]
      : []),
    ...(story !== null
      ? [
          `  for this story:      bungo story limits --story ${story} --start-timeout <seconds> --decided-by person --relayed-from "<where>" --verbatim "<their words>"`,
        ]
      : []),
    story !== null
      ? `  for the project:     "timeouts": {"start_seconds": <seconds>} in a rules layer`
      : `  for the project:     "timeouts": {"start_seconds": <seconds>} in ${RULES_DIR}/layers/shared.json`,
    `  for this machine:    "hc": {"start_timeout_seconds": <seconds>} in ${STATE_DIR}/config.json`,
  ];
}

/**
 * An agent that did not start twice (D-60): what happened at each start,
 * how long was waited, what was on its screen, and how to give it longer.
 */
function startFailureLines(run: AnyRun): string[] {
  const failures = run.start_failures ?? [];
  const start = run.limits?.start_seconds;
  const lines = [
    `Run ${run.run_id}: the ${run.route.kind} agent did not start, and bungo started it once more; that did not start either.`,
  ];
  for (const [i, failure] of failures.entries()) {
    lines.push(
      failure.kind === "start_timeout"
        ? `  start ${i + 1} (terminal ${failure.terminal}): start timeout: ${failure.reason}. The agent showed no sign of work within the start timeout${start !== undefined ? ` of ${secondsText(start)}` : ""}.`
        : `  start ${i + 1} (terminal ${failure.terminal}): boot error: ${failure.reason}, after ${secondsText(failure.waited_seconds)}. The agent failed while booting, before it produced anything.`,
    );
    if (failure.screen.length > 0)
      lines.push("  What was on its screen:", ...failure.screen.map((line) => `    | ${line}`));
  }
  lines.push(
    ...leftRunningLines(run),
    ...raiseStartLines(
      run,
      failures.some((f) => f.kind === "start_timeout")
        ? "On a busy machine an agent can need longer to boot. To give it longer:"
        : "A boot error is the agent's own (its login, its network, its config): check it in a terminal of your own. To give a slow boot longer:",
    ),
  );
  return lines;
}

/** What to do about an agent that sat at a folder-trust or permission dialog. */
function trustPromptLines(run: AnyRun): string[] {
  return [
    `The ${run.route.kind} agent waited at a dialog that asks a person ("${run.start_prompt}"), and nobody sits at a worker's terminal, so bungo ended it at once instead of waiting.`,
    `bungo answers only the folder-trust dialog it knows for ${run.route.kind}, in the run dir it made for this run, and only when it can see the trust option selected. Check whether this ${run.route.kind} CLI version shows a different dialog, and report it with the screen above. Do not change the agent's own settings to get past it.`,
  ];
}

/** What `run` and `setup assist` report after handing a run to hc. Exit 3: the work is in progress. */
function dispatchResult(
  deps: Deps,
  run: AnyRun,
  what: string,
  warnings: readonly string[],
): CommandResult {
  const collect = `bungo collect --run ${run.run_id}`;
  const text =
    run.state === "dispatched"
      ? [
          `Dispatched ${what} as run ${run.run_id} (terminal ${run.terminal.address}) at ${clock(deps.now(), deps.timeZone)}.`,
          `The agent works in the background. Later: ${collect}`,
        ]
      : run.state === "delivery_uncertain"
        ? [
            `The connection dropped while starting run ${run.run_id}. It may or may not be running.`,
            `Do not start it again. Reconcile with: ${collect}`,
          ]
        : [
            ...notStartedLines(run),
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
      ...(run.start_screen ? { screen: run.start_screen } : {}),
      ...(run.start_prompt !== undefined
        ? { failure: "agent_trust_prompt", prompt: run.start_prompt }
        : {}),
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
      : [
          ...listRuns(project, filter.story),
          ...listDraftRuns(project, filter.story),
          ...listFeelRuns(project, filter.story),
          ...listReframeRuns(project, filter.story),
          ...(filter.story === undefined ? listSetupRuns(project) : []),
        ].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  const rows = runs.map((r) => ({
    run_id: r.run_id,
    story: isSetupRun(r) ? null : r.story,
    stage: isSetupRun(r) ? SETUP_SCOPE : r.stage,
    ...(isSetupRun(r) ? { setup_task: r.task } : {}),
    ...(isDraftRun(r) ? { draft_round: r.round, draft_step: r.step } : {}),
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
              `${r.run_id}  ${r.draft_step !== undefined ? `draft round ${r.draft_round}/${r.draft_step} (${r.role})` : `${r.stage}/${r.setup_task !== undefined ? `${r.setup_task} (${r.role})` : r.role}`}  ${r.state}  ${stamp(r.updated_at, deps.timeZone)}  ${r.last_note}`,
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
  if (isDraftRun(loaded)) {
    return collectRun(deps, project, loaded, options, {
      ...draftCollectSpec(project, loaded),
      held: (run) => ({
        run,
        lines: [`To go on with the round: bungo draft --story ${run.story}`],
        data: {},
      }),
      alreadyHeld: `To go on with the round: bungo draft --story ${loaded.story}`,
    });
  }
  if (isFeelRun(loaded)) {
    return collectRun(deps, project, loaded, options, {
      ...feelCollectSpec(project, loaded),
      held: (run) => ({
        run,
        lines: [`What it proposes is not recorded yet. To go on: bungo feel --story ${run.story}`],
        data: {},
      }),
      alreadyHeld: `To go on: bungo feel --story ${loaded.story}`,
    });
  }
  if (isReframeRun(loaded)) {
    return collectRun(deps, project, loaded, options, {
      ...reframeCollectSpec(loaded),
      held: (run) => ({
        run,
        lines: [
          `What it proposes is not recorded yet. To go on: bungo reframe --story ${run.story} --from ${run.from.kind}`,
        ],
        data: {},
      }),
      alreadyHeld: `To go on: bungo reframe --story ${loaded.story} --from ${loaded.from.kind}`,
    });
  }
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
      const client = await deps.connectHc(hcConfig(project));
      hc = client;
      await client.hello();
      if (run.terminal.address === undefined) {
        // The start was never confirmed. Look for it before deciding anything.
        const found = await retryUnavailable(
          () => client.list(startLabels(run)),
          deps,
          watchOptions(project).pollMs,
        );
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
        const address = run.terminal.address;
        terminal = await retryUnavailable(
          () => client.get(address),
          deps,
          watchOptions(project).pollMs,
        );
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

  const checked = verifyAndFreeze(deps, project, run, spec);
  run = checked.run;
  if (checked.problems.length > 0)
    return done(1, [`Run ${runId} was rejected:`, ...checked.problems.map((p) => `  - ${p}`)]);
  const tree = checked.tree as string;
  const after = spec.held(run, checked.frozen as string, deps.now().toISOString());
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

/**
 * Check what a worker left in its candidate dir and, when it holds, copy the
 * verified files into host-owned storage and hash the copy again. The run
 * ends up `held` or `invalid`; nothing a worker wrote is read from anywhere
 * else.
 */
function verifyAndFreeze<T extends AnyRun>(
  deps: Deps,
  project: Project,
  loaded: T,
  spec: Pick<CollectSpec<T>, "required" | "optional" | "contract" | "environment">,
): { run: T; problems: string[]; tree?: string; frozen?: string } {
  let run = loaded;
  const candidateDir = path.join(run.run_dir, ...run.candidate_dir.split("/"));
  const entries = scanDir(candidateDir);
  const problems = [
    ...bindingProblems(run, candidateDir),
    ...verifyCandidate(entries, {
      required: spec.required,
      optional: spec.optional,
      ...DEFAULT_CANDIDATE_LIMITS,
    }),
  ];
  let notes: string[] = [];
  if (problems.length === 0) {
    const present = entries.filter((e) => e.type === "file").map((e) => e.path);
    const identity = {
      run_id: run.run_id,
      round: run.round,
      attempt: run.attempt,
      nonce: run.nonce,
      package_sha256: run.package_sha256,
    };
    const result = checkResult(readCandidateJson(candidateDir, RESULT_FILE), identity, present);
    problems.push(...result.problems);
    notes = result.notes;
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
    return { run, problems };
  }

  // Freeze: copy the verified regular files into host-owned storage and re-hash the copy.
  const frozen = frozenDir(project, run.run_id);
  fs.rmSync(frozen, { recursive: true, force: true });
  copyFiles(
    candidateDir,
    frozen,
    entries.filter((e) => e.type === "file").map((e) => e.path),
  );
  const tree = candidateDigest(entries);
  if (candidateDigest(scanDir(frozen)) !== tree) {
    const changed = ["the candidate changed while it was being copied"];
    run = saveRun(
      project,
      { ...run, problems: changed },
      "invalid",
      "rejected: changed during freeze",
      at,
    );
    return { run, problems: changed };
  }
  run = saveRun(
    project,
    { ...run, tree_sha256: tree, problems: [], warnings: [...run.warnings, ...notes] },
    "held",
    `candidate verified and frozen (${tree.slice(0, 12)})`,
    at,
  );
  return { run, problems: [], tree, frozen };
}

function evidenceRel(story: string, runId: string): string {
  return `${ROADMAP_DIR}/stories/${story}/evidence/runs/${runId}`;
}

/**
 * File a held run as evidence: the verified candidate and a manifest of what
 * it was made from. Returns where it is, relative to the project root. The
 * manifest holds no absolute path: the run dir in the argv is written as a
 * placeholder.
 */
function fileEvidence(
  project: Project,
  run: RunStateFile | DraftRunFile | FeelRunFile | ReframeRunFile,
  frozen: string,
): string {
  const evidence = evidenceRel(run.story, run.run_id);
  const evidenceDir = path.join(project.root, ...evidence.split("/"));
  copyFiles(
    frozen,
    path.join(evidenceDir, "candidate"),
    scanDir(frozen)
      .filter((e) => e.type === "file")
      .map((e) => e.path),
  );
  writeJson(path.join(evidenceDir, "manifest.json"), {
    schema: "bungo-run-evidence/v1",
    run_id: run.run_id,
    attempt_id: attemptId(run),
    story: run.story,
    stage: run.stage,
    role: run.role,
    ...(isDraftRun(run) ? { draft: { round: run.round, step: run.step } } : {}),
    ...(isFeelRun(run) ? { feel: { round: run.round, reaction: run.reaction } } : {}),
    ...(isReframeRun(run) ? { reframe: { from: run.from, words_sha256: run.words_sha256 } } : {}),
    route: run.route,
    argv: run.argv.map((arg) => arg.split(run.run_dir).join("<run-dir>")),
    package_sha256: run.package_sha256,
    inputs_sha256: run.inputs_sha256,
    tree_sha256: run.tree_sha256,
    hc: run.hc ?? null,
    standard_sha256:
      isDraftRun(run) || isFeelRun(run) || isReframeRun(run) ? null : (run.standard_sha256 ?? null),
    skills_selected_by_bungo: run.skills,
    visible_in_environment: run.discoverable,
    inputs: run.inputs,
    review_targets: run.review_targets,
    write_boundary: "host-verified candidate dir; agent permission flags are not relied on",
    warnings: run.warnings,
  });
  return evidence;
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

  const evidence = fileEvidence(project, run, frozen);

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
  const { lock, warnings } = lockNow(project, sources);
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
  fallbacks: ReturnType<typeof goalFallbacks>,
): Promise<{ answers: Record<GoalQuestion, string>; kept: GoalQuestion[] }> {
  const answers = {} as Record<GoalQuestion, string>;
  const kept: GoalQuestion[] = [];
  for (const question of GOAL_QUESTIONS) {
    const fallback = fallbacks[question];
    if (fallback !== undefined)
      human.say(
        `${fallback.from === "story" ? "This piece's earlier answer" : "Project default"}: ${fallback.value}\n(press Enter to keep it, or type what you want for this piece)`,
      );
    const typed = await human.ask(GOAL_QUESTION_TEXT[question]);
    if (typed.trim() === "") {
      if (fallback === undefined)
        throw notReady(
          "goal_incomplete",
          `No answer for "${GOAL_QUESTION_TEXT[question]}". Nothing was recorded.`,
        );
      answers[question] = fallback.value;
      kept.push(question);
    } else answers[question] = typed;
  }
  return { answers, kept };
}

/**
 * What a command is given when the person's words are relayed by the agent
 * they talk to, and not typed at a terminal.
 */
export interface RelayOptions {
  /** Where the person said it: "chat", a channel, a call. Required for a relay. */
  relayedFrom?: string;
  /** The person's exact words. */
  verbatim?: string;
  /** A file that holds the person's exact words, for words that do not fit a flag. */
  verbatimFile?: string;
}

const MAX_RELAY_BYTES = 256 * 1024;

/** How the relayed form of a command is written, for messages that name it. */
const RELAY_HINT = '--relayed-from "<where they said it>" --verbatim "<their exact words>"';

/** The text of a file an agent relays a person's words in, as it is on disk. */
function readRelayFile(deps: Deps, name: string): string {
  const file = path.resolve(deps.cwd, name);
  if (!exists(file) || !fs.statSync(file).isFile())
    throw configError("relay_missing", `There is no file "${name}".`);
  if (fs.statSync(file).size > MAX_RELAY_BYTES)
    throw configError("relay_too_large", `"${name}" is larger than ${MAX_RELAY_BYTES / 1024} kB.`);
  return fs.readFileSync(file, "utf8");
}

/**
 * Answers relayed in one file, for a command that takes several answers (a
 * goal): a JSON object with exactly the given keys, each the person's words
 * for one question as a non-empty string. Each answer is taken as it is; a
 * file without one of the keys is refused, because a file is the whole
 * answer and nothing in it is read as "keep the default".
 */
function relayedAnswersFile(
  deps: Deps,
  name: string,
  keys: readonly string[],
  template: string,
): Record<string, string> {
  const shape = `{${keys.map((k) => `"${k}": "<their exact words>"`).join(", ")}}`;
  const refuse = (why: string): never => {
    throw configError(
      "answers_file_invalid",
      `${why} --verbatim-file for answers takes a JSON object with one key per answer, each the person's exact words: ${shape}. Without the file: ${template}. Nothing was recorded.`,
    );
  };
  let raw: unknown;
  try {
    raw = JSON.parse(readRelayFile(deps, name));
  } catch (error) {
    if (error instanceof BungoError) throw error;
    return refuse(`"${name}" is not JSON.`);
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return refuse(`"${name}" does not hold a JSON object.`);
  const record = raw as Record<string, unknown>;
  const unknown = Object.keys(record).filter((k) => !keys.includes(k));
  if (unknown.length > 0)
    refuse(
      `"${name}" has key(s) a goal does not take: ${unknown.map((k) => `"${k}"`).join(", ")}.`,
    );
  const answers: Record<string, string> = {};
  for (const key of keys) {
    const value = record[key];
    if (typeof value !== "string" || value.trim() === "")
      refuse(`"${name}" has no answer for "${key}".`);
    answers[key] = value as string;
  }
  return answers;
}

/**
 * The person's words as an agent relayed them, with where they were said.
 * Null when the command was given no relay at all. The words are taken as
 * they are: bungo cannot tell a quote from a summary, so the one who relays
 * is told, every time, that only the person's exact words belong here.
 */
function relayed(
  deps: Deps,
  options: RelayOptions,
  action: string,
  template?: string,
): { from: string; words: string } | null {
  if (
    options.relayedFrom === undefined &&
    options.verbatim === undefined &&
    options.verbatimFile === undefined
  )
    return null;
  const from = requireRelay(deps.env, action, options.relayedFrom, template);
  if (options.verbatim !== undefined && options.verbatimFile !== undefined)
    throw configError(
      "relay_one_verbatim",
      "Give the person's words once: as --verbatim, or in a file with --verbatim-file.",
    );
  let words = options.verbatim;
  if (options.verbatimFile !== undefined)
    words = readRelayFile(deps, options.verbatimFile).replace(/\s+$/, "");
  if (words === undefined || words.trim() === "")
    throw configError(
      "relay_needs_verbatim",
      `${action} from relayed words needs the words themselves: --verbatim "<their exact words>" or --verbatim-file <file>. Pass on what the person said, word for word; a summary or your own wording is not theirs.${template !== undefined ? ` The relayed form: ${template}.` : ""} Nothing was recorded.`,
    );
  return { from, words };
}

export interface GoalOptions extends RelayOptions {
  /** The person's answers to the three questions of a goal, word for word. */
  answers?: Partial<Record<GoalQuestion, string>>;
  /** The effects the person wants the piece to have, each named as an offered technique principle names it (D-20). */
  effects?: string[];
}

/** The flag each answer of a goal is relayed with. */
export const GOAL_FLAGS: Record<GoalQuestion, string> = {
  audience: "audience",
  desired_action: "desired-action",
  takeaway: "takeaway",
};

/**
 * The answers of a goal as the agent the person talks to relayed them: each
 * in its own flag, or all of them in one JSON file (`--verbatim-file`). Each
 * answer is stored as it was given. An answer not given keeps the previous
 * one (the project's default goal), as Enter does at a terminal; without one
 * it is refused. `--verbatim` is refused: a goal is several answers, and one
 * block of words would leave bungo to split them. The digest of the source
 * covers the answers that were given, under their keys.
 */
function relayedAnswers<K extends string>(
  deps: Deps,
  options: RelayOptions,
  ask: {
    action: string;
    keys: readonly K[];
    flags: Record<K, string>;
    labels: Record<K, string>;
    said: Partial<Record<K, string>>;
    previous: Partial<Record<K, string>> | null;
    template: string;
    note: string;
    noPrevious: string;
    /** Words relayed besides the answers (a goal's effects): with them, no answer has to be given, and they are in the digest. */
    extra?: [string, unknown][];
    /**
     * Called when an answer is missing, before the refusal: the caller may
     * keep the answers that are there and says so (D-102). Without it
     * nothing is kept, and the refusal says that.
     */
    keep?: (held: {
      answers: Partial<Record<K, string>>;
      missing: K[];
      kept: K[];
      source: RelayedSource;
    }) => {
      message: string;
      details: unknown;
    };
  },
): { answers: Record<K, string>; kept: K[]; source: RelayedSource } {
  if (options.verbatim !== undefined)
    throw configError(
      "goal_takes_answers",
      [
        `A goal is ${ask.keys.length} answers, one per question, so it takes no --verbatim. Put the person's exact words for each question in its own flag:`,
        `  ${ask.template}`,
        ...ask.keys.map((k) => `  --${ask.flags[k]}: ${ask.labels[k]}`),
        `Or put all of them in one JSON file and pass --verbatim-file <file>: {${ask.keys.map((k) => `"${ask.flags[k]}": "<their exact words>"`).join(", ")}}.`,
        `${ask.note} Nothing was recorded.`,
      ].join("\n"),
    );
  const from = requireRelay(deps.env, ask.action, options.relayedFrom, ask.template);
  let said: Partial<Record<K, string>> = ask.said;
  const flagged = ask.keys.filter((k) => (ask.said[k] ?? "").trim() !== "");
  if (options.verbatimFile !== undefined) {
    if (flagged.length > 0)
      throw configError(
        "relay_one_verbatim",
        "Give the answers once: each in its own flag, or all of them in a file with --verbatim-file. Nothing was recorded.",
      );
    const file = relayedAnswersFile(
      deps,
      options.verbatimFile,
      ask.keys.map((k) => ask.flags[k]),
      ask.template,
    );
    said = Object.fromEntries(ask.keys.map((k) => [k, file[ask.flags[k]]])) as Record<K, string>;
  }
  const given = ask.keys.filter((k) => (said[k] ?? "").trim() !== "");
  const extra = ask.extra ?? [];
  if (given.length === 0 && extra.length === 0)
    throw configError(
      "relay_needs_verbatim",
      `${ask.action} from relayed words needs the words themselves: ${ask.template}. Pass on what the person said, word for word; a summary or your own wording is not theirs. Nothing was recorded.`,
    );
  const answers = {} as Record<K, string>;
  const kept: K[] = [];
  const missing: K[] = [];
  for (const key of ask.keys) {
    const value = said[key];
    const before = ask.previous?.[key];
    if (value !== undefined && value.trim() !== "") answers[key] = value;
    else if (before !== undefined) {
      answers[key] = before;
      kept.push(key);
    } else missing.push(key);
  }
  const source = relayedSource(
    from,
    JSON.stringify([...given.map((key) => [key, answers[key]]), ...extra]),
  );
  if (missing.length > 0) {
    const held = ask.keep?.({ answers, missing, kept, source });
    throw configError(
      "goal_incomplete",
      held?.message ??
        `No answer for ${missing.map((key) => `"${ask.labels[key]}" (--${ask.flags[key]})`).join(", ")}, and ${ask.noPrevious}. The relayed form: ${ask.template}. Nothing was recorded.`,
      held?.details,
    );
  }
  return { answers, kept, source };
}

/**
 * `bungo goal`: record the person's goal for a piece, in their own words.
 * Required before any copy draft. The words are typed at a terminal, or
 * relayed word for word by the agent the person talks to.
 */
export async function cmdGoal(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  stageArg: string,
  options: GoalOptions = {},
): Promise<CommandResult> {
  if (!isStage(stageArg)) throw configError("unknown_stage", `Unknown stage "${stageArg}".`);
  const project = openProject(projectDir ?? deps.cwd);
  if (!stageDef(stageArg).before.some((g) => g.kind === "goal")) {
    throw configError("no_goal_gate", `Stage "${stageArg}" does not take a goal.`);
  }
  const given = GOAL_QUESTIONS.filter((q) => (options.answers?.[q] ?? "").trim() !== "");
  const effectsGiven = options.effects ?? [];
  // A person at a terminal may name the effect on their own command line;
  // without a terminal, an effect is relayed like an answer.
  const relayGiven =
    options.relayedFrom !== undefined ||
    options.verbatim !== undefined ||
    options.verbatimFile !== undefined ||
    given.length > 0 ||
    (effectsGiven.length > 0 && !deps.human.interactive);
  const goalRelay = `bungo goal --story ${storyId} --relayed-from "<where they said it>" ${GOAL_QUESTIONS.map((q) => `--${GOAL_FLAGS[q]} "<their exact words>"`).join(" ")}`;
  let answers: Record<GoalQuestion, string>;
  let kept: GoalQuestion[];
  let source: PersonSource = HUMAN_SOURCE;
  const story = loadStory(project, storyId);
  const setup = loadSetup(project);
  // An answer left out keeps this story's earlier answer; only a question the
  // story never answered takes the project's default.
  const earlier = latestGoal(story.records, stageArg);
  const fallbacks = goalFallbacks(earlier, setup.goal?.answers ?? null);
  // Effects are checked against the technique principles the story is
  // offered before anything is recorded.
  let catalog: Technique[] = [];
  if (effectsGiven.length > 0) catalog = loadTechniques(project, loadLayers(project, story));
  let effects = effectsGiven.length > 0 ? knownEffects(catalog, effectsGiven) : [];
  if (relayGiven) {
    const previous: Partial<Record<GoalQuestion, string>> = {};
    for (const question of GOAL_QUESTIONS) {
      const fallback = fallbacks[question];
      if (fallback !== undefined) previous[question] = fallback.value;
    }
    const relay = relayedAnswers(deps, options, {
      action: "Recording a goal",
      keys: GOAL_QUESTIONS,
      flags: GOAL_FLAGS,
      labels: GOAL_QUESTION_TEXT,
      said: options.answers ?? {},
      previous,
      template: goalRelay,
      note: `A longer note of theirs about the piece is material, not a goal: save their exact words in a file and attach it with bungo story add-material --story ${storyId} <file> --kind direction.`,
      noPrevious: "neither this story nor the project's default goal has an answer to keep",
      ...(effects.length > 0 ? { extra: [["effects", effects]] as [string, unknown][] } : {}),
    });
    answers = relay.answers;
    kept = relay.kept;
    source = relay.source;
  } else {
    requirePerson(deps.human, deps.env, "Recording a goal", goalRelay);
    heading(deps.human, `Goal for story ${storyId}`, ["Your words are recorded exactly as typed."]);
    ({ answers, kept } = await askAnswers(deps.human, fallbacks));
    await confirm(
      deps.human,
      [
        ...goalSummary(answers),
        ...(effects.length > 0 ? [`the effect you want: ${effects.join(", ")}`] : []),
      ],
      "goal_declined",
    );
  }
  // Effects not named this time keep this story's earlier ones, as answers do.
  const keptEffects = effects.length === 0 && (earlier?.effects ?? []).length > 0;
  if (keptEffects) effects = [...(earlier?.effects ?? [])];
  const keptStory = kept.filter((q) => fallbacks[q]?.from === "story");
  const at = deps.now().toISOString();
  const record: GoalRecord & { kept_project_default: GoalQuestion[] } = {
    type: "goal",
    id: `goal-${stageArg}-${deps.randomHex(8)}`,
    stage: stageArg,
    answers,
    kept_project_default: kept.filter((q) => fallbacks[q]?.from === "project-default"),
    ...(earlier !== null && keptStory.length > 0
      ? { kept_story_goal: { id: earlier.id, answers: keptStory } }
      : {}),
    ...(effects.length > 0 ? { effects } : {}),
    ...(keptEffects && earlier !== null ? { kept_effects_from: earlier.id } : {}),
    source,
    recorded_at: at,
  };
  const next = appendRecords(project, storyId, story.revision, [record]);
  // With an effect, the suggestion follows at once. It records nothing and
  // changes nothing: only the person's pick does.
  let suggestion: SuggestResult | null = null;
  if (effects.length > 0 && stageArg === "copy") {
    if (catalog.length === 0) catalog = loadTechniques(project, loadLayers(project, next));
    suggestion = suggestFor(project, next, loadLayers(project, next), catalog, effects);
  }
  return {
    exit: 0,
    data: {
      story: storyId,
      goal: record,
      revision: next.revision,
      ...(suggestion ? { suggestion } : {}),
    },
    text: [
      ...recorded(
        [
          `goal ${record.id} for story ${storyId} (revision ${next.revision}), ${sourceText(source)}`,
          ...(source.kind === "relayed" ? goalSummary(answers) : []),
          ...(effects.length > 0
            ? [
                `the effect you want: ${effects.join(", ")}${keptEffects ? " (kept from this piece's earlier goal)" : ""}`,
              ]
            : []),
        ],
        [],
      ),
      ...(suggestion ? ["", ...suggestionLines(suggestion), ""] : []),
      ...recorded(
        [],
        suggestion && suggestion.offered.length > 0
          ? [
              `show the person these, then relay what they pick: ${pickTemplate(storyId)}`,
              `or write without one: bungo draft --story ${storyId}`,
            ]
          : [
              `bungo draft --story ${storyId}   (or, on the staged path: bungo next --story ${storyId})`,
            ],
      ),
    ],
  };
}

// ---------------------------------------------------------------------------
// Technique principles (docs/design/bungo-design.md D-20)
// ---------------------------------------------------------------------------

/**
 * The technique principles a story's layers offer, each read from its skill's
 * entry file and checked against the lock. One that cannot be offered now
 * carries the reason in `problem`; nothing is refused for it here.
 */
function loadTechniques(project: Project, layers: readonly LayerRules[]): Technique[] {
  const offered = offeredTechniques(layers);
  if (offered.length === 0) return [];
  const sources = loadSources(project);
  const lock = loadLock(project);
  return offered.map(({ skill, offered_by }) => {
    const base = { skill, offered_by, tree_sha256: lock?.skills[skill]?.tree_sha256 ?? null };
    const source = sources.skills[skill];
    if (!source)
      return {
        ...base,
        meta: null,
        problem: `it is not registered in ${RULES_DIR}/skill-sources.json`,
      };
    if (source.axis !== "principles")
      return {
        ...base,
        meta: null,
        problem: `it is registered on the ${source.axis} axis; a technique principle is a principles skill`,
      };
    let text: string;
    try {
      const dir = path.join(rootDir(project, sources, source.root), ...source.path.split("/"));
      text = readSkillFile(dir, project.root, source.entry ?? "SKILL.md", skill).toString("utf8");
    } catch (error) {
      if (error instanceof BungoError) return { ...base, meta: null, problem: error.message };
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { ...base, meta: null, problem: "its entry file does not exist" };
      throw error;
    }
    const parsed = parseTechnique(text);
    if (!parsed.meta)
      return {
        ...base,
        meta: null,
        problem:
          parsed.problems.length > 0
            ? parsed.problems.join("; ")
            : "its entry file has no technique: block in its front matter",
      };
    if (!lock || base.tree_sha256 === null)
      return {
        ...base,
        meta: parsed.meta,
        problem: "it is not in the skills lock; run `bungo lock`",
      };
    const drift = verifyLock(lock, observeSkills(project, sources, [skill]), [skill]);
    if (drift.length > 0)
      return {
        ...base,
        meta: parsed.meta,
        problem: `it changed since the skills lock (${drift.map((d) => d.kind).join(", ")}); review it and run \`bungo lock\``,
      };
    return { ...base, meta: parsed.meta };
  });
}

/** The effects a catalog offers, as one line for a person. */
function effectList(catalog: readonly Technique[]): string {
  const effects = effectsOf(catalog);
  return effects.length === 0
    ? "none (no technique principle is offered)"
    : effects.map((e) => `${e.name} (${e.techniques.length})`).join(", ");
}

const NO_TECHNIQUES =
  'No rules layer of this story offers a technique principle. A layer offers them with "techniques": ["<skill id>", ...]; each is a principles skill whose entry file has a technique: block in its front matter.';

/** Effects a person named, checked against the catalog. Anything unknown is refused and nothing is recorded. */
function knownEffects(catalog: readonly Technique[], named: readonly string[]): string[] {
  const { known, unknown } = matchEffects(catalog, named);
  if (unknown.length > 0)
    throw configError(
      "effect_unknown",
      `${unknown.map((u) => `"${u}"`).join(", ")} ${unknown.length === 1 ? "is not an effect" : "are not effects"} of the technique principles this story is offered. Effects: ${effectList(catalog)}. An effect is named exactly as listed.${catalog.length === 0 ? ` ${NO_TECHNIQUES}` : ""} Nothing was recorded.`,
      { unknown, effects: effectsOf(catalog) },
    );
  return known;
}

/**
 * The person's own words a technique's `clashes` are looked for in: the
 * answers of the story's goal and the entries of their confirmed feedback.
 */
function personTexts(story: Story): PersonText[] {
  const out: PersonText[] = [];
  const goal = latestGoal(story.records, "copy");
  if (goal) {
    for (const question of GOAL_QUESTIONS)
      out.push({
        where: `your goal (${GOAL_LABEL[question]})`,
        text: goal.answers[question],
      });
  }
  for (const record of story.records) {
    if (record.type !== "reaction") continue;
    const feedback = feedbackOf(story, record.id);
    if (!feedbackConfirmed(feedback)) continue;
    for (const entry of feedback?.entries ?? [])
      out.push({
        where: `your feedback on round ${record.round} (${FIELD_TEXT[entry.field].label})`,
        text: entry.text,
      });
  }
  return out;
}

const GOAL_LABEL: Record<GoalQuestion, string> = {
  audience: "who it is for",
  desired_action: "what they should do",
  takeaway: "what they take away",
};

/** The stories whose decisions about techniques count for this one: the same brand, this one included. */
function historyStories(project: Project, story: Story): HistoryStory[] {
  const out: HistoryStory[] = [];
  for (const id of listStoryIds(project)) {
    if (id === story.id) {
      out.push({ id, records: story.records });
      continue;
    }
    try {
      const other = loadStory(project, id);
      if (other.brand === story.brand) out.push({ id, records: other.records });
    } catch (error) {
      // A story that does not load holds no decisions for this one.
      if (!(error instanceof BungoError)) throw error;
    }
  }
  return out;
}

function suggestFor(
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  catalog: readonly Technique[],
  effects: readonly string[],
): SuggestResult {
  return suggestTechniques({
    catalog,
    effects,
    words: personTexts(story),
    hasMaterial:
      (story.material ?? []).length > 0 || layers.some((l) => (l.material ?? []).length > 0),
    history: historyStories(project, story),
  });
}

/** The effects a suggestion is for: the ones given, else the ones on the story's goal. */
function effectsToSuggest(
  storyId: string,
  story: Story,
  catalog: readonly Technique[],
  given: readonly string[],
): string[] {
  if (given.length > 0) return knownEffects(catalog, given);
  const effects = latestGoal(story.records, "copy")?.effects ?? [];
  if (effects.length === 0)
    throw notReady(
      "no_effect",
      `The goal of story ${storyId} names no effect, so there is nothing to suggest for. Effects: ${effectList(catalog)}. The person names one with their goal: bungo goal --story ${storyId} --relayed-from "<where they said it>" --effect <name>. To look before that: bungo technique suggest --story ${storyId} --effect <name>.${catalog.length === 0 ? ` ${NO_TECHNIQUES}` : ""}`,
      { effects: effectsOf(catalog) },
    );
  return effects;
}

/** A technique as `technique list` shows it. */
function techniqueView(t: Technique): Record<string, unknown> {
  return {
    skill: t.skill,
    offered_by: t.offered_by,
    tree_sha256: t.tree_sha256,
    ...(t.meta ? t.meta : {}),
    ...(t.problem !== undefined ? { problem: t.problem } : {}),
  };
}

function pickTemplate(storyId: string): string {
  return `bungo technique pick --story ${storyId} --relayed-from "<where they said it>" --pick-text "<the title, as shown>"... [--skip-text "<the title, as shown>"]... --verbatim "<their exact words>"`;
}

/** The latest pick of a story, in one line. */
function choiceLine(choice: TechniqueChoiceRecord | null): string {
  if (!choice) return "No technique principle is picked for this story yet.";
  if (choice.picked.length === 0)
    return `The latest choice (${choice.id}, ${choice.recorded_at.slice(0, 10)}) picked none, so later rounds use none.`;
  return `Picked now (${choice.id}, ${choice.recorded_at.slice(0, 10)}): ${choice.picked.map((p) => p.title).join("; ")}. Later rounds' writer and reviewer are given these.`;
}

export interface TechniqueOptions extends RelayOptions {
  story?: string;
  effects?: string[];
  pickText?: string[];
  skipText?: string[];
  pickNone?: boolean;
}

export const TECHNIQUE_ACTIONS = ["list", "suggest", "pick"] as const;

/**
 * `bungo technique <action>`: technique principles, for the effect a person
 * wants a piece to have. `list` and `suggest` read and record nothing; an
 * agent runs them without asking. `pick` records the person's own choice,
 * typed at a terminal or relayed word for word, and only that choice puts a
 * technique into a round (docs/design/bungo-design.md D-20).
 */
export async function cmdTechnique(
  deps: Deps,
  projectDir: string | undefined,
  action: string,
  options: TechniqueOptions = {},
): Promise<CommandResult> {
  if (!(TECHNIQUE_ACTIONS as readonly string[]).includes(action))
    throw configError(
      "unknown_action",
      `Unknown action "${action}". bungo technique ${TECHNIQUE_ACTIONS.join(" | ")}. See bungo technique --help.`,
    );
  const project = openProject(projectDir ?? deps.cwd);
  const given = options.effects ?? [];

  if (action === "list") {
    const story = options.story !== undefined ? loadStory(project, options.story) : null;
    const layers = story ? loadLayers(project, story) : [loadSharedLayer(project)];
    const scope = story ? `story ${story.id}'s rules layers` : "the shared layer";
    const catalog = loadTechniques(project, layers);
    const wanted = given.length > 0 ? knownEffects(catalog, given) : [];
    const shown =
      wanted.length > 0
        ? catalog.filter((t) => t.meta?.effects.some((e) => wanted.includes(e)) ?? false)
        : catalog;
    const text: string[] = [];
    if (catalog.length === 0) text.push(NO_TECHNIQUES);
    else {
      text.push(
        `${catalog.length} technique principle${catalog.length === 1 ? " is" : "s are"} offered by ${scope}${wanted.length > 0 ? `; ${shown.length} help${shown.length === 1 ? "s" : ""} ${wanted.join(", ")}` : ""}. They are suggestions: none is used until a person picks it for a story.`,
        `Effects: ${effectList(catalog)}.`,
        "",
      );
      for (const t of shown) {
        text.push(`- ${t.meta?.title ?? t.skill}   [${t.skill}]`);
        if (t.meta)
          text.push(
            `  helps: ${t.meta.effects.join(", ")}`,
            `  fits: ${t.meta.fits}`,
            `  evidence: ${t.meta.evidence}`,
          );
        if (t.problem !== undefined) text.push(`  not offered now: ${t.problem}`);
      }
      text.push(
        "",
        `Next: bungo technique suggest --story <id> [--effect <name>]   (reads only; ranks them for one story)`,
      );
    }
    return {
      exit: 0,
      data: {
        scope: story ? { story: story.id } : { layer: "shared" },
        effects: effectsOf(catalog),
        ...(wanted.length > 0 ? { filter: wanted } : {}),
        techniques: shown.map(techniqueView),
      },
      text,
    };
  }

  if (options.story === undefined)
    throw configError("missing_option", `--story is required for bungo technique ${action}.`);
  const storyId = options.story;
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const catalog = loadTechniques(project, layers);
  const effects = effectsToSuggest(storyId, story, catalog, given);
  const result = suggestFor(project, story, layers, catalog, effects);
  const current = latestTechniqueChoice(story.records);
  const template = pickTemplate(storyId);

  if (action === "suggest") {
    return {
      exit: 0,
      data: { story: storyId, effects, suggestion: result, choice: current },
      text: [
        ...suggestionLines(result),
        "",
        choiceLine(current),
        ...(result.offered.length > 0
          ? [
              "",
              "Show the person these, then pass on what they picked, each by its title as shown, and their reply word for word:",
              `  ${template}`,
              `  bungo technique pick --story ${storyId} --relayed-from "<where they said it>" --pick-none --verbatim "<their exact words>"   (none)`,
            ]
          : []),
      ],
    };
  }

  // pick
  const what = "Recording which technique principles the person picked";
  const pickText = options.pickText ?? [];
  const skipText = options.skipText ?? [];
  const decided = pickText.length > 0 || skipText.length > 0 || options.pickNone === true;
  const relay = relayed(deps, options, what, template);
  if (!relay && decided) requireRelay(deps.env, what, undefined, template);
  requireHost(deps.env, what);
  const offered = result.offered;
  const listing = offered.map((s) =>
    listItem(String(s.rank), s.title, [
      `helps: ${s.serves.join(", ")}  [${s.skill}]`,
      ...s.conflicts.map((c) =>
        c.kind === "stated"
          ? `conflict: ${c.where} says "${c.quote}"`
          : `conflict: you set it aside before (${c.where})`,
      ),
    ]),
  );
  const items = offered.map((s) => ({
    number: String(s.rank),
    text: s.title,
    skill: s.skill,
    serves: s.serves,
  }));
  const scope: PickScope = {
    action: what,
    template,
    noun: "technique",
    of: "the techniques suggested now",
    texts: offered.map((s) => s.title),
    numbers: offered.map((s) => String(s.rank)),
    listing,
    items,
  };
  if (!relay)
    requireTerminalOr(
      deps,
      what,
      template,
      [
        `For the effect${effects.length === 1 ? "" : "s"} ${effects.join(", ")}, these technique principles are suggested. The person picks the ones to use (--pick-text), may set some aside (--skip-text), or picks none (--pick-none).`,
        ...listing,
      ],
      { effects, items },
    );
  else if (!decided) throw decisionRequired(what, template, listing);
  const item = (s: Suggestion, byContent: boolean): TechniqueItem => ({
    skill: s.skill,
    title: s.title,
    tree_sha256: s.tree_sha256,
    ...(byContent ? { matched_by: "content" as const } : {}),
  });
  const picked: TechniqueItem[] = [];
  const setAside: TechniqueItem[] = [];
  let words: string;
  let source: PersonSource;
  if (relay) {
    if (options.pickNone === true && (pickText.length > 0 || skipText.length > 0))
      throw configError(
        "invalid_pick",
        "--pick-none picks none, so it cannot be given with --pick-text or --skip-text. Nothing was recorded.",
      );
    const pickedAt = new Set(pickText.map((t) => pickByText(scope, "pick-text", t)));
    const skippedAt = new Set(skipText.map((t) => pickByText(scope, "skip-text", t)));
    const both = [...pickedAt].filter((i) => skippedAt.has(i));
    if (both.length > 0)
      throw configError(
        "invalid_pick",
        `${both.map((i) => `"${offered[i]?.title ?? ""}"`).join(", ")} is named both as picked and as set aside. Nothing was recorded.`,
      );
    offered.forEach((s, i) => {
      if (pickedAt.has(i)) picked.push(item(s, true));
      if (skippedAt.has(i)) setAside.push(item(s, true));
    });
    words = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
    heading(deps.human, `Technique principles for story ${storyId}`, [
      "Your answers are recorded exactly as typed. Nothing is used until you pick it.",
    ]);
    for (const line of suggestionLines(result)) deps.human.say(line);
    const answers: string[] = [];
    for (const s of offered) {
      const answer = await deps.human.ask(
        `${s.rank}) ${s.title}: type y to use it, n to set it aside, or press Enter to leave it.`,
      );
      const said = answer.trim().toLowerCase();
      if (said === "") continue;
      if (/^(y|yes|use)\b/.test(said)) picked.push(item(s, false));
      else if (/^(n|no|skip)\b/.test(said)) setAside.push(item(s, false));
      else
        throw notReady("choice_unclear", `"${answer}" is not y, n or Enter. Nothing was recorded.`);
      answers.push(`${s.title}: ${answer}`);
    }
    const why = await deps.human.ask("In your own words, why? (press Enter to skip)");
    words = why.trim() !== "" ? why : answers.join("\n");
    source = HUMAN_SOURCE;
    await confirm(
      deps.human,
      [
        picked.length > 0
          ? `use: ${picked.map((p) => p.title).join("; ")}`
          : "use none: later rounds of this piece use no technique principle",
        ...(setAside.length > 0 ? [`set aside: ${setAside.map((p) => p.title).join("; ")}`] : []),
      ],
      "choice_declined",
    );
  }
  const record: TechniqueChoiceRecord = {
    type: "technique-choice",
    id: `technique-${deps.randomHex(8)}`,
    effects,
    offered: offered.map((s) => item(s, false)),
    picked,
    set_aside: setAside,
    words,
    source,
    recorded_at: deps.now().toISOString(),
  };
  const next = appendRecords(project, storyId, story.revision, [record]);
  return {
    exit: 0,
    data: { story: storyId, choice: record, revision: next.revision },
    text: recorded(
      [
        `technique choice ${record.id} for story ${storyId} (revision ${next.revision}), ${sourceText(source)}`,
        picked.length > 0
          ? `use: ${picked.map((p) => p.title).join("; ")}`
          : "use none: later rounds of this piece use no technique principle",
        ...(setAside.length > 0 ? [`set aside: ${setAside.map((p) => p.title).join("; ")}`] : []),
        "The writer and the reviewer of the next rounds are given what was picked; earlier rounds are unchanged.",
      ],
      [`bungo draft --story ${storyId}`],
    ),
  };
}

function goalSummary(answers: Record<GoalQuestion, string>): string[] {
  return [
    `who it is for: "${brief(answers.audience)}"`,
    `what they should do: "${brief(answers.desired_action)}"`,
    `what they take away: "${brief(answers.takeaway)}"`,
  ];
}

type SetupGoalKey = "channel" | "language" | GoalQuestion;
const SETUP_GOAL_KEYS: readonly SetupGoalKey[] = ["channel", "language", ...GOAL_QUESTIONS];
const SETUP_GOAL_FLAGS: Record<SetupGoalKey, string> = {
  channel: "channel",
  language: "language",
  ...GOAL_FLAGS,
};
const SETUP_GOAL_TEXT: Record<SetupGoalKey, string> = {
  ...PROJECT_QUESTION_TEXT,
  ...GOAL_QUESTION_TEXT,
};
/** The relayed form of `bungo setup goal` for some of its answers, all of them by default. */
const setupGoalRelay = (keys: readonly SetupGoalKey[] = SETUP_GOAL_KEYS): string =>
  `${SETUP_GOAL_COMMAND} --relayed-from "<where they said it>" ${keys.map((k) => `--${SETUP_GOAL_FLAGS[k]} "<their exact words>"`).join(" ")}`;
const SETUP_GOAL_RELAY = setupGoalRelay();

/** The answers of a goal that is not complete yet, as they wait; none when there are none. */
function partialAnswers(setup: Setup): Partial<Record<SetupGoalKey, string>> {
  const out: Partial<Record<SetupGoalKey, string>> = {};
  for (const key of SETUP_GOAL_KEYS) {
    const value = setup.goalPartial?.answers[key];
    if (typeof value === "string" && value.trim() !== "") out[key] = value;
  }
  return out;
}

/**
 * What comes after the project's goal (D-102): the round of the project's
 * only story when nothing it needs is missing, else what is missing, in the
 * words and the order of `bungo next`. With several stories, `next` says it
 * for each.
 */
function afterSetupGoal(project: Project): { lines: string[]; data: Record<string, unknown> } {
  const ids = listStoryIds(project);
  if (ids.length === 0)
    return {
      lines: [`Next: ${ADD_STORY_COMMAND}`],
      data: { story: null, recommended: ADD_STORY_COMMAND },
    };
  const only = ids.length === 1 ? (ids[0] as string) : null;
  if (only === null)
    return {
      lines: [
        "Next: bungo next --story <id>   (what each piece still needs before its round: bungo draft --story <id>)",
      ],
      data: { story: null, recommended: "bungo next --story <id>" },
    };
  let blockers: DraftBlocker[];
  let next: DraftState["next"];
  try {
    const story = loadStory(project, only);
    next = draftState(story, reviewLoopCap(loadLayers(project, story))?.max_rounds ?? null).next;
    blockers = next === "draft" ? draftBlockers(project, story) : [];
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return {
      lines: [`Next: bungo next --story ${only}`],
      data: { story: only, recommended: `bungo next --story ${only}` },
    };
  }
  if (next !== "draft")
    return {
      lines: [`Next: bungo next --story ${only}`],
      data: { story: only, recommended: `bungo next --story ${only}` },
    };
  const draft = `bungo draft --story ${only}`;
  const first = blockers[0];
  return first === undefined
    ? { lines: [`Next: ${draft}`], data: { story: only, blockers, recommended: draft } }
    : {
        lines: [
          `Next: story ${only} is not ready for a round yet. What it still needs, in this order:`,
          ...blockers.map((blocker, i) => `  ${i + 1}. ${blocker.message}`),
          `  Then: ${draft}`,
        ],
        data: { story: only, blockers, recommended: first.command ?? null },
      };
}

/** True when `bungo setup goal` was given any part of the relayed form. */
function setupGoalRelayGiven(options: SetupOptions): boolean {
  return (
    options.relayedFrom !== undefined ||
    options.verbatim !== undefined ||
    options.verbatimFile !== undefined ||
    options.channel !== undefined ||
    options.language !== undefined ||
    Object.values(options.answers ?? {}).some((v) => v !== undefined)
  );
}

/** Keep the attribution of just the answers that survive an update, without changing a relay's digest. */
function keptGoalContributions(
  contributions: readonly SetupGoalContribution[],
  keys: readonly string[],
): SetupGoalContribution[] {
  return contributions
    .map((entry) => ({ ...entry, keys: entry.keys.filter((key) => keys.includes(key)) }))
    .filter((entry) => entry.keys.length > 0);
}

/** Read older single-source files as well as the per-relay provenance now written. */
function goalContributions(setup: Setup): SetupGoalContribution[] {
  const goal = setup.goal;
  const partial = setup.goalPartial;
  const held = goal?.kept_partial;
  const earlier = held ? ("contributions" in held ? held.contributions : [held]) : [];
  const complete =
    goal?.contributions ??
    (goal
      ? [
          ...earlier,
          {
            keys: SETUP_GOAL_KEYS.filter(
              (key) => !goal.kept_previous?.includes(key) && !held?.keys.includes(key),
            ),
            source: goal.source,
            recorded_at: goal.recorded_at,
          },
        ]
      : []);
  return [
    ...keptGoalContributions(
      complete,
      SETUP_GOAL_KEYS.filter((key) => partial?.answers[key] === undefined),
    ),
    ...(partial?.contributions ??
      (partial
        ? [
            {
              keys: Object.keys(partial.answers),
              source: partial.source,
              recorded_at: partial.recorded_at,
            },
          ]
        : [])),
  ];
}

/**
 * The project's default goal as the agent the person talks to relayed it:
 * the channel, the language and the three answers, each the person's own
 * words. One that is not given keeps what the project already has, as at a
 * terminal; without it the goal is refused (`goal_incomplete`).
 */
function relaySetupGoal(
  deps: Deps,
  project: Project,
  setup: Setup,
  options: SetupOptions,
): { goal: SetupGoal; kept: SetupGoalKey[]; keptPartial: SetupGoalKey[] } {
  // What an answer left out keeps: the goal on record, and over it what was
  // relayed since for a goal that is not complete yet.
  const waiting = partialAnswers(setup);
  const fromPartial = (key: SetupGoalKey): boolean => waiting[key] !== undefined;
  const previous: Partial<Record<SetupGoalKey, string>> | null =
    setup.goal || Object.keys(waiting).length > 0
      ? {
          ...(setup.goal
            ? {
                channel: setup.goal.project.channel,
                language: setup.goal.project.language,
                ...setup.goal.answers,
              }
            : {}),
          ...waiting,
        }
      : null;
  const files = setupFiles(project);
  const contributions = goalContributions(setup);
  const relay = relayedAnswers(deps, options, {
    action: "Recording the project's default goal",
    keys: SETUP_GOAL_KEYS,
    flags: SETUP_GOAL_FLAGS,
    labels: SETUP_GOAL_TEXT,
    said: {
      ...(options.channel !== undefined ? { channel: options.channel } : {}),
      ...(options.language !== undefined ? { language: options.language } : {}),
      ...options.answers,
    },
    previous,
    template: SETUP_GOAL_RELAY,
    note: "One piece's own goal is recorded with bungo goal --story <id>.",
    noPrevious: "the project has no default goal yet to keep it from",
    // An answer is missing: the ones that are there are kept beside the
    // goal, so that only what is missing has to be relayed (D-102).
    keep: ({ answers, missing, kept, source }) => {
      const recorded_at = deps.now().toISOString();
      const partial: SetupGoalPartial = {
        schema: "bungo-setup-goal-partial/v1",
        answers,
        missing,
        contributions: [
          ...keptGoalContributions(contributions, kept),
          {
            keys: SETUP_GOAL_KEYS.filter((key) => !kept.includes(key) && !missing.includes(key)),
            source,
            recorded_at,
          },
        ],
        source,
        recorded_at,
      };
      writeJson(files.goalPartial, partial);
      const have = SETUP_GOAL_KEYS.filter((key) => answers[key] !== undefined);
      return {
        message: [
          `The project's default goal is not recorded yet: no answer for ${missing.map((key) => `"${SETUP_GOAL_TEXT[key]}" (--${SETUP_GOAL_FLAGS[key]})`).join(", ")}.`,
          `The ${have.length === 1 ? "answer" : `${have.length} answers`} given ${have.length === 1 ? "is" : "are"} kept word for word in ${GOAL_PARTIAL_REL} (${have.map((key) => `--${SETUP_GOAL_FLAGS[key]}`).join(", ")}), so only what is missing has to be relayed:`,
          `  ${setupGoalRelay(missing)}`,
          "Until then the project has no default goal, and nothing is written for one.",
        ].join("\n"),
        details: {
          missing: missing.map((key) => SETUP_GOAL_FLAGS[key]),
          kept: have.map((key) => SETUP_GOAL_FLAGS[key]),
          partial: GOAL_PARTIAL_REL,
        },
      };
    },
  });
  const { channel, language, ...answers } = relay.answers;
  const keptPartial = relay.kept.filter(fromPartial);
  const keptGoal = relay.kept.filter((key) => !fromPartial(key));
  const recorded_at = deps.now().toISOString();
  const goal: SetupGoal = {
    schema: "bungo-setup-goal/v1",
    project: { channel, language },
    answers,
    ...(keptGoal.length > 0 ? { kept_previous: keptGoal } : {}),
    ...(keptPartial.length > 0 && setup.goalPartial
      ? {
          kept_partial: {
            keys: keptPartial,
            contributions: keptGoalContributions(contributions, keptPartial),
          },
        }
      : {}),
    contributions: [
      ...keptGoalContributions(contributions, relay.kept),
      {
        keys: SETUP_GOAL_KEYS.filter((key) => !relay.kept.includes(key)),
        source: relay.source,
        recorded_at,
      },
    ],
    source: relay.source,
    recorded_at,
  };
  writeJson(files.goal, goal);
  fs.rmSync(files.goalPartial, { force: true });
  return { goal, kept: keptGoal, keptPartial };
}

/**
 * Ask for the project's default goal and record it. Returns null when the
 * person cancels. Only called with a person at the terminal.
 */
async function recordSetupGoal(
  deps: Deps,
  project: Project,
  setup: Setup,
): Promise<SetupGoal | null> {
  heading(deps.human, "Project setup: the default goal", [
    "You lead; your words are recorded exactly as typed.",
  ]);
  // What was relayed before for a goal that is not complete yet is not asked
  // for again: the channel and the language are taken, and the three answers
  // are shown to keep with Enter.
  const waiting = partialAnswers(setup);
  const channel =
    setup.goal?.project.channel ??
    waiting.channel ??
    (await deps.human.ask(SETUP_GOAL_TEXT.channel));
  const language =
    setup.goal?.project.language ??
    waiting.language ??
    (await deps.human.ask(SETUP_GOAL_TEXT.language));
  if (channel.trim() === "" || language.trim() === "")
    throw notReady(
      "setup_incomplete",
      `The channel and the language are both required. The language is ${LANGUAGE_FORMAT}. Nothing was recorded.`,
    );
  const { audience, desired_action, takeaway } = waiting;
  const relayedBefore = {
    ...(audience !== undefined ? { audience } : {}),
    ...(desired_action !== undefined ? { desired_action } : {}),
    ...(takeaway !== undefined ? { takeaway } : {}),
  };
  const { answers } = await askAnswers(
    deps.human,
    goalFallbacks(
      null,
      setup.goal?.answers ??
        (Object.keys(relayedBefore).length > 0
          ? (relayedBefore as Record<GoalQuestion, string>)
          : null),
    ),
  );
  await confirm(
    deps.human,
    [`channel: ${channel}`, `language: ${language}`, ...goalSummary(answers)],
    "setup_declined",
  );
  const goal: SetupGoal = {
    schema: "bungo-setup-goal/v1",
    project: { channel, language },
    answers,
    source: HUMAN_SOURCE,
    recorded_at: deps.now().toISOString(),
  };
  const files = setupFiles(project);
  writeJson(files.goal, goal);
  fs.rmSync(files.goalPartial, { force: true });
  return goal;
}

/**
 * `bungo approve`: record a person's decision for the human gate that is
 * pending now. The words are typed at a terminal, or relayed word for word by
 * the agent the person talks to. Either way the approval is bound to the seal
 * of the stage as it stands now, and a later change to the stage undoes it.
 */
export async function cmdApprove(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  gate: string,
  options: RelayOptions = {},
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  const relay = relayed(
    deps,
    options,
    "Recording an approval",
    `bungo approve --story ${storyId} --gate ${gate} ${RELAY_HINT}`,
  );
  if (!relay)
    requirePerson(
      deps.human,
      deps.env,
      "Recording an approval",
      `bungo approve --story ${storyId} --gate ${gate} ${RELAY_HINT}`,
    );
  const ctx = loadContext(project, storyId);
  const step = ctx.evaluator.derive().step;
  if (step.kind !== "human" || step.record !== "approval" || step.gate !== gate)
    throw notNext(step, `Gate "${gate}"`);
  let verbatim: string;
  let source: PersonSource = HUMAN_SOURCE;
  if (relay) {
    verbatim = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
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
        heading(deps.human, `Gate ${gate}, story ${storyId}`, [
          "Recommended (you only need to confirm or say what to change):",
        ]);
        for (const item of doc.items ?? []) {
          deps.human.say(
            `- ${item.question ?? ""}\n    default: ${item.default?.text ?? ""}\n    why: ${item.default?.rationale ?? ""}`,
          );
          for (const alternative of item.alternatives ?? [])
            deps.human.say(`    or: ${alternative.text ?? ""}`);
        }
      }
    }
    verbatim = await deps.human.ask(step.questions.join("\n"));
    if (verbatim.trim() === "")
      throw notReady("approval_empty", "No answer was typed. Nothing was recorded.");
    await confirm(
      deps.human,
      [`gate "${gate}" of story ${storyId} passes, in your words: "${brief(verbatim, 200)}"`],
      "approval_declined",
    );
  }
  const record: ApprovalRecord = {
    type: "approval",
    id: `approval-${gate}-${deps.randomHex(8)}`,
    stage: step.stage,
    gate,
    verbatim,
    bound_sha256: ctx.evaluator.seal(step.stage),
    source,
    recorded_at: deps.now().toISOString(),
  };
  const next = appendRecords(project, storyId, ctx.story.revision, [record]);
  return {
    exit: 0,
    data: { story: storyId, approval: record, revision: next.revision },
    text: recorded(
      [
        relay
          ? `the person's approval of gate "${gate}" of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"`
          : `${record.id} for story ${storyId} (revision ${next.revision})`,
      ],
      [`bungo next --story ${storyId}`],
    ),
  };
}

function flagLines(flags: readonly AxisFlag[], waivers: readonly WaiverRecord[] = []): string[] {
  const kept = new Map(waivers.map((w) => [w.sentence_sha256, w.source]));
  return flags.map((f) => {
    const source = kept.get(f.sentence_sha256);
    const decided = f.resolved
      ? `  (stays, by decision${source !== undefined ? `, ${sourceText(source)}` : ""})`
      : "";
    return `  ${f.sentence_sha256.slice(0, 12)}  ${f.file}:${f.line}  [${f.matched.join(", ")}]${decided}\n      ${f.sentence}`;
  });
}

/**
 * Refuse a skill id that is not registered in skill-sources.json, naming the
 * registered ids closest to it. Otherwise a typo would be linted as an empty
 * skill and reported as clean.
 */
function requireRegistered(project: Project, skill: string): void {
  const sources = sourcesOrNull(project);
  if (sources?.skills[skill] !== undefined) return;
  const ids = Object.keys(sources?.skills ?? {});
  const close = closestIds(skill, ids);
  throw configError(
    "unknown_skill",
    sources === null
      ? `Skill "${skill}" is not registered: ${RULES_DIR}/skill-sources.json does not exist.`
      : `Skill "${skill}" is not registered in ${RULES_DIR}/skill-sources.json.${
          close.length > 0
            ? ` Did you mean ${close.map((id) => `"${id}"`).join(" or ")}?`
            : ids.length > 0
              ? ` Registered: ${ids.join(", ")}.`
              : " No skill is registered."
        }`,
    { skill, suggestions: close },
  );
}

function contradictionLines(flags: readonly FlagStatus[]): string[] {
  return flags.map(
    (f) =>
      `  ${f.id.slice(0, 12)}  voice: ${f.voice_sentence}\n      ${f.other_skill}: ${f.other_sentence}\n      problem: ${f.problem}\n      the reviewer suggests: ${f.recommendation}`,
  );
}

/** A line for each decision a person revised: which one is current, and what it superseded (D-25). */
function revisionLines(decisions: readonly DecisionState[]): string[] {
  return decisions
    .filter((d) => d.state === "current" && d.supersedes !== undefined)
    .map((d) => {
      const before = decisions.filter((e) => e.flag_id === d.flag_id && e.state === "superseded");
      return `  revised decision of ${d.flag_id.slice(0, 12)}: ${d.id.slice(0, 12)} is current (supersedes ${(d.supersedes as string).slice(0, 12)}; ${before.length} earlier on record as superseded): "${brief(d.verbatim, 200)}"`;
    });
}

function proposalLines(proposals: readonly VoiceUpdateProposal[]): string[] {
  return proposals.map(
    (p) =>
      `${p.count} confirmed voice-log entries point the same way ("${p.direction}"). Consider updating the voice; then run \`bungo lock\` and \`bungo setup voice\`. Confirming the voice as it is also answers this.`,
  );
}

/**
 * The latest setup run of a task whose candidate is held and not yet taken up
 * by a person. For principles, a proposal the person answered closes the ones
 * before it (D-59): an older proposal left held is not offered again.
 */
function latestHeld(project: Project, task: SetupTaskId): SetupRunFile | null {
  const held = listSetupRuns(project, task).filter(
    (r) =>
      (r.state === "held" || (task === "principles" && r.state === "adopted")) &&
      r.tree_sha256 !== undefined,
  );
  const last = held[held.length - 1];
  return last && last.state === "held" ? last : null;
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
        case "principles-review":
          return [
            ...validateReview(
              doc,
              loaded.review_targets.map(({ run_id: _ignored, ...rest }) => rest),
            ),
            // D-59: one verdict per edit, so one edit can be held back on its own.
            ...(loaded.context.edit_ids !== undefined
              ? editVerdictProblems(doc, loaded.context.edit_ids)
              : []),
          ];
        case "principles-audit": {
          const skills = principleTexts(project, loaded);
          return skills
            ? validatePrinciplesAudit(doc, {
                sections: skills.flatMap((t) => principleSections(t.id, t.texts)),
                skills,
              })
            : [
                "a principle skill changed since this audit was dispatched; run `bungo setup assist principles-audit` again",
              ];
        }
        case "voice-log":
          return validateVoiceLogProposal(doc, loaded.context.refs ?? []);
        case "principles": {
          const skills = principleTexts(project, loaded);
          return skills
            ? validatePrinciplesProposal(doc, {
                skills,
                entryIds: loaded.context.entries ?? [],
                points: loaded.context.points ?? [],
                declarations: loaded.context.declarations === true,
              })
            : [
                "a principle skill changed since this proposal was dispatched; run `bungo setup converge` again",
              ];
        }
        case "voice-check": {
          const expected = voiceCheckTexts(project, loaded);
          return expected
            ? validateVoiceCheck(doc, {
                ...expected,
                sentences: scopedSentences(expected.voice.texts),
              })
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
        case "principles":
          return {
            run,
            lines: [
              "The proposed principle edits are held. They are not shown to anyone until an independent review passes.",
              "Next: bungo setup converge",
            ],
            data: {},
          };
        case "principles-review":
          return principlesReviewHeld(project, run, readCandidateJson(frozen, main), at);
        case "principles-audit":
          return principlesAuditHeld(project, run, readCandidateJson(frozen, main), at);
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
                  again: "standard (a new proposal; it is given these findings)",
                };
          return {
            run,
            lines:
              review.verdict === "pass"
                ? [
                    `The independent review of ${words.what} passed.`,
                    `Next, the person decides: bungo setup ${words.choose} (at a terminal; without one it prints what to show them and the relayed form)`,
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
              "Next, the person decides: bungo setup log (at a terminal; without one it prints what to show them and the relayed form)",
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
          // Both sentences of a flag are taken in the host's own split of the
          // text, so the same pair has the same identity from run to run, and
          // a pair already on record keeps its flag and its decision.
          const texts = voiceCheckTexts(project, run);
          const fresh = flagsFromCheck(
            readCandidateJson(frozen, main),
            voice.skill,
            texts
              ? {
                  voice: texts.voice.texts,
                  others: Object.fromEntries(texts.others.map((o) => [o.id, o.texts])),
                }
              : undefined,
          );
          const record: VoiceCheckRecord = {
            schema: "bungo-voice-check-record/v1",
            voice,
            checked: run.context.checked ?? [],
            run_id: run.run_id,
            attempt_id: attemptId(run),
            recorded_at: at,
            flags: mergeFlags(previous, fresh),
          };
          const raised = fresh.filter((f) => !previous.some((p) => p.id === f.id)).length;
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
              `Recorded the voice check: ${record.flags.length} contradiction(s) on record, ${open.length} undecided. This run raised ${fresh.length}; ${record.flags.length - previous.filter((p) => p.live).length} of them were not on record before.`,
              ...contradictionLines(open),
              ...(open.length > 0
                ? [
                    "A person decides each: bungo setup decide --flag <id prefix>. Undecided contradictions hold up the staged copy stage; `bungo draft` only warns about them.",
                  ]
                : []),
            ],
            data: { flags: record.flags, unresolved: open.length, raised },
          };
        }
      }
    },
    alreadyHeld: "Next: bungo setup status",
  };
}

/**
 * A principles review is collected (D-59). It gives a verdict per edit:
 * the edits that pass are offered and those that fail are not, with the
 * findings. Linked edits share the outcome. The conflicts the edits that
 * passed declare are copied into the setup dir, so `setup decide` can find
 * them; the ones the person discusses hold back the keep/drop list until
 * each has a decision, and a duplicate is only noted.
 */
function principlesReviewHeld(
  project: Project,
  run: SetupRunFile,
  doc: unknown,
  at: string,
): { run: SetupRunFile; lines: string[]; data: Record<string, unknown> } {
  const review = doc as {
    verdict: "pass" | "fail";
    findings: { target?: string; problem?: string }[];
  };
  const target = run.review_targets[0];
  const proposalRun = listSetupRuns(project, "principles").find((r) => r.run_id === target?.run_id);
  const edits = proposalRun ? editsOf(frozenDoc(project, proposalRun)) : [];
  const outcomes = editOutcomes(edits, doc);
  const passed = edits.filter((e) => outcomes.get(e.id) === "pass");
  const failed = edits.filter((e) => outcomes.get(e.id) === "fail");
  const findingLines = (ids: ReadonlySet<string> | null): string[] =>
    review.findings
      .filter((f) => ids === null || f.target === undefined || ids.has(f.target))
      .map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`);
  if (passed.length === 0 && (edits.length > 0 || review.verdict !== "pass"))
    return {
      run,
      lines: [
        "The independent review of the proposed principle edits passed none of them; they will not be shown:",
        ...findingLines(null),
        "Next: bungo setup converge (a new proposal; it is given these findings)",
      ],
      data: { verdict: "fail", passed: [], failed: failed.map((e) => e.id) },
    };
  const fresh = conflictFlags(edits, outcomes, {
    run_id: proposalRun?.run_id ?? "",
    review_run_id: run.run_id,
    recorded_at: at,
  });
  const record = loadConflictRecord(project);
  const added = fresh.filter(
    (f) => !record.flags.some((k) => k.id === f.id && k.run_id === f.run_id),
  );
  if (added.length > 0)
    writeJson(setupFiles(project).principleConflicts, {
      schema: "bungo-principle-conflicts/v1",
      flags: [...record.flags, ...added],
    } satisfies PrincipleConflictRecord);
  const decisions = loadConflictDecisions(project);
  const discuss = fresh.filter((f) => f.discuss && !currentDecision(decisions, f.id));
  const noted = fresh.filter((f) => !f.discuss);
  return {
    run,
    lines: [
      `The independent review of the proposed principle edits passed ${passed.length} of ${edits.length}: ${passed.map((e) => e.id).join(", ") || "none"}.`,
      ...(failed.length > 0
        ? [
            `Held back, not shown to the person (${failed.map((e) => e.id).join(", ")}); the next proposal is given them with the findings:`,
            ...heldBackFindings(edits, doc).map((f) => `  - ${f.target}: ${f.problem}`),
          ]
        : []),
      ...(noted.length > 0
        ? [
            `${noted.length} declared duplicate(s) of a passage on record: noted beside the edit and settled without discussion; the person still keeps or drops the edit.`,
          ]
        : []),
      ...(discuss.length > 0
        ? [
            `${discuss.length} declared conflict(s) with principles on record go to the person first. The keep/drop list is held back until each has the person's decision:`,
            ...discuss.map(
              (f) =>
                `  ${f.id.slice(0, 12)}  ${f.kind}: ${f.edit_id} against ${f.skill}: "${brief(f.quote, 200)}"`,
            ),
            "Show the person each conflict (bungo setup status shows the old passage, the new requirement and their words behind each) and record what they decide, in their words: bungo setup decide --flag <id prefix>",
          ]
        : [
            "Next, the person decides: bungo setup principles (at a terminal; without one it prints what to show them and the relayed form)",
          ]),
    ],
    data: {
      verdict: "pass",
      passed: passed.map((e) => e.id),
      failed: failed.map((e) => e.id),
      conflicts: fresh,
      undecided_conflicts: discuss.map((f) => f.id),
    },
  };
}

/**
 * What the person is shown about a declared conflict before any keep or
 * drop (D-59): the old passage and the person's words on record behind it,
 * the new requirement and the person's words behind it.
 */
function conflictDiscussionLines(
  project: Project,
  setup: Setup,
  flag: PrincipleConflictFlag,
  words: ReadonlyMap<string, string> = wordsByRef(project, setup),
): string[] {
  const behindOld = loadPrinciplesUpdates(project).flatMap((u) =>
    u.edits
      .filter(
        (e) =>
          e.skill === flag.skill && e.confirmed && e.applied && (e.text ?? "").includes(flag.quote),
      )
      .flatMap((e) =>
        e.because.map((ref) => words.get(ref)).filter((w): w is string => w !== undefined),
      ),
  );
  const decisions = loadAuditDecisions(project);
  const agreed = decisions.filter(
    (d) =>
      d.agrees === true &&
      d.skill === flag.skill &&
      d.section.includes(flag.quote) &&
      currentDecision(decisions, d.flag_id) === d,
  );
  const behindNew = flag.edit.because
    .map((ref) => words.get(ref))
    .filter((w): w is string => w !== undefined);
  // Shown in full: the person decides on exactly these words (D-59).
  const quoted = (text: string, indent: string): string[] =>
    text.split(/\r?\n/).map((line, i) => `${indent}${i === 0 ? '"' : " "}${line}`);
  const close = (lines: string[]): string[] =>
    lines.length === 0 ? lines : [...lines.slice(0, -1), `${lines[lines.length - 1] ?? ""}"`];
  const said = (list: readonly string[]): string[] =>
    list.flatMap((w) => close(quoted(w, "        ")));
  const newRequirement =
    flag.edit.change === "add"
      ? [
          `      the new requirement: add to ${flag.edit.skill}:`,
          ...close(quoted(flag.edit.text ?? "", "        ")),
        ]
      : flag.edit.change === "remove"
        ? [
            `      the new requirement: remove from ${flag.edit.skill}:`,
            ...close(quoted(flag.edit.find ?? "", "        ")),
          ]
        : [
            `      the new requirement: replace in ${flag.edit.skill}`,
            "        this passage:",
            ...close(quoted(flag.edit.find ?? "", "          ")),
            "        with:",
            ...close(quoted(flag.edit.text ?? "", "          ")),
          ];
  const linked = flag.linked;
  const linkedChange =
    flag.linked_edit === undefined || linked === undefined
      ? []
      : linked.change === "add"
        ? [
            `      the linked edit ${flag.linked_edit}, kept or dropped together with it: add to ${linked.skill}:`,
            ...close(quoted(linked.text ?? "", "        ")),
          ]
        : linked.change === "remove"
          ? [
              `      the linked edit ${flag.linked_edit}, kept or dropped together with it: remove from ${linked.skill}:`,
              ...close(quoted(linked.find ?? "", "        ")),
            ]
          : [
              `      the linked edit ${flag.linked_edit}, kept or dropped together with it: replace in ${linked.skill}`,
              "        this passage:",
              ...close(quoted(linked.find ?? "", "          ")),
              "        with:",
              ...close(quoted(linked.text ?? "", "          ")),
            ];
  return [
    `  ${flag.id.slice(0, 12)}  the new edit ${flag.kind} a principle on record (edit ${flag.edit_id}${flag.linked_edit !== undefined ? `, together with ${flag.linked_edit}` : ""})`,
    `      on record, ${flag.skill}:`,
    ...close(quoted(flag.quote, "        ")),
    ...(behindOld.length + agreed.length > 0
      ? [
          "      the person's words behind it:",
          ...said([...behindOld, ...agreed.map((d) => d.verbatim)]),
        ]
      : ["      no words of the person's are on record behind it"]),
    ...newRequirement,
    "      the person's words behind it:",
    ...said(behindNew),
    ...(linkedChange.length > 0
      ? [
          ...linkedChange,
          "      the person's words behind the linked edit:",
          ...said(
            (linked?.because ?? [])
              .map((ref) => words.get(ref))
              .filter((w): w is string => w !== undefined),
          ),
        ]
      : []),
  ];
}

type PrincipleFlagHit =
  | { kind: "conflict"; id: string; flag: PrincipleConflictFlag; decided: boolean }
  | {
      kind: "audit";
      id: string;
      finding: AuditFinding | null;
      decision: AuditDecision | null;
      decided: boolean;
    };

/**
 * The principle conflicts and audit findings whose id starts with the prefix,
 * on record or decided before (a finding a later audit did not raise again
 * is found by its decision).
 */
function principleFlagsMatching(project: Project, prefix: string): PrincipleFlagHit[] {
  const out: PrincipleFlagHit[] = [];
  const conflictDecisions = loadConflictDecisions(project);
  // The proposal waiting now comes first: its conflicts are derived from its
  // reviewed edits, so a missing copy in the setup dir does not hide one, and
  // an older proposal raising the same conflict does not stand in for it.
  const current = latestHeld(project, "principles");
  let derived: PrincipleConflictFlag[] = [];
  if (current)
    try {
      derived = proposalConflicts(project, current);
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
    }
  const newestFirst = [...loadConflictRecord(project).flags].reverse();
  for (const flag of [...derived, ...newestFirst]) {
    // A declared duplicate is settled without discussion: never a question.
    if (!flag.discuss || !flag.id.startsWith(prefix) || out.some((h) => h.id === flag.id)) continue;
    out.push({
      kind: "conflict",
      id: flag.id,
      flag,
      decided: currentDecision(conflictDecisions, flag.id) !== undefined,
    });
  }
  const auditDecisions = loadAuditDecisions(project);
  for (const finding of loadAuditRecord(project)?.findings ?? []) {
    if (!finding.id.startsWith(prefix)) continue;
    const decision = currentDecision(auditDecisions, finding.id) ?? null;
    out.push({ kind: "audit", id: finding.id, finding, decision, decided: decision !== null });
  }
  for (const decision of auditDecisions) {
    if (!decision.flag_id.startsWith(prefix) || out.some((h) => h.id === decision.flag_id))
      continue;
    out.push({
      kind: "audit",
      id: decision.flag_id,
      finding: null,
      decision: currentDecision(auditDecisions, decision.flag_id) ?? decision,
      decided: true,
    });
  }
  return out;
}

/**
 * `bungo setup decide` on a principle conflict or an audit finding (D-59):
 * the person's decision, in their own words, typed or relayed, in its own
 * decisions file. A decided flag is not raised again (`flag_decided`);
 * `--supersede` revises the person's earlier decision, as in D-25.
 */
async function decidePrincipleFlag(
  deps: Deps,
  project: Project,
  setup: Setup,
  hits: readonly PrincipleFlagHit[],
  relay: { from: string; words: string } | null,
  options: SetupOptions,
  at: string,
): Promise<CommandResult> {
  const supersede = options.supersede === true;
  const undecided = hits.filter((h) => !h.decided);
  const decidedHits = hits.filter((h) => h.decided);
  const what = (h: PrincipleFlagHit): string =>
    h.kind === "conflict" ? "Principle conflict" : "Audit finding";
  let hit: PrincipleFlagHit;
  if (!supersede) {
    if (undecided.length === 1) hit = undecided[0] as PrincipleFlagHit;
    else if (undecided.length === 0 && decidedHits.length === 1) {
      const old = decidedHits[0] as PrincipleFlagHit;
      const short = old.id.slice(0, 12);
      const decision =
        old.kind === "conflict"
          ? currentDecision(loadConflictDecisions(project), old.id)
          : old.decision;
      throw configError(
        "flag_decided",
        `${what(old)} ${short} is already decided${decision ? `, ${sourceText(decision.source)}, recorded ${stamp(decision.recorded_at, deps.timeZone)}: "${brief(decision.verbatim, 200)}"` : ""}. Nothing was recorded. If the person changed their mind, record their new words as a revision; the earlier decision stays on record as superseded:\n  bungo setup decide --flag ${short} --supersede ${RELAY_HINT}`,
        {
          flag_id: old.id,
          ...(decision ? { decision: decisionId(decision) } : {}),
          command: `bungo setup decide --flag ${short} --supersede ${RELAY_HINT}`,
        },
      );
    } else
      throw configError(
        "flag_not_found",
        `"${options.flag ?? ""}" does not name exactly one undecided flag. See \`bungo setup status\`.`,
      );
  } else {
    if (decidedHits.length === 1) hit = decidedHits[0] as PrincipleFlagHit;
    else if (decidedHits.length === 0 && undecided.length === 1) {
      const short = (undecided[0] as PrincipleFlagHit).id.slice(0, 12);
      throw configError(
        "flag_not_decided",
        `${what(undecided[0] as PrincipleFlagHit)} ${short} has no decision yet, so there is nothing to supersede. Nothing was recorded. Record the person's first decision without --supersede:\n  bungo setup decide --flag ${short} ${RELAY_HINT}`,
        { flag_id: (undecided[0] as PrincipleFlagHit).id },
      );
    } else
      throw configError(
        "flag_not_found",
        `"${options.flag ?? ""}" does not name exactly one decided flag to revise. See \`bungo setup status\`.`,
      );
  }
  const basisQuestion =
    hit.kind === "audit" && (hit.finding?.verdict ?? hit.decision?.verdict) === "no_person_words";
  if (options.agree === true && !basisQuestion)
    throw configError(
      "agree_not_basis",
      "--agree is only for a finding of the principles audit that a principle rests on no words of the person's. Nothing was recorded.",
    );
  const earlier =
    supersede && hit.kind === "conflict"
      ? currentDecision(loadConflictDecisions(project), hit.id)
      : supersede && hit.kind === "audit"
        ? (hit.decision ?? undefined)
        : undefined;
  let verbatim: string;
  let source: PersonSource = HUMAN_SOURCE;
  let agrees = options.agree === true;
  if (relay) {
    verbatim = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
    const shown =
      hit.kind === "conflict"
        ? conflictDiscussionLines(project, setup, hit.flag)
        : auditFindingLines(hit.finding ? [hit.finding] : []);
    heading(
      deps.human,
      hit.kind === "conflict"
        ? "Project setup: a proposed principle edit conflicts with one on record"
        : "Project setup: a finding of the principles audit",
      [
        ...shown,
        ...(earlier
          ? [
              `You decided before (${decisionId(earlier).slice(0, 12)}, ${sourceText(earlier.source)}): "${brief(earlier.verbatim, 200)}". Your new decision supersedes it; it stays on record as superseded.`,
            ]
          : []),
      ],
    );
    if (basisQuestion) {
      const answer = await deps.human.ask(
        "This principle rests on no words of yours on record. It stays as it is either way. Do you agree with it as it stands? [y] yes, it stays as mine  ·  [n] no",
      );
      agrees = ["y", "yes"].includes(answer.trim().toLowerCase());
    }
    verbatim = await deps.human.ask(
      hit.kind === "conflict"
        ? "What do you decide? Answer in your own words: which one should stand, or how the two go together."
        : basisQuestion && agrees
          ? "In your own words, why does it stay? Your words become its basis."
          : "What should happen to this principle? Answer in your own words.",
    );
    if (verbatim.trim() === "")
      throw notReady("decision_empty", "No answer was typed. Nothing was recorded.");
    await confirm(
      deps.human,
      [
        `your decision about this ${hit.kind === "conflict" ? "conflict" : "finding"}: "${brief(verbatim, 200)}"${agrees ? " (you agree with the principle as it stands)" : ""}`,
      ],
      "decision_declined",
    );
  }
  const supersedes = earlier ? { supersedes: decisionId(earlier) } : {};
  let id: string;
  if (hit.kind === "conflict") {
    const flag = hit.flag;
    const decision: PrincipleConflictDecision = {
      flag_id: flag.id,
      skill: flag.skill,
      quote: flag.quote,
      kind: flag.kind,
      new: flag.edit.text ?? `${flag.edit.change}: ${flag.edit.find ?? ""}`,
      verbatim,
      source,
      recorded_at: at,
      ...supersedes,
    };
    writeJson(setupFiles(project).principleConflictDecisions, {
      schema: "bungo-principle-conflict-decisions/v1",
      decisions: [...loadConflictDecisions(project), decision],
    } satisfies PrincipleConflictDecisionFile);
    id = decisionId(decision);
  } else {
    const base = hit.finding ?? hit.decision;
    const decision: AuditDecision = {
      flag_id: hit.id,
      skill: base?.skill ?? "",
      section: hit.finding?.section ?? (hit.decision ? hit.decision.section : ""),
      verdict: (hit.finding?.verdict ?? hit.decision?.verdict) as AuditDecision["verdict"],
      verbatim,
      source,
      recorded_at: at,
      ...supersedes,
      ...(agrees ? { agrees: true as const } : {}),
    };
    writeJson(setupFiles(project).principlesAuditDecisions, {
      schema: "bungo-principles-audit-decisions/v1",
      decisions: [...loadAuditDecisions(project), decision],
    } satisfies AuditDecisionFile);
    id = decisionId(decision);
  }
  const who = relay
    ? `the person's decision, ${sourceText(source)}: "${brief(verbatim, 200)}"`
    : "your decision";
  const lines: string[] = [];
  const next: string[] = [];
  if (hit.kind === "conflict") {
    const proposal = latestHeld(project, "principles");
    const left =
      proposal && proposal.run_id === hit.flag.run_id ? undecidedConflicts(project, proposal) : [];
    lines.push(
      `${who} ${id.slice(0, 12)} about conflict ${hit.id.slice(0, 12)} (${hit.flag.kind} ${hit.flag.skill}), in ${SETUP_REL}/principle-conflict-decisions.json. It is not raised again unless the wording of the passage or of the edit changes.${earlier ? ` It supersedes ${decisionId(earlier).slice(0, 12)}, which stays on record as superseded.` : ""}`,
    );
    if (!proposal || proposal.run_id !== hit.flag.run_id)
      next.push(
        "this conflict was declared by an earlier proposal, not the one waiting now: bungo setup status",
      );
    else if (proposalStale(project, proposal))
      next.push(
        pendingNow(project, setup).total > 0
          ? "the proposal that declared it was made against principle skills, or words of the person's, that changed since, so it can no longer be kept; their decision is on record for a new one: bungo setup converge (a new proposal)"
          : "the proposal that declared it was made against principle skills, or words of the person's, that changed since, so it can no longer be kept; their decision is on record, and none of their words is pending, so there is nothing to propose until they say more: bungo setup status",
      );
    else if (left.length > 0)
      next.push(
        `${left.length} more conflict(s) of the proposal wait for the person: bungo setup decide --flag <id prefix> (bungo setup status lists them)`,
      );
    else
      next.push(
        "the same proposal resumes: the person keeps or drops each edit, a conflicted edit next to their decision: bungo setup principles",
      );
  } else if (agrees) {
    lines.push(
      `${who} ${id.slice(0, 12)}: the person agrees with the principle as it stands; their words are recorded as its basis in ${SETUP_REL}/principles-audit-decisions.json, and a later audit is shown them.${earlier ? ` It supersedes ${decisionId(earlier).slice(0, 12)}.` : ""}`,
    );
    next.push("bungo setup status");
  } else {
    lines.push(
      `${who} ${id.slice(0, 12)} about audit finding ${hit.id.slice(0, 12)}, in ${SETUP_REL}/principles-audit-decisions.json. It is pending for the next principles proposal, which may rest an edit on it.${earlier ? ` It supersedes ${decisionId(earlier).slice(0, 12)}, which stays on record as superseded.` : ""}`,
    );
    next.push("bungo setup converge");
  }
  return {
    exit: 0,
    data: {
      kind: hit.kind === "conflict" ? "principle-conflict" : "audit-finding",
      flag_id: hit.id,
      decision: id,
      source,
      ...(earlier ? { supersedes: decisionId(earlier) } : {}),
      ...(agrees ? { agrees: true } : {}),
    },
    text: recorded(lines, next),
  };
}

/**
 * A principles audit is collected (D-59). The host checked that it gives one
 * verdict per section and that every quote is where it says. Its findings
 * are recorded as flags right away, as the voice check's are: raising one
 * needs no confirmation, deciding one does. A finding the person already
 * decided is not raised again.
 */
function principlesAuditHeld(
  project: Project,
  run: SetupRunFile,
  doc: unknown,
  at: string,
): { run: SetupRunFile; lines: string[]; data: Record<string, unknown> } {
  const texts = principleTexts(project, run) ?? [];
  const sections = texts.flatMap((t) => principleSections(t.id, t.texts));
  const previous = loadAuditRecord(project);
  const findings = auditFindings(
    doc,
    sections,
    (skill) => composingLayers(project, skill),
    run.run_id,
    previous?.findings ?? [],
  );
  const record: PrinciplesAuditRecord = {
    schema: "bungo-principles-audit-record/v1",
    run_id: run.run_id,
    attempt_id: attemptId(run),
    recorded_at: at,
    skills: run.context.principles ?? [],
    sections: sections.length,
    findings,
  };
  writeJson(setupFiles(project).principlesAudit, record);
  const recorded = saveRun(
    project,
    run,
    "adopted",
    `${findings.length} finding(s) recorded in ${SETUP_REL}/principles-audit.json`,
    at,
  );
  const decisions = loadAuditDecisions(project);
  const open = findings.filter((f) => !currentDecision(decisions, f.id));
  const decided = findings.length - open.length;
  return {
    run: recorded,
    lines: [
      `Recorded the principles audit: ${sections.length} section(s) of ${texts.length} principle skill(s), one verdict each; ${findings.length} finding(s), ${open.length} not decided yet${decided > 0 ? ` (${decided} the person decided before are not raised again)` : ""}.`,
      ...auditFindingLines(open),
      ...(open.length > 0
        ? [
            "Nothing is changed by an audit. The person decides each finding in their own words: bungo setup decide --flag <id prefix>. A principle that rests on no words of theirs stays as it is; ask whether they agree with it (--agree records their agreement as its basis).",
          ]
        : []),
    ],
    data: { findings, undecided: open.length, sections: sections.length },
  };
}

function auditFindingLines(findings: readonly AuditFinding[]): string[] {
  return findings.map(
    (f) =>
      `  ${f.id.slice(0, 12)}  ${f.verdict} in ${f.skill}${f.heading !== "" ? ` (${f.heading})` : ""}: "${brief(f.quote, 200)}"${f.other_quote !== undefined ? `\n      the other passage, ${f.other_skill ?? ""}: "${brief(f.other_quote, 200)}"` : ""}${f.layers !== undefined ? `\n      composed by: ${f.layers.join(", ") || "no layer"}` : ""}\n      the auditor's note: ${f.note}`,
  );
}

function lockedSkill(lock: SkillsLock, id: string): PacketSkill {
  const item = lock.skills[id] as SkillsLock["skills"][string];
  return {
    id,
    axis: item.axis,
    why: "selected",
    entry: item.entry,
    path: `packet/skills/${item.source.root}/${item.source.path}`,
    skill_sha256: item.skill_sha256,
    tree_sha256: item.tree_sha256,
  };
}

/** One confirmed point of a reaction, as a principles proposal and its review are given it. */
function pointView(entry: VoiceLogEntry): Record<string, unknown> {
  return {
    id: entry.id,
    kind: entry.kind,
    says: entry.direction,
    words: entry.words,
    ...(entry.anchor ? { anchor: entry.anchor } : {}),
    story: entry.origin.story ?? null,
    round: entry.origin.round ?? null,
    reaction: entry.origin.reaction ?? null,
  };
}

/** The principle skills a proposal was given, read from disk; null when one changed since. */
function principleTexts(project: Project, run: SetupRunFile): SkillText[] | null {
  const given = run.context.principles ?? [];
  const lock = loadLock(project);
  const sources = sourcesOrNull(project);
  if (!lock || !sources) return null;
  if (given.some((s) => lock.skills[s.id]?.tree_sha256 !== s.tree_sha256)) return null;
  const ids = given.map((s) => s.id);
  if (verifyLock(lock, observeSkills(project, sources, ids), ids).length > 0) return null;
  return given.map((s) => skillText(project, sources, s));
}

/**
 * Earlier proposals of a setup task that an independent review did not pass,
 * each with what it proposed and what the reviewer found. The next proposal
 * is given these, so it does not repeat them.
 */
function earlierFailed(
  project: Project,
  task: SetupTaskId,
): { run_id: string; round: number; proposal: unknown; findings: unknown[] }[] {
  const out: { run_id: string; round: number; proposal: unknown; findings: unknown[] }[] = [];
  for (const run of listSetupRuns(project, task)) {
    if ((run.state !== "held" && run.state !== "adopted") || run.tree_sha256 === undefined)
      continue;
    const frozen = frozenDir(project, run.run_id);
    if (candidateDigest(scanDir(frozen)) !== run.tree_sha256) continue;
    const review = samplesReview(project, run);
    if (!review) continue;
    const proposal = readCandidateJson(frozen, setupTaskDef(task).required[0] ?? "");
    if (review.verdict === "fail") {
      out.push({ run_id: run.run_id, round: run.round, proposal, findings: review.findings });
      continue;
    }
    // D-59: a principles review gives a verdict per edit. The edits it held
    // back from a proposal it otherwise passed go to the next proposal, with
    // the findings about them.
    if (task !== "principles") continue;
    const state = principlesReviewState(project, run);
    if (!state || state.failed.length === 0) continue;
    const failed = new Set(state.failed.map((e) => e.id));
    const doc = proposal as { edits?: { id?: string }[] };
    out.push({
      run_id: run.run_id,
      round: run.round,
      proposal: {
        ...doc,
        edits: (doc.edits ?? []).filter((e) => e.id !== undefined && failed.has(e.id)),
      },
      findings: [
        ...review.findings.filter((f) => f.target === undefined),
        ...heldBackFindings(state.edits, frozenDocOf(project, state.review.run_id)),
      ],
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Principle convergence (D-59): pending words, where a proposal stands, the offer
// ---------------------------------------------------------------------------

/**
 * The person's own directions on every story, with their words read from the
 * host's copy. A copy whose digest no longer matches is left out. An agent's
 * direction is never one of them (D-58).
 */
function personDirections(project: Project): PersonDirection[] {
  const out: PersonDirection[] = [];
  for (const id of listStoryIds(project)) {
    let story: Story;
    try {
      story = loadStory(project, id);
    } catch (error) {
      if (error instanceof BungoError) continue;
      throw error;
    }
    for (const m of story.material ?? []) {
      if (m.kind !== DIRECTION_KIND || m.decided_by?.by !== "person") continue;
      const file = path.join(project.root, ...m.path.split("/"));
      if (!exists(file)) continue;
      const words = fs.readFileSync(file, "utf8");
      if (sha256(words) !== m.sha256) continue;
      out.push({
        ref: directionRef(story.id, m.name),
        story: story.id,
        name: m.name,
        sha256: m.sha256,
        words,
        source: m.decided_by.source,
        added_at: m.added_at,
        house_rule: m.house_rule !== undefined,
        ...(m.house_rule !== undefined ? { house_rule_marked_at: m.house_rule.marked_at } : {}),
      });
    }
  }
  return out;
}

/** What the person said on accepting a piece, in every story, read from the ledger (D-107). */
function acceptanceWords(project: Project): AcceptanceWords[] {
  return listStoryIds(project).flatMap((id) => {
    let story: Story;
    try {
      story = loadStory(project, id);
    } catch (error) {
      if (error instanceof BungoError) return [];
      throw error;
    }
    return story.records
      .filter((r): r is AcceptanceRecord => r.type === "acceptance")
      .filter((r) => fromPerson(r.source) && r.verbatim.trim() !== "")
      .map((r) => ({
        ref: acceptanceRef(story.id, r.id),
        story: story.id,
        words: r.verbatim,
        source: r.source,
        recorded_at: r.recorded_at,
      }));
  });
}

function loadConflictRecord(project: Project): PrincipleConflictRecord {
  const raw = readJsonIfExists(setupFiles(project).principleConflicts) as
    | PrincipleConflictRecord
    | undefined;
  return raw ?? { schema: "bungo-principle-conflicts/v1", flags: [] };
}

function loadConflictDecisions(project: Project): PrincipleConflictDecision[] {
  const raw = readJsonIfExists(setupFiles(project).principleConflictDecisions) as
    | PrincipleConflictDecisionFile
    | undefined;
  return raw?.decisions ?? [];
}

function loadAuditRecord(project: Project): PrinciplesAuditRecord | null {
  return (readJsonIfExists(setupFiles(project).principlesAudit) ??
    null) as PrinciplesAuditRecord | null;
}

function loadAuditDecisions(project: Project): AuditDecision[] {
  const raw = readJsonIfExists(setupFiles(project).principlesAuditDecisions) as
    | AuditDecisionFile
    | undefined;
  return raw?.decisions ?? [];
}

/** The person's current decisions on audit findings that ask for something: inputs of the `principles` task. */
function auditDecisionInputs(project: Project): AuditDecisionInput[] {
  const decisions = loadAuditDecisions(project);
  const out: AuditDecisionInput[] = [];
  for (const state of decisionStates(decisions)) {
    if (state.state !== "current") continue;
    const d = decisions.find((x) => decisionId(x) === state.id);
    if (!d || d.agrees === true) continue;
    out.push({
      ref: auditDecisionRef(state.id),
      flag_id: d.flag_id,
      skill: d.skill,
      section: d.section,
      verdict: d.verdict,
      words: d.verbatim,
      source: d.source,
      recorded_at: d.recorded_at,
    });
  }
  return out;
}

/** Audit findings on record that the person has not decided. */
function openAuditFindings(project: Project): AuditFinding[] {
  const record = loadAuditRecord(project);
  if (!record) return [];
  const decisions = loadAuditDecisions(project);
  return record.findings.filter((f) => !currentDecision(decisions, f.id));
}

function pendingNow(project: Project, setup: Setup = loadSetup(project)) {
  return pendingConvergence({
    voiceLog: setup.voiceLog,
    updates: loadPrinciplesUpdates(project),
    directions: personDirections(project),
    auditDecisions: auditDecisionInputs(project),
    acceptances: acceptanceWords(project),
  });
}

/**
 * The pending words the latest proposal was not given (D-107): what a new
 * one would be made for. A house-rule mark added after that proposal counts,
 * because the proposal did not know of it.
 */
function unproposedRefs(project: Project, pending = pendingNow(project)): string[] {
  const latest = listSetupRuns(project, "principles")
    .filter((r) => r.state === "held" || r.state === "adopted")
    .at(-1);
  const given = new Set(latest?.context.entries ?? []);
  const marked = new Set(
    personDirections(project)
      .filter((d) => (d.house_rule_marked_at ?? "") > (latest?.created_at ?? ""))
      .map((d) => d.ref),
  );
  return [
    ...pending.reactions,
    ...pending.points,
    ...pending.directions,
    ...pending.audit_decisions,
    ...pending.acceptances,
  ].filter((ref) => !given.has(ref) || marked.has(ref));
}

/**
 * The person's words a principles proposal was given that are gone or changed
 * since: a direction removed or with other words than the digest kept with
 * the proposal, or a decision on an audit finding the person since revised.
 */
function goneInputs(project: Project, run: SetupRunFile): string[] {
  const directions = personDirections(project);
  const gone = (run.context.directions ?? [])
    .filter((d) => !directions.some((now) => now.ref === d.ref && now.sha256 === d.sha256))
    .map((d) => d.ref);
  const current = new Set(auditDecisionInputs(project).map((d) => d.ref));
  for (const ref of run.context.entries ?? [])
    if (ref.startsWith("audit/") && !current.has(ref)) gone.push(ref);
  return gone;
}

/**
 * A proposal that can no longer be reviewed or kept: its principle skills
 * changed since, or some of the person's words it was given are gone.
 */
function proposalStale(project: Project, run: SetupRunFile): boolean {
  return principleTexts(project, run) === null || goneInputs(project, run).length > 0;
}

/** Refuses a principles proposal some of whose person-words are gone or changed since it was made. */
function refuseGoneInputs(project: Project, run: SetupRunFile): void {
  const gone = goneInputs(project, run);
  if (gone.length > 0)
    throw conflict(
      "principles_inputs_changed",
      `Some of the person's words the proposed principle edits were made from are gone or changed since (${gone.join(", ")}), so the edits may rest on words that are no longer on record. Run \`bungo setup converge\` for a new proposal.`,
      { gone },
    );
}

/** The frozen document of a held or adopted setup run, by its id; null when there is none. */
function frozenDocOf(project: Project, runId: string): unknown {
  const run = listSetupRuns(project).find((r) => r.run_id === runId);
  return run ? frozenDoc(project, run) : null;
}

/** A principles proposal's review, with what it says about each edit (D-59). Null when it is not reviewed. */
function principlesReviewState(
  project: Project,
  proposal: SetupRunFile,
): {
  review: SamplesReview;
  edits: PrincipleEdit[];
  outcomes: Map<string, "pass" | "fail">;
  passed: PrincipleEdit[];
  failed: PrincipleEdit[];
  /** Edits that passed and only repeat what the person dropped: not put to them again (D-107). */
  repeated: PrincipleEdit[];
} | null {
  const review = samplesReview(project, proposal);
  if (!review) return null;
  const edits = editsOf(frozenDoc(project, proposal));
  const outcomes = editOutcomes(edits, frozenDocOf(project, review.run_id));
  const words = wordsByRef(project, loadSetup(project));
  const repeats = repeatedEdits(
    edits,
    // An answer to this very proposal is not an earlier one.
    droppedEdits(loadPrinciplesUpdates(project).filter((u) => u.run_id !== proposal.run_id)),
    (ref) => words.get(ref),
  );
  return {
    review,
    edits,
    outcomes,
    passed: edits.filter((e) => outcomes.get(e.id) === "pass" && !repeats.has(e.id)),
    failed: edits.filter((e) => outcomes.get(e.id) === "fail"),
    repeated: edits.filter((e) => outcomes.get(e.id) === "pass" && repeats.has(e.id)),
  };
}

/**
 * The conflicts declared by the edits of a proposal that passed review,
 * derived from the frozen proposal and its review. The record in the setup
 * dir is a copy for the person and `setup decide`: a missing or reverted copy
 * never lets the keep/drop list skip the discussion.
 */
function proposalConflicts(
  project: Project,
  proposal: SetupRunFile,
  state: ReturnType<typeof principlesReviewState> = principlesReviewState(project, proposal),
): PrincipleConflictFlag[] {
  if (!state) return [];
  const record = loadConflictRecord(project).flags.filter((f) => f.run_id === proposal.run_id);
  const repeated = new Set(state.repeated.map((e) => e.id));
  return conflictFlags(state.edits, state.outcomes, {
    run_id: proposal.run_id,
    review_run_id: state.review.run_id,
    recorded_at: "",
  })
    .filter((f) => !repeated.has(f.edit_id))
    .map((f) => {
      const copy = record.find((k) => k.id === f.id);
      return copy ? { ...f, recorded_at: copy.recorded_at } : f;
    });
}

/** Conflicts of a proposal's reviewed edits that the person discusses and has not decided yet. */
function undecidedConflicts(
  project: Project,
  proposal: SetupRunFile,
  state?: ReturnType<typeof principlesReviewState>,
): PrincipleConflictFlag[] {
  const decisions = loadConflictDecisions(project);
  return proposalConflicts(project, proposal, state).filter(
    (f) => f.discuss && !currentDecision(decisions, f.id),
  );
}

function convergenceStage(project: Project): ProposalStage {
  const flying = listSetupRuns(project).find(
    (r) =>
      IN_FLIGHT.includes(r.state) && (r.task === "principles" || r.task === "principles-review"),
  );
  if (flying) return { kind: "in_flight", run_id: flying.run_id, task: flying.task };
  const proposal = latestHeld(project, "principles");
  if (!proposal) return { kind: "none" };
  let state: ReturnType<typeof principlesReviewState>;
  try {
    state = principlesReviewState(project, proposal);
  } catch (error) {
    if (error instanceof BungoError) return { kind: "held" };
    throw error;
  }
  // A proposal made against principles that changed since is refused by the
  // review and by `setup principles`: offer a new one instead.
  if (proposalStale(project, proposal)) return { kind: "stale" };
  if (!state)
    // Nothing was proposed, so there is nothing to review either (D-107).
    return editsOf(frozenDoc(project, proposal)).length === 0
      ? { kind: "nothing_proposed" }
      : { kind: "held" };
  if (state.passed.length === 0 && state.repeated.length > 0) return { kind: "nothing_proposed" };
  if (state.edits.length === 0 ? state.review.verdict !== "pass" : state.passed.length === 0)
    return { kind: "review_failed" };
  const open = undecidedConflicts(project, proposal, state);
  if (open.length > 0) return { kind: "conflicts_undecided", flags: open.map((f) => f.id) };
  return { kind: "ready" };
}

/**
 * A story stands between pieces when nothing was written for it yet, or when
 * the person accepted a piece after the last round, rewrite or reaction.
 */
function betweenPieces(story: Story): boolean {
  let lastWork = -1;
  let lastAccept = -1;
  story.records.forEach((r, i) => {
    if (r.type === "draft" || r.type === "rewrite" || r.type === "reaction") lastWork = i;
    if (r.type === "acceptance" && fromPerson((r as AcceptanceRecord).source)) lastAccept = i;
  });
  return lastWork === -1 || lastAccept > lastWork;
}

function convergenceOffer(project: Project, story: Story | null): ConvergenceOffer {
  const open = openAuditFindings(project);
  const pending = pendingNow(project);
  // D-21's boundary is lifted only for the story whose person-direction asks
  // for the rule to change, and only for a proposal drafted from it after the mark.
  const proposal = latestHeld(project, "principles");
  const marks = personDirections(project).filter(
    (d) => pending.house_rule.includes(d.ref) && (story === null || d.story === story.id),
  );
  const given = (d: PersonDirection): boolean =>
    proposal !== null &&
    (proposal.context.entries ?? []).includes(d.ref) &&
    proposal.created_at >= (d.house_rule_marked_at ?? "");
  return {
    pending,
    stage: convergenceStage(project),
    unproposed: unproposedRefs(project, pending).length,
    on_accept: story ? proposeOnAccept(loadLayers(project, story)) : false,
    between_pieces: story ? betweenPieces(story) : null,
    house_rule: {
      in_proposal: marks.filter(given).map((d) => d.ref),
      not_in_proposal: marks.filter((d) => !given(d)).map((d) => d.ref),
    },
    basis_questions: open.filter((f) => f.verdict === "no_person_words").map((f) => f.id),
    audit_findings: open.filter((f) => f.verdict !== "no_person_words").map((f) => f.id),
  };
}

/**
 * The offer of principle convergence after a step that added the person's
 * words (`feel`, `direction --decided-by person`) and in `next`: nothing
 * when the project switched it off (`compounding.offer_on_iterate: false`).
 */
function convergenceLines(
  project: Project,
  layers: readonly LayerRules[],
  story: Story | null,
): string[] {
  if (!offerOnIterate(layers)) return [];
  return offerLines(convergenceOffer(project, story));
}

/** Whether the shared layer leaves the offer on; `setup status` has no story, so only the shared layer counts. */
function offerOnIterateShared(project: Project): boolean {
  return exists(path.join(project.rules, "layers", "shared.json"))
    ? offerOnIterate([loadSharedLayer(project)])
    : true;
}

/** The rules layers as written, each with its label, for finding where a skill is composed. */
function layerDocs(project: Project): { label: string; kind: string; doc: unknown }[] {
  const base = path.join(project.rules, "layers");
  const out: { label: string; kind: string; doc: unknown }[] = [];
  const shared = path.join(base, "shared.json");
  if (exists(shared)) out.push({ label: "shared", kind: "shared", doc: readJson(shared) });
  for (const kind of ["brand", "series", "story"]) {
    const dir = path.join(base, kind);
    if (!exists(dir)) continue;
    for (const name of fs
      .readdirSync(dir)
      .filter((n) => n.endsWith(".json"))
      .sort())
      out.push({
        label: `${kind}/${name.slice(0, -5)}`,
        kind,
        doc: readJson(path.join(dir, name)),
      });
  }
  return out;
}

/** Which layer or genre composes each principle skill, for the packet of a principles task or audit. */
function principlesScope(project: Project, ids: readonly string[]): Record<string, unknown> {
  const docs = layerDocs(project);
  return {
    schema: "bungo-principles-scope/v1",
    note: "Where each principle skill is composed: the layer (shared is the whole project) or the genre that names it. A skill named nowhere is locked and composed by no layer.",
    skills: ids.map((id) => ({ id, composed_by: composedBy(docs, id) })),
  };
}

/** The labels of the layers that compose a skill, for the identity of a scope finding. */
function composingLayers(project: Project, id: string): string[] {
  return [
    ...new Set(
      composedBy(layerDocs(project), id).map((c) =>
        c.genre !== undefined ? `${c.layer}#genre/${c.genre}` : c.layer,
      ),
    ),
  ].sort();
}

/** What the `principles` task is given of the person's directions. */
function directionsInput(directions: readonly PersonDirection[]): Record<string, unknown> {
  return {
    schema: "bungo-person-directions/v1",
    note: "Each is an instruction the person gave for a piece, in their own words, typed or relayed word for word. Name it in because by its ref. house_rule is true when the person asked for the rule itself to change, not only that piece.",
    directions: directions.map((d) => ({
      ref: d.ref,
      story: d.story,
      words: d.words,
      recorded_at: d.added_at,
      house_rule: d.house_rule,
    })),
  };
}

/** The skills whose files on disk are what the lock holds: only their change is known to be the edit alone. */
function lockedAsOnDisk(project: Project, sources: SkillSources): Set<string> {
  const lock = loadLock(project);
  if (!lock) return new Set();
  const ids = Object.keys(lock.skills);
  const drifted = new Set(
    verifyLock(lock, observeSkills(project, sources, ids), ids).map((d) => d.id),
  );
  return new Set(ids.filter((id) => !drifted.has(id)));
}

/**
 * Lock the new text of skills the host just wrote the person's own edits
 * into (D-107). Only their entries change, and only for a skill that was as
 * locked before: any other change on disk is still for `bungo lock` and the
 * person's look at it. It never fails what was recorded before it.
 */
function relockEdited(
  project: Project,
  sources: SkillSources,
  asLocked: ReadonlySet<string>,
  ids: readonly string[],
): { locked: string[]; left: string[] } {
  const lock = loadLock(project);
  const mine = ids.filter((id) => asLocked.has(id));
  if (!lock || mine.length === 0) return { locked: [], left: ids.slice() };
  try {
    const fresh = lockNow(project, sources).lock;
    const entries = mine.flatMap((id) => {
      const entry = fresh.skills[id];
      return entry ? [[id, entry] as const] : [];
    });
    writeJson(project.lockFile, {
      ...lock,
      skills: { ...lock.skills, ...Object.fromEntries(entries) },
    } satisfies SkillsLock);
    const locked = entries.map(([id]) => id);
    return { locked, left: ids.filter((id) => !locked.includes(id)) };
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return { locked: [], left: ids.slice() };
  }
}

const CONVERGE = "bungo setup converge";
const FIRST_PRINCIPLES = `---
name: principles
description: What good copy is like for this project, in the principles its person kept.
---

# Principles

Each principle below was proposed from the person's own words and kept by them.
`;

/** One thing a principles proposal and its review still need before an agent is started (D-107). */
interface ConvergeNeed {
  code: "routes" | "principles" | "lock" | "sources" | "agent";
  message: string;
}

/**
 * Everything a principles proposal and its review would be refused for, all
 * at once and before any agent is started (D-107). Reads only.
 */
function convergeNeeds(project: Project): ConvergeNeed[] {
  const out: ConvergeNeed[] = [];
  const shared = loadSharedLayer(project);
  const refused = new Set<string>();
  for (const role of ["writer", "reviewer"] as const) {
    const chosen = setupRouteChoice(shared, role);
    // A project without a writer's has no reviewer's either: one route serves both (D-109).
    if (!chosen) {
      if (role === "reviewer")
        out.unshift({
          code: "routes",
          message: `Who reviews principle edits, and proposes them too unless "${SETUP_SCOPE}.writer" names another: ${ROUND_NEEDS.routes([`${SETUP_SCOPE}.${role}`])} The person picks it.`,
        });
      continue;
    }
    if (refused.has(chosen.key)) continue;
    try {
      adapterFor(chosen.route.kind);
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      refused.add(chosen.key);
      out.push({ code: "agent", message: `"${chosen.key}": ${error.message}` });
    }
  }
  let sources: SkillSources;
  try {
    sources = loadSources(project);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return [...out, { code: "sources", message: error.message }];
  }
  const ids = Object.entries(sources.skills)
    .filter(([, skill]) => skill.axis === "principles")
    .map(([id]) => id);
  if (ids.length === 0) {
    out.push({
      code: "principles",
      message: `A principles file to write into: this project has none yet. Once the rest is there, \`${CONVERGE}\` lays out an empty one (${RULES_DIR}/skills/principles/SKILL.md), adds it to ${SHARED_REL} and to the lock, and goes on.`,
    });
    return out;
  }
  const lock = loadLock(project);
  const locked = lock
    ? Object.keys(lock.skills).filter((id) => lock.skills[id]?.axis === "principles")
    : [];
  const drift = lock ? verifyLock(lock, observeSkills(project, sources, locked), locked) : [];
  if (!lock || locked.length === 0 || drift.length > 0)
    out.push({
      code: "lock",
      message: `Principle skills as they are locked: ${drift.length > 0 ? `${[...new Set(drift.map((d) => d.id))].join(", ")} changed since` : "none is locked yet"}. Review them and run: bungo lock`,
    });
  return out;
}

/**
 * The first principles file of a project that has none (D-107), laid out
 * like the rest of `bungo init`: it holds no principle, is composed for every
 * piece, and is locked. Refused when something is in its place already.
 */
function layOutPrinciples(project: Project): string[] {
  const sources = loadSources(project);
  const home = `${RULES_DIR}/skills`;
  const root =
    Object.keys(sources.roots).find(
      (name) => sources.roots[name]?.kind === "in-repo" && sources.roots[name]?.path === home,
    ) ?? (sources.roots["house"] === undefined ? "house" : "principles-home");
  const id = `${root}/principles`;
  const rel = `${home}/principles/SKILL.md`;
  const file = path.join(project.root, ...rel.split("/"));
  if (sources.skills[id] !== undefined || exists(file))
    throw conflict(
      "principles_in_the_way",
      `No skill is registered on the principles axis, and ${exists(file) ? rel : `the id ${id}`} is taken. Register your principles in ${RULES_DIR}/skill-sources.json with "axis": "principles", add them to "skills" in ${SHARED_REL}, and run: bungo lock. Nothing was written.`,
    );
  const before = lockedAsOnDisk(project, sources);
  writeFileAtomic(file, FIRST_PRINCIPLES);
  const next: SkillSources = {
    ...sources,
    roots: { ...sources.roots, [root]: sources.roots[root] ?? { kind: "in-repo", path: home } },
    skills: { ...sources.skills, [id]: { root, path: "principles", axis: "principles" } },
  };
  writeJson(project.sourcesFile, next);
  const sharedFile = path.join(project.root, ...SHARED_REL.split("/"));
  const layer = readJson(sharedFile) as { skills?: Record<string, unknown[]> };
  writeJson(sharedFile, {
    ...layer,
    skills: { ...layer.skills, principles: [...(layer.skills?.["principles"] ?? []), id] },
  });
  if (loadLock(project)) relockEdited(project, next, new Set([...before, id]), [id]);
  else writeJson(project.lockFile, lockNow(project, next).lock);
  return [
    `Laid out an empty principles file: ${rel}, as ${id}, in ${RULES_DIR}/skill-sources.json, ${SHARED_REL} and the skills lock.`,
  ];
}

interface Converged {
  /**
   * What came of it. ready, conflicts_undecided: the person decides now.
   * waiting: an earlier proposal waits for them, so no new one was made.
   */
  state:
    | "nothing_pending"
    | "nothing_new"
    | "nothing_proposed"
    | "waiting"
    | "missing"
    | "review_failed"
    | "conflicts_undecided"
    | "ready";
  exit: ExitCode;
  lines: string[];
  data: Record<string, unknown>;
}

/** Run one setup task in the foreground: start it, wait for it, check it and keep it, as `collect` does. */
async function convergeRun(
  deps: Deps,
  project: Project,
  start: { task: "principles" | "principles-review" } | { run_id: string },
): Promise<SetupRunFile> {
  let runId: string;
  if ("task" in start) {
    const started = await setupAssist(deps, project, loadSetup(project), { task: start.task });
    runId = String(started.data["run_id"]);
    if (started.data["run_state"] === "failed")
      throw stepFailed("agent_not_started", started.text, { run_id: runId });
    if (started.data["run_state"] === "delivery_uncertain")
      throw notReady("delivery_uncertain", started.text.join("\n"), { run_id: runId });
  } else runId = start.run_id;
  const loaded = loadAnyRun(project, runId) as SetupRunFile;
  const talk: RunTalk = {
    tag: loaded.task,
    what:
      loaded.task === "principles" ? "principles proposal" : "review of the principles proposal",
    again: CONVERGE,
    kept: "the person's words are on record and are not asked for again",
    rejected: "principles_rejected",
  };
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Run ${runId} may still be at work.`,
      { run_id: runId },
    );
  }
  try {
    const run = await reconcileInFlight(deps, project, hc, loaded);
    if (!run) throw stepFailed("agent_not_started", [`Run ${runId} never started.`]);
    say(deps, `${talk.tag}: waiting for ${routeText(run.route)} (run ${run.run_id})`);
    const spec = setupCollectSpec(project, run);
    const done = await awaitHeld(deps, project, hc, run, talk, spec);
    return spec.held(done.run, done.frozen, deps.now().toISOString()).run;
  } finally {
    await hc.close().catch(() => undefined);
  }
}

/** What the person decides on now, as `setup principles` lists it; at a terminal, only the command. */
async function toDecide(deps: Deps, project: Project): Promise<{ lines: string[]; data: object }> {
  try {
    await cmdSetup(deps, project.root, "principles", { listOnly: true });
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    const details = (error.details ?? {}) as Record<string, unknown>;
    return {
      lines: deps.human.interactive
        ? [
            error.code === "conflicts_undecided"
              ? "A reviewed proposal contradicts or changes principles on record. bungo setup status shows each; you decide: bungo setup decide --flag <id prefix>"
              : "Reviewed principle edits wait for your keep or drop: bungo setup principles",
          ]
        : error.message.split("\n"),
      data: {
        ...(Array.isArray(details["items"]) ? { items: details["items"] } : {}),
        ...(Array.isArray(details["conflicts"]) ? { conflicts: details["conflicts"] } : {}),
      },
    };
  }
  return { lines: [], data: {} };
}

/**
 * Which agent and model wrote the latest proposal, and which reviewed it
 * (D-109): each from its own run, so it says what was used, not what is
 * routed now.
 */
function convergedBy(project: Project): { lines: string[]; data: Record<string, unknown> } {
  const proposal = latestHeld(project, "principles");
  if (!proposal) return { lines: [], data: {} };
  const review = principlesReviewState(project, proposal)?.review;
  const reviewRun = review && listSetupRuns(project).find((r) => r.run_id === review.run_id);
  const who = (run: SetupRunFile) => ({
    kind: run.route.kind,
    model: run.route.model,
    effort: run.route.effort,
    run_id: run.run_id,
    ...(run.route_key !== undefined ? { route_key: run.route_key } : {}),
  });
  const named = (run: SetupRunFile): string =>
    `${run.route.kind} ${run.route.model} (${run.route.effort})`;
  const byReviewer = (SETUP_ROUTE_FALLBACK.writer ?? []).includes(proposal.route_key ?? "");
  return {
    lines: [
      `Proposed by ${named(proposal)}${byReviewer ? `, the project's reviewer route "${proposal.route_key}" ("${SETUP_SCOPE}.writer" was not set)` : ""}.${reviewRun ? ` Reviewed by ${named(reviewRun)}, in a run of its own.` : ""}`,
    ],
    data: {
      proposed_by: who(proposal),
      ...(reviewRun ? { reviewed_by: who(reviewRun) } : {}),
    },
  };
}

/**
 * Take the person's pending words as far as an agent can (D-107): a proposal,
 * its independent review, and then what the person decides. Nothing here
 * changes a principle: only their keep in `setup principles` does (rule 10).
 * It goes on from wherever an earlier one stopped, makes at most one proposal
 * and one review, and never makes a second proposal while one waits for the
 * person's answer.
 */
async function converge(
  deps: Deps,
  project: Project,
  trigger: "accept" | "command",
): Promise<Converged> {
  const result = (
    state: Converged["state"],
    lines: string[],
    data: object = {},
    exit: ExitCode = 0,
  ): Converged => ({ state, exit, lines, data: { ...data } });
  const laidOut: string[] = [];
  let made = false;
  let reviewed = false;
  for (;;) {
    const stage = convergenceStage(project);
    const pending = pendingNow(project);
    switch (stage.kind) {
      case "ready":
      case "conflicts_undecided": {
        if (trigger === "accept" && !made && !reviewed)
          return result("waiting", [
            `A principles proposal from before still waits for the person's answer (bungo setup ${stage.kind === "ready" ? "principles" : "status"}), so no new one was made. What they said about this piece goes to the next one.`,
          ]);
        const decide = await toDecide(deps, project);
        const by = convergedBy(project);
        return result(stage.kind, [...laidOut, ...by.lines, ...decide.lines], {
          ...by.data,
          ...decide.data,
        });
      }
      case "in_flight":
        await convergeRun(deps, project, { run_id: stage.run_id });
        // What it was asked before this command: going on with it is not a new one.
        if (stage.task === "principles-review") reviewed = true;
        else made = true;
        continue;
      case "nothing_proposed":
        if (made || reviewed) {
          const by = convergedBy(project);
          return result(
            "nothing_proposed",
            [
              ...laidOut,
              ...by.lines,
              "The person's words were read for principles, and nothing new came of it: there is nothing for them to decide. Their words go along with what they say next.",
            ],
            by.data,
          );
        }
        break;
      case "review_failed":
        if (made || reviewed) {
          const by = convergedBy(project);
          return result(
            "review_failed",
            [
              ...laidOut,
              ...by.lines,
              `The independent review passed none of the proposed principle edits, so there is nothing for the person to decide. The next proposal is given the findings: at the next acceptance with new words, or now with ${CONVERGE}`,
            ],
            by.data,
            trigger === "accept" ? 0 : 1,
          );
        }
        break;
      default:
        break;
    }
    if (stage.kind !== "held") {
      if (pending.total === 0)
        return result(
          "nothing_pending",
          trigger === "accept"
            ? []
            : [
                "None of the person's words waits for a principles proposal: every one was answered.",
              ],
        );
      // The same words are not read twice: only for what was not proposed
      // for yet, for a proposal that went stale, or when it is asked for.
      if (
        unproposedRefs(project, pending).length === 0 &&
        stage.kind !== "stale" &&
        (trigger === "accept" || stage.kind === "nothing_proposed")
      )
        return result(
          "nothing_new",
          trigger === "accept"
            ? []
            : [
                "The latest proposal was given all of the person's words that are pending and found nothing to change. A new one is made when they say more.",
              ],
        );
    }
    // One proposal and one review a time: what changed under them is for the next.
    if (reviewed || (made && stage.kind !== "held"))
      throw conflict(
        "principles_changed",
        `Principle skills, or words of the person's, changed while the proposal was made, so it is not shown. For a new one: ${CONVERGE}`,
      );
    let needs = convergeNeeds(project);
    if (needs.length === 1 && needs[0]?.code === "principles") {
      laidOut.push(...layOutPrinciples(project));
      // Said now too: what comes after may fail, and the file stays (D-109).
      if (trigger === "accept") for (const line of laidOut) say(deps, line);
      needs = convergeNeeds(project);
    }
    if (needs.length > 0)
      return result(
        "missing",
        [
          `No principles proposal was made from what the person said (${pendingParts(pending)}): this project still needs`,
          ...needs.map((n, i) => `  ${i + 1}. ${n.message}`),
          `Then: ${CONVERGE}. Their words are on record and are not asked for again.`,
        ],
        { needs },
        3,
      );
    if (stage.kind === "held") {
      await convergeRun(deps, project, { task: "principles-review" });
      reviewed = true;
    } else {
      await convergeRun(deps, project, { task: "principles" });
      made = true;
    }
  }
}

/**
 * After an acceptance is on record (D-107): the person's pending words are
 * taken to a reviewed proposal. The acceptance stands whatever comes of it:
 * a failure here is said, with the command that goes on, and never becomes
 * the command's own.
 */
async function convergeAfterAccept(
  deps: Deps,
  project: Project,
  storyId: string,
  acceptance: string,
): Promise<{ lines: string[]; data: Record<string, unknown> }> {
  try {
    if (!proposeOnAccept(loadLayers(project, loadStory(project, storyId))))
      return { lines: [], data: { state: "off" } };
    if (pendingNow(project).total > 0)
      say(
        deps,
        `The acceptance is on record (${acceptance}). Next, what the person said is read for principles: a proposal and its review, which can take a while. If this command is cut off, the acceptance stands; ${CONVERGE} goes on.`,
      );
    const done = await converge(deps, project, "accept");
    return {
      lines:
        done.lines.length > 0
          ? ["", "── Principles, from what the person said ──", ...done.lines]
          : [],
      data: { state: done.state, ...done.data },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      lines: [
        "",
        "── Principles, from what the person said ──",
        `No proposal to show: ${message}`,
        `The acceptance stands. To go on: ${CONVERGE}`,
      ],
      data: {
        state: "failed",
        problem: error instanceof BungoError ? error.code : "unexpected",
      },
    };
  }
}

/** What the `principles` task is given of what the person said on accepting a piece (D-107). */
function acceptancesInput(acceptances: readonly AcceptanceWords[]): Record<string, unknown> {
  return {
    schema: "bungo-person-acceptances/v1",
    note: "Each is what the person said when they took a piece as final, in their own words. That they took it is no reason: rest an edit on these words only where they say why. Name it in because by its ref.",
    acceptances: acceptances.map((a) => ({
      ref: a.ref,
      story: a.story,
      words: a.words,
      recorded_at: a.recorded_at,
    })),
  };
}

/** The edits the person dropped, for a new proposal and its review (D-107). */
function droppedInput(dropped: readonly DroppedEdit[]): Record<string, unknown> {
  return {
    schema: "bungo-dropped-edits/v1",
    note: "Edits the person was shown and dropped, latest first, with their reply. They are not proposed again unless the person's words in the other inputs now ask for just that; those words are then copied exactly into asked_again.",
    edits: dropped,
  };
}

/** What the `principles` task is given of the person's decisions on audit findings. */
function auditDecisionsInput(decisions: readonly AuditDecisionInput[]): Record<string, unknown> {
  return {
    schema: "bungo-audit-decisions/v1",
    note: "Each is what the person decided, in their own words, about a finding of the principles audit on one section of a principle skill. Name it in because by its ref.",
    decisions: decisions.map((d) => ({
      ref: d.ref,
      skill: d.skill,
      section: d.section,
      verdict: d.verdict,
      words: d.words,
      recorded_at: d.recorded_at,
    })),
  };
}

/** The words a principles update or a decision rests on, by id or ref, as recorded. */
function wordsByRef(project: Project, setup: Setup): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of setup.voiceLog) out.set(e.id, e.words);
  for (const d of personDirections(project)) out.set(d.ref, d.words);
  const decisions = loadAuditDecisions(project);
  for (const d of decisions) out.set(auditDecisionRef(decisionId(d)), d.verbatim);
  for (const a of acceptanceWords(project)) out.set(a.ref, a.words);
  return out;
}

/**
 * Every word of the person's on record, whether or not an update answered it:
 * their reactions and the points they confirmed, their directions and their
 * decisions on audit findings. The audit judges no_person_words against all
 * of it, not only against the words behind the edits the host wrote (D-59).
 */
function personWordsOnRecord(project: Project, setup: Setup): unknown[] {
  return [
    ...setup.voiceLog
      .filter((e) => fromPerson(e.source) && e.kind !== "choice")
      .map((e) => ({
        ref: e.id,
        kind:
          e.kind === "reaction" || e.kind === "feedback" ? e.kind : `confirmed point (${e.kind})`,
        words: e.words,
        recorded_at: e.recorded_at,
      })),
    ...personDirections(project).map((d) => ({
      ref: d.ref,
      kind: "direction",
      words: d.words,
      recorded_at: d.added_at,
    })),
    ...auditDecisionInputs(project).map((d) => ({
      ref: d.ref,
      kind: "decision on an audit finding",
      words: d.words,
      recorded_at: d.recorded_at,
    })),
    ...acceptanceWords(project).map((a) => ({
      ref: a.ref,
      kind: "said on accepting a piece",
      words: a.words,
      recorded_at: a.recorded_at,
    })),
  ];
}

/**
 * The person's words on record behind each principle skill: the edits the
 * host wrote into it from a principles update, with the words each rested
 * on, and the person's agreement with a section an audit found resting on
 * no words of theirs (D-59). Shown to the audit, so it can judge that verdict.
 */
function principleBasis(project: Project, setup: Setup, ids: readonly string[]): unknown[] {
  const words = wordsByRef(project, setup);
  const decisions = loadAuditDecisions(project);
  const agreed = decisionStates(decisions)
    .filter((st) => st.state === "current")
    .map((st) => decisions.find((d) => decisionId(d) === st.id))
    .filter((d): d is AuditDecision => d !== undefined && d.agrees === true);
  return ids.map((id) => ({
    skill: id,
    from_updates: loadPrinciplesUpdates(project).flatMap((u) =>
      u.edits
        .filter((e) => e.skill === id && e.confirmed && e.applied)
        .map((e) => ({
          text: e.text ?? null,
          change: e.change,
          words: e.because.map((ref) => words.get(ref)).filter((w): w is string => w !== undefined),
        })),
    ),
    agreed: agreed
      .filter((d) => d.skill === id)
      .map((d) => ({ section: d.section, words: d.verbatim, recorded_at: d.recorded_at })),
  }));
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
  const chosen = setupRouteChoice(shared, task.role);
  const fallbackKeys = SETUP_ROUTE_FALLBACK[task.role] ?? [];
  const sharedFile = `${RULES_DIR}/layers/shared.json`;
  if (!chosen) {
    const key = `${SETUP_SCOPE}.${task.role}`;
    throw configError(
      "no_route",
      [
        `No agent route is configured for the ${task.role} of setup task ${task.id}. It is looked up in the shared layer, ${sharedFile} ("routing"), as "${key}", then ${[task.role, ...fallbackKeys].map((k) => `"${k}"`).join(", then ")}, and none of them is set.`,
        `Add "${key}" to "routing" in ${sharedFile}, for example:`,
        `  "routing": { "${key}": {"kind":"<agent cli>","model":"<model>","effort":"<effort>"} }`,
        "bungo does not pick a model.",
      ].join("\n"),
      {
        key,
        file: sharedFile,
        looked_up: [key, task.role, ...fallbackKeys],
      },
    );
  }
  const route = chosen.route;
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
  let genre: PacketGenre | null | undefined;
  let scope: WorkPacket["scope"];
  let earlierInput: WorkPacket["earlier"];
  const assistWarnings: string[] = [];
  if (fallbackKeys.includes(chosen.key))
    assistWarnings.push(
      `"${SETUP_SCOPE}.${task.role}" is not routed in ${sharedFile}, so the ${task.role} of setup work uses ${task.role === "reviewer" ? "the copy stage's" : "the reviewer's"} route "${chosen.key}" (${chosen.route.kind} ${chosen.route.model}). Add "${SETUP_SCOPE}.${task.role}" there to route it on its own.`,
    );
  const addText = (name: string, to: string, value: unknown): void => {
    const text = `${JSON.stringify(value, null, 2)}\n`;
    texts.push({ to, text });
    inputs.push({ name, path: to, sha256: sha256(text) });
  };
  /** Proposals of this task that failed their review, with the findings, for the next one to answer. */
  const addEarlier = (id: SetupTaskId): void => {
    const failed = earlierFailed(project, id);
    if (failed.length === 0) return;
    addText("earlier-proposals", "packet/inputs/earlier-proposals.json", {
      schema: "bungo-earlier-proposals/v1",
      proposals: failed,
    });
    earlierInput = { input: "earlier-proposals", failed: failed.length };
  };
  /** The edits the person dropped, for a principles proposal and its review (D-107). */
  const addDropped = (): void => {
    const dropped = droppedEdits(loadPrinciplesUpdates(project));
    if (dropped.length > 0)
      addText("dropped-edits", "packet/inputs/dropped-edits.json", droppedInput(dropped));
  };
  /** The principle and style skills a piece is written with, as they are locked; they travel in the packet. */
  const addPrinciples = (layers: readonly LayerRules[]): void => {
    const locked = loadLock(project);
    const ids = composeRules(layers, "copy", "writer", lockedInfo(locked))
      .skills.filter((skill) => skill.axis !== "route")
      .map((skill) => skill.id);
    if (ids.length === 0) return;
    if (!locked || !exists(project.sourcesFile)) {
      assistWarnings.push(
        "The principle skills could not be handed over: there is no skills lock yet. Run `bungo lock` so a proposal can be made from them.",
      );
      return;
    }
    const from = loadSources(project);
    if (
      ids.some((id) => !locked.skills[id]) ||
      verifyLock(locked, observeSkills(project, from, ids), ids).length > 0
    ) {
      assistWarnings.push(
        "The principle skills could not be handed over: they differ from the lock. Review and run `bungo lock`.",
      );
      return;
    }
    lock = locked;
    sources = from;
    skills = ids.map((id) => lockedSkill(locked, id));
  };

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
      // A standard is proposed for what this project writes: its genre and the
      // principles it writes with go along, and so does every earlier
      // proposal that failed review, so the next one improves on it.
      const layers =
        options.story !== undefined
          ? loadLayers(project, loadStory(project, options.story))
          : [shared];
      genre = packetGenre(resolveGenre(layers));
      addPrinciples(layers);
      addEarlier("standard");
      break;
    }
    case "principles": {
      const updates = loadPrinciplesUpdates(project);
      const reactions = reactionsSinceUpdate(setup.voiceLog, updates);
      // Single points a person confirmed from their reactions: a rationale, a
      // rhetoric preference. Whether two of them say the same thing is this
      // task's to propose; the host only hands them over with their kind.
      const points = pointsSinceUpdate(setup.voiceLog, updates);
      // The person's own directions and their decisions on audit findings are
      // inputs too (D-59). An agent's direction never is (D-58).
      const pending = pendingNow(project, setup);
      const directions = personDirections(project).filter((d) =>
        pending.directions.includes(d.ref),
      );
      const auditDecisions = auditDecisionInputs(project).filter((d) =>
        pending.audit_decisions.includes(d.ref),
      );
      const acceptances = acceptanceWords(project).filter((a) =>
        pending.acceptances.includes(a.ref),
      );
      if (
        reactions.length === 0 &&
        points.length === 0 &&
        directions.length === 0 &&
        auditDecisions.length === 0 &&
        acceptances.length === 0
      )
        throw notReady(
          "no_reactions",
          "None of the person's words is pending since the last principles update: no reaction (recorded by `bungo feel`), no direction of theirs (`bungo direction --decided-by person`), nothing they said on accepting a piece (`bungo accept`) and no decision on an audit finding (`bungo setup decide`).",
        );
      lock = loadLock(project);
      if (!lock)
        throw conflict(
          "no_lock",
          `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
        );
      const locked = lock;
      const ids = Object.entries(lockedInfo(lock))
        .filter(([, info]) => info.axis === "principles")
        .map(([id]) => id)
        .sort();
      if (ids.length === 0)
        throw notReady(
          "no_principles",
          "No skill is locked on the principles axis, so there is nothing an edit could be proposed for.",
        );
      sources = loadSources(project);
      const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
      if (drift.length > 0) {
        throw conflict(
          "lock_drift",
          `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
          drift,
        );
      }
      skills = ids.map((id) => lockedSkill(locked, id));
      addText("voice-log", "packet/inputs/voice-log.json", {
        schema: "bungo-voice-log-reactions/v1",
        note: "Each entry is what the person typed after reading a round of drafts, unedited, and the direction they chose.",
        entries: reactions.map((e) => ({
          id: e.id,
          words: e.words,
          direction: e.direction,
          story: e.origin.story ?? null,
          round: e.origin.round ?? null,
          recorded_at: e.recorded_at,
        })),
        points: points.map(pointView),
      });
      if (directions.length > 0)
        addText(
          "person-directions",
          "packet/inputs/person-directions.json",
          directionsInput(directions),
        );
      if (auditDecisions.length > 0)
        addText(
          "audit-decisions",
          "packet/inputs/audit-decisions.json",
          auditDecisionsInput(auditDecisions),
        );
      if (acceptances.length > 0)
        addText(
          "person-acceptances",
          "packet/inputs/person-acceptances.json",
          acceptancesInput(acceptances),
        );
      addDropped();
      addText(
        "principles-scope",
        "packet/inputs/principles-scope.json",
        principlesScope(project, ids),
      );
      context.entries = [
        ...[...reactions, ...points].map((e) => e.id),
        ...directions.map((d) => d.ref),
        ...auditDecisions.map((d) => d.ref),
        ...acceptances.map((a) => a.ref),
      ];
      context.points = points.map((e) => ({
        id: e.id,
        kind: e.kind,
        reaction: e.origin.reaction ?? e.id,
      }));
      context.directions = directions.map((d) => ({ ref: d.ref, sha256: d.sha256 }));
      context.declarations = true;
      context.principles = ids.map((id) => ({
        id,
        tree_sha256: (locked.skills[id] as SkillsLock["skills"][string]).tree_sha256,
      }));
      genre = packetGenre(resolveGenre([shared]));
      addEarlier("principles");
      break;
    }
    case "principles-audit": {
      lock = loadLock(project);
      if (!lock)
        throw conflict(
          "no_lock",
          `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
        );
      const locked = lock;
      const ids = Object.entries(lockedInfo(lock))
        .filter(([, info]) => info.axis === "principles")
        .map(([id]) => id)
        .sort();
      if (ids.length === 0)
        throw notReady(
          "no_principles",
          "No skill is locked on the principles axis, so there is nothing to audit.",
        );
      sources = loadSources(project);
      const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
      if (drift.length > 0) {
        throw conflict(
          "lock_drift",
          `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
          drift,
        );
      }
      const from = sources;
      skills = ids.map((id) => lockedSkill(locked, id));
      context.principles = ids.map((id) => ({
        id,
        tree_sha256: (locked.skills[id] as SkillsLock["skills"][string]).tree_sha256,
      }));
      if (setup.goal)
        goal = {
          id: SETUP_DEFAULT_GOAL,
          answers: setup.goal.answers,
          recorded_at: setup.goal.recorded_at,
        };
      const texts = (context.principles ?? []).map((s) => skillText(project, from, s));
      const sections = texts.flatMap((t) => principleSections(t.id, t.texts));
      const scopeDoc = principlesScope(project, ids) as { skills: unknown[] };
      addText("principles-audit-scope", "packet/inputs/principles-audit-scope.json", {
        schema: "bungo-principles-audit-scope/v1",
        note: "Every section of every principle skill, by id: give each exactly one verdict. composed_by says which layer or genre composes each skill; basis lists the person's words on record behind each skill (the words behind the edits that wrote it, and their agreement with a section); person_words lists every other word of the person's on record (reactions, confirmed points, directions, decisions on audit findings), which a section may rest on too.",
        sections: sections.map((sec) => ({
          id: sec.id,
          skill: sec.skill,
          heading: sec.heading,
          text: sec.text,
        })),
        skills: scopeDoc.skills,
        basis: principleBasis(project, setup, ids),
        person_words: personWordsOnRecord(project, setup),
      });
      scope = {
        input: "principles-audit-scope",
        sentences: sections.length,
        skills: ids.length,
        known: (loadAuditRecord(project)?.findings ?? []).length,
      };
      break;
    }
    case "samples-review":
    case "standard-review":
    case "principles-review": {
      const words =
        task.id === "samples-review"
          ? { code: "samples", what: "sample lines", make: "samples", choose: "choose" }
          : task.id === "principles-review"
            ? {
                code: "principles",
                what: "proposed principle edits",
                make: "principles",
                choose: "principles",
              }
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
      if (task.id === "standard-review") {
        // The reviewer judges the fit for what this project writes, so it is
        // given the same genre and principles as the proposer.
        const layers =
          samples.context.goal?.story !== undefined
            ? loadLayers(project, loadStory(project, samples.context.goal.story))
            : [shared];
        genre = packetGenre(resolveGenre(layers));
        addPrinciples(layers);
      }
      if (task.id === "principles-review") {
        // The reviewer reads the same skills and the same reactions as the proposer.
        const given = samples.context.principles ?? [];
        const locked = loadLock(project);
        const from = sourcesOrNull(project);
        const ids = given.map((s) => s.id);
        if (
          !locked ||
          !from ||
          given.some((s) => locked.skills[s.id]?.tree_sha256 !== s.tree_sha256) ||
          verifyLock(locked, observeSkills(project, from, ids), ids).length > 0
        ) {
          throw conflict(
            "principles_changed",
            "A principle skill changed since these edits were proposed. Run `bungo setup converge` for a new proposal.",
          );
        }
        lock = locked;
        sources = from;
        skills = ids.map((id) => lockedSkill(locked, id));
        refuseGoneInputs(project, samples);
        const handed = new Set(samples.context.entries ?? []);
        addText("voice-log", "packet/inputs/voice-log.json", {
          schema: "bungo-voice-log-reactions/v1",
          note: "Each entry is what the person typed after reading a round of drafts, unedited, and the direction they chose.",
          entries: setup.voiceLog
            .filter((e) => handed.has(e.id) && !isAccumulating(e.kind))
            .map((e) => ({ id: e.id, words: e.words, direction: e.direction })),
          points: setup.voiceLog
            .filter((e) => handed.has(e.id) && isAccumulating(e.kind))
            .map(pointView),
        });
        // The person's directions and decisions on audit findings the proposal was given (D-59).
        const directions = personDirections(project).filter((d) => handed.has(d.ref));
        if (directions.length > 0)
          addText(
            "person-directions",
            "packet/inputs/person-directions.json",
            directionsInput(directions),
          );
        const decided = auditDecisionInputs(project).filter((d) => handed.has(d.ref));
        if (decided.length > 0)
          addText(
            "audit-decisions",
            "packet/inputs/audit-decisions.json",
            auditDecisionsInput(decided),
          );
        const accepted = acceptanceWords(project).filter((a) => handed.has(a.ref));
        if (accepted.length > 0)
          addText(
            "person-acceptances",
            "packet/inputs/person-acceptances.json",
            acceptancesInput(accepted),
          );
        addDropped();
        if (samples.context.declarations === true)
          addText(
            "principles-scope",
            "packet/inputs/principles-scope.json",
            principlesScope(project, ids),
          );
        // Every new review gives a verdict per edit, also for a proposal made
        // before edits declared their conflicts: an edit left out never passes
        // on the strength of another one (D-59).
        context.edit_ids = editsOf(frozenDoc(project, samples)).map((e) => e.id);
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
      skills = ids.map((id) => lockedSkill(locked, id));
      context.voice = { skill: voiceSkill, tree_sha256: entry.tree_sha256 };
      context.checked = checked;
      // The scope is laid out by the host: every voice sentence with an id,
      // the skills each is compared with, and the pairs already on record. A
      // check is asked the same question every time it runs.
      const known =
        setup.voiceCheck?.voice.skill === voiceSkill
          ? contradictionStatus(project, sources, setup)
          : [];
      const laid = voiceCheckScope(
        skillText(project, sources, { id: voiceSkill, tree_sha256: entry.tree_sha256 }),
        checked,
        known,
      );
      addText("voice-check-scope", "packet/inputs/voice-check-scope.json", laid);
      scope = {
        input: "voice-check-scope",
        sentences: laid.sentences.length,
        skills: laid.skills.length,
        known: laid.known.length,
      };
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
      addText("person-words", "packet/inputs/person-words.json", {
        schema: "bungo-person-words/v1",
        existing_directions: [...new Set(setup.voiceLog.map((e) => e.direction))],
        words,
      });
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
    ...(genre !== undefined ? { genre } : {}),
    ...(scope ? { scope } : {}),
    ...(earlierInput ? { earlier: earlierInput } : {}),
  });
  const identity = { run_id: runId, round, attempt };
  const prompt = renderPrompt(packet, task.shape);
  const argv = adapter.buildArgv({
    model: route.model,
    effort: route.effort,
    permissionMode: resolvePermissionMode(route.permission_mode),
    // Only research looks things up; every other setup task works from its packet.
    permissions: { sandbox: "agent-default", network: task.role === "researcher" },
    firstMessage: firstMessageFor(identity),
    cwd: runDirOf(project, runId),
  });
  const what = `${task.role} for setup task ${task.id}`;
  if (dryRun) {
    return {
      exit: 0,
      data: { dry_run: true, packet, package_sha256, argv, route_key: chosen.key },
      text: [
        "Dry run: nothing was written and hc was not contacted.",
        `Would dispatch ${what} as ${attemptId(identity)}.`,
        `argv: ${JSON.stringify(argv)}`,
        ...assistWarnings.map((w) => `Warning: ${w}`),
      ],
    };
  }

  const warnings: string[] = [...assistWarnings];
  const { runDir, discoverable, candidateBind } = prepareRunDir(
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
    route_key: chosen.key,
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
      name: terminalName(`setup-${task.id}`, runId, round, attempt),
      labels: {
        ...hcConfig(project).labels,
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
    candidate_bind: candidateBind,
    context,
    warnings,
    history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
  };
  writeJson(stateFile(project, runId), run);
  const started = await startTerminal(deps, project, run);
  return dispatchResult(deps, started, what, started.warnings);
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
      (r): r is GoalRecord => r.type === "goal" && fromPerson(r.source),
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

/** A principle edit as a relayed pick names it: what it does, in which skill, and the passage. */
function principleEditText(edit: PrincipleEdit): string {
  if (edit.change === "add") return `add to ${edit.skill}: ${edit.text ?? ""}`;
  if (edit.change === "remove") return `remove from ${edit.skill}: ${edit.find ?? ""}`;
  return `replace in ${edit.skill}: ${edit.find ?? ""} -> ${edit.text ?? ""}`;
}

function barLine(bar: Bar): string {
  return `     - ${bar.id} [${bar.kind}] ${bar.description}\n       passes when: ${bar.pass}${bar.evidence_source !== undefined ? `\n       evidence from: ${bar.evidence_source}` : ""}`;
}

export interface SetupOptions extends RelayOptions {
  /** `setup principles`, for bungo's own use: list what waits and record nothing, also at a terminal (D-107). */
  listOnly?: boolean;
  /** `setup assist standard`: propose for this story's confirmed goal instead of the project's default. */
  story?: string;
  /** `setup goal`, relayed: the person's words for the channel and the language. */
  channel?: string;
  language?: string;
  /** `setup goal`, relayed: the person's answers to the three questions of a goal. */
  answers?: Partial<Record<GoalQuestion, string>>;
  /**
   * What the person picked, each named by its text as the listing showed it
   * (docs/design/bungo-design.md D-14). `setup choose`: the sample lines; `setup standard`: the
   * standard, by its title.
   */
  pickText?: string[];
  /** `setup choose` and `standard`: the person picks none. */
  pickNone?: boolean;
  /** `setup standard`: bars the person leaves out, by their text. */
  dropText?: string[];
  /** `setup log` and `principles`: the entries or edits kept; `setup standard`: the bars kept as they are. */
  keepText?: string[];
  /** `setup log`: "<entry text>=<direction in their words>"; `setup standard`: "<bar text>=<their pass criterion>". */
  editText?: string[];
  /** `setup log` and `principles`: the person keeps none. */
  noEntries?: boolean;
  skill?: string;
  sentence?: string;
  /** `setup decide`: id prefix of the contradiction to decide. */
  flag?: string;
  /** `setup decide`: revise the person's current decision of the flag; the earlier one stays, superseded (D-25). */
  supersede?: boolean;
  /**
   * `setup decide` on an audit finding that a principle rests on no words of
   * the person's: they agree with it as it stands, so their words become its
   * basis (D-59).
   */
  agree?: boolean;
  /** `setup assist`: which task to hand to an agent. */
  task?: string;
  dryRun?: boolean;
}

/** The relayed forms of the setup steps that decide several items at once. */
const CHOOSE_RELAY = `bungo setup choose --relayed-from "<where they said it>" --pick-text "<the line's text>"... --verbatim "<their exact words>"   (--pick-none when they pick no line; a pair not named is set aside)`;
const STANDARD_RELAY = `bungo setup standard --relayed-from "<where they said it>" --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their exact words>"   (--pick-none when they choose none; every bar of the standard is named once)`;
const PRINCIPLES_RELAY = `bungo setup principles --relayed-from "<where they said it>" [--keep-text "<the edit's text>"]... [--edit-text "<the edit's text>=<their wording>"]... --verbatim "<their exact words>"   (--no-entries when they confirm none; an edit not named is not made)`;
const LOG_RELAY = `bungo setup log --relayed-from "<where they said it>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<the direction in their words>"]... --verbatim "<their exact words>"   (--no-entries when they keep none; an entry not named is not filed)`;

/** How a relayed pick names an item, said wherever items are listed for one. */
const BY_TEXT =
  "Relay each item the person picks by its text, word for word as it is shown after its number, up to the first line marked with a dot (with --json: items[].text). Spacing and line breaks may differ; nothing else may. A number or an id is not taken.";

/**
 * One item of a listing: its number, its full text (later lines indented
 * under the first), then what goes with it, each line marked with a dot so
 * it is not read as part of the text.
 */
function listItem(number: string, text: string, context: readonly string[], indent = ""): string {
  const pad = `${indent}${" ".repeat(number.length + 2)}`;
  const [first = "", ...rest] = text.split("\n");
  return [
    `${indent}${number}) ${first}`,
    ...rest.map((line) => `${pad}${line}`),
    ...context.map((line) => `${pad}· ${line}`),
  ].join("\n");
}

/**
 * The items a relayed pick is matched against: the latest reviewed proposal,
 * as it is listed for the person. `texts` holds each item's text, or null for
 * one that cannot be picked; `numbers` how each is numbered in the listing.
 */
interface PickScope {
  action: string;
  template: string;
  /** What one item is called here: "sample line", "entry", "edit", "standard", "bar". */
  noun: string;
  /** What two or more are called, when it is not the noun with an "s". */
  plural?: string;
  /** What the items are, in a refusal: "the latest reviewed proposal" unless said otherwise. */
  of?: string;
  texts: readonly (string | null)[];
  numbers: readonly string[];
  /** The items as they are listed for the person. */
  listing: readonly string[];
  /** The items for --json. */
  items: readonly unknown[];
}

function pickRefusal(
  code: string,
  why: string,
  scope: PickScope,
  flag: string,
  supplied: string,
): BungoError {
  return configError(
    code,
    [
      `${why} ${BY_TEXT} If the person was shown other items, the proposal has changed since: show them these and ask again. What is proposed now:`,
      ...scope.listing,
      `The relayed form: ${scope.template}. Nothing was recorded.`,
    ].join("\n"),
    { flag, supplied, items: scope.items },
  );
}

function noText(scope: PickScope, flag: string): BungoError {
  return configError(
    "pick_needs_text",
    `--${flag} needs the ${scope.noun}'s text, word for word as the person was shown it. ${BY_TEXT} The relayed form: ${scope.template}. Nothing was recorded.`,
  );
}

/** The item a relayed pick names by its text. Anything but exactly one item is refused. */
function pickByText(scope: PickScope, flag: string, supplied: string): number {
  if (normalizeItemText(supplied) === "") throw noText(scope, flag);
  const match = matchItemText(scope.texts, supplied);
  if (match.kind === "match") return match.index;
  if (match.kind === "ambiguous")
    throw pickRefusal(
      "pick_ambiguous",
      `--${flag} "${brief(supplied, 200)}" is the text of ${match.indexes.length} ${scope.plural ?? `${scope.noun}s`} (${match.indexes.map((i) => scope.numbers[i]).join(", ")}), so it does not say which.`,
      scope,
      flag,
      supplied,
    );
  throw pickRefusal(
    "pick_mismatch",
    `--${flag} "${brief(supplied, 200)}" is not the text of any ${scope.noun} of ${scope.of ?? "the latest reviewed proposal"}.`,
    scope,
    flag,
    supplied,
  );
}

/** An item named by its text together with the person's words for it: "<item text>=<their words>". */
function pickEditByText(
  scope: PickScope,
  flag: string,
  supplied: string,
  shape: string,
): { index: number; words: string } {
  const eq = supplied.indexOf("=");
  if (normalizeItemText(eq === -1 ? supplied : supplied.slice(0, eq)) === "")
    throw noText(scope, flag);
  const match = matchEditText(scope.texts, supplied);
  if (match.kind === "match") return { index: match.index, words: match.words };
  if (match.kind === "no_words")
    throw configError(
      "invalid_edit",
      `--${flag} takes "${shape}": the ${scope.noun}'s text as shown, then "=", then the person's own words. Nothing was recorded.`,
    );
  if (match.kind === "ambiguous")
    throw pickRefusal(
      "pick_ambiguous",
      `--${flag} "${brief(supplied, 200)}" names ${match.indexes.length} ${scope.plural ?? `${scope.noun}s`} (${match.indexes.map((i) => scope.numbers[i]).join(", ")}), so it does not say which.`,
      scope,
      flag,
      supplied,
    );
  throw pickRefusal(
    "pick_mismatch",
    `--${flag} "${brief(supplied, 200)}" does not start with the text of any ${scope.noun} of ${scope.of ?? "the latest reviewed proposal"}, followed by "=".`,
    scope,
    flag,
    supplied,
  );
}

/**
 * Where a setup step that decides several items takes its answer from: a
 * relay, or the person at the terminal. A decision flag (`decided`) given
 * without a relay is refused: it would be a choice with no words of the
 * person's behind it. A shell that belongs to a run gets neither.
 */
function setupRelay(
  deps: Deps,
  options: SetupOptions,
  action: string,
  decided: boolean,
  template: string,
): { from: string; words: string } | null {
  const relay = relayed(deps, options, action, template);
  if (relay) return relay;
  if (decided) requireRelay(deps.env, action, undefined, template);
  requireHost(deps.env, action);
  return null;
}

/**
 * Refuse a setup step that decides several items when nobody is at the
 * terminal and nothing was relayed. The refusal holds what the person decides
 * on, each item numbered and with its full text, and the relayed form, so the
 * agent that talks to them can show them and pass on their answer.
 */
function requireTerminalOr(
  deps: Deps,
  action: string,
  template: string,
  shown: readonly string[],
  details: unknown,
  listOnly = false,
): void {
  if (deps.human.interactive && !listOnly) return;
  throw notReady(
    "needs_person",
    [
      `${action} records a person's own choices. Nobody is at a terminal here, so show the person what follows, then pass on their answer word for word, never a summary: ${template}. ${BY_TEXT} Nothing was recorded.`,
      ...shown,
    ].join("\n"),
    details,
  );
}

/** A relay that says nothing of what the person decided. Nothing is chosen for them. */
function decisionRequired(action: string, template: string, shown: readonly string[]): BungoError {
  return configError(
    "decision_required",
    [
      `${action} from relayed words needs what the person decided, each item named by its text with its flag: ${template}. Nothing is chosen for them and nothing is kept by default. Nothing was recorded.`,
      ...shown,
    ].join("\n"),
  );
}

/**
 * What the person kept of a list, as it was relayed: `--keep-text <item
 * text>`, `--edit-text "<item text>=<their words>"` (kept, with their words)
 * or `--no-entries`. Each item is named by its text and matched against the
 * listing; items not named are not kept. The map holds the index of each
 * kept item and, for an edited one, the person's words.
 */
function relayedSelection(
  scope: PickScope,
  options: { keepText?: string[]; editText?: string[]; noEntries?: boolean },
  edit: string | null,
): Map<number, string | null> {
  const keep = options.keepText ?? [];
  const edits = options.editText ?? [];
  if (options.noEntries === true && (keep.length > 0 || edits.length > 0))
    throw configError(
      "invalid_selection",
      "--no-entries keeps none, so it cannot be given with --keep-text or --edit-text. Nothing was recorded.",
    );
  if (edit === null && edits.length > 0)
    throw configError("invalid_edit", "--edit-text is not taken here. Nothing was recorded.");
  const chosen = new Map<number, string | null>();
  for (const item of keep) {
    const at = pickByText(scope, "keep-text", item);
    if (!chosen.has(at)) chosen.set(at, null);
  }
  const edited = new Map<number, string>();
  for (const item of edits) {
    const { index, words } = pickEditByText(scope, "edit-text", item, edit as string);
    const before = edited.get(index);
    if (before !== undefined && before !== words)
      throw configError(
        "invalid_edit",
        `--edit-text names ${scope.noun} ${scope.numbers[index]} twice, with different words. Nothing was recorded.`,
      );
    edited.set(index, words);
    chosen.set(index, words);
  }
  return chosen;
}

export const SETUP_ACTIONS = [
  "status",
  "lint",
  "goal",
  "voice",
  "keep",
  "assist",
  "converge",
  "choose",
  "log",
  "decide",
  "standard",
  "principles",
] as const;

/**
 * `bungo setup <action>`: project setup for one channel and one language.
 * The person leads. `assist` hands a task to an agent, whose output is a
 * proposal; every other writing action records the person's own words,
 * typed at a terminal or relayed word for word by the agent they talk to.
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
  if (options.skill !== undefined && ["status", "lint", "voice", "keep"].includes(action))
    requireRegistered(project, options.skill);

  if (action === "status" || action === "lint") {
    const sources = sourcesOrNull(project);
    const lock = loadLock(project);
    const axis =
      voiceSkill === undefined
        ? undefined
        : lock !== null
          ? lock.skills[voiceSkill]?.axis
          : sources?.skills[voiceSkill]?.axis;
    if (action === "lint" && axis !== undefined && axis !== "style") {
      const warning = `Skill "${voiceSkill}" is on the "${axis}" axis. setup lint checks a voice (style) skill; no sentences were flagged.`;
      return { exit: 0, data: { warning, flags: [], unresolved: 0 }, text: [warning] };
    }
    const flags =
      sources && voiceSkill !== undefined ? voiceFlags(project, sources, voiceSkill, setup) : [];
    const open = unresolved(flags);
    const voiceCurrent = setup.voice
      ? lock?.skills[setup.voice.skill]?.tree_sha256 === setup.voice.confirmed_tree_sha256
      : null;
    const contradictions = sources ? contradictionStatus(project, sources, setup) : [];
    const undecided = openContradictions(contradictions);
    const decisions = decisionStates(setup.decisions);
    const checkState: VoiceCheckState | null =
      voiceSkill !== undefined && lock !== null
        ? voiceCheckState(setup.voiceCheck, lockedInfo(lock), voiceSkill)
        : null;
    const checkCurrent = checkState === "current";
    const checkWords: Record<VoiceCheckState, string> = {
      current: "current",
      not_needed: "not needed (no principles or route skills are locked)",
      never_run:
        "never run: the staged copy stage is held up until `bungo setup assist voice-check` has run; `bungo draft` only warns",
      stale:
        "out of date: the staged copy stage is held up until `bungo setup assist voice-check` has run again; `bungo draft` only warns",
    };
    const proposals = voiceUpdateProposals(setup.voiceLog, setup.voice?.recorded_at ?? null);
    const setupRuns = listSetupRuns(project);
    const inFlight = setupRuns.filter((r) => IN_FLIGHT.includes(r.state));
    const waiting: string[] = [];
    if (setup.goal === null && setup.goalPartial) {
      const have = SETUP_GOAL_KEYS.filter((key) => partialAnswers(setup)[key] !== undefined);
      const lacks = SETUP_GOAL_KEYS.filter((key) => !have.includes(key));
      waiting.push(
        `the default goal has ${have.length} of ${SETUP_GOAL_KEYS.length} answers, kept in ${GOAL_PARTIAL_REL} (${have.map((key) => `--${SETUP_GOAL_FLAGS[key]}`).join(", ")}); the rest is still to relay: ${setupGoalRelay(lacks)}`,
      );
    }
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
            : "proposed scoring standards failed their independent review: bungo setup assist standard (a new proposal; it is given the findings)",
      );
    }
    const edits = latestHeld(project, "principles");
    // A proposal with nothing for the person to decide waits for nobody (D-107).
    if (edits && convergenceStage(project).kind !== "nothing_proposed") {
      const review = principlesReviewState(project, edits);
      const open = review ? undecidedConflicts(project, edits, review) : [];
      waiting.push(
        proposalStale(project, edits)
          ? pendingNow(project, setup).total > 0
            ? "proposed principle edits were made against principle skills or words of the person's that changed since; they can no longer be reviewed or kept: bungo setup converge (a new proposal)"
            : "proposed principle edits were made against principle skills or words of the person's that changed since; they can no longer be reviewed or kept, and none of the person's words is pending, so there is nothing to propose until they say more"
          : review === null
            ? "proposed principle edits are held and not reviewed yet: bungo setup converge"
            : (
                  review.edits.length === 0
                    ? review.review.verdict === "pass"
                    : review.passed.length > 0
                )
              ? open.length > 0
                ? `proposed principle edits passed their independent review (${review.passed.length} of ${review.edits.length}); ${open.length} declared conflict(s) go to the person first: bungo setup decide --flag <id prefix>, then bungo setup principles`
                : `proposed principle edits passed their independent review (${review.passed.length} of ${review.edits.length}); a person confirms each: bungo setup principles`
              : "proposed principle edits failed their independent review: bungo setup converge (a new proposal; it is given the findings)",
      );
    }
    // D-59: what is pending for principle convergence, the conflicts the
    // person discusses, and the last principles audit.
    const offer = convergenceOffer(project, null);
    const openConflicts = (() => {
      // A stale proposal is not offered: its conflicts are not raised either.
      if (!edits || proposalStale(project, edits)) return [];
      try {
        return undecidedConflicts(project, edits);
      } catch (error) {
        if (error instanceof BungoError) return [];
        throw error;
      }
    })();
    const audit = loadAuditRecord(project);
    const openFindings = openAuditFindings(project);
    const auditChanged =
      audit !== null && lock !== null
        ? (() => {
            const now = Object.entries(lockedInfo(lock))
              .filter(([, info]) => info.axis === "principles")
              .map(([id, info]) => `${id}@${info.tree_sha256}`)
              .sort();
            const then = audit.skills.map((s) => `${s.id}@${s.tree_sha256}`).sort();
            if (now.join("\n") !== then.join("\n")) return true;
            // The lock alone lags behind a file `setup principles` wrote and
            // `bungo lock` has not taken yet: compare the files on disk too.
            const ids = audit.skills.map((s) => s.id);
            return (
              sources !== null &&
              verifyLock(lock, observeSkills(project, sources, ids), ids).length > 0
            );
          })()
        : null;
    const updates = loadPrinciplesUpdates(project);
    const compounding = principlesUpdate(
      reactionsSinceUpdate(setup.voiceLog, updates).length,
      exists(path.join(project.rules, "layers", "shared.json"))
        ? compoundingThreshold([loadSharedLayer(project)])
        : undefined,
    );
    const when = (iso: string | undefined): string =>
      iso !== undefined ? stamp(iso, deps.timeZone) : "";
    const text =
      action === "lint"
        ? [
            voiceSkill === undefined
              ? "No voice skill named; pass --skill <id>."
              : `Axis lint for ${voiceSkill}: ${flags.length} flagged, ${open.length} unresolved.`,
            ...flagLines(flags, setup.waivers),
          ]
        : [
            setup.started
              ? "Project setup:"
              : "Project setup has not been run. Copy work is allowed with a warning until it is.",
            `  default goal: ${setup.goal ? `confirmed ${when(setup.goal.recorded_at)} (${setup.goal.project.channel}, ${setup.goal.project.language}), ${sourceText(setup.goal.source)}` : "not confirmed"}`,
            `  voice: ${setup.voice ? `${setup.voice.skill}, ${voiceCurrent ? "confirmed text is current" : "CHANGED since it was confirmed"}, ${sourceText(setup.voice.source)}` : "not confirmed"}`,
            voiceSkill === undefined
              ? "  axis lint: not run: no voice skill is confirmed or named (bungo setup lint --skill <id>)"
              : `  axis lint (${voiceSkill}): ${flags.length} flagged, ${open.length} unresolved`,
            `  voice check: ${checkState === null ? "no voice named yet" : checkWords[checkState]}; ${contradictions.length} contradiction(s) on record, ${undecided.length} undecided`,
            ...contradictionLines(undecided),
            ...revisionLines(decisions),
            `  voice log: ${setup.voiceLog.length} entr${setup.voiceLog.length === 1 ? "y" : "ies"} on record`,
            `  principles update: ${
              compounding.due
                ? `due: ${compounding.reactions} reaction(s) since the last one reach the project's threshold (${compounding.threshold}): bungo setup converge`
                : compounding.threshold !== null
                  ? `not due: ${compounding.reactions} reaction(s) since the last one, due at ${compounding.threshold}`
                  : `${compounding.reactions} reaction(s) since the last one; the project sets no threshold ("compounding" in a rules layer), so bungo only reports the count`
            }${updates.length > 0 ? `; last confirmed ${when(updates[updates.length - 1]?.recorded_at)}` : ""}`,
            `  principle convergence: ${offer.pending.total > 0 ? `${offer.pending.total} of the person's words pending (no principles update answered them)` : "nothing pending"}${offerOnIterateShared(project) ? "" : "; the offer after feel and direction is switched off (compounding.offer_on_iterate), the count and the commands remain"}`,
            ...offerLines(offer).map((line) => `    ${line.trim()}`),
            ...(openConflicts.length > 0
              ? [
                  `  principle conflicts: ${openConflicts.length} declared by reviewed edits wait for the person's decision; show them each, then bungo setup decide --flag <id prefix>:`,
                  ...openConflicts.flatMap((f) => conflictDiscussionLines(project, setup, f)),
                ]
              : []),
            `  principles audit: ${
              audit === null
                ? "never run (bungo setup assist principles-audit; bungo schedules none)"
                : `last run ${when(audit.recorded_at)} (${audit.run_id}), ${audit.findings.length} finding(s), ${openFindings.length} undecided; principles ${auditChanged === true ? "CHANGED since" : auditChanged === false ? "unchanged since" : "not locked now, so not compared"}`
            }`,
            ...auditFindingLines(openFindings),
            ...recurrenceLines(project).map((line) => `  came back?: ${line}`),
            ...(proposals.length > 0
              ? proposalLines(proposals).map((line) => `  voice update: ${line}`)
              : [
                  `  voice update: none proposed (needs ${VOICE_UPDATE_THRESHOLD} confirmed entries pointing the same way)`,
                ]),
            `  scoring standard: ${
              standard
                ? `"${standard.title}", ${standard.bars.length} bar(s) (${standard.bars.map((b) => b.id).join(", ")}), ${standard.source !== undefined && fromPerson(standard.source) ? `chosen by a person ${when(standard.recorded_at)}`.trim() + `, ${sourceText(standard.source)}` : "written into the rules dir by hand"}`
                : "none. `bungo draft` works without one (the reviewer judges from the principles and the goal); the staged copy stage needs one. bungo has no standard of its own: bungo setup assist standard"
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
        decisions,
        voice_log_entries: setup.voiceLog.length,
        voice_update_proposals: proposals,
        principles_update: compounding,
        principles_convergence: {
          pending: offer.pending,
          stage: offer.stage,
          offer_on_iterate: offerOnIterateShared(project),
          conflicts_undecided: openConflicts.map((f) => f.id),
          audit: audit
            ? {
                run_id: audit.run_id,
                recorded_at: audit.recorded_at,
                findings: audit.findings.length,
                undecided: openFindings.map((f) => f.id),
                principles_changed_since: auditChanged,
              }
            : null,
        },
        standard: standard
          ? {
              title: standard.title,
              sha256: standardDigest(standard),
              bars: standard.bars,
              chosen_by_person: fromPerson(standard.source),
            }
          : null,
        waiting,
      },
      text,
    };
  }

  if (action === "assist") return setupAssist(deps, project, setup, options);

  if (action === "goal") {
    if (setupGoalRelayGiven(options)) {
      const { goal, kept, keptPartial } = relaySetupGoal(deps, project, setup, options);
      const after = afterSetupGoal(project);
      return {
        exit: 0,
        data: { goal, kept_previous: kept, kept_partial: keptPartial, next: after.data },
        text: [
          ...recorded(
            [
              `the project's default goal, ${sourceText(goal.source)}. A piece can still be given its own with \`bungo goal\`.`,
              `channel: "${brief(goal.project.channel)}"`,
              `language: "${brief(goal.project.language)}"`,
              ...goalSummary(goal.answers),
              ...(kept.length > 0
                ? [`kept as it was: ${kept.map((k) => SETUP_GOAL_FLAGS[k]).join(", ")}`]
                : []),
              ...(keptPartial.length > 0
                ? [
                    `kept from what was relayed before: ${keptPartial.map((k) => SETUP_GOAL_FLAGS[k]).join(", ")}`,
                  ]
                : []),
            ],
            [],
          ),
          ...after.lines,
        ],
      };
    }
    requirePerson(deps.human, deps.env, "Recording the project's default goal", SETUP_GOAL_RELAY);
    const goal = await recordSetupGoal(deps, project, setup);
    const after = afterSetupGoal(project);
    return {
      exit: 0,
      data: { goal, next: after.data },
      text: [
        ...recorded(
          ["the project's default goal. A piece can still be given its own with `bungo goal`."],
          [],
        ),
        ...after.lines,
      ],
    };
  }

  if (action === "voice") {
    const relay = relayed(
      deps,
      options,
      "Recording the voice confirmation",
      `bungo setup voice --skill <id> ${RELAY_HINT}`,
    );
    if (!relay)
      requirePerson(
        deps.human,
        deps.env,
        "Recording the voice confirmation",
        `bungo setup voice --skill <id> ${RELAY_HINT}`,
      );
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
    let verbatim: string;
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      verbatim = relay.words;
      source = relayedSource(relay.from, relay.words);
    } else {
      heading(deps.human, `Project setup: the voice "${voiceSkill}"`, [
        "Your words are recorded exactly as typed.",
      ]);
      verbatim = await deps.human.ask(
        `Is the text of "${voiceSkill}" how you want this project to speak? Answer in your own words.`,
      );
      if (verbatim.trim() === "")
        throw notReady("voice_declined", "No answer was typed. Nothing was recorded.");
      await confirm(
        deps.human,
        [`the voice "${voiceSkill}" is confirmed, in your words: "${brief(verbatim, 200)}"`],
        "voice_declined",
      );
    }
    const voice: SetupVoice = {
      schema: "bungo-setup-voice/v1",
      skill: voiceSkill,
      confirmed_tree_sha256: entry.tree_sha256,
      verbatim,
      source,
      recorded_at: at,
    };
    writeJson(files.voice, voice);
    return {
      exit: 0,
      data: { voice },
      text: recorded(
        [
          `the voice "${voiceSkill}" as confirmed at tree ${entry.tree_sha256.slice(0, 12)}, ${sourceText(source)}${relay ? `: "${brief(verbatim, 200)}"` : ""}`,
        ],
        [
          "bungo setup assist voice-check   (it compares the voice with the other skills; it never blocks a draft)",
        ],
      ),
    };
  }

  if (action === "keep") {
    const relay = relayed(
      deps,
      options,
      'Recording "this sentence stays"',
      `bungo setup keep --sentence <sha256 prefix> ${RELAY_HINT}`,
    );
    if (!relay)
      requirePerson(
        deps.human,
        deps.env,
        'Recording "this sentence stays"',
        `bungo setup keep --sentence <sha256 prefix> ${RELAY_HINT}`,
      );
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
    let verbatim: string;
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      verbatim = relay.words;
      source = relayedSource(relay.from, relay.words);
    } else {
      heading(deps.human, "Project setup: this sentence stays", [
        `Flagged as rule-like (${flag.matched.join(", ")}):\n  ${flag.sentence}`,
      ]);
      verbatim = await deps.human.ask(
        "Why does this sentence stay in the voice? Answer in your own words.",
      );
      if (verbatim.trim() === "")
        throw notReady("keep_empty", "No answer was typed. Nothing was recorded.");
      await confirm(
        deps.human,
        [`the sentence stays in the voice, in your words: "${brief(verbatim, 200)}"`],
        "keep_declined",
      );
    }
    const file: WaiverFile = {
      schema: "bungo-axis-waivers/v1",
      waivers: [
        ...setup.waivers,
        {
          skill: voiceSkill,
          sentence_sha256: flag.sentence_sha256,
          sentence: flag.sentence,
          verbatim,
          source,
          recorded_at: at,
        },
      ],
    };
    writeJson(files.waivers, file);
    return {
      exit: 0,
      data: { kept: flag, source },
      text: recorded(
        [
          relay
            ? `the sentence "${flag.sentence}" stays and will not be flagged again unless its wording changes, ${sourceText(source)}: "${brief(verbatim, 200)}"`
            : "this sentence stays. It will not be flagged again unless its wording changes.",
        ],
        ["bungo setup status"],
      ),
    };
  }

  if (action === "choose") {
    const what = "Recording which sample lines the person prefers";
    const pickText = options.pickText ?? [];
    const decided = pickText.length > 0 || options.pickNone === true;
    const relay = setupRelay(deps, options, what, decided, CHOOSE_RELAY);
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
    const intro = `${pairs.length} pair(s) of sample lines, written by an agent and reviewed independently. Both lines of a pair say the same thing; pick the one that sounds more like how you want this project to speak.`;
    const pairLines = pairs.map(
      (pair) =>
        `${pair.id}: ${pair.says}\n  a) ${pair.a.text}   [${pair.a.trait}]\n  b) ${pair.b.text}   [${pair.b.trait}]`,
    );
    // Without a terminal every line is an item of its own, numbered, with its full text.
    const lines = pairs.flatMap((pair) => (["a", "b"] as const).map((side) => ({ pair, side })));
    const lineItems = lines.map(({ pair, side }, i) => ({
      number: String(i + 1),
      text: pair[side].text,
      pair: pair.id,
      side,
      trait: pair[side].trait,
    }));
    const listing = pairs.flatMap((pair, p) => [
      `${pair.id}: ${pair.says}`,
      ...(["a", "b"] as const).map((side, s) =>
        listItem(String(2 * p + s + 1), pair[side].text, [`sounds: ${pair[side].trait}`], "  "),
      ),
    ]);
    const scope: PickScope = {
      action: what,
      template: CHOOSE_RELAY,
      noun: "sample line",
      texts: lineItems.map((item) => item.text),
      numbers: lineItems.map((item) => item.number),
      listing,
      items: lineItems,
    };
    if (!relay)
      requireTerminalOr(
        deps,
        what,
        CHOOSE_RELAY,
        [
          `${intro} Each line is numbered; the person may pick at most one line of a pair.`,
          ...listing,
        ],
        { pairs, items: lineItems },
      );
    else if (!decided) throw decisionRequired(what, CHOOSE_RELAY, listing);
    const entryFor = (
      pair: (typeof pairs)[number],
      choice: "a" | "b",
      confirmation: string,
      source: PersonSource,
      picked?: ContentPick,
    ): VoiceLogEntry => ({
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
      ...(picked ? { picked } : {}),
      confirmation,
      source,
      recorded_at: at,
    });
    const entries: VoiceLogEntry[] = [];
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      source = relayedSource(relay.from, relay.words);
      if (options.pickNone === true && pickText.length > 0)
        throw configError(
          "invalid_pick",
          "--pick-none means no line of any pair, so it cannot be given with --pick-text. Nothing was recorded.",
        );
      const picks = new Map<string, "a" | "b">();
      for (const supplied of pickText) {
        const { pair, side } = lines[
          pickByText(scope, "pick-text", supplied)
        ] as (typeof lines)[number];
        const before = picks.get(pair.id);
        if (before !== undefined && before !== side)
          throw configError(
            "invalid_pick",
            `--pick-text names both lines of pair "${pair.id}"; the person picks at most one line of a pair. Nothing was recorded.`,
          );
        picks.set(pair.id, side);
      }
      for (const pair of pairs) {
        const choice = picks.get(pair.id);
        if (choice !== undefined)
          entries.push(entryFor(pair, choice, relay.words, source, contentPick(pair[choice].text)));
      }
    } else {
      heading(deps.human, "Project setup: sample lines", [intro]);
      for (const [i, pair] of pairs.entries()) {
        deps.human.say(pairLines[i] as string);
        const answer = await deps.human.ask("Type a, b or neither. You can add why.");
        const choice = parseChoice(answer);
        if (choice === null)
          throw notReady(
            "choice_unclear",
            `"${answer}" is not a, b or neither. Nothing was recorded.`,
          );
        if (choice === "skip") continue;
        entries.push(entryFor(pair, choice, answer, HUMAN_SOURCE));
      }
      await confirm(
        deps.human,
        entries.length > 0
          ? entries.map((e) => `${e.origin.pair}: "${brief(e.words)}" [${e.direction}]`)
          : ["no line picked; these sample lines are set aside"],
        "choice_declined",
      );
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
      data: { recorded: entries, source, voice_update_proposals: proposals },
      text: [
        ...recorded(
          relay
            ? [
                `${entries.length} choice(s) in the voice log, ${sourceText(source)}: "${brief(relay.words, 200)}"`,
                ...entries.map((e) => `${e.origin.pair}: "${brief(e.words)}" [${e.direction}]`),
                ...(entries.length === 0
                  ? ["no line picked; these sample lines are set aside"]
                  : []),
              ]
            : [`${entries.length} choice(s) in the voice log`],
          ["bungo setup status"],
        ),
        ...proposalLines(proposals),
      ],
    };
  }

  if (action === "standard") {
    const what = "Choosing the project's scoring standard";
    const pickText = options.pickText ?? [];
    const barFlags =
      (options.keepText ?? []).length +
      (options.dropText ?? []).length +
      (options.editText ?? []).length;
    const relay = setupRelay(
      deps,
      options,
      what,
      pickText.length > 0 || options.pickNone === true || barFlags > 0,
      STANDARD_RELAY,
    );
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
    const intro = `${shown.length} scoring standards, proposed by an agent and reviewed independently. A standard says what copy is held to; it never replaces your own reading or your acceptance.`;
    // At a terminal, as before.
    const candidateLines = shown.map(
      (candidate, i) =>
        `${i + 1}) ${candidate.title}${candidate.recommended === true ? "   (recommended)" : ""}\n   why: ${candidate.reason}\n${candidate.bars.map(barLine).join("\n")}`,
    );
    // Without a terminal: each standard by its title, and each of its bars by its text.
    const barListing = (candidate: StandardCandidate, i: number): string[] =>
      candidate.bars.map((bar, j) =>
        listItem(
          `${i + 1}.${j + 1}`,
          bar.description,
          [
            `kind: ${bar.kind}`,
            `passes when: ${bar.pass}`,
            ...(bar.evidence_source !== undefined ? [`evidence from: ${bar.evidence_source}`] : []),
          ],
          "   ",
        ),
      );
    const standardItems = shown.map((candidate, i) => ({
      number: String(i + 1),
      text: candidate.title,
      id: candidate.id,
      recommended: candidate.recommended === true,
      bars: candidate.bars.map((bar, j) => ({
        number: `${i + 1}.${j + 1}`,
        text: bar.description,
        id: bar.id,
      })),
    }));
    const listing = shown.flatMap((candidate, i) => [
      listItem(String(i + 1), candidate.title, [
        ...(candidate.recommended === true ? ["recommended by the agent"] : []),
        `why: ${candidate.reason}`,
        "its bars, each named by its text:",
      ]),
      ...barListing(candidate, i),
    ]);
    if (!relay)
      requireTerminalOr(
        deps,
        what,
        STANDARD_RELAY,
        [
          `${intro} The person chooses one standard, or none, and says of each of its bars whether it stays, goes, or passes on their own criterion.`,
          ...listing,
        ],
        { candidates: shown, items: standardItems },
      );
    else if (pickText.length === 0 && options.pickNone !== true)
      throw decisionRequired(what, STANDARD_RELAY, listing);
    let choice: StandardCandidate | "none" | null;
    let answer: string;
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      source = relayedSource(relay.from, relay.words);
      answer = relay.words;
      if (options.pickNone === true && (pickText.length > 0 || barFlags > 0))
        throw configError(
          "invalid_pick",
          "--pick-none chooses no standard, so it cannot be given with --pick-text, and there are no bars to name. Nothing was recorded.",
        );
      if (pickText.length > 1)
        throw configError(
          "invalid_pick",
          "--pick-text names one standard, by its title as shown. Nothing was recorded.",
        );
      choice =
        options.pickNone === true
          ? "none"
          : (shown[
              pickByText(
                {
                  action: what,
                  template: STANDARD_RELAY,
                  noun: "standard",
                  texts: shown.map((c) => c.title),
                  numbers: standardItems.map((item) => item.number),
                  listing,
                  items: standardItems,
                },
                "pick-text",
                pickText[0] as string,
              )
            ] as StandardCandidate);
    } else {
      heading(deps.human, "Project setup: the scoring standard", [intro]);
      for (const line of candidateLines) deps.human.say(line);
      answer = await deps.human.ask(
        "Which one do you choose? Type its number, or none. You can add why.",
      );
      choice = parseStandardChoice(answer, shown);
      if (choice === null)
        throw notReady(
          "choice_unclear",
          `"${answer}" is not one of the numbers shown, or none. Nothing was recorded.`,
        );
    }
    if (choice === "none") {
      saveRun(project, proposal, "adopted", "a person chose none of the proposed standards", at);
      return {
        exit: 0,
        data: { recorded: null, source },
        text: [
          relay
            ? `Nothing was recorded; the person chose none of the proposed standards (${sourceText(source)}: "${brief(relay.words, 200)}"). The project's scoring standard is unchanged.`
            : "Nothing was recorded; the project's scoring standard is unchanged.",
          "For a new proposal: bungo setup assist standard",
        ],
      };
    }
    // Confirm or tweak: each bar stays, goes, or gets the person's own pass criterion.
    const bars: Bar[] = [];
    const tweaks: StandardTweak[] = [];
    let picked: StandardPick | undefined;
    if (relay) {
      const place = shown.indexOf(choice);
      const barScope: PickScope = {
        action: what,
        template: STANDARD_RELAY,
        noun: `bar of "${choice.title}"`,
        plural: `bars of "${choice.title}"`,
        texts: choice.bars.map((bar) => bar.description),
        numbers: choice.bars.map((_, j) => `${place + 1}.${j + 1}`),
        listing: [listItem(String(place + 1), choice.title, []), ...barListing(choice, place)],
        items: standardItems[place]?.bars ?? [],
      };
      // Every bar is named once: the standard recorded is only what the person was shown.
      const named = new Map<
        number,
        { change: "kept" | "dropped" } | { change: "pass_rewritten"; words: string }
      >();
      const name = (
        index: number,
        decision: { change: "kept" | "dropped" } | { change: "pass_rewritten"; words: string },
      ): void => {
        const before = named.get(index);
        if (before !== undefined && JSON.stringify(before) !== JSON.stringify(decision))
          throw configError(
            "invalid_pick",
            `Bar ${barScope.numbers[index]} of "${choice.title}" is named twice, as ${before.change} and as ${decision.change}. Name each bar once. Nothing was recorded.`,
          );
        named.set(index, decision);
      };
      for (const item of options.keepText ?? [])
        name(pickByText(barScope, "keep-text", item), { change: "kept" });
      for (const item of options.dropText ?? [])
        name(pickByText(barScope, "drop-text", item), { change: "dropped" });
      for (const item of options.editText ?? []) {
        const { index, words } = pickEditByText(
          barScope,
          "edit-text",
          item,
          "<bar text>=<their pass criterion>",
        );
        name(index, { change: "pass_rewritten", words });
      }
      const unnamed = choice.bars.flatMap((_, j) => (named.has(j) ? [] : [j]));
      if (unnamed.length > 0)
        throw configError(
          "bar_not_named",
          [
            `The person chose "${choice.title}"; the relay does not say what they decided about bar ${unnamed.map((j) => barScope.numbers[j]).join(", ")}. Name every bar of the standard once, by its text: --keep-text when it stays as shown, --drop-text when it goes, --edit-text "<bar text>=<their pass criterion>" when it passes on their own words. The standard recorded holds only what the person was shown. Its bars:`,
            ...barScope.listing,
            `The relayed form: ${STANDARD_RELAY}. Nothing was recorded.`,
          ].join("\n"),
          { items: barScope.items },
        );
      const pickedBars: StandardPick["bars"] = [];
      for (const [j, bar] of choice.bars.entries()) {
        const decision = named.get(j) as
          | { change: "kept" | "dropped" }
          | { change: "pass_rewritten"; words: string };
        pickedBars.push({ bar: bar.id, text: bar.description, change: decision.change });
        if (decision.change === "dropped")
          tweaks.push({ bar: bar.id, change: "dropped", verbatim: relay.words });
        else if (decision.change === "pass_rewritten") {
          bars.push({ ...bar, pass: decision.words });
          tweaks.push({ bar: bar.id, change: "pass_rewritten", verbatim: decision.words });
        } else bars.push(bar);
      }
      picked = { ...contentPick(choice.title), bars: pickedBars };
    } else {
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
    }
    if (bars.length === 0)
      throw notReady("standard_empty", "A standard needs at least one bar. Nothing was recorded.");
    if (!relay)
      await confirm(
        deps.human,
        [
          `"${choice.title}" with ${bars.length} bar(s) (${bars.map((b) => b.id).join(", ")}) is this project's scoring standard`,
        ],
        "standard_declined",
      );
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
        ...(picked ? { picked } : {}),
        confirmation: answer,
        source,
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
        ...recorded(
          [
            `the project's scoring standard in ${STANDARD_REL}: "${standard.title}", ${bars.length} bar(s)${relay ? `, ${sourceText(source)}: "${brief(relay.words, 200)}"` : ""}`,
            ...(relay
              ? tweaks.map(
                  (t) =>
                    `bar ${t.bar}: ${t.change === "dropped" ? "left out" : `passes when "${brief(t.verbatim)}"`}`,
                )
              : []),
          ],
          ["bungo draft --story <id>"],
        ),
        ...(before && standardDigest(before) !== standardDigest(standard)
          ? ["Work that was scored against the previous standard is now stale."]
          : []),
        "Passing it never publishes anything: your approval is still asked for before that.",
      ],
    };
  }

  if (action === "converge") {
    requireHost(deps.env, "Converging principles");
    const done = await converge(deps, project, "command");
    return {
      exit: done.exit,
      data: { principles_convergence: { state: done.state, ...done.data } },
      text: done.lines,
    };
  }

  if (action === "principles") {
    const what = "Confirming principle edits";
    const decided =
      (options.keepText ?? []).length > 0 ||
      (options.editText ?? []).length > 0 ||
      options.noEntries === true;
    const relay = setupRelay(deps, options, what, decided, PRINCIPLES_RELAY);
    const proposal = latestHeld(project, "principles");
    if (!proposal)
      throw notReady(
        "principles_missing",
        "No proposed principle edits are waiting. An agent can propose some from the person's words: `bungo setup converge`.",
      );
    const state = principlesReviewState(project, proposal);
    if (!state)
      throw notReady(
        "principles_not_reviewed",
        "The proposed principle edits have not passed an independent review, so they are not shown. Run `bungo setup converge`.",
      );
    const review = state.review;
    if (state.passed.length === 0 && state.repeated.length > 0)
      throw notReady(
        "principles_nothing_new",
        `The latest proposal only repeats what the person dropped before (${state.repeated.map((e) => e.id).join(", ")}), so there is nothing to ask them. Their words stay on record and go to the next proposal.`,
        { repeated: state.repeated.map((e) => e.id) },
      );
    if (state.edits.length === 0 ? review.verdict !== "pass" : state.passed.length === 0) {
      throw checkFailed(
        "principles_review_failed",
        `The independent review passed none of the proposed principle edits, so they are not shown:\n${review.findings.map((f) => `  - ${f.target ?? ""}: ${f.problem ?? ""}`).join("\n")}\nRun \`bungo setup converge\` for a new proposal.`,
        review.findings,
      );
    }
    const doc = frozenDoc(project, proposal);
    const given = principleTexts(project, proposal);
    if (!given)
      throw conflict(
        "principles_changed",
        "A principle skill changed since these edits were proposed. Run `bungo setup converge` for a new proposal.",
      );
    refuseGoneInputs(project, proposal);
    const contract = validatePrinciplesProposal(doc, {
      skills: given,
      entryIds: proposal.context.entries ?? [],
      points: proposal.context.points ?? [],
      declarations: proposal.context.declarations === true,
    });
    if (contract.length > 0)
      throw checkFailed("contract", `The proposal is not valid: ${contract.join("; ")}`);
    const words = wordsByRef(project, setup);
    const flagsOfRun = proposalConflicts(project, proposal, state);
    const conflictDecisions = loadConflictDecisions(project);
    // D-59: a declared conflict is discussed with the person before any keep
    // or drop. The list waits until every one has their decision.
    const open = flagsOfRun.filter((f) => f.discuss && !currentDecision(conflictDecisions, f.id));
    if (open.length > 0)
      throw notReady(
        "conflicts_undecided",
        [
          `The reviewed proposal declares ${open.length} conflict(s) with principles on record. Each goes to the person before any keep or drop; the list is not shown until each has their decision. Show them:`,
          ...open.flatMap((f) => conflictDiscussionLines(project, setup, f, words)),
          "Then record what the person decides, in their own words: bungo setup decide --flag <id prefix> " +
            RELAY_HINT,
        ].join("\n"),
        { conflicts: open },
      );
    const proposed = state.passed;
    const heldBack = state.failed;
    const groups = linkedGroups(state.edits).filter((g) =>
      g.some((id) => proposed.some((e) => e.id === id)),
    );
    const groupOf = (id: string): string[] => groups.find((g) => g.includes(id)) ?? [id];
    const flagsOf = (edit: PrincipleEdit): PrincipleConflictFlag[] =>
      flagsOfRun.filter((f) => f.edit_id === edit.id);
    // A conflicted or linked edit can only be kept or dropped: a reworded
    // text would be covered neither by the review nor by the decision.
    const locked = (edit: PrincipleEdit): boolean =>
      (edit.conflicts ?? []).length > 0 || groupOf(edit.id).length > 1;
    const restsOn = (edit: PrincipleEdit): string[] =>
      edit.because.map((ref) => words.get(ref)).filter((w): w is string => w !== undefined);
    const conflictText = (edit: PrincipleEdit): string[] =>
      flagsOf(edit).map((f) => {
        const decision = currentDecision(conflictDecisions, f.id);
        return f.discuss
          ? `${f.kind} ${f.skill}: "${f.quote}"; the person decided${decision ? ` (${sourceText(decision.source)})` : ""}: "${decision?.verbatim ?? ""}"`
          : `duplicates ${f.skill}: "${f.quote}" (noted; settled without discussion)`;
      });
    const intro = `${proposed.length} edit(s), proposed by an agent from what the person said and reviewed independently, edit by edit. Only what the person keeps changes anything.`;
    const reasons = heldBackFindings(state.edits, frozenDocOf(project, review.run_id));
    const reasonsOf = (id: string): string[] =>
      reasons.filter((f) => f.target === id).map((f) => f.problem);
    const heldLines = heldBack.map(
      (e) =>
        `held back by the review, not offered: ${e.id} (${principleEditText(e)}): ${reasonsOf(e.id).join("; ")}`,
    );
    for (const e of state.repeated)
      heldLines.push(
        `not offered again: ${e.id} (${principleEditText(e)}): the person dropped it before, and none of their words since asks for it`,
      );
    const droppedBefore = droppedEdits(loadPrinciplesUpdates(project));
    /** Said beside an edit that comes back because the person's own words ask for it now (D-107). */
    const backLines = (edit: PrincipleEdit): string[] =>
      droppedBefore.length > 0 && askedAgain(edit, (ref) => words.get(ref))
        ? [
            `the person dropped this before; it is back because they since said: "${brief(edit.asked_again ?? "", 200)}"`,
          ]
        : [];
    const editLines = proposed.map((edit) =>
      [
        `${edit.id}: ${edit.change} in ${edit.skill}${edit.recurs !== undefined ? ` (a ${edit.recurs} that came back)` : ""}${edit.scope !== undefined ? `; it claims to hold for: ${edit.scope}` : ""}`,
        ...(edit.find !== undefined ? [`  now:  ${edit.find}`] : []),
        ...(edit.text !== undefined ? [`  new:  ${edit.text}`] : []),
        ...conflictText(edit).map((line) => `  conflict: ${line}`),
        ...backLines(edit).map((line) => `  ${line}`),
        ...(groupOf(edit.id).length > 1
          ? [
              `  kept or dropped together with: ${groupOf(edit.id)
                .filter((id) => id !== edit.id)
                .join(", ")}`,
            ]
          : []),
        "  it rests on what you said:",
        ...restsOn(edit).map((w) => `    "${brief(w, 200)}"`),
        `  the agent's note: ${edit.note}`,
      ].join("\n"),
    );
    // Without a terminal each edit is named by its text: what it does, where, and the passage.
    const editItems = proposed.map((edit, i) => ({
      number: String(i + 1),
      text: principleEditText(edit),
      id: edit.id,
    }));
    const listing = proposed.map((edit, i) =>
      listItem(String(i + 1), editItems[i]?.text ?? "", [
        `id: ${edit.id}${edit.recurs !== undefined ? ` (a ${edit.recurs} that came back)` : ""}${edit.scope !== undefined ? `; it claims to hold for: ${edit.scope}` : ""}`,
        ...conflictText(edit).map((line) => `conflict: ${line}`),
        ...backLines(edit),
        ...(groupOf(edit.id).length > 1
          ? [
              `kept or dropped together with: ${groupOf(edit.id)
                .filter((id) => id !== edit.id)
                .join(", ")} (name all of them, or none)`,
            ]
          : []),
        ...(locked(edit) || edit.change === "remove"
          ? ["can only be kept or dropped, not reworded"]
          : []),
        "it rests on what the person said:",
        ...restsOn(edit).map((w) => `  "${brief(w, 200)}"`),
        `the agent's note: ${edit.note}`,
      ]),
    );
    if (!relay)
      requireTerminalOr(
        deps,
        what,
        PRINCIPLES_RELAY,
        [intro, ...listing, ...heldLines],
        {
          edits: proposed,
          items: editItems,
          held_back: heldBack.map((e) => e.id),
          ...(state.repeated.length > 0
            ? { not_offered_again: state.repeated.map((e) => e.id) }
            : {}),
        },
        options.listOnly === true,
      );
    else if (!decided) throw decisionRequired(what, PRINCIPLES_RELAY, [...listing, ...heldLines]);
    const answered: PrinciplesUpdate["edits"] = [];
    let source: PersonSource = HUMAN_SOURCE;
    const reworded = (edit: PrincipleEdit, wording: string): PrinciplesUpdate["edits"][number] => ({
      ...edit,
      text: wording,
      proposed_text: edit.text ?? "",
      edited: true,
      answer: "",
      confirmed: true,
      applied: false,
    });
    if (relay) {
      source = relayedSource(relay.from, relay.words);
      const kept = relayedSelection(
        {
          action: what,
          template: PRINCIPLES_RELAY,
          noun: "edit",
          texts: editItems.map((item) => item.text),
          numbers: editItems.map((item) => item.number),
          listing,
          items: editItems,
        },
        options,
        "<the edit's text>=<their wording>",
      );
      for (const [i, wording] of kept) {
        const edit = proposed[i] as PrincipleEdit;
        if (wording !== null && (locked(edit) || edit.change === "remove"))
          throw configError(
            "edit_locked",
            `Edit ${edit.id} ${edit.change === "remove" ? "removes a passage and has no text to reword" : "declares a conflict or is linked to another edit, so it can only be kept or dropped: a new wording would be covered neither by the review nor by the person's decision"}. Name it with --keep-text, or leave it out to drop it; for a third wording, the person's own words lead to a new proposal. Nothing was recorded.`,
          );
      }
      for (const group of groups) {
        const at = group
          .map((id) => proposed.findIndex((e) => e.id === id))
          .filter((i) => i !== -1);
        const named = at.filter((i) => kept.has(i));
        if (named.length > 0 && named.length < at.length)
          throw configError(
            "linked_edits_split",
            `Edits ${group.join(", ")} are kept or dropped together: one changes the passage the other's conflict names. Name all of them with --keep-text, or none. Nothing was recorded.`,
          );
      }
      for (const [i, edit] of proposed.entries()) {
        const wording = kept.get(i);
        answered.push(
          wording !== undefined && wording !== null
            ? {
                ...reworded(edit, wording),
                answer: relay.words,
                picked: contentPick(editItems[i]?.text ?? ""),
              }
            : {
                ...edit,
                answer: relay.words,
                confirmed: kept.has(i),
                applied: false,
                ...(kept.has(i) ? { picked: contentPick(editItems[i]?.text ?? "") } : {}),
              },
        );
      }
    } else {
      heading(deps.human, "Project setup: principle edits from your words", [intro, ...heldLines]);
      const done = new Map<string, PrinciplesUpdate["edits"][number]>();
      for (const [i, edit] of proposed.entries()) {
        if (done.has(edit.id)) continue;
        const group = groupOf(edit.id)
          .map((id) => proposed.find((e) => e.id === id))
          .filter((e): e is PrincipleEdit => e !== undefined);
        if (group.length > 1) {
          for (const member of group) deps.human.say(editLines[proposed.indexOf(member)] as string);
          const answer = await deps.human.ask(
            `Make these ${group.length} edits together (${group.map((e) => e.id).join(", ")})? [y] keep all  ·  [n] drop all`,
          );
          const yes = ["y", "yes"].includes(answer.trim().toLowerCase());
          for (const member of group)
            done.set(member.id, { ...member, answer, confirmed: yes, applied: false });
          continue;
        }
        deps.human.say(editLines[i] as string);
        const canEdit = !locked(edit) && edit.change !== "remove";
        const answer = await deps.human.ask(
          canEdit
            ? "Make this edit? [y] keep  ·  [e] edit (your own wording)  ·  [n] drop"
            : "Make this edit? [y] keep  ·  [n] drop",
        );
        const typed = answer.trim().toLowerCase();
        if (canEdit && (typed === "e" || typed === "edit")) {
          const wording = await deps.human.ask("Your wording for the new passage:");
          if (wording.trim() === "") {
            done.set(edit.id, { ...edit, answer, confirmed: false, applied: false });
            continue;
          }
          done.set(edit.id, {
            ...reworded(edit, wording.trim()),
            answer: `${answer}: ${wording.trim()}`,
          });
          continue;
        }
        done.set(edit.id, {
          ...edit,
          answer,
          confirmed: typed === "y" || typed === "yes",
          applied: false,
        });
      }
      for (const edit of proposed)
        answered.push(done.get(edit.id) as PrinciplesUpdate["edits"][number]);
    }
    const wanted = answered.filter((e) => e.confirmed);
    if (!relay)
      await confirm(
        deps.human,
        wanted.length > 0
          ? wanted.map(
              (e) =>
                `${e.id}: ${e.change} in ${e.skill}${e.edited === true ? ` (in your wording: "${brief(e.text ?? "", 200)}")` : ""}`,
            )
          : ["no edit; these proposals are set aside"],
        "principles_declined",
      );
    // The host writes a confirmed edit into the skill file when the skill
    // lives in this project. Skills kept elsewhere are read-only to bungo.
    const sources = loadSources(project);
    const lockable = lockedAsOnDisk(project, sources);
    for (const edit of wanted) {
      const skill = sources.skills[edit.skill];
      const root = skill ? sources.roots[skill.root] : undefined;
      if (!skill || !root || root.kind !== "in-repo") continue;
      const dir = path.join(rootDir(project, sources, skill.root), ...skill.path.split("/"));
      const files = skillMarkdown(project, sources, edit.skill).map((f) => f.path);
      const entryFile = skill.entry ?? "SKILL.md";
      const target =
        edit.change === "add"
          ? entryFile
          : files.find((rel) =>
              fs.readFileSync(path.join(dir, ...rel.split("/")), "utf8").includes(edit.find ?? ""),
            );
      if (target === undefined) continue;
      const full = path.join(dir, ...target.split("/"));
      const next = applyPrincipleEdit(fs.readFileSync(full, "utf8"), edit);
      if (next === null) continue;
      writeFileAtomic(full, next);
      edit.applied = true;
      edit.file = path.relative(project.root, full).split(path.sep).join("/");
    }
    // D-59: the update answers the words behind the edits the person was
    // shown and the words no edit named; words only held-back edits rest on
    // stay pending, and those edits go to the next proposal with the findings.
    const handed = proposal.context.entries ?? [];
    const shownRefs = new Set(proposed.flatMap((e) => e.because));
    const heldRefs = new Set(heldBack.flatMap((e) => e.because));
    const answeredRefs = handed.filter((ref) => shownRefs.has(ref) || !heldRefs.has(ref));
    const update: PrinciplesUpdate = {
      id: `principles-${deps.randomHex(8)}`,
      run_id: proposal.run_id,
      review_run_id: review.run_id,
      edits: answered,
      entries: answeredRefs,
      proposed_at: proposal.created_at,
      ...(heldBack.length > 0
        ? {
            held_back: heldBack.map((e) => ({ id: e.id, findings: reasonsOf(e.id) })),
          }
        : {}),
      source,
      recorded_at: at,
    };
    const file: PrinciplesUpdateFile = {
      schema: "bungo-principles-updates/v1",
      updates: [...loadPrinciplesUpdates(project), update],
    };
    writeJson(files.principlesUpdates, file);
    saveRun(project, proposal, "adopted", `${wanted.length} edit(s) confirmed by a person`, at);
    const applied = wanted.filter((e) => e.applied);
    const relocked = relockEdited(project, sources, lockable, [
      ...new Set(applied.map((e) => e.skill)),
    ]);
    const byHand = wanted.filter((e) => !e.applied);
    const stillPending = handed.filter((ref) => !answeredRefs.includes(ref));
    return {
      exit: 0,
      data: { update, locked: relocked.locked, not_locked: relocked.left },
      text: [
        ...recorded(
          [
            relay
              ? `${wanted.length} principle edit(s) the person confirmed (${wanted.map((e) => `${e.id}${e.edited === true ? " in their wording" : ""}`).join(", ") || "none"}), in ${SETUP_REL}/principles-updates.json, ${sourceText(source)}: "${brief(relay.words, 200)}"`
              : `${wanted.length} principle edit(s) you confirmed, in ${SETUP_REL}/principles-updates.json`,
            ...applied.map((e) => `${e.id} written into ${e.file}`),
            ...(relocked.locked.length > 0
              ? [
                  `the skills lock holds the new text of ${relocked.locked.join(", ")}: the next round is written with it`,
                ]
              : []),
          ],
          relocked.left.length > 0
            ? [
                `${relocked.left.join(", ")} differed from the lock before these edits, so bungo did not lock the rest of that change: review the skill files, then: bungo lock`,
              ]
            : ["bungo setup status"],
        ),
        ...byHand.map(
          (e) =>
            `Not written by bungo (the skill is kept outside this project, or the passage moved): ${e.id}, ${e.change} in ${e.skill}. Make it there by hand.`,
        ),
        stillPending.length > 0
          ? `The count of reactions towards the next principles update starts over from here, except for ${stillPending.length} of the person's words that only edits the review held back rest on: they stay pending, and the next proposal is given those edits with the findings.`
          : "The count of reactions towards the next principles update starts over from here.",
      ],
    };
  }

  if (action === "log") {
    const what = "Recording voice-log entries";
    const decided =
      (options.keepText ?? []).length > 0 ||
      (options.editText ?? []).length > 0 ||
      options.noEntries === true;
    const relay = setupRelay(deps, options, what, decided, LOG_RELAY);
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
    const proposed = (doc as { entries: VoiceLogProposal[] }).entries;
    const intro =
      "An agent proposes these voice-log entries from words you already said. Only what you confirm is recorded.";
    const proposalLine = (proposal: VoiceLogProposal): string | null => {
      const words = onRecord.get(proposal.source_ref);
      return words
        ? `You said (${words.ref}, ${sourceText(words.source)}):\n  ${words.text}\nProposed direction: ${proposal.direction}\nThe agent's note: ${proposal.note}`
        : null;
    };
    // Without a terminal each entry is named by its text: the proposed direction, then the words.
    const logItems = proposed.map((proposal, i) => {
      const words = onRecord.get(proposal.source_ref);
      return {
        number: String(i + 1),
        text: words ? `${proposal.direction}: ${words.text}` : null,
        source_ref: proposal.source_ref,
      };
    });
    const listing = proposed.map((proposal, i) => {
      const words = onRecord.get(proposal.source_ref);
      return words
        ? listItem(String(i + 1), logItems[i]?.text ?? "", [
            `the proposed direction, then words you said (${words.ref}, ${sourceText(words.source)})`,
            `the agent's note: ${proposal.note}`,
          ])
        : `${i + 1}) Skipped: the record ${proposal.source_ref} is no longer there; it cannot be filed.`;
    });
    if (!relay)
      requireTerminalOr(
        deps,
        what,
        LOG_RELAY,
        [`${intro} Each entry reads "<proposed direction>: <the words you said>".`, ...listing],
        { entries: proposed, items: logItems },
      );
    else if (!decided) throw decisionRequired(what, LOG_RELAY, listing);
    const entryFor = (
      proposal: VoiceLogProposal,
      words: PersonWords,
      direction: string,
      confirmation: string,
      source: PersonSource,
      picked?: ContentPick,
    ): VoiceLogEntry => ({
      id: `vl-${deps.randomHex(8)}`,
      kind: "feedback",
      direction,
      words: words.text,
      origin: { run_id: run.run_id, ref: words.ref },
      agent_note: proposal.note,
      ...(picked ? { picked } : {}),
      confirmation,
      source,
      recorded_at: at,
    });
    const entries: VoiceLogEntry[] = [];
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      source = relayedSource(relay.from, relay.words);
      const kept = relayedSelection(
        {
          action: what,
          template: LOG_RELAY,
          noun: "entry",
          plural: "entries",
          texts: logItems.map((item) => item.text),
          numbers: logItems.map((item) => item.number),
          listing,
          items: logItems,
        },
        options,
        "<the entry's text>=<the direction in their words>",
      );
      for (const [i, own] of [...kept.entries()].sort((a, b) => a[0] - b[0])) {
        const proposal = proposed[i] as VoiceLogProposal;
        const words = onRecord.get(proposal.source_ref) as PersonWords;
        entries.push(
          entryFor(
            proposal,
            words,
            own ?? proposal.direction,
            relay.words,
            source,
            contentPick(logItems[i]?.text ?? ""),
          ),
        );
      }
    } else {
      heading(deps.human, "Project setup: the voice log", [intro]);
      for (const proposal of proposed) {
        const words = onRecord.get(proposal.source_ref);
        if (!words) {
          deps.human.say(`Skipped: the record ${proposal.source_ref} is no longer there.`);
          continue;
        }
        deps.human.say(proposalLine(proposal) as string);
        const answer = await deps.human.ask(
          "File this in the voice log? [y] yes  ·  [n] no  ·  or `direction: <your words>` to file it under a different direction.",
        );
        const parsed = parseLogAnswer(answer, proposal.direction);
        if (!parsed.record) continue;
        entries.push(entryFor(proposal, words, parsed.direction, answer, HUMAN_SOURCE));
      }
      await confirm(
        deps.human,
        entries.length > 0
          ? entries.map((e) => `"${brief(e.words)}" [${e.direction}]`)
          : ["no entry; these proposals are set aside"],
        "log_declined",
      );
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
      data: { recorded: entries, source, voice_update_proposals: proposals },
      text: [
        ...recorded(
          relay
            ? [
                `${entries.length} voice-log entr${entries.length === 1 ? "y" : "ies"}, ${sourceText(source)}: "${brief(relay.words, 200)}"`,
                ...entries.map((e) => `"${brief(e.words)}" [${e.direction}]`),
              ]
            : [`${entries.length} voice-log entr${entries.length === 1 ? "y" : "ies"}`],
          ["bungo setup status"],
        ),
        ...proposalLines(proposals),
      ],
    };
  }

  if (action === "decide") {
    const supersede = options.supersede === true;
    const template = `bungo setup decide --flag <id prefix>${supersede ? " --supersede" : ""} ${RELAY_HINT}`;
    const relay = relayed(deps, options, "Recording a decision about a contradiction", template);
    if (!relay)
      requirePerson(deps.human, deps.env, "Recording a decision about a contradiction", template);
    if (options.flag === undefined)
      throw configError(
        "flag_required",
        "setup decide needs --flag <id prefix>. See `bungo setup status`.",
      );
    const prefix = options.flag;
    const sources = loadSources(project);
    // A flag is looked up in the voice check on record and in the person's
    // decisions, not only in the files as they are now: a sentence that was
    // reworded or removed leaves its flag, and its decision, on record (D-25).
    const statuses = contradictionStatus(project, sources, setup);
    // D-59: two more kinds of flag, each with its own record and decisions
    // file: a principle conflict a reviewed edit declared, and a finding of
    // the principles audit.
    const voiceHits =
      statuses.some((f) => f.id.startsWith(prefix)) ||
      setup.decisions.some((d) => d.flag_id.startsWith(prefix));
    const principleHits = principleFlagsMatching(project, prefix);
    if (principleHits.length > 0 && voiceHits)
      throw configError(
        "flag_not_found",
        `"${prefix}" names flags of more than one kind. Give more of the id. See \`bungo setup status\`.`,
      );
    if (principleHits.length > 0)
      return decidePrincipleFlag(deps, project, setup, principleHits, relay, options, at);
    if (!voiceHits && loadConflictRecord(project).flags.some((f) => f.id.startsWith(prefix)))
      throw configError(
        "flag_not_found",
        `"${prefix}" names a declared duplicate of a principle on record. A duplicate is settled without discussion and is never a question for the person; nothing was recorded. The person keeps or drops the edit itself: bungo setup principles`,
      );
    if (options.agree === true)
      throw configError(
        "agree_not_basis",
        "--agree is only for a finding of the principles audit that a principle rests on no words of the person's. Nothing was recorded.",
      );
    const undecided = statuses.filter((f) => !f.decided && f.id.startsWith(prefix));
    const live = undecided.filter((f) => f.live);
    const decidedHits = decisionStates(setup.decisions).filter(
      (d) => d.state === "current" && d.flag_id.startsWith(prefix),
    );
    let flag: Omit<VoiceCheckFlag, "problem" | "recommendation"> &
      Partial<Pick<VoiceCheckFlag, "problem" | "recommendation">> & { voice_skill: string };
    let earlier: DecisionState | undefined;
    let first: FlagStatus | undefined;
    if (!supersede) {
      // A live flag is preferred, as before, so a prefix that named one still does.
      const hits = live.length > 0 ? live : undecided;
      const hit = hits[0];
      if (hits.length === 1 && hit !== undefined) {
        first = hit;
        flag = { ...hit, voice_skill: (setup.voiceCheck as VoiceCheckRecord).voice.skill };
      } else if (hits.length === 0 && decidedHits.length === 1) {
        const old = decidedHits[0] as DecisionState;
        const short = old.flag_id.slice(0, 12);
        throw configError(
          "flag_decided",
          `Contradiction ${short} is already decided: decision ${old.id.slice(0, 12)}, ${sourceText(old.source)}, recorded ${stamp(old.recorded_at, deps.timeZone)}: "${brief(old.verbatim, 200)}". Nothing was recorded. If the person changed their mind, record their new words as a revision; the earlier decision stays on record as superseded:\n  bungo setup decide --flag ${short} --supersede ${RELAY_HINT}\n  (at a terminal: bungo setup decide --flag ${short} --supersede)`,
          {
            flag_id: old.flag_id,
            decision: old.id,
            command: `bungo setup decide --flag ${short} --supersede ${RELAY_HINT}`,
          },
        );
      } else
        throw configError(
          "flag_not_found",
          `"${prefix}" does not name exactly one undecided contradiction. See \`bungo setup status\`.`,
        );
    } else {
      const hit = decidedHits[0];
      if (decidedHits.length === 1 && hit !== undefined) {
        earlier = hit;
        const old = currentDecision(setup.decisions, hit.flag_id) as VoiceCheckDecision;
        const raised = setup.voiceCheck?.flags.find((f) => f.id === hit.flag_id);
        flag = {
          id: old.flag_id,
          voice_skill: old.voice_skill,
          voice_sentence: old.voice_sentence,
          other_skill: old.other_skill,
          other_sentence: old.other_sentence,
          ...(raised ? { problem: raised.problem, recommendation: raised.recommendation } : {}),
        };
      } else if (decidedHits.length === 0 && undecided.length === 1) {
        const short = (undecided[0] as FlagStatus).id.slice(0, 12);
        throw configError(
          "flag_not_decided",
          `Contradiction ${short} has no decision yet, so there is nothing to supersede. Nothing was recorded. Record the person's first decision without --supersede:\n  bungo setup decide --flag ${short} ${RELAY_HINT}`,
          { flag_id: (undecided[0] as FlagStatus).id },
        );
      } else
        throw configError(
          "flag_not_found",
          `"${prefix}" does not name exactly one decided contradiction to revise. See \`bungo setup status\`.`,
        );
    }
    let verbatim: string;
    let source: PersonSource = HUMAN_SOURCE;
    if (relay) {
      verbatim = relay.words;
      source = relayedSource(relay.from, relay.words);
    } else {
      heading(deps.human, "Project setup: a contradiction to decide", [
        `The voice and "${flag.other_skill}" disagree:\n  voice: ${flag.voice_sentence}\n  ${flag.other_skill}: ${flag.other_sentence}${flag.problem !== undefined ? `\nProblem: ${flag.problem}\nThe reviewer suggests: ${flag.recommendation ?? ""}` : ""}`,
        ...(earlier
          ? [
              `You decided before (${earlier.id.slice(0, 12)}, ${sourceText(earlier.source)}): "${brief(earlier.verbatim, 200)}". Your new decision supersedes it; it stays on record as superseded.`,
            ]
          : []),
      ]);
      verbatim = await deps.human.ask(
        "What do you decide? Answer in your own words: for example that both stay as they are, or which one gives way.",
      );
      if (verbatim.trim() === "")
        throw notReady("decision_empty", "No answer was typed. Nothing was recorded.");
      await confirm(
        deps.human,
        [`your decision about this pair of sentences: "${brief(verbatim, 200)}"`],
        "decision_declined",
      );
    }
    const decision: VoiceCheckDecision = {
      flag_id: flag.id,
      voice_skill: flag.voice_skill,
      voice_sentence: flag.voice_sentence,
      other_skill: flag.other_skill,
      other_sentence: flag.other_sentence,
      verbatim,
      source,
      recorded_at: at,
      ...(earlier ? { supersedes: earlier.id } : {}),
    };
    const file: VoiceCheckDecisionFile = {
      schema: "bungo-voice-check-decisions/v1",
      decisions: [...setup.decisions, decision],
    };
    writeJson(files.decisions, file);
    if (earlier) {
      const { voice_skill: _voiceSkill, ...decided } = flag;
      const id = decisionId(decision);
      return {
        exit: 0,
        data: { decided, source, decision: id, supersedes: earlier.id },
        text: recorded(
          [
            relay
              ? `the person's new decision ${id.slice(0, 12)} about this pair of sentences, ${sourceText(source)}: "${brief(verbatim, 200)}". It supersedes ${earlier.id.slice(0, 12)}, which stays on record as superseded`
              : `your new decision ${id.slice(0, 12)}. It supersedes ${earlier.id.slice(0, 12)}, which stays on record as superseded.`,
          ],
          ["bungo setup status"],
        ),
      };
    }
    return {
      exit: 0,
      data: { decided: first, source },
      text: recorded(
        [
          relay
            ? `the person's decision about this pair of sentences, which will not be flagged again unless the wording of either one changes, ${sourceText(source)}: "${brief(verbatim, 200)}"`
            : "your decision. This pair of sentences will not be flagged again unless the wording of either one changes.",
        ],
        ["bungo setup status"],
      ),
    };
  }

  throw configError(
    "unknown_action",
    `Unknown setup action "${action}". Use ${SETUP_ACTIONS.join(", ")}.`,
  );
}

// ---------------------------------------------------------------------------
// Stories: what a piece is about and what it is written from
// ---------------------------------------------------------------------------

const MAX_MATERIAL_BYTES = 5 * 1024 * 1024;
const DEFAULT_MATERIAL_KIND = "material";

function safeFileName(file: string): string {
  const base = path
    .basename(file)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+/, "");
  return base === "" ? "material" : base;
}

interface MaterialSource {
  abs: string;
  sha256: string;
  bytes: number;
}

function readMaterial(abs: string, shown: string): MaterialSource {
  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(abs);
  } catch {
    throw configError("material_missing", `Material "${shown}" was not found.`);
  }
  if (!stat.isFile())
    throw configError("material_not_a_file", `Material "${shown}" is not a regular file.`);
  if (stat.size > MAX_MATERIAL_BYTES)
    throw configError(
      "material_too_large",
      `Material "${shown}" is larger than ${MAX_MATERIAL_BYTES} bytes.`,
    );
  return { abs, sha256: hashFile(abs), bytes: stat.size };
}

function uniqueName(name: string, taken: Set<string>): string {
  let out = name;
  for (let i = 2; taken.has(out); i++) out = `${i}-${name}`;
  taken.add(out);
  return out;
}

/** How a path a person gave is remembered: inside the project as it is, else by its file name only. */
function shownPath(project: Project, abs: string): string {
  const rel = path.relative(project.root, abs);
  return rel.startsWith("..") || path.isAbsolute(rel)
    ? path.basename(abs)
    : rel.split(path.sep).join("/");
}

/**
 * Copy files into the story's evidence and return their entries. A file that
 * is already attached, byte for byte, is not attached twice.
 */
function attachMaterial(
  project: Project,
  story: Story,
  files: readonly { abs: string; shown: string; kind: string }[],
  at: string,
): StoryMaterial[] {
  const have = story.material ?? [];
  const taken = new Set(have.map((m) => m.name));
  const added: StoryMaterial[] = [];
  // Every file is read and the kinds checked before anything is copied, so a
  // refusal leaves nothing behind.
  const sources = files.map((file) => {
    if (file.kind === FETCHED_KIND)
      throw configError(
        "material_kind_reserved",
        `The kind "${FETCHED_KIND}" is for what bungo's own fill step fetched from the original sources. Use another word for a file you attach.`,
      );
    return readMaterial(file.abs, file.shown);
  });
  checkDraftKinds(story.id, have, files, sources);
  checkOwnKinds(story.id, have, files, sources);
  for (const [i, file] of files.entries()) {
    const source = sources[i] as MaterialSource;
    if ([...have, ...added].some((m) => m.sha256 === source.sha256)) continue;
    const name = safeFileName(file.abs);
    const rel = `${materialRel(story.id)}/${source.sha256.slice(0, 12)}-${name}`;
    const copy = path.join(project.root, ...rel.split("/"));
    ensureDir(path.dirname(copy));
    fs.copyFileSync(source.abs, copy);
    if (hashFile(copy) !== source.sha256)
      throw conflict("material_changed", `Material "${file.shown}" changed while it was copied.`);
    added.push({
      name: uniqueName(name, taken),
      kind: file.kind,
      sha256: source.sha256,
      bytes: source.bytes,
      path: rel,
      from: shownPath(project, source.abs),
      added_at: at,
    });
  }
  return added;
}

/**
 * Refuse files whose kinds would give a story two base drafts, or a base
 * draft and a prior draft (D-24). A file already attached byte for byte under
 * the other of the two kinds is refused too: attaching it again would leave
 * its old kind in place without a word.
 */
function checkDraftKinds(
  storyId: string,
  have: readonly StoryMaterial[],
  files: readonly { shown: string; kind: string }[],
  sources: readonly MaterialSource[],
): void {
  const after: { name: string; kind: string }[] = have.map((m) => ({ name: m.name, kind: m.kind }));
  const seen = new Set(have.map((m) => m.sha256));
  for (const [i, file] of files.entries()) {
    const sha = sources[i]?.sha256 ?? "";
    const same = have.find((m) => m.sha256 === sha);
    if (same && isDraftKind(file.kind) && same.kind !== file.kind)
      throw draftKindError(storyId, {
        code: "draft_kinds_mixed",
        base: [file.kind === BASE_DRAFT_KIND ? file.shown : same.name],
        prior: [file.kind === PRIOR_DRAFT_KIND ? file.shown : same.name],
      });
    if (seen.has(sha)) continue;
    seen.add(sha);
    after.push({ name: file.shown, kind: file.kind });
  }
  const problem = draftKindProblem(after);
  if (problem) throw draftKindError(storyId, problem);
}

/**
 * Refuse a file already attached byte for byte under another kind, when
 * either kind says whose words it is (D-60): `verbatim` (the person's own
 * text) or `direction`. Attaching it again would keep its old kind without
 * a word, and a stance in it would still be a gap.
 */
function checkOwnKinds(
  storyId: string,
  have: readonly StoryMaterial[],
  files: readonly { shown: string; kind: string }[],
  sources: readonly MaterialSource[],
): void {
  const own = (kind: string): boolean => kind === VERBATIM_KIND || kind === DIRECTION_KIND;
  for (const [i, file] of files.entries()) {
    const same = have.find((m) => m.sha256 === sources[i]?.sha256);
    if (!same || same.kind === file.kind || (!own(file.kind) && !own(same.kind))) continue;
    throw configError(
      "material_kind_differs",
      [
        `"${file.shown}" is already attached to story ${storyId}, byte for byte, as "${same.name}" of the kind ${same.kind}. Nothing was attached, and its kind was not changed.`,
        `The kind says whose words a file is: ${VERBATIM_KIND} is the person's own text, and their stance in it is kept as theirs; in a file of another kind it is a claim that needs a source.`,
        `To attach it as ${file.kind}, take the old one out first: bungo story remove-material --story ${storyId} "${same.name}", then bungo story add-material --story ${storyId} <path> --kind ${file.kind}`,
      ].join("\n"),
      { name: same.name, kind: same.kind, asked: file.kind },
    );
  }
}

/** The refusal for draft kinds that cannot stand together, exit 2. */
function draftKindError(
  storyId: string,
  problem: NonNullable<ReturnType<typeof draftKindProblem>>,
): BungoError {
  const quoted = (names: readonly string[]): string => names.map((n) => `"${n}"`).join(", ");
  const meaning = `A ${BASE_DRAFT_KIND} is the version of the piece to rewrite: the writer starts from it and keeps every passage the person did not ask to change. A ${PRIOR_DRAFT_KIND} is an earlier version the writer must not copy.`;
  if (problem.code === "base_draft_twice")
    return configError(
      "base_draft_twice",
      [
        `Story ${storyId} can have one ${BASE_DRAFT_KIND}, and this would give it ${problem.base.length}: ${quoted(problem.base)}. Nothing was attached.`,
        meaning,
        `Ask the person which version to rewrite. To replace the base draft: bungo story remove-material --story ${storyId} <name>, then bungo story add-material --story ${storyId} <path> --kind ${BASE_DRAFT_KIND}. An earlier version that is not the base can go in as --kind ${PRIOR_DRAFT_KIND} only once no ${BASE_DRAFT_KIND} is attached.`,
      ].join("\n"),
      problem,
    );
  return configError(
    "draft_kinds_mixed",
    [
      `Story ${storyId} cannot have a ${BASE_DRAFT_KIND} (${quoted(problem.base)}) and a ${PRIOR_DRAFT_KIND} (${quoted(problem.prior)}) at once. Nothing was attached.`,
      `They mean opposite things. ${meaning}`,
      `Ask the person which one they mean. Take the other out first: bungo story remove-material --story ${storyId} <name>, then attach the file with the kind they chose: bungo story add-material --story ${storyId} <path> --kind ${BASE_DRAFT_KIND}|${PRIOR_DRAFT_KIND}`,
    ].join("\n"),
    problem,
  );
}

interface ResolvedMaterial {
  name: string;
  kind: string;
  sha256: string;
  bytes: number;
  /** The file a packet copies from. */
  file: string;
  /** Where the host's copy is, relative to the project root. */
  rel: string;
  from: string;
  /** For material the fill step of a draft round fetched: that round. */
  fetched_round?: number;
  /** For direction recorded with `bungo direction`: who decided it, in a few words (D-58). */
  decided_by?: string;
}

/**
 * Everything a story is written from: what was attached to it, and the files
 * its own layer names. Layer files are copied into the story's evidence here
 * (unless `write` is false), so a packet always reads the host's copy and the
 * bytes a round was written from stay on record.
 */
function resolveMaterial(
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  write: boolean,
): ResolvedMaterial[] {
  const out: ResolvedMaterial[] = [];
  const taken = new Set<string>();
  for (const item of story.material ?? []) {
    const file = path.join(project.root, ...item.path.split("/"));
    if (!exists(file) || hashFile(file) !== item.sha256) {
      throw conflict(
        "material_changed",
        `The host's copy of material "${item.name}" (${item.path}) is missing or no longer matches its recorded digest. Attach it again: bungo story add-material --story ${story.id} <path>`,
      );
    }
    out.push({
      name: uniqueName(item.name, taken),
      kind: item.kind,
      sha256: item.sha256,
      bytes: item.bytes,
      file,
      rel: item.path,
      from: item.from,
      ...(item.fetched ? { fetched_round: item.fetched.round } : {}),
      ...(item.decided_by ? { decided_by: deciderText(item.decided_by) } : {}),
    });
  }
  for (const ref of storyBrief(layers).material) {
    const source = readMaterial(path.resolve(project.root, ref.path), ref.path);
    if (out.some((m) => m.sha256 === source.sha256)) continue;
    const name = safeFileName(ref.path);
    const rel = `${materialRel(story.id)}/${source.sha256.slice(0, 12)}-${name}`;
    const copy = path.join(project.root, ...rel.split("/"));
    // A copy that is there but is not these bytes (a broken earlier copy, an
    // edit) is replaced; the packet's digest is always the digest of what it carries.
    if (write && (!exists(copy) || hashFile(copy) !== source.sha256)) {
      ensureDir(path.dirname(copy));
      fs.copyFileSync(source.abs, copy);
      if (hashFile(copy) !== source.sha256)
        throw conflict("material_changed", `Material "${ref.path}" changed while it was copied.`);
    }
    out.push({
      name: uniqueName(name, taken),
      kind: ref.kind ?? DEFAULT_MATERIAL_KIND,
      sha256: source.sha256,
      bytes: source.bytes,
      file: write ? copy : source.abs,
      rel,
      from: ref.path,
    });
  }
  // What a person attached comes first, then what the fill steps fetched, in
  // the order of their rounds: the order a round sees is the same when it is
  // run again after its own fetch was attached.
  return [
    ...out.filter((m) => m.fetched_round === undefined),
    ...out.filter((m) => m.fetched_round !== undefined),
  ];
}

function sizeText(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} kB`;
}

export interface StoryOptions {
  story: string;
  topic?: string;
  /** Paths as the person typed them, relative to where the command runs. */
  material: string[];
  /** A free word for what the material is. */
  kind?: string;
  brand?: string;
  series?: string;
}

function newStory(options: StoryOptions): Story {
  return {
    schema: "bungo-story/v1",
    id: checkId("story", options.story),
    ...(options.brand !== undefined ? { brand: checkId("brand", options.brand) } : {}),
    ...(options.series !== undefined ? { series: checkId("series", options.series) } : {}),
    status: "active",
    ...(options.topic !== undefined && options.topic.trim() !== ""
      ? { topic: options.topic.trim() }
      : {}),
    revision: 1,
    records: [],
  };
}

/** Create a story file, attach its material, and return it. Refuses to replace a story. */
function createStory(deps: Deps, project: Project, options: StoryOptions): Story {
  const file = storyFile(project, options.story);
  if (exists(file))
    throw conflict(
      "story_exists",
      `Story "${options.story}" already exists in ${LEDGER_DIR}/stories/. Nothing was changed.`,
    );
  const story = newStory(options);
  if (story.brand !== undefined) requireBrandLayer(project, story.brand);
  if (story.series !== undefined) requireSeriesLayer(project, story.series);
  const material = attachMaterial(
    project,
    story,
    options.material.map((given) => ({
      abs: path.resolve(deps.cwd, given),
      shown: given,
      kind: options.kind ?? DEFAULT_MATERIAL_KIND,
    })),
    deps.now().toISOString(),
  );
  const complete: Story = { ...story, ...(material.length > 0 ? { material } : {}) };
  writeJson(file, complete);
  return complete;
}

function storyLines(story: Story, topic: string | null): string[] {
  return [
    ...(story.brand !== undefined ? [`  brand: ${story.brand}`] : []),
    `  topic: ${topic ?? "none yet"}`,
    ...(story.material ?? []).map((m) => `  material: ${materialLine(m)}`),
    ...((story.material ?? []).length === 0 ? ["  material: none attached"] : []),
  ];
}

export const STORY_ACTIONS = [
  "add",
  "add-material",
  "remove-material",
  "topic",
  "brand",
  "show",
  // Routed to cmdStoryLimits by the CLI; named here so the list is whole.
  "limits",
] as const;

/** How one material entry is shown in a line. */
function materialLine(m: {
  name: string;
  kind: string;
  bytes: number;
  sha256: string;
  /** Who decided a direction: the record's, or already in words (a resolved material's). */
  decided_by?: DirectionDecider | string;
}): string {
  const decider =
    m.decided_by === undefined
      ? ""
      : `: ${typeof m.decided_by === "string" ? m.decided_by : deciderText(m.decided_by)}`;
  return `${m.name} (${m.kind}, ${sizeText(m.bytes)}, sha256 ${m.sha256.slice(0, 12)})${draftKindNote(m.kind)}${decider}`;
}

/** What a material line adds for the two kinds that are a version of the piece itself. */
function draftKindNote(kind: string): string {
  if (kind === PRIOR_DRAFT_KIND)
    return ": an earlier draft of this piece; the writer is told not to copy it and the brief does not cite it";
  if (kind === BASE_DRAFT_KIND)
    return ": the base draft of this piece; the writer starts from it, keeps every passage the person did not ask to change and lists what it removed or rewrote, and the brief does not cite it";
  return "";
}

/**
 * A warning for each attached file that looks like a draft of the piece (its
 * name or its kind holds the word "draft", see looksLikeDraft) and is not attached
 * as one. Nothing is refused: the person knows what the file is.
 */
function draftLikeWarnings(storyId: string, added: readonly StoryMaterial[]): string[] {
  return added
    .filter((m) => !isDraftKind(m.kind) && (looksLikeDraft(m.name) || looksLikeDraft(m.kind)))
    .map(
      (m) =>
        `"${m.name}" (kind ${m.kind}) looks like a draft of this piece. If it is one, ask the person which it is, and attach it as that: --kind ${PRIOR_DRAFT_KIND} for an earlier version the writer must not copy, or --kind ${BASE_DRAFT_KIND} for the version to rewrite, which the writer starts from and keeps what the person did not ask to change. Either way the brief does not cite it as evidence: bungo story remove-material --story ${storyId} ${m.name}, then bungo story add-material --story ${storyId} <path> --kind ${PRIOR_DRAFT_KIND}|${BASE_DRAFT_KIND}`,
    );
}

/** The material taken out of a story so far, newest last. */
function removals(story: Story): MaterialRemovalRecord[] {
  return story.records.filter((r): r is MaterialRemovalRecord => r.type === "material-removal");
}

const DIGEST_PREFIX = /^[0-9a-f]{4,64}$/;

/** Which entries a reference names: the one with that name, or every one whose sha256 starts with it. */
function materialMatches<T extends { name: string; sha256: string }>(
  items: readonly T[],
  ref: string,
): T[] {
  const byName = items.filter((m) => m.name === ref);
  if (byName.length > 0) return byName;
  const hex = ref.toLowerCase();
  return DIGEST_PREFIX.test(hex) ? items.filter((m) => m.sha256.startsWith(hex)) : [];
}

/**
 * `bungo story remove-material`: take material out of a story. A new
 * revision; the removed entries are kept in a `material-removal` record, the
 * host's copies stay in the evidence, and draft records that cite them keep
 * citing them. Nothing a person said is recorded, so it needs no terminal and
 * no relay; it refuses from a run's shell like every story change.
 */
function removeMaterial(
  deps: Deps,
  project: Project,
  id: string,
  refs: readonly string[],
): CommandResult {
  if (refs.length === 0)
    throw configError(
      "material_required",
      "story remove-material needs the name or sha256 of each file to take out: bungo story remove-material --story <id> <name|sha256>...",
    );
  const ctx = loadContext(project, id);
  const story = ctx.story;
  const current = story.material ?? [];
  const listed = current.map((m) => `${m.name} (sha256 ${m.sha256.slice(0, 12)})`).join(", ");
  const taking: StoryMaterial[] = [];
  const already: { ref: string; name: string; sha256: string; record: string; revision: number }[] =
    [];
  for (const ref of refs) {
    const hits = materialMatches(current, ref.trim());
    if (hits.length > 1)
      throw configError(
        "ambiguous_material",
        `"${ref}" names more than one file of story ${id}: ${hits.map((m) => `${m.name} (sha256 ${m.sha256.slice(0, 12)})`).join(", ")}. Give its name or more of its sha256. Nothing was changed.`,
        { ref, matches: hits.map((m) => ({ name: m.name, sha256: m.sha256 })) },
      );
    const hit = hits[0];
    if (hit) {
      if (!taking.includes(hit)) taking.push(hit);
      continue;
    }
    const gone = removals(story)
      .flatMap((record) => record.removed.map((m) => ({ record, m })))
      .filter(({ m }) => materialMatches([m], ref.trim()).length > 0);
    const last = gone[gone.length - 1];
    if (last) {
      already.push({
        ref,
        name: last.m.name,
        sha256: last.m.sha256,
        record: last.record.id,
        revision: last.record.revision,
      });
      continue;
    }
    const fromLayer = storyBrief(ctx.layers).material.find(
      (item) => safeFileName(item.path) === ref.trim() || item.path === ref.trim(),
    );
    if (fromLayer)
      throw configError(
        "material_from_layer",
        `"${ref}" is named by the story's rules layer (${fromLayer.path}), not attached to the story. Take it out of that layer's "material"; bungo does not write story-rules/. Nothing was changed.`,
      );
    throw configError(
      "unknown_material",
      `Story ${id} has no material "${ref}". ${current.length > 0 ? `Its material: ${listed}.` : "It has none."} Give a name or a sha256 (or the start of one). Nothing was changed.`,
      { ref, material: current.map((m) => ({ name: m.name, sha256: m.sha256 })) },
    );
  }
  const alreadyLines = already.map(
    (a) =>
      `"${a.ref}": ${a.name} (sha256 ${a.sha256.slice(0, 12)}) was already taken out at revision ${a.revision} (${a.record}); nothing to do.`,
  );
  if (taking.length === 0) {
    return {
      exit: 0,
      data: {
        story: id,
        revision: story.revision,
        removed: [],
        already_removed: already,
        material: current,
      },
      text: [...alreadyLines, `Nothing changed: story ${id} stays at revision ${story.revision}.`],
    };
  }
  const names = new Set(taking.map((m) => m.name));
  const citedBy = story.records
    .filter((r): r is DraftRecord => r.type === "draft")
    .map((r) => ({
      draft: r.id,
      round: r.round,
      // A claim cites a file when its passage is quoted from it; one that
      // only looked in it and found nothing does not.
      claims: (r.material_check ?? [])
        .filter((c) => c.material !== undefined && names.has(c.material))
        .map((c) => c.id),
    }))
    .filter((r) => r.claims.length > 0);
  const record: MaterialRemovalRecord = {
    type: "material-removal",
    id: `material-removal-${deps.randomHex(8)}`,
    removed: taking,
    asked: refs.filter((ref) => !already.some((a) => a.ref === ref)),
    cited_by: citedBy,
    revision: story.revision + 1,
    recorded_at: deps.now().toISOString(),
  };
  const next = updateStory(project, id, story.revision, (now) => ({
    ...now,
    material: (now.material ?? []).filter((m) => !taking.includes(m) && !names.has(m.name)),
    records: [...now.records, record],
  }));
  return {
    exit: 0,
    data: {
      story: id,
      revision: next.revision,
      record: record.id,
      removed: taking,
      already_removed: already,
      cited_by: citedBy,
      material: next.material ?? [],
    },
    text: [
      `Took ${taking.length} file(s) out of story ${id}'s material (revision ${next.revision}, ${record.id}). Later rounds are not given them.`,
      ...taking.map((m) => `  - ${materialLine(m)}`),
      ...citedBy.map(
        (c) =>
          `  Round ${c.round} (${c.draft}) cites it in its material check (${c.claims.join(", ")}); that record keeps it, as history.`,
      ),
      `  The host's copies stay in ${materialRel(id)}/ for the record; the removed entries are kept in ${record.id}.`,
      ...alreadyLines,
      `Next: bungo story show --story ${id}  ·  bungo draft --story ${id}`,
    ],
  };
}

function requireBrandLayer(project: Project, brand: string): void {
  const rel = `${RULES_DIR}/layers/brand/${brand}.json`;
  if (!exists(path.join(project.root, rel)))
    throw configError("brand_layer_missing", `No layer for brand "${brand}". Write ${rel} first.`);
}

/**
 * A story's series is a rules layer (story-rules/layers/series/<id>.json),
 * like its brand: it must exist before a story names it, or every later
 * command on the story would fail to load its layers. It is not a series
 * bible (`bungo series`), which is a record on the story's ledger.
 */
function requireSeriesLayer(project: Project, series: string): void {
  const rel = `${RULES_DIR}/layers/series/${series}.json`;
  if (!exists(path.join(project.root, rel)))
    throw configError(
      "series_layer_missing",
      `No rules layer for series "${series}". story add --series names a rules layer: write ${rel} first ({"schema": "bungo-layer/v1", "layer": "series", "id": "${series}"}), or leave --series out. A series bible (one arc across episodes) is not a layer: draft it on the story with bungo series draft --story <id>. Nothing was created.`,
    );
}

/**
 * `bungo story <action>`: what a piece is about and what it is written from.
 *   add           a new story, with a topic and material when given
 *   add-material  attach files (an existing script, an outline, notes); the
 *                 host copies and hashes them into the story's evidence
 *   topic         say what the piece is about
 *   brand         attach an existing brand layer
 *   show          the story as bungo sees it
 */
export function cmdStory(
  deps: Deps,
  projectDir: string | undefined,
  action: string,
  options: StoryOptions,
): CommandResult {
  const project = openProject(projectDir ?? deps.cwd);
  const id = options.story;
  if (action === "show") {
    const ctx = loadContext(project, id);
    const material = resolveMaterial(project, ctx.story, ctx.layers, false);
    const loop = draftState(ctx.story, ctx.maxRounds);
    const removed = removals(ctx.story).flatMap((record) =>
      record.removed.map((m) => ({ m, record })),
    );
    const limits = ctx.story.records.filter((r): r is LimitsRecord => r.type === "limits");
    return {
      exit: 0,
      data: {
        story: id,
        revision: ctx.story.revision,
        ...(ctx.story.brand !== undefined ? { brand: ctx.story.brand } : {}),
        topic: ctx.topic,
        genre: packetGenre(ctx.genre),
        modules: ctx.modules.switches,
        material: material.map(({ file: _file, ...rest }) => rest),
        removed_material: removed.map(({ m, record }) => ({
          ...m,
          removed_by: record.id,
          removed_at: record.recorded_at,
          revision: record.revision,
        })),
        ...(limits.length > 0 ? { limits } : {}),
        draft: {
          rounds: loop.rounds.length,
          next: loop.next,
          ...leftOutNow(ctx.story, loop),
        },
      },
      text: [
        `Story ${id} (revision ${ctx.story.revision})`,
        ...(ctx.story.brand !== undefined ? [`  brand: ${ctx.story.brand}`] : []),
        `  topic: ${ctx.topic ?? "none yet"}`,
        `  genre: ${ctx.genre ? `${ctx.genre.id}${ctx.genre.kind !== undefined ? ` (kind: ${ctx.genre.kind})` : ""}` : "none named"}`,
        `  modules: ${moduleLine(ctx.modules)}`,
        ...(material.length === 0 ? ["  material: none"] : []),
        ...material.map((m) => `  material: ${materialLine(m)}`),
        ...removed.map(
          ({ m, record }) =>
            `  removed: ${m.name} (${m.kind}, sha256 ${m.sha256.slice(0, 12)}) at revision ${record.revision}, ${record.recorded_at.slice(0, 10)}`,
        ),
        ...limits.map(
          (record) =>
            `  limits: ${limitsText(record.set)} in ${record.layer} at revision ${record.revision}, ${record.recorded_at.slice(0, 10)}, ${record.decided_by.by === "person" ? "decided by the person" : `decided by ${record.decided_by.agent}, which the person left it to`}`,
        ),
        ...draftLoopLines(id, loop, ctx.maxRounds, ctx.story),
      ],
    };
  }
  requireHost(deps.env, "Changing a story");
  if (action === "remove-material") return removeMaterial(deps, project, id, options.material);
  if (action === "brand") {
    if (options.brand === undefined)
      throw configError("brand_required", "story brand needs --brand <id>.");
    const brand = checkId("brand", options.brand);
    const story = loadStory(project, id);
    requireBrandLayer(project, brand);
    const next = updateStory(project, id, story.revision, (current) => ({ ...current, brand }));
    return {
      exit: 0,
      data: { story: id, revision: next.revision, brand },
      text: [`Story ${id} uses brand ${brand}.`, `Next: bungo story show --story ${id}`],
    };
  }
  if (action === "add") {
    const story = createStory(deps, project, options);
    return {
      exit: 0,
      data: {
        story: story.id,
        revision: story.revision,
        ...(story.brand !== undefined ? { brand: story.brand } : {}),
        topic: story.topic ?? null,
        material: story.material ?? [],
      },
      text: [
        `Created story ${story.id} in ${LEDGER_DIR}/stories/.`,
        ...storyLines(story, story.topic ?? null),
        ...draftLikeWarnings(story.id, story.material ?? []).map((w) => `Warning: ${w}`),
        `Next: bungo draft --story ${story.id}`,
      ],
    };
  }
  if (action === "add-material") {
    if (options.material.length === 0)
      throw configError(
        "material_required",
        "story add-material needs at least one file: bungo story add-material --story <id> <path>...",
      );
    const story = loadStory(project, id);
    const added = attachMaterial(
      project,
      story,
      options.material.map((given) => ({
        abs: path.resolve(deps.cwd, given),
        shown: given,
        kind: options.kind ?? DEFAULT_MATERIAL_KIND,
      })),
      deps.now().toISOString(),
    );
    const next =
      added.length > 0
        ? updateStory(project, id, story.revision, (current) => ({
            ...current,
            material: [...(current.material ?? []), ...added],
          }))
        : story;
    const warnings = draftLikeWarnings(id, added);
    return {
      exit: 0,
      data: {
        story: id,
        revision: next.revision,
        added,
        material: next.material ?? [],
        warnings,
      },
      text: [
        added.length > 0
          ? `Attached ${added.length} file(s) to story ${id}; the host's copies are in ${materialRel(id)}/.`
          : `Nothing new: these files are already attached to story ${id}, byte for byte.`,
        ...added.map((m) => `  ${materialLine(m)}`),
        ...warnings.map((w) => `Warning: ${w}`),
        `Next: bungo draft --story ${id}`,
      ],
    };
  }
  if (action === "topic") {
    const topic = options.topic?.trim() ?? "";
    if (topic === "")
      throw configError(
        "topic_required",
        'story topic needs the topic: bungo story topic --story <id> "<what the piece is about>"',
      );
    const story = loadStory(project, id);
    const next = updateStory(project, id, story.revision, (current) => ({ ...current, topic }));
    return {
      exit: 0,
      data: { story: id, revision: next.revision, topic },
      text: [`Story ${id} is about: ${topic}`, `Next: bungo draft --story ${id}`],
    };
  }
  throw configError(
    "unknown_action",
    `Unknown story action "${action}". Use ${STORY_ACTIONS.join(", ")}.`,
  );
}

// ---------------------------------------------------------------------------
// init: a project to start from
// ---------------------------------------------------------------------------

export interface InitOptions {
  story?: string;
  brand?: string;
  topic?: string;
  material: string[];
  kind?: string;
  /** A genre to declare and choose, with its kind when given. */
  genre?: string;
  genreKind?: string;
  /** The project's round cap, when the person already knows it. bungo fills in no number. */
  maxRounds?: number;
}

const FIRST_STORY = "first-story";
/** The roles a draft round always needs a route for. */
const DRAFT_ROUTES = ["copy.writer", "copy.reviewer"] as const;

const SHARED_REL = `${RULES_DIR}/layers/shared.json`;

/**
 * What a first round needs, each said once: `bungo init` prints these as its
 * steps, and `bungo next` and `bungo setup goal` name those still missing in
 * the same words and the same order (D-102). The goal is first: it is the one
 * thing only the person can give, and the one a command records.
 */
const ROUND_NEEDS = {
  goal: (): string =>
    `Say who this project writes for: ${SETUP_GOAL_COMMAND} at a terminal, or relay the person's exact words: ${SETUP_GOAL_RELAY}`,
  routes: (keys: readonly string[], where = SHARED_REL): string => {
    const count =
      keys.length === 1 ? "route" : keys.length === 2 ? "two routes" : `${keys.length} routes`;
    const named = keys.map((key) => `"${key}"`);
    const list =
      named.length > 2
        ? `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`
        : named.join(" and ");
    return `Fill in the ${count} in ${where} (${list}): kind is the agent CLI, then its model and effort. bungo names no model.`;
  },
  cap: (): string =>
    `Add "review_loop": {"max_rounds": <n>} to ${SHARED_REL}: how many rounds are written before bungo asks you to accept or raise it. bungo has no number of its own.`,
  topic: (storyId: string): string =>
    `Say what the piece is about, or attach what it is written from: bungo story topic --story ${storyId} "<topic>"  ·  bungo story add-material --story ${storyId} <path>...`,
};

/** One thing a round still needs before `bungo draft` writes it. */
export interface DraftBlocker {
  id: "goal" | "routes" | "round_cap" | "fill_cap" | "topic" | "other";
  /** The code `bungo draft` refuses with while this is missing. */
  code: string;
  /** What to do about it, in the words `bungo init` prints for a new project. */
  message: string;
  /** The command that gives it, where one does. A route and a cap are written into a rules layer. */
  command?: string;
  /** The goal: the command that records this piece's own instead of the project's. */
  alternative?: string;
  /** The routes: the keys that have none. */
  routes?: string[];
}

/**
 * Everything `bungo draft` would refuse this story's next round for, in the
 * order a project is filled in: the goal, the routes, the round cap, the
 * topic or material. With none of those missing, the round is assembled as
 * `draft --dry-run` assembles it, and what that refuses for is the one
 * blocker (a lock that drifted, an agent bungo has no adapter for). Reads
 * only; a project that cannot be read at all is one blocker too.
 */
function draftBlockers(project: Project, story: Story): DraftBlocker[] {
  const other = (error: unknown): DraftBlocker[] => {
    if (!(error instanceof BungoError)) throw error;
    return [{ id: "other", code: error.code, message: error.message }];
  };
  const out: DraftBlocker[] = [];
  try {
    const layers = loadLayers(project, story);
    const locked = lockedInfo(loadLock(project));
    const modules = resolveModules(layers, resolveGenre(layers));
    if (goalOrNone(story, project) === null)
      out.push({
        id: "goal",
        code: "goal_missing",
        message: ROUND_NEEDS.goal(),
        command: SETUP_GOAL_COMMAND,
        alternative: `bungo goal --story ${story.id}`,
      });
    const missing: string[] = [];
    let elsewhere = false;
    for (const def of draftPlan(modules.switches)) {
      const composition = composeRules(layers, def.stage, def.role, locked);
      if (composition.route) continue;
      const key = `${composition.stage}.${composition.role}`;
      if (!missing.includes(key)) missing.push(key);
      if (
        composition.route_placeholder !== undefined &&
        !composition.route_placeholder.endsWith("in shared:shared")
      )
        elsewhere = true;
    }
    if (missing.length > 0) {
      // In the order init names them, then any other.
      const order = (key: string): number => {
        const at = (DRAFT_ROUTES as readonly string[]).indexOf(key);
        return at === -1 ? DRAFT_ROUTES.length : at;
      };
      const routes = [...missing].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
      out.push({
        id: "routes",
        code: "route_not_filled",
        message: ROUND_NEEDS.routes(routes, elsewhere ? `${RULES_DIR}/layers/` : SHARED_REL),
        routes,
      });
    }
    if (!reviewLoopCap(layers))
      out.push({ id: "round_cap", code: "no_round_cap", message: ROUND_NEEDS.cap() });
    if (modules.switches.fill && !fillCaps(layers))
      out.push({ id: "fill_cap", code: "no_fill_cap", message: NO_FILL_CAP });
    const brief = storyBrief(layers);
    if (
      (brief.topic ?? story.topic ?? null) === null &&
      (story.material ?? []).length === 0 &&
      brief.material.length === 0
    )
      out.push({
        id: "topic",
        code: "nothing_to_write_from",
        message: ROUND_NEEDS.topic(story.id),
        command: `bungo story topic --story ${story.id} "<topic>"`,
      });
  } catch (error) {
    return other(error);
  }
  if (out.length > 0) return out;
  try {
    assembleDraft(project, story.id, false);
  } catch (error) {
    return other(error);
  }
  return [];
}

/** The skills lock as `bungo lock` writes it now, from the skills on disk. */
function lockNow(project: Project, sources: SkillSources): ReturnType<typeof buildLock> {
  return buildLock(observeSkills(project, sources, undefined, true), {
    policy: lockPolicy(sources),
    nameAliases: sources.name_aliases ?? {},
    digestOf: externalDigest(project, sources),
  });
}

function writeNew(project: string, rel: string, value: unknown, created: string[]): void {
  const file = path.join(project, ...rel.split("/"));
  if (exists(file)) return;
  if (typeof value === "string") writeFileAtomic(file, value);
  else writeJson(file, value);
  created.push(rel);
}

/**
 * `bungo init`: lay out a project and a first story. Routing is written as
 * placeholders the person fills in: bungo names no model. No goal, voice or
 * standard is written either; those are a person's.
 */
export async function cmdInit(
  deps: Deps,
  projectDir: string | undefined,
  options: InitOptions,
): Promise<CommandResult> {
  requireHost(deps.env, "Setting up a project");
  const root = path.resolve(projectDir ?? deps.cwd);
  const storyId = checkId("story", options.story ?? FIRST_STORY);
  const brand = options.brand !== undefined ? checkId("brand", options.brand) : undefined;
  if (
    options.maxRounds !== undefined &&
    (!Number.isInteger(options.maxRounds) || options.maxRounds < 1)
  )
    throw configError("invalid_max_rounds", "--max-rounds takes a whole number of at least 1.");
  if (options.genre !== undefined && !/^[a-z0-9][a-z0-9-]*$/.test(options.genre))
    throw configError("invalid_genre", 'A genre id uses lowercase letters, digits and "-".');
  // Everything that can be refused is checked before anything is written.
  for (const given of options.material) readMaterial(path.resolve(deps.cwd, given), given);
  if (options.genreKind !== undefined && options.genre === undefined)
    throw configError("genre_required", "--genre-kind describes a genre; give --genre <id> too.");
  const created: string[] = [];
  const fresh = !exists(path.join(root, RULES_DIR));
  if (!fresh && (options.genre !== undefined || options.maxRounds !== undefined)) {
    throw configError(
      "project_exists",
      `--genre and --max-rounds lay out a new project. This one exists already: set "genres", "genre" and "review_loop" in ${RULES_DIR}/layers/ yourself. Nothing was changed.`,
    );
  }
  if (fresh && path.dirname(root) !== root) {
    let outer: Project | null = null;
    try {
      outer = openProject(path.dirname(root));
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
    }
    if (outer)
      throw conflict(
        "nested_project",
        `This folder is inside a bungo project (${RULES_DIR}/ exists in a parent folder). Nothing was changed. To add a story to that project: bungo story add --story <id>`,
      );
  }
  if (!fresh && options.story === undefined) {
    throw conflict(
      "already_a_project",
      `${RULES_DIR}/ already exists here. Nothing was changed. To add a story: bungo init --story <id>, or bungo story add --story <id>.`,
    );
  }
  if (fresh) {
    const placeholder = { kind: "", model: "", effort: "" };
    writeNew(
      root,
      `${RULES_DIR}/layers/shared.json`,
      {
        schema: "bungo-layer/v1",
        layer: "shared",
        id: "shared",
        skills: { principles: [], style: [] },
        routing: Object.fromEntries(DRAFT_ROUTES.map((key) => [key, placeholder])),
        ...(options.maxRounds !== undefined
          ? { review_loop: { max_rounds: options.maxRounds } }
          : {}),
        modules: Object.fromEntries(MODULES.map((id) => [id, false])),
        ...(options.genre !== undefined
          ? {
              genres: {
                [options.genre]: {
                  ...(options.genreKind !== undefined && options.genreKind.trim() !== ""
                    ? { kind: options.genreKind.trim() }
                    : {}),
                  skills: { principles: [] },
                },
              },
              genre: options.genre,
            }
          : {}),
      },
      created,
    );
    writeNew(
      root,
      `${RULES_DIR}/skill-sources.json`,
      {
        schema: "bungo-skill-sources/v1",
        roots: { house: { kind: "in-repo", path: `${RULES_DIR}/skills` } },
        skills: {},
      },
      created,
    );
    if (brand !== undefined)
      writeNew(
        root,
        `${RULES_DIR}/layers/brand/${brand}.json`,
        { schema: "bungo-layer/v1", layer: "brand", id: brand },
        created,
      );
    for (const dir of [
      `${RULES_DIR}/skills`,
      `${RULES_DIR}/setup`,
      `${LEDGER_DIR}/stories`,
      ROADMAP_DIR,
    ])
      ensureDir(path.join(root, ...dir.split("/")));
    // The lock is there from the start, as `bungo lock` writes it for the
    // skills on disk: none yet (D-102). Later it is that command's alone.
    const laidOut = openProject(root);
    writeNew(
      root,
      `${RULES_DIR}/skills-lock.json`,
      lockNow(laidOut, loadSources(laidOut)).lock,
      created,
    );
    writeNew(
      root,
      `${STATE_DIR}/config.json`,
      { hc: { executable: "hc", labels: {} }, isolation: "strict" },
      created,
    );
    const ignore = path.join(root, ".gitignore");
    const line = `${STATE_DIR}/`;
    const current = exists(ignore) ? fs.readFileSync(ignore, "utf8") : "";
    if (!current.split(/\r?\n/).includes(line)) {
      writeFileAtomic(
        ignore,
        `${current}${current === "" || current.endsWith("\n") ? "" : "\n"}${line}\n`,
      );
      created.push(".gitignore");
    }
  }
  const project = openProject(root);
  if (!fresh && brand !== undefined) requireBrandLayer(project, brand);
  const story = createStory(deps, project, {
    story: storyId,
    ...(brand !== undefined ? { brand } : {}),
    material: options.material,
    ...(options.topic !== undefined ? { topic: options.topic } : {}),
    ...(options.kind !== undefined ? { kind: options.kind } : {}),
  });
  created.push(`${LEDGER_DIR}/stories/${storyId}.json`);
  for (const item of story.material ?? []) created.push(item.path);

  // With a person at the terminal, the one thing only they can give is asked for now.
  let goalRecorded = false;
  if (fresh && deps.human.interactive) {
    heading(deps.human, "bungo init", [
      "The project is laid out. One thing only you can give: who this project writes for.",
    ]);
    if (
      await yesNo(deps.human, "Record the project's default goal now? It is five short answers.")
    ) {
      // Cancelling the goal does not undo the layout; it is asked for again by `bungo setup goal`.
      try {
        goalRecorded = (await recordSetupGoal(deps, project, loadSetup(project))) !== null;
      } catch (error) {
        if (!(error instanceof BungoError)) throw error;
        deps.human.say("No goal was recorded. You can do it later: bungo setup goal");
      }
    }
  }

  // What a round needs first, in the order `bungo next` names what is still
  // missing (ROUND_NEEDS, D-102); then what is optional; then the round.
  const steps: string[] = [];
  if (fresh) {
    if (!goalRecorded) steps.push(ROUND_NEEDS.goal());
    steps.push(ROUND_NEEDS.routes(DRAFT_ROUTES));
    if (options.maxRounds === undefined) steps.push(ROUND_NEEDS.cap());
  }
  if (story.topic === undefined && (story.material ?? []).length === 0)
    steps.push(ROUND_NEEDS.topic(storyId));
  if (fresh) {
    steps.push(
      `Optional: put your principle and style skills under ${RULES_DIR}/skills/, register them in ${RULES_DIR}/skill-sources.json and in the layer's "skills", then run: bungo lock`,
    );
    steps.push(
      `Nothing to set up for principles: each time you accept a piece, your reviewer's agent and model propose some from what you said, and you keep or drop each one. Optional: "setup.writer" in the routes in ${SHARED_REL} has another one propose them.`,
    );
    if (options.genre === undefined)
      steps.push(
        `Optional: declare the genres you write in under "genres" and choose one with "genre". A genre can carry its own principle skills and switch modules, e.g. {"kind": "fiction", "modules": {"fact_check": false}}.`,
      );
  }
  steps.push(`Write a round: bungo draft --story ${storyId}`);
  steps.push(
    `Say how it reads: bungo feel --story ${storyId}   ·   take one: bungo accept --story ${storyId}`,
  );
  return {
    exit: 0,
    data: {
      project: ".",
      fresh,
      story: storyId,
      created,
      goal_recorded: goalRecorded,
      modules: Object.fromEntries(MODULES.map((id) => [id, false])),
      next_steps: steps,
    },
    text: [
      fresh
        ? `Laid out a bungo project with story ${storyId}.`
        : `Added story ${storyId} to this project.`,
      ...created.map((rel) => `  created ${rel}`),
      ...storyLines(story, story.topic ?? null),
      "Next steps:",
      ...steps.map((step, i) => `  ${i + 1}. ${step}`),
      `bungo next --story ${storyId} names the step that comes first, whenever you ask.`,
      ...(fresh
        ? [
            "Research, outline and fact check are optional modules. They are off until a rules layer switches them on.",
          ]
        : []),
    ],
  };
}

// ---------------------------------------------------------------------------
// The draft loop: draft, feel, accept
// ---------------------------------------------------------------------------

const NO_DRAFT_CAP =
  'No round cap is set. A draft loop needs to know when to stop and ask you to accept: add "review_loop": {"max_rounds": <n>} to a rules layer. bungo has no number of its own.';

const NO_FILL_CAP =
  'The fill module is on and no rules layer says what it may spend. Add "fill": {"max_attempts": <n>, "max_gaps": <n>} to a rules layer: how many times one round may send an agent to fetch, and how many gaps one fetch is given. bungo has no number of its own. Or switch the module off: "modules": {"fill": false}.';

const STANDARD_HINT =
  "No scoring standard is set, so the reviewer judged from the principles and the goal alone. To set one: bungo setup assist standard";

interface DraftGoal {
  id: string;
  answers: Record<GoalQuestion, string>;
  recorded_at: string;
  from: "story" | "project-default";
}

interface StepSetup {
  def: DraftStepDef;
  composition: Composition;
  route: RouteSpec;
  skills: PacketSkill[];
}

/**
 * A rewrite or a series draft of the very same request that was started and
 * never filed (D-104). It is gone on with, unless a new one was asked for.
 */
interface Unfinished {
  id: string;
  /** The steps it holds a verified result of, in the order they ran. */
  held: DraftStepId[];
  /** Terminals of its runs that were still in flight when it was last seen. */
  terminals: string[];
  /** Whether this command goes on with it; false with --fresh. */
  resumed: boolean;
}

/**
 * The unfinished rewrite or series draft of this request, if there is one
 * (D-104): the latest that has runs with the same request digest and number
 * and no record on the ledger. Which of its results are used again is decided
 * step by step, by what each step is given (runStep); this only finds whose
 * they are.
 */
function unfinishedOf(
  project: Project,
  story: Story,
  kind: "rewrite" | "series",
  number: number,
  request: string,
  fresh: boolean,
): Unfinished | null {
  const idOf = (run: DraftRunFile): string | undefined =>
    kind === "rewrite" ? run.rewrite_id : run.series_id;
  const filed = new Set(story.records.flatMap((r) => (r.type === kind ? [r.id] : [])));
  const runs = listDraftRuns(project, story.id).filter((r) => {
    const id = idOf(r);
    return id !== undefined && !filed.has(id) && r.round === number && r.request_sha256 === request;
  });
  const last = runs.at(-1);
  if (last === undefined) return null;
  const mine = runs.filter((r) => idOf(r) === idOf(last));
  return {
    id: idOf(last) as string,
    held: [...new Set(mine.filter((r) => r.state === "held").map((r) => r.step))],
    terminals: mine.flatMap((r) =>
      IN_FLIGHT.includes(r.state) && r.terminal.address !== undefined ? [r.terminal.address] : [],
    ),
    resumed: !fresh,
  };
}

/** What is said of an unfinished rewrite or series draft, before anything starts (D-104). */
function unfinishedLines(what: "rewrite" | "bible", again: string, found: Unfinished): string[] {
  const steps = found.held.length > 0 ? found.held.join(", ") : "no step";
  return found.resumed
    ? [
        `  goes on with: ${found.id}, not finished; it holds ${steps}. A held step is used again when what it is given has not changed. For a new ${what} instead: ${again} --fresh`,
      ]
    : [
        `  new ${what}:  --fresh was given, so the unfinished ${found.id} is left as it is and none of what it holds (${steps}) is used.${found.terminals.map((t) => ` Terminal ${t} of it may still be running: end it with \`hc kill ${t}\`.`).join("")}`,
      ];
}

interface Assembly {
  project: Project;
  story: Story;
  layers: LayerRules[];
  /**
   * The agent timeouts the steps of this round are started and waited for
   * with, when the command was given some for this run; else they come from
   * the layers above, the machine's config and the defaults (D-60).
   */
  limits?: WatchOptions;
  genre: ResolvedGenre | null;
  modules: ResolvedModules;
  topic: string | null;
  material: ResolvedMaterial[];
  goal: DraftGoal;
  standard: ScoringStandard | null;
  cap: { max_rounds: number; from: string };
  /** What the fill step may spend; null when the module is off. */
  fill: { max_attempts: number; max_gaps: number; from: string } | null;
  /**
   * What the fill step of this round came to. Set while the round is being
   * written, once that step is done; null before, and when nothing was to fetch.
   */
  fetched: RoundFill | null;
  steps: StepSetup[];
  lock: SkillsLock | null;
  sources: SkillSources | null;
  loop: DraftState;
  /** What the reaction this round answers comes down to, entry by entry; null when it was not taken apart. */
  feedback: FeedbackRecord | null;
  /** How the person read the material of similar pieces, offered to the writer. */
  seeds: Seed[];
  /**
   * The technique principles the person picked for this story, in force for
   * this round's write and review steps; null when no pick is in force.
   */
  techniques: PacketTechniques | null;
  /**
   * The terms the person confirmed for how the piece should feel, in force
   * for this round's write and review steps, and the records they come from;
   * null when none is in force (D-27).
   */
  reframe: { records: string[]; packet: PacketReframe } | null;
  round: number;
  warnings: string[];
  hints: string[];
  /**
   * When this assembly is a rewrite, not a draft round: the rewrite's id,
   * the style word, the person to align to (null when none), and the base
   * copy it starts from, with its text as the host holds it. Null for a
   * draft round.
   */
  rewrite: {
    id: string;
    /** The command that finishes this rewrite, whole: with its base and its episode (D-104). */
    again: string;
    /** Digest of what was asked for, and the unfinished rewrite of it, if any (D-104). */
    request_sha256: string;
    unfinished: Unfinished | null;
    style: string;
    align_to: string | null;
    base: { draft: string; variant: string; text: string; rewrite?: string };
    /** Whether a voice skill for the person to align to is composed. */
    voice_skill: boolean;
    /**
     * The previous rewrite this one starts from (D-37), with its script as
     * the host holds it and the candidate dir that holds it. Null for the
     * first rewrite of a base variant.
     */
    previous: { id: string; script: Script; evidence: string } | null;
    /**
     * The person's open reaction to the previous rewrite; null when this
     * rewrite does not answer one.
     */
    reaction: ReactionRecord | null;
    /**
     * The series bible this rewrite is an episode of (D-39), with the
     * bible as the host holds it and the previous episode's script when
     * one exists. Null for a plain rewrite.
     */
    series: {
      id: string;
      episode: number;
      bible: SeriesBible;
      bible_digest: string;
      previousEpisode: PreviousEpisode | null;
    } | null;
    /**
     * The script-type pairing this rewrite is shot under (D-45), when its
     * style configures a cinematographer, with the reference images
     * resolved inside the project. Null for a plain rewrite.
     */
    cinematography: {
      pairing: ResolvedScriptType;
      reference_images: { path: string; file: string; sha256: string }[];
      /** The resolved shot book (D-50), when the pairing configures one. */
      shot_book: {
        lock_cards: { path: string; file: string; sha256: string; cards: LockCards };
        transition_kinds: string[];
      } | null;
    } | null;
    /**
     * The single-shot video prompt mode (D-67), when the style turns it
     * on: the label and the art-direction anchor and cards in force for
     * the story. Null for a rewrite outside the mode.
     */
    video_prompt: {
      label: string | null;
      slots: ResolvedVideoPromptSlots;
      /** The person's length for the whole model prompt (D-84), when set. */
      max_chars?: number;
      /** The person's camera-text length (D-73), when set. */
      max_camera_chars?: number;
      /** How many more passes the cinematographer gets (D-73); 0 when not set. */
      camera_rounds: number;
      /**
       * Set only while a camera round runs (D-73): which round, the
       * reviewer's camera check that asked for it, and where the
       * cinematographer's previous script is held.
       */
      camera_round?: {
        round: number;
        of: number;
        review: { fit: string; notes: string; breaks: string[] };
        previous: string;
      };
    } | null;
  } | null;
  /**
   * When this assembly is a series draft, not a draft round or a rewrite:
   * the bible's id, the person's open reaction to the previous bible when
   * one is on record, and that previous bible. Null otherwise.
   */
  series: {
    id: string;
    /** As for a rewrite (D-104). */
    again: string;
    request_sha256: string;
    unfinished: Unfinished | null;
    reaction: ReactionRecord | null;
    /** The bible the reaction is about, when this draft answers one. */
    previous: { id: string; bible: SeriesBible } | null;
  } | null;
}

/**
 * Readings of the material of other stories, offered to this one. The rule
 * is one a person can check: the other story is written in the same genre,
 * its topic shares at least one term with this one, and a person confirmed
 * the reading at a terminal. A story that has a reading of its own gets none.
 */
function findSeeds(
  project: Project,
  story: Story,
  genre: string | null,
  topic: string | null,
  feedback: FeedbackRecord | null,
): Seed[] {
  if (genre === null || topic === null) return [];
  if (materialReadings(story).length > 0) return [];
  if (feedback?.entries.some((e) => e.field === "material_reading")) return [];
  const seeds: Seed[] = [];
  for (const id of listStoryIds(project)) {
    if (id === story.id) continue;
    try {
      const other = loadStory(project, id);
      const entries = materialReadings(other);
      if (entries.length === 0) continue;
      const layers = loadLayers(project, other);
      const otherTopic = storyBrief(layers).topic ?? other.topic ?? null;
      const because = seedReason(
        { genre, topic },
        { genre: resolveGenre(layers)?.id ?? null, topic: otherTopic },
      );
      if (because && otherTopic !== null)
        seeds.push({ story: id, topic: otherTopic, because, entries });
    } catch (error) {
      // A story that does not load is not a source of seeds; it is not this story's problem.
      if (!(error instanceof BungoError)) throw error;
    }
  }
  return seeds;
}

/** The goal a piece is written for, as `draftGoal` finds it, or null when none is on record. */
function goalOrNone(story: Story, project: Project): DraftGoal | null {
  try {
    return draftGoal(story, loadSetup(project));
  } catch (error) {
    if (error instanceof BungoError && error.code === "goal_missing") return null;
    throw error;
  }
}

/** The goal a round is written for: this piece's own when it has one, else the project's default. */
function draftGoal(story: Story, setup: Setup): DraftGoal {
  const goals = story.records.filter(
    (r): r is GoalRecord => r.type === "goal" && r.stage === "copy" && fromPerson(r.source),
  );
  const own = goals[goals.length - 1];
  if (own) return { id: own.id, answers: own.answers, recorded_at: own.recorded_at, from: "story" };
  if (setup.goal && fromPerson(setup.goal.source)) {
    return {
      id: SETUP_DEFAULT_GOAL,
      answers: setup.goal.answers,
      recorded_at: setup.goal.recorded_at,
      from: "project-default",
    };
  }
  throw notReady(
    "goal_missing",
    `No goal is on record: who the piece is for, what they should do and what they take away. A person says it once for the project with \`bungo setup goal\`, or for this piece with \`bungo goal --story ${story.id}\`. bungo does not write a goal.`,
  );
}

/**
 * Put together everything a round is written from, out of the project's own
 * settings: genre, modules, skills, routes, goal, standard, round cap,
 * topic and material. Nothing here asks anyone anything.
 */
function assembleDraft(project: Project, storyId: string, write: boolean): Assembly {
  assertModel();
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const lock = loadLock(project);
  const locked = lockedInfo(lock);
  const genre = resolveGenre(layers);
  const modules = resolveModules(layers, genre);
  const plan = draftPlan(modules.switches);
  const planProblems = draftPlanProblems(plan);
  if (planProblems.length > 0)
    throw configError("invalid_draft_plan", planProblems.join("; "), planProblems);
  // A person's pick of technique principles reaches the write and review
  // steps only, as a layer of its own; nothing is composed without a pick.
  const choice = latestTechniqueChoice(story.records);
  const picked = choice && choice.picked.length > 0 ? choice : null;
  const pickLayer = picked
    ? techniqueLayer(
        picked.id,
        picked.picked.map((p) => p.skill),
      )
    : null;
  // In the order a new project is filled in: routes, the round cap, the goal.
  const composed = plan.map((def) => {
    const stepLayers =
      pickLayer && TECHNIQUE_STEPS.includes(def.id) ? [...layers, pickLayer] : layers;
    const composition = composeRules(stepLayers, def.stage, def.role, locked);
    if (!composition.route) throw noRoute(composition, `the ${def.id} step`);
    adapterFor(composition.route.kind);
    return { def, composition, route: composition.route };
  });
  const capInfo = reviewLoopCap(layers);
  if (!capInfo) throw configError("no_round_cap", NO_DRAFT_CAP);
  const fillInfo = modules.switches.fill ? fillCaps(layers) : undefined;
  if (modules.switches.fill && !fillInfo) throw configError("no_fill_cap", NO_FILL_CAP);
  const setup = loadSetup(project);
  const goal = draftGoal(story, setup);
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  const material = resolveMaterial(project, story, layers, write);
  // A layer can name material too, so the kinds are checked again here, as a
  // round would see them, before anything is written.
  const kindProblem = draftKindProblem(material);
  if (kindProblem) throw draftKindError(storyId, kindProblem);
  if (topic === null && material.length === 0) {
    throw notReady(
      "nothing_to_write_from",
      `Story "${storyId}" has neither a topic nor material, so there is nothing to write from. ` +
        `bungo story topic --story ${storyId} "<what it is about>"  ·  bungo story add-material --story ${storyId} <path>...`,
    );
  }
  const standard = loadStandard(project);
  const warnings: string[] = [];
  const everySkill = [...new Set(composed.flatMap((c) => c.composition.skills.map((s) => s.id)))];
  let sources: SkillSources | null = null;
  const closures = new Map<DraftStepId, { selected: string[]; needed: string[] }>();
  if (everySkill.length > 0) {
    if (!lock)
      throw conflict(
        "no_lock",
        `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
      );
    sources = loadSources(project);
    const all = new Set<string>();
    for (const item of composed) {
      const closure = skillClosure(
        lock,
        item.composition.skills.map((s) => s.id),
      );
      const needed = [...closure.selected, ...closure.referenced];
      closures.set(item.def.id, { selected: closure.selected, needed });
      for (const id of needed) all.add(id);
      for (const warning of closure.warnings)
        if (!warnings.includes(warning)) warnings.push(warning);
    }
    const ids = [...all];
    const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
    if (drift.length > 0) {
      throw conflict(
        "lock_drift",
        `Skills differ from the lock. \`draft\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
        drift,
      );
    }
  }
  const steps: StepSetup[] = composed.map((item) => {
    const closure = closures.get(item.def.id) ?? { selected: [], needed: [] };
    return {
      ...item,
      skills: closure.needed.map((id) => {
        const entry = (lock as SkillsLock).skills[id];
        if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
        return {
          id,
          axis: entry.axis,
          why: closure.selected.includes(id) ? ("selected" as const) : ("referenced" as const),
          entry: entry.entry,
          path: `packet/skills/${entry.source.root}/${entry.source.path}`,
          skill_sha256: entry.skill_sha256,
          tree_sha256: entry.tree_sha256,
        };
      }),
    };
  });
  // What would stop the staged copy stage only warns here: a round is always
  // shown to the person, and they are the one who decides about the voice.
  const writer = steps.find((s) => s.def.id === "write") as StepSetup;
  const setupCheck = checkSetup(
    project,
    setup,
    lock,
    sources,
    "copy",
    writer.composition.skills.map((s) => s.id),
  );
  warnings.push(...setupCheck.warnings, ...setupCheck.blockers.map((b) => b.message));
  warnings.push(...standardWarnings(standard));
  const hints: string[] = [];
  if (!standard) hints.push(STANDARD_HINT);
  if (!genre)
    hints.push(
      'No genre is named for this piece. To have principles assembled per genre, declare "genres" and choose one with "genre" in a rules layer.',
    );
  const loop = draftState(story, capInfo.max_rounds);
  const filedFeedback = loop.reaction ? feedbackOf(story, loop.reaction.id) : null;
  // A proposal the person set aside gives the round nothing: it is written from the words alone.
  const feedback = filedFeedback?.status === "dropped" ? null : filedFeedback;
  if (loop.reaction && !filedFeedback && composeFeel(layers, locked).route)
    hints.push(
      loop.reaction.source.kind === "replay"
        ? `The replayed words about round ${loop.reaction.round} were not taken apart into entries, so this round is written from the words alone. To have that done first, run the same \`bungo feel --replay\` command again; it picks the replay up.`
        : `What you said about round ${loop.reaction.round} was not taken apart into entries, so this round is written from the words alone. To go through them first: bungo feel --story ${storyId}`,
    );
  const seeds = findSeeds(project, story, genre?.id ?? null, topic, feedback);
  return {
    project,
    story,
    layers,
    genre,
    modules,
    topic,
    material,
    goal,
    standard,
    cap: {
      max_rounds: capInfo.max_rounds,
      from: `${capInfo.from.layer}:${capInfo.from.layer_id}`,
    },
    fill: fillInfo
      ? {
          max_attempts: fillInfo.max_attempts,
          max_gaps: fillInfo.max_gaps,
          from: `${fillInfo.from.layer}:${fillInfo.from.layer_id}`,
        }
      : null,
    fetched: null,
    steps,
    lock,
    sources,
    loop,
    feedback,
    seeds,
    techniques: picked
      ? {
          input: "techniques",
          choice: picked.id,
          effects: picked.effects,
          picked: picked.picked.map((p) => ({ skill: p.skill, title: p.title })),
        }
      : null,
    reframe: reframeInForce(story, loop, goal, material),
    round: loop.rounds.length + 1,
    warnings,
    hints,
    rewrite: null,
    series: null,
  };
}

/** A rewrite's or a bible's base copy in a few words: a round's variant, or the person's own text (D-58). */
function baseText(base: { draft: string; variant: string }): string {
  if (base.variant !== OWN_TEXT_VARIANT) return `${base.draft} variant ${base.variant}`;
  return base.draft === ""
    ? "the person's own text, accepted before any round"
    : `the person's own text, accepted at ${base.draft}`;
}

/**
 * The person's own text when the latest copy acceptance is theirs and no
 * round was written after it: the host's copy, checked against the digest
 * the acceptance recorded (D-58). Null otherwise.
 */
function acceptedOwnText(
  project: Project,
  story: Story,
): { file: string; sha256: string; copy: string } | null {
  const acceptance = story.records.findLast(
    (r): r is AcceptanceRecord =>
      r.type === "acceptance" && r.stage === "copy" && fromPerson(r.source),
  );
  if (acceptance?.piece?.kind !== "own-text") return null;
  const later = story.records.some(
    (r) => r.type === "draft" && (r as DraftRecord).round > acceptance.round,
  );
  if (later) return null;
  const piece = acceptance.piece;
  const file = path.join(project.root, ...piece.copy.split("/"));
  if (!exists(file) || hashFile(file) !== piece.sha256)
    throw conflict(
      "evidence_changed",
      `The host's copy of the person's own text (${piece.copy}) is missing or no longer matches the digest ${acceptance.id} recorded. It will not be used. Nothing was written.`,
    );
  return { file, sha256: piece.sha256, copy: piece.copy };
}

/**
 * The base copy a rewrite starts from: the variant the person accepted (or
 * their own text, when they accepted that, read from the host's copy), or
 * the variant named with --from, or the latest round's v1. The text is read
 * from the round's own evidence, as the host holds it — never from a file
 * the person or an agent hands in now.
 */
function rewriteBase(
  project: Project,
  story: Story,
  fromVariant: string | undefined,
): { draft: string; variant: string; text: string } {
  const rounds = story.records.filter((r): r is DraftRecord => r.type === "draft");
  const textOf = (record: DraftRecord, variant: string): string | null => {
    try {
      const content = readRound(project, record, story);
      return content.variants.find((v) => v.id === variant)?.text ?? null;
    } catch {
      return null;
    }
  };
  if (fromVariant !== undefined) {
    for (const record of [...rounds].reverse()) {
      const text = textOf(record, fromVariant);
      if (text !== null) return { draft: record.id, variant: fromVariant, text };
    }
    throw notReady(
      "base_variant_missing",
      `No draft round of story "${story.id}" has a variant "${fromVariant}". Nothing was written.`,
    );
  }
  const acceptance = [...story.records]
    .reverse()
    .find((r): r is AcceptanceRecord => r.type === "acceptance" && r.stage === "copy");
  if (acceptance?.piece?.kind === "own-text") {
    // The person's own text, as the host holds it: its copy, checked against
    // the digest the acceptance recorded (D-58). Never the file they named.
    const piece = acceptance.piece;
    const file = path.join(project.root, ...piece.copy.split("/"));
    if (!exists(file) || hashFile(file) !== piece.sha256)
      throw conflict(
        "evidence_changed",
        `The host's copy of the person's own text (${piece.copy}) is missing or no longer matches the digest ${acceptance.id} recorded. It will not be used. Nothing was written.`,
      );
    return {
      draft: acceptance.draft,
      variant: OWN_TEXT_VARIANT,
      text: fs.readFileSync(file, "utf8"),
    };
  }
  if (acceptance) {
    const record = rounds.find((r) => r.id === acceptance.draft);
    const text = record ? textOf(record, acceptance.variant) : null;
    if (text !== null) return { draft: acceptance.draft, variant: acceptance.variant, text };
  }
  const latest = rounds[rounds.length - 1];
  if (!latest)
    throw notReady(
      "nothing_to_rewrite",
      `Story "${story.id}" has no draft round yet, so there is no base copy to rewrite. Write one first: bungo draft --story ${story.id}`,
    );
  const text = textOf(latest, "v1");
  if (text === null)
    throw notReady(
      "nothing_to_rewrite",
      `The latest round of story "${story.id}" has no v1 variant to rewrite. Nothing was written.`,
    );
  return { draft: latest.id, variant: "v1", text };
}

/**
 * The run whose script a rewrite holds (D-73, D-75): the cinematography run
 * its record names, else its rewrite run. With camera rounds a rewrite has
 * several cinematography runs, and only the one in record.runs is the
 * script the reviewer passed; never the first or the last by time. When
 * the record names runs, only those are read, and a named run that is no
 * longer on record makes the script unreadable (evidence_missing), since
 * it may be the one that held it. Only a record that names no run at all
 * reads as before.
 */
function rewriteRunOf(project: Project, storyId: string, record: RewriteRecord): DraftRunFile {
  const runs = listDraftRuns(project, storyId).filter((r) => r.rewrite_id === record.id);
  if (record.runs.length > 0) {
    const missing = record.runs.filter((id) => !runs.some((r) => r.run_id === id));
    if (missing.length > 0)
      throw conflict(
        "evidence_missing",
        `Rewrite ${record.id} names run${missing.length === 1 ? "" : "s"} ${missing.join(", ")}, which ${missing.length === 1 ? "is" : "are"} no longer on record, so the script its reviewer passed cannot be told apart. It will not be used.`,
      );
  }
  const from = record.runs.length > 0 ? runs.filter((r) => record.runs.includes(r.run_id)) : runs;
  const run =
    from.find((r) => r.step === "cinematography") ?? from.find((r) => r.step === "rewrite");
  if (!run)
    throw conflict(
      "evidence_missing",
      `The rewrite step of ${record.id} has no run on record, so its script cannot be read. Nothing was written.`,
    );
  return run;
}

/**
 * A rewrite's script, read from the host's own evidence of the run its
 * record names (D-73), checked against that run's digest, with the host's
 * frozen copy as fallback. Never from a file the person or an agent hands
 * in now.
 */
function readRewriteScript(
  project: Project,
  storyId: string,
  record: RewriteRecord,
): { script: Script; evidence: string; doc: unknown } {
  const run = rewriteRunOf(project, storyId, record);
  const evidence = evidenceRel(storyId, run.run_id);
  const dir = [
    path.join(project.root, ...evidence.split("/"), "candidate"),
    frozenDir(project, run.run_id),
  ].find((candidate) => candidateDigest(scanDir(candidate)) === run.tree_sha256);
  if (dir === undefined)
    throw conflict(
      "evidence_changed",
      `The evidence of the rewrite step of ${record.id} (${evidence}) no longer matches its recorded digest, and the host has no other copy of those bytes. It will not be used.`,
    );
  const doc = readCandidateJson(dir, SCRIPT_FILE);
  const goalRef = (doc as { goal_ref?: unknown }).goal_ref;
  const problems = validateScript(doc, typeof goalRef === "string" ? goalRef : null, {
    readBack: true,
  });
  const scenes = scenesOf(doc);
  if (problems.length > 0 || scenes.length === 0)
    throw conflict(
      "evidence_changed",
      `The script of ${record.id} does not read as a script (${problems.join("; ") || "no scenes"}). It will not be used.`,
    );
  // The copy that matched its digest, for every file read from it (D-77):
  // never the filed one when only the frozen copy holds.
  return { script: scriptOf(doc), evidence: dir, doc };
}

/**
 * The run of one step that a record names (D-104). A rewrite or a bible that
 * was picked up again has runs that were rejected or replaced beside the ones
 * it was filed from; only a record that names no run reads by its id alone.
 */
function filedRun(
  runs: readonly DraftRunFile[],
  record: { runs: string[] },
  step: DraftStepId,
): DraftRunFile | undefined {
  return runs.find(
    (r) => r.step === step && (record.runs.length === 0 || record.runs.includes(r.run_id)),
  );
}

/**
 * The bible of a series record, as the host holds it: read from the
 * series step's candidate dir, checked against its recorded digest, with
 * the host's frozen copy as fallback — the same rule as readRewriteScript.
 * Never from a file the person or an agent hands in now.
 */
function readSeriesBible(
  project: Project,
  storyId: string,
  record: SeriesRecord,
): { bible: SeriesBible; evidence: string } {
  const run = filedRun(
    listDraftRuns(project, storyId).filter((r) => r.series_id === record.id),
    record,
    "series",
  );
  if (!run)
    throw conflict(
      "evidence_missing",
      `The series step of ${record.id} has no run on record, so its bible cannot be read. Nothing was written.`,
    );
  const evidence = evidenceRel(storyId, run.run_id);
  const dir = [
    path.join(project.root, ...evidence.split("/"), "candidate"),
    frozenDir(project, run.run_id),
  ].find((candidate) => candidateDigest(scanDir(candidate)) === run.tree_sha256);
  if (dir === undefined)
    throw conflict(
      "evidence_changed",
      `The evidence of the series step of ${record.id} (${evidence}) no longer matches its recorded digest, and the host has no other copy of those bytes. It will not be used.`,
    );
  const doc = readCandidateJson(dir, SERIES_BIBLE_FILE);
  const goalRef = (doc as { goal_ref?: unknown }).goal_ref;
  const problems = validateBible(doc, typeof goalRef === "string" ? goalRef : null);
  const bible = bibleOf(doc);
  if (problems.length > 0 || bible === null)
    throw conflict(
      "evidence_changed",
      `The bible of ${record.id} does not read as a bible (${problems.join("; ") || "no episodes"}). It will not be used.`,
    );
  return {
    bible,
    evidence: path.join(project.root, ...evidence.split("/"), "candidate"),
  };
}

/** The previous episode's script, and the bible it was written against (D-58). */
interface PreviousEpisode {
  id: string;
  script: Script;
  evidence: string;
  bible: { id: string; digest: string };
}

/**
 * The binding of an episode rewrite to its bible (D-39, D-40): the bible
 * must be accepted, the episode must be one it names, and the previous
 * episode's script, when one exists, is read from the host's own evidence.
 * The digest recorded here is the one the episode is written against.
 */
function seriesBinding(
  project: Project,
  story: Story,
  storyId: string,
  seriesId: string,
  episode: number,
): NonNullable<NonNullable<Assembly["rewrite"]>["series"]> {
  const record = story.records.find(
    (r): r is SeriesRecord => r.type === "series" && r.id === seriesId,
  );
  if (!record)
    throw notReady(
      "series_missing",
      `Story "${storyId}" has no series bible "${seriesId}". Draft one first: bungo series draft --story ${storyId}. Nothing was written.`,
    );
  if (!record.accepted || record.digest === null)
    throw notReady(
      "series_not_accepted",
      `The series bible "${seriesId}" is not accepted yet. An episode written against an arc nobody settled would only guess at it. Accept it first: bungo series accept --story ${storyId} --series ${seriesId}. Nothing was written.`,
    );
  // The bible as the host holds it, read from its own evidence.
  const { bible } = readSeriesBible(project, storyId, record);
  if (episodeOf(bible, episode) === null)
    throw notReady(
      "episode_missing",
      `The series bible "${seriesId}" has no episode ${episode}. Its episodes are ${bible.episodes.map((e) => e.n).join(", ")}. Nothing was written.`,
    );
  // The previous episode's script, when one exists: the latest rewrite
  // bound to this bible as that episode, read from the host's own evidence;
  // else the latest one of that episode under any bible of the story, named
  // with the bible it was written against (D-58), so an episode rebound to
  // a newer bible still has the episode before it.
  let previousEpisode: PreviousEpisode | null = null;
  if (episode > 1) {
    const ofEpisode = story.records.filter(
      (r): r is RewriteRecord => r.type === "rewrite" && r.series?.episode === episode - 1,
    );
    const previous =
      ofEpisode.findLast((r) => r.series?.id === seriesId) ?? ofEpisode.at(-1) ?? null;
    if (previous?.series) {
      const { script, evidence } = readRewriteScript(project, storyId, previous);
      previousEpisode = {
        id: previous.id,
        script,
        evidence,
        bible: { id: previous.series.id, digest: previous.series.bible_digest },
      };
    }
  }
  return {
    id: record.id,
    episode,
    bible,
    bible_digest: record.digest,
    previousEpisode,
  };
}

/**
 * The base of a rewrite from a previous rewrite (D-37): the previous
 * script, with its text as the host holds it. The draft and variant still
 * name the accepted base draft the voiceover comes from.
 */
function rewriteBaseFromRewrite(
  project: Project,
  story: Story,
  rewriteId: string,
): {
  draft: string;
  variant: string;
  text: string;
  rewrite: string;
  script: Script;
  evidence: string;
} {
  const record = story.records.find(
    (r): r is RewriteRecord => r.type === "rewrite" && r.id === rewriteId,
  );
  if (!record)
    throw notReady(
      "rewrite_missing",
      `Story "${story.id}" has no rewrite "${rewriteId}". Nothing was written.`,
    );
  const { script, evidence } = readRewriteScript(project, story.id, record);
  return {
    draft: record.base.draft,
    variant: record.base.variant,
    text: scriptText(script),
    rewrite: record.id,
    script,
    evidence,
  };
}

/**
 * Put together everything a rewrite is written from, out of the project's
 * own settings: the same genre, goal, standard, topic and material as a
 * draft round, the base copy, the style word and the person to align to.
 * The steps are brief, rewrite, align. The rewrite and align steps compose
 * for the script stage; when no script route is declared for a role, the
 * story's copy route for that role is used — the routes still come from the
 * project's layers, and bungo still picks no model (D-35).
 */
function assembleRewrite(
  deps: Deps,
  project: Project,
  storyId: string,
  style: string,
  alignTo: string | null,
  fromVariant: string | undefined,
  fromRewrite: string | undefined,
  seriesId: string | undefined,
  episode: number | undefined,
  fresh: boolean,
): Assembly {
  assertModel();
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const lock = loadLock(project);
  const locked = lockedInfo(lock);
  const genre = resolveGenre(layers);
  const modules = resolveModules(layers, genre);
  if (fromVariant !== undefined && fromRewrite !== undefined)
    throw configError(
      "conflicting_base",
      `A rewrite starts from one base: --from names a draft variant, --from-rewrite names a previous rewrite. Both were given. Nothing was written.`,
    );
  // A series bible without an episode number names nothing to write, and
  // an episode without a bible is a plain rewrite: both are required
  // together, refused before anything is read (D-39). With --from-rewrite
  // they are taken only for that rewrite's own episode (D-58, below).
  if ((seriesId === undefined) !== (episode === undefined))
    throw configError(
      "series_needs_episode",
      seriesId === undefined
        ? `--episode ${episode} names an episode of a series, but no bible: give --series <series id> with it. Nothing was written.`
        : `--series ${seriesId} names a bible, but no episode: give --episode <n> with it. Nothing was written.`,
    );
  // Every rewrite of an episode keeps its binding (D-58): a rewrite from a
  // previous rewrite that is an episode is that episode again, against the
  // bible it was written for (never moved to a newer one on its own; the
  // rewrite warns when there is one) and the previous episode. Naming the
  // binding again is allowed for the same episode (it may name a bible that
  // was accepted since); another episode, or binding a rewrite that is no
  // episode, would write an episode from another script, and is refused.
  const iterated =
    fromRewrite === undefined
      ? null
      : (story.records.find(
          (r): r is RewriteRecord => r.type === "rewrite" && r.id === fromRewrite,
        ) ?? null);
  let binding: { id: string; episode: number; kept_from?: string } | null =
    seriesId === undefined ? null : { id: seriesId, episode: episode as number };
  if (iterated !== null) {
    const inherited = iterated.series;
    if (binding !== null && (inherited === undefined || inherited.episode !== binding.episode))
      throw configError(
        "series_with_from_rewrite",
        inherited === undefined
          ? `Rewrite ${iterated.id} is not an episode of a series, and an episode starts from the accepted base and the bible, not from another script: --series with --from-rewrite ${iterated.id} is refused. Write the episode with --series ${binding.id} --episode ${binding.episode} alone. Nothing was written.`
          : `Rewrite ${iterated.id} is episode ${inherited.episode}, and an episode starts from the accepted base and the bible, not from another episode's script: --episode ${binding.episode} with --from-rewrite ${iterated.id} is refused. Leave out --series and --episode to rewrite episode ${inherited.episode} again. Nothing was written.`,
      );
    if (binding === null && inherited !== undefined)
      binding = { id: inherited.id, episode: inherited.episode, kept_from: iterated.id };
  }
  // The bible this episode is written against (D-39, D-40): it must be
  // accepted, or the episode would only guess at an arc nobody settled.
  // The refusal names the command that accepts it.
  const series =
    binding === null ? null : seriesBinding(project, story, storyId, binding.id, binding.episode);
  // A rewrite from a previous rewrite answers the person's open reaction
  // to it (D-37): without their words to answer it would only rewrite the
  // same script again — the same rule as draft, which refuses a round while
  // the last one has no reaction.
  const fromPrevious =
    fromRewrite === undefined ? null : rewriteBaseFromRewrite(project, story, fromRewrite);
  const reaction =
    fromPrevious === null ? null : latestReactionToRewrite(story, fromRewrite as string);
  if (fromPrevious !== null && reaction === null)
    throw notReady(
      "no_rewrite_reaction",
      `No reaction to rewrite ${fromRewrite} is on record yet. Say how it reads first: bungo feel --story ${storyId} --rewrite ${fromRewrite}. Nothing was written.`,
    );
  const base =
    fromPrevious === null
      ? rewriteBase(project, story, fromVariant)
      : {
          draft: fromPrevious.draft,
          variant: fromPrevious.variant,
          text: fromPrevious.text,
          rewrite: fromPrevious.rewrite,
        };
  const rewrites = story.records.filter((r): r is RewriteRecord => r.type === "rewrite");
  const number = rewrites.length + 1;
  // The same request, run again before its rewrite is on record, goes on with
  // that rewrite (D-104): its held steps are its own by its id.
  const request = digestJson({
    style,
    align_to: alignTo,
    base: {
      draft: base.draft,
      variant: base.variant,
      ...(fromPrevious === null ? {} : { rewrite: fromPrevious.rewrite }),
      sha256: sha256(base.text),
    },
    reaction: reaction?.id ?? null,
    series:
      series === null
        ? null
        : { id: series.id, episode: series.episode, bible_digest: series.bible_digest },
  });
  const unfinished = unfinishedOf(project, story, "rewrite", number, request, fresh);
  const id = unfinished?.resumed ? unfinished.id : `rewrite-r${number}-${deps.randomHex(8)}`;
  const again = [
    `bungo rewrite --story ${storyId} ${flag("style", style)}`,
    ...(fromVariant !== undefined ? [flag("from", fromVariant)] : []),
    ...(fromRewrite !== undefined ? [flag("from-rewrite", fromRewrite)] : []),
    ...(seriesId !== undefined ? [flag("series", seriesId), `--episode ${episode}`] : []),
    ...(alignTo !== null ? [flag("align-to", alignTo)] : []),
  ].join(" ");
  // The script-type pairing for this style word (D-45): a configured
  // cinematographer inserts the cinematography step between the writer
  // and the reviewer; without one the rewrite is exactly as before.
  const pairing = resolveScriptType(layers, style);
  const cinematography =
    pairing?.cinematographer === undefined
      ? null
      : {
          pairing,
          reference_images: resolveReferenceImages(project, pairing),
          shot_book: pairing.shot_book ? resolveShotBook(project, pairing) : null,
        };
  const defs: DraftStepDef[] = [
    draftStep("brief"),
    REWRITE_STEPS[0] as DraftStepDef,
    ...(cinematography
      ? [cinematography.shot_book ? CINEMATOGRAPHY_SHOT_BOOK_STEP : CINEMATOGRAPHY_STEP]
      : []),
    REWRITE_STEPS[1] as DraftStepDef,
  ];
  const choice = latestTechniqueChoice(story.records);
  const picked = choice && choice.picked.length > 0 ? choice : null;
  const pickLayer = picked
    ? techniqueLayer(
        picked.id,
        picked.picked.map((p) => p.skill),
      )
    : null;
  const composed = defs.map((def) => {
    const stepLayers =
      pickLayer && TECHNIQUE_STEPS.includes(def.id) ? [...layers, pickLayer] : layers;
    const composition = composeRules(stepLayers, def.stage, def.role, locked);
    // A script-type pairing route for this role wins over the stage and
    // copy routes, for this style only (D-45).
    const paired =
      def.id === "rewrite"
        ? pairing?.writer
        : def.id === "cinematography"
          ? pairing?.cinematographer
          : def.id === "align"
            ? pairing?.reviewer
            : undefined;
    let route = paired ?? composition.route;
    if (!route && (def.id === "rewrite" || def.id === "align")) {
      // No script route declared for this role: the story's copy route.
      route = composeRules(stepLayers, "copy", def.role, locked).route;
    }
    if (!route) throw noRoute(composition, `the ${def.id} step`);
    adapterFor(route.kind);
    return { def, composition, route };
  });
  if (cinematography) {
    // Three roles, three models (D-44): nobody reviews their own layer.
    const byStep = new Map(composed.map((c) => [c.def.id, c.route]));
    const named = [
      ["writer", byStep.get("rewrite")],
      ["cinematographer", byStep.get("cinematography")],
      ["reviewer", byStep.get("align")],
    ] as const;
    for (const [i, [roleA, routeA]] of named.entries())
      for (const [roleB, routeB] of named.slice(i + 1))
        if (routeA && routeB && routeA.kind === routeB.kind && routeA.model === routeB.model)
          throw configError(
            "cinematography_same_model",
            `The ${roleA} and the ${roleB} of style "${style}" resolve to the same model (${routeA.kind} ${routeA.model}). ` +
              `Shot design is its own role: writer, cinematographer and reviewer are three different models, so nobody reviews their own layer. ` +
              `Change one route in the script_types pairing for "${style}" in a rules layer. Nothing was written.`,
          );
  }
  const setup = loadSetup(project);
  const goal = draftGoal(story, setup);
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  const material = resolveMaterial(project, story, layers, true);
  const kindProblem = draftKindProblem(material);
  if (kindProblem) throw draftKindError(storyId, kindProblem);
  const standard = loadStandard(project);
  const warnings: string[] = [];
  const everySkill = [...new Set(composed.flatMap((c) => c.composition.skills.map((s) => s.id)))];
  let sources: SkillSources | null = null;
  const closures = new Map<DraftStepId, { selected: string[]; needed: string[] }>();
  if (everySkill.length > 0) {
    if (!lock)
      throw conflict(
        "no_lock",
        `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
      );
    sources = loadSources(project);
    const all = new Set<string>();
    for (const item of composed) {
      const closure = skillClosure(
        lock,
        item.composition.skills.map((s) => s.id),
      );
      const needed = [...closure.selected, ...closure.referenced];
      closures.set(item.def.id, { selected: closure.selected, needed });
      for (const id of needed) all.add(id);
      for (const warning of closure.warnings)
        if (!warnings.includes(warning)) warnings.push(warning);
    }
    const ids = [...all];
    const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
    if (drift.length > 0) {
      throw conflict(
        "lock_drift",
        `Skills differ from the lock. \`rewrite\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
        drift,
      );
    }
  }
  const steps: StepSetup[] = composed.map((item) => {
    const closure = closures.get(item.def.id) ?? { selected: [], needed: [] };
    return {
      ...item,
      skills: closure.needed.map((id) => {
        const entry = (lock as SkillsLock).skills[id];
        if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
        return {
          id,
          axis: entry.axis,
          why: closure.selected.includes(id) ? ("selected" as const) : ("referenced" as const),
          entry: entry.entry,
          path: `packet/skills/${entry.source.root}/${entry.source.path}`,
          skill_sha256: entry.skill_sha256,
          tree_sha256: entry.tree_sha256,
        };
      }),
    };
  });
  warnings.push(...standardWarnings(standard));
  const hints: string[] = [];
  if (pairing?.video_prompt)
    hints.push(
      `Style "${style}" is a single-shot video prompt (D-67): the writer fills the whole-piece section, beats and any dialogue lock, and once this rewrite is written, bungo video-prompt --story ${storyId} assembles the model prompt (for ${VIDEO_TARGET.name}) and the alignment sheet (for your person) from it.`,
    );
  if (pairing?.shot_book && !cinematography)
    hints.push(
      `Style "${style}" configures a shot_book but no cinematographer, so the shot book runs nothing and the rewrite is the old three steps.`,
    );
  if (!standard) hints.push(STANDARD_HINT);
  if (!genre)
    hints.push(
      'No genre is named for this piece. To have principles assembled per genre, declare "genres" and choose one with "genre" in a rules layer.',
    );
  if (binding?.kept_from !== undefined && series !== null) {
    // The inherited binding is kept as it was; a bible accepted since is
    // named, with the command that rebinds to it, never taken silently (D-58).
    const newer = latestAcceptedSeries(story.records);
    const outdated = newer !== null && newer.id !== binding.id;
    hints.push(
      `Episode ${binding.episode} is kept from rewrite ${binding.kept_from}, against the series bible it was written for: ${binding.id} (digest ${series.bible_digest.slice(0, 12)})${outdated ? "" : ", the latest accepted"}. The previous episode goes with it.`,
    );
    if (outdated)
      warnings.push(
        `A newer series bible is accepted: ${newer.id} (digest ${(newer.digest ?? "").slice(0, 12)}). This iteration stays on ${binding.id}, so series show will list it as stale. To write it against the newer bible: bungo rewrite --story ${storyId} ${flag("style", style)} --series ${newer.id} --episode ${binding.episode} --from-rewrite ${binding.kept_from}${alignTo !== null ? ` --align-to ${alignTo}` : ""}`,
      );
  } else if (binding === null && rewrites.some((r) => r.series !== undefined))
    hints.push(
      `This story has episode rewrites, and this rewrite is bound to no episode, so it carries no bible and series show does not list it. To write an episode: --series <series id> --episode <n>; to rewrite one again: --from-rewrite <its rewrite id>.`,
    );
  // Whether a voice skill for the person to align to is composed: a skill
  // whose id names them. When none is, the alignment step says so and its
  // voice markers stay unconfirmed, never passed.
  const voiceSkill =
    alignTo === null
      ? false
      : steps
          .filter((s) => s.def.id === "rewrite" || s.def.id === "align")
          .flatMap((s) => s.skills)
          .some((s) =>
            s.id.toLowerCase().includes(alignTo.toLowerCase().replace(/[^a-z0-9]+/g, "-")),
          );
  if (alignTo !== null && !voiceSkill)
    hints.push(
      `No voice skill for "${alignTo}" is composed, so the alignment step cannot check its voice markers against one; they stay unconfirmed. To compose one, declare a style skill for that person in a rules layer.`,
    );
  const capInfo = reviewLoopCap(layers);
  const loop = draftState(story, capInfo?.max_rounds ?? number);
  const seeds = findSeeds(project, story, genre?.id ?? null, topic, null);
  return {
    project,
    story,
    layers,
    genre,
    modules,
    topic,
    material,
    goal,
    standard,
    cap: { max_rounds: number, from: "rewrite: one rewrite per invocation" },
    fill: null,
    fetched: null,
    steps,
    lock,
    sources,
    loop,
    feedback: null,
    seeds,
    techniques: picked
      ? {
          input: "techniques",
          choice: picked.id,
          effects: picked.effects,
          picked: picked.picked.map((p) => ({ skill: p.skill, title: p.title })),
        }
      : null,
    reframe: reframeInForce(story, loop, goal, material),
    round: number,
    warnings,
    hints,
    rewrite: {
      id,
      again,
      request_sha256: request,
      unfinished,
      style,
      align_to: alignTo,
      base,
      voice_skill: voiceSkill,
      previous:
        fromPrevious === null
          ? null
          : {
              id: fromPrevious.rewrite,
              script: fromPrevious.script,
              evidence: fromPrevious.evidence,
            },
      reaction,
      series,
      cinematography,
      video_prompt: pairing?.video_prompt
        ? {
            label: pairing.video_prompt.label,
            slots: resolveVideoPromptSlots(layers),
            ...(pairing.video_prompt.max_chars !== undefined
              ? { max_chars: pairing.video_prompt.max_chars }
              : {}),
            ...(pairing.video_prompt.max_camera_chars !== undefined
              ? { max_camera_chars: pairing.video_prompt.max_camera_chars }
              : {}),
            camera_rounds: pairing.video_prompt.camera_rounds ?? 0,
          }
        : null,
    },
    series: null,
  };
}

const REFERENCE_IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"]);

/**
 * The reference images a script type names (D-44), resolved inside the
 * project: each must be a regular image file under the project root, and
 * is hashed as the host holds it. Anything else refuses the assembly
 * before any agent starts.
 */
function resolveReferenceImages(
  project: Project,
  pairing: ResolvedScriptType,
): { path: string; file: string; sha256: string }[] {
  return pairing.reference_images.map((rel) => {
    const refuse = (why: string): never => {
      throw configError(
        "reference_image_unusable",
        `The reference image "${rel}" of script type "${pairing.style}" ${why}. ` +
          `Name an image file inside the project in script_types.${pairing.style}.reference_images. Nothing was written.`,
      );
    };
    if (path.isAbsolute(rel)) refuse("is an absolute path");
    if (!REFERENCE_IMAGE_EXTENSIONS.has(path.extname(rel).toLowerCase()))
      refuse("is not an image file (png, jpg, jpeg, webp, gif or avif)");
    const file = path.resolve(project.root, rel);
    const root = fs.realpathSync(project.root);
    let real: string;
    try {
      real = fs.realpathSync(file);
    } catch {
      return refuse("does not exist");
    }
    if (real !== root && !real.startsWith(`${root}${path.sep}`))
      refuse("resolves outside the project");
    if (!fs.statSync(real).isFile()) refuse("is not a regular file");
    return { path: rel, file: real, sha256: hashFile(real) };
  });
}

/**
 * The shot book a script type configures (D-50): the lock-cards file resolved
 * inside the project, parsed, validated and hashed before any agent starts.
 * A card naming an image the script type does not configure refuses too.
 */
function resolveShotBook(
  project: Project,
  pairing: ResolvedScriptType,
): NonNullable<NonNullable<Assembly["rewrite"]>["cinematography"]>["shot_book"] {
  const book = pairing.shot_book as { lock_cards: string; transition_kinds: string[] };
  const rel = book.lock_cards;
  const refuse = (why: string): never => {
    throw configError(
      "lock_cards_unusable",
      `The lock cards "${rel}" of script type "${pairing.style}" ${why}. ` +
        `Name a bungo-lock-cards/v1 file inside the project in script_types.${pairing.style}.shot_book.lock_cards. Nothing was written.`,
    );
  };
  if (path.isAbsolute(rel)) refuse("is an absolute path");
  const file = path.resolve(project.root, rel);
  const root = fs.realpathSync(project.root);
  let real: string;
  try {
    real = fs.realpathSync(file);
  } catch {
    return refuse("does not exist");
  }
  if (real !== root && !real.startsWith(`${root}${path.sep}`))
    refuse("resolves outside the project");
  if (!fs.statSync(real).isFile()) refuse("is not a regular file");
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(real, "utf8"));
  } catch {
    return refuse("is not JSON");
  }
  const problems = validateLockCards(raw, pairing.reference_images);
  if (problems.length > 0) refuse(`does not read as lock cards (${problems.join("; ")})`);
  return {
    lock_cards: {
      path: rel,
      file: real,
      sha256: hashFile(real),
      cards: raw as LockCards,
    },
    transition_kinds: book.transition_kinds,
  };
}

/**
 * Put together everything a series bible is drafted from, out of the
 * project's own settings: the same genre, goal, standard, topic and
 * material as a rewrite, the base copy, and the person's open reaction to
 * the previous bible when one is on record. The steps are brief, series,
 * series-review. The series and series-review steps compose for the script
 * stage; when no script route is declared for a role, the story's copy
 * route for that role is used — the routes still come from the project's
 * layers, and bungo still picks no model (D-35).
 */
function assembleSeries(deps: Deps, project: Project, storyId: string, fresh: boolean): Assembly {
  assertModel();
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const lock = loadLock(project);
  const locked = lockedInfo(lock);
  const genre = resolveGenre(layers);
  const modules = resolveModules(layers, genre);
  const seriesRecords = story.records.filter((r): r is SeriesRecord => r.type === "series");
  const number = seriesRecords.length + 1;
  const defs: DraftStepDef[] = [draftStep("brief"), ...SERIES_STEPS];
  const composed = defs.map((def) => {
    const composition = composeRules(layers, def.stage, def.role, locked);
    let route = composition.route;
    if (!route && (def.id === "series" || def.id === "series-review")) {
      // No script route declared for this role: the story's copy route.
      route = composeRules(layers, "copy", def.role, locked).route;
    }
    if (!route) throw noRoute(composition, `the ${def.id} step`);
    adapterFor(route.kind);
    return { def, composition, route };
  });
  const setup = loadSetup(project);
  const goal = draftGoal(story, setup);
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  const material = resolveMaterial(project, story, layers, true);
  const kindProblem = draftKindProblem(material);
  if (kindProblem) throw draftKindError(storyId, kindProblem);
  const standard = loadStandard(project);
  const warnings: string[] = [];
  const everySkill = [...new Set(composed.flatMap((c) => c.composition.skills.map((s) => s.id)))];
  let sources: SkillSources | null = null;
  const closures = new Map<DraftStepId, { selected: string[]; needed: string[] }>();
  if (everySkill.length > 0) {
    if (!lock)
      throw conflict(
        "no_lock",
        `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
      );
    sources = loadSources(project);
    const all = new Set<string>();
    for (const item of composed) {
      const closure = skillClosure(
        lock,
        item.composition.skills.map((s) => s.id),
      );
      const needed = [...closure.selected, ...closure.referenced];
      closures.set(item.def.id, { selected: closure.selected, needed });
      for (const id of needed) all.add(id);
      for (const warning of closure.warnings)
        if (!warnings.includes(warning)) warnings.push(warning);
    }
    const ids = [...all];
    const drift = verifyLock(lock, observeSkills(project, sources, ids), ids);
    if (drift.length > 0) {
      throw conflict(
        "lock_drift",
        `Skills differ from the lock. \`series draft\` never rewrites the lock; review and run \`bungo lock\`.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
        drift,
      );
    }
  }
  const steps: StepSetup[] = composed.map((item) => {
    const closure = closures.get(item.def.id) ?? { selected: [], needed: [] };
    return {
      ...item,
      skills: closure.needed.map((id) => {
        const entry = (lock as SkillsLock).skills[id];
        if (!entry) throw conflict("skill_not_locked", `Skill "${id}" has no lock entry.`);
        return {
          id,
          axis: entry.axis,
          why: closure.selected.includes(id) ? ("selected" as const) : ("referenced" as const),
          entry: entry.entry,
          path: `packet/skills/${entry.source.root}/${entry.source.path}`,
          skill_sha256: entry.skill_sha256,
          tree_sha256: entry.tree_sha256,
        };
      }),
    };
  });
  warnings.push(...standardWarnings(standard));
  const hints: string[] = [];
  if (!standard) hints.push(STANDARD_HINT);
  if (!genre)
    hints.push(
      'No genre is named for this piece. To have principles assembled per genre, declare "genres" and choose one with "genre" in a rules layer.',
    );
  const capInfo = reviewLoopCap(layers);
  const loop = draftState(story, capInfo?.max_rounds ?? number);
  const seeds = findSeeds(project, story, genre?.id ?? null, topic, null);
  // A bible drafted again answers the person's open reaction to the
  // previous bible, when one is on record and no newer bible answers it.
  const latest = seriesRecords[seriesRecords.length - 1] ?? null;
  const reaction = latest === null ? null : latestReactionToSeries(story, latest.id);
  // As for a rewrite (D-104).
  const from = rewriteBase(project, story, undefined);
  const request = digestJson({
    base: { draft: from.draft, variant: from.variant, sha256: sha256(from.text) },
    reaction: reaction?.id ?? null,
  });
  const unfinished = unfinishedOf(project, story, "series", number, request, fresh);
  const id = unfinished?.resumed ? unfinished.id : `series-s${number}-${deps.randomHex(8)}`;
  return {
    project,
    story,
    layers,
    genre,
    modules,
    topic,
    material,
    goal,
    standard,
    cap: { max_rounds: number, from: "series: one bible per invocation" },
    fill: null,
    fetched: null,
    steps,
    lock,
    sources,
    loop,
    feedback: null,
    seeds,
    techniques: null,
    reframe: reframeInForce(story, loop, goal, material),
    round: number,
    warnings,
    hints,
    rewrite: null,
    series: {
      id,
      again: `bungo series draft --story ${storyId}`,
      request_sha256: request,
      unfinished,
      reaction,
      previous:
        reaction === null || latest === null ? null : { id: latest.id, bible: latest.bible },
    },
  };
}

/** How many entries a feedback record holds, by field, in a few words. */
function entryCounts(entries: readonly { field: FeedbackField }[]): string {
  return FEEDBACK_FIELDS.map((field) => ({
    field,
    count: entries.filter((e) => e.field === field).length,
  }))
    .filter((f) => f.count > 0)
    .map((f) => `${f.count} ${f.field}`)
    .join(" · ");
}

/**
 * What a person should know about a round that was written from a replay:
 * that nobody confirmed it, or that they have since said the words are not
 * theirs. A round stays on record either way; this is what keeps it marked.
 */
function replayNotes(story: Story, round: DraftRecord, storyId: string): string[] {
  const from = story.records.find(
    (r): r is ReactionRecord => r.type === "reaction" && r.id === round.answers,
  );
  if (from?.source.kind !== "replay") return [];
  if (disowned(story, from.id))
    return [
      `this round was written from replayed words (from "${from.source.said_at}") that you said are NOT yours. It does not answer anything you said.`,
    ];
  return feedbackConfirmed(feedbackOf(story, from.id))
    ? []
    : [
        `this round was written from feedback that was ${replayMark(from.source)}. To go through it first: bungo feel --story ${storyId}`,
      ];
}

/** How a replay is named wherever its words or entries are shown. */
function replayMark(source: ReplaySource): string {
  return `REPLAYED from "${source.said_at}", not confirmed by the person`;
}

function routeText(route: RouteSpec): string {
  return `${route.kind} ${route.model} (${route.effort}, ${resolvePermissionMode(route.permission_mode)})`;
}

/** What was assembled for a round, for the person to read. Not a question. */
function assemblyLines(deps: Deps, asm: Assembly): string[] {
  const writer = asm.steps.find((s) => s.def.id === "write") as StepSetup;
  const reviewer = asm.steps.find((s) => s.def.id === "review") as StepSetup;
  const selected = (step: StepSetup, axis: string): string[] =>
    step.skills.filter((s) => s.why === "selected" && s.axis === axis).map((s) => s.id);
  const list = (ids: string[]): string => (ids.length > 0 ? ids.join(", ") : "none");
  const writerIds = new Set(writer.skills.filter((s) => s.why === "selected").map((s) => s.id));
  const reviewerOnly = reviewer.skills
    .filter((s) => s.why === "selected" && !writerIds.has(s.id) && s.axis !== "persona")
    .map((s) => `${s.id} [${s.axis}]`);
  // How the agents talk to the person, when the project composed a persona for any step.
  const persona = [
    ...new Set(
      asm.steps.flatMap((step) =>
        step.skills.filter((s) => s.why === "selected" && s.axis === "persona").map((s) => s.id),
      ),
    ),
  ];
  const genre = asm.genre;
  const lines = [
    `Draft round ${asm.round} of ${asm.cap.max_rounds} for story ${asm.story.id}. Assembled from the project's settings; nothing here needs your approval:`,
    `  genre:       ${
      genre
        ? `${genre.id}${genre.kind !== undefined ? ` (kind: ${genre.kind})` : ""}, declared in ${genre.from.layer}:${genre.from.layer_id}, chosen by ${genre.chosen_by.layer}:${genre.chosen_by.layer_id}`
        : "none named"
    }`,
    `  topic:       ${asm.topic ?? "none; the material says what it is about"}`,
    `  material:    ${
      asm.material.length > 0
        ? asm.material.map((m) => `${m.name} (${m.kind}, ${sizeText(m.bytes)})`).join(", ")
        : "none"
    }`,
    `  goal:        ${asm.goal.from === "story" ? "this piece's own" : "the project's default"}, recorded ${stamp(asm.goal.recorded_at, deps.timeZone)}`,
    `                 for: ${asm.goal.answers.audience}`,
    `                 to do: ${asm.goal.answers.desired_action}`,
    `                 takes away: ${asm.goal.answers.takeaway}`,
    `  principles:  ${list(selected(writer, "principles"))}`,
    `  style:       ${list(selected(writer, "style"))}`,
    `  route:       ${list(selected(writer, "route"))}`,
    ...(persona.length > 0 ? [`  persona:     ${persona.join(", ")}`] : []),
    ...(reviewerOnly.length > 0 ? [`  reviewer +:  ${reviewerOnly.join(", ")}`] : []),
    `  modules:     ${moduleLine(asm.modules)}`,
    `  standard:    ${
      asm.standard
        ? `"${asm.standard.title}" (${asm.standard.bars.map((b) => b.id).join(", ")}); the reviewer notes each bar`
        : "none; the reviewer judges from the principles and the goal"
    }`,
    `  round cap:   ${asm.cap.max_rounds} (review_loop.max_rounds, ${asm.cap.from})`,
    limitsLine(limitsOf(asm)),
    `  fill:        ${
      asm.fill
        ? `on: when the brief finds gaps, an agent fetches the original sources for up to ${asm.fill.max_gaps} of them, in at most ${asm.fill.max_attempts} attempt(s) (fill, ${asm.fill.from}); then the material check is made again`
        : "off: gaps are listed, and nothing is fetched"
    }`,
    `  steps:       ${asm.steps
      .map((s) => `${s.def.id}: ${routeText(s.route)}${FILL_STEPS.includes(s.def.id) ? "*" : ""}`)
      .join("  →  ")}`,
    ...(asm.fill ? ["                 * only when the brief finds a gap"] : []),
  ];
  if (asm.loop.reaction) {
    const reaction = asm.loop.reaction;
    lines.push(
      `  you said:    "${brief(reaction.words, 160)}"${reaction.source.kind === "replay" ? `  (${replayMark(reaction.source)})` : ""}`,
      `  direction:   ${reaction.direction.from === "none" ? "none chosen; your words are the direction" : directionLabel(reaction.direction)}`,
    );
    const feedback = asm.feedback;
    if (feedback)
      lines.push(
        `  feedback:    ${
          feedback.entries.length > 0
            ? `${feedback.entries.length} entr${feedback.entries.length === 1 ? "y" : "ies"} (${entryCounts(feedback.entries)})`
            : "no entry"
        }, ${feedback.status === "confirmed" ? "confirmed by the person" : "taken from the replay by an agent, UNCONFIRMED"}; the writer answers each, the reviewer checks each`,
      );
    const anchored = feedback ? anchoredEntries(feedback.entries) : [];
    if (anchored.length > 0)
      lines.push(
        "  rhetoric:    every rhetorical line needs a real quote in the material; lines without one are rejected",
      );
  }
  if (asm.reframe)
    lines.push(
      `  terms:       ${asm.reframe.packet.terms
        .map(
          (t) =>
            `${proposedText(t)}${t.origin === "new" ? " [NEW]" : ""} for "${brief(t.quote, 40)}"`,
        )
        .join(
          "; ",
        )}; confirmed by you, the writer uses each as its meaning allows, the reviewer checks each`,
    );
  for (const seed of asm.seeds)
    lines.push(
      `  seed:        how you read the material of story ${seed.story} is offered to the writer (same genre ${seed.because.genre}; both topics mention ${seed.because.terms
        .slice(0, 4)
        .map((t) => `"${t}"`)
        .join(", ")})`,
    );
  return lines;
}

interface HeldStep {
  run: DraftRunFile;
  frozen: string;
}

/** The steps of the fill module. They run only when the brief found a gap, under the project's own cap. */
const FILL_STEPS: readonly DraftStepId[] = ["fill", "recheck"];

/** Which earlier steps of a round a step reads. */
const STEP_READS: Record<DraftStepId, DraftStepId[]> = {
  brief: [],
  // These two are handed the host's checked views, never another step's own files.
  fill: [],
  recheck: [],
  research: [],
  outline: ["research"],
  write: ["research", "outline"],
  "fact-check": ["write", "research"],
  review: ["write", "research", "outline", "fact-check"],
  rewrite: [],
  cinematography: ["rewrite"],
  align: ["rewrite", "cinematography"],
  series: [],
  "series-review": ["series"],
};

function stripRun<T extends { run_id: string }>(target: T): Omit<T, "run_id"> {
  const { run_id: _ignored, ...rest } = target;
  return rest;
}

/** The contract of one draft step, for the host's check of its candidate dir. */
function draftCollectSpec(
  project: Project,
  run: DraftRunFile,
): Pick<CollectSpec<DraftRunFile>, "required" | "optional" | "contract" | "environment"> {
  const def =
    draftStep(run.step) ?? rewriteStep(run.step) ?? (seriesStep(run.step) as DraftStepDef);
  return {
    required:
      run.step === "cinematography" && run.shot_book ? [SCRIPT_FILE, FRAMES_FILE] : def.required,
    optional: def.optional,
    contract: (candidateDir) => {
      const doc = readCandidateJson(candidateDir, def.required[0] ?? "");
      const targets = run.review_targets.map(stripRun);
      switch (run.step) {
        case "brief":
          // Whether the passages it cites are in the material is looked up
          // after this, by the host, when the brief is handed on.
          return validateBrief(doc, {
            goalId: run.goal_id,
            goal: run.goal_answers ?? null,
            materialNames: run.inputs
              .filter((input) => input.name.startsWith(MATERIAL_INPUT))
              .map((input) => input.name.slice(MATERIAL_INPUT.length)),
          });
        case "fill":
          // Whether each passage is in the saved copy of its source is looked
          // up after this, by the host, passage by passage.
          return validateFill(doc, {
            gapIds: (run.fill_gaps ?? []).map((gap) => gap.id),
            present: scanDir(candidateDir)
              .filter((entry) => entry.type === "file")
              .map((entry) => entry.path),
          });
        case "recheck":
          return validateRecheck(doc, {
            ids: run.recheck_ids ?? [],
            materialNames: run.inputs
              .filter((input) => input.name.startsWith(MATERIAL_INPUT))
              .map((input) => input.name.slice(MATERIAL_INPUT.length)),
          });
        case "research":
          return validateContract("research", doc, { goalId: run.goal_id, reviewTargets: [] });
        case "outline":
          return validateOutline(doc);
        case "write":
          return validateVariants(doc, run.goal_id, { baseDraft: run.base_draft === true });
        case "fact-check":
          return validateFactCheck(doc, { targets, variantIds: run.variant_ids });
        case "review": {
          // What a review says about single lines is checked against the
          // variants as the host holds them, never against the agent's copy.
          const writer = run.review_targets[0];
          const entries = run.feedback_entries ?? [];
          const variants = writer
            ? variantsOf(
                readCandidateJson(
                  frozenDir(project, writer.run_id),
                  draftStep("write").required[0] ?? "",
                ),
              )
            : [];
          return validateDraftReview(doc, {
            targets,
            variantIds: run.variant_ids,
            barIds: run.bar_ids,
            ...(run.reader_value === true && writer ? { reader: { variants } } : {}),
            ...(run.base_draft === true ? { baseDraft: true } : {}),
            ...(entries.length > 0 && writer ? { feedback: { entries, variants } } : {}),
            ...((run.reframe_terms ?? []).length > 0 ? { reframe: run.reframe_terms } : {}),
          });
        }
        case "rewrite":
          return validateScript(doc, run.goal_id, videoMode(run));
        case "cinematography": {
          const problems = validateScript(doc, run.goal_id, {
            camera: true,
            shotBook: run.shot_book !== undefined,
            ...videoMode(run),
          });
          // A file that is not a JSON object has nothing more to check
          // against (D-68): its problems are named, never a crash.
          if (typeof doc !== "object" || doc === null || Array.isArray(doc)) return problems;
          // The copy is the writer's (D-43): checked against the host's own
          // copy of the writer's script, and every effect against the
          // configured techniques (D-46).
          // A rewrite that was picked up again may hold more than one (D-104),
          // so it is the one whose bytes this run was given.
          const given = run.inputs.find((i) => i.name === `rewrite/${SCRIPT_FILE}`)?.sha256;
          const writerRun = listDraftRuns(project, run.story)
            .filter(
              (r) =>
                r.step === "rewrite" &&
                r.rewrite_id === run.rewrite_id &&
                (r.state === "held" || r.state === "adopted") &&
                scanDir(frozenDir(project, r.run_id)).some(
                  (e) => e.path === SCRIPT_FILE && e.sha256 === given,
                ),
            )
            .at(-1);
          const writerDoc = writerRun
            ? readCandidateJson(frozenDir(project, writerRun.run_id), SCRIPT_FILE)
            : null;
          const writerScenes = writerDoc === null ? null : scenesOf(writerDoc);
          if (!writerRun || writerScenes === null)
            problems.push("the writer's script is not on record to check against");
          else
            problems.push(
              ...checkCinematography({
                writer: writerScenes,
                scenes: scenesOf(doc),
                techniques: run.vfx_techniques ?? [],
                ...(run.shot_book
                  ? {
                      shotBook: {
                        seams: scriptOf(doc).seams ?? [],
                        transitionKinds: run.shot_book.transition_kinds,
                      },
                    }
                  : {}),
                // The whole-piece section, beats and lines are the writer's
                // (D-67), in the mode or on a script that carries piece (D-68).
                ...(run.video_prompt !== undefined ||
                ((writerDoc as { piece?: unknown } | null)?.piece ?? null) !== null ||
                ((doc as { piece?: unknown }).piece ?? null) !== null
                  ? {
                      piece: {
                        writer: (writerDoc as { piece?: unknown } | null)?.piece,
                        scenes: (doc as { piece?: unknown }).piece,
                      },
                    }
                  : {}),
              }),
            );
          if (run.shot_book) {
            // The frames file, checked against the script, the lock cards
            // as the host holds them, and the image inputs (D-54).
            const lockFile = path.join(project.root, ...run.shot_book.lock_cards.split("/"));
            let cards: LockCards | null = null;
            try {
              if (hashFile(lockFile) !== run.shot_book.lock_cards_sha256)
                problems.push("the lock cards changed since this rewrite was assembled");
              else cards = JSON.parse(fs.readFileSync(lockFile, "utf8")) as LockCards;
            } catch {
              problems.push("the lock cards are not on record to check frames against");
            }
            if (cards)
              problems.push(
                ...validateFrames(
                  readCandidateJson(candidateDir, FRAMES_FILE),
                  run.goal_id,
                  scenesOf(doc),
                  cards.cards,
                  run.shot_book.reference_image_inputs,
                ),
              );
          }
          return problems;
        }
        case "align": {
          // The script this run was given to read, by the run it names: a
          // rewrite that was picked up again may hold others (D-103, D-104).
          const target = run.review_targets[0]?.run_id;
          const read =
            target === undefined
              ? null
              : readCandidateJson(frozenDir(project, target), SCRIPT_FILE);
          const scenes = scenesOf(read).map((scene) => scene.id);
          const seams = run.shot_book ? (scriptOf(read).seams ?? []) : undefined;
          const problems = validateAlignment(doc, run.goal_id, {
            seams,
            scenes,
            ...(run.video_prompt ? { videoPrompt: true } : {}),
          });
          if (run.vfx_techniques !== undefined && cameraCheckOf(doc) === null)
            problems.push("alignment needs a camera section: this rewrite was cinematographed");
          return problems;
        }
        case "series":
          return validateBible(doc, run.goal_id);
        case "series-review":
          return validateSeriesReview(doc, run.goal_id);
      }
    },
    environment: () => [],
  };
}

/** The script check of a step of the single-shot video prompt mode (D-67); nothing outside it. */
function videoMode(run: DraftRunFile): {
  videoPrompt?: { requireCamera: boolean; cardIds: string[]; standingNegatives: boolean };
} {
  return run.video_prompt
    ? {
        videoPrompt: {
          requireCamera: run.video_prompt.require_camera,
          cardIds: run.video_prompt.card_ids,
          standingNegatives: run.video_prompt.standing_negatives === true,
        },
      }
    : {};
}

/** How a material file is named among a packet's inputs. */
const MATERIAL_INPUT = "material/";

/**
 * The material of a round as text, for looking quotes up in. Each copy is
 * hashed again first: a quote is only looked up in the bytes the round is
 * written from.
 */
function materialTexts(
  asm: Assembly,
  which: "all" | "before-fill" = "all",
): { name: string; text: string; kind: string; own: boolean }[] {
  const items = which === "all" ? asm.material : beforeFill(asm);
  return items.map((item) => {
    // Whose words a file is: a direction says who decided it on the story's own entry (D-58, D-60).
    const decider = (asm.story.material ?? []).find((m) => m.path === item.rel)?.decided_by?.by;
    if (hashFile(item.file) !== item.sha256) {
      throw conflict(
        "material_changed",
        `The host's copy of material "${item.name}" changed while the round was being written, so quotes cannot be checked against it. Nothing was recorded. Run \`bungo draft --story ${asm.story.id}\` again.`,
      );
    }
    return {
      name: item.name,
      text: fs.readFileSync(item.file, "utf8"),
      kind: item.kind,
      own: ownWords(item.kind, decider ?? null),
    };
  });
}

/**
 * The material a round starts from: everything but what its own fill step
 * fetched. The brief and the fill step are given this, so a round that is run
 * again finds them as they were; what an earlier round fetched is part of it.
 */
function beforeFill(asm: Assembly): ResolvedMaterial[] {
  return asm.material.filter((item) => item.fetched_round !== asm.round);
}

/**
 * The brief as its step made it, before anything was fetched: the reader card
 * as the agent wrote it, and its claims after the host looked every cited
 * passage up in its own copy of the material the round started from.
 */
function firstBrief(asm: Assembly, held: ReadonlyMap<DraftStepId, HeldStep>): RoundBrief | null {
  const done = held.get("brief");
  if (!done) return null;
  const doc = readCandidateJson(done.frozen, BRIEF_FILE);
  return {
    reader: readerOf(doc),
    claims: checkBrief(claimsOf(doc), materialTexts(asm, "before-fill")),
  };
}

/**
 * The brief of the round as the writer and the reviewer are given it. When
 * the gaps that got passages were checked again, each takes that answer,
 * looked up by the host in its own copy of the material, the fetched file
 * included. A re-check that did not come back changes nothing: a gap stays a gap.
 */
function heldBrief(asm: Assembly, held: ReadonlyMap<DraftStepId, HeldStep>): RoundBrief | null {
  const first = firstBrief(asm, held);
  const again = held.get("recheck");
  const fetched = asm.fetched?.material;
  if (!first || !again || !fetched) return first;
  return {
    reader: first.reader,
    claims: applyRecheck(
      first.claims,
      readCandidateJson(again.frozen, RECHECK_FILE),
      materialTexts(asm),
      fetched.name,
    ),
  };
}

/** The steps that are handed the brief: the ones that plan, write or judge the copy. */
const BRIEF_READERS: readonly DraftStepId[] = [
  "outline",
  "write",
  "review",
  "rewrite",
  "cinematography",
  "align",
  "series",
  "series-review",
];
/** The steps a person's pick of technique principles reaches: the writer and the reviewer of the copy. */
const TECHNIQUE_STEPS: readonly DraftStepId[] = [
  "write",
  "review",
  "rewrite",
  "cinematography",
  "align",
];

/** What the fill step of a round handed in, checked by the host against the copies of the sources it saved. */
function checkedFill(done: HeldStep, asked: readonly FillGap[]): FillOutcome[] {
  const doc = readCandidateJson(done.frozen, FILL_FILE);
  const names = snapshotNames();
  const snapshots = scanDir(done.frozen)
    .filter((entry) => entry.type === "file" && names.includes(entry.path))
    .map((entry) => ({
      name: entry.path,
      text: fs.readFileSync(path.join(done.frozen, entry.path), "utf8"),
      sha256: entry.sha256 as string,
    }));
  return checkFill(doc, snapshots, asked);
}

interface StepPlan {
  brief?: PacketBrief;
  /** The fact check only: the person's own stance from the checked brief (D-60). */
  stances?: CheckedClaim[];
  inputs: PacketInput[];
  texts: RunDirPlan["texts"];
  copies: RunDirPlan["copies"];
  reviewTargets: DraftRunFile["review_targets"];
  variantIds: string[];
  /** The align step: the scenes of the script it reads, in order (D-103). */
  scenes?: string[];
  material: PacketDraft["material"];
  reaction?: PacketDraft["reaction"];
  /** What the person said about the piece before the words this step answers (D-105). */
  earlier?: PacketEarlier;
  feedback?: PacketFeedback;
  seeds?: PacketDraft["seeds"];
  /** The fill step: the gaps it is sent to fetch for. */
  fill?: Omit<PacketFill, "today">;
  /** The re-check step: the gaps that got passages. */
  recheck?: PacketRecheck;
  /** The steps after the fill step: what was fetched, and what was not. */
  fetched?: PacketFetched;
  /** The write and review steps, when the person picked technique principles. */
  techniques?: PacketTechniques;
  /** The write and review steps, when the person confirmed terms for how the piece should feel. */
  reframe?: PacketReframe;
  /** The review step of a round with a base draft: what the writer listed, looked up. */
  baseChanges?: CheckedBaseChange[];
  /** The brief, write and review steps of a round after the person's own text was accepted (D-58). */
  ownText?: PacketDraft["own_text"];
  /** The rewrite and align steps: the style word, the person to align to, and the base copy. */
  rewrite?: {
    style: string;
    align_to: string | null;
    base: { input: string; draft: string; variant: string };
    /** The previous rewrite this one starts from (D-37). */
    from_rewrite?: string;
    /** Name of the packet input that holds the previous script in full. */
    previous_script?: string;
    /** The series bible this rewrite is an episode of (D-39). */
    series?: {
      input: string;
      id: string;
      episode: number;
      /** Name of the packet input that holds the previous episode's script. */
      previous_episode?: string;
    };
    /** The cinematography pairing (D-45), when the style configures one. */
    cinematography?: {
      vfx_techniques: string[];
      reference_images: string[];
      shot_book?: {
        input: string;
        anchor: unknown;
        cards: { id: string; names: string }[];
        transition_kinds: string[];
      };
    };
    /** The single-shot video prompt mode (D-67), when the style turns it on. */
    video_prompt?: NonNullable<NonNullable<PacketDraft["rewrite"]>["video_prompt"]>;
  };
  /** The series and series-review steps: the base copy the bible is drafted from. */
  series?: {
    base?: { input: string; draft: string; variant: string };
    /** The person's open reaction to the previous bible, when this draft answers one. */
    reaction?: { input: string; words: string; direction: string | null };
    /** The previous bible, when this draft answers the person's reaction to it. */
    previous_bible?: { input: string; id: string };
  };
  sha256: string;
}

/** Whether a round is a rewrite of a base draft the person attached (D-24). */
function hasBaseDraft(asm: Assembly): boolean {
  return asm.material.some((m) => m.kind === BASE_DRAFT_KIND);
}

/** The steps that are given what the person said earlier about the piece (D-105). */
const EARLIER_READERS: readonly DraftStepId[] = [
  "brief",
  "write",
  "review",
  "rewrite",
  "cinematography",
  "align",
];

/**
 * The packet input that holds the text some earlier words were about, added
 * once however often it was spoken of. A text the step is given anyway is
 * named where it is. History never stops a step: a text the host cannot
 * vouch for any more is left out, and the prompt says so.
 */
function earlierText(
  asm: Assembly,
  entry: EarlierWords,
  inputs: readonly PacketInput[],
  addText: (name: string, to: string, value: unknown) => void,
): string | null {
  const once = (name: string, value: () => unknown): string => {
    if (!inputs.some((i) => i.name === name)) addText(name, `packet/inputs/${name}.json`, value());
    return name;
  };
  const { about, took } = entry;
  try {
    if (took?.kind === "own-text")
      return once(`earlier/own-text-${took.sha256.slice(0, 12)}`, () => {
        const file = path.join(asm.project.root, ...took.copy.split("/"));
        if (!exists(file) || hashFile(file) !== took.sha256)
          throw conflict("evidence_changed", `${took.copy} no longer matches its digest.`);
        return { schema: "bungo-earlier-own-text/v1", text: fs.readFileSync(file, "utf8") };
      });
    switch (about.kind) {
      case "round": {
        const given = "previous/write/variants.json";
        if (asm.loop.latest?.id === about.draft && inputs.some((i) => i.name === given))
          return given;
        const record = asm.loop.rounds.find((r) => r.id === about.draft);
        if (!record) return null;
        return once(`earlier/round-${about.round}`, () => ({
          schema: "bungo-earlier-round/v1",
          round: about.round,
          variants: readRound(asm.project, record, asm.story).variants.map((v) => ({
            id: v.id,
            approach: v.approach,
            text: v.text,
          })),
        }));
      }
      case "rewrite": {
        if (
          asm.rewrite?.previous?.id === about.rewrite &&
          inputs.some((i) => i.name === "previous-script")
        )
          return "previous-script";
        const record = asm.story.records.find(
          (r): r is RewriteRecord => r.type === "rewrite" && r.id === about.rewrite,
        );
        if (!record) return null;
        return once(`earlier/${about.rewrite}`, () => ({
          schema: "bungo-earlier-script/v1",
          rewrite: about.rewrite,
          style: record.style,
          script: readRewriteScript(asm.project, asm.story.id, record).script,
        }));
      }
      case "series": {
        const record = asm.story.records.find(
          (r): r is SeriesRecord => r.type === "series" && r.id === about.series,
        );
        if (!record) return null;
        return once(`earlier/${about.series}`, () => ({
          schema: "bungo-earlier-bible/v1",
          series: about.series,
          bible: readSeriesBible(asm.project, asm.story.id, record).bible,
        }));
      }
      case "own-text":
        return null;
    }
  } catch (error) {
    if (error instanceof BungoError) return null;
    throw error;
  }
}

/** Everything one step of a round is given. Nothing is written here. */
function planStep(
  asm: Assembly,
  step: StepSetup,
  held: ReadonlyMap<DraftStepId, HeldStep>,
): StepPlan {
  const inputs: PacketInput[] = [];
  const texts: RunDirPlan["texts"] = [];
  const copies: RunDirPlan["copies"] = [];
  const addText = (name: string, to: string, value: unknown): void => {
    const text = `${JSON.stringify(value, null, 2)}\n`;
    texts.push({ to, text });
    inputs.push({ name, path: to, sha256: sha256(text) });
  };
  const addDir = (label: string, dir: string): void => {
    for (const entry of scanDir(dir)) {
      if (entry.type !== "file" || entry.path === RESULT_FILE) continue;
      const to = `packet/inputs/${label}/${entry.path}`;
      copies.push({ from: path.join(dir, ...entry.path.split("/")), to });
      inputs.push({ name: `${label}/${entry.path}`, path: to, sha256: entry.sha256 as string });
    }
  };
  addText("goal", "packet/inputs/goal.json", asm.goal);
  const material: PacketDraft["material"] = [];
  // The brief and the fill step read what the round started from; every step
  // after them also reads what this round fetched.
  const early = step.def.id === "brief" || step.def.id === "fill";
  for (const item of early ? beforeFill(asm) : asm.material) {
    const to = `packet/inputs/${MATERIAL_INPUT}${item.name}`;
    copies.push({ from: item.file, to });
    inputs.push({ name: `${MATERIAL_INPUT}${item.name}`, path: to, sha256: item.sha256 });
    material.push({
      input: `${MATERIAL_INPUT}${item.name}`,
      kind: item.kind,
      ...(item.decided_by !== undefined ? { decided_by: item.decided_by } : {}),
    });
  }
  // The base copy a rewrite starts from, as the host holds it: the rewrite
  // and align steps read it from this input, never from a file handed in now.
  // Every step's packet names the rewrite, so the brief knows what it is for.
  let rewrite: StepPlan["rewrite"];
  if (asm.rewrite) {
    if (step.def.id === "rewrite" || step.def.id === "cinematography" || step.def.id === "align") {
      addText("rewrite-base", "packet/inputs/rewrite-base.json", {
        schema: "bungo-rewrite-base/v1",
        draft: asm.rewrite.base.draft,
        variant: asm.rewrite.base.variant,
        text: asm.rewrite.base.text,
        ...(asm.rewrite.previous ? { rewrite: asm.rewrite.previous.id } : {}),
      });
    }
    // The previous script in full, so the writer sees its scenes, timing
    // and on-screen text exactly as the host holds them — and the brief
    // reads what the person read, to correct the reader card.
    if (
      asm.rewrite.previous &&
      (step.def.id === "brief" ||
        step.def.id === "rewrite" ||
        step.def.id === "cinematography" ||
        step.def.id === "align")
    ) {
      addText("previous-script", "packet/inputs/previous-script.json", {
        ...asm.rewrite.previous.script,
      });
      // The previous frames under a shot book, so unchanged scenes keep
      // their design (D-54 flow). Absent on a v1 previous script.
      const previousFrames = path.join(asm.rewrite.previous.evidence, FRAMES_FILE);
      if (step.def.id === "cinematography" && fs.existsSync(previousFrames)) {
        copies.push({ from: previousFrames, to: "packet/inputs/previous-frames.json" });
        inputs.push({
          name: "previous-frames",
          path: "packet/inputs/previous-frames.json",
          sha256: hashFile(previousFrames),
        });
      }
    }
    rewrite = {
      style: asm.rewrite.style,
      align_to: asm.rewrite.align_to,
      base: {
        input: "rewrite-base",
        draft: asm.rewrite.base.draft,
        variant: asm.rewrite.base.variant,
      },
      ...(asm.rewrite.previous
        ? {
            from_rewrite: asm.rewrite.previous.id,
            previous_script: "previous-script",
          }
        : {}),
    };
  }
  // The bible an episode is written against, as the host holds it, with
  // the previous episode's script when one exists: the rewrite and align
  // steps read them from these inputs, never from a file handed in now.
  if (
    asm.rewrite?.series &&
    (step.def.id === "rewrite" || step.def.id === "cinematography" || step.def.id === "align")
  ) {
    const binding = asm.rewrite.series;
    const episode = episodeOf(binding.bible, binding.episode);
    const handoffs = binding.bible.handoffs;
    addText("series-bible", "packet/inputs/series-bible.json", {
      schema: "bungo-series/v1",
      id: binding.id,
      goal_ref: binding.bible.goal_ref,
      logline: binding.bible.logline,
      episodes: binding.bible.episodes,
      space: binding.bible.space,
      handoffs,
      facts: binding.bible.facts,
      episode: binding.episode,
      ...(episode ? { hook: episode.hook, owns: episode.owns } : {}),
      handoff_in: handoffs[binding.episode - 2] ?? null,
      handoff_out: handoffs[binding.episode - 1] ?? null,
    });
    if (binding.previousEpisode) {
      addText("previous-episode", "packet/inputs/previous-episode.json", {
        ...binding.previousEpisode.script,
      });
    }
    const other =
      binding.previousEpisode && binding.previousEpisode.bible.id !== binding.id
        ? binding.previousEpisode.bible
        : null;
    if (rewrite)
      rewrite = {
        ...rewrite,
        series: {
          input: "series-bible",
          id: binding.id,
          episode: binding.episode,
          ...(binding.previousEpisode ? { previous_episode: "previous-episode" } : {}),
          ...(other ? { previous_episode_bible: other } : {}),
        },
      };
  }
  // The reference images the cinematographer reads (D-44), copied into the
  // cinematography and align packets as named inputs, hashed as held.
  if (asm.rewrite?.cinematography && rewrite) {
    const names: string[] = [];
    if (step.def.id === "cinematography" || step.def.id === "align") {
      for (const [i, image] of asm.rewrite.cinematography.reference_images.entries()) {
        const name = `reference-images/${i + 1}-${path.basename(image.path)}`;
        const to = `packet/inputs/${name}`;
        copies.push({ from: image.file, to });
        inputs.push({ name, path: to, sha256: image.sha256 });
        names.push(name);
      }
    }
    const book = asm.rewrite.cinematography.shot_book;
    if (
      book &&
      (step.def.id === "rewrite" || step.def.id === "cinematography" || step.def.id === "align")
    ) {
      copies.push({ from: book.lock_cards.file, to: "packet/inputs/lock-cards.json" });
      inputs.push({
        name: "lock-cards",
        path: "packet/inputs/lock-cards.json",
        sha256: book.lock_cards.sha256,
      });
    }
    rewrite = {
      ...rewrite,
      cinematography: {
        vfx_techniques: asm.rewrite.cinematography.pairing.vfx_techniques,
        reference_images: names,
        ...(book
          ? {
              shot_book: {
                input: "lock-cards",
                anchor: book.lock_cards.cards.anchor,
                cards: book.lock_cards.cards.cards.map((card) => ({
                  id: card.id,
                  names: card.names,
                })),
                transition_kinds: book.transition_kinds,
              },
            }
          : {}),
      },
    };
  }
  // The single-shot video prompt mode (D-67): the craft references, as
  // bungo ships them, copied into the writer's, the cinematographer's and
  // the reviewer's packets as inputs; the anchor and the cards in force.
  if (
    asm.rewrite?.video_prompt &&
    rewrite &&
    (step.def.id === "rewrite" || step.def.id === "cinematography" || step.def.id === "align")
  ) {
    const references: string[] = [];
    for (const doc of CRAFT_REFERENCES) {
      const name = `craft/${doc.name}.md`;
      const to = `packet/inputs/${name}`;
      texts.push({ to, text: doc.text });
      inputs.push({ name, path: to, sha256: sha256(doc.text) });
      references.push(name);
    }
    const slots = asm.rewrite.video_prompt.slots;
    // The cards in force, whole, as a hashed input (D-68): the writer, the
    // cinematographer and the reviewer read the same text the prompt will
    // place, with where each card came from.
    let cardsInput: string | null = null;
    if (slots.cards.length > 0) {
      const name = "video-prompt/cards.json";
      const to = `packet/inputs/${name}`;
      const text = `${JSON.stringify({ cards: slots.cards }, null, 2)}\n`;
      texts.push({ to, text });
      inputs.push({ name, path: to, sha256: sha256(text) });
      cardsInput = name;
    }
    rewrite = {
      ...rewrite,
      video_prompt: {
        label: asm.rewrite.video_prompt.label,
        anchor: slots.art_direction?.text ?? null,
        cards: slots.cards.map((card) => ({
          id: card.id,
          ...(card.kind !== undefined ? { kind: card.kind } : {}),
          names: card.names,
          text: card.text,
          ...(card.expressions !== undefined ? { expressions: card.expressions } : {}),
        })),
        cards_input: cardsInput,
        ...(slots.negatives.length > 0
          ? { negatives: slots.negatives.map((negative) => negative.text) }
          : {}),
        ...(asm.rewrite.video_prompt.max_chars !== undefined
          ? { max_chars: asm.rewrite.video_prompt.max_chars }
          : {}),
        ...(asm.rewrite.video_prompt.max_camera_chars !== undefined
          ? { max_camera_chars: asm.rewrite.video_prompt.max_camera_chars }
          : {}),
        ...(asm.rewrite.video_prompt.camera_round && step.def.id === "cinematography"
          ? {
              camera_round: {
                round: asm.rewrite.video_prompt.camera_round.round,
                of: asm.rewrite.video_prompt.camera_round.of,
                review: "camera-review",
                previous: "previous/cinematography",
              },
            }
          : {}),
        references,
        cinematographer: asm.rewrite.cinematography !== null,
        shot_book: asm.rewrite.cinematography?.shot_book != null,
      },
    };
  }
  // The base copy a bible is drafted from, as the host holds it: the
  // series and series-review steps read it from this input, never from a
  // file handed in now. Every step's packet names the series, so the brief
  // knows what it is for.
  let series: StepPlan["series"];
  if (asm.series) {
    const base = rewriteBase(asm.project, asm.story, undefined);
    series = { base: { input: "series-base", draft: base.draft, variant: base.variant } };
    if (step.def.id === "series" || step.def.id === "series-review") {
      addText("series-base", "packet/inputs/series-base.json", {
        schema: "bungo-series-base/v1",
        draft: base.draft,
        variant: base.variant,
        text: base.text,
      });
    }
    // A bible drafted again answers the person's reaction to the previous
    // one: the brief, the series and the series-review steps are given the
    // words and the previous bible, the way a rewrite from a rewrite is
    // given its reaction and its previous script.
    if (
      asm.series.reaction &&
      asm.series.previous &&
      (step.def.id === "brief" || step.def.id === "series" || step.def.id === "series-review")
    ) {
      addText("reaction", "packet/inputs/reaction.json", rewriteBrief(asm.series.reaction));
      addText("previous-bible", "packet/inputs/previous-bible.json", {
        schema: "bungo-series/v1",
        id: asm.series.previous.id,
        goal_ref: asm.series.previous.bible.goal_ref,
        logline: asm.series.previous.bible.logline,
        episodes: asm.series.previous.bible.episodes,
        space: asm.series.previous.bible.space,
        handoffs: asm.series.previous.bible.handoffs,
        facts: asm.series.previous.bible.facts,
      });
      const words = asm.series.reaction;
      series = {
        ...series,
        reaction: {
          input: "reaction",
          words: words.words,
          direction: words.direction.from === "none" ? null : directionLabel(words.direction),
        },
        previous_bible: { input: "previous-bible", id: asm.series.previous.id },
      };
    }
  }
  // The host's checked copy of the brief, never the agent's own file: a claim
  // whose cited passage is not in the material travels as the gap it is.
  let given: PacketBrief | undefined;
  // The re-check is handed the check as it stood before anything was fetched.
  const made =
    step.def.id === "recheck"
      ? firstBrief(asm, held)
      : BRIEF_READERS.includes(step.def.id)
        ? heldBrief(asm, held)
        : null;
  if (made) {
    addText("brief", "packet/inputs/brief.json", briefView(made, asm.round));
    given = { input: "brief", reader: made.reader, claims: made.claims };
  }
  // The fact check looks things up and is not handed the brief, only the
  // person's own stance in it, so it never calls their view unsupported (D-60).
  const stances =
    step.def.id === "fact-check"
      ? (heldBrief(asm, held)?.claims ?? []).filter((c) => c.status === "stance")
      : [];
  let fill: StepPlan["fill"];
  if (step.def.id === "fill") {
    const gaps = gapsToFill(firstBrief(asm, held)?.claims ?? []).slice(0, asm.fill?.max_gaps ?? 0);
    addText("gaps", "packet/inputs/gaps.json", {
      schema: "bungo-gaps/v1",
      round: asm.round,
      note: "What the brief of this round found named in the material and not explained, after the host looked every cited passage up. Fetch for these and for nothing else.",
      gaps,
    });
    fill = { input: "gaps", gaps };
  }
  // What was fetched travels as the host's checked view, with the passages
  // themselves in the fetched material file.
  const fetchedNow = asm.fetched;
  const fetchedInput = fetchedNow?.material ? `${MATERIAL_INPUT}${fetchedNow.material.name}` : null;
  let recheck: StepPlan["recheck"];
  let fetched: PacketFetched | undefined;
  if (fetchedNow && (step.def.id === "recheck" || BRIEF_READERS.includes(step.def.id))) {
    addText("fill", "packet/inputs/fill.json", fillView(fetchedNow, asm.round, fetchedInput));
    const filled = fetchedNow.gaps.filter((gap) => gap.status === "filled");
    if (step.def.id === "recheck" && fetchedInput !== null) {
      const before = made?.claims ?? [];
      recheck = {
        input: "fill",
        material: fetchedInput,
        gaps: filled.map((gap) => {
          const claim = before.find((c) => c.id === gap.id);
          return {
            id: gap.id,
            claim: gap.claim,
            who: gap.who,
            missing: claim ? gapReason(claim) : "",
            passages: gap.passages.length,
          };
        }),
      };
    } else if (step.def.id !== "recheck") {
      fetched = {
        input: "fill",
        material: fetchedInput,
        filled: filled.map((gap) => gap.id),
        unfilled: fetchedNow.gaps
          .filter((gap) => gap.status === "unfilled")
          .map((gap) => ({ id: gap.id, why: gap.why ?? "other" })),
      };
    }
  }
  for (const earlier of STEP_READS[step.def.id]) {
    const done = held.get(earlier);
    if (done) addDir(earlier, done.frozen);
  }
  // A camera round (D-73): the cinematographer is given the reviewer's
  // camera check and its own previous script, to mend what was named.
  const round = asm.rewrite?.video_prompt?.camera_round;
  if (round && step.def.id === "cinematography") {
    addText("camera-review", "packet/inputs/camera-review.json", {
      schema: "bungo-camera-review/v1",
      round: round.round,
      of: round.of,
      ...round.review,
    });
    addDir("previous/cinematography", round.previous);
  }
  const standard = asm.standard ? standardView(asm.standard) : null;
  if (standard && (step.def.id === "write" || step.def.id === "review"))
    addText("standard", "packet/inputs/standard.json", standard);
  let reaction: PacketDraft["reaction"];
  const said = asm.loop.reaction;
  const previous = asm.loop.latest;
  // A rewrite from a previous rewrite answers the person's reaction to
  // that rewrite, not the draft loop's reaction (D-37).
  const rwReaction = asm.rewrite?.reaction ?? null;
  if (said && previous && step.def.id === "brief" && !rwReaction && !asm.series) {
    // The brief of the next round is made from what the person said about
    // the last one: that is how they correct the reader card.
    addText("reaction", "packet/inputs/reaction.json", rewriteBrief(said));
    const wrote = previous.runs.find((ref) => ref.step === "write");
    if (wrote)
      addDir(
        "previous/write",
        path.join(asm.project.root, ...wrote.evidence.split("/"), "candidate"),
      );
    if (previous.reader)
      addText(
        "previous/brief",
        "packet/inputs/previous/brief.json",
        briefView(
          { reader: previous.reader, claims: previous.material_check ?? [] },
          previous.round,
        ),
      );
    reaction = {
      input: "reaction",
      words: said.words,
      direction: said.direction.from === "none" ? null : directionLabel(said.direction),
      previous: "previous",
      ...(said.source.kind === "replay" ? { replayed_from: said.source.said_at } : {}),
      ...(previous.reader ? { brief: "previous/brief" } : {}),
    };
  }
  if (said && previous && (step.def.id === "write" || step.def.id === "review")) {
    addText("reaction", "packet/inputs/reaction.json", rewriteBrief(said));
    for (const ref of previous.runs) {
      // The brief of the previous round is not handed on: this round has its own.
      if (ref.step === "research" || ref.step === "outline" || ref.step === "brief") continue;
      addDir(
        `previous/${ref.step}`,
        path.join(asm.project.root, ...ref.evidence.split("/"), "candidate"),
      );
    }
    reaction = {
      input: "reaction",
      words: said.words,
      direction: said.direction.from === "none" ? null : directionLabel(said.direction),
      previous: "previous",
      ...(said.source.kind === "replay" ? { replayed_from: said.source.said_at } : {}),
    };
  }
  // The person's own text, accepted as the piece, is what a round written
  // after it starts from: the brief, write and review steps are given the
  // host's copy, so their words about it ("change my ending") have the text
  // they are about (D-58).
  let ownText: StepPlan["ownText"];
  const own = !asm.rewrite && !asm.series ? acceptedOwnText(asm.project, asm.story) : null;
  if (own && (step.def.id === "brief" || step.def.id === "write" || step.def.id === "review")) {
    const to = "packet/inputs/own-text.md";
    copies.push({ from: own.file, to });
    inputs.push({ name: "own-text", path: to, sha256: own.sha256 });
    ownText = { input: "own-text", sha256: own.sha256 };
  }
  // A rewrite from a previous rewrite answers the person's reaction to
  // that rewrite: the brief, the rewrite and the align steps are given the
  // words and the previous script, the way a draft round is given its
  // reaction and its previous round.
  if (
    rwReaction &&
    asm.rewrite?.previous &&
    (step.def.id === "brief" ||
      step.def.id === "rewrite" ||
      step.def.id === "cinematography" ||
      step.def.id === "align")
  ) {
    addText("reaction", "packet/inputs/reaction.json", rewriteBrief(rwReaction));
    addDir("previous/rewrite", asm.rewrite.previous.evidence);
    reaction = {
      input: "reaction",
      words: rwReaction.words,
      direction: rwReaction.direction.from === "none" ? null : directionLabel(rwReaction.direction),
      previous: "previous",
    };
  }
  // What they said before that about this piece, and what they took and passed
  // over, each with the text it was about: a third round knows what they liked
  // in the first, and a rewrite what they said about the copy (D-105).
  let earlier: PacketEarlier | undefined;
  if (EARLIER_READERS.includes(step.def.id) && !asm.series) {
    // The one reaction this step is given on its own, above, is not said twice.
    const answers = reaction ? (rwReaction ?? said) : null;
    const entries = earlierWords(asm.story, answers?.id ?? null).map((entry) => {
      const readIn = earlierText(asm, entry, inputs, addText);
      return { ...entry, ...(readIn !== null ? { read_in: readIn } : {}) };
    });
    if (entries.length > 0) {
      addText("earlier-words", "packet/inputs/earlier-words.json", {
        schema: "bungo-earlier-words/v1",
        note: "What the person said earlier about this piece, and what they took and passed over, oldest first. Read from the ledger; their words are unedited. History, not a list of orders: each was said about the text named beside it, and what they said last outranks it.",
        entries,
      });
      earlier = { input: "earlier-words", entries };
    }
  }
  // What the reaction comes down to, entry by entry: the writer answers each,
  // and the reviewer says for each whether the drafts did.
  let feedback: PacketFeedback | undefined;
  const record = asm.feedback;
  if (
    record &&
    record.entries.length > 0 &&
    (step.def.id === "write" || step.def.id === "review")
  ) {
    const entries = feedbackBrief(record);
    addText("feedback", "packet/inputs/feedback.json", entries);
    feedback = {
      input: "feedback",
      status: entries.status,
      ...(entries.replayed_from !== undefined ? { replayed_from: entries.replayed_from } : {}),
      entries: entries.entries,
    };
  }
  // The technique principles the person picked: their skills are composed
  // for these two steps; this input says which ones were picked, and for what.
  let techniques: PacketTechniques | undefined;
  if (asm.techniques && TECHNIQUE_STEPS.includes(step.def.id)) {
    addText("techniques", "packet/inputs/techniques.json", {
      schema: "bungo-technique-pick/v1",
      note: "Technique principles the person picked for the effects below. Their skills are listed with the principle skills. Use each only where the material holds what it needs.",
      choice: asm.techniques.choice,
      effects: asm.techniques.effects,
      picked: asm.techniques.picked,
    });
    techniques = asm.techniques;
  }
  // The terms the person confirmed for how the piece should feel, each with
  // the span of their words it names. Proposals nobody confirmed never get here.
  let reframe: PacketReframe | undefined;
  if (asm.reframe && (step.def.id === "write" || step.def.id === "review")) {
    addText("reframe", "packet/inputs/reframe.json", {
      schema: "bungo-reframe-terms/v1",
      note: "Terms the person confirmed for how the piece should feel, each next to the span of their own words it names. Their words come first; a term is a name for them they agreed to. origin new: not in bungo's term bank.",
      records: asm.reframe.records,
      terms: asm.reframe.packet.terms,
    });
    reframe = asm.reframe.packet;
  }
  let seeds: PacketDraft["seeds"];
  if (asm.seeds.length > 0 && step.def.id === "write") {
    addText("seeds", "packet/inputs/seeds.json", {
      schema: "bungo-seeds/v1",
      note: "How the person read the material of other pieces, as they confirmed it. Each is about its own piece, not this one.",
      seeds: asm.seeds,
    });
    seeds = {
      input: "seeds",
      from: asm.seeds.map((seed) => ({ story: seed.story, because: seed.because })),
    };
  }
  const written =
    held.get("write") ?? held.get("cinematography") ?? held.get("rewrite") ?? held.get("series");
  const reads = step.def.kind === "review" && written !== undefined;
  const reviewTargets: DraftRunFile["review_targets"] = reads
    ? [
        {
          role: written.run.role,
          attempt_id: attemptId(written.run),
          tree_sha256: written.run.tree_sha256 as string,
          run_id: written.run.run_id,
        },
      ]
    : [];
  // The review of a draft round and its fact check read the variants; the
  // align step reads the rewritten script, which the collect check reads
  // from its own file.
  const variants =
    reads && (step.def.id === "review" || step.def.id === "fact-check")
      ? variantsOf(readCandidateJson(written.frozen, draftStep("write").required[0] ?? ""))
      : [];
  const variantIds = variants.map((v) => v.id);
  // The align step is told every handover of the script it reads, by its
  // own scenes (D-103).
  const scenes =
    reads && step.def.id === "align"
      ? scenesOf(readCandidateJson(written.frozen, SCRIPT_FILE)).map((scene) => scene.id)
      : [];
  // The reviewer is told which passages the writer listed are not in the
  // host's own copy of the base draft; nothing is refused for them.
  const base =
    reads && step.def.id === "review"
      ? materialTexts(asm).find((m) => m.kind === BASE_DRAFT_KIND)
      : undefined;
  const baseChanges = base ? checkBaseChanges(variants, base.text) : undefined;
  const digest = digestJson({
    step: step.def.id,
    round: asm.round,
    inputs: inputs.map((i) => ({ name: i.name, sha256: i.sha256 })),
    composition: step.composition.sha256,
    route: step.route,
    topic: asm.topic,
    genre: packetGenre(asm.genre),
    review_targets: reviewTargets.map(stripRun),
    // What the packet says of the rewrite or the bible, so a held step is
    // used again only under the same style, episode and settings (D-104).
    // Only when there is one, so a draft round keeps its digest.
    ...(rewrite ? { rewrite } : {}),
    ...(series ? { series } : {}),
    // Only when there is one, so a fact check without a stance keeps its digest.
    ...(stances.length > 0 ? { stances } : {}),
  });
  return {
    ...(given ? { brief: given } : {}),
    ...(stances.length > 0 ? { stances } : {}),
    inputs,
    texts,
    copies,
    reviewTargets,
    variantIds,
    material,
    ...(reaction ? { reaction } : {}),
    ...(earlier ? { earlier } : {}),
    ...(feedback ? { feedback } : {}),
    ...(seeds ? { seeds } : {}),
    ...(fill ? { fill } : {}),
    ...(recheck ? { recheck } : {}),
    ...(fetched ? { fetched } : {}),
    ...(techniques ? { techniques } : {}),
    ...(reframe ? { reframe } : {}),
    ...(baseChanges ? { baseChanges } : {}),
    ...(ownText ? { ownText } : {}),
    ...(rewrite ? { rewrite } : {}),
    ...(series ? { series } : {}),
    ...(scenes.length > 0 ? { scenes } : {}),
    sha256: digest,
  };
}

function firstMessageFor(identity: { run_id: string; round: number; attempt: number }): string {
  return `Read packet/prompt.md in this directory and do exactly what it says. This is attempt ${attemptId(identity)}.`;
}

/** Build the packet, the prompt and the argv of one step. Nothing is written. */
function buildStep(
  deps: Deps,
  asm: Assembly,
  step: StepSetup,
  plan: StepPlan,
  attempt: number,
  /** What the host rejected in earlier attempts at this step for the same inputs. */
  rejectedBefore: readonly string[] = [],
): {
  runId: string;
  nonce: string;
  candidateDir: string;
  packet: WorkPacket;
  package_sha256: string;
  prompt: string;
  argv: string[];
} {
  const now = deps.now().toISOString();
  const runId = `${now.slice(0, 10).replaceAll("-", "")}-draft-${step.def.id}-${deps.randomHex(8)}`;
  const nonce = deps.randomHex(32);
  const candidateDir = candidateRel(asm.round, attempt);
  const view = asm.standard ? standardView(asm.standard) : null;
  const draft: PacketDraft = {
    round: asm.round,
    step: step.def.id,
    rounds: { used: asm.round, max: asm.cap.max_rounds },
    ...draftBounds(),
    modules: asm.modules.switches,
    material: plan.material,
    ...(plan.reaction ? { reaction: plan.reaction } : {}),
    ...(plan.ownText ? { own_text: plan.ownText } : {}),
    ...(plan.earlier ? { earlier: plan.earlier } : {}),
    ...(plan.feedback ? { feedback: plan.feedback } : {}),
    ...(plan.seeds ? { seeds: plan.seeds } : {}),
    ...(plan.brief ? { brief: plan.brief } : {}),
    ...(plan.stances ? { stances: plan.stances } : {}),
    ...(plan.fill ? { fill: { ...plan.fill, today: now.slice(0, 10) } } : {}),
    ...(plan.recheck ? { recheck: plan.recheck } : {}),
    ...(plan.fetched ? { fetched: plan.fetched } : {}),
    ...(plan.techniques ? { techniques: plan.techniques } : {}),
    ...(plan.reframe ? { reframe: plan.reframe } : {}),
    ...(plan.baseChanges ? { base_changes: plan.baseChanges } : {}),
    ...(plan.rewrite ? { rewrite: plan.rewrite } : {}),
    ...(plan.series ? { series: plan.series } : {}),
    ...(rejectedBefore.length > 0 ? { rejected_before: [...rejectedBefore] } : {}),
  };
  const { packet, package_sha256 } = buildDraftPacket({
    runId,
    round: asm.round,
    attempt,
    nonce,
    story: asm.story.id,
    step: step.def,
    expectedRevision: asm.story.revision,
    route: step.route,
    // The writer's own rule comes last, after the project's: it names the gaps listed in the prompt.
    hardRules:
      step.def.id === "write"
        ? [...step.composition.hard_rules, EXPLAIN_OR_LEAVE_OUT]
        : step.composition.hard_rules,
    skills: step.skills,
    goal: { id: asm.goal.id, answers: asm.goal.answers, recorded_at: asm.goal.recorded_at },
    topic: asm.topic,
    genre: packetGenre(asm.genre),
    draft,
    inputs: plan.inputs,
    reviewTargets: plan.reviewTargets.map(stripRun),
    candidateDir,
    ...(view && asm.standard
      ? { standard: { view, sha256: standardDigest(asm.standard), input: "standard" } }
      : {}),
  });
  const shape =
    step.def.id === "review"
      ? draftReviewShape({
          bars: view !== null,
          feedback: plan.feedback?.entries ?? [],
          reader: plan.brief !== undefined,
          baseDraft: hasBaseDraft(asm),
          reframe: plan.reframe?.terms ?? [],
        })
      : step.def.id === "write" && hasBaseDraft(asm)
        ? WRITE_SHAPE_WITH_BASE
        : step.def.id === "align" && asm.rewrite
          ? alignmentShape({
              continuity: asm.rewrite.series !== null,
              camera: asm.rewrite.cinematography !== null,
              shotBook: asm.rewrite.cinematography?.shot_book != null,
              videoPrompt: asm.rewrite.video_prompt !== null,
              ...(plan.scenes ? { scenes: plan.scenes } : {}),
            })
          : step.def.id === "rewrite" && asm.rewrite?.video_prompt
            ? REWRITE_SCRIPT_SHAPE_VIDEO
            : step.def.id === "cinematography" && asm.rewrite?.video_prompt
              ? `${step.def.shape}\n\nKeep the writer's piece section and every scene's beats and dialogue exactly as written; they are part of ${SCRIPT_FILE} too, and the host checks.`
              : step.def.shape;
  const prompt = renderPrompt(packet, shape);
  const argv = adapterFor(step.route.kind).buildArgv({
    model: step.route.model,
    effort: step.route.effort,
    permissionMode: resolvePermissionMode(step.route.permission_mode),
    permissions: { sandbox: "agent-default", network: step.def.network },
    firstMessage: firstMessageFor({ run_id: runId, round: asm.round, attempt }),
    cwd: runDirOf(asm.project, runId),
  });
  return { runId, nonce, candidateDir, packet, package_sha256, prompt, argv };
}

/** Thrown when a step of a round could not be finished; the round stays open and can be run again. */
function stepFailed(code: string, lines: string[], details?: unknown): BungoError {
  return checkFailed(code, lines.join("\n"), details);
}

/** How a run is talked about while the host starts it and waits for it. */
interface RunTalk {
  /** Short tag in front of a progress line: "write", "review", "extract". */
  tag: string;
  /** What the work is called in a sentence: "write step", "reading of your words". */
  what: string;
  /** The command that picks the work up again. */
  again: string;
  /** What a person can count on when they run it again. */
  kept: string;
  /** The error code when what was handed in is rejected. */
  rejected: string;
}

/**
 * A run that is still in flight, made sure of. When its start was never
 * confirmed, its terminal is looked for by label before anything is decided:
 * found, the run goes on; not found, it never started.
 */
async function reconcileInFlight<T extends AnyRun>(
  deps: Deps,
  project: Project,
  hc: HcClient,
  found: T | null,
): Promise<T | null> {
  if (!found || found.terminal.address !== undefined) return found;
  const terminal = (
    await retryUnavailable(() => hc.list(startLabels(found)), deps, watchOptions(project).pollMs)
  )[0];
  if (terminal) {
    return saveRun(
      project,
      { ...found, terminal: { ...found.terminal, address: terminal.address } },
      "dispatched",
      `reconciled: found terminal ${terminal.address} by label`,
      deps.now().toISOString(),
    );
  }
  saveRun(
    project,
    found,
    "failed",
    "reconciled: hc has no terminal for this attempt; it never started",
    deps.now().toISOString(),
  );
  return null;
}

/** A run whose inputs changed since it was started: its result would be about something else, so it is ended. */
async function endStaleRun(
  deps: Deps,
  project: Project,
  hc: HcClient,
  run: AnyRun,
  talk: RunTalk,
): Promise<void> {
  const address = run.terminal.address;
  const notEnded = address !== undefined ? await endTerminal(deps, project, hc, address) : null;
  saveRun(
    project,
    run,
    "failed",
    `what the step is given changed since this run was started; ${address !== undefined ? endedText(address, notEnded) : "it had no terminal"}`,
    deps.now().toISOString(),
  );
  say(deps, `${talk.tag}: run ${run.run_id} was started from other inputs; ended it`);
}

/** Start a prepared run and make sure the agent is at work, or fail with what is on its screen. */
async function launchChecked<T extends AnyRun>(
  deps: Deps,
  project: Project,
  hc: HcClient,
  prepared: T,
  talk: RunTalk,
  watch?: WatchOptions,
): Promise<T> {
  say(deps, `${talk.tag}: starting ${routeText(prepared.route)}, attempt ${prepared.attempt}`);
  const run = await launchRun(deps, project, hc, prepared, watch);
  for (const warning of run.warnings)
    if (!prepared.warnings.includes(warning)) say(deps, `${talk.tag}: warning: ${warning}`);
  if (run.state === "delivery_uncertain") {
    throw notReady(
      "delivery_uncertain",
      `The connection to hc dropped while the ${talk.what} was starting. It may or may not be running. Run \`${talk.again}\` again: it looks for the terminal before it starts anything.`,
      { run_id: run.run_id },
    );
  }
  if (run.state !== "dispatched") {
    throw stepFailed(
      run.start_prompt !== undefined ? "agent_trust_prompt" : "agent_not_started",
      [
        `The ${talk.what} did not start, so bungo is not waiting for it.`,
        ...notStartedLines(run),
        `Fix the cause and run \`${talk.again}\` again; ${talk.kept}.`,
      ],
      {
        run_id: run.run_id,
        agent: run.route.kind,
        screen: run.start_screen ?? [],
        ...(run.start_prompt !== undefined ? { prompt: run.start_prompt } : {}),
        ...(run.start_failures !== undefined ? { start_failures: run.start_failures } : {}),
        ...(run.limits !== undefined ? { limits: run.limits } : {}),
      },
    );
  }
  say(
    deps,
    `${talk.tag}: at work in terminal ${run.terminal.address}${run.terminal.trust_confirmed === true ? " (confirmed its folder-trust dialog for this run dir)" : ""}`,
  );
  return run;
}

/**
 * Wait for a run that is at work, then check what it left exactly as
 * `collect` does and freeze it. Returns the held run, or fails with what a
 * person needs to know; the run can always be picked up again.
 */
async function awaitHeld<T extends AnyRun>(
  deps: Deps,
  project: Project,
  hc: HcClient,
  started: T,
  talk: RunTalk,
  spec: Pick<CollectSpec<T>, "required" | "optional" | "contract" | "environment">,
  given?: WatchOptions,
): Promise<{ run: T; frozen: string }> {
  let run = started;
  const watch = given ?? watchFor(project, run);
  const address = run.terminal.address as string;
  const waited = await waitForResult(
    hc,
    {
      address,
      runId: run.run_id,
      candidateDir: path.join(run.run_dir, ...run.candidate_dir.split("/")),
    },
    deps,
    {
      timeoutMs: watch.waitTimeoutMs,
      pollMs: watch.pollMs,
      onWaiting: (ms) => say(deps, `${talk.tag}: still at work (${Math.round(ms / 60000)} min)`),
    },
  );
  if (waited.outcome === "timeout") {
    const waited = Math.round(watch.waitTimeoutMs / 1000);
    const story = "story" in run && typeof run.story === "string" ? run.story : null;
    const command = timeoutCommandOf(run);
    const longer = [
      ...(command !== null ? [`--wait-timeout <seconds> on ${command} for one run`] : []),
      ...(story !== null
        ? [
            `for this story, bungo story limits --story ${story} --wait-timeout <seconds> --decided-by person --relayed-from "<where>" --verbatim "<their words>"`,
          ]
        : []),
      `for the project, "timeouts": {"wait_seconds": <seconds>} in a rules layer`,
    ];
    throw notReady(
      "still_working",
      `The ${talk.what} is still working after ${secondsText(waited)}, the wait cap (${watch.from.wait}) (run ${run.run_id}, terminal ${address}). It was left running. Run \`${talk.again}\` again to keep waiting for it. To give up on it instead, end its terminal (\`hc kill ${address}\`) and run the same command again: a new attempt is started.\n` +
        `To wait longer: ${longer.join("; ")}.`,
      { run_id: run.run_id, wait_seconds: waited, from: watch.from.wait },
    );
  }
  if (waited.outcome === "stopped_without_result") {
    // The agent says it is no longer working and left no result: it will not
    // write one on its own. End it, so the next run can start a new attempt.
    const screen = screenTail(
      await hc.read(address, 0).then(
        (r) => r.text,
        () => "",
      ),
    );
    const notEnded = await endTerminal(deps, project, hc, address);
    run = saveRun(
      project,
      { ...run, start_screen: screen, ...(notEnded !== null ? { left_running: address } : {}) },
      "failed",
      `the agent stopped (${waited.terminal?.status ?? "no status"}) without a result file for this attempt; ${endedText(address, notEnded)}`,
      deps.now().toISOString(),
    );
    throw stepFailed(
      "no_result",
      [
        `The ${talk.what} stopped without a result (run ${run.run_id}); ${endedText(address, notEnded)}.`,
        ...(screen.length > 0
          ? ["What was on the agent's screen:", ...screen.map((line) => `  | ${line}`)]
          : []),
        `Run \`${talk.again}\` again for another attempt; ${talk.kept}.`,
      ],
      { run_id: run.run_id, screen },
    );
  }
  if (waited.outcome === "ended_without_result") {
    const failure = bootFailure(deps, run, watch, waited.terminal);
    if (failure !== null) {
      // Its screen changed, so it looked started, but it ended while booting
      // and left nothing: a boot error like any other (D-60).
      const screen = screenTail(
        await hc.read(address, 0).then(
          (r) => r.text,
          () => "",
        ),
      );
      const notEnded = await endTerminal(deps, project, hc, address);
      const boot: StartFailure = { ...failure, screen };
      run = { ...run, start_failures: [...(run.start_failures ?? []), boot] };
      if ((run.start_failures ?? []).length === 1) {
        run = prepareStartAgain(deps, project, run, boot, endedText(address, notEnded, true));
        run = await launchChecked(deps, project, hc, run, talk, given);
        return awaitHeld(deps, project, hc, run, talk, spec, given);
      }
      // It never started: it is not an attempt that spent anything (the
      // fill module's cap counts only runs an agent took up).
      const { started_by: _seen, ...terminal } = run.terminal;
      run = saveRun(
        project,
        { ...run, terminal, start_screen: screen },
        "failed",
        `the agent did not start, twice: ${(run.start_failures ?? []).map(startFailureText).join("; then ")}; ${endedText(address, notEnded, true)}`,
        boot.at,
      );
      throw stepFailed(
        "agent_not_started",
        [
          `The ${talk.what} did not start, so bungo is not waiting for it.`,
          ...notStartedLines(run),
          `Fix the cause and run \`${talk.again}\` again; ${talk.kept}.`,
        ],
        {
          run_id: run.run_id,
          agent: run.route.kind,
          screen,
          start_failures: run.start_failures ?? [],
          ...(run.limits !== undefined ? { limits: run.limits } : {}),
        },
      );
    }
    run = saveRun(
      project,
      run,
      "failed",
      `terminal ended (${waited.terminal?.state ?? "gone"}) without a result file for this attempt`,
      deps.now().toISOString(),
    );
    throw stepFailed("no_result", [
      `The ${talk.what} ended without a result (run ${run.run_id}).`,
      `Run \`${talk.again}\` again for another attempt; ${talk.kept}.`,
    ]);
  }
  const checked = verifyAndFreeze(deps, project, run, spec);
  if (hcConfig(project).keep_terminals !== true) {
    const notEnded = await endTerminal(deps, project, hc, address);
    // A rejected run whose terminal could not be ended keeps it on its
    // record (D-76), so a camera round that then fails names it in
    // still_running. A held run is left as it was.
    if (notEnded !== null && checked.problems.length > 0)
      checked.run = saveRun(
        project,
        { ...checked.run, left_running: address },
        checked.run.state,
        endedText(address, notEnded),
        deps.now().toISOString(),
      );
  }
  if (checked.problems.length > 0) {
    throw stepFailed(
      talk.rejected,
      [
        `What the ${talk.what} handed in was rejected (run ${run.run_id}):`,
        ...checked.problems.map((p) => `  - ${p}`),
        `What it handed in is still there to read: ${path.join(run.run_dir, ...run.candidate_dir.split("/"))}`,
        `Run \`${talk.again}\` again for another attempt; ${talk.kept}.`,
      ],
      checked.problems,
    );
  }
  say(deps, `${talk.tag}: done, verified and held (tree ${(checked.tree as string).slice(0, 12)})`);
  return { run: checked.run, frozen: checked.frozen as string };
}

/**
 * A run that looked started only because its screen changed, and whose
 * program then ended within the start timeout of that, leaving nothing in
 * its candidate dir, failed while booting (D-60). Null otherwise: an agent
 * that said it was working, wrote a file, or ran longer than the start
 * timeout ended without a result, which is not a failed start.
 */
function bootFailure(
  deps: Deps,
  run: AnyRun,
  watch: WatchOptions,
  terminal: HcTerminal | null,
): Omit<StartFailure, "screen"> | null {
  if (run.terminal.started_by !== "screen" || terminal === null || terminal.state === "live")
    return null;
  if ((run.start_failures ?? []).length >= 2) return null;
  if (filesIn(path.join(run.run_dir, ...run.candidate_dir.split("/"))).length > 0) return null;
  const seen = run.history.findLast((h) => h.note.startsWith("the agent started"));
  if (!seen) return null;
  const at = deps.now();
  const after = at.getTime() - new Date(seen.at).getTime();
  if (after > watch.startTimeoutMs) return null;
  return {
    at: at.toISOString(),
    terminal: terminal.address,
    kind: "boot_error",
    reason: `the program ended before it produced anything (${terminal.state}${terminal.exit_code !== null ? `, exit ${terminal.exit_code}` : ""}), after its screen had changed`,
    waited_seconds: Math.max(0, Math.round(after / 1000)),
  };
}

/** The agent timeouts of a round: the command's own for this run, else the layers', the config's and the defaults. */
function limitsOf(asm: Assembly): WatchOptions {
  return asm.limits ?? watchOptions(asm.project, asm.layers);
}

/** The reviewer's camera check that asks for a camera round (D-73). */
type CameraRoundReview = { fit: string; notes: string; breaks: string[] };

/**
 * Why a camera round did not finish (D-73), in plain words for the record:
 * never the step's own advice to run the command again, which would start
 * a new rewrite rather than finish this one. A start that failed is told
 * by its run's own note (D-75), which says why and what became of its
 * terminal.
 */
function cameraRoundFailure(
  working: "cinematography" | "align",
  error: unknown,
  note?: string,
): string {
  const who = working === "cinematography" ? "the cinematographer" : "the reviewer";
  if (error instanceof HcTransportError || error instanceof HcRpcError)
    return `the connection to hc was lost while ${who} worked (${error.message})`;
  const failure = error as BungoError;
  const details = failure.details as { wait_seconds?: unknown } | string[] | undefined;
  if (failure.code === "still_working")
    return `${who} did not finish within ${!Array.isArray(details) && typeof details?.wait_seconds === "number" ? `${details.wait_seconds} s, ` : ""}the wait cap`;
  if (failure.code === "delivery_uncertain")
    return `the connection to hc dropped while ${who} was starting`;
  if (Array.isArray(details) && details.every((d) => typeof d === "string") && details.length > 0)
    return `${who}'s pass was rejected: ${details.join("; ")}`;
  if (note !== undefined) return `${who}'s pass did not finish: ${note}`;
  return `${who}'s pass did not finish (${failure.code})`;
}

/**
 * End what a camera round that did not finish left running (D-73, D-75).
 * Every run the round started that is still in flight is ended and marked
 * failed with the round's reason: by its terminal when it has one, else
 * found by its start labels, as a run is reconciled. When the connection
 * was lost, a new one is opened for this, since a closed client answers
 * nothing. A run whose terminal could not be ended or found, or that was
 * left running at its start, is returned as a line that says so and how
 * to end it, for the record and the person.
 */
async function endRoundRuns(
  deps: Deps,
  project: Project,
  hc: HcClient,
  runs: readonly DraftRunFile[],
  reason: string,
  lost: boolean,
): Promise<string[]> {
  const left: string[] = runs.flatMap((run) =>
    run.left_running !== undefined
      ? [
          `Terminal ${run.left_running} could not be ended and may still be running: end it with \`hc kill ${run.left_running}\`.`,
        ]
      : [],
  );
  const flying = runs.filter((r) => IN_FLIGHT.includes(r.state));
  if (flying.length === 0) return left;
  let client: HcClient | null = hc;
  let fresh: HcClient | null = null;
  if (lost) {
    try {
      fresh = await deps.connectHc(hcConfig(project));
      client = fresh;
    } catch {
      client = null;
    }
  }
  try {
    for (const run of flying) {
      const labels = Object.entries(startLabels(run))
        .map(([k, v]) => `${k}=${v}`)
        .join(", ");
      let address = run.terminal.address;
      let note: string;
      if (client === null) {
        note = `hc could not be reached to end it; it may still be running (${address !== undefined ? `terminal ${address}` : `the terminal labelled ${labels}`})`;
        left.push(
          address !== undefined
            ? `Terminal ${address} may still be running: end it with \`hc kill ${address}\`.`
            : `The terminal labelled ${labels} may still be running: find it in hc and end it.`,
        );
      } else {
        let lookup: string | null = null;
        if (address === undefined) {
          const reach = client;
          try {
            address = (
              await retryUnavailable(
                () => reach.list(startLabels(run)),
                deps,
                watchOptions(project).pollMs,
              )
            )[0]?.address;
          } catch (error) {
            lookup = error instanceof Error ? error.message : String(error);
          }
        }
        if (address !== undefined) {
          const notEnded = await endTerminal(deps, project, client, address);
          note = endedText(address, notEnded);
          if (notEnded !== null)
            left.push(
              `Terminal ${address} may still be running: end it with \`hc kill ${address}\`.`,
            );
        } else if (lookup !== null) {
          note = `its terminal could not be looked up (${lookup}); it may still be running (the terminal labelled ${labels})`;
          left.push(
            `The terminal labelled ${labels} may still be running: find it in hc and end it.`,
          );
        } else note = "hc has no terminal for this attempt; it never started";
      }
      saveRun(project, run, "failed", `${reason}; ${note}`, deps.now().toISOString());
    }
  } finally {
    await fresh?.close().catch(() => undefined);
  }
  return left;
}

/**
 * Run one step of a round to a held, verified candidate: reuse a result that
 * was already collected for the same inputs, pick up a run that is still in
 * flight, or dispatch a new attempt and wait for it.
 */
async function runStep(
  deps: Deps,
  hc: HcClient,
  asm: Assembly,
  step: StepSetup,
  held: ReadonlyMap<DraftStepId, HeldStep>,
): Promise<HeldStep> {
  const project = asm.project;
  const name = step.def.id;
  const talk: RunTalk = {
    tag: name,
    what: `${name} step`,
    again: (asm.series ?? asm.rewrite)?.again ?? `bungo draft --story ${asm.story.id}`,
    kept: `steps that are already done are kept${
      asm.series || asm.rewrite
        ? `; with --fresh a new ${asm.series ? "bible" : "rewrite"} is started and none of them is used`
        : ""
    }`,
    rejected: "draft_step_rejected",
  };
  const plan = planStep(asm, step, held);
  // Runs of a rewrite are its own, even when a draft round has the same
  // number: a rewrite run carries its rewrite id, a draft run carries none.
  // Runs of a series draft are its own the same way, by its series id.
  const earlier = listDraftRuns(project, asm.story.id).filter(
    (r) =>
      r.round === asm.round &&
      r.step === name &&
      (asm.series
        ? r.series_id === asm.series.id
        : asm.rewrite
          ? r.rewrite_id === asm.rewrite.id
          : r.rewrite_id === undefined && r.series_id === undefined),
  );
  const reusable = earlier.findLast(
    (r) => r.state === "held" && r.tree_sha256 !== undefined && r.inputs_sha256 === plan.sha256,
  );
  if (reusable) {
    const frozen = frozenDir(project, reusable.run_id);
    if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
      say(deps, `${name}: using the result already collected (run ${reusable.run_id})`);
      return { run: reusable, frozen };
    }
  }
  let run = await reconcileInFlight(
    deps,
    project,
    hc,
    earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null,
  );
  if (run && run.inputs_sha256 !== plan.sha256) {
    // What this step is given changed since that run was started (a new
    // reaction, another topic, a rewritten draft). Its result would be about
    // something else, so it is ended and the step starts again.
    await endStaleRun(deps, project, hc, run, talk);
    run = null;
  }
  if (run) {
    say(deps, `${name}: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
  } else {
    const attempt = earlier.length + 1;
    // A later attempt at any step is told what the host rejected in the
    // earlier ones for the same inputs, so it does not hand the same thing in
    // again: the validator's own words, most recent first, bounded.
    const rejectedBefore = rejectedEarlier(earlier, plan.sha256);
    const built = buildStep(deps, asm, step, plan, attempt, rejectedBefore);
    const warnings: string[] = [];
    const { runDir, discoverable, candidateBind } = prepareRunDir(
      deps,
      project,
      adapterFor(step.route.kind),
      {
        runId: built.runId,
        candidateDir: built.candidateDir,
        packet: built.packet,
        prompt: built.prompt,
        texts: plan.texts,
        copies: plan.copies,
        skills: step.skills,
        lock: asm.lock,
        sources: asm.sources,
      },
      warnings,
    );
    const at = deps.now().toISOString();
    const identity = { run_id: built.runId, round: asm.round, attempt };
    const prepared: DraftRunFile = {
      schema: "bungo-draft-run/v1",
      run_id: built.runId,
      story: asm.story.id,
      step: name,
      stage: step.def.stage,
      role: step.def.role,
      round: asm.round,
      attempt,
      nonce: built.nonce,
      package_sha256: built.package_sha256,
      inputs_sha256: plan.sha256,
      state: "prepared",
      created_at: at,
      updated_at: at,
      run_dir: runDir,
      candidate_dir: built.candidateDir,
      route: built.packet.route,
      argv: built.argv,
      terminal: {
        name: terminalName(`draft-${name}`, built.runId, asm.round, attempt),
        labels: {
          ...hcConfig(project).labels,
          bungo_run: built.runId,
          bungo_attempt: attemptId(identity),
          bungo_story: asm.story.id,
          bungo_stage: asm.series ? "series" : asm.rewrite ? "rewrite" : "draft",
          bungo_step: name,
          bungo_role: step.def.role,
        },
      },
      skills: step.skills,
      inputs: built.packet.inputs,
      review_targets: plan.reviewTargets,
      goal_id: asm.goal.id,
      ...(name === "brief" ? { goal_answers: { ...asm.goal.answers } } : {}),
      bar_ids: asm.standard && name === "review" ? asm.standard.bars.map((b) => b.id) : [],
      variant_ids: plan.variantIds,
      ...(name === "review" && plan.feedback ? { feedback_entries: plan.feedback.entries } : {}),
      ...(name === "review" && plan.reframe ? { reframe_terms: plan.reframe.terms } : {}),
      ...(name === "review" && plan.brief ? { reader_value: true } : {}),
      ...((name === "write" || name === "review") && hasBaseDraft(asm) ? { base_draft: true } : {}),
      ...(asm.rewrite
        ? { rewrite_id: asm.rewrite.id, request_sha256: asm.rewrite.request_sha256 }
        : {}),
      ...(asm.series
        ? { series_id: asm.series.id, request_sha256: asm.series.request_sha256 }
        : {}),
      ...(plan.fill ? { fill_gaps: plan.fill.gaps } : {}),
      ...((name === "cinematography" || name === "align") && plan.rewrite?.cinematography
        ? { vfx_techniques: plan.rewrite.cinematography.vfx_techniques }
        : {}),
      ...((name === "cinematography" || name === "align") && asm.rewrite?.cinematography?.shot_book
        ? {
            shot_book: {
              lock_cards: asm.rewrite.cinematography.shot_book.lock_cards.path,
              lock_cards_sha256: asm.rewrite.cinematography.shot_book.lock_cards.sha256,
              transition_kinds: asm.rewrite.cinematography.shot_book.transition_kinds,
              reference_image_inputs: asm.rewrite.cinematography.reference_images.map(
                (image, i) => `reference-images/${i + 1}-${path.basename(image.path)}`,
              ),
            },
          }
        : {}),
      ...((name === "rewrite" || name === "cinematography" || name === "align") &&
      asm.rewrite?.video_prompt
        ? {
            video_prompt: {
              card_ids: asm.rewrite.video_prompt.slots.cards.map((card) => card.id),
              ...(asm.rewrite.video_prompt.slots.negatives.length > 0
                ? { standing_negatives: true }
                : {}),
              // The writer states a camera only when no cinematographer follows it.
              require_camera: name !== "rewrite" || asm.rewrite.cinematography === null,
            },
          }
        : {}),
      ...(plan.recheck ? { recheck_ids: plan.recheck.gaps.map((gap) => gap.id) } : {}),
      discoverable,
      candidate_bind: candidateBind,
      warnings,
      history: [{ at, state: "prepared", note: "intent saved before contacting hc" }],
    };
    writeJson(stateFile(project, built.runId), prepared);
    run = await launchChecked(deps, project, hc, prepared, talk, limitsOf(asm));
  }
  return awaitHeld(deps, project, hc, run, talk, draftCollectSpec(project, run), limitsOf(asm));
}

/** How many problems of earlier attempts the next one is shown. */
const MAX_REJECTED_SHOWN = 12;
/** How long one of them may be when it is shown: a problem may quote what the agent handed in. */
const MAX_REJECTED_LINE = 500;

/**
 * What the host rejected in the earlier attempts at a step of this round for
 * exactly these inputs: the validator's messages, most recent attempt first,
 * each once, at most MAX_REJECTED_SHOWN of them, each cut to
 * MAX_REJECTED_LINE characters. They are the host's own words; an attempt
 * made for other inputs is about something else and is not shown.
 */
function rejectedEarlier(earlier: readonly DraftRunFile[], inputs: string): string[] {
  const shown: string[] = [];
  for (const run of [...earlier].reverse()) {
    if (run.state !== "invalid" || run.inputs_sha256 !== inputs) continue;
    for (const problem of run.problems ?? []) {
      const line =
        problem.length > MAX_REJECTED_LINE
          ? `${problem.slice(0, MAX_REJECTED_LINE - 1)}…`
          : problem;
      const labelled = `attempt ${run.attempt}: ${line}`;
      if (!shown.some((s) => s.endsWith(`: ${line}`))) shown.push(labelled);
      if (shown.length >= MAX_REJECTED_SHOWN) return shown;
    }
  }
  return shown;
}

/**
 * The attempts at one step of the fill module that count against the
 * project's cap, for exactly what the step is given now: every run an agent
 * took up that ended with nothing the host could use. A run that never
 * started is not one: nothing was fetched and nothing was spent.
 */
function spentAttempts(asm: Assembly, step: StepSetup, inputs: string): DraftRunFile[] {
  return listDraftRuns(asm.project, asm.story.id).filter(
    (r) =>
      r.round === asm.round &&
      r.step === step.def.id &&
      r.inputs_sha256 === inputs &&
      (r.state === "invalid" || (r.state === "failed" && r.terminal.started_by !== undefined)),
  );
}

/**
 * Run a step of the fill module under the project's cap on attempts
 * (`fill.max_attempts`). An attempt whose result the host rejects, or that
 * ends without one, is followed by another until the cap is reached; then
 * null is returned and the round goes on without it. Nothing here stops a
 * round: a gap nobody could fill stays a gap. What does stop it is what stops
 * any step: an agent that cannot be started, or a lost connection.
 */
async function runCapped(
  deps: Deps,
  hc: HcClient,
  asm: Assembly,
  step: StepSetup,
  held: ReadonlyMap<DraftStepId, HeldStep>,
): Promise<{ done: HeldStep | null; attempts: number }> {
  const name = step.def.id;
  const max = asm.fill?.max_attempts ?? 0;
  const inputs = planStep(asm, step, held).sha256;
  const live = (): boolean =>
    listDraftRuns(asm.project, asm.story.id).some(
      (r) =>
        r.round === asm.round &&
        r.step === name &&
        r.inputs_sha256 === inputs &&
        (IN_FLIGHT.includes(r.state) ||
          ((r.state === "held" || r.state === "adopted") && r.tree_sha256 !== undefined)),
    );
  for (;;) {
    const spent = spentAttempts(asm, step, inputs).length;
    if (spent >= max && !live()) {
      say(
        deps,
        `${name}: ${spent} attempt(s) handed in nothing usable, which is all the project allows (fill.max_attempts = ${max}, ${asm.fill?.from ?? ""}); the round goes on without it`,
      );
      return { done: null, attempts: spent };
    }
    try {
      const done = await runStep(deps, hc, asm, step, held);
      return { done, attempts: spentAttempts(asm, step, inputs).length + 1 };
    } catch (error) {
      if (
        !(error instanceof BungoError) ||
        (error.code !== "draft_step_rejected" && error.code !== "no_result")
      )
        throw error;
      // Shown, and counted: the loop looks at the cap again before another attempt.
      for (const line of error.message.split("\n").filter((l) => !l.startsWith("Run `")))
        say(deps, `${name}: ${line}`);
    }
  }
}

/** Write the fetched material file into the story's evidence and attach it; a file already attached is left as it is. */
function attachFetched(
  deps: Deps,
  asm: Assembly,
  done: HeldStep,
  text: string,
  outcomes: readonly FillOutcome[],
): { name: string; sha256: string } {
  const digest = sha256(text);
  const have = asm.material.find((m) => m.sha256 === digest && m.fetched_round === asm.round);
  if (have) return { name: have.name, sha256: digest };
  const project = asm.project;
  const base = fetchedName(asm.round);
  const rel = `${materialRel(asm.story.id)}/${digest.slice(0, 12)}-${base}`;
  const copy = path.join(project.root, ...rel.split("/"));
  writeFileAtomic(copy, text);
  if (hashFile(copy) !== digest)
    throw conflict(
      "material_changed",
      `The fetched material "${base}" changed while it was written.`,
    );
  const name = uniqueName(base, new Set(asm.material.map((m) => m.name)));
  const filled = outcomes.filter((o) => o.status === "filled");
  const sources = new Map<string, FetchedProvenance["sources"][number]>();
  for (const passage of filled.flatMap((o) => o.passages))
    sources.set(passage.source.url, {
      url: passage.source.url,
      title: passage.source.title,
      retrieved_at: passage.source.retrieved_at,
      snapshot_sha256: passage.source.snapshot_sha256,
    });
  const bytes = Buffer.byteLength(text, "utf8");
  const entry: StoryMaterial = {
    name,
    kind: FETCHED_KIND,
    sha256: digest,
    bytes,
    path: rel,
    from: `fill step of draft round ${asm.round} (run ${done.run.run_id})`,
    added_at: deps.now().toISOString(),
    fetched: {
      round: asm.round,
      run_id: done.run.run_id,
      attempt_id: attemptId(done.run),
      tree_sha256: done.run.tree_sha256 as string,
      gaps: filled.map((o) => o.id),
      sources: [...sources.values()],
    },
  };
  const current = loadStory(project, asm.story.id);
  asm.story = updateStory(project, asm.story.id, current.revision, (story) => ({
    ...story,
    material: [...(story.material ?? []), entry],
  }));
  asm.material.push({
    name,
    kind: FETCHED_KIND,
    sha256: digest,
    bytes,
    file: copy,
    rel,
    from: entry.from,
    fetched_round: asm.round,
  });
  return { name, sha256: digest };
}

/**
 * The fill step of a round: when the brief found gaps, send an agent to the
 * original sources for them, check every passage it hands in against the
 * copy of the source it saved, and attach what held as material. Sets
 * `asm.fetched`. Nobody is asked anything, and a gap that could not be
 * filled stays a gap.
 */
async function fillStep(
  deps: Deps,
  hc: HcClient,
  asm: Assembly,
  step: StepSetup,
  held: Map<DraftStepId, HeldStep>,
): Promise<void> {
  const caps = asm.fill;
  if (!caps) return;
  const gaps = gapsToFill(firstBrief(asm, held)?.claims ?? []);
  if (gaps.length === 0) {
    say(deps, "fill: the brief found no gap, so nothing is fetched");
    return;
  }
  const asked = gaps.slice(0, caps.max_gaps);
  const beyond = gaps.slice(caps.max_gaps);
  say(
    deps,
    `fill: sending an agent to the original sources for ${asked.length} gap(s)${beyond.length > 0 ? `; ${beyond.length} more are past what one fetch is given (fill.max_gaps = ${caps.max_gaps}) and stay gaps` : ""}`,
  );
  const { done, attempts } = await runCapped(deps, hc, asm, step, held);
  const outcomes = done
    ? checkedFill(done, asked)
    : asked.map((gap) =>
        unfetched(
          gap,
          "no_result",
          `${attempts} attempt(s) handed in nothing the host could use (fill.max_attempts = ${caps.max_attempts})`,
        ),
      );
  outcomes.push(
    ...beyond.map((gap) =>
      unfetched(
        gap,
        "not_attempted",
        `past the ${caps.max_gaps} gap(s) one fetch is given (fill.max_gaps)`,
      ),
    ),
  );
  let material: { name: string; sha256: string } | undefined;
  if (done) {
    held.set("fill", done);
    const text = renderFetched(
      { story: asm.story.id, round: asm.round, run_id: done.run.run_id },
      outcomes,
    );
    if (text !== null) material = attachFetched(deps, asm, done, text, outcomes);
  }
  asm.fetched = {
    state: done ? "fetched" : "nothing_usable",
    ...(done ? { run_id: done.run.run_id } : {}),
    attempts,
    caps: { max_attempts: caps.max_attempts, max_gaps: caps.max_gaps },
    gaps: outcomes,
    ...(material ? { material } : {}),
    // Until the re-check is held, nothing fetched has made a gap explained.
    recheck: material ? "nothing_usable" : "nothing_to_check",
  };
  for (const line of fillLines(asm.fetched, "now")) deps.progress(line);
}

/**
 * The re-check of a round: the gaps that got passages are checked again by
 * the brief's role, in its own run. Runs only when something was fetched.
 */
async function recheckStep(
  deps: Deps,
  hc: HcClient,
  asm: Assembly,
  step: StepSetup,
  held: Map<DraftStepId, HeldStep>,
): Promise<void> {
  const fill = asm.fetched;
  if (!fill?.material) return;
  const { done } = await runCapped(deps, hc, asm, step, held);
  if (!done) return;
  held.set("recheck", done);
  asm.fetched = { ...fill, recheck: "done" };
  const made = heldBrief(asm, held);
  if (made) for (const line of checkLines(made, { fill: asm.fetched })) deps.progress(line);
}

interface RoundContent {
  variants: Variant[];
  /** What the writer was not sure about, in its own words; empty when it named nothing. */
  openQuestions: string[];
  review: DraftReviewDoc;
  factCheck: FactCheckDoc | null;
  /** The feedback the round was written to answer; null for a round that had none. */
  feedback: FeedbackRecord | null;
  /** The host's own check of the source quotes behind the rhetorical lines. */
  rhetoric: AnchorLine[];
  /** The reader card and the material check the round was written from; null for a round that had none. */
  brief: RoundBrief | null;
  /** What the fill step came to; null when nothing was to fetch or the module was off. */
  fill: RoundFill | null;
  /** The terms the person confirmed that the round's writer and reviewer were given (D-27). */
  reframe: ReframeBriefTerm[];
}

/** Read a recorded round from the evidence the host filed, refusing bytes that changed since. */
function readRound(project: Project, record: DraftRecord, story: Story): RoundContent {
  const read = (step: DraftStepId): unknown => {
    const ref = record.runs.find((r) => r.step === step);
    if (!ref) return null;
    // The evidence in the project, or the host's own frozen copy of the same
    // bytes when the evidence was changed (reformatted, say). Never other bytes.
    const dir = [
      path.join(project.root, ...ref.evidence.split("/"), "candidate"),
      frozenDir(project, ref.run_id),
    ].find((candidate) => candidateDigest(scanDir(candidate)) === ref.tree_sha256);
    if (dir === undefined) {
      throw conflict(
        "evidence_changed",
        `The evidence of the ${step} step of round ${record.round} (${ref.evidence}) no longer matches its recorded digest, and the host has no other copy of those bytes. It will not be used.`,
      );
    }
    return readCandidateJson(dir, draftStep(step).required[0] ?? "");
  };
  const written = read("write");
  return {
    variants: variantsOf(written),
    openQuestions: openQuestionsOf(written),
    review: read("review") as DraftReviewDoc,
    factCheck: read("fact-check") as FactCheckDoc | null,
    feedback:
      story.records.find(
        (r): r is FeedbackRecord => r.type === "feedback" && r.id === record.feedback,
      ) ?? null,
    rhetoric: record.rhetoric_check ?? [],
    brief: record.reader ? { reader: record.reader, claims: record.material_check ?? [] } : null,
    fill: record.fill ?? null,
    reframe: record.reframe?.terms ?? [],
  };
}

/** What the person is told about the fill step where the gaps are listed. */
type FillNote =
  /** The module is off: nothing is fetched. */
  | { fill: "off" }
  /** The module is on and the fetch comes next. */
  | { fill: "next"; caps: { max_gaps: number } }
  /** The fill step is done. */
  | { fill: RoundFill };

/**
 * The reader card, as the person reads it. Shown, never asked about: nothing
 * here waits for an answer.
 */
/** What a round left out without a source, as `--json`, `next` and `story show` give it. */
interface LeftOutView {
  round: number;
  draft: string;
  because: LeftOut["because"];
  gaps: { id: string; claim: string; who: string | null; missing: string }[];
}

function leftOutView(
  record: Pick<DraftRecord, "id" | "round" | "material_check" | "modules" | "fill" | "left_out">,
): LeftOutView | null {
  const out = leftOut(record);
  if (!out) return null;
  const claims = record.material_check ?? [];
  return {
    round: record.round,
    draft: record.id,
    because: out.because,
    gaps: out.gaps.map((id) => {
      const claim = claims.find((c) => c.id === id);
      return {
        id,
        claim: claim?.claim ?? "",
        who: claim?.who ?? null,
        missing: claim ? gapReason(claim) : "",
      };
    }),
  };
}

/** A round's list once the next step is a new round: history, with the material attached since. */
interface LeftOutHistory extends LeftOutView {
  /** Names of the story's material attached after the round was recorded. */
  material_added_since: string[];
}

/**
 * What a story's latest round left out, as `next` and `story show` give it.
 * `left_out` is the current list: the latest round's, while that round is
 * the one the person reads, has at the cap or accepted. Once the person has
 * reacted and a new round is what comes next, that list is no longer an
 * instruction for anyone: the next round gets a new brief from the material
 * as it is then, and its writer leaves out only what that brief finds
 * unexplained. The old list is then `previous_left_out`, history, with the
 * material attached since (docs/design/bungo-design.md D-19).
 */
function leftOutNow(
  story: Pick<Story, "material">,
  loop: DraftState,
): { left_out: LeftOutView | null; previous_left_out: LeftOutHistory | null } {
  const view = loop.latest ? leftOutView(loop.latest) : null;
  if (!view || !loop.latest || loop.next !== "draft")
    return { left_out: view, previous_left_out: null };
  const since = loop.latest.recorded_at;
  return {
    left_out: null,
    previous_left_out: {
      ...view,
      material_added_since: (story.material ?? [])
        .filter((m) => m.added_at > since)
        .map((m) => m.name),
    },
  };
}

/**
 * An earlier round's list, said as what it is: what that round left out
 * given the material it had, and not an order for the next writer.
 */
function leftOutHistoryLines(storyId: string, out: LeftOutHistory, prefix = ""): string[] {
  return [
    `${prefix}History: round ${out.round} left out ${out.gaps.length} gap(s), given the material it had then. Not an instruction for the next round: its brief checks the material again as it is then, and its writer leaves out only what that brief still finds unexplained.`,
    ...out.gaps.map(
      (gap) =>
        `${prefix}  - ${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${brief(gap.claim, 160)}`,
    ),
    out.material_added_since.length > 0
      ? `${prefix}  Material attached since round ${out.round}: ${out.material_added_since.join(", ")}.`
      : `${prefix}  No material was attached since round ${out.round}. To have one of these in the next round, attach material that explains it (bungo story add-material --story ${storyId} <file>)${out.because === "fill_off" ? ', or switch the fill module on in a rules layer ("modules": {"fill": true})' : ""} before you write it.`,
  ];
}

/**
 * The gaps a round left out, said so that nobody can take the round for one
 * where everything was fine: how many, which, why nothing filled them, and
 * what the person or their agent can do.
 */
function leftOutLines(storyId: string, out: LeftOutView, prefix = ""): string[] {
  const why =
    out.because === "fill_off"
      ? "the material names them and does not explain them, and nothing was fetched because the fill module is off"
      : "the material names them and does not explain them, and the fetch did not fill them";
  return [
    `${prefix}LEFT OUT: round ${out.round} dropped ${out.gaps.length} gap(s) without a source: ${why}. The writer was told to leave them out of every variant:`,
    ...out.gaps.map(
      (gap) =>
        `${prefix}  ✗ ${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${brief(gap.claim, 160)}`,
    ),
    `${prefix}  To have one in the piece, attach material that explains it (bungo story add-material --story ${storyId} <file>)${out.because === "fill_off" ? ', or switch the fill module on in a rules layer ("modules": {"fill": true}) so bungo fetches the sources' : ""}, then write the next round. If the piece does not need it, say so in your reaction (bungo feel --story ${storyId}).`,
  ];
}

function readerLines(made: RoundBrief): string[] {
  const reader = made.reader;
  return [
    "── Reader card (written by an agent from your goal and the material; not your words) ──",
    `Who reads it: ${reader.who}`,
    "Already knows:",
    ...reader.knows.map((line) => `  - ${line}`),
    "Should walk away with:",
    ...reader.takeaways.map((line, i) => `  ${i + 1}. ${line}`),
    `Rests on: ${reader.basis}`,
    "Nothing waits for you here. If the reader is someone else, say so when you say how the round reads; the next card is written from that.",
  ];
}

/** What the material explains and what it only names, with what the fill step did about each gap when it ran. */
function checkLines(made: RoundBrief, note: FillNote): string[] {
  const gaps = made.claims.filter((c) => c.status === "gap");
  const explained = made.claims.filter((c) => c.status === "explained");
  const stances = made.claims.filter((c) => c.status === "stance");
  const fill = typeof note.fill === "object" ? note.fill : null;
  const named = (claim: RoundBrief["claims"][number]): string =>
    `${claim.id} ${claim.who !== null ? `${claim.who}: ` : ""}${claim.claim}`;
  const lines = [
    fill
      ? "── Material check, after the fetch: what the material explains, and what it only names ──"
      : "── Material check: what the material explains, and what it only names ──",
  ];
  if (made.claims.length === 0)
    lines.push("The brief lists no stance, claim or term the piece leans on.");
  if (gaps.length > 0) {
    lines.push(`GAPS, named but not explained: ${gaps.length} of ${made.claims.length}`);
    for (const claim of gaps) {
      lines.push(
        `  ✗ ${named(claim)}`,
        `      missing: ${gapReason(claim)}`,
        `      looked in: ${claim.looked_in.length > 0 ? claim.looked_in.join(", ") : "nothing: no material is attached"}`,
      );
      if (claim.get !== undefined && claim.get !== "") lines.push(`      to get: ${claim.get}`);
      const tried = fill?.gaps.find((gap) => gap.id === claim.id);
      if (tried && fill) lines.push(`      fetch: ${fetchOutcome(tried, fill)}`);
    }
    if (note.fill === "off")
      lines.push(
        'Nothing was fetched for these: the fill module is off for this piece, and the writer is told to leave out what is only named. To have bungo send an agent to the original sources, switch it on in a rules layer ("modules": {"fill": true}). Or attach material that explains one yourself (bungo story add-material) and write another round.',
      );
    else if (note.fill === "next")
      lines.push(
        `bungo now sends an agent to the original sources for ${Math.min(gaps.length, note.caps.max_gaps)} of these. Nothing waits for you: what it fetches is shown next, and what stays a gap the writer leaves out.`,
      );
    else
      lines.push(
        "These are still gaps after the fetch, and the writer is told to leave them out. To have one in the piece, attach material that explains it (bungo story add-material) and write another round.",
      );
  } else if (made.claims.length > 0)
    lines.push(
      stances.length > 0
        ? "No gap: the material explains every claim listed, and the rest is your own stance."
        : "No gap: the material explains every claim listed.",
    );
  if (stances.length > 0) {
    lines.push(
      `Your own stance, kept (in your own words; needs no source, never a gap): ${stances.length}`,
    );
    for (const claim of stances)
      lines.push(
        `  ✓ ${named(claim)}`,
        `      ${claim.material ?? ""}: "${brief(claim.quote ?? "", 200)}"`,
      );
  }
  if (explained.length > 0) {
    lines.push(`Explained in the material: ${explained.length}`);
    for (const claim of explained)
      lines.push(
        `  ✓ ${named(claim)}`,
        `      ${claim.material ?? ""}: "${brief(claim.quote ?? "", 200)}"`,
      );
  }
  return lines;
}

/** What became of one gap in the fill step, in one line under the gap. */
function fetchOutcome(gap: FillOutcome, fill: RoundFill): string {
  if (gap.status === "filled")
    return fill.recheck === "done"
      ? `${gap.passages.length} passage(s) were fetched, and the re-check found they still do not explain it`
      : `${gap.passages.length} passage(s) were fetched; no re-check of them came back, so it stays a gap`;
  return `${UNFILLED_TEXT[gap.why ?? "other"]}${gap.note !== undefined && gap.note !== "" ? `: ${gap.note}` : ""}`;
}

/** The reader card and the material check together, as a round shows them. */
function briefLines(made: RoundBrief, note: FillNote): string[] {
  const fill = typeof note.fill === "object" ? note.fill : null;
  return [...readerLines(made), ...(fill ? fillLines(fill) : []), ...checkLines(made, note)];
}

/**
 * What the fill step fetched, gap by gap: the source, where in it, and the
 * passage; then what stayed unfilled and why, and what the host rejected.
 */
function fillLines(fill: RoundFill, when: "now" | "after" = "after"): string[] {
  const filled = fill.gaps.filter((gap) => gap.status === "filled");
  const unfilled = fill.gaps.filter((gap) => gap.status === "unfilled");
  const rejected = fill.gaps.flatMap((gap) => gap.rejected.map((r) => ({ gap: gap.id, ...r })));
  const named = (gap: FillOutcome): string =>
    `${gap.id} ${gap.who !== null ? `${gap.who}: ` : ""}${gap.claim}`;
  const lines = [
    "── Fetched for the gaps (by an agent, from the original sources; bungo found each passage in the copy of the source the agent saved, and did not open the sources itself) ──",
  ];
  if (fill.state === "nothing_usable")
    lines.push(
      `No fetch handed in a result the host could use in ${fill.attempts} attempt(s), which is all the project allows (fill.max_attempts = ${fill.caps.max_attempts}). Every gap stays a gap. To try again, raise fill.max_attempts in a rules layer and run the command again.`,
    );
  if (filled.length > 0) {
    lines.push(`Filled: ${filled.length} of ${fill.gaps.length} gap(s)`);
    for (const gap of filled) {
      lines.push(`  ✓ ${named(gap)}`);
      for (const passage of gap.passages)
        lines.push(
          `      source: ${passage.source.title}`,
          `      address: ${passage.source.url}`,
          `      ${passage.source.kind === "recording" ? "at" : "where"}: ${passage.where}  ·  fetched ${passage.source.retrieved_at}`,
          `      "${brief(passage.quote, 300)}"`,
        );
    }
  }
  if (unfilled.length > 0) {
    lines.push(`Not filled: ${unfilled.length} of ${fill.gaps.length} gap(s)`);
    for (const gap of unfilled)
      lines.push(
        `  ✗ ${named(gap)}`,
        `      ${UNFILLED_TEXT[gap.why ?? "other"]}${gap.note !== undefined && gap.note !== "" ? `: ${gap.note}` : ""}`,
      );
  }
  if (rejected.length > 0) {
    lines.push(`Rejected by bungo: ${rejected.length} passage(s)`);
    for (const passage of rejected)
      lines.push(
        `  ✗ ${passage.gap}: "${brief(passage.quote, 160)}"`,
        `      ${PASSAGE_PROBLEM_TEXT[passage.why]} (${passage.snapshot}, ${passage.url})`,
      );
  }
  if (fill.material)
    lines.push(
      `Attached to the story as material: ${fill.material.name} (kind ${FETCHED_KIND}), with the address of every source.`,
    );
  if (fill.material && when === "now")
    lines.push(
      "Next, the gaps that got passages are checked again, by another role in a run of its own. Nothing waits for you.",
    );
  else if (fill.material && fill.recheck === "nothing_usable")
    lines.push(
      "No re-check of the fetched passages came back, so no gap is marked explained from them. They are attached as material all the same.",
    );
  return lines;
}

/** What the reviewer says each paragraph gives the reader, with the rejected terms first and plain to see. */
function readerValueLines(content: RoundContent): string[] {
  const said = readerValueOf(content.review);
  if (said.length === 0) return [];
  const rejected = said.flatMap((item) =>
    item.rejected.map((term) => ({ variant: item.variant, ...term })),
  );
  const lines = ["── Reader value: what the reader on the card gains, paragraph by paragraph ──"];
  if (rejected.length > 0) {
    lines.push(`REJECTED, used without an explanation the reader can follow: ${rejected.length}`);
    for (const term of rejected)
      lines.push(
        `  ✗ ${term.variant}: "${term.term}" (${TERM_PROBLEM_TEXT[term.why]}), in the paragraph "${brief(term.starts, 60)}"`,
        `      ${term.note}`,
      );
  } else lines.push("No term, name or stance was rejected as unexplained.");
  for (const item of said) {
    const count = (gain: string): number => item.paragraphs.filter((p) => p.gain === gain).length;
    lines.push(
      `${item.variant}: ${item.paragraphs.length} paragraph(s): ${count("yes")} give the reader something, ${count("partly")} partly, ${count("no")} nothing`,
    );
    for (const paragraph of item.paragraphs)
      lines.push(`  [${paragraph.gain}] "${brief(paragraph.starts, 60)}": ${paragraph.note}`);
  }
  return lines;
}

/** What the reviewer says about each entry of the person's feedback, variant by variant. */
function feedbackAnswerLines(content: RoundContent): string[] {
  const feedback = content.feedback;
  const said = reviewFeedbackOf(content.review);
  if (!feedback || feedback.entries.length === 0 || said.length === 0) return [];
  const lines = [
    feedback.status === "confirmed"
      ? "── Your feedback, entry by entry: did each variant answer it? ──"
      : `── The replayed feedback, entry by entry (${feedback.source.kind === "replay" ? replayMark(feedback.source) : "not confirmed"}) ──`,
  ];
  for (const entry of feedback.entries) {
    lines.push(`${FIELD_TEXT[entry.field].label}: ${brief(entry.text, 160)}`);
    for (const variant of said.find((item) => item.entry === entry.id)?.variants ?? [])
      lines.push(`  ${variant.id} ${variant.answered}: ${variant.note}`);
  }
  return lines;
}

/** The rhetorical lines of a round, with the rejected ones first and plain to see. */
function rhetoricLines(content: RoundContent): string[] {
  const needed = content.feedback
    ? anchoredEntries(feedbackBrief(content.feedback).entries).length > 0
    : false;
  if (!needed) return [];
  const rejected = content.rhetoric.filter((line) => line.status === "rejected");
  const traced = content.rhetoric.filter((line) => line.status === "traced");
  const lines = ["── Rhetoric check: every rhetorical line needs a real quote in the material ──"];
  if (content.rhetoric.length === 0)
    lines.push("The reviewer reported no rhetorical line in any variant.");
  if (rejected.length > 0) {
    lines.push(`REJECTED, no source quote: ${rejected.length} line(s)`);
    for (const line of rejected)
      lines.push(`  ✗ ${line.variant}: "${line.line}"`, `      ${anchorReason(line)}`);
  }
  if (traced.length > 0) {
    lines.push(`Traced to the material: ${traced.length} line(s)`);
    for (const line of traced)
      lines.push(
        `  ✓ ${line.variant}: "${line.line}"`,
        `      ${line.material ?? ""}: "${line.quote ?? ""}"`,
      );
  }
  return lines;
}

function directionLines(
  directions: readonly Direction[],
  habit: HabitCheck | null = null,
): string[] {
  return directions.flatMap((d, i) => [
    `  ${i + 1}. ${d.label}: ${d.change}`,
    ...(habit?.direction === d.id ? habitLines(habit) : []),
  ]);
}

/** Under the direction about what every variant does unasked: the words that show it, looked up by the host (D-106). */
function habitLines(habit: HabitCheck): string[] {
  if (!habit.holds) {
    const without = [
      ...new Set([...habit.missing, ...habit.lines.filter((l) => !l.found).map((l) => l.variant)]),
    ];
    return [
      `     The reviewer says every variant does this; bungo did not find the words it gave for ${without.join(", ")}.`,
    ];
  }
  return [
    "     Every variant does this, and the reviewer found nothing that asked for it:",
    ...habit.lines.filter((l) => l.found).map((l) => `       ${l.variant}: "${l.line}"`),
  ];
}

/** What a variant says it removed or rewrote of the base draft, in the writer's words (D-24). */
function baseChangeLines(variant: Variant): string[] {
  const changes = variant.changes_from_base;
  if (changes === undefined) return [];
  if (changes.length === 0)
    return ["  The writer says this variant kept every passage of the base draft.", ""];
  return [
    `  What this variant removed or rewrote of the base draft, as the writer lists it (${changes.length}):`,
    ...changes.map((c) => `  - ${c.change}: "${c.passage}" — ${c.why}`),
    "",
  ];
}

/** A round as the person reads it: the variants, then the reviewer's short notes. */
function roundLines(content: RoundContent, standardTitle: string | null): string[] {
  const lines: string[] = [];
  if (content.brief) lines.push(...briefLines(content.brief, { fill: content.fill ?? "off" }), "");
  for (const variant of content.variants) {
    lines.push(`── Variant ${variant.id}: ${variant.approach} ──`, variant.text.trimEnd(), "");
    lines.push(...baseChangeLines(variant));
  }
  if (content.openQuestions.length > 0)
    lines.push(
      "── What the writer was not sure about (nothing waits for an answer) ──",
      ...content.openQuestions.map((question) => `  - ${question}`),
      "",
    );
  const review = content.review;
  lines.push("── Reviewer's notes (an independent run; it wrote none of the above) ──");
  lines.push(`Principles for this genre (${review.principles.fit}): ${review.principles.notes}`);
  lines.push(`Content for the goal (${review.goal.fit}): ${review.goal.notes}`);
  for (const note of review.variants) lines.push(`  ${note.id}: ${note.notes}`);
  if (review.base_draft && review.base_draft.length > 0) {
    lines.push("What each variant kept and dropped of the base draft:");
    for (const note of review.base_draft) lines.push(`  ${note.variant}: ${note.notes}`);
  }
  if (review.bars && review.bars.length > 0) {
    lines.push(`Against the standard${standardTitle !== null ? ` "${standardTitle}"` : ""}:`);
    for (const bar of review.bars) lines.push(`  ${bar.bar}: ${bar.notes}`);
  }
  if (content.factCheck) {
    const claims = content.factCheck.claims;
    const open = claims.filter((c) => c.status !== "supported");
    lines.push(
      `Fact check: ${claims.length} claim(s) checked, ${open.length} without a supporting source.`,
    );
    for (const claim of open)
      lines.push(
        `  ${claim.variant} (${claim.status}): ${claim.sentence}${claim.note !== undefined && claim.note !== "" ? ` — ${claim.note}` : ""}`,
      );
  }
  lines.push(
    ...readerValueLines(content),
    ...feedbackAnswerLines(content),
    ...rhetoricLines(content),
    ...reframeAnswerLines(content),
  );
  lines.push(
    "Directions the next round could take:",
    ...directionLines(review.directions, habitOf(review.directions, content.variants)),
  );
  return lines;
}

/** The technique principles a round's writer and reviewer were given, by title, when the person had picked any. */
function roundTechniqueLines(story: Story, record: DraftRecord): string[] {
  if (!record.techniques) return [];
  const choice = story.records.find(
    (r): r is TechniqueChoiceRecord =>
      r.type === "technique-choice" && r.id === record.techniques?.choice,
  );
  const titles = record.techniques.skills.map(
    (skill) => choice?.picked.find((p) => p.skill === skill)?.title ?? skill,
  );
  return [
    `Technique principles the person picked, given to this round's writer and reviewer (${record.techniques.choice}): ${titles.join("; ")}.`,
  ];
}

function compoundingLine(project: Project, layers: readonly LayerRules[]): string {
  const setup = loadSetup(project);
  const status = principlesUpdate(
    reactionsSinceUpdate(setup.voiceLog, loadPrinciplesUpdates(project)).length,
    compoundingThreshold(layers),
  );
  if (status.due)
    return `Voice log: ${status.reactions} reaction(s) since the last principles update, which reaches the project's threshold (${status.threshold}). A principles update is due: bungo setup converge`;
  return status.threshold !== null
    ? `Voice log: ${status.reactions} reaction(s) since the last principles update; one is due at ${status.threshold}.`
    : `Voice log: ${status.reactions} reaction(s) since the last principles update. The project sets no threshold ("compounding": {"reactions_before_update": <n>} in a rules layer), so bungo only reports the count.`;
}

function loadPrinciplesUpdates(project: Project): PrinciplesUpdate[] {
  const file = readJsonIfExists(setupFiles(project).principlesUpdates) as
    | PrinciplesUpdateFile
    | undefined;
  return file?.updates ?? [];
}

/**
 * `bungo round`: print the latest round of a story again, from the record:
 * the reader card, what was fetched, the material check, the variants and
 * the reviewer's notes. It starts nothing and writes nothing; it is how an
 * agent that comes back to a project reads a round to its person.
 */
export function cmdRound(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
): CommandResult {
  const project = openProject(projectDir ?? deps.cwd);
  const story = loadStory(project, storyId);
  const cap = reviewLoopCap(loadLayers(project, story))?.max_rounds ?? null;
  const loop = draftState(story, cap);
  const latest = loop.latest;
  if (!latest) {
    throw notReady(
      "no_draft",
      `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`,
    );
  }
  const content = readRound(project, latest, story);
  const standard = loadStandard(project);
  const readerValue = readerValueOf(content.review);
  return {
    exit: 0,
    data: {
      story: storyId,
      round: latest.round,
      max_rounds: cap,
      revision: story.revision,
      draft: latest,
      variants: content.variants,
      open_questions: content.openQuestions,
      review: content.review,
      in_every_variant: habitOf(content.review.directions, content.variants),
      fact_check: content.factCheck,
      feedback: content.feedback
        ? { id: content.feedback.id, status: content.feedback.status }
        : null,
      rhetoric_check: content.rhetoric,
      rejected_lines: content.rhetoric.filter((line) => line.status === "rejected"),
      reader: content.brief?.reader ?? null,
      material_check: content.brief?.claims ?? [],
      gaps: (content.brief?.claims ?? []).filter((claim) => claim.status === "gap"),
      left_out: leftOutView(latest),
      techniques: latest.techniques ?? null,
      reframe: latest.reframe ?? null,
      fill: content.fill,
      reader_value: readerValue,
      rejected_terms: readerValue.flatMap((item) =>
        item.rejected.map((term) => ({ variant: item.variant, ...term })),
      ),
      next: { state: loop.next, command: draftNextCommand(storyId, loop) },
    },
    text: [
      `Round ${latest.round}${cap !== null ? ` of ${cap}` : ""}, story ${storyId}. Recorded ${stamp(latest.recorded_at, deps.timeZone)}.`,
      "",
      ...roundLines(content, standard?.title ?? null),
      ...roundTechniqueLines(story, latest),
      "",
      ...replayNotes(story, latest, storyId).map((line) => `Note: ${line}`),
      ...draftLoopLines(storyId, loop, cap, story),
    ],
  };
}

export interface DraftOptions {
  dryRun: boolean;
  /** Seconds an agent has to start, for this run only (`--start-timeout`, D-60). */
  startTimeout?: number;
  /** Seconds the host waits for one step, for this run only (`--wait-timeout`, D-60). */
  waitTimeout?: number;
}

/** The limits a command was given for one run. */
function overrideOf(options: { startTimeout?: number; waitTimeout?: number }): LimitOverride {
  return {
    ...(options.startTimeout !== undefined ? { startSeconds: options.startTimeout } : {}),
    ...(options.waitTimeout !== undefined ? { waitSeconds: options.waitTimeout } : {}),
  };
}

/** The agent timeouts in force, in one line of the assembly. */
function limitsLine(watch: WatchOptions): string {
  return `  timeouts:    start ${secondsText(Math.round(watch.startTimeoutMs / 1000))} (${watch.from.start}), wait ${secondsText(Math.round(watch.waitTimeoutMs / 1000))} (${watch.from.wait})`;
}

/**
 * `bungo draft`: write one round, end to end, in the foreground. It puts
 * the genre's principles and the goal together from the project's settings
 * and shows them without asking; a writer writes two or three variants in
 * one packet; one independent review pass reads them; and the variants are
 * printed with the reviewer's notes. Nothing here is a gate in front of the
 * person: they read the drafts and answer with `bungo feel` or `bungo accept`.
 */
export async function cmdDraft(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: DraftOptions,
): Promise<CommandResult> {
  if (!options.dryRun) requireHost(deps.env, "Writing a draft round");
  const project = openProject(projectDir ?? deps.cwd);
  const asm = assembleDraft(project, storyId, !options.dryRun);
  asm.limits = watchOptions(project, asm.layers, overrideOf(options));
  const assembled = assemblyLines(deps, asm);
  const assembly = {
    story: storyId,
    round: asm.round,
    max_rounds: asm.cap.max_rounds,
    genre: packetGenre(asm.genre),
    topic: asm.topic,
    material: asm.material.map(({ file: _file, ...rest }) => rest),
    goal: asm.goal,
    modules: asm.modules.switches,
    fill: asm.fill,
    limits: runLimits(limitsOf(asm)),
    standard: asm.standard
      ? {
          title: asm.standard.title,
          sha256: standardDigest(asm.standard),
          bars: asm.standard.bars.map((b) => b.id),
        }
      : null,
    steps: asm.steps.map((s) => ({
      step: s.def.id,
      role: s.def.role,
      route: s.route,
      network: s.def.network,
      ...(FILL_STEPS.includes(s.def.id) ? { only_when: "the brief finds a gap" } : {}),
      skills: s.skills.filter((k) => k.why === "selected").map((k) => ({ id: k.id, axis: k.axis })),
    })),
    warnings: asm.warnings,
    hints: asm.hints,
  };
  const notes = [
    ...asm.warnings.map((w) => `Warning: ${w}`),
    ...asm.hints.map((h) => `Hint: ${h}`),
  ];

  const loop = asm.loop;
  const stop = (code: string, message: string): BungoError =>
    notReady(code, message, { draft: { rounds: loop.rounds.length, next: loop.next } });
  if (loop.next === "feel") {
    throw stop(
      "waiting_for_reaction",
      `Round ${loop.rounds.length} of story "${storyId}" is written and waits for you. Say how it reads: bungo feel --story ${storyId} (or take one: bungo accept --story ${storyId}). The next round is written from your words.`,
    );
  }
  // The person's own text accepted before any round leaves the loop open
  // for a first round: bungo drafts from it when asked to (D-58).
  if (loop.next === "accepted" && loop.latest !== null) {
    throw stop(
      "already_accepted",
      `You accepted ${acceptedText(loop.acceptance, loop.rounds.length)}. To reopen the piece, say what should change: bungo feel --story ${storyId}`,
    );
  }
  if (loop.next === "cap") {
    throw stop(
      "round_cap_reached",
      `${loop.rounds.length} round(s) are written, which is the project's cap (review_loop.max_rounds = ${asm.cap.max_rounds}, ${asm.cap.from}). Accept the current draft: bungo accept --story ${storyId}, or, when your person wants another round, raise this story's cap: ${raiseCapCommand(storyId, loop.rounds.length + 1)} (an agent they left it to: --decided-by <agent name> with the words in which they did). Your last reaction is on record and goes into the next round.`,
    );
  }

  if (options.dryRun) {
    const held = new Map<DraftStepId, HeldStep>();
    const first = asm.steps[0] as StepSetup;
    // The packet the next real attempt would get: its number, and what the
    // host rejected in the earlier attempts at this step for the same inputs.
    const plan = planStep(asm, first, held);
    const earlier = listDraftRuns(project, storyId).filter(
      (r) => r.round === asm.round && r.step === first.def.id,
    );
    const built = buildStep(
      deps,
      asm,
      first,
      plan,
      earlier.length + 1,
      rejectedEarlier(earlier, plan.sha256),
    );
    // The fill step is given the gaps the brief finds, so its packet cannot be
    // built yet. How its agent would be started can be shown all the same.
    const fetcher = asm.steps.find((s) => s.def.id === "fill");
    const fillArgv = fetcher
      ? adapterFor(fetcher.route.kind).buildArgv({
          model: fetcher.route.model,
          effort: fetcher.route.effort,
          permissionMode: resolvePermissionMode(fetcher.route.permission_mode),
          permissions: { sandbox: "agent-default", network: fetcher.def.network },
          firstMessage: "<first message>",
          cwd: "<run-dir>",
        })
      : null;
    return {
      exit: 0,
      data: {
        dry_run: true,
        assembly,
        packet: built.packet,
        package_sha256: built.package_sha256,
        prompt: built.prompt,
        argv: built.argv,
        fill:
          fetcher && asm.fill && fillArgv
            ? {
                max_attempts: asm.fill.max_attempts,
                max_gaps: asm.fill.max_gaps,
                from: asm.fill.from,
                role: fetcher.def.role,
                route: fetcher.route,
                network: fetcher.def.network,
                argv: fillArgv,
              }
            : null,
      },
      text: [
        "Dry run: nothing was written and hc was not contacted.",
        ...assembled,
        `Would start with the ${first.def.id} step. argv: ${JSON.stringify(built.argv)}`,
        `  Its packet and the prompt its agent would read are in --json (packet, prompt).`,
        ...(fetcher && fillArgv
          ? [
              `Then, when the brief finds a gap, the fill step: ${routeText(fetcher.route)} as ${fetcher.def.role}, with network access, started without permission prompts. argv: ${JSON.stringify(fillArgv)}`,
              "  What it fetches is checked by bungo, attached as material, and checked again by the reviewer's role before the writer starts.",
            ]
          : []),
        ...notes,
      ],
    };
  }

  const began = deps.now();
  for (const line of assembled) deps.progress(line);
  for (const line of notes) deps.progress(line);
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Nothing was started.`,
    );
  }
  const held = new Map<DraftStepId, HeldStep>();
  try {
    for (const step of asm.steps) {
      // The steps of the fill module run only when there is something to
      // fetch or to check again, and under the project's cap on attempts.
      if (step.def.id === "fill") {
        await fillStep(deps, hc, asm, step, held);
        continue;
      }
      if (step.def.id === "recheck") {
        await recheckStep(deps, hc, asm, step, held);
        continue;
      }
      held.set(step.def.id, await runStep(deps, hc, asm, step, held));
      // The reader card and the gaps are shown as soon as they exist, so they
      // can be read while the next step is at work. Nothing waits for an answer.
      const made = step.def.id === "brief" ? firstBrief(asm, held) : null;
      if (made)
        for (const line of briefLines(
          made,
          asm.fill ? { fill: "next", caps: asm.fill } : { fill: "off" },
        ))
          deps.progress(line);
    }
  } catch (error) {
    // A round whose review did not finish is not on record. The person still
    // sees what was written, marked as not yet reviewed.
    const written = held.get("write");
    if (error instanceof BungoError && written && !held.has("review")) {
      const variants = variantsOf(
        readCandidateJson(written.frozen, draftStep("write").required[0] ?? ""),
      );
      for (const variant of variants) {
        deps.progress(`── Variant ${variant.id}: ${variant.approach} (not yet reviewed) ──`);
        deps.progress(variant.text.trimEnd());
        deps.progress("");
      }
      deps.progress(
        "These variants are written but not yet reviewed, so the round is not on record. Run the same command again to finish it.",
      );
    }
    // A lost connection leaves the run where it is; the next `draft` picks it up.
    if (error instanceof HcTransportError || error instanceof HcRpcError) {
      throw notReady(
        "hc_lost",
        `The connection to hc was lost while the round was being written (${error.message}). Nothing was recorded and nothing is lost: run \`bungo draft --story ${storyId}\` again and it picks up where it stopped.`,
      );
    }
    throw error;
  } finally {
    await hc.close().catch(() => undefined);
  }

  // File the round: evidence for each step, then one record on the ledger.
  const current = loadStory(project, storyId);
  const now = draftState(current, asm.cap.max_rounds);
  if (now.rounds.length !== loop.rounds.length || now.reaction?.id !== loop.reaction?.id) {
    throw conflict(
      "story_moved",
      `Story "${storyId}" changed while the round was being written. Nothing was recorded; the collected steps are kept. Run \`bungo draft --story ${storyId}\` again.`,
    );
  }
  const writerRun = (held.get("write") as HeldStep).run;
  for (const done of held.values()) {
    for (const target of done.run.review_targets) {
      if (target.run_id !== writerRun.run_id || target.tree_sha256 !== writerRun.tree_sha256) {
        throw conflict(
          "review_of_other_bytes",
          `The ${done.run.step} step read another draft than the one this round holds. Nothing was recorded. Run \`bungo draft --story ${storyId}\` again.`,
        );
      }
    }
  }
  const at = deps.now().toISOString();
  // A step of the fill module that had nothing to do, or handed in nothing
  // usable within the cap, has no run on the record.
  const ran = asm.steps.filter((step) => held.has(step.def.id));
  const runs: DraftRunRef[] = ran.map((step) => {
    const done = held.get(step.def.id) as HeldStep;
    return {
      step: step.def.id,
      role: step.def.role,
      run_id: done.run.run_id,
      attempt_id: attemptId(done.run),
      tree_sha256: done.run.tree_sha256 as string,
      evidence: fileEvidence(project, done.run, done.frozen),
    };
  });
  const written = held.get("write") as HeldStep;
  const variants = variantsOf(
    readCandidateJson(written.frozen, draftStep("write").required[0] ?? ""),
  );
  // A reviewer's word that a quote is in the material is not enough. Every
  // quote it cited is looked up here, in the copies this round was written from.
  const needsQuotes = asm.feedback
    ? anchoredEntries(feedbackBrief(asm.feedback).entries).length > 0
    : false;
  const rhetoric = needsQuotes
    ? checkAnchors(
        reviewRhetoricOf(
          readCandidateJson(
            (held.get("review") as HeldStep).frozen,
            draftStep("review").required[0] ?? "",
          ),
        ),
        materialTexts(asm),
      )
    : null;
  // The brief as the writer and the reviewer were given it, checked against
  // the same bytes: the record holds what the host found, not what was claimed.
  const made = heldBrief(asm, held);
  const gapIds = (made?.claims ?? []).filter((c) => c.status === "gap").map((c) => c.id);
  const record: DraftRecord = {
    type: "draft",
    id: `draft-r${asm.round}-${deps.randomHex(8)}`,
    stage: "copy",
    round: asm.round,
    runs,
    goal: {
      id: asm.goal.id,
      sha256: digestJson({ id: asm.goal.id, answers: asm.goal.answers }),
      from: asm.goal.from,
    },
    genre: asm.genre?.id ?? null,
    modules: asm.modules.switches,
    variants: variants.map((v) => v.id),
    ...(loop.reaction ? { answers: loop.reaction.id } : {}),
    ...(asm.feedback ? { feedback: asm.feedback.id } : {}),
    ...(rhetoric !== null ? { rhetoric_check: rhetoric } : {}),
    ...(made ? { reader: made.reader, material_check: made.claims } : {}),
    ...(asm.fetched ? { fill: asm.fetched } : {}),
    ...(asm.techniques
      ? {
          techniques: {
            choice: asm.techniques.choice,
            skills: asm.techniques.picked.map((p) => p.skill),
          },
        }
      : {}),
    ...(asm.reframe
      ? { reframe: { records: asm.reframe.records, terms: asm.reframe.packet.terms } }
      : {}),
    ...(gapIds.length > 0
      ? {
          left_out: {
            gaps: gapIds,
            because: asm.modules.switches.fill ? ("not_filled" as const) : ("fill_off" as const),
          },
        }
      : {}),
    recorded_at: at,
  };
  const story = appendRecords(project, storyId, current.revision, [record]);
  for (const done of held.values()) {
    saveRun(
      project,
      { ...done.run, draft_record: record.id },
      "adopted",
      `filed as part of ${record.id} at revision ${story.revision}`,
      at,
    );
  }
  const content = readRound(project, record, story);
  const atCap = asm.round >= asm.cap.max_rounds;
  const rejected = content.rhetoric.filter((line) => line.status === "rejected");
  const readerValue = readerValueOf(content.review);
  const rejectedTerms = readerValue.flatMap((item) =>
    item.rejected.map((term) => ({ variant: item.variant, ...term })),
  );
  const gaps = (content.brief?.claims ?? []).filter((claim) => claim.status === "gap");
  const dropped = leftOutView(record);
  const filledGaps = (content.fill?.gaps ?? []).filter((gap) => gap.status === "filled");
  return {
    exit: 0,
    data: {
      story: storyId,
      round: asm.round,
      max_rounds: asm.cap.max_rounds,
      revision: story.revision,
      draft: record,
      variants: content.variants,
      open_questions: content.openQuestions,
      review: content.review,
      in_every_variant: habitOf(content.review.directions, content.variants),
      fact_check: content.factCheck,
      feedback: content.feedback
        ? { id: content.feedback.id, status: content.feedback.status }
        : null,
      rhetoric_check: content.rhetoric,
      rejected_lines: rejected,
      reader: content.brief?.reader ?? null,
      material_check: content.brief?.claims ?? [],
      gaps,
      left_out: dropped,
      techniques: record.techniques ?? null,
      reframe: record.reframe ?? null,
      fill: content.fill,
      reader_value: readerValue,
      rejected_terms: rejectedTerms,
      assembly,
      next: {
        feel: `bungo feel --story ${storyId}`,
        accept: `bungo accept --story ${storyId} --variant <id>`,
      },
    },
    text: [
      `Round ${asm.round} of ${asm.cap.max_rounds}, story ${storyId}. Written ${clock(began, deps.timeZone)} to ${clock(deps.now(), deps.timeZone)} (${elapsed(began, deps.now())}).`,
      "",
      ...roundLines(content, asm.standard?.title ?? null),
      ...roundTechniqueLines(story, record),
      "",
      ...asm.hints.map((h) => `Hint: ${h}`),
      ...(rejected.length > 0
        ? [
            `${rejected.length} rhetorical line(s) rest on no real quote in the material and are rejected; they are listed above under "Rhetoric check".`,
          ]
        : []),
      ...(filledGaps.length > 0
        ? [
            `${filledGaps.length} gap(s) got passages from the original sources this round; they are listed above under "Fetched for the gaps", each with its address.`,
          ]
        : []),
      ...(dropped ? leftOutLines(storyId, dropped) : []),
      ...(rejectedTerms.length > 0
        ? [
            `${rejectedTerms.length} term(s) are used without an explanation the reader can follow and are rejected; they are listed above under "Reader value".`,
          ]
        : []),
      compoundingLine(project, asm.layers),
      ...(atCap
        ? [
            `This was round ${asm.round}, the last the project's cap allows. You can still say how it reads; to go on after that, accept one or raise this story's cap: ${raiseCapCommand(asm.story.id, asm.round + 1)}`,
          ]
        : []),
      `Next: say how it reads, in your own words: bungo feel --story ${storyId}`,
      `  or take one as it is: bungo accept --story ${storyId} --variant <id>`,
    ],
  };
}

// ---------------------------------------------------------------------------
// feel: the person's words, and what they come down to
// ---------------------------------------------------------------------------

const MAX_REPLAY_BYTES = 256 * 1024;

const SOURCE_QUOTE_QUESTION =
  "Must every rhetorical line rest on a real quote in the material? [y] yes  ·  [n] no";

const ADD_QUESTION =
  "Anything to add? Type a field number and your words (1 material · 2 why · 3 rhetoric · 4 your version · 5 not seen), like `2 because ...`. Press Enter to finish.";

/** The extractor of `bungo feel`, as the project's layers route and compose it. */
interface FeelExtractor {
  route: RouteSpec;
  skills: PacketSkill[];
  composition: string;
  lock: SkillsLock | null;
  sources: SkillSources | null;
}

/**
 * The extractor the project set up, or why there is none. Like every role it
 * runs only on a route a rules layer names: without one the person's words
 * are recorded and nothing is taken from them.
 */
function feelExtractor(
  project: Project,
  layers: readonly LayerRules[],
): FeelExtractor | { missing: string } {
  const lock = loadLock(project);
  const composition = composeFeel(layers, lockedInfo(lock));
  if (!composition.route) {
    return {
      missing:
        composition.route_placeholder !== undefined
          ? `The extractor's route is still a placeholder (${composition.route_placeholder} in ${RULES_DIR}/layers/), so the words were not taken apart into entries. Fill in kind, model and effort; bungo does not pick a model.`
          : `No route is configured for the extractor, so the words were not taken apart into entries. To have that done, add "${FEEL_SCOPE}.${FEEL_ROLE}" to "routing" in a rules layer; bungo does not pick a model.`,
    };
  }
  adapterFor(composition.route.kind);
  const { skills, sources } = lockedPersonaSkills(
    project,
    lock,
    composition.skills.map((skill) => skill.id),
  );
  return {
    route: {
      kind: composition.route.kind,
      model: composition.route.model,
      effort: composition.route.effort,
    },
    skills,
    composition: composition.sha256,
    lock,
    sources,
  };
}

/**
 * The skills composed for a role of the feel scope, as the lock holds them,
 * with the skills they reference. Refused when there is no lock or a skill
 * differs from it.
 */
function lockedPersonaSkills(
  project: Project,
  lock: SkillsLock | null,
  ids: readonly string[],
): { skills: PacketSkill[]; sources: SkillSources | null } {
  if (ids.length === 0) return { skills: [], sources: null };
  if (!lock)
    throw conflict(
      "no_lock",
      `${RULES_DIR}/skills-lock.json does not exist. Run \`bungo lock\` and review it first.`,
    );
  const sources = loadSources(project);
  const closure = skillClosure(lock, ids);
  const needed = [...closure.selected, ...closure.referenced];
  const drift = verifyLock(lock, observeSkills(project, sources, needed), needed);
  if (drift.length > 0) {
    throw conflict(
      "lock_drift",
      `Skills differ from the lock. Review and run \`bungo lock\` first.\n${drift.map((d) => `  ${d.id}: ${d.kind} — ${d.detail}`).join("\n")}`,
      drift,
    );
  }
  return {
    skills: needed.map((id) => ({
      ...lockedSkill(lock, id),
      why: closure.selected.includes(id) ? ("selected" as const) : ("referenced" as const),
    })),
    sources,
  };
}

/**
 * The same, for a command that records words first. A person's words are
 * never held up by how the extractor is set up: a route that names an agent
 * bungo has no adapter for, or a persona skill that differs from the lock,
 * is a reason nothing was taken from the words, said after they are recorded.
 */
function extractorOrWhy(
  project: Project,
  layers: readonly LayerRules[],
): FeelExtractor | { missing: string } {
  try {
    return feelExtractor(project, layers);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return {
      missing: `The extractor could not be set up, so the words were not taken apart into entries: ${error.message}`,
    };
  }
}

/** The contract of an extractor run: it may quote only the words the ledger holds for its reaction. */
function feelCollectSpec(
  project: Project,
  run: FeelRunFile,
): Pick<CollectSpec<FeelRunFile>, "required" | "optional" | "contract" | "environment"> {
  return {
    required: ["feedback.json"],
    optional: ["notes.md"],
    contract: (candidateDir) => {
      const reaction = loadStory(project, run.story).records.find(
        (r): r is ReactionRecord => r.type === "reaction" && r.id === run.reaction,
      );
      return reaction
        ? validateExtraction(readCandidateJson(candidateDir, "feedback.json"), {
            reactionId: reaction.id,
            words: reaction.words,
          })
        : ["the reaction this run read is no longer on the ledger"];
    },
    environment: () => [],
  };
}

interface Proposal {
  entries: FeedbackEntry[];
  questions: { field: FeedbackField; question: string }[];
  /** The extractor run behind the entries, held and not yet filed; null when there is none to file. */
  run: { run: FeelRunFile; frozen: string } | null;
  /** The extraction a record on the ledger already names. */
  filed: ExtractionRef | null;
}

/**
 * Have the extractor read one reaction, in the foreground, with the same
 * launch, first-output check and wait as a draft step. A result already held
 * for the same inputs is reused; a run still at work is picked up.
 */
async function runExtraction(
  deps: Deps,
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  reaction: ReactionRecord,
  extractor: FeelExtractor,
  /** The command that picks this up again; a replay is picked up by the same replay command. */
  again = `bungo feel --story ${story.id}`,
): Promise<Proposal> {
  const talk: RunTalk = {
    tag: "extract",
    what: "reading of the words",
    again,
    kept: "the words are on record and are not asked for again",
    rejected: "extraction_rejected",
  };
  const draft = story.records.find(
    (r): r is DraftRecord => r.type === "draft" && r.id === reaction.draft,
  );
  const inputs: PacketInput[] = [];
  const texts: RunDirPlan["texts"] = [];
  const copies: RunDirPlan["copies"] = [];
  const replay = reaction.source.kind === "replay" ? reaction.source : null;
  const words = `${JSON.stringify(
    {
      schema: "bungo-reaction-words/v1",
      reaction: reaction.id,
      round: reaction.round,
      words: reaction.words,
      ...(replay ? { replayed_from: replay.said_at } : {}),
    },
    null,
    2,
  )}\n`;
  texts.push({ to: "packet/inputs/reaction.json", text: words });
  inputs.push({ name: "reaction", path: "packet/inputs/reaction.json", sha256: sha256(words) });
  for (const ref of draft?.runs ?? []) {
    if (ref.step !== "write" && ref.step !== "review") continue;
    const dir = path.join(project.root, ...ref.evidence.split("/"), "candidate");
    for (const entry of scanDir(dir)) {
      if (entry.type !== "file" || entry.path === RESULT_FILE) continue;
      const to = `packet/inputs/previous/${ref.step}/${entry.path}`;
      copies.push({ from: path.join(dir, ...entry.path.split("/")), to });
      inputs.push({
        name: `previous/${ref.step}/${entry.path}`,
        path: to,
        sha256: entry.sha256 as string,
      });
    }
  }
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  const genre = packetGenre(resolveGenre(layers));
  const digest = digestJson({
    reaction: reaction.id,
    inputs: inputs.map((i) => ({ name: i.name, sha256: i.sha256 })),
    composition: extractor.composition,
    route: extractor.route,
    topic,
    genre,
  });
  const read = (held: { run: FeelRunFile; frozen: string }): Proposal => ({
    ...extractionOf(readCandidateJson(held.frozen, "feedback.json"), reaction.words),
    run: held,
    filed: null,
  });
  const earlier = listFeelRuns(project, story.id).filter((r) => r.reaction === reaction.id);
  const reusable = earlier.findLast(
    (r) => r.state === "held" && r.tree_sha256 !== undefined && r.inputs_sha256 === digest,
  );
  if (reusable) {
    const frozen = frozenDir(project, reusable.run_id);
    if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
      say(deps, `extract: using the result already collected (run ${reusable.run_id})`);
      return read({ run: reusable, frozen });
    }
  }
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}), so the words were not read for entries. Nothing was started.`,
    );
  }
  try {
    let run = await reconcileInFlight(
      deps,
      project,
      hc,
      earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null,
    );
    if (run && run.inputs_sha256 !== digest) {
      await endStaleRun(deps, project, hc, run, talk);
      run = null;
    }
    if (run) {
      say(deps, `extract: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
    } else {
      const now = deps.now().toISOString();
      const attempt = earlier.length + 1;
      const runId = `${now.slice(0, 10).replaceAll("-", "")}-${FEEL_SCOPE}-extract-${deps.randomHex(8)}`;
      const nonce = deps.randomHex(32);
      const candidateDir = candidateRel(reaction.round, attempt);
      const { packet, package_sha256 } = buildFeelPacket({
        runId,
        round: reaction.round,
        attempt,
        nonce,
        story: story.id,
        expectedRevision: story.revision,
        route: extractor.route,
        skills: extractor.skills,
        topic,
        genre,
        feel: {
          reaction: reaction.id,
          round: reaction.round,
          input: "reaction",
          words: reaction.words,
          previous: "previous",
          ...(replay ? { replayed_from: replay.said_at } : {}),
        },
        inputs,
        candidateDir,
      });
      const identity = { run_id: runId, round: reaction.round, attempt };
      const adapter = adapterFor(extractor.route.kind);
      const warnings: string[] = [];
      const { runDir, discoverable, candidateBind } = prepareRunDir(
        deps,
        project,
        adapter,
        {
          runId,
          candidateDir,
          packet,
          prompt: renderPrompt(packet, EXTRACTION_SHAPE),
          texts,
          copies,
          skills: extractor.skills,
          lock: extractor.lock,
          sources: extractor.sources,
        },
        warnings,
      );
      const prepared: FeelRunFile = {
        schema: "bungo-feel-run/v1",
        run_id: runId,
        story: story.id,
        stage: FEEL_SCOPE,
        role: FEEL_ROLE,
        reaction: reaction.id,
        round: reaction.round,
        attempt,
        nonce,
        package_sha256,
        inputs_sha256: digest,
        state: "prepared",
        created_at: now,
        updated_at: now,
        run_dir: runDir,
        candidate_dir: candidateDir,
        route: packet.route,
        argv: adapter.buildArgv({
          model: extractor.route.model,
          effort: extractor.route.effort,
          permissionMode: resolvePermissionMode(extractor.route.permission_mode),
          // The extractor works from the words in its packet and looks nothing up.
          permissions: { sandbox: "agent-default", network: false },
          firstMessage: firstMessageFor(identity),
          cwd: runDirOf(project, runId),
        }),
        terminal: {
          name: terminalName(`${FEEL_SCOPE}-extract`, runId, reaction.round, attempt),
          labels: {
            ...hcConfig(project).labels,
            bungo_run: runId,
            bungo_attempt: attemptId(identity),
            bungo_story: story.id,
            bungo_stage: FEEL_SCOPE,
            bungo_role: FEEL_ROLE,
          },
        },
        skills: extractor.skills,
        inputs: packet.inputs,
        review_targets: [],
        discoverable,
        candidate_bind: candidateBind,
        warnings,
        history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
      };
      writeJson(stateFile(project, runId), prepared);
      run = await launchChecked(deps, project, hc, prepared, talk);
    }
    return read(await awaitHeld(deps, project, hc, run, talk, feelCollectSpec(project, run)));
  } catch (error) {
    if (error instanceof HcTransportError || error instanceof HcRpcError) {
      throw notReady(
        "hc_lost",
        `The connection to hc was lost while the words were being read (${error.message}). Run \`${talk.again}\` again and it picks up where it stopped; ${talk.kept}.`,
      );
    }
    throw error;
  } finally {
    await hc.close().catch(() => undefined);
  }
}

/** One proposed entry, as the person is shown it. */
function entryLines(entry: FeedbackEntry): string[] {
  const own = entry.field === "own_version";
  const lines: string[] = [];
  if (entry.quote !== null && entry.quote !== entry.text)
    lines.push(`  your words: "${brief(entry.quote, 240)}"`);
  lines.push(`  ${own ? "your line: " : "reads as:  "} ${entry.text}`);
  if (entry.anchor) {
    lines.push(
      `  tied to:    ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}`,
      `  every rhetorical line must rest on a real quote in the material: ${entry.anchor.requires_source_quote ? "yes" : "no"}`,
    );
  }
  return lines;
}

function entrySummary(entry: FeedbackEntry): string {
  const anchor = entry.anchor
    ? ` (tied to: ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}; needs a source quote: ${entry.anchor.requires_source_quote ? "yes" : "no"})`
    : "";
  return `${FIELD_TEXT[entry.field].label}: ${brief(entry.text, 160)}${anchor}`;
}

/** An entry in the person's own typing: an answer to a question, or one they add. */
async function typedEntry(
  human: HumanInput,
  field: FeedbackField,
  words: string,
  origin: "answered" | "added",
): Promise<FeedbackEntry> {
  return {
    id: "",
    field,
    text: words,
    quote: null,
    origin,
    ...(field === "rhetoric"
      ? {
          anchor: {
            description: "",
            requires_source_quote: await yesNo(human, SOURCE_QUOTE_QUESTION),
          },
        }
      : {}),
  };
}

async function editEntry(human: HumanInput, entry: FeedbackEntry): Promise<FeedbackEntry> {
  const words = await human.ask(
    "Say it the way you mean it. Press Enter to leave the wording as it is.",
  );
  const text = words.trim() === "" ? entry.text : words;
  let anchor = entry.anchor;
  if (entry.field === "rhetoric") {
    const was: RhetoricAnchor = entry.anchor ?? { description: "", requires_source_quote: false };
    const tied = (
      await human.ask(
        `What is it tied to? Press Enter to keep "${was.description !== "" ? was.description : "no condition"}"; type none for no condition.`,
      )
    ).trim();
    const need = (
      await human.ask(
        `${SOURCE_QUOTE_QUESTION}  ·  Enter keeps ${was.requires_source_quote ? "yes" : "no"}`,
      )
    )
      .trim()
      .toLowerCase();
    const yes = need === "y" || need === "yes";
    const no = need === "n" || need === "no";
    // An answer that is neither changes nothing: a typo never switches the check off.
    if (need !== "" && !yes && !no)
      human.say(`  Not y or n, so it stays ${was.requires_source_quote ? "yes" : "no"}.`);
    anchor = {
      description: tied === "" ? was.description : tied.toLowerCase() === "none" ? "" : tied,
      requires_source_quote: yes ? true : no ? false : was.requires_source_quote,
    };
  }
  const changed =
    text !== entry.text ||
    anchor?.description !== entry.anchor?.description ||
    anchor?.requires_source_quote !== entry.anchor?.requires_source_quote;
  if (!changed) return entry;
  return {
    ...entry,
    text,
    ...(anchor ? { anchor } : {}),
    origin: "edited",
    proposed: entry.proposed ?? {
      text: entry.text,
      ...(entry.anchor ? { anchor: entry.anchor } : {}),
    },
  };
}

/**
 * The person goes through what was proposed: keeps, rewords or deletes each
 * entry, answers or skips one short question per field that came back empty,
 * and adds what is missing. Only what comes out of here is theirs.
 */
async function goThroughEntries(
  deps: Deps,
  proposal: Pick<Proposal, "entries" | "questions">,
): Promise<{ entries: FeedbackEntry[]; questions: FeedbackRecord["questions"] }> {
  const human = deps.human;
  const kept: FeedbackEntry[] = [];
  for (const [i, entry] of proposal.entries.entries()) {
    const choice = await keepEditDelete(human, [
      "",
      `${i + 1} of ${proposal.entries.length} · ${FIELD_TEXT[entry.field].label}`,
      ...entryLines(entry),
    ]);
    if (choice === "keep") kept.push(entry);
    else if (choice === "edit") kept.push(await editEntry(human, entry));
  }
  const questions: FeedbackRecord["questions"] = [];
  for (const item of proposal.questions) {
    human.say("");
    const answer = await human.ask(
      `${FIELD_TEXT[item.field].label}: ${item.question}  (press Enter to skip)`,
    );
    const answered = answer.trim() !== "";
    questions.push({ field: item.field, question: item.question, answered });
    if (answered) kept.push(await typedEntry(human, item.field, answer, "answered"));
  }
  human.say("");
  const most = FEEDBACK_FIELDS.length * 4;
  for (let asked = 0; asked < most; asked++) {
    if (asked === most - 1) human.say("  This is the last one that can be added in this sitting.");
    const answer = await human.ask(ADD_QUESTION);
    if (answer.trim() === "") break;
    const added = parseAddition(answer);
    if (!added) {
      human.say("  Start with a field number from 1 to 5, then your words.");
      continue;
    }
    kept.push(await typedEntry(human, added.field, added.words, "added"));
  }
  return { entries: kept.map((entry, i) => ({ ...entry, id: `f${i + 1}` })), questions };
}

/**
 * Write a feedback record: the evidence of the extractor run, the record on
 * the ledger, and, for entries a person confirmed, the rationale and rhetoric
 * entries in the project's voice log. Unconfirmed entries are never filed there.
 */
function fileFeedback(
  deps: Deps,
  project: Project,
  storyId: string,
  reaction: ReactionRecord,
  proposal: Pick<Proposal, "run" | "filed">,
  recordOf: Pick<FeedbackRecord, "status" | "entries" | "questions" | "source"> & {
    confirms?: string;
    /** Relayed: the entries the person kept, as they were read back to them. */
    picked?: FeedbackRecord["picked"];
    /** What the person typed to confirm; kept with every voice-log entry. */
    confirmation?: string;
    /** For a drop: the words in which the person said to set the proposal aside. */
    words?: string;
  },
): { record: FeedbackRecord; story: Story; logged: VoiceLogEntry[] } {
  const at = deps.now().toISOString();
  const held = proposal.run;
  const extraction: ExtractionRef | null = held
    ? {
        run_id: held.run.run_id,
        attempt_id: attemptId(held.run),
        tree_sha256: held.run.tree_sha256 as string,
        evidence: fileEvidence(project, held.run, held.frozen),
      }
    : proposal.filed;
  const record: FeedbackRecord = {
    type: "feedback",
    id: `feedback-r${reaction.round}-${deps.randomHex(8)}`,
    stage: "copy",
    reaction: reaction.id,
    draft: reaction.draft,
    round: reaction.round,
    status: recordOf.status,
    entries: recordOf.entries,
    questions: recordOf.questions,
    extraction,
    ...(recordOf.confirms !== undefined ? { confirms: recordOf.confirms } : {}),
    ...(recordOf.picked !== undefined && recordOf.picked.length > 0
      ? { picked: recordOf.picked }
      : {}),
    ...(recordOf.words !== undefined ? { words: recordOf.words } : {}),
    source: recordOf.source,
    recorded_at: at,
  };
  const story = appendRecords(project, storyId, loadStory(project, storyId).revision, [record]);
  if (held)
    saveRun(
      project,
      { ...held.run, feedback_record: record.id },
      record.status === "dropped" ? "dropped" : "adopted",
      record.status === "dropped"
        ? `set aside by the person, ${record.id} at revision ${story.revision}`
        : `filed as part of ${record.id} at revision ${story.revision}`,
      at,
    );
  const logged: VoiceLogEntry[] = [];
  if (record.status === "confirmed" && fromPerson(record.source)) {
    const person = record.source as PersonSource;
    const replayed = reaction.source.kind === "replay";
    const origin = {
      run_id: extraction?.run_id ?? "",
      story: storyId,
      round: reaction.round,
      reaction: reaction.id,
      ...(replayed ? { replayed: true } : {}),
    };
    const confirmation = recordOf.confirmation ?? "";
    // The words of a replay enter the voice log only now, when a person said they are theirs.
    if (replayed)
      logged.push({
        id: `vl-${deps.randomHex(8)}`,
        kind: "reaction",
        direction: directionLabel(reaction.direction),
        words: reaction.words,
        origin: { ...origin, ref: `story/${storyId}/${reaction.id}` },
        confirmation,
        source: person,
        recorded_at: at,
      });
    for (const entry of record.entries) {
      if (!isAccumulating(entry.field)) continue;
      logged.push({
        id: `vl-${deps.randomHex(8)}`,
        kind: entry.field,
        direction: entry.text,
        words: entry.quote ?? entry.text,
        origin: { ...origin, ref: `story/${storyId}/${record.id}/${entry.id}` },
        ...(entry.anchor ? { anchor: entry.anchor } : {}),
        ...(entry.origin === "extracted"
          ? { agent_note: "the wording of this entry is the extractor's; the person kept it" }
          : {}),
        confirmation,
        source: person,
        recorded_at: at,
      });
    }
    if (logged.length > 0) {
      const log: VoiceLogFile = {
        schema: "bungo-voice-log/v1",
        entries: [...loadSetup(project).voiceLog, ...logged],
      };
      writeJson(setupFiles(project).voiceLog, log);
    }
  }
  return { record, story, logged };
}

/**
 * Whether single points of the same kind are on record from two or more
 * reactions. The host only counts. Whether two of them say the same thing is
 * for an agent to propose, another to review and the person to confirm.
 */
function recurrenceLines(project: Project): string[] {
  const points = pointsSinceUpdate(loadSetup(project).voiceLog, loadPrinciplesUpdates(project));
  const kinds = kindsToCompare(
    points.map((e) => ({ kind: e.kind, reaction: e.origin.reaction ?? e.id })),
  );
  return kinds.length > 0
    ? [
        `${kinds.map((k) => `${k.entries} ${k.kind} entries from ${k.reactions} reactions`).join(" and ")} are on record since the last principles update. If one of them came back, it belongs in the principles: bungo setup converge has an agent compare them and propose it, another review it, and you confirm it.`,
      ]
    : [];
}

interface FeelStep {
  record: FeedbackRecord;
  story: Story;
  lines: string[];
}

/**
 * Take one reaction apart with the person: have the extractor read it (or
 * take what an earlier, unconfirmed record proposed), let the person go
 * through the entries, and write what they confirmed.
 */
async function confirmReaction(
  deps: Deps,
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  reaction: ReactionRecord,
  extractor: FeelExtractor | { missing: string },
): Promise<FeelStep | null> {
  const storyId = story.id;
  const replay = reaction.source.kind === "replay" ? reaction.source : null;
  const earlier = feedbackOf(story, reaction.id);
  if (replay) {
    heading(deps.human, `Replayed feedback to confirm. Story ${storyId}, round ${reaction.round}`, [
      `These words were read from a file and recorded as said at: "${replay.said_at}". Nobody has confirmed them at a terminal.`,
      "",
      ...reaction.words.split("\n").map((line) => `> ${line}`),
      "",
    ]);
    if (!(await yesNo(deps.human, "Are these your words, as you said them?"))) {
      await confirm(
        deps.human,
        [
          `these replayed words are NOT yours; they are set aside and round ${reaction.round} waits for what you say`,
        ],
        "feedback_declined",
      );
      const set = fileFeedback(
        deps,
        project,
        storyId,
        reaction,
        { run: null, filed: earlier?.extraction ?? null },
        {
          status: "disowned",
          entries: [],
          questions: [],
          source: HUMAN_SOURCE,
          ...(earlier ? { confirms: earlier.id } : {}),
        },
      );
      return {
        record: set.record,
        story: set.story,
        lines: recorded(
          [`the replayed words about round ${reaction.round} are not yours; they are set aside`],
          [],
        ),
      };
    }
  }
  let proposal: Proposal;
  let unread: string | null = null;
  if (earlier) {
    proposal = {
      entries: earlier.entries,
      questions: earlier.questions.filter((q) => !q.answered),
      run: null,
      filed: earlier.extraction,
    };
  } else if ("missing" in extractor) {
    if (!replay) return null;
    proposal = { entries: [], questions: [], run: null, filed: null };
  } else {
    deps.progress(
      "Reading your words for what they come down to. An agent proposes; you decide. This takes a few minutes.",
    );
    try {
      proposal = await runExtraction(deps, project, story, layers, reaction, extractor);
    } catch (error) {
      // A replay has to stay confirmable when no agent can read it: the
      // person is at the terminal now. Typed words are picked up again later.
      if (!replay || !(error instanceof BungoError)) throw error;
      unread = error.message;
      proposal = { entries: [], questions: [], run: null, filed: null };
    }
  }
  heading(deps.human, `What your words come down to. Story ${storyId}, round ${reaction.round}`, [
    ...(unread !== null
      ? [
          `No agent could read the words for entries: ${unread}`,
          "You can still confirm the words and add entries yourself, or cancel at the end and run this again later.",
        ]
      : []),
    proposal.entries.length > 0
      ? `An agent read your words and proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until you keep it.`
      : "No entry is proposed. You can add your own.",
  ]);
  const went = await goThroughEntries(deps, proposal);
  const confirmation = await confirm(
    deps.human,
    [
      ...(replay
        ? [`the words replayed from "${replay.said_at}" are yours: "${brief(reaction.words, 160)}"`]
        : []),
      ...(went.entries.length > 0
        ? went.entries.map(entrySummary)
        : ["no entry; your words stand as they are"]),
    ],
    "feedback_declined",
  );
  const filed = fileFeedback(deps, project, storyId, reaction, proposal, {
    status: "confirmed",
    entries: went.entries,
    questions: went.questions,
    source: HUMAN_SOURCE,
    ...(earlier ? { confirms: earlier.id } : {}),
    confirmation,
  });
  const points = filed.logged.filter((e) => isAccumulating(e.kind));
  return {
    record: filed.record,
    story: filed.story,
    lines: recorded(
      [
        `${went.entries.length} entr${went.entries.length === 1 ? "y" : "ies"} you confirmed${went.entries.length > 0 ? ` (${entryCounts(went.entries)})` : ""}, for round ${reaction.round} of story ${storyId}`,
        ...(points.length > 0
          ? [
              `${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`,
            ]
          : []),
      ],
      [],
    ),
  };
}

function nextAfterFeel(storyId: string, after: DraftState, withEntries: boolean): string {
  if (after.next === "accepted")
    return `you accepted ${acceptedText(after.acceptance, after.rounds.length)}; nothing more is written. To reopen the piece, say what should change: bungo feel --story ${storyId}`;
  return after.next === "cap"
    ? `the project's round cap is reached. Accept the current draft: bungo accept --story ${storyId}, or raise this story's cap (${raiseCapCommand(storyId, after.rounds.length + 1)}) and then run bungo draft --story ${storyId}`
    : after.next === "feel"
      ? `bungo feel --story ${storyId}   (round ${after.rounds.length} waits for what you say)`
      : withEntries
        ? `bungo draft --story ${storyId}   (the writer answers each entry; the reviewer checks each)`
        : `bungo draft --story ${storyId}   (the next round is written from your words)`;
}

/** What was assembled for a rewrite, for the person to read. Not a question. */
function rewriteAssemblyLines(deps: Deps, asm: Assembly): string[] {
  const rewrite = asm.rewrite as NonNullable<Assembly["rewrite"]>;
  const writer = asm.steps.find((s) => s.def.id === "rewrite") as StepSetup;
  const reviewer = asm.steps.find((s) => s.def.id === "align") as StepSetup;
  const selected = (step: StepSetup, axis: string): string[] =>
    step.skills.filter((s) => s.why === "selected" && s.axis === axis).map((s) => s.id);
  const list = (ids: string[]): string => (ids.length > 0 ? ids.join(", ") : "none");
  const persona = [
    ...new Set(
      asm.steps.flatMap((step) =>
        step.skills.filter((s) => s.why === "selected" && s.axis === "persona").map((s) => s.id),
      ),
    ),
  ];
  const genre = asm.genre;
  return [
    `Rewrite ${asm.round} for story ${asm.story.id}. Assembled from the project's settings; nothing here needs your approval:`,
    ...(rewrite.unfinished ? unfinishedLines("rewrite", rewrite.again, rewrite.unfinished) : []),
    `  style:       ${rewrite.style}`,
    `  align to:    ${rewrite.align_to ?? "no person named — judged by genre, goal, facts and visuals"}`,
    `  base:        ${
      rewrite.previous
        ? `rewrite ${rewrite.previous.id} (${rewrite.previous.script.scenes.length} scenes), from ${baseText(rewrite.base)}`
        : baseText(rewrite.base)
    }`,
    ...(rewrite.series
      ? [
          `  series:      ${rewrite.series.id} episode ${rewrite.series.episode} (bible digest ${rewrite.series.bible_digest.slice(0, 12)})`,
          ...(rewrite.series.previousEpisode
            ? [
                `  previous:    episode ${rewrite.series.episode - 1}, rewrite ${rewrite.series.previousEpisode.id}${rewrite.series.previousEpisode.bible.id !== rewrite.series.id ? ` (written against bible ${rewrite.series.previousEpisode.bible.id}, digest ${rewrite.series.previousEpisode.bible.digest.slice(0, 12)})` : ""}`,
              ]
            : rewrite.series.episode > 1
              ? [
                  `  previous:    none; no rewrite of episode ${rewrite.series.episode - 1} is written yet, so the opening checks against the bible's handoffs alone`,
                ]
              : [
                  `  previous:    none; the first episode checks against the bible's handoffs alone`,
                ]),
        ]
      : []),
    ...(rewrite.reaction
      ? [
          `  you said:    "${brief(rewrite.reaction.words, 160)}"`,
          `  direction:   ${rewrite.reaction.direction.from === "none" ? "none chosen; your words are the direction" : directionLabel(rewrite.reaction.direction)}`,
        ]
      : []),
    `  genre:       ${
      genre
        ? `${genre.id}${genre.kind !== undefined ? ` (kind: ${genre.kind})` : ""}, declared in ${genre.from.layer}:${genre.from.layer_id}, chosen by ${genre.chosen_by.layer}:${genre.chosen_by.layer_id}`
        : "none named"
    }`,
    `  topic:       ${asm.topic ?? "none; the material says what it is about"}`,
    `  material:    ${
      asm.material.length > 0
        ? asm.material.map((m) => `${m.name} (${m.kind}, ${sizeText(m.bytes)})`).join(", ")
        : "none"
    }`,
    `  goal:        ${asm.goal.from === "story" ? "this piece's own" : "the project's default"}, recorded ${stamp(asm.goal.recorded_at, deps.timeZone)}`,
    `                 for: ${asm.goal.answers.audience}`,
    `                 to do: ${asm.goal.answers.desired_action}`,
    `                 takes away: ${asm.goal.answers.takeaway}`,
    `  principles:  ${list(selected(writer, "principles"))}`,
    `  style:       ${list(selected(writer, "style"))}`,
    `  route:       ${list(selected(writer, "route"))}`,
    ...(persona.length > 0 ? [`  persona:     ${persona.join(", ")}`] : []),
    `  writer:      ${routeText(writer.route)} as ${writer.def.role}`,
    ...(rewrite.cinematography
      ? [
          `  cinematographer: ${routeText((asm.steps.find((x) => x.def.id === "cinematography") as StepSetup).route)} as cinematographer (script type "${rewrite.style}", pairing ${rewrite.cinematography.pairing.digest.slice(0, 12)})`,
          `  effects:     ${rewrite.cinematography.pairing.vfx_techniques.length > 0 ? rewrite.cinematography.pairing.vfx_techniques.join(", ") : "no technique list configured"}`,
          `  reference images: ${rewrite.cinematography.reference_images.length > 0 ? rewrite.cinematography.reference_images.map((i) => i.path).join(", ") : "none configured"}`,
          ...(rewrite.cinematography.shot_book
            ? [
                `  shot book:   lock cards ${rewrite.cinematography.shot_book.lock_cards.path} (${rewrite.cinematography.shot_book.lock_cards.cards.cards.map((c) => c.id).join(", ") || "no cards"}), transition kinds ${rewrite.cinematography.shot_book.transition_kinds.join(", ") || "none configured"}`,
              ]
            : []),
        ]
      : []),
    ...(rewrite.video_prompt
      ? [
          `  video prompt: on (single-shot, D-67)${rewrite.video_prompt.label !== null ? `, label "${rewrite.video_prompt.label}"` : ""}; art direction ${rewrite.video_prompt.slots.art_direction ? `from ${rewrite.video_prompt.slots.art_direction.from.layer}:${rewrite.video_prompt.slots.art_direction.from.layer_id}` : "none set"}; cards ${rewrite.video_prompt.slots.cards.map((c) => c.id).join(", ") || "none set"}; craft references ${CRAFT_REFERENCES.map((doc) => doc.name).join(", ")}`,
        ]
      : []),
    `  reviewer:    ${routeText(reviewer.route)} as ${reviewer.def.role}`,
    `  modules:     ${moduleLine(asm.modules)}`,
    `  standard:    ${
      asm.standard
        ? `"${asm.standard.title}" (${asm.standard.bars.map((b) => b.id).join(", ")}); the reviewer notes each bar`
        : "none; the reviewer judges from the principles and the goal"
    }`,
    limitsLine(limitsOf(asm)),
  ];
}

/** What was assembled for a series draft, for the person to read. Not a question. */
function seriesAssemblyLines(deps: Deps, asm: Assembly): string[] {
  const series = asm.series as NonNullable<Assembly["series"]>;
  const writer = asm.steps.find((s) => s.def.id === "series") as StepSetup;
  const reviewer = asm.steps.find((s) => s.def.id === "series-review") as StepSetup;
  const selected = (step: StepSetup, axis: string): string[] =>
    step.skills.filter((s) => s.why === "selected" && s.axis === axis).map((s) => s.id);
  const list = (ids: string[]): string => (ids.length > 0 ? ids.join(", ") : "none");
  const persona = [
    ...new Set(
      asm.steps.flatMap((step) =>
        step.skills.filter((s) => s.why === "selected" && s.axis === "persona").map((s) => s.id),
      ),
    ),
  ];
  const genre = asm.genre;
  const base = rewriteBase(asm.project, asm.story, undefined);
  return [
    `Series ${asm.round} for story ${asm.story.id}. Assembled from the project's settings; nothing here needs your approval:`,
    ...(series.unfinished ? unfinishedLines("bible", series.again, series.unfinished) : []),
    `  base:        ${baseText(base)}`,
    ...(series.reaction
      ? [
          `  you said:    "${brief(series.reaction.words, 160)}"`,
          `  direction:   ${series.reaction.direction.from === "none" ? "none chosen; your words are the direction" : directionLabel(series.reaction.direction)}`,
          `  about:       bible ${series.previous?.id ?? ""}`,
        ]
      : []),
    `  genre:       ${
      genre
        ? `${genre.id}${genre.kind !== undefined ? ` (kind: ${genre.kind})` : ""}, declared in ${genre.from.layer}:${genre.from.layer_id}, chosen by ${genre.chosen_by.layer}:${genre.chosen_by.layer_id}`
        : "none named"
    }`,
    `  topic:       ${asm.topic ?? "none; the material says what it is about"}`,
    `  material:    ${
      asm.material.length > 0
        ? asm.material.map((m) => `${m.name} (${m.kind}, ${sizeText(m.bytes)})`).join(", ")
        : "none"
    }`,
    `  goal:        ${asm.goal.from === "story" ? "this piece's own" : "the project's default"}, recorded ${stamp(asm.goal.recorded_at, deps.timeZone)}`,
    `                 for: ${asm.goal.answers.audience}`,
    `                 to do: ${asm.goal.answers.desired_action}`,
    `                 takes away: ${asm.goal.answers.takeaway}`,
    `  principles:  ${list(selected(writer, "principles"))}`,
    `  style:       ${list(selected(writer, "style"))}`,
    `  route:       ${list(selected(writer, "route"))}`,
    ...(persona.length > 0 ? [`  persona:     ${persona.join(", ")}`] : []),
    `  reviewer:    ${routeText(reviewer.route)} as ${reviewer.def.role}`,
    `  modules:     ${moduleLine(asm.modules)}`,
    `  standard:    ${
      asm.standard
        ? `"${asm.standard.title}" (${asm.standard.bars.map((b) => b.id).join(", ")}); the reviewer notes each bar`
        : "none; the reviewer judges from the principles and the goal"
    }`,
    limitsLine(limitsOf(asm)),
  ];
}

/** The route a step of this assembly ran under, as the record holds it. */
function routeRecord(
  asm: Assembly,
  step: DraftStepId,
): { kind: string; model: string; effort: string } {
  const route = (asm.steps.find((s) => s.def.id === step) as StepSetup).route;
  return { kind: route.kind, model: route.model, effort: route.effort };
}

export interface RewriteOptions {
  dryRun?: boolean;
  /** Start a new rewrite even when one of the same request is unfinished (`--fresh`, D-104). */
  fresh?: boolean;
  /** The variant to rewrite from, when it is not the accepted one. */
  from?: string;
  /** The previous rewrite to rewrite from, with the person's reaction to it (D-37). */
  fromRewrite?: string;
  /** The person whose writing voice the rewrite aligns to. */
  alignTo?: string;
  /** The series bible this rewrite is an episode of (D-39); with `episode`. */
  series?: string;
  /** Which episode of the bible this rewrite is (D-39); with `series`. */
  episode?: number;
  /** Seconds an agent has to start, for this run only (`--start-timeout`, D-60). */
  startTimeout?: number;
  /** Seconds the host waits for one step, for this run only (`--wait-timeout`, D-60). */
  waitTimeout?: number;
}

/**
 * A rewrite of the very same request is on record, and nothing of the
 * person's since (D-108): written again, whatever they said about it would
 * be lost, because nothing asked for it. A round refuses the same way. Any
 * word of theirs, or material added since, lets it through; so does --fresh.
 */
function refuseUnheard(
  project: Project,
  story: Story,
  rewrite: NonNullable<Assembly["rewrite"]>,
): void {
  const at = story.records.findLastIndex((r) => {
    if (r.type !== "rewrite") return false;
    const filed = r as RewriteRecord;
    return (
      filed.style === rewrite.style &&
      filed.align_to === rewrite.align_to &&
      filed.base.draft === rewrite.base.draft &&
      filed.base.variant === rewrite.base.variant &&
      filed.base.rewrite === rewrite.base.rewrite &&
      filed.series?.id === rewrite.series?.id &&
      filed.series?.episode === rewrite.series?.episode
    );
  });
  if (at === -1) return;
  const last = story.records[at] as RewriteRecord;
  const written = listDraftRuns(project, story.id)
    .filter((r) => r.rewrite_id === last.id)
    .map((r) => r.created_at)
    .sort()[0];
  const heard = story.records
    .slice(at + 1)
    .some((r) => fromPerson((r as { source?: { kind?: string } }).source));
  if (heard || (written !== undefined && (story.material ?? []).some((m) => m.added_at > written)))
    return;
  throw notReady(
    "rewrite_waiting_for_reaction",
    [
      `Rewrite ${last.id} was written from this same request, and nothing the person said since is on record. Nothing was started.`,
      `When they said how it reads, record it first, in their exact words, and answer it:`,
      `  bungo feel --story ${story.id} --rewrite ${last.id} ${RELAY_HINT}`,
      `  bungo rewrite --story ${story.id} ${flag("style", rewrite.style)} --from-rewrite ${last.id}${rewrite.align_to !== null ? ` ${flag("align-to", rewrite.align_to)}` : ""}`,
      `When they take it: bungo accept --story ${story.id} --rewrite ${last.id} ${RELAY_HINT}`,
      "To write the same request once more without a word of theirs, for example because the project's settings changed: the same command with --fresh.",
    ].join("\n"),
    { rewrite: last.id },
  );
}

/**
 * `bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]`:
 * from the base copy already accepted (or the variant named with --from, or
 * the latest round's v1), a writer step on the script stage rewrites it into
 * a full script in the named style, and a separate reviewer run performs the
 * alignment step — voice first, then goal, facts, and visuals second. The
 * ledger holds one rewrite record per invocation; the script is final only
 * when a person says so.
 */
export async function cmdRewrite(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  style: string,
  options: RewriteOptions = {},
): Promise<CommandResult> {
  if (!options.dryRun) requireHost(deps.env, "Rewriting a draft");
  const project = openProject(projectDir ?? deps.cwd);
  const asm = assembleRewrite(
    deps,
    project,
    storyId,
    style,
    options.alignTo ?? null,
    options.from,
    options.fromRewrite,
    options.series,
    options.episode,
    options.fresh === true,
  );
  asm.limits = watchOptions(project, asm.layers, overrideOf(options));
  const rewrite = asm.rewrite as NonNullable<Assembly["rewrite"]>;
  if (!options.dryRun && options.fresh !== true && !rewrite.unfinished)
    refuseUnheard(project, asm.story, rewrite);
  const assembled = rewriteAssemblyLines(deps, asm);
  const assembly = {
    story: storyId,
    rewrite: asm.round,
    style: rewrite.style,
    align_to: rewrite.align_to,
    base: {
      draft: rewrite.base.draft,
      variant: rewrite.base.variant,
      ...(rewrite.base.rewrite ? { rewrite: rewrite.base.rewrite } : {}),
    },
    ...(rewrite.series
      ? {
          series: {
            id: rewrite.series.id,
            episode: rewrite.series.episode,
            bible_digest: rewrite.series.bible_digest,
          },
        }
      : {}),
    ...(rewrite.reaction ? { reaction: rewrite.reaction.id } : {}),
    ...(rewrite.unfinished ? { unfinished: rewrite.unfinished } : {}),
    limits: runLimits(limitsOf(asm)),
    ...(rewrite.cinematography
      ? {
          cinematography: {
            pairing_digest: rewrite.cinematography.pairing.digest,
            vfx_techniques: rewrite.cinematography.pairing.vfx_techniques,
            reference_images: rewrite.cinematography.reference_images.map((i) => ({
              path: i.path,
              sha256: i.sha256,
            })),
            ...(rewrite.cinematography.shot_book
              ? {
                  shot_book: {
                    lock_cards: {
                      path: rewrite.cinematography.shot_book.lock_cards.path,
                      sha256: rewrite.cinematography.shot_book.lock_cards.sha256,
                    },
                    transition_kinds: rewrite.cinematography.shot_book.transition_kinds,
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(rewrite.video_prompt
      ? {
          video_prompt: {
            label: rewrite.video_prompt.label,
            art_direction: rewrite.video_prompt.slots.art_direction
              ? {
                  from: rewrite.video_prompt.slots.art_direction.from,
                  sha256: sha256(rewrite.video_prompt.slots.art_direction.text),
                }
              : null,
            cards: rewrite.video_prompt.slots.cards.map((card) => card.id),
            references: CRAFT_REFERENCES.map((doc) => doc.name),
          },
        }
      : {}),
    genre: packetGenre(asm.genre),
    topic: asm.topic,
    material: asm.material.map(({ file: _file, ...rest }) => rest),
    goal: asm.goal,
    modules: asm.modules.switches,
    standard: asm.standard
      ? {
          title: asm.standard.title,
          sha256: standardDigest(asm.standard),
          bars: asm.standard.bars.map((b) => b.id),
        }
      : null,
    steps: asm.steps.map((s) => ({
      step: s.def.id,
      role: s.def.role,
      route: s.route,
      network: s.def.network,
      skills: s.skills.filter((k) => k.why === "selected").map((k) => ({ id: k.id, axis: k.axis })),
    })),
    warnings: asm.warnings,
    hints: asm.hints,
  };
  const notes = [
    ...asm.warnings.map((w) => `Warning: ${w}`),
    ...asm.hints.map((h) => `Hint: ${h}`),
  ];

  if (options.dryRun) {
    const held = new Map<DraftStepId, HeldStep>();
    const first = asm.steps[0] as StepSetup;
    const plan = planStep(asm, first, held);
    const earlier = listDraftRuns(project, storyId).filter(
      (r) => r.round === asm.round && r.step === first.def.id && r.rewrite_id === rewrite.id,
    );
    const built = buildStep(
      deps,
      asm,
      first,
      plan,
      earlier.length + 1,
      rejectedEarlier(earlier, plan.sha256),
    );
    return {
      exit: 0,
      data: {
        dry_run: true,
        assembly,
        packet: built.packet,
        package_sha256: built.package_sha256,
        prompt: built.prompt,
        argv: built.argv,
      },
      text: [
        "Dry run: nothing was written and hc was not contacted.",
        ...assembled,
        `Would start with the ${first.def.id} step. argv: ${JSON.stringify(built.argv)}`,
        `  Its packet and the prompt its agent would read are in --json (packet, prompt).`,
        ...notes,
      ],
    };
  }

  const began = deps.now();
  for (const line of assembled) deps.progress(line);
  for (const line of notes) deps.progress(line);
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Nothing was started.`,
    );
  }
  const held = new Map<DraftStepId, HeldStep>();
  // The cinematography and align runs a camera round replaced (D-73).
  const replaced: {
    round: number;
    review: CameraRoundReview;
    runs: HeldStep[];
    /** Why the round's runs were not kept, when they failed (D-73). */
    failed?: string;
    /** What the round may have left running, each with how to end it (D-75). */
    still_running?: string[];
  }[] = [];
  try {
    for (const step of asm.steps) {
      held.set(step.def.id, await runStep(deps, hc, asm, step, held));
      const made = step.def.id === "brief" ? firstBrief(asm, held) : null;
      if (made)
        for (const line of briefLines(
          made,
          asm.fill ? { fill: "next", caps: asm.fill } : { fill: "off" },
        ))
          deps.progress(line);
    }
    // Camera rounds (D-73), only when the person set some: while the
    // reviewer does not pass the camera, the cinematographer gets one more
    // pass with the reviewer's breaks, then the reviewer checks again.
    const mode = asm.rewrite?.video_prompt;
    const cine = asm.steps.find((s) => s.def.id === "cinematography");
    const align = asm.steps.find((s) => s.def.id === "align");
    for (let round = 1; mode && cine && align && round <= mode.camera_rounds; round += 1) {
      const lastAlign = held.get("align") as HeldStep;
      const lastCine = held.get("cinematography") as HeldStep;
      const check = cameraCheckOf(readCandidateJson(lastAlign.frozen, ALIGNMENT_FILE));
      if (check === null || check.fit === "yes") break;
      const review = { fit: check.fit, notes: check.notes, breaks: check.breaks };
      deps.progress(
        `Camera round ${round} of ${mode.camera_rounds}: the reviewer's camera check is "${check.fit}"; the cinematographer mends it, then the reviewer checks again.`,
      );
      const roundAsm: Assembly = {
        ...asm,
        rewrite: {
          ...(asm.rewrite as NonNullable<Assembly["rewrite"]>),
          video_prompt: {
            ...mode,
            camera_round: { round, of: mode.camera_rounds, review, previous: lastCine.frozen },
          },
        },
      };
      // A round that fails leaves the rewrite as the last pass made it: a
      // round is a chance to mend the camera, never a new way to fail. A
      // rejected pass, a wait that ran out and a lost connection to hc all
      // end the round the same way, with what it left running ended (D-73).
      let working: "cinematography" | "align" = "cinematography";
      // The runs that were over before the round: whatever it starts is new
      // (D-75), and so is a run of an earlier invocation it picks up (D-104).
      const before = new Set(
        listDraftRuns(project, storyId)
          .filter((r) => !IN_FLIGHT.includes(r.state))
          .map((r) => r.run_id),
      );
      try {
        const nextCine = await runStep(deps, hc, roundAsm, cine, held);
        working = "align";
        const trial = new Map(held).set("cinematography", nextCine);
        const nextAlign = await runStep(deps, hc, asm, align, trial);
        held.set("cinematography", nextCine).set("align", nextAlign);
        replaced.push({ round, review, runs: [lastCine, lastAlign] });
      } catch (error) {
        const lost = error instanceof HcTransportError || error instanceof HcRpcError;
        if (!(error instanceof BungoError) && !lost) throw error;
        const mine = () =>
          listDraftRuns(project, storyId).filter(
            (r) =>
              r.rewrite_id === asm.rewrite?.id &&
              (r.step === "cinematography" || r.step === "align") &&
              !before.has(r.run_id),
          );
        // A start that failed says why in its run's own history (D-75).
        const started = mine().at(-1);
        const note = started?.state === "failed" ? started.history.at(-1)?.note : undefined;
        const why = cameraRoundFailure(working, error, note);
        const left = await endRoundRuns(
          deps,
          project,
          hc,
          mine(),
          `camera round ${round} ended: ${why}`,
          // An uncertain start is a connection that dropped too (D-75).
          lost || (error as BungoError).code === "delivery_uncertain",
        );
        deps.progress(
          `Camera round ${round} did not finish: ${why}. The rewrite keeps the camera the reviewer checked before it.${left.length > 0 ? ` ${left.join(" ")}` : ""}`,
        );
        replaced.push({
          round,
          review,
          runs: [],
          failed: why,
          ...(left.length > 0 ? { still_running: left } : {}),
        });
        break;
      }
    }
  } catch (error) {
    // A rewrite whose alignment did not finish is not on record. The person
    // still sees the script, marked as not yet aligned.
    const written = held.get("cinematography") ?? held.get("rewrite");
    if (error instanceof BungoError && written && !held.has("align")) {
      const shown = scriptOf(readCandidateJson(written.frozen, SCRIPT_FILE));
      for (const [index, scene] of shown.scenes.entries()) {
        deps.progress(`── Scene ${scene.id} (${scene.timing_seconds}s, not yet aligned) ──`);
        deps.progress(`Picture: ${scene.picture}`);
        const camera = cameraLine(scene);
        if (camera !== null) deps.progress(`Camera: ${camera}`);
        // Narration and lines in the order they are spoken (D-79), as the
        // other displays show them; a script without piece, its voiceover.
        for (const said of spokenIn(shown, index))
          deps.progress(
            said.kind === "narration"
              ? `Voiceover: ${said.line}`
              : `Line: ${said.entry.speaker}: "${said.entry.line}"`,
          );
        if (scene.on_screen !== null) deps.progress(`On screen: ${scene.on_screen}`);
        deps.progress("");
      }
      deps.progress(
        "This script is written but not yet aligned, so the rewrite is not on record. Run the same command again to finish it.",
      );
    }
    if (error instanceof HcTransportError || error instanceof HcRpcError) {
      throw notReady(
        "hc_lost",
        `The connection to hc was lost while the rewrite was being written (${error.message}). Nothing was recorded and nothing is lost: run \`${rewrite.again}\` again and it picks up where it stopped.`,
      );
    }
    throw error;
  } finally {
    await hc.close().catch(() => undefined);
  }

  // File the rewrite: evidence for each step, then one record on the ledger.
  const current = loadStory(project, storyId);
  if (current.revision !== asm.story.revision) {
    throw conflict(
      "story_moved",
      `Story "${storyId}" changed while the rewrite was being written. Nothing was recorded; the collected steps are kept. Run \`${rewrite.again}\` again.`,
    );
  }
  const finalStep = (held.get("cinematography") ?? held.get("rewrite")) as HeldStep;
  const writerRun = finalStep.run;
  for (const done of held.values()) {
    for (const target of done.run.review_targets) {
      if (target.run_id !== writerRun.run_id || target.tree_sha256 !== writerRun.tree_sha256) {
        throw conflict(
          "review_of_other_bytes",
          `The ${done.run.step} step read another script than the one this rewrite holds. Nothing was recorded. Run \`${rewrite.again}\` again.`,
        );
      }
    }
  }
  const at = deps.now().toISOString();
  const ran = asm.steps.filter((step) => held.has(step.def.id));
  const runs: DraftRunRef[] = ran.map((step) => {
    const done = held.get(step.def.id) as HeldStep;
    return {
      step: step.def.id,
      role: step.def.role,
      run_id: done.run.run_id,
      attempt_id: attemptId(done.run),
      tree_sha256: done.run.tree_sha256 as string,
      evidence: fileEvidence(project, done.run, done.frozen),
    };
  });
  const scriptDoc = readCandidateJson(finalStep.frozen, SCRIPT_FILE);
  const alignmentDoc = readCandidateJson(
    (held.get("align") as HeldStep).frozen,
    ALIGNMENT_FILE,
  ) as Alignment;
  // The script is read once, as the host holds it (D-72): its checks and
  // its printing use the same parsed script.
  const heldScript = scriptOf(scriptDoc);
  const scenes = heldScript.scenes;
  const sceneIds = scenes.map((scene) => scene.id);
  const fluency = fluencyCheckOf(alignmentDoc, sceneIds);
  const cameraCheck = cameraCheckOf(alignmentDoc, sceneIds);
  // The frame sheet (D-54): built and filed by the host, never the agent.
  const shotBook = rewrite.cinematography?.shot_book ?? null;
  const frameSheet = shotBook
    ? buildFrameSheet({
        story: storyId,
        rewrite: rewrite.id,
        series: rewrite.series
          ? {
              id: rewrite.series.id,
              episode: rewrite.series.episode,
              bible_digest: rewrite.series.bible_digest,
            }
          : null,
        script: scriptDoc,
        frames: readCandidateJson(finalStep.frozen, FRAMES_FILE),
        lockCards: shotBook.lock_cards.cards,
        lockCardsPath: shotBook.lock_cards.path,
        lockCardsSha256: shotBook.lock_cards.sha256,
        referenceImages: (rewrite.cinematography?.reference_images ?? []).map((image, i) => ({
          path: image.path,
          sha256: image.sha256,
          input: `reference-images/${i + 1}-${path.basename(image.path)}`,
        })),
        pairingDigest: rewrite.cinematography?.pairing.digest ?? "",
      })
    : null;
  const frameSheetText = frameSheet ? `${JSON.stringify(frameSheet, null, 2)}\n` : null;
  if (frameSheetText) {
    const evidenceDir = path.join(
      project.root,
      ...evidenceRel(storyId, finalStep.run.run_id).split("/"),
    );
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(path.join(evidenceDir, FRAME_SHEET_FILE), frameSheetText);
  }
  // The script as the host holds it, piece included (D-72): a mode
  // script's spoken lines are copy, checked like the voiceover.
  const text = scriptText(heldScript);
  const materialText = materialTexts(asm)
    .map((m) => m.text)
    .join("\n");
  // The host's own check of the facts: which locked numbers the script kept,
  // which it dropped, and which numbers it states that neither the base nor
  // the material states. The alignment's own lists are its claims, not the check.
  const facts = checkScriptFacts({ script: text, base: rewrite.base.text, material: materialText });
  // A voice marker is only as good as its span in the script: the host looks
  // every quoted span up in its own copy of it.
  const markers = markersOf(alignmentDoc);
  const markerCheck = checkVoiceMarkers({ script: text, markers });
  const unconfirmed = rewrite.voice_skill ? [] : markers.map((m) => m.marker);
  // Continuity, for an episode bound to a bible (D-39, D-42): the align
  // step's breaks, plus the host's own check of the details the bible gives
  // to other episodes. A break is reported like a fact failure: the person
  // reads the script either way, and it is final only when they say so.
  const reviewerContinuity = rewrite.series ? continuityOf(alignmentDoc) : null;
  const hostContinuity =
    rewrite.series === null
      ? null
      : checkContinuity({
          script: text,
          bible: rewrite.series.bible,
          episode: rewrite.series.episode,
        });
  const continuityBreaks = [
    ...(reviewerContinuity?.breaks ?? []),
    ...(hostContinuity?.breaks ?? []).map((b) => `${b} (host check)`),
  ];
  const continuity =
    rewrite.series === null
      ? null
      : {
          fit: reviewerContinuity?.fit ?? "no",
          notes: reviewerContinuity?.notes ?? "the align step handed in no continuity section",
          breaks: continuityBreaks,
        };
  const totalSeconds = scenes.reduce(
    (sum, scene) => sum + (Number.parseFloat(scene.timing_seconds) || 0),
    0,
  );
  const record: RewriteRecord = {
    ...newRewriteRecord({
      id: rewrite.id,
      style: rewrite.style,
      alignTo: rewrite.align_to,
      base: {
        draft: rewrite.base.draft,
        variant: rewrite.base.variant,
        ...(rewrite.base.rewrite ? { rewrite: rewrite.base.rewrite } : {}),
      },
    }),
    script: { scenes: scenes.length, timing_seconds: String(totalSeconds) },
    alignment: {
      voice_fit: alignmentDoc.voice.fit,
      facts_kept: facts.kept,
      facts_missing: facts.missing,
      facts_invented: facts.invented,
      visual_mismatches: textListOf(alignmentDoc.visuals.mismatches) ?? [],
      voice_markers_unconfirmed: unconfirmed,
      ...(fluency ? { fluency } : {}),
      ...(continuity ? { continuity } : {}),
      ...(rewrite.cinematography
        ? {
            camera: cameraCheck ?? {
              fit: "no" as const,
              notes: "the align step handed in no camera section",
              breaks: [],
            },
          }
        : // In the mode a reviewer's camera verdict is kept even without a
          // cinematographer (D-72): the camera is the writer's then, and
          // bungo video-prompt reports what the reviewer said of it.
          rewrite.video_prompt && cameraCheck
          ? { camera: cameraCheck }
          : {}),
      ...(shotBook
        ? {
            sound: soundCheckOf(alignmentDoc) ?? {
              fit: "no" as const,
              notes: "the align step handed in no sound section",
              breaks: [],
            },
            frames: framesCheckOf(alignmentDoc) ?? {
              fit: "no" as const,
              notes: "the align step handed in no frames section",
              breaks: [],
            },
          }
        : rewrite.video_prompt
          ? {
              ...(soundCheckOf(alignmentDoc)
                ? {
                    sound: soundCheckOf(alignmentDoc) as NonNullable<
                      ReturnType<typeof soundCheckOf>
                    >,
                  }
                : {}),
              ...(framesCheckOf(alignmentDoc)
                ? {
                    frames: framesCheckOf(alignmentDoc) as NonNullable<
                      ReturnType<typeof framesCheckOf>
                    >,
                  }
                : {}),
            }
          : {}),
      ...(rewrite.video_prompt
        ? {
            video_prompt: videoPromptCheckOf(alignmentDoc) ?? {
              fit: "no" as const,
              notes: "the align step handed in no video_prompt section",
              breaks: [],
            },
          }
        : {}),
    },
    ...(rewrite.cinematography
      ? {
          cinematography: {
            pairing_digest: rewrite.cinematography.pairing.digest,
            routes: {
              writer: routeRecord(asm, "rewrite"),
              cinematographer: routeRecord(asm, "cinematography"),
              reviewer: routeRecord(asm, "align"),
            },
            vfx_techniques: rewrite.cinematography.pairing.vfx_techniques,
            reference_images: rewrite.cinematography.reference_images.map((i) => ({
              path: i.path,
              sha256: i.sha256,
            })),
            ...(shotBook && frameSheet && frameSheetText
              ? {
                  shot_book: {
                    lock_cards: {
                      path: shotBook.lock_cards.path,
                      sha256: shotBook.lock_cards.sha256,
                    },
                    transition_kinds: shotBook.transition_kinds,
                    frames: frameSheet.frames.length,
                    frame_sheet_sha256: sha256(frameSheetText),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(rewrite.series
      ? {
          series: {
            id: rewrite.series.id,
            episode: rewrite.series.episode,
            bible_digest: rewrite.series.bible_digest,
          },
        }
      : {}),
    ...(rewrite.video_prompt ? { video_prompt: { label: rewrite.video_prompt.label } } : {}),
    ...(replaced.length > 0
      ? {
          camera_rounds: replaced.map(({ round, review, runs: done, failed, still_running }) => ({
            round,
            review,
            ...(failed !== undefined ? { failed } : {}),
            ...(still_running !== undefined ? { still_running } : {}),
            replaced: done.map((step) => ({
              step: step.run.step,
              run_id: step.run.run_id,
              evidence: fileEvidence(project, step.run, step.frozen),
            })),
          })),
        }
      : {}),
    runs: runs.map((r) => r.run_id),
    evidence: `story-roadmap/runs/${rewrite.id}`,
  };
  const story = appendRecords(project, storyId, current.revision, [record]);
  for (const done of held.values()) {
    saveRun(
      project,
      { ...done.run, draft_record: record.id },
      "adopted",
      `filed as part of ${record.id} at revision ${story.revision}`,
      at,
    );
  }
  // A run a camera round replaced is filed with the rewrite, as its round (D-73).
  for (const { round, runs: done } of replaced)
    for (const step of done)
      saveRun(
        project,
        { ...step.run, draft_record: record.id },
        "adopted",
        `filed as camera round ${round}'s replaced ${step.run.step} run of ${record.id} at revision ${story.revision}`,
        at,
      );
  const sceneLines = scenes.flatMap((scene, index) => {
    const camera = cameraLine(scene);
    // Narration and lines in the order they are spoken (D-78); a script
    // without piece prints its voiceover in its place, as before.
    const spoken = heldScript.piece !== undefined ? spokenIn(heldScript, index) : [];
    // The sound as a renderer reads it (D-73): a sound held as filed that
    // does not read is in --json, never printed half.
    const sound = soundIn(scene);
    return [
      `── Scene ${scene.id} (${scene.timing_seconds}s) ──`,
      `Picture: ${scene.picture}`,
      ...(camera !== null ? [`Camera: ${camera}`] : []),
      ...(sound
        ? [
            `Sound: bed ${sound.bed}; cues ${sound.cues.map((cue) => `${typeof cue.at === "number" ? `${cue.at}s` : `on "${cue.on}"`} ${cue.sound} (serves ${cue.serves})`).join("; ") || "none"}; music ${sound.music ?? "none"}`,
          ]
        : []),
      ...(scene.voiceover !== "" && heldScript.piece === undefined
        ? [`Voiceover: ${scene.voiceover}`]
        : []),
      ...(scene.on_screen !== null ? [`On screen: ${scene.on_screen}`] : []),
      // The beats and the spoken lines of a single-shot video prompt (D-67).
      ...beatsIn(heldScript, scene).map(
        (beat) =>
          `Beat ${beat.seconds ? `${beat.seconds[0]}-${beat.seconds[1]} s` : `${beat.duration} s`}: ${beat.action}${beat.camera ? ` Camera: ${beat.camera}.` : ""}${beat.performance ? ` Performance: ${beat.performance}.` : ""}${beat.sound ? ` Sound: ${beat.sound}.` : ""}`,
      ),
      ...spoken.map((said) =>
        said.kind === "narration"
          ? `Voiceover: ${said.line}`
          : `Line${typeof said.entry.at_seconds === "number" ? ` at ${said.entry.at_seconds} s` : ""}: ${said.entry.speaker}: "${said.entry.line}"`,
      ),
      "",
    ];
  });
  const seamLines = (heldScript.seams ?? []).map((seam) => {
    const pair = record.alignment?.camera?.pairs?.find(
      (entry) => entry.from === seam.from && entry.to === seam.to,
    );
    return `Seam ${seam.from ?? "opening"} -> ${seam.to ?? "ending"} (${seam.kind}): ${seam.state} Carries: ${seam.carries}.${seam.sound ? ` Sound: ${seam.sound}.` : ""}${pair ? ` Holds: ${pair.holds} — ${pair.note}` : ""}`;
  });
  const frameLines = (frameSheet?.frames ?? []).map(
    (frame) =>
      `Frame ${frame.id} (${frame.sha256.slice(0, 12)}): ${frame.parts.map((part) => part.text).join(" ")}${frame.negatives.length > 0 ? ` Negatives: ${frame.negatives.map((part) => part.text).join("; ")}` : ""}`,
  );
  return {
    exit: 0,
    data: {
      story: storyId,
      rewrite: record,
      script: {
        scenes,
        timing_seconds: totalSeconds,
        ...(heldScript.sound ? { sound: heldScript.sound } : {}),
        ...(heldScript.seams ? { seams: heldScript.seams } : {}),
        ...(heldScript.piece ? { piece: heldScript.piece } : {}),
      },
      ...(frameSheet ? { frame_sheet: frameSheet } : {}),
      alignment: alignmentDoc,
      facts,
      voice_markers_found: markerCheck.found.map((m) => m.marker),
      voice_markers_missing: markerCheck.missing.map((m) => m.marker),
      voice_markers_unconfirmed: unconfirmed,
      ...(fluency ? { fluency } : {}),
      ...(continuity ? { continuity } : {}),
      ...(hostContinuity ? { continuity_breaks_host: hostContinuity.breaks } : {}),
      assembly,
    },
    text: [
      `Rewrite ${asm.round} for story ${storyId}, style ${style}${rewrite.align_to ? `, aligned to ${rewrite.align_to}` : ""}${rewrite.series ? `, episode ${rewrite.series.episode} of series ${rewrite.series.id}` : ""}. Written ${clock(began, deps.timeZone)} to ${clock(deps.now(), deps.timeZone)} (${elapsed(began, deps.now())}).`,
      "",
      ...sceneLines,
      `Voice: ${alignmentDoc.voice.fit} — ${alignmentDoc.voice.notes}`,
      `Goal: ${alignmentDoc.goal.fit} — ${alignmentDoc.goal.notes}`,
      ...(record.alignment?.fluency
        ? [
            `Fluency: ${record.alignment.fluency.fit} — ${record.alignment.fluency.notes}`,
            ...(record.alignment.fluency.breaks.length > 0
              ? [`Fluency breaks: ${record.alignment.fluency.breaks.join("; ")}`]
              : []),
            ...record.alignment.fluency.transitions
              .filter((t) => t.holds === "no")
              .map(
                (t) => `Transition ${t.from ?? "opening"} -> ${t.to ?? "ending"}: no — ${t.note}`,
              ),
          ]
        : []),
      ...(continuity
        ? [
            `Continuity: ${continuity.fit} — ${continuity.notes}`,
            ...(continuity.breaks.length > 0
              ? [`Continuity breaks: ${continuity.breaks.join("; ")}`]
              : []),
          ]
        : []),
      ...(record.alignment?.camera
        ? [
            `Camera: ${record.alignment.camera.fit} — ${record.alignment.camera.notes}`,
            ...(record.alignment.camera.breaks.length > 0
              ? [`Camera breaks: ${record.alignment.camera.breaks.join("; ")}`]
              : []),
          ]
        : []),
      ...seamLines,
      ...(record.alignment?.sound
        ? [
            `Sound: ${record.alignment.sound.fit} — ${record.alignment.sound.notes}`,
            ...(record.alignment.sound.breaks.length > 0
              ? [`Sound breaks: ${record.alignment.sound.breaks.join("; ")}`]
              : []),
          ]
        : []),
      ...(record.alignment?.frames
        ? [
            `Frames: ${record.alignment.frames.fit} — ${record.alignment.frames.notes}`,
            ...(record.alignment.frames.breaks.length > 0
              ? [`Frames breaks: ${record.alignment.frames.breaks.join("; ")}`]
              : []),
          ]
        : []),
      ...frameLines,
      ...(record.alignment?.video_prompt
        ? [
            `Video prompt: ${record.alignment.video_prompt.fit} — ${record.alignment.video_prompt.notes}`,
            ...(record.alignment.video_prompt.breaks.length > 0
              ? [`Video prompt breaks: ${record.alignment.video_prompt.breaks.join("; ")}`]
              : []),
          ]
        : []),
      `Facts kept: ${facts.kept.length > 0 ? facts.kept.join(", ") : "none"}`,
      ...(facts.missing.length > 0
        ? [`Facts dropped by the script: ${facts.missing.join(", ")}`]
        : []),
      ...(facts.invented.length > 0
        ? [
            `${facts.invented.length} number(s) in the script are in neither the base nor the material: ${facts.invented.join(", ")}`,
          ]
        : []),
      ...(markerCheck.missing.length > 0
        ? [
            `${markerCheck.missing.length} voice marker(s) rest on a span the host cannot find in the script and are rejected: ${markerCheck.missing.map((m) => m.marker).join(", ")}`,
          ]
        : []),
      ...(unconfirmed.length > 0
        ? [
            `${unconfirmed.length} voice marker(s) rest on no composed voice skill and stay unconfirmed: ${unconfirmed.join(", ")}`,
          ]
        : []),
      ...(alignmentDoc.visuals.mismatches.length > 0
        ? [`Visual mismatches: ${alignmentDoc.visuals.mismatches.join("; ")}`]
        : []),
      ...(alignmentDoc.left_out.length > 0
        ? [`Left out, by claim id: ${alignmentDoc.left_out.join(", ")}`]
        : []),
      "",
      ...asm.hints.map((h) => `Hint: ${h}`),
      `Next: read the script above. To say how it reads: bungo feel --story ${storyId} --rewrite ${record.id}`,
      `  To rewrite it again from this script: bungo rewrite --story ${storyId} ${flag("style", rewrite.style)} --from-rewrite ${record.id}${rewrite.align_to ? ` --align-to ${rewrite.align_to}` : ""}`,
      ...(rewrite.video_prompt
        ? [
            `  To assemble the single-shot video prompt from it: bungo video-prompt --story ${storyId} --rewrite ${record.id}`,
          ]
        : []),
    ],
  };
}

export interface SeriesOptions extends RelayOptions {
  dryRun?: boolean;
  /** draft: start a new bible even when one of the same request is unfinished (`--fresh`, D-104). */
  fresh?: boolean;
  /** The bible the person's words are about, or the one to show. */
  series?: string;
  /** Relayed: the direction the person chose, in their own words. */
  direction?: string;
}

/**
 * `bungo series draft|feel|accept|show`: the bible loop of a story (D-38).
 * A bible is drafted, felt and accepted exactly like a draft round and
 * like a rewrite, and shown with the episodes written against it.
 */
export async function cmdSeries(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  action: string,
  options: SeriesOptions = {},
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  if (options.fresh === true && action !== "draft")
    throw configError(
      "fresh_is_for_draft",
      `--fresh starts a new bible, so only bungo series draft takes it. Nothing was written.`,
    );
  switch (action) {
    case "draft": {
      if (options.series !== undefined)
        throw configError(
          "series_draft_takes_no_series",
          `bungo series draft writes a new bible; it does not take --series. To say how a bible reads, run: bungo series feel --story ${storyId} --series <id>. Nothing was written.`,
        );
      return cmdSeriesDraft(deps, project, storyId, options);
    }
    case "feel": {
      if (options.series === undefined)
        throw configError("missing_option", `--series is required. See bungo series --help.`);
      return seriesFeel(deps, project, storyId, checkId("series", options.series), options);
    }
    case "accept": {
      if (options.series === undefined)
        throw configError("missing_option", `--series is required. See bungo series --help.`);
      return seriesAccept(deps, project, storyId, checkId("series", options.series), options);
    }
    case "show":
      return seriesShow(
        project,
        storyId,
        options.series === undefined ? undefined : checkId("series", options.series),
      );
    default:
      throw configError(
        "unknown_series_action",
        `Unknown series action "${action}". Actions: draft, feel, accept, show. See bungo series --help.`,
      );
  }
}

/**
 * `bungo series draft --story <id> [--dry-run]`: from the accepted copy,
 * a writer step on the script stage drafts the series bible, and a
 * separate reviewer run checks it against the goal, the facts and the arc.
 * The ledger holds one series record per invocation; the bible is final
 * only when a person accepts it.
 */
async function cmdSeriesDraft(
  deps: Deps,
  project: Project,
  storyId: string,
  options: SeriesOptions = {},
): Promise<CommandResult> {
  if (!options.dryRun) requireHost(deps.env, "Drafting a series bible");
  const asm = assembleSeries(deps, project, storyId, options.fresh === true);
  const series = asm.series as NonNullable<Assembly["series"]>;
  const assembled = seriesAssemblyLines(deps, asm);
  const assembly = {
    story: storyId,
    series: asm.round,
    base: (() => {
      const base = rewriteBase(project, asm.story, undefined);
      return { draft: base.draft, variant: base.variant };
    })(),
    ...(series.reaction ? { reaction: series.reaction.id } : {}),
    ...(series.unfinished ? { unfinished: series.unfinished } : {}),
    limits: runLimits(limitsOf(asm)),
    genre: packetGenre(asm.genre),
    topic: asm.topic,
    material: asm.material.map(({ file: _file, ...rest }) => rest),
    goal: asm.goal,
    modules: asm.modules.switches,
    standard: asm.standard
      ? {
          title: asm.standard.title,
          sha256: standardDigest(asm.standard),
          bars: asm.standard.bars.map((b) => b.id),
        }
      : null,
    steps: asm.steps.map((s) => ({
      step: s.def.id,
      role: s.def.role,
      route: s.route,
      network: s.def.network,
      skills: s.skills.filter((k) => k.why === "selected").map((k) => ({ id: k.id, axis: k.axis })),
    })),
    warnings: asm.warnings,
    hints: asm.hints,
  };
  const notes = [
    ...asm.warnings.map((w) => `Warning: ${w}`),
    ...asm.hints.map((h) => `Hint: ${h}`),
  ];

  if (options.dryRun) {
    const held = new Map<DraftStepId, HeldStep>();
    const first = asm.steps[0] as StepSetup;
    const plan = planStep(asm, first, held);
    const earlier = listDraftRuns(project, storyId).filter(
      (r) => r.round === asm.round && r.step === first.def.id && r.series_id === series.id,
    );
    const built = buildStep(
      deps,
      asm,
      first,
      plan,
      earlier.length + 1,
      rejectedEarlier(earlier, plan.sha256),
    );
    return {
      exit: 0,
      data: {
        dry_run: true,
        assembly,
        packet: built.packet,
        package_sha256: built.package_sha256,
        prompt: built.prompt,
        argv: built.argv,
      },
      text: [
        "Dry run: nothing was written and hc was not contacted.",
        ...assembled,
        `Would start with the ${first.def.id} step. argv: ${JSON.stringify(built.argv)}`,
        `  Its packet and the prompt its agent would read are in --json (packet, prompt).`,
        ...notes,
      ],
    };
  }

  const began = deps.now();
  for (const line of assembled) deps.progress(line);
  for (const line of notes) deps.progress(line);
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}). Nothing was started.`,
    );
  }
  const held = new Map<DraftStepId, HeldStep>();
  try {
    for (const step of asm.steps) {
      held.set(step.def.id, await runStep(deps, hc, asm, step, held));
      const made = step.def.id === "brief" ? firstBrief(asm, held) : null;
      if (made)
        for (const line of briefLines(
          made,
          asm.fill ? { fill: "next", caps: asm.fill } : { fill: "off" },
        ))
          deps.progress(line);
    }
  } catch (error) {
    // A bible whose review did not finish is not on record. The person
    // still sees the bible, marked as not yet reviewed.
    const written = held.get("series");
    if (error instanceof BungoError && written && !held.has("series-review")) {
      const doc = readCandidateJson(written.frozen, SERIES_BIBLE_FILE);
      const bible = bibleOf(doc);
      if (bible) {
        for (const line of bibleLines(bible)) deps.progress(line);
        deps.progress("");
      }
      deps.progress(
        "This bible is drafted but not yet reviewed, so it is not on record. Run the same command again to finish it.",
      );
    }
    if (error instanceof HcTransportError || error instanceof HcRpcError) {
      throw notReady(
        "hc_lost",
        `The connection to hc was lost while the bible was being drafted (${error.message}). Nothing was recorded and nothing is lost: run \`bungo series draft --story ${storyId}\` again and it picks up where it stopped.`,
      );
    }
    throw error;
  } finally {
    await hc.close().catch(() => undefined);
  }

  // File the bible: evidence for each step, then one record on the ledger.
  const current = loadStory(project, storyId);
  if (current.revision !== asm.story.revision) {
    throw conflict(
      "story_moved",
      `Story "${storyId}" changed while the bible was being drafted. Nothing was recorded; the collected steps are kept. Run \`bungo series draft --story ${storyId}\` again.`,
    );
  }
  const writerRun = (held.get("series") as HeldStep).run;
  for (const done of held.values()) {
    for (const target of done.run.review_targets) {
      if (target.run_id !== writerRun.run_id || target.tree_sha256 !== writerRun.tree_sha256) {
        throw conflict(
          "review_of_other_bytes",
          `The ${done.run.step} step read another bible than the one this series holds. Nothing was recorded. Run \`bungo series draft --story ${storyId}\` again.`,
        );
      }
    }
  }
  const at = deps.now().toISOString();
  const ran = asm.steps.filter((step) => held.has(step.def.id));
  const runs: DraftRunRef[] = ran.map((step) => {
    const done = held.get(step.def.id) as HeldStep;
    return {
      step: step.def.id,
      role: step.def.role,
      run_id: done.run.run_id,
      attempt_id: attemptId(done.run),
      tree_sha256: done.run.tree_sha256 as string,
      evidence: fileEvidence(project, done.run, done.frozen),
    };
  });
  const bibleDoc = readCandidateJson((held.get("series") as HeldStep).frozen, SERIES_BIBLE_FILE);
  const reviewDoc = readCandidateJson(
    (held.get("series-review") as HeldStep).frozen,
    SERIES_REVIEW_FILE,
  ) as SeriesReview;
  const bible = bibleOf(bibleDoc);
  if (bible === null)
    throw conflict(
      "evidence_changed",
      `The bible of ${series.id} does not read as a bible. Nothing was recorded.`,
    );
  const record: SeriesRecord = {
    ...newSeriesRecord({ id: series.id, bible }),
    review: reviewDoc,
    runs: runs.map((r) => r.run_id),
    evidence: `story-roadmap/runs/${series.id}`,
  };
  const story = appendRecords(project, storyId, current.revision, [record]);
  for (const done of held.values()) {
    saveRun(
      project,
      { ...done.run, draft_record: record.id },
      "adopted",
      `filed as part of ${record.id} at revision ${story.revision}`,
      at,
    );
  }
  return {
    exit: 0,
    data: {
      story: storyId,
      series: record,
      bible,
      review: reviewDoc,
      assembly,
    },
    text: [
      `Series ${asm.round} for story ${storyId}. Drafted ${clock(began, deps.timeZone)} to ${clock(deps.now(), deps.timeZone)} (${elapsed(began, deps.now())}).`,
      "",
      ...bibleLines(bible),
      `Review: ${reviewDoc.fit} — ${reviewDoc.notes}`,
      ...(reviewDoc.findings.length > 0 ? [`Findings: ${reviewDoc.findings.join("; ")}`] : []),
      "",
      ...asm.hints.map((h) => `Hint: ${h}`),
      `Next: read the bible above. To say how it reads: bungo series feel --story ${storyId} --series ${record.id}`,
      `  To accept it: bungo series accept --story ${storyId} --series ${record.id}`,
    ],
  };
}

/** A bible as lines, for the person to read. */
function bibleLines(bible: SeriesBible): string[] {
  return [
    `Logline: ${bible.logline}`,
    "",
    ...bible.episodes.flatMap((episode) => [
      `── Episode ${episode.n}: ${episode.hook} ──`,
      `Owns: ${episode.owns.join("; ")}`,
      "",
    ]),
    `Space: ${bible.space}`,
    ...bible.handoffs.map((handoff, i) => `Handoff ${i + 1}→${i + 2}: ${handoff}`),
    `Facts: ${bible.facts}`,
  ];
}

/**
 * `bungo series feel --story <id> --series <series id>`: the person says
 * how a bible reads (D-38). The words are recorded exactly as typed or
 * relayed, first, with the bible named on the record. There are no entries
 * to decide for a bible reaction — no extractor, no reframer, no replay —
 * so the entry-deciding flags and --replay are refused here; the words are
 * the direction, carried verbatim into the next draft of the bible.
 */
async function seriesFeel(
  deps: Deps,
  project: Project,
  storyId: string,
  seriesId: string,
  options: SeriesOptions,
): Promise<CommandResult> {
  const story = loadStory(project, storyId);
  const record = story.records.find(
    (r): r is SeriesRecord => r.type === "series" && r.id === seriesId,
  );
  if (!record)
    throw notReady(
      "series_missing",
      `Story "${storyId}" has no series bible "${seriesId}". Nothing was recorded.`,
    );
  const { bible } = readSeriesBible(project, storyId, record);
  const base = rewriteBase(project, story, undefined);
  const baseRecord = story.records.find(
    (r): r is DraftRecord => r.type === "draft" && r.id === base.draft,
  );
  const round = baseRecord?.round ?? 0;
  const template = `bungo series feel --story ${storyId} --series ${seriesId} ${RELAY_HINT}`;
  const relay = relayed(deps, options, "Recording how a bible reads", template);
  let words: string;
  let direction: ChosenDirection;
  let source: PersonSource;
  let confirmation: string;
  if (relay) {
    words = relay.words;
    // The review step offers no directions, so a direction here is the
    // person's own words, or none.
    direction = parseDirection(options.direction ?? "", []);
    source = relayedSource(relay.from, relay.words);
    confirmation = sourceText(source);
  } else {
    requirePerson(deps.human, deps.env, "Recording how a bible reads", template);
    heading(deps.human, `How does it read? Story ${storyId}, bible ${seriesId}`, [
      "Your words are recorded exactly as typed, and the next draft of the bible is written from them.",
      "",
    ]);
    for (const line of bibleLines(bible)) deps.human.say(line);
    deps.human.say("");
    const typed = await deps.human.ask("How does it read? Say it in your own words.");
    if (typed.trim() === "")
      throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
    const answer = await deps.human.ask(
      "Where should the next draft go? Type a direction of your own, or press Enter for none.",
    );
    direction = parseDirection(answer, []);
    const directionText =
      direction.from === "person"
        ? `"${brief(direction.words)}" (your own)`
        : "none; your words are the direction";
    confirmation = await confirm(
      deps.human,
      [`how it reads: "${brief(typed, 200)}"`, `direction for the next draft: ${directionText}`],
      "reaction_declined",
    );
    words = typed;
    source = HUMAN_SOURCE;
  }
  const at = deps.now().toISOString();
  const reaction: ReactionRecord = {
    type: "reaction",
    id: `reaction-sr-${deps.randomHex(8)}`,
    stage: "copy",
    draft: base.draft,
    round,
    series: record.id,
    words,
    direction,
    source,
    recorded_at: at,
  };
  const next = appendRecords(project, storyId, story.revision, [reaction]);
  const writeRun = filedRun(
    listDraftRuns(project, storyId).filter((r) => r.series_id === record.id),
    record,
    "series",
  );
  const entry: VoiceLogEntry = {
    id: `vl-${deps.randomHex(8)}`,
    kind: "reaction",
    direction: directionLabel(direction),
    words,
    origin: {
      run_id: writeRun?.run_id ?? "",
      ref: `story/${storyId}/${reaction.id}`,
      story: storyId,
      round,
    },
    confirmation,
    source,
    recorded_at: at,
  };
  const log: VoiceLogFile = {
    schema: "bungo-voice-log/v1",
    entries: [...loadSetup(project).voiceLog, entry],
  };
  writeJson(setupFiles(project).voiceLog, log);
  return {
    exit: 0,
    data: {
      story: storyId,
      series: record.id,
      reaction,
      voice_log_entry: entry.id,
      revision: next.revision,
    },
    text: [
      ...recorded(
        [
          `the person's reaction to bible ${record.id} of story ${storyId} (${reaction.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(words, 200)}"`,
          `direction for the next draft: ${direction.from === "person" ? `"${brief(direction.words)}" (their own)` : "none; your words are the direction"}`,
          `the same words in the project's voice log (${SETUP_REL}/voice-log.json)`,
        ],
        [],
      ),
      compoundingLine(project, loadLayers(project, next)),
      ...convergenceLines(project, loadLayers(project, next), next),
      ...recurrenceLines(project),
      `Next: draft the bible again from these words: bungo series draft --story ${storyId}`,
    ],
  };
}

/**
 * `bungo series accept --story <id> --series <series id>`: the person
 * takes a bible as the arc (D-38, D-40). The bible's digest is recorded on
 * the record, and only then may an episode be written against it. The
 * bible is final only when a person says so; the reviewer never accepts.
 */
async function seriesAccept(
  deps: Deps,
  project: Project,
  storyId: string,
  seriesId: string,
  options: SeriesOptions,
): Promise<CommandResult> {
  const story = loadStory(project, storyId);
  const record = story.records.find(
    (r): r is SeriesRecord => r.type === "series" && r.id === seriesId,
  );
  if (!record)
    throw notReady(
      "series_missing",
      `Story "${storyId}" has no series bible "${seriesId}". Nothing was recorded.`,
    );
  if (record.accepted)
    throw configError(
      "series_accepted",
      `Bible ${seriesId} is already accepted (digest ${(record.digest ?? "").slice(0, 12)}). To change the arc, draft a new bible: bungo series draft --story ${storyId}. Nothing was recorded.`,
    );
  const { bible } = readSeriesBible(project, storyId, record);
  const template = `bungo series accept --story ${storyId} --series ${seriesId} ${RELAY_HINT}`;
  const relay = relayed(deps, options, "Accepting a bible", template);
  let verbatim: string;
  let source: PersonSource;
  if (relay) {
    verbatim = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
    requirePerson(deps.human, deps.env, "Accepting a bible", template);
    heading(deps.human, `Accept a bible. Story ${storyId}, bible ${seriesId}`, [
      "Accepting is your decision and it is recorded as yours. It locks the arc the episodes are written against.",
    ]);
    for (const line of bibleLines(bible)) deps.human.say(line);
    deps.human.say("");
    if (record.review) deps.human.say(`Review: ${record.review.fit} — ${record.review.notes}`);
    verbatim = await deps.human.ask(
      "Anything you want to say about it? Your words are kept as typed. Press Enter to skip.",
    );
    await confirm(
      deps.human,
      [
        `you accept bible ${seriesId} of story ${storyId} as the arc`,
        ...(verbatim.trim() !== "" ? [`your words: "${brief(verbatim, 200)}"`] : []),
      ],
      "acceptance_declined",
    );
    source = HUMAN_SOURCE;
  }
  const at = deps.now().toISOString();
  const digest = bibleDigest(bible);
  const next = updateStory(project, storyId, story.revision, (current) => ({
    ...current,
    records: current.records.map((r) =>
      r.type === "series" && r.id === seriesId
        ? {
            ...r,
            digest,
            accepted: true,
            acceptance: { verbatim, source, recorded_at: at },
          }
        : r,
    ),
  }));
  return {
    exit: 0,
    data: {
      story: storyId,
      series: seriesId,
      digest,
      revision: next.revision,
    },
    text: [
      ...recorded(
        [
          relay
            ? `the person accepted bible ${seriesId} of story ${storyId} (digest ${digest.slice(0, 12)}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"`
            : `you accepted bible ${seriesId} of story ${storyId} (digest ${digest.slice(0, 12)}, revision ${next.revision})`,
        ],
        [],
      ),
      `Next: write an episode against it: bungo rewrite --story ${storyId} --style <word> --series ${seriesId} --episode <n>`,
    ],
  };
}

/**
 * `bungo series show --story <id> [--series <series id>]`: the bibles of a
 * story and the episodes written against them, with the digest each episode
 * used. An episode whose digest no longer matches the accepted bible's is
 * marked stale; nothing is rewritten for it, and staleness never blocks a
 * rewrite (D-40).
 */
function seriesShow(
  project: Project,
  storyId: string,
  seriesId: string | undefined,
): CommandResult {
  const story = loadStory(project, storyId);
  const all = story.records.filter((r): r is SeriesRecord => r.type === "series");
  const shown = seriesId === undefined ? all : all.filter((r) => r.id === seriesId);
  if (seriesId !== undefined && shown.length === 0)
    throw notReady(
      "series_missing",
      `Story "${storyId}" has no series bible "${seriesId}". Nothing was shown.`,
    );
  const current = latestAcceptedSeries(story.records);
  const episodes = story.records.filter(
    (r): r is RewriteRecord => r.type === "rewrite" && r.series !== undefined,
  );
  const episodeLines = (id: string): string[] =>
    episodes
      .filter((r) => r.series?.id === id)
      .map((r) => {
        const stale =
          current !== null &&
          current.digest !== null &&
          (r.series as NonNullable<RewriteRecord["series"]>).bible_digest !== current.digest;
        // Lock-cards drift is reported, never re-shot and never blocking (D-55).
        const book = r.cinematography?.shot_book;
        let cardsDrift = false;
        if (book) {
          try {
            cardsDrift =
              hashFile(path.join(project.root, ...book.lock_cards.path.split("/"))) !==
              book.lock_cards.sha256;
          } catch {
            cardsDrift = true;
          }
        }
        return `  Episode ${(r.series as NonNullable<RewriteRecord["series"]>).episode}: rewrite ${r.id}, style ${r.style}, bible digest ${(r.series as NonNullable<RewriteRecord["series"]>).bible_digest.slice(0, 12)}${stale ? " — stale" : ""}${cardsDrift ? " — shot against other lock cards" : ""}`;
      });
  const lines = shown.flatMap((record) => [
    `Series ${record.id}${record.accepted ? ` — accepted, digest ${(record.digest ?? "").slice(0, 12)}` : " — draft, not accepted"}`,
    `  Logline: ${record.bible.logline}`,
    ...record.bible.episodes.map(
      (episode) => `  Episode ${episode.n}: ${episode.hook} (owns: ${episode.owns.join("; ")})`,
    ),
    `  Space: ${record.bible.space}`,
    `  Handoffs: ${record.bible.handoffs.length} — ${record.bible.handoffs.join(" / ")}`,
    `  Facts: ${record.bible.facts}`,
    ...(record.review ? [`  Review: ${record.review.fit} — ${record.review.notes}`] : []),
    ...episodeLines(record.id),
    "",
  ]);
  return {
    exit: 0,
    data: {
      story: storyId,
      series: shown.map((record) => ({
        ...record,
        episodes: record.bible.episodes.map((episode) => ({
          ...episode,
          rewrites: episodes
            .filter((r) => r.series?.id === record.id && r.series.episode === episode.n)
            .map((r) => ({
              id: r.id,
              bible_digest: (r.series as NonNullable<RewriteRecord["series"]>).bible_digest,
              stale:
                current !== null &&
                current.digest !== null &&
                (r.series as NonNullable<RewriteRecord["series"]>).bible_digest !== current.digest,
            })),
        })),
      })),
    },
    text:
      lines.length > 0
        ? lines
        : [
            `Story ${storyId} has no series bible yet. Draft one: bungo series draft --story ${storyId}`,
          ],
  };
}

/**
 * `bungo feel --rewrite <id>`: the person says how a rewrite reads (D-36).
 * The words are recorded exactly as typed or relayed, first, with the
 * rewrite named on the record. There are no entries to decide for a rewrite
 * reaction — no extractor, no reframer, no replay — so the entry-deciding
 * flags and --replay are refused here; the words are the direction, carried
 * verbatim into the next rewrite from this rewrite.
 */
async function feelRewrite(
  deps: Deps,
  project: Project,
  storyId: string,
  rewriteId: string,
  options: FeelOptions,
): Promise<CommandResult> {
  const story = loadStory(project, storyId);
  const record = story.records.find(
    (r): r is RewriteRecord => r.type === "rewrite" && r.id === rewriteId,
  );
  if (!record)
    throw notReady(
      "rewrite_missing",
      `Story "${storyId}" has no rewrite "${rewriteId}". Nothing was recorded.`,
    );
  if (
    options.replay !== undefined ||
    options.replaySource !== undefined ||
    options.replayedWords !== undefined ||
    (options.keepText ?? []).length > 0 ||
    (options.editText ?? []).length > 0 ||
    (options.add ?? []).length > 0 ||
    options.noEntries === true ||
    options.needsSourceQuote === true ||
    options.run !== undefined ||
    options.drop === true
  )
    throw configError(
      "rewrite_feel_takes_words",
      `A reaction to a rewrite takes only the person's words: bungo feel --story ${storyId} --rewrite ${rewriteId} --relayed-from <where> --verbatim "<their words>" [--direction "<their words>"]. There are no entries to decide for a rewrite reaction. Nothing was recorded.`,
    );
  const { script } = readRewriteScript(project, storyId, record);
  const base = story.records.find(
    (r): r is DraftRecord => r.type === "draft" && r.id === record.base.draft,
  );
  const round = base?.round ?? 0;
  const template = `bungo feel --story ${storyId} --rewrite ${rewriteId} ${RELAY_HINT}`;
  const relay = relayed(deps, options, "Recording how a rewrite reads", template);
  let words: string;
  let direction: ChosenDirection;
  let source: PersonSource;
  let confirmation: string;
  if (relay) {
    words = relay.words;
    // The alignment step offers no directions, so a direction here is the
    // person's own words, or none.
    direction = parseDirection(options.direction ?? "", []);
    source = relayedSource(relay.from, relay.words);
    confirmation = sourceText(source);
  } else {
    requirePerson(deps.human, deps.env, "Recording how a rewrite reads", template);
    heading(deps.human, `How does it read? Story ${storyId}, rewrite ${rewriteId}`, [
      "Your words are recorded exactly as typed, and the next rewrite is written from them.",
      "",
    ]);
    for (const [index, scene] of script.scenes.entries()) {
      deps.human.say(`── Scene ${scene.id} (${scene.timing_seconds}s) ──`);
      deps.human.say(`Picture: ${scene.picture}`);
      // In the order they are spoken (D-78).
      for (const said of spokenIn(script, index))
        deps.human.say(
          said.kind === "narration"
            ? `Voiceover: ${said.line}`
            : `Line: ${said.entry.speaker}: "${said.entry.line}"`,
        );
      if (scene.on_screen !== null) deps.human.say(`On screen: ${scene.on_screen}`);
      deps.human.say("");
    }
    const typed = await deps.human.ask("How does it read? Say it in your own words.");
    if (typed.trim() === "")
      throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
    const answer = await deps.human.ask(
      "Where should the next rewrite go? Type a direction of your own, or press Enter for none.",
    );
    direction = parseDirection(answer, []);
    const directionText =
      direction.from === "person"
        ? `"${brief(direction.words)}" (your own)`
        : "none; your words are the direction";
    confirmation = await confirm(
      deps.human,
      [`how it reads: "${brief(typed, 200)}"`, `direction for the next rewrite: ${directionText}`],
      "reaction_declined",
    );
    words = typed;
    source = HUMAN_SOURCE;
  }
  const at = deps.now().toISOString();
  const reaction: ReactionRecord = {
    type: "reaction",
    id: `reaction-rw-${deps.randomHex(8)}`,
    stage: "copy",
    draft: record.base.draft,
    round,
    rewrite: record.id,
    words,
    direction,
    source,
    recorded_at: at,
  };
  const next = appendRecords(project, storyId, story.revision, [reaction]);
  const writeRun = filedRun(
    listDraftRuns(project, storyId).filter((r) => r.rewrite_id === record.id),
    record,
    "rewrite",
  );
  const entry: VoiceLogEntry = {
    id: `vl-${deps.randomHex(8)}`,
    kind: "reaction",
    direction: directionLabel(direction),
    words,
    origin: {
      run_id: writeRun?.run_id ?? "",
      ref: `story/${storyId}/${reaction.id}`,
      story: storyId,
      round,
    },
    confirmation,
    source,
    recorded_at: at,
  };
  const log: VoiceLogFile = {
    schema: "bungo-voice-log/v1",
    entries: [...loadSetup(project).voiceLog, entry],
  };
  writeJson(setupFiles(project).voiceLog, log);
  return {
    exit: 0,
    data: {
      story: storyId,
      rewrite: record.id,
      reaction,
      voice_log_entry: entry.id,
      revision: next.revision,
    },
    text: [
      ...recorded(
        [
          `the person's reaction to rewrite ${record.id} of story ${storyId} (${reaction.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(words, 200)}"`,
          `direction for the next rewrite: ${direction.from === "person" ? `"${brief(direction.words)}" (their own)` : "none; your words are the direction"}`,
          `the same words in the project's voice log (${SETUP_REL}/voice-log.json)`,
        ],
        [],
      ),
      compoundingLine(project, loadLayers(project, next)),
      ...convergenceLines(project, loadLayers(project, next), next),
      ...recurrenceLines(project),
      `Next: rewrite it again from this script: bungo rewrite --story ${storyId} ${flag("style", record.style)} --from-rewrite ${record.id}`,
    ],
  };
}

export interface FeelOptions extends RelayOptions {
  /** A file that holds what the person already said somewhere else. */
  replay?: string;
  /** Where they said it. Required with `replay`. */
  replaySource?: string;
  /** The rewrite the person's words are about (D-36); absent for a draft round. */
  rewrite?: string;
  /** Relayed: the direction the person chose, as a number or id of an offered one, or in their own words. */
  direction?: string;
  /** Relayed: each proposed entry the person keeps, named by its text as shown. */
  keepText?: string[];
  /** Relayed: "<entry text>=<their words>" for a proposed entry the person reworded. */
  editText?: string[];
  /** Relayed: "<field>=<their words>" for an entry the person adds. */
  add?: string[];
  /** Relayed: the person keeps none of the proposed entries and adds none. */
  noEntries?: boolean;
  /** Relayed: for an added rhetoric entry, the person wants every rhetorical line to rest on a real quote. */
  needsSourceQuote?: boolean;
  /** Relayed: what the person said about a replay nobody confirmed: the words are theirs, or not. */
  replayedWords?: string;
  /** A held run of the extractor whose proposal the person decides now, also once the piece is accepted. */
  run?: string;
  /** With `run`: the person sets that proposal aside; no entry is recorded. */
  drop?: boolean;
}

/**
 * Why there is nothing to feel yet, and where the person's words go before
 * any round: an instruction or a view about the piece is a direction, which
 * the first round is given (D-58; the need of PR #36, D-60).
 */
function noRoundToFeel(storyId: string): string {
  return `Nothing has been drafted for story "${storyId}" yet, so there is no round to say how it reads. Write a round first: bungo draft --story ${storyId}. What the person said about the piece before any round (an instruction, a view of theirs) is a direction, and the first round is given it: bungo direction --story ${storyId} --decided-by person ${RELAY_HINT}`;
}

/**
 * `bungo feel`: the person says how the latest round reads, in their own
 * words, and may pick one of the directions the reviewer offered or type
 * one. The words are recorded exactly as typed, first. Then, when the
 * project routes an extractor, an agent proposes what the words come down
 * to in five fields, and the person keeps, rewords, deletes or adds entries
 * before anything of that is recorded.
 *
 * With `--replay <file> --replay-source <where>` it records words the person
 * already said somewhere else. That path is labelled as a replay everywhere,
 * confirms nothing, and is described in `feelReplay`.
 */
export async function cmdFeel(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: FeelOptions = {},
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  if (options.rewrite !== undefined)
    return feelRewrite(deps, project, storyId, options.rewrite, options);
  if (options.run !== undefined || options.drop === true)
    return feelHeldRun(deps, project, storyId, options);
  if (options.replay !== undefined || options.replaySource !== undefined)
    return feelReplay(deps, project, storyId, options);
  const feelRelay = `bungo feel --story ${storyId} ${RELAY_HINT}`;
  const relay = relayed(deps, options, "Recording how a draft reads", feelRelay);
  if (relay) return feelRelayed(deps, project, storyId, options, relay);
  requirePerson(deps.human, deps.env, "Recording how a draft reads", feelRelay);
  let story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const cap = reviewLoopCap(layers)?.max_rounds ?? null;
  const latest = draftState(story, cap).latest;
  if (!latest) {
    throw notReady("no_draft", noRoundToFeel(storyId));
  }
  const extractor = extractorOrWhy(project, layers);
  const text: string[] = [];
  const done = (
    exit: ExitCode,
    data: Record<string, unknown>,
    lines: readonly string[],
  ): CommandResult => {
    const after = draftState(story, cap);
    return {
      exit,
      data: {
        story: storyId,
        revision: story.revision,
        draft: { rounds: after.rounds.length, next: after.next },
        ...data,
      },
      text: [
        ...text,
        ...lines,
        compoundingLine(project, layers),
        ...convergenceLines(project, layers, story),
        ...recurrenceLines(project),
      ],
    };
  };

  // 1. Feedback that was replayed and that nobody has confirmed comes first.
  let confirmed: FeedbackRecord | null = null;
  for (const replayed of unconfirmedReplays(story)) {
    const step = await confirmReaction(deps, project, story, layers, replayed, extractor);
    if (!step) continue;
    story = step.story;
    confirmed = step.record;
    text.push(...step.lines);
  }
  const loop = draftState(story, cap);
  // Done here only when what was just settled is the reaction the next round
  // answers. A round that still waits, or a piece the person accepted and may
  // want to reopen, goes on to "How does it read?" as it always does.
  if (confirmed && loop.reaction?.id === confirmed.reaction) {
    return done(0, { feedback: confirmed }, [
      `Next: ${nextAfterFeel(storyId, loop, confirmed.entries.length > 0)}`,
    ]);
  }

  // 2. Words already typed about this round, whose entries were never gone through.
  const open = loop.reaction;
  if (
    !confirmed &&
    open &&
    fromPerson(open.source) &&
    feedbackOf(story, open.id) === null &&
    !("missing" in extractor)
  ) {
    deps.human.say(
      `What you said about round ${open.round} is on record: "${brief(open.words, 160)}". Its entries were never gone through.`,
    );
    const instead = (
      await deps.human.ask(
        "Press Enter to go through what it comes down to, or type new to say something else about the round instead.",
      )
    )
      .trim()
      .toLowerCase();
    if (instead !== "new") {
      try {
        const step = await confirmReaction(deps, project, story, layers, open, extractor);
        if (step) {
          story = step.story;
          return done(0, { reaction: open, feedback: step.record }, [
            ...step.lines,
            `Next: ${nextAfterFeel(storyId, draftState(story, cap), step.record.entries.length > 0)}`,
          ]);
        }
      } catch (error) {
        if (!(error instanceof BungoError)) throw error;
        return done(3, { reaction: open, feedback: null, entries_problem: error.code }, [
          `No entries were recorded: ${error.message}`,
          `Next: bungo feel --story ${storyId}   (your words are on record; type new there to say something else instead)`,
          `  or write the next round from the words alone: bungo draft --story ${storyId}`,
        ]);
      }
    }
  }

  // 3. A new reaction: the words first, exactly as typed.
  const content = readRound(project, latest, story);
  const standard = loadStandard(project);
  const held = heldUndecided(project, story);
  if (held.length > 0) {
    deps.human.say("Proposed entries nobody decided are still held:");
    for (const line of heldRunLines(story, held)) deps.human.say(line);
    deps.human.say(
      `To decide one instead, without a new reaction: bungo feel --story ${storyId} --run <run id> (add --drop to set it aside).${loop.acceptance ? " A new reaction reopens the accepted piece." : ""}`,
    );
  }
  heading(
    deps.human,
    `How does it read? Story ${storyId}, round ${latest.round}${cap !== null ? ` of ${cap}` : ""}`,
    ["Your words are recorded exactly as typed, and the next round is written from them.", ""],
  );
  for (const line of roundLines(content, standard?.title ?? null)) deps.human.say(line);
  deps.human.say("");
  // Something may already be recorded in this sitting (a replay settled above).
  // Then stopping here is not "nothing was recorded": say what was, and what was not.
  const stopped = (why: string): CommandResult =>
    done(3, { feedback: confirmed, reaction: null }, [
      `No reaction to round ${latest.round} was recorded: ${why}`,
      `Next: bungo feel --story ${storyId}   (round ${latest.round} still waits for what you say)`,
    ]);
  const words = await deps.human.ask("How does it read? Say it in your own words.");
  if (words.trim() === "") {
    if (text.length > 0) return stopped("no answer was typed.");
    throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
  }
  const answer = await deps.human.ask(
    "Where should the next round go? Type the number of a direction above, type a direction of your own, or press Enter for none.",
  );
  const direction = parseDirection(answer, content.review.directions);
  const directionText =
    direction.from === "reviewer"
      ? `${direction.label} (offered by the reviewer)`
      : direction.from === "person"
        ? `"${brief(direction.words)}" (your own)`
        : "none; your words are the direction";
  let typed: string;
  try {
    typed = await confirm(
      deps.human,
      [`how it reads: "${brief(words, 200)}"`, `direction for the next round: ${directionText}`],
      "reaction_declined",
    );
  } catch (error) {
    if (text.length > 0 && error instanceof BungoError) return stopped("you cancelled it.");
    throw error;
  }
  const at = deps.now().toISOString();
  const record: ReactionRecord = {
    type: "reaction",
    id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
    stage: "copy",
    draft: latest.id,
    round: latest.round,
    words,
    direction,
    source: HUMAN_SOURCE,
    recorded_at: at,
  };
  story = appendRecords(project, storyId, story.revision, [record]);
  const setup = loadSetup(project);
  const entry: VoiceLogEntry = {
    id: `vl-${deps.randomHex(8)}`,
    kind: "reaction",
    direction: directionLabel(direction),
    words,
    origin: {
      run_id: latest.runs.find((r) => r.step === "write")?.run_id ?? "",
      ref: `story/${storyId}/${record.id}`,
      story: storyId,
      round: latest.round,
    },
    confirmation: typed,
    source: HUMAN_SOURCE,
    recorded_at: at,
  };
  const log: VoiceLogFile = {
    schema: "bungo-voice-log/v1",
    entries: [...setup.voiceLog, entry],
  };
  writeJson(setupFiles(project).voiceLog, log);
  const wordsRecorded = recorded(
    [
      `your reaction to round ${latest.round} of story ${storyId} (${record.id}, revision ${story.revision})`,
      `the same words in the project's voice log (${SETUP_REL}/voice-log.json)`,
    ],
    [],
  );
  const data = { reaction: record, voice_log_entry: entry.id };
  // How the person wants the piece to feel, in named terms: after the words
  // and what they come down to, never in their way (D-27).
  const withTerms = async (
    exit: ExitCode,
    got: Record<string, unknown>,
    lines: readonly string[],
  ): Promise<CommandResult> => {
    const terms = await reframeAfterFeel(deps, project, story, layers, record, null);
    story = terms.story;
    return done(exit, { ...got, ...terms.data }, beforeNext(lines, terms.lines));
  };
  if ("missing" in extractor) {
    return await withTerms(0, { ...data, feedback: null }, [
      ...wordsRecorded,
      `Hint: ${extractor.missing}`,
      `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`,
    ]);
  }
  // The words are on record whatever happens next. Taking them apart can be
  // picked up again with the same command.
  for (const line of wordsRecorded) deps.human.say(line);
  try {
    const step = await confirmReaction(deps, project, story, layers, record, extractor);
    if (step) {
      story = step.story;
      return await withTerms(0, { ...data, feedback: step.record }, [
        ...wordsRecorded,
        ...step.lines,
        `Next: ${nextAfterFeel(storyId, draftState(story, cap), step.record.entries.length > 0)}`,
      ]);
    }
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return await withTerms(3, { ...data, feedback: null, entries_problem: error.code }, [
      ...wordsRecorded,
      `No entries were recorded: ${error.message}`,
      `Next: bungo feel --story ${storyId}   (it goes on from your words; they are not asked for again)`,
      `  or write the next round from the words alone: bungo draft --story ${storyId}`,
    ]);
  }
  return await withTerms(0, { ...data, feedback: null }, [
    ...wordsRecorded,
    `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`,
  ]);
}

/**
 * The proposed entries as the agent reads them back to its person: each
 * numbered, with its full text, which is what a relayed pick names it by.
 */
function readBackLines(proposal: Pick<Proposal, "entries" | "questions">): string[] {
  const lines: string[] = [];
  for (const [i, entry] of proposal.entries.entries()) {
    const own = entry.field === "own_version";
    lines.push(
      listItem(
        String(i + 1),
        entry.text,
        [
          `${own ? "your line, as " : ""}${FIELD_TEXT[entry.field].label}`,
          ...(entry.quote !== null && entry.quote !== entry.text
            ? [`your words: "${brief(entry.quote, 240)}"`]
            : []),
          ...(entry.anchor
            ? [
                `tied to: ${entry.anchor.description !== "" ? entry.anchor.description : "no condition"}`,
                `every rhetorical line must rest on a real quote in the material: ${entry.anchor.requires_source_quote ? "yes" : "no"}`,
              ]
            : []),
        ],
        "  ",
      ),
    );
  }
  for (const item of proposal.questions)
    lines.push(`  ?  ${FIELD_TEXT[item.field].label} (\`${item.field}\`): ${item.question}`);
  return lines;
}

/** The proposed entries for --json: each with its number and the text a relayed pick names it by. */
function readBackItems(proposal: Pick<Proposal, "entries">): { number: string; text: string }[] {
  return proposal.entries.map((entry, i) => ({ number: String(i + 1), text: entry.text }));
}

/**
 * What the person decided about the proposed entries, as it was relayed:
 * which they keep and which they reworded, each named by its text as it was
 * read back, and what they add. Nothing is kept by default: an entry that is
 * not named is dropped.
 */
function relayedEntries(
  proposal: Pick<Proposal, "entries" | "questions">,
  options: FeelOptions,
  template: string,
): {
  entries: FeedbackEntry[];
  questions: FeedbackRecord["questions"];
  picked: (ContentPick & { entry: string })[];
} {
  const items = readBackItems(proposal);
  const chosen = relayedSelection(
    {
      action: "Recording what the person's words come down to",
      template,
      noun: "entry",
      plural: "entries",
      texts: items.map((item) => item.text),
      numbers: items.map((item) => item.number),
      listing: readBackLines({ entries: proposal.entries, questions: [] }),
      items,
    },
    options,
    "<the entry's text>=<their words>",
  );
  const kept = new Map<number, FeedbackEntry>();
  for (const [at, words] of [...chosen.entries()].sort((x, y) => x[0] - y[0])) {
    const entry = proposal.entries[at] as FeedbackEntry;
    kept.set(
      at,
      words === null
        ? entry
        : {
            ...entry,
            text: words,
            origin: "edited",
            proposed: entry.proposed ?? {
              text: entry.text,
              ...(entry.anchor ? { anchor: entry.anchor } : {}),
            },
          },
    );
  }
  const added: FeedbackEntry[] = [];
  for (const item of options.add ?? []) {
    const eq = item.indexOf("=");
    const said = eq === -1 ? null : parseAddition(`${item.slice(0, eq)}: ${item.slice(eq + 1)}`);
    if (!said)
      throw configError(
        "invalid_addition",
        `--add takes "<field>=<their words>", with the field one of ${FEEDBACK_FIELDS.join(", ")}. Nothing was recorded.`,
      );
    const asked = proposal.questions.some((q) => q.field === said.field);
    added.push({
      id: "",
      field: said.field,
      text: said.words,
      quote: null,
      origin: asked ? "answered" : "added",
      ...(said.field === "rhetoric"
        ? {
            anchor: {
              description: "",
              requires_source_quote: options.needsSourceQuote === true,
            },
          }
        : {}),
    });
  }
  const keptInOrder = [...kept.entries()].sort((a, b) => a[0] - b[0]);
  const entries = [...keptInOrder.map((e) => e[1]), ...added];
  return {
    entries: entries.map((entry, i) => ({ ...entry, id: `f${i + 1}` })),
    questions: proposal.questions.map((q) => ({
      ...q,
      answered: added.some((entry) => entry.field === q.field),
    })),
    picked: keptInOrder.map(([at], i) => ({
      ...contentPick((proposal.entries[at] as FeedbackEntry).text),
      entry: `f${i + 1}`,
    })),
  };
}

/**
 * `bungo feel --relayed-from <where> --verbatim <words>`: what the person
 * said about the round, passed on word for word by the agent they talk to.
 * It is recorded as theirs and counts exactly like words typed at a
 * terminal: it moves the loop on, it goes into the voice log, and what it
 * comes down to can become a principle.
 *
 * It is two commands, like the two sittings at a terminal:
 *   the words     `--verbatim` holds how the round reads; `--direction` the
 *                 direction they chose. The extractor then proposes entries,
 *                 which are printed for the agent to read back.
 *   the entries   `--keep-text`, `--edit-text`, `--add` or `--no-entries`
 *                 hold what the person decided about them, each entry named
 *                 by its text as it was read back, and `--verbatim` the words
 *                 in which they said so. An entry that is not named is dropped.
 * A replay nobody confirmed is settled the same way, with
 * `--replayed-words mine` or `not-mine`.
 */
async function feelRelayed(
  deps: Deps,
  project: Project,
  storyId: string,
  options: FeelOptions,
  relay: { from: string; words: string },
): Promise<CommandResult> {
  let story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const cap = reviewLoopCap(layers)?.max_rounds ?? null;
  const latest = draftState(story, cap).latest;
  if (!latest) {
    throw notReady("no_draft", noRoundToFeel(storyId));
  }
  const source = relayedSource(relay.from, relay.words);
  const extractor = extractorOrWhy(project, layers);
  const deciding =
    (options.keepText ?? []).length > 0 ||
    (options.editText ?? []).length > 0 ||
    (options.add ?? []).length > 0 ||
    options.noEntries === true;
  const entryFlags = FEEL_ENTRY_FLAGS;
  const again = `bungo feel --story ${storyId} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>"`;
  const done = (
    exit: ExitCode,
    data: Record<string, unknown>,
    lines: readonly string[],
  ): CommandResult => {
    const after = draftState(story, cap);
    return {
      exit,
      data: {
        story: storyId,
        relayed: true,
        revision: story.revision,
        draft: { rounds: after.rounds.length, next: after.next },
        ...data,
      },
      text: [
        ...lines,
        compoundingLine(project, layers),
        ...convergenceLines(project, layers, story),
        ...recurrenceLines(project),
      ],
    };
  };
  const filedLines = (filed: ReturnType<typeof fileFeedback>, round: number): string[] => {
    const points = filed.logged.filter((e) => isAccumulating(e.kind));
    const entries = filed.record.entries;
    return recorded(
      [
        `${entries.length} entr${entries.length === 1 ? "y" : "ies"} the person confirmed${entries.length > 0 ? ` (${entryCounts(entries)})` : ""}, for round ${round} of story ${storyId}, ${sourceText(source)}`,
        ...entries.map((entry) => `  ${entrySummary(entry)}`),
        ...(points.length > 0
          ? [
              `${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`,
            ]
          : []),
      ],
      [],
    );
  };

  // 1. A replay nobody confirmed comes first, as it does at a terminal.
  const replayed = unconfirmedReplays(story)[0];
  if (replayed) {
    const said = replayed.source.kind === "replay" ? replayed.source.said_at : "";
    const earlier = feedbackOf(story, replayed.id);
    const proposal: Proposal = {
      entries: earlier?.entries ?? [],
      questions: (earlier?.questions ?? []).filter((q) => !q.answered),
      run: null,
      filed: earlier?.extraction ?? null,
    };
    const answer = options.replayedWords?.trim().toLowerCase();
    if (answer !== "mine" && answer !== "not-mine") {
      throw notReady(
        "replay_unconfirmed",
        [
          `Words about round ${replayed.round} of story "${storyId}" were replayed from "${said}" and the person has not confirmed them. That comes first. Show them the words and what was taken from them, and ask whether the words are theirs:`,
          ...replayed.words.split("\n").map((line) => `  > ${line}`),
          ...readBackLines(proposal),
          `Then relay their answer: ${again} --replayed-words mine   with ${entryFlags}`,
          `  or, when they say the words are not theirs: ${again} --replayed-words not-mine`,
          "Nothing was recorded.",
        ].join("\n"),
      );
    }
    if (answer === "not-mine") {
      const set = fileFeedback(
        deps,
        project,
        storyId,
        replayed,
        { run: null, filed: earlier?.extraction ?? null },
        {
          status: "disowned",
          entries: [],
          questions: [],
          source,
          ...(earlier ? { confirms: earlier.id } : {}),
        },
      );
      story = set.story;
      return done(0, { feedback: set.record }, [
        ...recorded(
          [
            `the replayed words about round ${replayed.round} are not the person's (${sourceText(source)}); they are set aside`,
          ],
          [],
        ),
        `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`,
      ]);
    }
    if (!deciding)
      throw configError(
        "entries_undecided",
        `The person says the replayed words are theirs. Say in the same command what they decided about the entries taken from them: ${entryFlags}. Nothing was recorded.`,
      );
    const went = relayedEntries(proposal, options, `${again}   with ${entryFlags}`);
    const filed = fileFeedback(deps, project, storyId, replayed, proposal, {
      status: "confirmed",
      entries: went.entries,
      questions: went.questions,
      source,
      ...(earlier ? { confirms: earlier.id } : {}),
      confirmation: relay.words,
      picked: went.picked,
    });
    story = filed.story;
    return done(0, { reaction: replayed, feedback: filed.record }, [
      ...recorded(
        [`the words replayed from "${said}" are the person's own, ${sourceText(source)}`],
        [],
      ),
      ...filedLines(filed, replayed.round),
      `Next: ${nextAfterFeel(storyId, draftState(story, cap), went.entries.length > 0)}`,
    ]);
  }
  if (options.replayedWords !== undefined)
    throw configError(
      "no_replay_to_confirm",
      `Story "${storyId}" has no replayed words waiting to be confirmed. Nothing was recorded.`,
    );

  // 2. What the person decided about the entries of words that are on record.
  const loop = draftState(story, cap);
  const open = loop.reaction;
  if (deciding) {
    if (!open || !fromPerson(open.source) || feedbackOf(story, open.id) !== null) {
      const held = heldUndecided(project, story);
      const named = held.length === 1 ? (held[0] as FeelRunFile).run_id : "<run id>";
      throw notReady(
        "no_entries_to_decide",
        [
          `No words of the person about round ${latest.round} are waiting for their entries to be decided${loop.acceptance ? `: the piece is accepted (${acceptedText(loop.acceptance, latest.round)}), and its latest words were answered or set aside before that` : ""}. Nothing was recorded.`,
          ...(held.length > 0
            ? [
                `What an agent proposed for earlier words of the person is still held, and nobody decided it:`,
                ...heldRunLines(story, held),
                `Name the run to decide its entries (this does not reopen the piece): bungo feel --story ${storyId} --run ${named} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>" with ${FEEL_ENTRY_FLAGS}`,
                `  or, when the person says to set it aside: bungo feel --story ${storyId} --run ${named} --drop --relayed-from "${relay.from}" --verbatim "<the words in which they said so>"`,
              ]
            : [
                loop.acceptance
                  ? `No held proposal of bungo feel waits for this story either. To reopen the piece, relay what should change: bungo feel --story ${storyId} ${RELAY_HINT}`
                  : `Record how the round reads first: bungo feel --story ${storyId} ${RELAY_HINT}`,
              ]),
        ].join("\n"),
        { held_runs: held.map(heldRunItem) },
      );
    }
    const proposal: Proposal =
      "missing" in extractor
        ? { entries: [], questions: [], run: null, filed: null }
        : await runExtraction(deps, project, story, layers, open, extractor, again);
    const went = relayedEntries(proposal, options, `${again}   with ${entryFlags}`);
    const filed = fileFeedback(deps, project, storyId, open, proposal, {
      status: "confirmed",
      entries: went.entries,
      questions: went.questions,
      source,
      confirmation: relay.words,
      picked: went.picked,
    });
    story = filed.story;
    return done(0, { reaction: open, feedback: filed.record }, [
      ...filedLines(filed, open.round),
      `Next: ${nextAfterFeel(storyId, draftState(story, cap), went.entries.length > 0)}`,
    ]);
  }

  // 3. A new reaction: the words first, exactly as they were relayed.
  const content = readRound(project, latest, story);
  const direction = parseDirection(options.direction ?? "", content.review.directions);
  const at = deps.now().toISOString();
  const record: ReactionRecord = {
    type: "reaction",
    id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
    stage: "copy",
    draft: latest.id,
    round: latest.round,
    words: relay.words,
    direction,
    source,
    recorded_at: at,
  };
  story = appendRecords(project, storyId, story.revision, [record]);
  const entry: VoiceLogEntry = {
    id: `vl-${deps.randomHex(8)}`,
    kind: "reaction",
    direction: directionLabel(direction),
    words: relay.words,
    origin: {
      run_id: latest.runs.find((r) => r.step === "write")?.run_id ?? "",
      ref: `story/${storyId}/${record.id}`,
      story: storyId,
      round: latest.round,
    },
    confirmation: sourceText(source),
    source,
    recorded_at: at,
  };
  const log: VoiceLogFile = {
    schema: "bungo-voice-log/v1",
    entries: [...loadSetup(project).voiceLog, entry],
  };
  writeJson(setupFiles(project).voiceLog, log);
  const wordsRecorded = recorded(
    [
      `the person's reaction to round ${latest.round} of story ${storyId} (${record.id}, revision ${story.revision}), ${sourceText(source)}: "${brief(relay.words, 200)}"`,
      `direction for the next round: ${direction.from === "reviewer" ? `${direction.label} (offered by the reviewer)` : direction.from === "person" ? `"${brief(direction.words)}" (their own)` : "none; their words are the direction"}`,
      `the same words in the project's voice log (${SETUP_REL}/voice-log.json)`,
    ],
    [],
  );
  const data = { reaction: record, voice_log_entry: entry.id };
  // How the person wants the piece to feel, in named terms: after the words
  // and what they come down to, never in their way (D-27).
  const withTerms = async (
    exit: ExitCode,
    got: Record<string, unknown>,
    lines: readonly string[],
  ): Promise<CommandResult> => {
    const terms = await reframeAfterFeel(deps, project, story, layers, record, {
      from: relay.from,
    });
    story = terms.story;
    return done(exit, { ...got, ...terms.data }, beforeNext(lines, terms.lines));
  };
  if ("missing" in extractor) {
    return await withTerms(0, { ...data, feedback: null, proposal: null }, [
      ...wordsRecorded,
      `Hint: ${extractor.missing}`,
      `Next: ${nextAfterFeel(storyId, draftState(story, cap), false)}`,
    ]);
  }
  deps.progress(
    "Reading the words for what they come down to. An agent proposes; the person decides. This takes a few minutes.",
  );
  try {
    const proposal = await runExtraction(deps, project, story, layers, record, extractor, again);
    return await withTerms(
      0,
      {
        ...data,
        feedback: null,
        proposal: {
          entries: proposal.entries,
          questions: proposal.questions,
          items: readBackItems(proposal),
        },
      },
      [
        ...wordsRecorded,
        proposal.entries.length > 0
          ? `An agent read the words and proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until the person keeps it. Read these back to them, each with their own words next to it. ${BY_TEXT}`
          : "An agent read the words and proposes no entry.",
        ...readBackLines(proposal),
        `Next: relay what they decide, with the words in which they said so: ${again}   with ${entryFlags}`,
        '  An entry you do not name is dropped. A `?` line is a question for them: relay an answer with --add "<field>=<their words>".',
        `  or write the next round from the words alone: bungo draft --story ${storyId}`,
      ],
    );
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return await withTerms(
      3,
      { ...data, feedback: null, proposal: null, entries_problem: error.code },
      [
        ...wordsRecorded,
        `No entries were proposed: ${error.message}`,
        `Next: write the next round from the words alone: bungo draft --story ${storyId}`,
        `  or have the words read again and relay what the person decides: ${again}   with ${entryFlags}`,
      ],
    );
  }
}

const FEEL_ENTRY_FLAGS =
  '--keep-text "<the entry\'s text>", --edit-text "<the entry\'s text>=<their words>", --add "<field>=<their words>" or --no-entries';

/**
 * Held runs of the extractor for this story whose proposal nobody decided:
 * the person's words are on record, an agent proposed what they come down
 * to, and no feedback record answers it. Replays are settled another way.
 */
function heldUndecided(project: Project, story: Story): FeelRunFile[] {
  return listFeelRuns(project, story.id).filter((run) => {
    if (run.state !== "held" || run.feedback_record !== undefined) return false;
    const reaction = reactionById(story, run.reaction);
    return (
      reaction !== null && fromPerson(reaction.source) && feedbackOf(story, reaction.id) === null
    );
  });
}

function reactionById(story: Story, id: string): ReactionRecord | null {
  return (
    story.records.find((r): r is ReactionRecord => r.type === "reaction" && r.id === id) ?? null
  );
}

function heldRunItem(run: FeelRunFile): { run_id: string; round: number; reaction: string } {
  return { run_id: run.run_id, round: run.round, reaction: run.reaction };
}

/** One line per held run: its id, the round and the words it read. */
function heldRunLines(story: Story, runs: readonly FeelRunFile[]): string[] {
  return runs.map((run) => {
    const words = reactionById(story, run.reaction)?.words ?? "";
    return `  run ${run.run_id}: round ${run.round}, the words "${brief(words, 120)}"`;
  });
}

/** What a run is, for a refusal that says it is not a held run of `bungo feel`. */
function runKind(run: AnyRun): string {
  if (isSetupRun(run)) return `a setup run (${run.task}), which belongs to no story`;
  if (isDraftRun(run))
    return `the ${run.step} step of draft round ${run.round} of story "${run.story}"`;
  if (isFeelRun(run)) return `a run of bungo feel for story "${run.story}"`;
  if (isReframeRun(run)) return `a run of bungo reframe for story "${run.story}"`;
  return `the ${run.role} of stage ${run.stage} of story "${run.story}"`;
}

/**
 * The held run `--run` names, checked: it exists, it is the extractor's run
 * for this story, it read the person's own words, nobody decided it, and its
 * result is still the one the host froze. Each failure has its own code.
 */
function heldFeelRun(
  project: Project,
  story: Story,
  runId: string,
): { run: FeelRunFile; frozen: string; reaction: ReactionRecord } {
  const held = heldUndecided(project, story);
  const waiting =
    held.length > 0
      ? [
          `Held runs of bungo feel for story "${story.id}" that nobody decided:`,
          ...heldRunLines(story, held),
        ]
      : [`No held run of bungo feel waits for a decision in story "${story.id}".`];
  const refuse = (code: string, why: string): never => {
    throw configError(code, [why, ...waiting, "Nothing was recorded."].join("\n"), {
      run: runId,
      held_runs: held.map(heldRunItem),
    });
  };
  if (!exists(stateFile(project, runId)))
    refuse("unknown_run", `No run "${runId}" in this project.`);
  const run = loadAnyRun(project, runId);
  const notHeld = (why: string): never =>
    refuse(
      "run_not_held_feel",
      `Run "${runId}" is not a held run of bungo feel for story "${story.id}": ${why}. --run takes a run that holds what an agent proposed for the person's words.`,
    );
  if (!isFeelRun(run)) return notHeld(`it is ${runKind(run)}`);
  if (run.story !== story.id)
    return notHeld(`it read words about story "${run.story}"; name that story with --story`);
  const reaction = reactionById(story, run.reaction);
  if (!reaction) return notHeld(`the words it read (${run.reaction}) are no longer on the ledger`);
  if (!fromPerson(reaction.source))
    return notHeld(
      `it read words that were replayed, and whether they are the person's is settled first: bungo feel --story ${story.id} ${RELAY_HINT} --replayed-words mine|not-mine`,
    );
  const filed = feedbackOf(story, reaction.id);
  if (
    filed ||
    run.feedback_record !== undefined ||
    run.state === "adopted" ||
    run.state === "dropped"
  )
    refuse(
      "run_already_decided",
      filed
        ? `What run "${runId}" proposed was decided already: ${filed.id}, ${filed.status === "dropped" ? "set aside" : filed.status === "confirmed" ? `${filed.entries.length} entr${filed.entries.length === 1 ? "y" : "ies"} kept` : filed.status}, recorded ${filed.recorded_at}. A decision is recorded once.`
        : `What run "${runId}" proposed was decided already (${run.state}${run.feedback_record !== undefined ? `, ${run.feedback_record}` : ""}). A decision is recorded once.`,
    );
  if (run.state !== "held")
    return notHeld(
      IN_FLIGHT.includes(run.state)
        ? `it is still at work (${run.state}); collect it first: bungo collect --run ${runId}`
        : `it handed in nothing that can be decided (${run.state})`,
    );
  const frozen = frozenDir(project, runId);
  if (run.tree_sha256 === undefined || candidateDigest(scanDir(frozen)) !== run.tree_sha256)
    throw conflict(
      "evidence_changed",
      `The host's frozen copy of what run "${runId}" proposed no longer matches its recorded digest. It will not be used. Nothing was recorded.`,
    );
  return { run, frozen, reaction };
}

/**
 * `bungo feel --run <id>`: the person decides what one held run of the
 * extractor proposed, or with `--drop` sets it aside, typed at a terminal or
 * relayed word for word. It names its run, so it works whatever the loop is
 * doing, also after the piece was accepted. It records a feedback record and
 * nothing else: no reaction, so the accepted variant stays accepted and no
 * round is opened. What the person keeps counts for later pieces, through
 * the voice log, as every confirmed entry does.
 */
async function feelHeldRun(
  deps: Deps,
  project: Project,
  storyId: string,
  options: FeelOptions,
): Promise<CommandResult> {
  const deciding =
    (options.keepText ?? []).length > 0 ||
    (options.editText ?? []).length > 0 ||
    (options.add ?? []).length > 0 ||
    options.noEntries === true;
  const drop = options.drop === true;
  if (drop && (deciding || options.needsSourceQuote === true))
    throw configError(
      "drop_with_entries",
      "--drop sets a proposal aside and records no entry, so it does not take --keep-text, --edit-text, --add, --no-entries or --needs-source-quote. To decide the entries instead, leave out --drop. Nothing was recorded.",
    );
  const reactionFlags = [
    ["--direction", options.direction],
    ["--replay", options.replay],
    ["--replay-source", options.replaySource],
    ["--replayed-words", options.replayedWords],
  ]
    .filter(([, value]) => value !== undefined)
    .map(([flag]) => flag);
  if (reactionFlags.length > 0)
    throw configError(
      "run_takes_no_reaction",
      `--run and --drop decide a proposal an agent already made; they record no new reaction, so they do not take ${reactionFlags.join(", ")}. Nothing was recorded.`,
    );
  let story = loadStory(project, storyId);
  if (options.run === undefined) {
    const held = heldUndecided(project, story);
    throw configError(
      "drop_needs_run",
      [
        "--drop sets aside what one held run of bungo feel proposed: name it with --run <run id>.",
        ...(held.length > 0
          ? [`Held runs of story "${storyId}" that nobody decided:`, ...heldRunLines(story, held)]
          : [`No held run of bungo feel waits for a decision in story "${storyId}".`]),
        "Nothing was recorded.",
      ].join("\n"),
      { held_runs: held.map(heldRunItem) },
    );
  }
  const runId = options.run;
  const template = `bungo feel --story ${storyId} --run ${runId} ${RELAY_HINT}`;
  const action = drop
    ? "Setting aside what an agent proposed"
    : "Recording what the person's words come down to";
  const relay = relayed(deps, options, action, template);
  if (!relay)
    requirePerson(
      deps.human,
      deps.env,
      action,
      drop ? `${template} --drop` : `${template} with ${FEEL_ENTRY_FLAGS}`,
    );
  const { run, frozen, reaction } = heldFeelRun(project, story, runId);
  if (relay && !drop && !deciding)
    throw configError(
      "entries_undecided",
      `Say what the person decided about the entries run ${runId} proposed: ${FEEL_ENTRY_FLAGS}, or --drop when they set them aside. Nothing was recorded.`,
    );
  const layers = loadLayers(project, story);
  const cap = reviewLoopCap(layers)?.max_rounds ?? null;
  const proposal: Proposal = {
    ...extractionOf(readCandidateJson(frozen, "feedback.json"), reaction.words),
    run: { run, frozen },
    filed: null,
  };
  const source: PersonSource = relay ? relayedSource(relay.from, relay.words) : HUMAN_SOURCE;
  const what = `what run ${runId} proposed for the words about round ${reaction.round} ("${brief(reaction.words, 120)}")`;
  let filed: ReturnType<typeof fileFeedback>;
  if (drop) {
    const words = relay
      ? relay.words
      : await confirm(
          deps.human,
          [`set aside ${what}; no entry of it is kept, and your words stay on record as they are`],
          "feedback_declined",
        );
    filed = fileFeedback(deps, project, storyId, reaction, proposal, {
      status: "dropped",
      entries: [],
      questions: [],
      source,
      words,
    });
  } else {
    let went: {
      entries: FeedbackEntry[];
      questions: FeedbackRecord["questions"];
      picked?: FeedbackRecord["picked"];
    };
    let confirmation: string;
    if (relay) {
      went = relayedEntries(proposal, options, `${template}   with ${FEEL_ENTRY_FLAGS}`);
      confirmation = relay.words;
    } else {
      heading(
        deps.human,
        `What your words come down to. Story ${storyId}, round ${reaction.round}`,
        [
          `Your words: "${brief(reaction.words, 160)}"`,
          proposal.entries.length > 0
            ? `Run ${runId} proposes ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"}. Nothing counts until you keep it. This does not reopen the piece.`
            : `Run ${runId} proposes no entry. You can add your own.`,
        ],
      );
      went = await goThroughEntries(deps, proposal);
      confirmation = await confirm(
        deps.human,
        went.entries.length > 0
          ? went.entries.map(entrySummary)
          : ["no entry; your words stand as they are"],
        "feedback_declined",
      );
    }
    filed = fileFeedback(deps, project, storyId, reaction, proposal, {
      status: "confirmed",
      entries: went.entries,
      questions: went.questions,
      source,
      confirmation,
      ...(went.picked !== undefined ? { picked: went.picked } : {}),
    });
  }
  story = filed.story;
  const after = draftState(story, cap);
  const entries = filed.record.entries;
  const points = filed.logged.filter((e) => isAccumulating(e.kind));
  const stands =
    after.next === "accepted"
      ? [
          `This does not reopen story ${storyId}: ${acceptedText(after.acceptance, after.rounds.length)} stays accepted, and no round is written from it.${drop ? "" : " What was kept counts for later pieces."}`,
        ]
      : [];
  return {
    exit: 0,
    data: {
      story: storyId,
      ...(relay ? { relayed: true } : {}),
      run: runId,
      revision: story.revision,
      draft: { rounds: after.rounds.length, next: after.next },
      reaction,
      feedback: filed.record,
    },
    text: [
      ...recorded(
        drop
          ? [
              `the person set aside ${what}, ${sourceText(source)}; no entry is kept (${filed.record.id})`,
            ]
          : [
              `${entries.length} entr${entries.length === 1 ? "y" : "ies"} the person confirmed${entries.length > 0 ? ` (${entryCounts(entries)})` : ""} from run ${runId}, for round ${reaction.round} of story ${storyId}, ${sourceText(source)} (${filed.record.id})`,
              ...entries.map((entry) => `  ${entrySummary(entry)}`),
              ...(points.length > 0
                ? [
                    `${points.length} of them (${[...new Set(points.map((e) => e.kind))].join(", ")}) in the project's voice log`,
                  ]
                : []),
            ],
        [],
      ),
      ...stands,
      `Next: ${nextAfterFeel(storyId, after, !drop && entries.length > 0)}`,
      compoundingLine(project, layers),
      ...convergenceLines(project, layers, story),
      ...recurrenceLines(project),
    ],
  };
}

/** The banner a replay carries wherever it is printed. */
function replayBanner(file: string, source: string): string[] {
  return [
    "!! REPLAY: these words were NOT typed at this terminal.",
    `!! They were read from ${file} and are recorded as said at: "${source}".`,
    "!! bungo cannot check that. A replay is never the person's confirmation: the next round may be",
    "!! written from it, marked as replayed, and nothing else follows from it until they confirm it.",
  ];
}

/**
 * `bungo feel --replay <file> --replay-source <where>`: record what a person
 * already said somewhere else, labelled as a replay.
 *
 * A person's words are recorded only from a person at a terminal; this is
 * the one, narrow exception, for words they did say, elsewhere. It records
 * the reaction with a replay source, never a human one; it runs the
 * extractor and keeps what it proposes as `unconfirmed-replay`; it puts
 * nothing in the voice log, so it never counts towards a principles update;
 * and it cannot follow another replay nobody confirmed, so a story is never
 * written round after round without the person at a terminal.
 */
async function feelReplay(
  deps: Deps,
  project: Project,
  storyId: string,
  options: FeelOptions,
): Promise<CommandResult> {
  requireHost(deps.env, "Replaying what a person said");
  const said = options.replaySource?.trim() ?? "";
  if (options.replay === undefined || said === "") {
    throw configError(
      "replay_needs_source",
      'A replay needs both the file and where the person said it: bungo feel --story <id> --replay <file> --replay-source "<where it was said>".',
    );
  }
  const file = path.resolve(deps.cwd, options.replay);
  if (!exists(file) || !fs.statSync(file).isFile())
    throw configError("replay_missing", `There is no file "${options.replay}" to replay.`);
  if (fs.statSync(file).size > MAX_REPLAY_BYTES)
    throw configError(
      "replay_too_large",
      `"${options.replay}" is larger than ${MAX_REPLAY_BYTES / 1024} kB; a replay is what a person said about one round.`,
    );
  const words = fs.readFileSync(file, "utf8");
  if (words.trim() === "")
    throw configError("replay_empty", `"${options.replay}" is empty. Nothing was recorded.`);
  let story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const cap = reviewLoopCap(layers)?.max_rounds ?? null;
  const loop = draftState(story, cap);
  const latest = loop.latest;
  if (!latest) {
    throw notReady(
      "no_draft",
      `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}`,
    );
  }
  const digest = sha256(words);
  // What a person set aside at a terminal stays set aside: the same words are
  // not replayed again, and a round they rejected a replay for takes only
  // what they type. Otherwise every visit to say "not mine" would buy one more
  // replayed round.
  const rejected = story.records.filter(
    (r): r is ReactionRecord =>
      r.type === "reaction" && r.source.kind === "replay" && disowned(story, r.id),
  );
  if (rejected.some((r) => r.source.kind === "replay" && r.source.file_sha256 === digest)) {
    throw notReady(
      "replay_disowned",
      `The person said that these words are not theirs. They are not replayed again. What they think of round ${latest.round} is theirs to say: bungo feel --story ${storyId}`,
    );
  }
  if (rejected.some((r) => r.draft === latest.id)) {
    throw notReady(
      "replay_disowned",
      `The person set a replay about round ${latest.round} aside. This round takes only what they say themselves: bungo feel --story ${storyId}`,
    );
  }
  const pending = unconfirmedReplays(story);
  const last = pending[pending.length - 1];
  // The same file again, for the same round, with nothing taken from it yet:
  // that is the earlier replay being picked up, not a second one.
  const same =
    last !== undefined &&
    last.source.kind === "replay" &&
    last.source.file_sha256 === digest &&
    last.draft === latest.id
      ? last
      : null;
  const taken = same ? feedbackOf(story, same.id) : null;
  const resumed = same && taken === null ? same : null;
  if (same && taken) {
    return {
      exit: 0,
      data: {
        story: storyId,
        replay: true,
        reaction: same,
        feedback: taken,
        revision: story.revision,
        draft: { rounds: loop.rounds.length, next: loop.next },
      },
      text: [
        `This replay is already on record for round ${same.round} of story ${storyId}, with ${taken.entries.length} unconfirmed entr${taken.entries.length === 1 ? "y" : "ies"}. Nothing was recorded again.`,
        `Next: bungo draft --story ${storyId}   (the round is written from the replay, marked as replayed and unconfirmed)`,
        `Next, the person: bungo feel --story ${storyId}   (they confirm, reword or set aside what was replayed; at a terminal, or relayed with --replayed-words mine|not-mine)`,
      ],
    };
  }
  if (pending.length > 0 && !resumed) {
    const earlier = pending[0] as ReactionRecord;
    throw notReady(
      "replay_unconfirmed",
      `Feedback on round ${earlier.round} of story "${storyId}" was already replayed${earlier.source.kind === "replay" ? ` (from "${earlier.source.said_at}")` : ""}, and the person has not confirmed it. A second replay is refused, so a story is never written round after round without the person: they confirm the first one, or set it aside, with \`bungo feel --story ${storyId}\`, at a terminal or relayed with --replayed-words.`,
    );
  }
  if (!resumed && loop.next !== "feel") {
    throw notReady(
      "replay_not_waiting",
      loop.next === "accepted"
        ? `The person accepted round ${latest.round} of story "${storyId}". A replay does not reopen it; they do, with \`bungo feel --story ${storyId}\`.`
        : `Round ${latest.round} of story "${storyId}" already has what the person said about it. A replay does not take the place of that.`,
    );
  }
  // A replay that is picked up keeps the source it was recorded with: where
  // the person said it does not change because the command is run again.
  const source: ReplaySource =
    resumed?.source.kind === "replay"
      ? resumed.source
      : {
          kind: "replay",
          channel: "file",
          said_at: said,
          file_sha256: digest,
          recorded_by: "bungo-host",
        };
  // The file is named the way it was given: that is what the person who ran this typed.
  const banner = [
    ...replayBanner(options.replay, source.said_at),
    ...(source.said_at !== said
      ? [
          `!! This replay is already on record as said at "${source.said_at}". That stays; "${said}" was not recorded.`,
        ]
      : []),
  ];
  for (const line of banner) deps.progress(line);
  const reaction: ReactionRecord = resumed ?? {
    type: "reaction",
    id: `reaction-r${latest.round}-${deps.randomHex(8)}`,
    stage: "copy",
    draft: latest.id,
    round: latest.round,
    words,
    // Choosing a direction is the person's to do at a terminal; a replay chooses none.
    direction: { from: "none" },
    source,
    recorded_at: deps.now().toISOString(),
  };
  if (!resumed) story = appendRecords(project, storyId, story.revision, [reaction]);
  const wordsRecorded = [
    `Recorded as a REPLAY, not as typed: the words about round ${latest.round} of story ${storyId}, exactly as the file has them.`,
    "Not recorded: any confirmation, any choice of direction, anything in the voice log.",
  ];
  const next = [
    `Next: bungo draft --story ${storyId}   (the round is written from the replay, marked as replayed and unconfirmed)`,
    `Next, the person: bungo feel --story ${storyId}   (they confirm, reword or set aside what was replayed; at a terminal, or relayed with --replayed-words mine|not-mine)`,
  ];
  const result = (
    exit: ExitCode,
    feedback: FeedbackRecord | null,
    lines: readonly string[],
  ): CommandResult => ({
    exit,
    data: {
      story: storyId,
      replay: true,
      reaction,
      feedback,
      revision: story.revision,
      draft: { rounds: loop.rounds.length, next: draftState(story, cap).next },
    },
    text: [...banner, ...wordsRecorded, ...lines, ...next],
  });
  const extractor = extractorOrWhy(project, layers);
  if ("missing" in extractor) return result(0, null, [extractor.missing]);
  try {
    const proposal = await runExtraction(
      deps,
      project,
      story,
      layers,
      reaction,
      extractor,
      `bungo feel --story ${storyId} --replay ${options.replay} --replay-source "${source.said_at}"`,
    );
    const filed = fileFeedback(deps, project, storyId, reaction, proposal, {
      status: "unconfirmed-replay",
      entries: proposal.entries,
      questions: proposal.questions.map((q) => ({ ...q, answered: false })),
      source,
    });
    story = filed.story;
    return result(0, filed.record, [
      `Recorded as UNCONFIRMED (replay): ${proposal.entries.length} entr${proposal.entries.length === 1 ? "y" : "ies"} an agent took from those words${proposal.entries.length > 0 ? ` (${entryCounts(proposal.entries)})` : ""}. Nobody confirmed them.`,
      ...proposal.entries.map((entry) => `  ${entrySummary(entry)}`),
      ...(proposal.questions.length > 0
        ? [
            `${proposal.questions.length} field(s) came back empty; the person is asked about them when they confirm.`,
          ]
        : []),
    ]);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return result(3, null, [
      `No entries were taken from the words: ${error.message}`,
      "The same replay command picks the earlier replay up and records nothing twice.",
    ]);
  }
}

// ---------------------------------------------------------------------------
// reframe: naming how the piece should feel, in the words of a field
// ---------------------------------------------------------------------------

/** The reframer, as the project's layers route and compose it. */
interface Reframer {
  route: RouteSpec;
  /** The routing key its route came from: its own, or the extractor's. */
  route_key: string;
  skills: PacketSkill[];
  composition: string;
  lock: SkillsLock | null;
  sources: SkillSources | null;
}

const REFRAME_KEYS_TEXT = REFRAME_ROUTE_KEYS.map((key) => `"${key}"`).join(", ");

/**
 * The reframer the project set up, or why there is none. Its route is its
 * own, else the extractor's (D-27); bungo picks no model, so with none of
 * those keys set it is not dispatched.
 */
function reframerSetup(
  project: Project,
  layers: readonly LayerRules[],
  options: { fallback?: boolean } = {},
): Reframer | { missing: string; placeholder: boolean } {
  const lock = loadLock(project);
  const composition = composeReframer(layers, lockedInfo(lock), options);
  if (!composition.route) {
    return {
      placeholder: composition.route_placeholder !== undefined,
      missing:
        composition.route_placeholder !== undefined
          ? `The reframer's route is still a placeholder (${composition.route_placeholder} in ${RULES_DIR}/layers/), so no terms were proposed. Fill in kind, model and effort; bungo does not pick a model.`
          : `No route is configured for the reframer, so no terms were proposed. bungo looks up ${REFRAME_KEYS_TEXT} under "routing" in the rules layers, in that order: add "${FEEL_SCOPE}.${REFRAME_ROLE}", or route the extractor. bungo does not pick a model.`,
    };
  }
  adapterFor(composition.route.kind);
  const { skills, sources } = lockedPersonaSkills(
    project,
    lock,
    composition.skills.map((skill) => skill.id),
  );
  return {
    route: {
      kind: composition.route.kind,
      model: composition.route.model,
      effort: composition.route.effort,
    },
    route_key: composition.route_key ?? `${FEEL_SCOPE}.${REFRAME_ROLE}`,
    skills,
    composition: composition.sha256,
    lock,
    sources,
  };
}

/** The same, for `feel`: the person's words are recorded first and never held up by how the reframer is set up. */
/**
 * The same, for the run after `feel`: only the reframer's own route starts
 * it (an opt-in of the project's; the extractor's route does not), and the
 * person's words are recorded first and never held up by how it is set up.
 */
function reframerOrWhy(
  project: Project,
  layers: readonly LayerRules[],
): Reframer | { missing: string; placeholder: boolean } {
  try {
    return reframerSetup(project, layers, { fallback: false });
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    // Said only to a project that asked for the run: one that names no
    // reframer of its own sees `feel` as it was, whatever else is amiss.
    const own = layers.some((layer) =>
      [`${FEEL_SCOPE}.${REFRAME_ROLE}`, REFRAME_ROLE].some(
        (key) => layer.routing?.[key] !== undefined,
      ),
    );
    return {
      placeholder: own,
      missing: `The reframer could not be set up, so no terms were proposed: ${error.message}`,
    };
  }
}

/** The words a reframe reads, by part, where they are, and their digest. */
interface ReframeWords {
  from: ReframeSource;
  parts: WordsPart[];
  sha256: string;
  /** What the words are, in a few words. */
  label: string;
  /** The round the run is numbered by. */
  round: number;
}

function feelWords(reaction: ReactionRecord): ReframeWords {
  const from: ReframeSource = { kind: "feel", reaction: reaction.id, round: reaction.round };
  const parts = [{ part: "words", text: reaction.words }];
  return {
    from,
    parts,
    sha256: wordsSha256(from, parts),
    label: `what the person said about round ${reaction.round} (${reaction.id})`,
    round: reaction.round,
  };
}

/**
 * The words `bungo reframe` reads, from the record only: the latest reaction
 * of the person's, the goal's answers, or a direction note attached as
 * material. Nothing the agent that runs the command passes in is read.
 */
function reframeWordsOf(
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  from: ReframeFrom,
  material: string | undefined,
): ReframeWords {
  if (material !== undefined && from !== "direction")
    throw configError(
      "material_needs_direction",
      "--material names a direction note attached to the story; it goes with --from direction. Nothing was read.",
    );
  const rounds = draftState(story, null).rounds.length;
  switch (from) {
    case "feel": {
      // The reaction the next round answers, as the round itself reads it:
      // terms for any other reaction would reach no packet.
      const loop = draftState(story, reviewLoopCap(layers)?.max_rounds ?? null);
      const reaction = loop.reaction;
      if (!reaction) {
        const last = story.records.filter((r): r is ReactionRecord => r.type === "reaction").at(-1);
        if (last && loop.latest && last.draft === loop.latest.id && disowned(story, last.id))
          throw notReady(
            "replay_disowned",
            `The latest words about round ${last.round} of story "${story.id}" were replayed, and the person said they are not theirs; they are not reframed. Reframe the goal (--from goal) or a direction note (--from direction), or record what the person does say: bungo feel --story ${story.id}. Nothing was started.`,
          );
        const any = last !== undefined;
        throw notReady(
          any ? "no_open_reaction" : "no_words",
          any
            ? `No reaction of the person's waits for the next round of story "${story.id}": ${loop.next === "accepted" ? "the piece is accepted" : `round ${loop.latest?.round ?? 0} was written after the last one`}, so terms for those words would reach no round. Reframe the goal (bungo reframe --story ${story.id} --from goal) or a direction note (--from direction), or record how the latest round reads first (bungo feel --story ${story.id}). Nothing was started.`
            : `Story "${story.id}" has no reaction of the person's yet. Record how a round reads first (bungo feel --story ${story.id}), or reframe the goal: bungo reframe --story ${story.id} --from goal. Nothing was started.`,
        );
      }
      // A replay counts once the person confirmed it is theirs.
      if (!fromPerson(reaction.source)) {
        if (!feedbackConfirmed(feedbackOf(story, reaction.id)))
          throw notReady(
            "replay_unconfirmed",
            `The latest words about round ${reaction.round} of story "${story.id}" were replayed and nobody confirmed them; replayed words are not reframed. Have the person confirm them first: bungo feel --story ${story.id}. Nothing was started.`,
          );
      }
      return feelWords(reaction);
    }
    case "goal": {
      const goal = draftGoal(story, loadSetup(project));
      const source: ReframeSource = { kind: "goal", goal: goal.id, from: goal.from };
      const parts = GOAL_QUESTIONS.map((q) => ({ part: q, text: goal.answers[q] }));
      return {
        from: source,
        parts,
        sha256: wordsSha256(source, parts),
        label:
          goal.from === "story"
            ? `the goal of story ${story.id} (${goal.id})`
            : "the project's default goal, which this story is written for",
        round: rounds,
      };
    }
    case "direction": {
      const directions = resolveMaterial(project, story, layers, false).filter(
        (m) => m.kind === DIRECTION_KIND,
      );
      // A direction an agent decided is not the person's words, and a reframer
      // reads the person's words only (D-58).
      // By name: the person may give, in their own words, a direction with
      // the same text an agent once decided, and theirs is then a note.
      const byAgent = new Set(
        (story.material ?? []).filter((m) => m.decided_by?.by === "agent").map((m) => m.name),
      );
      const agents = directions.filter((m) => byAgent.has(m.name));
      const notes = directions.filter((m) => !byAgent.has(m.name));
      const named0 = material !== undefined ? agents.find((m) => m.name === material) : undefined;
      if (
        named0 !== undefined ||
        (material === undefined && notes.length === 0 && agents.length > 0)
      )
        throw configError(
          "direction_not_person",
          `${named0 !== undefined ? `The direction "${named0.name}" was` : `Every direction of story "${story.id}" was`} decided by an agent, not said by the person, and a reframe reads the person's own words only. Reframe the person's own words instead: --from feel, --from goal, or a direction the person gave (bungo direction --decided-by person). Nothing was started.`,
        );
      const listed = notes.map((m) => `  ${m.name} (${m.sha256.slice(0, 12)})`);
      if (notes.length === 0)
        throw notReady(
          "no_direction",
          `Story "${story.id}" has no material of the kind "${DIRECTION_KIND}". A note of the person's about the piece is attached with: bungo story add-material --story ${story.id} <file> --kind ${DIRECTION_KIND}. Nothing was started.`,
        );
      const named =
        material !== undefined
          ? notes.find((m) => m.name === material)
          : notes.length === 1
            ? notes[0]
            : undefined;
      if (!named)
        throw configError(
          material !== undefined ? "unknown_direction" : "direction_ambiguous",
          [
            material !== undefined
              ? `Story "${story.id}" has no direction note named "${material}".`
              : `Story "${story.id}" has ${notes.length} direction notes; name one with --material <name>.`,
            "Its direction notes:",
            ...listed,
            "Nothing was started.",
          ].join("\n"),
          { directions: notes.map((m) => m.name) },
        );
      const source: ReframeSource = {
        kind: "direction",
        material: named.name,
        sha256: named.sha256,
      };
      const parts = [{ part: named.name, text: fs.readFileSync(named.file, "utf8") }];
      return {
        from: source,
        parts,
        sha256: wordsSha256(source, parts),
        label: `the direction note "${named.name}"`,
        round: rounds,
      };
    }
  }
}

/** How a reframe of these words is asked for again, with the flags that name them. */
function reframeFromFlags(words: ReframeWords): string {
  return words.from.kind === "direction"
    ? `--from direction --material ${words.from.material}`
    : `--from ${words.from.kind}`;
}

/** The contract of a reframer run: every quote is looked up in the words the host handed out. */
function reframeCollectSpec(
  run: ReframeRunFile,
): Pick<CollectSpec<ReframeRunFile>, "required" | "optional" | "contract" | "environment"> {
  return {
    required: ["reframe.json"],
    optional: ["notes.md"],
    contract: (candidateDir) =>
      validateReframeProposal(readCandidateJson(candidateDir, "reframe.json"), {
        parts: run.parts,
      }),
    environment: () => [],
  };
}

interface HeldReframe {
  run: ReframeRunFile;
  frozen: string;
  proposal: ReframeProposal;
}

function readHeldReframe(held: { run: ReframeRunFile; frozen: string }): HeldReframe {
  return {
    ...held,
    proposal: proposalOf(readCandidateJson(held.frozen, "reframe.json"), held.run.parts),
  };
}

/**
 * Have the reframer read one set of the person's words, in the foreground,
 * with the same launch, first-output check and wait as any other run. A
 * result already held for the same inputs, and not yet decided, is reused;
 * a run still at work is picked up.
 */
async function runReframe(
  deps: Deps,
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  words: ReframeWords,
  reframer: Reframer,
  again: string,
): Promise<HeldReframe> {
  const talk: RunTalk = {
    tag: "reframe",
    what: "reframer",
    again,
    kept: "the person's words are on record and are not asked for again",
    rejected: "reframe_rejected",
  };
  const wordsDoc = `${JSON.stringify(
    { schema: "bungo-reframe-words/v1", from: words.from, parts: words.parts },
    null,
    2,
  )}\n`;
  const bankDoc = `${JSON.stringify(
    { schema: "bungo-term-bank/v1", categories: TERM_CATEGORIES, terms: TERM_BANK },
    null,
    2,
  )}\n`;
  const texts: RunDirPlan["texts"] = [
    { to: "packet/inputs/words.json", text: wordsDoc },
    { to: "packet/inputs/terms.json", text: bankDoc },
  ];
  const inputs: PacketInput[] = [
    { name: "words", path: "packet/inputs/words.json", sha256: sha256(wordsDoc) },
    { name: "terms", path: "packet/inputs/terms.json", sha256: sha256(bankDoc) },
  ];
  const topic = storyBrief(layers).topic ?? story.topic ?? null;
  const genre = packetGenre(resolveGenre(layers));
  const digest = digestJson({
    from: words.from,
    words: words.sha256,
    inputs: inputs.map((i) => ({ name: i.name, sha256: i.sha256 })),
    composition: reframer.composition,
    route: reframer.route,
    topic,
    genre,
  });
  const key = sourceKey(words.from);
  const earlier = listReframeRuns(project, story.id).filter((r) => sourceKey(r.from) === key);
  const reusable = earlier.findLast(
    (r) =>
      r.state === "held" &&
      r.tree_sha256 !== undefined &&
      r.inputs_sha256 === digest &&
      r.reframe_record === undefined,
  );
  if (reusable) {
    const frozen = frozenDir(project, reusable.run_id);
    if (candidateDigest(scanDir(frozen)) === reusable.tree_sha256) {
      const got = readHeldReframe({ run: reusable, frozen });
      // "Nothing to reframe" is not kept for next time: asked again, the
      // reframer reads the words again.
      if (got.proposal.kind === "terms") {
        say(deps, `reframe: using the result already collected (run ${reusable.run_id})`);
        return got;
      }
    }
  }
  let hc: HcClient;
  try {
    hc = await deps.connectHc(hcConfig(project));
  } catch (error) {
    throw notReady(
      "hc_unreachable",
      `Could not reach hc (${error instanceof Error ? error.message : String(error)}), so no terms were proposed. Nothing was started.`,
    );
  }
  try {
    let run = await reconcileInFlight(
      deps,
      project,
      hc,
      earlier.findLast((r) => IN_FLIGHT.includes(r.state)) ?? null,
    );
    if (run && run.inputs_sha256 !== digest) {
      await endStaleRun(deps, project, hc, run, talk);
      run = null;
    }
    if (run) {
      say(deps, `reframe: picking up run ${run.run_id} (terminal ${run.terminal.address})`);
    } else {
      const now = deps.now().toISOString();
      const attempt = earlier.length + 1;
      const runId = `${now.slice(0, 10).replaceAll("-", "")}-${FEEL_SCOPE}-reframe-${deps.randomHex(8)}`;
      const nonce = deps.randomHex(32);
      const candidateDir = candidateRel(words.round, attempt);
      const { packet, package_sha256 } = buildReframePacket({
        runId,
        round: words.round,
        attempt,
        nonce,
        story: story.id,
        expectedRevision: story.revision,
        route: reframer.route,
        skills: reframer.skills,
        topic,
        genre,
        reframe: {
          from: words.from.kind,
          source: words.from,
          input: "words",
          parts: words.parts,
          bank: "terms",
        },
        inputs,
        candidateDir,
      });
      const identity = { run_id: runId, round: words.round, attempt };
      const adapter = adapterFor(reframer.route.kind);
      const warnings: string[] = [];
      const { runDir, discoverable, candidateBind } = prepareRunDir(
        deps,
        project,
        adapter,
        {
          runId,
          candidateDir,
          packet,
          prompt: renderPrompt(packet, REFRAME_SHAPE),
          texts,
          copies: [],
          skills: reframer.skills,
          lock: reframer.lock,
          sources: reframer.sources,
        },
        warnings,
      );
      const prepared: ReframeRunFile = {
        schema: "bungo-reframe-run/v1",
        run_id: runId,
        story: story.id,
        stage: FEEL_SCOPE,
        role: REFRAME_ROLE,
        from: words.from,
        words_sha256: words.sha256,
        parts: words.parts,
        round: words.round,
        attempt,
        nonce,
        package_sha256,
        inputs_sha256: digest,
        state: "prepared",
        created_at: now,
        updated_at: now,
        run_dir: runDir,
        candidate_dir: candidateDir,
        route: packet.route,
        argv: adapter.buildArgv({
          model: reframer.route.model,
          effort: reframer.route.effort,
          permissionMode: resolvePermissionMode(reframer.route.permission_mode),
          // The reframer works from the words and the bank in its packet and looks nothing up.
          permissions: { sandbox: "agent-default", network: false },
          firstMessage: firstMessageFor(identity),
          cwd: runDirOf(project, runId),
        }),
        terminal: {
          name: terminalName(`${FEEL_SCOPE}-reframe`, runId, words.round, attempt),
          labels: {
            ...hcConfig(project).labels,
            bungo_run: runId,
            bungo_attempt: attemptId(identity),
            bungo_story: story.id,
            bungo_stage: FEEL_SCOPE,
            bungo_role: REFRAME_ROLE,
          },
        },
        skills: reframer.skills,
        inputs: packet.inputs,
        review_targets: [],
        discoverable,
        candidate_bind: candidateBind,
        warnings,
        history: [{ at: now, state: "prepared", note: "intent saved before contacting hc" }],
      };
      writeJson(stateFile(project, runId), prepared);
      run = await launchChecked(deps, project, hc, prepared, talk);
    }
    return readHeldReframe(await awaitHeld(deps, project, hc, run, talk, reframeCollectSpec(run)));
  } catch (error) {
    if (error instanceof HcTransportError || error instanceof HcRpcError) {
      throw notReady(
        "hc_lost",
        `The connection to hc was lost while the reframer was at work (${error.message}). Run \`${talk.again}\` again and it picks up where it stopped; ${talk.kept}.`,
      );
    }
    throw error;
  } finally {
    await hc.close().catch(() => undefined);
  }
}

/**
 * The latest proposal of the reframer for these words that nobody decided:
 * the one a relayed decision is matched against. Its frozen copy must still
 * be the one the host verified.
 */
function heldReframe(project: Project, story: Story, words: ReframeWords): HeldReframe | null {
  const key = sourceKey(words.from);
  const run = listReframeRuns(project, story.id).findLast(
    (r) =>
      sourceKey(r.from) === key &&
      r.words_sha256 === words.sha256 &&
      r.state === "held" &&
      r.tree_sha256 !== undefined &&
      r.reframe_record === undefined,
  );
  if (!run) return null;
  const frozen = frozenDir(project, run.run_id);
  if (candidateDigest(scanDir(frozen)) !== run.tree_sha256)
    throw conflict(
      "evidence_changed",
      `The host's frozen copy of what run "${run.run_id}" proposed no longer matches its recorded digest. It will not be used. Nothing was recorded.`,
    );
  return readHeldReframe({ run, frozen });
}

/** What goes with a term wherever it is listed for the person. `new` is said every time. */
function termContext(term: ProposedTerm | ReframeTerm): string[] {
  const category = termCategory(term.category);
  const where = category ? `${category.zh} (${category.en})` : term.category;
  return [
    term.origin === "bank"
      ? `from bungo's term bank (${term.bank_id ?? ""}), ${where}`
      : `NEW: not in bungo's term bank; an agent proposed it (${where})`,
    `your words: "${brief(term.quote, 240)}"`,
    `what it would mean here: ${term.meaning}`,
    ...("sign" in term && term.sign !== undefined ? [`how to tell it apart: ${term.sign}`] : []),
    ...(category?.picture === true
      ? [
          "about a picture: the copy applies it to what copy controls; the rest is a note for whoever makes the picture",
        ]
      : []),
  ];
}

/** Lines put in before the first `Next:` line, or at the end when there is none. */
function beforeNext(lines: readonly string[], extra: readonly string[]): string[] {
  const at = lines.findIndex((line) => line.startsWith("Next:"));
  return at === -1 ? [...lines, ...extra] : [...lines.slice(0, at), ...extra, ...lines.slice(at)];
}

/** The proposed terms as the agent reads them back to its person: numbered, each with its full text. */
function reframeReadBack(terms: readonly ProposedTerm[]): string[] {
  return terms.map((term, i) =>
    listItem(String(i + 1), proposedText(term), termContext(term), "  "),
  );
}

/** The proposed terms for --json: each with the text a relayed pick names it by. */
function reframeItems(terms: readonly ProposedTerm[]): Record<string, unknown>[] {
  return terms.map((term, i) => ({
    number: String(i + 1),
    text: proposedText(term),
    origin: term.origin,
    ...(term.bank_id !== undefined ? { bank_id: term.bank_id } : {}),
    category: term.category,
    quote: term.quote,
    meaning: term.meaning,
    ...(term.sign !== undefined ? { sign: term.sign } : {}),
  }));
}

function keptTerm(term: ProposedTerm, id: string): ReframeTerm {
  return {
    id,
    term_zh: term.term_zh,
    term_en: term.term_en,
    category: term.category,
    meaning: term.meaning,
    quote: term.quote,
    span: term.span,
    origin: term.origin,
    ...(term.bank_id !== undefined ? { bank_id: term.bank_id } : {}),
    worded: "proposed",
  };
}

/**
 * A bank term the person names themselves: "<the term as `bungo reframe
 * terms` lists it>=<the words of theirs it names>". Only a bank term can be
 * added; the span has to be in their words.
 */
function addedTerm(
  supplied: string,
  words: ReframeWords,
): { term: BankTerm; span: NonNullable<ReturnType<typeof findInParts>>; quote: string } {
  const texts = TERM_BANK.map((t) => termText(t));
  const match = matchEditText(texts, supplied);
  if (match.kind === "no_words" && supplied.includes("="))
    throw configError(
      "add_empty_words",
      `--add "${brief(supplied, 120)}" names no words of the person's after "=". A term names a span of their words: --add "<a bank term>=<the words of theirs it names>". Nothing was recorded.`,
    );
  if (match.kind !== "match")
    throw configError(
      "add_not_in_bank",
      `--add takes "<a bank term, as bungo reframe terms lists it>=<the words of theirs it names>"; "${brief(supplied, 120)}" does not start with a term of the bank followed by "=". A term outside the bank comes only from the reframer's proposal. Nothing was recorded.`,
    );
  const term = TERM_BANK[match.index] as BankTerm;
  const span = findInParts(words.parts, match.words);
  if (!span)
    throw configError(
      "span_not_found",
      `--add names ${termText(term)} for "${brief(match.words, 120)}", which is not in ${words.label}, character for character. A term names a span of the person's words. Nothing was recorded.`,
    );
  const text = words.parts.find((p) => p.part === span.part)?.text ?? "";
  return { term, span, quote: text.slice(span.start, span.end) };
}

/**
 * A meaning in the person's own words, as a packet carries it: one line,
 * refused when longer than a proposed meaning may be.
 */
function ownMeaning(said: string): string {
  const line = said.replace(/\s+/g, " ").trim();
  if (line.length > MAX_MEANING)
    throw configError(
      "meaning_too_long",
      `A term's meaning is one plain line of at most ${MAX_MEANING} characters; the words given are ${line.length}. Nothing was recorded.`,
    );
  return line;
}

const REFRAME_TERM_FLAGS =
  '--keep-text "<the term as shown>", --edit-text "<the term as shown>=<their words for what it means>", --add "<a bank term>=<the words of theirs it names>" or --no-terms';

export interface ReframeOptions extends RelayOptions {
  story?: string;
  /** Which words: the latest reaction (feel), the goal, or a direction note. */
  from?: string;
  /** With --from direction: the direction note by its name. */
  material?: string;
  /** Relayed: each proposed term the person keeps, named by its text as shown. */
  keepText?: string[];
  /** Relayed: "<term text>=<their words>" for a term whose meaning the person put in their own words. */
  editText?: string[];
  /** Relayed: "<bank term>=<the span of their words>" for a bank term the person named themselves. */
  add?: string[];
  /** Relayed: the person keeps none of the proposed terms. */
  noTerms?: boolean;
}

/**
 * What the person decided about the proposed terms, as it was relayed: which
 * they keep and which they reworded, each named by its text as it was shown
 * (D-14), and any bank term they named themselves. Nothing is kept by
 * default: a term that is not named is dropped.
 */
function relayedTerms(
  terms: readonly ProposedTerm[],
  words: ReframeWords,
  options: ReframeOptions,
  template: string,
  reply: string,
): { terms: ReframeTerm[]; picked: (ContentPick & { term: string })[] } {
  const items = reframeItems(terms);
  const chosen = relayedSelection(
    {
      action: "Recording which terms the person keeps",
      template,
      noun: "term",
      of: "the latest proposal for these words",
      texts: terms.map((t) => proposedText(t)),
      numbers: items.map((item) => String(item["number"])),
      listing: reframeReadBack(terms),
      items,
    },
    { keepText: options.keepText ?? [], editText: options.editText ?? [] },
    "<the term as shown>=<their words for what it means>",
  );
  const kept: ReframeTerm[] = [];
  const picked: (ContentPick & { term: string })[] = [];
  for (const [at, said] of [...chosen.entries()].sort((x, y) => x[0] - y[0])) {
    const term = terms[at] as ProposedTerm;
    const id = `k${kept.length + 1}`;
    kept.push(
      said === null
        ? keptTerm(term, id)
        : {
            ...keptTerm(term, id),
            meaning: ownMeaning(said),
            worded: "edited",
            proposed_meaning: term.meaning,
          },
    );
    picked.push({ ...contentPick(proposedText(term)), term: id });
  }
  return { terms: relayedAdds(kept, words, options.add ?? [], reply), picked };
}

/**
 * The bank terms the person named themselves in a relay, after the terms
 * they kept: each one their reply names, with a span of their words, at
 * most as many as a proposal holds.
 */
function relayedAdds(
  kept: ReframeTerm[],
  words: ReframeWords,
  adds: readonly string[],
  reply: string,
): ReframeTerm[] {
  if (adds.length > REFRAME_TERMS.max)
    throw configError(
      "too_many_adds",
      `--add is given ${adds.length} times; a person adds at most ${REFRAME_TERMS.max} bank terms at once, as at a terminal. Nothing was recorded.`,
    );
  for (const item of adds) {
    const added = addedTerm(item, words);
    if (!wordsName(reply, added.term))
      throw configError(
        "add_not_in_words",
        `--add names ${termText(added.term)}, and the person's reply does not name it. A term is added only when the person names it in their own words: relay their reply as they said it. Nothing was recorded.`,
      );
    if (kept.some((t) => t.bank_id === added.term.id))
      throw configError(
        "term_twice",
        `${termText(added.term)} is named twice. Keep a proposed term with --keep-text, or add a bank term with --add, once. Nothing was recorded.`,
      );
    kept.push({
      id: `k${kept.length + 1}`,
      term_zh: added.term.zh,
      term_en: added.term.en,
      category: added.term.category,
      meaning: added.term.meaning,
      quote: added.quote,
      span: added.span,
      origin: "bank",
      bank_id: added.term.id,
      worded: "added",
    });
  }
  return kept;
}

const ADD_TERM_QUESTION =
  "Add a term of the bank yourself? Type it as `bungo reframe terms` lists it, then = and the words of yours it names, like `懸念 (suspense)=<your words>`. Press Enter to finish.";

/**
 * The person goes through the proposed terms at a terminal: keeps a term,
 * puts its meaning in their own words, or drops it; then may name bank terms
 * themselves. Only what comes out of here is theirs.
 */
async function goThroughTerms(
  deps: Deps,
  terms: readonly ProposedTerm[],
  words: ReframeWords,
): Promise<ReframeTerm[]> {
  const human = deps.human;
  const kept: ReframeTerm[] = [];
  for (const [i, term] of terms.entries()) {
    const choice = await keepEditDelete(human, [
      "",
      `${i + 1} of ${terms.length} · ${proposedText(term)}`,
      ...termContext(term).map((line) => `  ${line}`),
    ]);
    if (choice === "delete") continue;
    const id = `k${kept.length + 1}`;
    if (choice === "keep") {
      kept.push(keptTerm(term, id));
      continue;
    }
    // A meaning that does not fit is asked for again, like a bad add line.
    let meaning: string | null = null;
    let refused = false;
    for (let tries = 0; tries < 3 && meaning === null; tries++) {
      const said = await human.ask(
        "Say in a line what it means to you here. Press Enter to keep the meaning as it is.",
      );
      if (said.trim() === "") break;
      try {
        meaning = ownMeaning(said);
      } catch (error) {
        if (!(error instanceof BungoError)) throw error;
        refused = true;
        human.say(
          `  A meaning is one line of at most ${MAX_MEANING} characters; that was ${said.replace(/\s+/g, " ").trim().length}. Say it shorter.`,
        );
      }
    }
    if (meaning === null && refused) human.say("  The meaning stays as it was proposed.");
    kept.push(
      meaning === null || meaning === term.meaning
        ? keptTerm(term, id)
        : { ...keptTerm(term, id), meaning, worded: "edited", proposed_meaning: term.meaning },
    );
  }
  human.say("");
  for (let asked = 0; asked < REFRAME_TERMS.max; asked++) {
    const answer = await human.ask(ADD_TERM_QUESTION);
    if (answer.trim() === "") break;
    try {
      const added = addedTerm(answer, words);
      if (kept.some((t) => t.bank_id === added.term.id)) {
        human.say(`  ${termText(added.term)} is already kept.`);
        continue;
      }
      kept.push({
        id: `k${kept.length + 1}`,
        term_zh: added.term.zh,
        term_en: added.term.en,
        category: added.term.category,
        meaning: added.term.meaning,
        quote: added.quote,
        span: added.span,
        origin: "bank",
        bank_id: added.term.id,
        worded: "added",
      });
    } catch (error) {
      if (!(error instanceof BungoError)) throw error;
      human.say(`  ${error.message.replace(/ Nothing was recorded\.$/, "")}`);
    }
  }
  return kept;
}

/** One confirmed term on one line, with the words it names; `new` is always said. */
function termSummary(term: ReframeTerm): string {
  return `${proposedText(term)}${term.origin === "new" ? " [NEW: not in bungo's term bank]" : ""} for "${brief(term.quote, 80)}": ${brief(term.meaning, 160)}`;
}

/**
 * Write what the person decided: a reframe record next to their words, and
 * the reframer's run as evidence. The words themselves are not touched.
 */
function fileReframe(
  deps: Deps,
  project: Project,
  storyId: string,
  words: ReframeWords,
  held: HeldReframe | null,
  decided: {
    terms: ReframeTerm[];
    picked?: (ContentPick & { term: string })[];
    words: string;
    source: PersonSource;
  },
): { record: ReframeRecord; story: Story } {
  const at = deps.now().toISOString();
  const record: ReframeRecord = {
    type: "reframe",
    id: `reframe-${deps.randomHex(8)}`,
    from: words.from,
    words_sha256: words.sha256,
    terms: decided.terms,
    proposal: held
      ? {
          run_id: held.run.run_id,
          attempt_id: attemptId(held.run),
          tree_sha256: held.run.tree_sha256 as string,
          evidence: fileEvidence(project, held.run, held.frozen),
        }
      : null,
    ...(decided.picked !== undefined && decided.picked.length > 0
      ? { picked: decided.picked }
      : {}),
    words: decided.words,
    source: decided.source,
    recorded_at: at,
  };
  const story = appendRecords(project, storyId, loadStory(project, storyId).revision, [record]);
  if (held)
    saveRun(
      project,
      { ...held.run, reframe_record: record.id },
      "adopted",
      `decided by the person: ${record.id} at revision ${story.revision}`,
      at,
    );
  return { record, story };
}

function reframeRecordedLines(record: ReframeRecord, words: ReframeWords): string[] {
  return recorded(
    [
      record.terms.length > 0
        ? `${record.terms.length} term${record.terms.length === 1 ? "" : "s"} the person confirmed for ${words.label}, ${sourceText(record.source)} (${record.id})`
        : `the person kept none of the proposed terms for ${words.label}, ${sourceText(record.source)} (${record.id}); earlier terms for the same words no longer count`,
      ...record.terms.map((term) => `  ${termSummary(term)}`),
      "the person's words themselves are unchanged; the terms are filed next to them",
    ],
    [],
  );
}

function nothingLine(
  proposal: { reason: NothingReason; note: string },
  words: ReframeWords,
): string {
  return `The reframer found nothing to reframe in ${words.label}: ${NOTHING_TEXT[proposal.reason]} (${proposal.reason})${proposal.note !== "" ? `. ${proposal.note}` : ""}. No terms are shown and nothing is recorded.`;
}

function proposalData(held: HeldReframe): Record<string, unknown> {
  const proposal = held.proposal;
  return proposal.kind === "none"
    ? { run: held.run.run_id, kind: "none", reason: proposal.reason, note: proposal.note }
    : {
        run: held.run.run_id,
        kind: "terms",
        terms: proposal.terms,
        items: reframeItems(proposal.terms),
      };
}

/** The proposal as the agent is told to read it back, and how to relay what the person decides. */
function reframeProposalLines(
  terms: readonly ProposedTerm[],
  words: ReframeWords,
  template: string,
  lead = "Next:",
): string[] {
  const fresh = terms.filter((t) => t.origin === "new").length;
  return [
    `An agent read ${words.label} and proposes ${terms.length} term${terms.length === 1 ? "" : "s"} that could name how the person wants the piece to feel${fresh > 0 ? `; ${fresh} of them NEW, not in bungo's term bank` : ""}. Nothing is kept until the person keeps it. Read these back to them, each with their own words next to it. ${BY_TEXT}`,
    ...reframeReadBack(terms),
    `${lead} relay what they decide about the terms, with the words in which they said so: ${template}`,
    "  A term you do not name is dropped; nothing is kept by default. --edit-text puts the meaning in their words; the term and their words stay as they are.",
  ];
}

/** Go through a proposal at a terminal and file what the person keeps. */
async function confirmTermsAtTerminal(
  deps: Deps,
  project: Project,
  storyId: string,
  words: ReframeWords,
  held: HeldReframe & { proposal: { kind: "terms" } },
): Promise<{ record: ReframeRecord; story: Story }> {
  const terms = held.proposal.terms;
  heading(deps.human, `How you want it to feel, in named terms. Story ${storyId}`, [
    `Your words: ${words.label}. They stay as you said them; a term only names a part of them.`,
    `An agent proposes ${terms.length} term${terms.length === 1 ? "" : "s"}. Nothing counts until you keep it.`,
  ]);
  const kept = await goThroughTerms(deps, terms, words);
  const typed = await confirm(
    deps.human,
    kept.length > 0
      ? kept.map(termSummary)
      : ["no term; your words stand as they are, and earlier terms for them no longer count"],
    "reframe_declined",
  );
  return fileReframe(deps, project, storyId, words, held, {
    terms: kept,
    words: typed,
    source: HUMAN_SOURCE,
  });
}

/**
 * After `feel` recorded a reaction: have the reframer read the same words.
 * It never holds the words up and never changes them: whatever happens here
 * is said after they are on record. At a terminal the person goes through
 * the terms; relayed, the terms are printed for the agent to read back, and
 * what the person decides is relayed with `bungo reframe`.
 */
async function reframeAfterFeel(
  deps: Deps,
  project: Project,
  story: Story,
  layers: readonly LayerRules[],
  reaction: ReactionRecord,
  relay: { from: string } | null,
): Promise<{ lines: string[]; data: Record<string, unknown>; story: Story }> {
  const storyId = story.id;
  const reframer = reframerOrWhy(project, layers);
  // A project that routes no reframer of its own has not asked for this run:
  // `feel` stays as it was, and `bungo reframe` is there on demand.
  if ("missing" in reframer)
    return reframer.placeholder
      ? { lines: [`Hint: ${reframer.missing}`], data: { reframe: null }, story }
      : { lines: [], data: {}, story };
  const words = feelWords(reaction);
  const again = `bungo reframe --story ${storyId} --from feel`;
  deps.progress(
    "Reading the words for terms that could name how the piece should feel. An agent proposes; the person decides.",
  );
  let held: HeldReframe;
  try {
    held = await runReframe(deps, project, story, layers, words, reframer, again);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return {
      lines: [
        `No terms were proposed: ${error.message}`,
        `  To have the words read for terms again: ${again}`,
      ],
      data: { reframe: null, reframe_problem: error.code },
      story,
    };
  }
  if (held.proposal.kind === "none")
    return {
      lines: [nothingLine(held.proposal, words)],
      data: { reframe: { proposal: proposalData(held) } },
      story,
    };
  if (relay) {
    const template = `${again} --relayed-from "${relay.from}" --verbatim "<the words in which they answered>"   with ${REFRAME_TERM_FLAGS}`;
    return {
      lines: reframeProposalLines(held.proposal.terms, words, template, "Also:"),
      data: { reframe: { proposal: proposalData(held) } },
      story,
    };
  }
  try {
    const filed = await confirmTermsAtTerminal(
      deps,
      project,
      storyId,
      words,
      held as HeldReframe & { proposal: { kind: "terms" } },
    );
    return {
      lines: reframeRecordedLines(filed.record, words),
      data: { reframe: filed.record },
      story: filed.story,
    };
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    return {
      lines: [
        `No terms were recorded: ${error.message} Your words are on record as they are.`,
        `  To go through the terms again: ${again}`,
      ],
      data: { reframe: null, reframe_problem: error.code },
      story,
    };
  }
}

/** `bungo reframe terms`: the bank, as the reframer is given it. Needs no project. */
function reframeTermsResult(): CommandResult {
  const lines = [
    "bungo's term bank: names from literary craft, rhetoric and visual design for how a piece should feel.",
    "A reframer proposes from it and the person confirms; the hints are for the reframer only, and bungo matches nothing against them.",
    "",
  ];
  for (const category of TERM_CATEGORIES) {
    lines.push(
      `${category.zh} (${category.en}) — ${category.id}${category.picture ? "   about a picture: applied to what copy controls; the rest is a note for whoever makes the picture" : ""}`,
    );
    for (const term of TERM_BANK.filter((t) => t.category === category.id))
      lines.push(`  ${termText(term)}   [${term.id}]`, `      ${term.meaning}  ${term.meaning_en}`);
    lines.push("");
  }
  lines.push(
    'To add a bank term the person names themselves, in a relay: --add "<the term as listed here>=<the words of theirs it names>".',
  );
  return {
    exit: 0,
    data: { categories: TERM_CATEGORIES, terms: TERM_BANK },
    text: lines,
  };
}

/**
 * `bungo reframe`: named terms for how a person wants the piece to feel,
 * read from their own words on record: the latest reaction (`--from feel`),
 * the goal (`--from goal`) or a direction note (`--from direction`).
 *
 *   propose   without a relay, the reframer reads the words and proposes 2
 *             to 4 terms, or says there is nothing to reframe. At a terminal
 *             the person goes through them; otherwise they are printed for
 *             the agent to read back, and nothing is recorded.
 *   decide    `--relayed-from`, `--verbatim` and `--keep-text`, `--edit-text`,
 *             `--add` or `--no-terms`: what the person decided, each term
 *             named by its text as shown. A term not named is dropped.
 *
 * It never writes the person's words, the goal's effects or a technique pick.
 */
export async function cmdReframe(
  deps: Deps,
  projectDir: string | undefined,
  action: string | undefined,
  options: ReframeOptions = {},
): Promise<CommandResult> {
  if (action === "terms") return reframeTermsResult();
  if (action !== undefined)
    throw configError(
      "unknown_action",
      `bungo reframe takes one action, "terms", or none. Got "${action}". See bungo reframe --help.`,
    );
  if (options.story === undefined)
    throw configError("missing_option", "--story is required. See bungo reframe --help.");
  const storyId = options.story;
  if (options.from !== undefined && !isReframeFrom(options.from))
    throw configError(
      "invalid_from",
      `--from takes ${REFRAME_FROM.join(", ")}; got "${options.from}". Nothing was read.`,
    );
  const keep = options.keepText ?? [];
  const edits = options.editText ?? [];
  const adds = options.add ?? [];
  const deciding =
    keep.length > 0 || edits.length > 0 || adds.length > 0 || options.noTerms === true;
  if (options.noTerms === true && (keep.length > 0 || edits.length > 0 || adds.length > 0))
    throw configError(
      "invalid_selection",
      "--no-terms keeps none, so it cannot be given with --keep-text, --edit-text or --add. Nothing was recorded.",
    );
  const project = openProject(projectDir ?? deps.cwd);
  let story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const from: ReframeFrom =
    (options.from as ReframeFrom | undefined) ??
    (draftState(story, reviewLoopCap(layers)?.max_rounds ?? null).reaction ? "feel" : "goal");
  const words = reframeWordsOf(project, story, layers, from, options.material);
  const again = `bungo reframe --story ${storyId} ${reframeFromFlags(words)}`;
  const template = `${again} ${RELAY_HINT}   with ${REFRAME_TERM_FLAGS}`;
  const action_ = "Recording which terms the person keeps";
  const relay = relayed(deps, options, action_, template);
  if (!relay && deciding) requireRelay(deps.env, action_, undefined, template);
  const base = { story: storyId, from: words.from, words_sha256: words.sha256 };
  if (relay) {
    const held = heldReframe(project, story, words);
    const addOnly =
      adds.length > 0 && keep.length === 0 && edits.length === 0 && options.noTerms !== true;
    // No term proposal waits (none was made, or the reframer found nothing to
    // reframe): the person may still name bank terms themselves, each one
    // their reply names, with the span of their words it names.
    if ((!held || held.proposal.kind === "none") && addOnly) {
      const source = relayedSource(relay.from, relay.words);
      // Adding is additive: the terms the person already confirmed for these
      // same words stay, and the latest record carries them with the new ones.
      const earlier = latestReframe(story.records, sourceKey(words.from));
      const carried =
        earlier && earlier.words_sha256 === words.sha256
          ? earlier.terms.map((term, i) => ({ ...term, id: `k${i + 1}` }))
          : [];
      const filed = fileReframe(deps, project, storyId, words, null, {
        terms: relayedAdds(carried, words, adds, relay.words),
        words: relay.words,
        source,
      });
      story = filed.story;
      return {
        exit: 0,
        data: { ...base, relayed: true, revision: story.revision, reframe: filed.record },
        text: [
          ...reframeRecordedLines(filed.record, words),
          `Next: bungo draft --story ${storyId}`,
        ],
      };
    }
    if (!held)
      throw notReady(
        "no_proposal",
        `No proposal of the reframer for ${words.label} waits for the person's decision. Have one made and read it to them first: ${again}. A bank term the person names themselves can be added without one: --add "<a bank term>=<the words of theirs it names>". Nothing was recorded.`,
      );
    if (held.proposal.kind === "none")
      throw configError(
        "nothing_to_confirm",
        `The reframer found nothing to reframe in ${words.label} (${held.proposal.reason}); there is no term to keep. A bank term the person names themselves can still be added with --add alone. Nothing was recorded.`,
      );
    if (!deciding) throw decisionRequired(action_, template, reframeReadBack(held.proposal.terms));
    const source = relayedSource(relay.from, relay.words);
    const went = relayedTerms(held.proposal.terms, words, options, template, relay.words);
    const filed = fileReframe(deps, project, storyId, words, held, {
      terms: went.terms,
      picked: went.picked,
      words: relay.words,
      source,
    });
    story = filed.story;
    return {
      exit: 0,
      data: { ...base, relayed: true, revision: story.revision, reframe: filed.record },
      text: [
        ...reframeRecordedLines(filed.record, words),
        `Next: ${filed.record.terms.length > 0 ? `the writer and the reviewer of the next round are given each term with the person's words: bungo draft --story ${storyId}` : `bungo draft --story ${storyId}`}`,
      ],
    };
  }
  requireHost(deps.env, "Proposing terms for the person's words");
  const reframer = reframerSetup(project, layers);
  if ("missing" in reframer)
    throw configError("no_route", reframer.missing, {
      looked_up: [...REFRAME_ROUTE_KEYS],
      file: `${RULES_DIR}/layers/`,
    });
  deps.progress(
    `Reading ${words.label} for terms that could name how the piece should feel (route ${reframer.route_key}). An agent proposes; the person decides.`,
  );
  const held = await runReframe(deps, project, story, layers, words, reframer, again);
  const data = { ...base, route_key: reframer.route_key, proposal: proposalData(held) };
  if (held.proposal.kind === "none")
    return { exit: 0, data, text: [nothingLine(held.proposal, words)] };
  if (!deps.human.interactive)
    return { exit: 0, data, text: reframeProposalLines(held.proposal.terms, words, template) };
  const filed = await confirmTermsAtTerminal(
    deps,
    project,
    storyId,
    words,
    held as HeldReframe & { proposal: { kind: "terms" } },
  );
  story = filed.story;
  return {
    exit: 0,
    data: { ...data, revision: story.revision, reframe: filed.record },
    text: [...reframeRecordedLines(filed.record, words), `Next: bungo draft --story ${storyId}`],
  };
}

/**
 * The terms in force for a round: what the person confirmed for the reaction
 * the round answers, for the goal it is written for and for the direction
 * notes it is given, each while those words are unchanged.
 */
function reframeInForce(
  story: Story,
  loop: DraftState,
  goal: DraftGoal,
  material: readonly ResolvedMaterial[],
): Assembly["reframe"] {
  const records = reframesInForce(story.records, {
    reaction: loop.reaction?.id ?? null,
    goal: {
      id: goal.id,
      sha256: wordsSha256(
        { kind: "goal", goal: goal.id, from: goal.from },
        GOAL_QUESTIONS.map((q) => ({ part: q, text: goal.answers[q] })),
      ),
    },
    directions: material
      .filter((m) => m.kind === DIRECTION_KIND)
      .map((m) => ({ name: m.name, sha256: m.sha256 })),
  });
  const terms = reframeBrief(records);
  if (terms.length === 0) return null;
  return {
    records: records.filter((r) => r.terms.length > 0).map((r) => r.id),
    packet: { input: "reframe", terms },
  };
}

/** What the reviewer says about each confirmed term, variant by variant. */
function reframeAnswerLines(content: RoundContent): string[] {
  if (content.reframe.length === 0) return [];
  const said = reviewReframeOf(content.review);
  const lines = ["── How you want it to feel, term by term: did each variant answer it? ──"];
  for (const term of content.reframe) {
    lines.push(
      `${proposedText(term)}${term.origin === "new" ? " [NEW: not in bungo's term bank]" : ""} for "${brief(term.quote, 60)}": ${brief(term.meaning, 120)}`,
    );
    for (const variant of said.find((item) => item.term === term.id)?.variants ?? [])
      lines.push(`  ${variant.id} ${variant.answered}: ${variant.note}`);
  }
  return lines;
}

export interface ProductionOptions extends RelayOptions {
  rewrite?: string;
  designTokensSha256?: string;
  producer?: string;
  handoff?: string;
  artifactSha256?: string;
  sourceRef?: string;
  mode?: string;
  build?: string;
  url?: string;
  visibility?: string;
}

export const PRODUCTION_ACTIONS = ["handoff", "build", "reaction", "release", "list"] as const;

/**
 * `bungo production handoff|build|reaction|release|list` (D-56): record
 * what happened after copy, without doing any of it. Production happens
 * outside bungo, with whatever producer the project uses; the host only
 * checks the chain (build -> handoff -> rewrite) and appends one record
 * of hashes and references to the story's ledger. It runs no build,
 * fetches no artifact and publishes nothing. A reaction is a person's
 * words about a build, typed or relayed word for word, on its own record
 * type: it is not a copy feel and moves no draft loop.
 */
export async function cmdProduction(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  action: string,
  options: ProductionOptions,
): Promise<CommandResult> {
  if (!(PRODUCTION_ACTIONS as readonly string[]).includes(action))
    throw configError(
      "unknown_production_action",
      `production takes an action (${PRODUCTION_ACTIONS.join(", ")}); "${action}" is not one. See bungo production --help.`,
    );
  const project = openProject(projectDir ?? deps.cwd);
  const story = loadStory(project, storyId);
  if (action === "list") {
    const records = productionRecordsOf(story.records);
    return {
      exit: 0,
      data: { story: storyId, production: records, revision: story.revision },
      text:
        records.length > 0
          ? [
              `Production records for story ${storyId}, oldest first:`,
              ...records.map((record) => `  ${productionLine(record)}`),
            ]
          : [
              `No production records for story ${storyId} yet. Hand a rewrite to a producer: bungo production handoff --story ${storyId} --rewrite <rewrite id> --design-tokens-sha256 <sha256> --producer "<who or what>"`,
            ],
    };
  }
  requireHost(deps.env, "Recording production");
  const at = deps.now().toISOString();
  let record: ProductionRecord;
  if (action === "handoff") {
    record = makeHandoff(story.records, {
      id: `production-handoff-${deps.randomHex(8)}`,
      rewrite: options.rewrite,
      designTokensSha256: options.designTokensSha256,
      producer: options.producer,
      recordedAt: at,
    });
  } else if (action === "build") {
    record = makeBuild(story.records, {
      id: `production-build-${deps.randomHex(8)}`,
      handoff: options.handoff,
      artifactSha256: options.artifactSha256,
      sourceRef: options.sourceRef,
      producer: options.producer,
      mode: options.mode,
      recordedAt: at,
    });
  } else if (action === "release") {
    record = makeRelease(story.records, {
      id: `production-release-${deps.randomHex(8)}`,
      build: options.build,
      url: options.url,
      visibility: options.visibility,
      recordedAt: at,
    });
  } else {
    // reaction: a person's words about a build. The build is checked
    // before anyone is asked for words, so a mistyped id costs no answer.
    const build = options.build?.trim() ?? "";
    if (!story.records.some((r) => r.type === "production-build" && r.id === build))
      throw configError(
        "unknown_build",
        `No production build "${build}" on this story's ledger. Nothing was recorded.`,
      );
    const template = `bungo production reaction --story ${storyId} --build ${build} ${RELAY_HINT}`;
    const relay = relayed(deps, options, "Recording a reaction to a build", template);
    let words: string;
    let source: PersonSource;
    if (relay) {
      words = relay.words;
      source = relayedSource(relay.from, relay.words);
    } else {
      requirePerson(deps.human, deps.env, "Recording a reaction to a build", template);
      heading(deps.human, `How does the build read? Story ${storyId}, build ${build}`, [
        "Your words are recorded exactly as typed, against this build. They are not a reaction to the copy.",
        "",
      ]);
      const typed = await deps.human.ask("How does it read? Say it in your own words.");
      if (typed.trim() === "")
        throw notReady("reaction_empty", "No answer was typed. Nothing was recorded.");
      await confirm(
        deps.human,
        [`your reaction to build ${build}: "${brief(typed, 200)}"`],
        "reaction_declined",
      );
      words = typed;
      source = HUMAN_SOURCE;
    }
    record = makeReaction(story.records, {
      id: `production-reaction-${deps.randomHex(8)}`,
      build,
      words,
      source,
      recordedAt: at,
    });
  }
  const next = appendRecords(project, storyId, story.revision, [record]);
  const what =
    record.type === "production-reaction"
      ? `the person's reaction to build ${record.build} of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(record.source)}: "${brief(record.words, 200)}"`
      : `${productionLine(record)} (revision ${next.revision})`;
  const nextStep =
    record.type === "production-handoff"
      ? `when the producer has built from it, record the build: bungo production build --story ${storyId} --handoff ${record.id} --artifact-sha256 <sha256> --source-ref "<ref>" --producer "<who or what>" --mode production|exploration`
      : record.type === "production-build"
        ? record.mode === "production"
          ? `record how it reads (bungo production reaction --story ${storyId} --build ${record.id}), and where it is released once it is put somewhere (bungo production release --story ${storyId} --build ${record.id} --url <url> --visibility private|public|unlisted); bungo publishes nothing`
          : "an exploration build can never be released; build again as --mode production when one is for release"
        : record.type === "production-reaction"
          ? `the words answer build ${record.build}; they move no draft loop`
          : `the release is on record; changing it where it lives is yours to do, and a new visibility is a new release record`;
  return {
    exit: 0,
    data: { story: storyId, production: record, revision: next.revision },
    text: recorded([what], [nextStep]),
  };
}

export interface VideoPromptOptions {
  /** The rewrite to assemble from; the story's latest rewrite when absent. */
  rewrite?: string;
  /**
   * Free text shown to the person, on the sheet only. One that names
   * something else than the target is warned of; it never changes the
   * target, the format or the limits (D-83).
   */
  label?: string;
  dryRun?: boolean;
}

/**
 * The story's latest video prompt while its required final pass is not
 * filed (D-85), or null: a prompt of one part has no such pass, and a newer
 * rewrite, or a handoff of the prompt's own, leaves it behind.
 */
function finalPassPending(records: readonly LedgerRecord[]): VideoPromptRecord | null {
  // The latest rewrite first, then its latest prompt: a prompt made of an
  // older rewrite since leaves the current one's pass as it was (D-86).
  const rewrite = records.findLast((r) => r.type === "rewrite");
  const prompt = videoPromptsOf(records).findLast((r) => r.rewrite === rewrite?.id);
  if (!prompt || prompt.alignment_sha256 === undefined) return null;
  const done = records.some(
    (r) =>
      (r.type === "video-prompt-final" &&
        (r as VideoPromptFinalRecord).video_prompt === prompt.id) ||
      (r.type === "production-handoff" && (r as { rewrite?: string }).rewrite === prompt.rewrite),
  );
  return done ? null : prompt;
}

/** Where a story's video prompts are kept, by the prompt's id. */
function videoPromptRel(storyId: string, id: string): string {
  return `story-roadmap/stories/${storyId}/evidence/video-prompts/${id}`;
}

/**
 * `bungo video-prompt` (D-67): assemble a single-shot video prompt from a
 * rewrite's script and the story's layers, check it, write its two parts
 * (D-82) — the assembled draft of the model prompt for Kling 4.5 (D-83),
 * whose final-pass copy is pasted (D-84), and the alignment sheet for the
 * person — and the full record as JSON, and record
 * it on the ledger. The routed writer wrote every field; bungo adds only
 * titles, labels and the seconds, and says each thing once. It calls no
 * model and no video API. A script that does not hold in the mode is
 * refused with every problem, and nothing is written or recorded.
 */
export async function cmdVideoPrompt(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: VideoPromptOptions,
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  const story = loadStory(project, storyId);
  const rewrites = story.records.filter((r): r is RewriteRecord => r.type === "rewrite");
  const wanted = options.rewrite?.trim();
  const rewrite =
    wanted !== undefined && wanted !== ""
      ? rewrites.find((r) => r.id === wanted)
      : rewrites[rewrites.length - 1];
  if (!rewrite)
    throw notReady(
      "rewrite_missing",
      wanted
        ? `Story "${storyId}" has no rewrite "${wanted}".${rewrites.length > 0 ? ` Its rewrites: ${rewrites.map((r) => r.id).join(", ")}.` : ""} Nothing was recorded.`
        : `Story "${storyId}" has no rewrite yet. A single-shot video prompt is assembled from one: bungo rewrite --story ${storyId} --style <a style whose script type sets video_prompt>. Nothing was recorded.`,
    );
  if (!options.dryRun) requireHost(deps.env, "Recording a video prompt");
  const layers = loadLayers(project, story);
  const slots = resolveVideoPromptSlots(layers);
  const pairing = resolveScriptType(layers, rewrite.style);
  const flagLabel = options.label?.trim();
  const label =
    flagLabel !== undefined && flagLabel !== ""
      ? flagLabel
      : (pairing?.video_prompt?.label ?? rewrite.video_prompt?.label ?? VIDEO_TARGET.name);
  const { doc } = readRewriteScript(project, storyId, rewrite);
  const built = buildVideoPrompt({
    story: storyId,
    rewrite: { id: rewrite.id, style: rewrite.style },
    script: doc,
    slots,
    label,
  });
  if (!built.ok) {
    // A command that runs from here (D-68): a new rewrite from the copy in
    // force, in a style whose script type turns the mode on. Starting from
    // this rewrite instead needs a reaction to it first.
    const inMode = pairing?.video_prompt !== undefined;
    const again = inMode
      ? `Write it again in style "${rewrite.style}", whose script type turns the mode on, so the writer fills these fields: bungo rewrite ${flag("story", storyId)} ${flag("style", rewrite.style)} --fresh`
      : `Style "${rewrite.style}" does not turn the mode on. Give its script type a video_prompt object in a rules layer (script_types.${JSON.stringify(rewrite.style)}.video_prompt; bungo --skill video-prompt), then write it again, so the writer fills these fields: bungo rewrite ${flag("story", storyId)} ${flag("style", rewrite.style)} --fresh`;
    throw checkFailed(
      "video_prompt_invalid",
      `The script of rewrite ${rewrite.id} does not hold as a single-shot video prompt; nothing was written or recorded:\n${built.problems.map((p) => `  - ${p}`).join("\n")}\n${again}\nTo start from this rewrite instead, say how it reads first (bungo feel ${flag("story", storyId)} ${flag("rewrite", rewrite.id)}), then add ${flag("from-rewrite", rewrite.id)}.`,
      built.problems,
    );
  }
  const { prompt, markdown, characters, feasibility } = built;
  const maxChars = pairing?.video_prompt?.max_chars;
  // What the target takes, and the length aimed for (D-82, D-83). Each
  // warning is worded for the person, on their sheet, and for the agent (D-84).
  const told: Told[] = [
    ...built.warnings.map(toldBoth),
    ...targetWarnings({
      seconds: prompt.total_seconds,
      markdown,
      label,
      stage: "draft",
      ...(maxChars !== undefined ? { max_chars: ownLength(rewrite.style, maxChars) } : {}),
      again: shorterRewrite(storyId, rewrite),
    }),
  ];
  // The camera texts' lengths (D-73): the longest is reported, and each
  // past the length the person set is a warning, never a limit.
  const cameraLongest =
    built.camera_texts.length === 0
      ? null
      : built.camera_texts.reduce((a, b) => (b.characters > a.characters ? b : a));
  const maxCamera = pairing?.video_prompt?.max_camera_chars;
  if (maxCamera !== undefined)
    for (const text of built.camera_texts.filter((t) => t.characters > maxCamera))
      told.push({
        person: `The camera text from ${text.from} has ${text.characters} characters, over the ${maxCamera} you set. It is in the prompt anyway; a shorter camera line reads better to a video model.`,
        agent: `The camera text from ${text.from} has ${text.characters} characters, over the ${maxCamera} your person set (script_types.${JSON.stringify(rewrite.style)}.video_prompt.max_camera_chars). It is assembled anyway; a shorter camera line reads better to a video model.`,
      });
  const json = `${JSON.stringify(prompt, null, 2)}\n`;
  // What the rewrite's reviewer said of what the prompt rests on (D-71):
  // a check that did not pass is told, with its breaks, and nothing is
  // blocked; the prompt is the rewrite as it stands.
  const review = promptReviewOf(rewrite.alignment);
  for (const check of review.checks)
    told.push(
      toldBoth(
        `The rewrite's reviewer did not pass its ${check.check.replace("_", " ")} check (${check.fit})${check.breaks.length > 0 ? `: ${check.breaks.map((b) => `"${b}"`).join("; ")}` : check.notes.trim() !== "" ? `: ${check.notes.trim().replace(/[.!?。！？]+$/u, "")}` : ""}.`,
      ),
    );
  if (review.checks.length > 0)
    told.push({
      person: `The prompt is made from the script as it stands. If what the reviewer found above matters to you, say how the piece reads, and it is written again to mend it.`,
      agent: `The prompt is assembled from rewrite ${rewrite.id} as it stands. For one that mends these, show your person the breaks above; when they say how it reads, record their words with bungo feel ${flag("story", storyId)} ${flag("rewrite", rewrite.id)}, then write it again from it: bungo rewrite ${flag("story", storyId)} ${flag("style", rewrite.style)} ${flag("from-rewrite", rewrite.id)}, and run bungo video-prompt for the new rewrite.`,
    });
  // What goes against the target's format is the agent's to mend in a new
  // rewrite, so it is not on the person's sheet (D-95).
  const warnings = [...told.map((w) => w.agent), ...built.notes];
  const notInMode =
    !rewrite.video_prompt && !pairing?.video_prompt
      ? [
          `Style "${rewrite.style}" does not turn the mode on (script_types.${rewrite.style}.video_prompt), so its writer was not handed the craft references; the script holds anyway.`,
        ]
      : [];
  const share = targetShare(markdown).share;
  // The two parts (D-82): the warnings stand on the person's sheet, never
  // in the text the model is given.
  const outside = outsideSeconds(prompt.total_seconds);
  const alignment = alignmentMarkdown({
    ...built.alignment,
    hold:
      outside === null
        ? null
        : `Nothing can be pasted yet: the piece is ${prompt.total_seconds > VIDEO_TARGET.max_seconds ? "longer" : "shorter"} than ${VIDEO_TARGET.name} makes in one request, and no cut in the text changes that. It has to be ${outside.mend} first.`,
    measures: [
      // No duration the target cannot be set to (D-84).
      outside !== null
        ? `The piece runs ${fmtSeconds(prompt.total_seconds)} seconds, ${prompt.total_seconds > VIDEO_TARGET.max_seconds ? "longer" : "shorter"} than ${VIDEO_TARGET.name} can be set to: see the warning below before you paste.`
        : `Set the duration to ${fmtSeconds(prompt.total_seconds)} seconds in ${VIDEO_TARGET.name}: the setting decides the length, not the text.`,
      `Length of the assembled draft: ${characters} characters${maxChars !== undefined ? ` (the limit you set: ${maxChars})` : ""}, ${Math.ceil(share * 100)}% of what ${VIDEO_TARGET.name} takes.`,
      ...(cameraLongest !== null
        ? [
            `Longest camera text: ${cameraLongest.characters} characters, from ${cameraLongest.from}${maxCamera !== undefined ? ` (the limit you set: ${maxCamera})` : ""}.`,
          ]
        : []),
    ],
    warnings: [...notInMode, ...told.map((w) => w.person)],
  });
  const head = [
    `Video prompt for story ${storyId}, from rewrite ${rewrite.id} (${rewrite.style}): one generation request of ${prompt.shots} shot${prompt.shots === 1 ? "" : "s"}, ${prompt.total_seconds} seconds, for ${label}.`,
    // The sheet words these for the person; the commands are the agent's (D-84).
    ...[...told.filter((w) => w.agent !== w.person).map((w) => w.agent), ...built.notes].flatMap(
      (text, n) => [...(n === 0 ? ["", "For you, the agent:"] : []), `- ${text}`],
    ),
    "",
    `===== FOR YOUR PERSON, not for the video model (${VIDEO_ALIGNMENT_FILE}) =====`,
    "",
    ...alignment.trimEnd().split("\n"),
    "",
    `===== ASSEMBLED DRAFT FOR THE VIDEO MODEL: make the final pass on it, do not paste it (${VIDEO_PROMPT_FILE}) =====`,
    "",
    ...markdown.trimEnd().split("\n"),
    "",
    "===== END OF THE DRAFT =====",
  ];
  if (options.dryRun)
    return {
      exit: 0,
      data: {
        story: storyId,
        dry_run: true,
        rewrite: rewrite.id,
        prompt,
        markdown,
        alignment,
        characters,
        camera_longest: cameraLongest,
        review,
        feasibility,
        warnings,
      },
      text: [...head, "Dry run: nothing was written or recorded."],
    };
  const id = `video-prompt-${deps.randomHex(8)}`;
  const rel = videoPromptRel(storyId, id);
  const dir = path.join(project.root, ...rel.split("/"));
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, VIDEO_PROMPT_FILE), markdown);
  fs.writeFileSync(path.join(dir, VIDEO_ALIGNMENT_FILE), alignment);
  fs.writeFileSync(path.join(dir, VIDEO_PROMPT_JSON_FILE), json);
  const record: VideoPromptRecord = {
    type: "video-prompt",
    id,
    rewrite: rewrite.id,
    style: rewrite.style,
    label,
    total_seconds: prompt.total_seconds,
    sections: sectionKeys(prompt),
    cards: prompt.locks.cards.map((card) => card.id),
    art_direction: prompt.locks.art_direction,
    script_sha256: prompt.locks.script_sha256,
    prompt_sha256: sha256(markdown),
    json_sha256: sha256(json),
    alignment_sha256: sha256(alignment),
    target: { model: VIDEO_TARGET.name, share: Number(share.toFixed(4)) },
    characters,
    review,
    feasibility,
    camera_longest: cameraLongest,
    evidence: rel,
    recorded_at: deps.now().toISOString(),
  };
  const next = appendRecords(project, storyId, story.revision, [record]);
  const earlier = videoPromptsOf(story.records).filter((r) => r.rewrite === rewrite.id);
  return {
    exit: 0,
    data: {
      story: storyId,
      video_prompt: record,
      prompt,
      markdown,
      alignment,
      characters,
      camera_longest: cameraLongest,
      review,
      feasibility,
      warnings,
      revision: next.revision,
    },
    text: [
      ...head,
      ...recorded(
        [
          `video prompt ${id} of story ${storyId}, from rewrite ${rewrite.id} (revision ${next.revision}): ${rel}/${VIDEO_PROMPT_FILE} (the assembled draft for the model), ${VIDEO_ALIGNMENT_FILE} (for your person) and ${VIDEO_PROMPT_JSON_FILE}${earlier.length > 0 ? `; rewrite ${rewrite.id} already had ${earlier.map((r) => r.id).join(", ")}` : ""}`,
        ],
        [
          `make the final pass, always (bungo --skill video-prompt, "The final pass"): copy ${VIDEO_PROMPT_FILE} to a file of your own, only cut whole sentences there, what is said twice or what the model cannot use${prompt.model.near_repeats.length > 0 ? ` (${prompt.model.near_repeats.length} likely ${prompt.model.near_repeats.length === 1 ? "place is" : "places are"} listed on the sheet)` : ""}, and file it: bungo video-prompt ${flag("story", storyId)} ${flag("final", id)} --text-file <your copy>. bungo checks that it only cuts, counts its characters and writes ${rel}/${VIDEO_FINAL_FILE}.`,
          `show your person ${VIDEO_ALIGNMENT_FILE}. ${outside === null ? "" : `The piece runs ${fmtSeconds(prompt.total_seconds)} s, ${outside.is} in one request, so nothing is pasted until it is ${outside.mend}. After that, as always: `}They paste the final-pass copy, and nothing else, by the path bungo gives when it is filed (${VIDEO_FINAL_FILE}, or the one filed last when the pass was made again), into ${VIDEO_TARGET.name} text to video; never ${VIDEO_PROMPT_FILE}, the draft. bungo calls no video model.`,
        ],
      ),
    ],
  };
}

/** The length a person set for a style's model prompt, and the setting that holds it. */
function ownLength(style: string, characters: number): { characters: number; from: string } {
  return {
    characters,
    from: `script_types.${JSON.stringify(style)}.video_prompt.max_chars`,
  };
}

/** The steps to a shorter rewrite, for the agent (D-84). */
function shorterRewrite(
  storyId: string,
  rewrite: { id: string; style: string },
  wanted = "shorter",
): string {
  return `ask your person how it reads and whether it should be ${wanted}, record their words with bungo feel ${flag("story", storyId)} ${flag("rewrite", rewrite.id)}, write it again with bungo rewrite ${flag("story", storyId)} ${flag("style", rewrite.style)} ${flag("from-rewrite", rewrite.id)}, and run bungo video-prompt for the new rewrite`;
}

/** The final-pass copy to file, and the video prompt it is cut from. */
export interface VideoPromptFinalOptions {
  /** The video prompt's id. */
  final: string;
  /** The agent's copy. */
  textFile: string;
  dryRun?: boolean;
}

/**
 * `bungo video-prompt --final <id> --text-file <path>` (D-84): file the
 * agent's final-pass copy of an assembled draft, the one text the person
 * pastes. The host checks that the copy only cuts, counts its characters
 * and writes it beside the draft, which stays as it was filed. A copy that
 * adds, rewords or moves anything, or cuts what is never cut, is refused
 * with every problem, and nothing is written or recorded.
 */
export async function cmdVideoPromptFinal(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: VideoPromptFinalOptions,
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  const story = loadStory(project, storyId);
  const prompts = videoPromptsOf(story.records);
  const record = prompts.find((r) => r.id === options.final.trim());
  if (!record)
    throw notReady(
      "video_prompt_missing",
      `Story "${storyId}" has no video prompt "${options.final}".${prompts.length > 0 ? ` Its video prompts: ${prompts.map((r) => r.id).join(", ")}.` : ` Make one first: bungo video-prompt ${flag("story", storyId)}.`} Nothing was recorded.`,
    );
  if (record.alignment_sha256 === undefined)
    throw notReady(
      "video_prompt_old",
      `Video prompt ${record.id} was filed before the prompt had two parts, so its file holds text for people too. Make it again: bungo video-prompt ${flag("story", storyId)} ${flag("rewrite", record.rewrite)}. Nothing was recorded.`,
    );
  if (!options.dryRun) requireHost(deps.env, "Recording a video prompt's final-pass copy");
  const dir = path.join(project.root, ...record.evidence.split("/"));
  const filed = (name: string, digest: string): string => {
    const file = path.join(dir, name);
    const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    if (text === null || sha256(text) !== digest)
      throw checkFailed(
        "evidence_missing",
        `${record.evidence}/${name} is ${text === null ? "missing" : "not as it was filed"}, so a copy cannot be checked against it. Make the prompt again: bungo video-prompt ${flag("story", storyId)} ${flag("rewrite", record.rewrite)}. Nothing was recorded.`,
        [],
      );
    return text;
  };
  const draft = filed(VIDEO_PROMPT_FILE, record.prompt_sha256);
  const { model } = JSON.parse(filed(VIDEO_PROMPT_JSON_FILE, record.json_sha256)) as VideoPrompt;
  const given = readOwnText(deps, options.textFile, "final-pass").text;
  const text = `${given
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim()}\n`;
  if (!inThisFormat(model))
    throw notReady(
      "video_prompt_old",
      `Video prompt ${record.id} was filed in the format before 0.24.1, and a final pass is checked sentence by sentence in the one in force. Make it again: bungo video-prompt ${flag("story", storyId)} ${flag("rewrite", record.rewrite)}. Nothing was recorded.`,
    );
  const { problems, cuts } = checkFinalPrompt({ model, text });
  if (problems.length > 0)
    throw checkFailed(
      "final_pass_invalid",
      `"${options.textFile}" is not ${VIDEO_PROMPT_FILE} of ${record.id} with cuts only; nothing was written or recorded:\n${problems.map((p) => `  - ${p}`).join("\n")}\nThe final pass only cuts, and only whole sentences: nothing is taken out of a sentence that stays, and nothing is added, reworded or moved. Every header and every shot's line (its "a–b s：") keeps at least one sentence. Start again from ${record.evidence}/${VIDEO_PROMPT_FILE}. What needs other words needs a new rewrite.`,
      problems,
    );
  const characters = promptCharacters(text);
  const draftCharacters = promptCharacters(draft);
  const share = targetShare(text).share;
  const maxChars = resolveScriptType(loadLayers(project, story), record.style)?.video_prompt
    ?.max_chars;
  // The sheet is filed already, so the person hears these from the agent (D-85).
  const told = targetWarnings({
    seconds: record.total_seconds,
    markdown: text,
    // The label was warned of when the draft was made.
    label: null,
    stage: "final",
    dry_run: options.dryRun,
    ...(maxChars !== undefined ? { max_chars: ownLength(record.style, maxChars) } : {}),
    again: shorterRewrite(storyId, { id: record.rewrite, style: record.style }),
  });
  const warnings = told.map((w) => w.agent);
  const earlier = story.records.filter(
    (r): r is VideoPromptFinalRecord =>
      r.type === "video-prompt-final" && r.video_prompt === record.id,
  );
  // An earlier copy is evidence and stays: a later one gets its own number,
  // and is the one every line here names (D-85). The number is above every
  // one on file and on record, so a copy whose file is gone never gives its
  // name to another, and the highest is the latest (D-90).
  const nameOf = (k: number): string =>
    k === 1 ? VIDEO_FINAL_FILE : VIDEO_FINAL_FILE.replace(/\.md$/, `-${k}.md`);
  const numberOf = (file: string): number => {
    const k = Number(/-(\d+)\.md$/.exec(file)?.[1] ?? 1);
    return nameOf(k) === file ? k : 0;
  };
  const recordedNames = earlier.map((r) => path.posix.basename(r.evidence));
  const name = nameOf(Math.max(0, ...[...fs.readdirSync(dir), ...recordedNames].map(numberOf)) + 1);
  const gone = recordedNames.filter((file) => !fs.existsSync(path.join(dir, file)));
  // A copy past what the target takes is filed, and is never called ready (D-86).
  const fits = withinTarget(record.total_seconds, text);
  const outside = outsideSeconds(record.total_seconds);
  const ready = fits.seconds && fits.prompt;
  const over = [
    ...(outside === null ? [] : [`the piece is ${outside.is}`]),
    ...(fits.prompt ? [] : [`the prompt is over ${VIDEO_TARGET.name}'s limit`]),
  ].join(" and ");
  const counted = `The final-pass copy has ${characters} characters (the draft had ${draftCharacters}), ${Math.ceil(share * 100)}% of what ${VIDEO_TARGET.name} takes.`;
  const head = [
    `Final-pass copy of video prompt ${record.id}, story ${storyId}: the draft with cuts only.`,
    counted,
    ...told.flatMap((w) => [
      `Warning: ${w.agent}`,
      ...(w.person === w.agent ? [] : [`  In words for your person: ${w.person}`]),
    ]),
    "",
    cuts.length === 0
      ? "Nothing was cut."
      : `Cut (${cuts.length} sentence${cuts.length === 1 ? "" : "s"}):`,
    ...cuts.map((c) => `- ${c.at}${c.at.endsWith("：") ? "" : ": "}${c.from}`),
    "",
    options.dryRun
      ? ready
        ? `===== FOR THE VIDEO MODEL, once it is filed (it would be ${name}) =====`
        : `===== FOR THE VIDEO MODEL, not to be pasted yet, filed or not: ${over} (it would be ${name}) =====`
      : ready
        ? `===== FOR THE VIDEO MODEL: paste only this (${name}) =====`
        : `===== FOR THE VIDEO MODEL, not to be pasted yet: ${over} (${name}) =====`,
    "",
    ...text.trimEnd().split("\n"),
    "",
    "===== END OF THE MODEL PROMPT =====",
  ];
  const shown = {
    story: storyId,
    video_prompt: record.id,
    markdown: text,
    characters,
    draft_characters: draftCharacters,
    cuts,
    warnings,
    person_warnings: told.map((w) => w.person),
    // Only a copy on file is one to paste (D-93).
    ready_to_paste: ready && !options.dryRun,
    within_target: ready,
  };
  if (options.dryRun)
    return {
      exit: 0,
      data: { ...shown, dry_run: true },
      text: [...head, "Dry run: nothing was written or recorded."],
    };
  const file = path.join(dir, name);
  fs.writeFileSync(file, text, { flag: "wx" });
  const final: VideoPromptFinalRecord = {
    type: "video-prompt-final",
    id: `video-prompt-final-${deps.randomHex(8)}`,
    video_prompt: record.id,
    rewrite: record.rewrite,
    draft_sha256: record.prompt_sha256,
    final_sha256: sha256(text),
    draft_characters: draftCharacters,
    characters,
    cuts: cuts.length,
    target: { model: VIDEO_TARGET.name, share: Number(share.toFixed(4)) },
    evidence: `${record.evidence}/${name}`,
    recorded_at: deps.now().toISOString(),
  };
  let next: Story;
  try {
    next = appendRecords(project, storyId, story.revision, [final]);
  } catch (error) {
    // A copy that is on no record would look like the latest one (D-91). It
    // goes only when the ledger can be read and does not name it.
    let onRecord = true;
    try {
      onRecord = loadStory(project, storyId).records.some((r) => r.id === final.id);
    } catch {
      // Nobody can tell: it stays.
    }
    if (!onRecord) fs.rmSync(file, { force: true });
    throw error;
  }
  const kept = recordedNames.filter((file) => !gone.includes(file));
  const earlierSaid = [
    ...(ready && recordedNames.length > 0
      ? [`; it replaces ${recordedNames.join(", ")} as the text to paste`]
      : []),
    ...(!ready && kept.length > 0 ? [`; ${kept.join(", ")} stays on file`] : []),
    ...(gone.length > 0 ? [`; ${gone.join(", ")} is on record and missing from the folder`] : []),
  ].join("");
  return {
    exit: 0,
    data: { ...shown, video_prompt_final: final, revision: next.revision },
    text: [
      ...head,
      ...recorded(
        [
          `final-pass copy ${final.id} of video prompt ${record.id}, story ${storyId} (revision ${next.revision}): ${final.evidence}${earlierSaid}`,
        ],
        [
          ready
            ? `tell your person what was cut and the copy's length (${characters} characters), and give them ${final.evidence} as the one text to paste into ${VIDEO_TARGET.name} text to video, with the duration set to ${fmtSeconds(record.total_seconds)} seconds. bungo calls no video model. What comes back can be recorded with bungo production handoff and build.`
            : `tell your person what was cut and the copy's length (${characters} characters), and that it is not to be pasted yet: ${over}. ${outside === null ? "It needs to be shorter" : `The piece has to be ${outside.mend}`}: ${shorterRewrite(storyId, { id: record.rewrite, style: record.style }, outside?.mend === "made longer" ? "longer" : "shorter")}, with a final pass of its own.`,
        ],
      ),
    ],
  };
}

export interface AcceptOptions extends RelayOptions {
  variant?: string;
  /** A file that holds the person's own text: what they wrote or settled themself (D-58). */
  textFile?: string;
  /** A rewrite, by its id, whose script the person takes as the piece (D-58). */
  rewrite?: string;
}

/**
 * What a file named by --text-file holds (D-58): the person's own text for
 * accept, the direction for direction, the final-pass copy for video-prompt
 * (D-84).
 */
type TextFileUse = "own-text" | "direction" | "final-pass";

/**
 * Read a file named by --text-file: a regular file, UTF-8, not empty, at
 * most MAX_MATERIAL_BYTES. `use` says what it holds, in the refusals.
 */
function readOwnText(
  deps: Deps,
  given: string,
  use: TextFileUse = "own-text",
): { text: string; sha256: string; bytes: number } {
  const holds =
    use === "own-text"
      ? "the person's own text, exactly as they settled it"
      : use === "direction"
        ? "the direction, as it was decided"
        : "your final-pass copy of the model prompt";
  const file = path.resolve(deps.cwd, given);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    throw configError(
      "text_file_missing",
      `There is no file "${given}". --text-file names the file that holds ${holds}. Nothing was recorded.`,
    );
  }
  if (!stat.isFile())
    throw configError(
      "text_file_missing",
      `"${given}" is not a regular file. --text-file names the file that holds ${holds}. Nothing was recorded.`,
    );
  if (stat.size > MAX_MATERIAL_BYTES)
    throw configError(
      "text_too_large",
      `"${given}" is larger than ${MAX_MATERIAL_BYTES} bytes, the most --text-file takes. Nothing was recorded.`,
    );
  const bytes = fs.readFileSync(file);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw configError(
      "text_not_utf8",
      `"${given}" is not UTF-8 text. --text-file takes UTF-8 text only: save the file that holds ${holds} as UTF-8. Nothing was recorded.`,
    );
  }
  if (text.trim() === "")
    throw configError(
      "text_empty",
      use === "own-text"
        ? `"${given}" holds no text. The person's own text is accepted from a file that holds it. Nothing was recorded.`
        : use === "direction"
          ? `"${given}" holds no text. A direction is recorded from a file that holds it. Nothing was recorded.`
          : `"${given}" holds no text. The final-pass copy is filed from a file that holds it. Nothing was recorded.`,
    );
  return { text, sha256: sha256(bytes), bytes: bytes.length };
}

/**
 * A copy-stage acceptance supersedes an accepted rewrite: accepted/copy.md
 * now holds the copy, so the script beside it, which no longer matches the
 * latest acceptance, is removed (D-58).
 */
function dropAcceptedScript(project: Project, storyId: string): void {
  fs.rmSync(path.join(project.root, ...acceptedRel(storyId, "script.json").split("/")), {
    force: true,
  });
}

/** A script as text for a person to read and for accepted/copy.md: scene by scene. */
function scriptMarkdown(script: Script): string {
  return script.scenes
    .map((scene, index) =>
      [
        `## ${scene.id}`,
        "",
        `Picture: ${scene.picture}`,
        // Nothing narrated (D-67): no voiceover line; spoken lines instead,
        // in the order they are spoken (D-78).
        ...spokenIn(script, index).map((said) =>
          said.kind === "narration"
            ? `\nVoiceover: ${said.line}`
            : `\nLine: ${said.entry.speaker}: "${said.entry.line}"`,
        ),
        ...(scene.on_screen ? ["", `On screen: ${scene.on_screen}`] : []),
        "",
        `Timing: ${scene.timing_seconds} s`,
      ].join("\n"),
    )
    .join("\n\n");
}

/** The tree digest of the evidence a rewrite's script is read from, as readRewriteScript picks it. */
function rewriteTreeDigest(project: Project, storyId: string, record: RewriteRecord): string {
  return rewriteRunOf(project, storyId, record).tree_sha256 ?? "";
}

const ACCEPT_TEMPLATE = (storyId: string): string =>
  `bungo accept --story ${storyId} --variant <id> | --text-file <path> | --rewrite <rewrite id> ${RELAY_HINT}`;

/**
 * `bungo accept`: the person takes a piece as final: one variant of the
 * latest round, their own text from a file (what they wrote or settled
 * themself), or a rewrite's script (D-58). It is their decision, typed at a
 * terminal or relayed word for word, at any round. The piece is named by its
 * flag, never read out of their words. It publishes nothing.
 */
export async function cmdAccept(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: AcceptOptions,
): Promise<CommandResult> {
  const accepted = await acceptPiece(deps, projectDir, storyId, options);
  const record = accepted.data["acceptance"] as AcceptanceRecord;
  const after = await convergeAfterAccept(
    deps,
    openProject(projectDir ?? deps.cwd),
    storyId,
    record.id,
  );
  return {
    ...accepted,
    data: { ...accepted.data, principles_convergence: after.data },
    text: [...accepted.text, ...after.lines],
  };
}

/** Record the acceptance itself; what follows it is `cmdAccept`'s. */
async function acceptPiece(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: AcceptOptions,
): Promise<CommandResult> {
  const project = openProject(projectDir ?? deps.cwd);
  const named = [
    ...(options.variant !== undefined ? ["--variant"] : []),
    ...(options.textFile !== undefined ? ["--text-file"] : []),
    ...(options.rewrite !== undefined ? ["--rewrite"] : []),
  ];
  if (named.length > 1)
    throw configError(
      "accept_one_piece",
      `An acceptance names one piece: a variant (--variant), the person's own text (--text-file) or a rewrite (--rewrite). ${named.join(" and ")} were given. Nothing was recorded.`,
    );
  const relay = relayed(deps, options, "Accepting a piece", ACCEPT_TEMPLATE(storyId));
  if (!relay) requirePerson(deps.human, deps.env, "Accepting a piece", ACCEPT_TEMPLATE(storyId));
  const story = loadStory(project, storyId);
  if (options.textFile !== undefined)
    return acceptOwnText(deps, project, story, options.textFile, relay);
  if (options.rewrite !== undefined)
    return acceptRewrite(deps, project, story, options.rewrite, relay);
  const cap = reviewLoopCap(loadLayers(project, story))?.max_rounds ?? null;
  const loop = draftState(story, cap);
  const latest = loop.latest;
  if (!latest) {
    throw notReady(
      "no_draft",
      `Nothing has been drafted for story "${storyId}" yet. Write a round first: bungo draft --story ${storyId}. Or, when the person wrote the piece themself: bungo accept --story ${storyId} --text-file <path> ${RELAY_HINT}`,
    );
  }
  const content = readRound(project, latest, story);
  const ids = content.variants.map((v) => v.id);
  let chosen = options.variant !== undefined ? parseVariant(options.variant, ids) : null;
  if (options.variant !== undefined && chosen === null)
    throw configError(
      "unknown_variant",
      `Round ${latest.round} has no variant "${options.variant}". Variants: ${ids.join(", ")}.`,
    );
  const notes = replayNotes(story, latest, storyId);
  let verbatim: string;
  let source: PersonSource = HUMAN_SOURCE;
  if (relay) {
    // Which piece the person takes is theirs to say; it is not read out of their words.
    if (chosen === null)
      throw configError(
        "variant_required",
        `Say which piece the person accepted: --variant <id> (round ${latest.round} has ${ids.join(", ")}), --text-file <path> for their own text, or --rewrite <rewrite id>. Nothing was recorded.`,
      );
    verbatim = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
    heading(
      deps.human,
      `Accept a draft. Story ${storyId}, round ${latest.round}${cap !== null ? ` of ${cap}` : ""}`,
      ["Accepting is your decision and it is recorded as yours. It publishes nothing."],
    );
    // The person is told when what they are about to accept was written from a
    // replay nobody confirmed, or from one they have since said is not theirs.
    for (const line of notes) deps.human.say(`Note: ${line}`);
    if (chosen === null) {
      for (const [i, variant] of content.variants.entries())
        deps.human.say(`  ${i + 1}. ${variant.id}: ${variant.approach}`);
      const answer = await deps.human.ask(
        "Which variant do you accept? Type its id or its number.",
      );
      chosen = parseVariant(answer, ids);
      if (chosen === null)
        throw notReady(
          "variant_unclear",
          `"${answer}" is not one of the variants (${ids.join(", ")}). Nothing was recorded.`,
        );
    }
    const shown = content.variants.find((v) => v.id === chosen) as Variant;
    deps.human.say(`── Variant ${shown.id}: ${shown.approach} ──`);
    deps.human.say(shown.text.trimEnd());
    deps.human.say("");
    verbatim = await deps.human.ask(
      "Anything you want to say about it? Your words are kept as typed. Press Enter to skip.",
    );
    await confirm(
      deps.human,
      [
        `you accept variant ${shown.id} of round ${latest.round} as the copy of story ${storyId}`,
        ...(verbatim.trim() !== "" ? [`your words: "${brief(verbatim, 200)}"`] : []),
      ],
      "acceptance_declined",
    );
  }
  const variant = content.variants.find((v) => v.id === chosen) as Variant;
  const at = deps.now().toISOString();
  const output = acceptedRel(storyId, "copy.md");
  const record: AcceptanceRecord = {
    type: "acceptance",
    id: `acceptance-r${latest.round}-${deps.randomHex(8)}`,
    stage: "copy",
    draft: latest.id,
    round: latest.round,
    variant: variant.id,
    piece: { kind: "variant" },
    verbatim,
    bound_sha256: latest.runs.find((r) => r.step === "write")?.tree_sha256 ?? "",
    output,
    source,
    recorded_at: at,
  };
  // The ledger first: the file only ever holds a variant the ledger records as accepted.
  const next = appendRecords(project, storyId, story.revision, [record]);
  writeFileAtomic(path.join(project.root, ...output.split("/")), `${variant.text.trimEnd()}\n`);
  dropAcceptedScript(project, storyId);
  return {
    exit: 0,
    data: { story: storyId, acceptance: record, revision: next.revision, output },
    text: [
      // Relayed: there was no terminal to say this at, so it is said here for the agent to pass on.
      ...(relay ? notes.map((line) => `Note for the person: ${line}`) : []),
      ...recorded(
        [
          relay
            ? `the person accepted variant ${variant.id} of round ${latest.round} of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"`
            : `you accepted variant ${variant.id} of round ${latest.round} of story ${storyId} (${record.id}, revision ${next.revision})`,
          `the accepted text is in ${output}`,
        ],
        [
          "publishing is yours to do; bungo publishes nothing.",
          `to reopen the piece, say what should change: bungo feel --story ${storyId}`,
        ],
      ),
    ],
  };
}

/** Where the host keeps what a person accepted, relative to the project root. */
function acceptedRel(storyId: string, name: string): string {
  return `${ROADMAP_DIR}/stories/${storyId}/accepted/${name}`;
}

/** The person's words about an acceptance at a terminal, after they were shown the piece, and their confirmation. */
async function acceptAtTerminal(
  deps: Deps,
  title: string,
  shownText: string,
  what: string,
): Promise<string> {
  heading(deps.human, title, [
    "Accepting is your decision and it is recorded as yours. It publishes nothing.",
  ]);
  deps.human.say(shownText.trimEnd());
  deps.human.say("");
  const verbatim = await deps.human.ask(
    "Anything you want to say about it? Your words are kept as typed. Press Enter to skip.",
  );
  await confirm(
    deps.human,
    [what, ...(verbatim.trim() !== "" ? [`your words: "${brief(verbatim, 200)}"`] : [])],
    "acceptance_declined",
  );
  return verbatim;
}

/**
 * `bungo accept --text-file`: the person's own text is the piece (D-58).
 * It is named by its file and recorded as theirs, not as a variant: the
 * host copies it, keeps its digest, and writes it to accepted/copy.md. It
 * is bound to the latest round when there is one, and settles the draft
 * loop there like a variant.
 */
async function acceptOwnText(
  deps: Deps,
  project: Project,
  story: Story,
  given: string,
  relay: { from: string; words: string } | null,
): Promise<CommandResult> {
  const storyId = story.id;
  const own = readOwnText(deps, given);
  const latest = story.records.filter((r): r is DraftRecord => r.type === "draft").at(-1) ?? null;
  const shown = shownPath(project, path.resolve(deps.cwd, given));
  const verbatim = relay
    ? relay.words
    : await acceptAtTerminal(
        deps,
        `Accept your own text. Story ${storyId}${latest ? `, after round ${latest.round}` : ""}`,
        own.text,
        `you accept your own text in ${shown} (sha256 ${own.sha256.slice(0, 12)}) as the copy of story ${storyId}`,
      );
  const source: PersonSource = relay ? relayedSource(relay.from, relay.words) : HUMAN_SOURCE;
  const copy = acceptedRel(storyId, `own-text-${own.sha256.slice(0, 12)}.md`);
  const output = acceptedRel(storyId, "copy.md");
  const record: AcceptanceRecord = {
    type: "acceptance",
    id: `acceptance-own-${deps.randomHex(8)}`,
    stage: "copy",
    draft: latest?.id ?? "",
    round: latest?.round ?? 0,
    variant: "",
    piece: { kind: "own-text", sha256: own.sha256, bytes: own.bytes, from: shown, copy },
    verbatim,
    bound_sha256: own.sha256,
    output,
    source,
    recorded_at: deps.now().toISOString(),
  };
  // The host's copy first, checked, so the ledger never names a copy that is not there.
  const copyFile = path.join(project.root, ...copy.split("/"));
  writeFileAtomic(copyFile, own.text);
  if (hashFile(copyFile) !== own.sha256) {
    fs.rmSync(copyFile, { force: true });
    throw conflict("text_changed", `"${given}" changed while it was copied. Nothing was recorded.`);
  }
  const next = appendRecords(project, storyId, story.revision, [record]);
  writeFileAtomic(path.join(project.root, ...output.split("/")), `${own.text.trimEnd()}\n`);
  dropAcceptedScript(project, storyId);
  return {
    exit: 0,
    data: { story: storyId, acceptance: record, revision: next.revision, output },
    text: recorded(
      [
        relay
          ? `the person accepted their own text from ${shown} as the copy of story ${storyId} (${record.id}, sha256 ${own.sha256.slice(0, 12)}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"`
          : `you accepted your own text from ${shown} as the copy of story ${storyId} (${record.id}, sha256 ${own.sha256.slice(0, 12)}, revision ${next.revision})`,
        `the accepted text is in ${output}; the host's copy is ${copy}`,
      ],
      [
        "publishing is yours to do; bungo publishes nothing.",
        `to turn it into a script: bungo rewrite --story ${storyId} --style <word>`,
      ],
    ),
  };
}

/**
 * `bungo accept --rewrite`: a rewrite's script is the piece (D-58). The
 * script is read from the host's own evidence, checked against its digest,
 * and written to accepted/copy.md (as text) and accepted/script.json. The
 * record is of the script stage: it does not move the draft loop.
 */
async function acceptRewrite(
  deps: Deps,
  project: Project,
  story: Story,
  rewriteId: string,
  relay: { from: string; words: string } | null,
): Promise<CommandResult> {
  const storyId = story.id;
  const rewrite = story.records.find(
    (r): r is RewriteRecord => r.type === "rewrite" && r.id === rewriteId,
  );
  if (!rewrite) {
    const known = story.records.filter((r) => r.type === "rewrite").map((r) => r.id);
    throw notReady(
      "rewrite_missing",
      `Story "${storyId}" has no rewrite "${rewriteId}".${known.length > 0 ? ` Its rewrites: ${known.join(", ")}.` : ""} Nothing was recorded.`,
    );
  }
  const { script } = readRewriteScript(project, storyId, rewrite);
  const text = scriptMarkdown(script);
  const verbatim = relay
    ? relay.words
    : await acceptAtTerminal(
        deps,
        `Accept a rewrite. Story ${storyId}, rewrite ${rewrite.id} (${rewrite.style})`,
        text,
        `you accept rewrite ${rewrite.id} as the piece of story ${storyId}`,
      );
  const source: PersonSource = relay ? relayedSource(relay.from, relay.words) : HUMAN_SOURCE;
  const output = acceptedRel(storyId, "copy.md");
  const scriptOutput = acceptedRel(storyId, "script.json");
  const tree = rewriteTreeDigest(project, storyId, rewrite);
  const record: AcceptanceRecord = {
    type: "acceptance",
    id: `acceptance-rw-${deps.randomHex(8)}`,
    stage: "script",
    draft: rewrite.base.draft,
    round: 0,
    variant: "",
    piece: {
      kind: "rewrite",
      rewrite: rewrite.id,
      script_sha256: digestJson(script),
      tree_sha256: tree,
    },
    verbatim,
    bound_sha256: tree,
    output,
    source,
    recorded_at: deps.now().toISOString(),
  };
  const next = appendRecords(project, storyId, story.revision, [record]);
  writeFileAtomic(path.join(project.root, ...output.split("/")), `${text.trimEnd()}\n`);
  writeJson(path.join(project.root, ...scriptOutput.split("/")), script);
  return {
    exit: 0,
    data: {
      story: storyId,
      acceptance: record,
      revision: next.revision,
      output,
      script_output: scriptOutput,
    },
    text: recorded(
      [
        relay
          ? `the person accepted rewrite ${rewrite.id} as the piece of story ${storyId} (${record.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(verbatim, 200)}"`
          : `you accepted rewrite ${rewrite.id} as the piece of story ${storyId} (${record.id}, revision ${next.revision})`,
        `the script is in ${output} (as text) and ${scriptOutput}`,
      ],
      [
        "publishing is yours to do; bungo publishes nothing.",
        `for production: bungo production handoff --story ${storyId} --rewrite ${rewrite.id} --design-tokens-sha256 <sha256> --producer "<who or what>"`,
      ],
    ),
  };
}

// ---------------------------------------------------------------------------
// direction: an instruction, or what an agent decided for the person (D-58)
// ---------------------------------------------------------------------------

export interface DirectionOptions extends RelayOptions {
  /** "person", or the name of the agent that decided it. */
  decidedBy?: string;
  /** The direction in the agent's own words, when an agent decided it. */
  text?: string;
  /** A file that holds the agent's direction, for one that does not fit a flag. */
  textFile?: string;
  /**
   * The person asks for the rule itself to change, not only this piece
   * (D-59): only with `--decided-by person`, and relayed only together with
   * their own words that ask for it.
   */
  houseRule?: boolean;
}

const PERSON_DECIDER = "person";
const MAX_AGENT_NAME = 80;

const DIRECTION_TEMPLATE = (storyId: string): string =>
  `bungo direction --story ${storyId} --decided-by person ${RELAY_HINT}   or   bungo direction --story ${storyId} --decided-by <agent name> --text "<the direction>" [${RELAY_HINT}]`;

/**
 * `bungo direction`: a direction for the piece that is not a reaction to a
 * round (D-58). Feel holds only how the person says a round reads, in their
 * words; an instruction they gave, or a decision an agent made because they
 * left it to the agent, goes here. It is recorded where a direction note has
 * always been, as material of kind `direction` that later rounds and
 * rewrites are given, with who decided it:
 *   --decided-by person     their instruction, which is their words exactly,
 *                           typed or relayed with --relayed-from/--verbatim
 *   --decided-by <agent>    the agent's direction in its own words (--text or
 *                           --text-file); a relay, when given, carries the
 *                           words in which the person left it to the agent
 * An agent's direction is never recorded as the person's words: reframe
 * refuses it, and every packet says who decided it.
 */
export async function cmdDirection(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: DirectionOptions,
): Promise<CommandResult> {
  requireHost(deps.env, "Recording a direction");
  const project = openProject(projectDir ?? deps.cwd);
  const decidedBy = options.decidedBy?.trim() ?? "";
  if (decidedBy === "")
    throw configError(
      "decided_by_required",
      `Say who decided the direction: --decided-by person when it is the person's own instruction, or --decided-by <agent name> when an agent decided it. ${DIRECTION_TEMPLATE(storyId)}. Nothing was recorded.`,
    );
  // "person" in any case is the person; a name that only spells the person
  // otherwise ("the person", "the-person") is refused, never taken for an
  // agent's name (D-58).
  const byPerson = decidedBy.toLowerCase() === PERSON_DECIDER;
  const spellsPerson = /^(the)?person$/.test(decidedBy.toLowerCase().replace(/[^a-z]/g, ""));
  if (!byPerson && (spellsPerson || decidedBy.length > MAX_AGENT_NAME || /[\r\n]/.test(decidedBy)))
    throw configError(
      "invalid_decided_by",
      spellsPerson
        ? `"${decidedBy}" names the person, not an agent. For the person's own instruction write --decided-by person; for a direction an agent decided, write that agent's name. Nothing was recorded.`
        : `--decided-by takes "person" or an agent's name on one line, at most ${MAX_AGENT_NAME} characters. Nothing was recorded.`,
    );
  if (options.text !== undefined && options.textFile !== undefined)
    throw configError(
      "direction_one_text",
      "Give the direction once: as --text, or in a file with --text-file. Nothing was recorded.",
    );
  const given = options.text !== undefined || options.textFile !== undefined;
  if (byPerson && given)
    throw configError(
      "direction_person_takes_words",
      `A direction the person gave is their own words: relay them exactly with --relayed-from "<where>" --verbatim "<their exact words>", never a summary, and no --text. If you decided it yourself, say so: --decided-by <your name> --text "<the direction>". Nothing was recorded.`,
    );
  if (!byPerson && !given)
    throw configError(
      "direction_text_required",
      `A direction an agent decided needs its text: --text "<the direction>" or --text-file <path>. ${DIRECTION_TEMPLATE(storyId)}. Nothing was recorded.`,
    );
  if (options.houseRule === true && !byPerson)
    throw configError(
      "house_rule_person_only",
      "--house-rule marks the person's own request for the rule itself to change. It is taken only with --decided-by person and their own words; an agent's direction never marks one. Nothing was recorded.",
    );
  const relay = relayed(deps, options, "Recording a direction", DIRECTION_TEMPLATE(storyId));
  const story = loadStory(project, storyId);
  let text: string;
  let decider: DirectionDecider;
  let from: string;
  if (byPerson) {
    let source: PersonSource;
    if (relay) {
      text = relay.words;
      source = relayedSource(relay.from, relay.words);
    } else {
      requirePerson(deps.human, deps.env, "Recording a direction", DIRECTION_TEMPLATE(storyId));
      heading(deps.human, `A direction for story ${storyId}`, [
        "This is an instruction for the piece, not how a round reads. Your words are kept as typed.",
      ]);
      text = await deps.human.ask("What is your direction for the piece?");
      if (text.trim() === "")
        throw notReady("direction_empty", "No direction was given. Nothing was recorded.");
      await confirm(
        deps.human,
        [
          `your direction for story ${storyId}: "${brief(text, 200)}"`,
          ...(options.houseRule === true
            ? ["marked as a house rule: you ask for the rule itself to change, not only this piece"]
            : []),
        ],
        "direction_declined",
      );
      source = HUMAN_SOURCE;
    }
    decider = { by: "person", source };
    from = "bungo direction (the person)";
  } else {
    if (options.textFile !== undefined) {
      text = readOwnText(deps, options.textFile, "direction").text;
      from = shownPath(project, path.resolve(deps.cwd, options.textFile));
    } else {
      text = options.text as string;
      from = `bungo direction (${decidedBy})`;
    }
    if (text.trim() === "")
      throw configError("text_empty", "The direction holds no text. Nothing was recorded.");
    decider = {
      by: "agent",
      agent: decidedBy,
      ...(relay
        ? { delegation: { words: relay.words, source: relayedSource(relay.from, relay.words) } }
        : {}),
    };
  }
  const digest = sha256(text);
  // The same direction by the same decider is nothing new. The same text by
  // another decider is: the person giving an agent's wording as their own
  // instruction is recorded as theirs, beside the agent's (D-58).
  // An agent's direction given now with the person's delegating words is
  // new beside one recorded without them, or with other words: the
  // delegation is never dropped as "nothing new".
  const sameDecider = (other: DirectionDecider | undefined): boolean =>
    other !== undefined &&
    (decider.by === "person"
      ? other.by === "person"
      : other.by === "agent" &&
        other.agent === decider.agent &&
        (decider.delegation === undefined || other.delegation?.words === decider.delegation.words));
  const already = (story.material ?? []).find(
    (m) => m.kind === DIRECTION_KIND && m.sha256 === digest && sameDecider(m.decided_by),
  );
  const houseRule =
    options.houseRule === true && decider.by === "person"
      ? { marked_at: deps.now().toISOString(), source: decider.source }
      : undefined;
  const offerAfter = (current: Story): string[] =>
    decider.by === "person" ? convergenceLines(project, loadLayers(project, current), current) : [];
  if (already && houseRule !== undefined && already.house_rule === undefined) {
    // Given again with the mark: the mark is added to the direction on record (D-59).
    const marked = updateStory(project, storyId, story.revision, (current) => ({
      ...current,
      material: (current.material ?? []).map((m) =>
        m.name === already.name ? { ...m, house_rule: houseRule } : m,
      ),
    }));
    const entry = (marked.material ?? []).find((m) => m.name === already.name) as StoryMaterial;
    return {
      exit: 0,
      data: {
        story: storyId,
        revision: marked.revision,
        direction: entry,
        added: false,
        house_rule_marked: true,
      },
      text: [
        ...recorded(
          [
            `the house-rule mark on the person's direction ${already.name} for story ${storyId}, ${sourceText(houseRule.source)}: they ask for the rule itself to change, not only this piece (revision ${marked.revision})`,
          ],
          [`bungo next --story ${storyId}`],
        ),
        ...offerAfter(marked),
      ],
    };
  }
  if (already)
    return {
      exit: 0,
      data: { story: storyId, revision: story.revision, direction: already, added: false },
      text: [
        `Nothing new: this direction is already on record for story ${storyId} as ${already.name}${already.house_rule !== undefined ? ", marked as a house rule" : ""}.`,
      ],
    };
  const name = uniqueName(
    `direction-${digest.slice(0, 12)}.md`,
    new Set((story.material ?? []).map((m) => m.name)),
  );
  const rel = `${materialRel(storyId)}/${name}`;
  const file = path.join(project.root, ...rel.split("/"));
  ensureDir(path.dirname(file));
  writeFileAtomic(file, text);
  const entry: StoryMaterial = {
    name,
    kind: DIRECTION_KIND,
    sha256: digest,
    bytes: Buffer.byteLength(text),
    path: rel,
    from,
    added_at: deps.now().toISOString(),
    decided_by: decider,
    ...(houseRule !== undefined ? { house_rule: houseRule } : {}),
  };
  const next = updateStory(project, storyId, story.revision, (current) => ({
    ...current,
    material: [...(current.material ?? []), entry],
  }));
  const who =
    decider.by === "person"
      ? relay
        ? `the person's direction, ${sourceText(decider.source)}`
        : "your direction"
      : decider.delegation
        ? `a direction decided by ${decider.agent}, which the person left to it, ${sourceText(decider.delegation.source)}: "${brief(decider.delegation.words, 200)}"`
        : `a direction decided by ${decider.agent} (no words of the person's left it to the agent)`;
  return {
    exit: 0,
    data: { story: storyId, revision: next.revision, direction: entry, added: true },
    text: [
      ...recorded(
        [
          `${who} for story ${storyId}, as material ${name} (kind ${DIRECTION_KIND}, sha256 ${digest.slice(0, 12)}, revision ${next.revision})`,
          `"${brief(text, 200)}"`,
        ],
        [
          "later rounds and rewrites are given it, with who decided it; it is not a reaction and moves no draft loop.",
          `bungo next --story ${storyId}`,
        ],
      ),
      ...(houseRule !== undefined
        ? [
            "Marked as a house rule: the person asks for the rule itself to change, not only this piece.",
          ]
        : []),
      ...offerAfter(next),
    ],
  };
}

// ---------------------------------------------------------------------------
// story limits: the round cap and the agent timeouts of one story (D-60)
// ---------------------------------------------------------------------------

export interface StoryLimitsOptions extends RelayOptions {
  /** "person", or the name of the agent the person left it to. */
  decidedBy?: string;
  /** review_loop.max_rounds for this story. */
  maxRounds?: number;
  /** timeouts.start_seconds for this story. */
  startTimeout?: number;
  /** timeouts.wait_seconds for this story. */
  waitTimeout?: number;
}

const LIMITS_TEMPLATE = (storyId: string): string =>
  `bungo story limits --story ${storyId} [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by person ${RELAY_HINT}   or   --decided-by <agent name> ${RELAY_HINT} (the person's words that left it to the agent)`;

/** The command that raises a story's round cap to `rounds`, as an error or a closing line names it. */
export function raiseCapCommand(storyId: string, rounds: number): string {
  return `bungo story limits --story ${storyId} --max-rounds ${rounds} --decided-by person ${RELAY_HINT}`;
}

/**
 * `bungo story limits`: the round cap (`review_loop.max_rounds`) and the
 * agent timeouts (`timeouts.start_seconds`, `timeouts.wait_seconds`) of one
 * story, written into its own rules layer,
 * `story-rules/layers/story/<id>.json`. The file is made when it is missing;
 * every other key in it stays as it was. Who decided is recorded on the
 * story's ledger the way a direction records it (D-58): the person, typed or
 * relayed word for word, or an agent, and an agent only with the person's
 * words that left it to the agent: the command writes the rules dir and
 * spends rounds, and an agent's own say-so is not enough for that (D-60).
 */
export async function cmdStoryLimits(
  deps: Deps,
  projectDir: string | undefined,
  storyId: string,
  options: StoryLimitsOptions,
): Promise<CommandResult> {
  requireHost(deps.env, "Setting a story's limits");
  const project = openProject(projectDir ?? deps.cwd);
  const set: LimitsRecord["set"] = {
    ...(options.maxRounds !== undefined ? { max_rounds: options.maxRounds } : {}),
    ...(options.startTimeout !== undefined ? { start_seconds: options.startTimeout } : {}),
    ...(options.waitTimeout !== undefined ? { wait_seconds: options.waitTimeout } : {}),
  };
  if (Object.keys(set).length === 0)
    throw configError(
      "limits_required",
      `Say what to set: --max-rounds <n>, --start-timeout <seconds>, --wait-timeout <seconds>, one or more. ${LIMITS_TEMPLATE(storyId)}. Nothing was written.`,
    );
  for (const [key, value] of Object.entries(set))
    if (!Number.isInteger(value) || value < 1)
      throw configError(
        "invalid_limit",
        `${key} must be a whole number of at least 1. Nothing was written.`,
      );
  const decidedBy = options.decidedBy?.trim() ?? "";
  if (decidedBy === "")
    throw configError(
      "decided_by_required",
      `Say who decided: --decided-by person when the person said so, or --decided-by <agent name> when they left it to an agent. ${LIMITS_TEMPLATE(storyId)}. Nothing was written.`,
    );
  const byPerson = decidedBy.toLowerCase() === PERSON_DECIDER;
  const spellsPerson = /^(the)?person$/.test(decidedBy.toLowerCase().replace(/[^a-z]/g, ""));
  if (!byPerson && (spellsPerson || decidedBy.length > MAX_AGENT_NAME || /[\r\n]/.test(decidedBy)))
    throw configError(
      "invalid_decided_by",
      spellsPerson
        ? `"${decidedBy}" names the person, not an agent. When the person said so, write --decided-by person. Nothing was written.`
        : `--decided-by takes "person" or an agent's name on one line, at most ${MAX_AGENT_NAME} characters. Nothing was written.`,
    );
  const relay = relayed(deps, options, "Setting a story's limits", LIMITS_TEMPLATE(storyId));
  if (!byPerson && !relay)
    throw configError(
      "limits_need_delegation",
      `An agent sets a story's limits only when the person left it to the agent: pass on the words in which they did, exactly, with --relayed-from "<where>" --verbatim "<their exact words>". When the person said what to set, write --decided-by person with their words. ${LIMITS_TEMPLATE(storyId)}. Nothing was written.`,
    );
  const planned = planLimits(project, storyId, set);
  if (planned.same)
    return {
      exit: 0,
      data: {
        story: storyId,
        revision: planned.story.revision,
        layer: planned.rel,
        set,
        added: false,
      },
      text: [`Nothing new: ${planned.rel} already sets ${limitsText(set)}. Nothing was written.`],
    };
  let decider: DirectionDecider;
  let words: string | null = null;
  if (byPerson) {
    if (relay) {
      decider = { by: "person", source: relayedSource(relay.from, relay.words) };
      words = relay.words;
    } else {
      requirePerson(deps.human, deps.env, "Setting a story's limits", LIMITS_TEMPLATE(storyId));
      heading(deps.human, `Limits for story ${storyId}`, [
        `They are written into ${planned.rel}; everything else in it stays.`,
      ]);
      await confirm(deps.human, [`${limitsText(set)} for story ${storyId}`], "limits_declined");
      decider = { by: "person", source: HUMAN_SOURCE };
    }
  } else {
    const delegation = relay as { from: string; words: string };
    decider = {
      by: "agent",
      agent: decidedBy,
      delegation: {
        words: delegation.words,
        source: relayedSource(delegation.from, delegation.words),
      },
    };
  }
  // Read again: the person may have taken a while to confirm, and the
  // story or its layer may have moved meanwhile. What is written is what
  // is there now, with these limits set.
  const plan = planLimits(project, storyId, set);
  if (plan.same)
    return {
      exit: 0,
      data: { story: storyId, revision: plan.story.revision, layer: plan.rel, set, added: false },
      text: [`Nothing new: ${plan.rel} already sets ${limitsText(set)}. Nothing was written.`],
    };
  const { before, rel, text } = plan;
  const record: LimitsRecord = {
    type: "limits",
    id: `limits-${deps.randomHex(8)}`,
    set,
    before,
    layer: rel,
    layer_sha256: sha256(text),
    decided_by: decider,
    words,
    revision: plan.story.revision + 1,
    recorded_at: deps.now().toISOString(),
  };
  // Who decided goes on the ledger first; the layer is written only once it
  // is there, so a cap is never in force without the record of who set it.
  const next = updateStory(project, storyId, plan.story.revision, (now) => ({
    ...now,
    records: [...now.records, record],
  }));
  ensureDir(path.dirname(plan.file));
  writeFileAtomic(plan.file, text);
  const who =
    decider.by === "person"
      ? relay
        ? `as the person said, ${sourceText(decider.source)}: "${brief(words ?? "", 200)}"`
        : "as you decided"
      : `decided by ${decider.agent}, which the person left it to${decider.delegation ? `, ${sourceText(decider.delegation.source)}: "${brief(decider.delegation.words, 200)}"` : ""}`;
  const loop = draftState(next, reviewLoopCap(loadLayers(project, next))?.max_rounds ?? null);
  return {
    exit: 0,
    data: {
      story: storyId,
      revision: next.revision,
      layer: rel,
      set,
      before,
      record,
      added: true,
      draft: { rounds: loop.rounds.length, next: loop.next },
    },
    text: recorded(
      [
        `${limitsText(set)} for story ${storyId} in ${rel} (${record.id}, revision ${next.revision}), ${who}`,
        `before: round cap ${before.max_rounds ?? "none"}, start timeout ${secondsText(before.start_seconds)}, wait ${secondsText(before.wait_seconds)}`,
      ],
      [loop.next === "draft" ? `bungo draft --story ${storyId}` : `bungo next --story ${storyId}`],
    ),
  };
}

/**
 * The story's own layer with these limits set, read from disk now: the
 * file, its text, what was in force before, and whether it already says so.
 * Refuses a layer that would not be one bungo reads; writes nothing.
 */
function planLimits(
  project: Project,
  storyId: string,
  set: LimitsRecord["set"],
): {
  story: Story;
  rel: string;
  file: string;
  text: string;
  before: LimitsRecord["before"];
  same: boolean;
} {
  const story = loadStory(project, storyId);
  const layers = loadLayers(project, story);
  const rel = [RULES_DIR, "layers", "story", `${story.id}.json`].join("/");
  const file = path.join(project.root, ...rel.split("/"));
  const current = exists(file) ? readJson(file) : null;
  if (current !== null && (typeof current !== "object" || Array.isArray(current)))
    throw configError(
      "invalid_layer",
      `${rel} is not a JSON object. Fix it by hand first; nothing was written.`,
    );
  const raw: Record<string, unknown> =
    current !== null
      ? { ...(current as Record<string, unknown>) }
      : { schema: "bungo-layer/v1", layer: "story", id: story.id };
  if (set.max_rounds !== undefined) raw["review_loop"] = { max_rounds: set.max_rounds };
  if (set.start_seconds !== undefined || set.wait_seconds !== undefined) {
    const was = raw["timeouts"];
    raw["timeouts"] = {
      ...(was !== null && typeof was === "object" && !Array.isArray(was) ? was : {}),
      ...(set.start_seconds !== undefined ? { start_seconds: set.start_seconds } : {}),
      ...(set.wait_seconds !== undefined ? { wait_seconds: set.wait_seconds } : {}),
    };
  }
  // The result has to be a layer bungo reads, before anything is written.
  const parsed = parseLayer(raw, rel);
  if (parsed.layer !== "story")
    throw configError(
      "invalid_layer",
      `${rel}: layer is "${parsed.layer}", expected "story" for this location. Nothing was written.`,
    );
  const capBefore = reviewLoopCap(layers);
  const watchBefore = watchOptions(project, layers);
  const before: LimitsRecord["before"] = {
    max_rounds: capBefore?.max_rounds ?? null,
    start_seconds: Math.round(watchBefore.startTimeoutMs / 1000),
    wait_seconds: Math.round(watchBefore.waitTimeoutMs / 1000),
    from: {
      max_rounds: capBefore ? `${capBefore.from.layer}:${capBefore.from.layer_id}` : null,
      start: watchBefore.from.start,
      wait: watchBefore.from.wait,
    },
  };
  const text = `${JSON.stringify(raw, null, 2)}\n`;
  const same = current !== null && `${JSON.stringify(current, null, 2)}\n` === text;
  return { story, rel, file, text, before, same };
}

/** What `story limits` sets, in words. */
function limitsText(set: LimitsRecord["set"]): string {
  return [
    ...(set.max_rounds !== undefined ? [`round cap ${set.max_rounds}`] : []),
    ...(set.start_seconds !== undefined ? [`start timeout ${secondsText(set.start_seconds)}`] : []),
    ...(set.wait_seconds !== undefined ? [`wait ${secondsText(set.wait_seconds)}`] : []),
  ].join(", ");
}

export interface WorkflowOptions extends RelayOptions {
  /** The series whose process it is; without it, the project's. */
  series?: string;
  /** For show: the piece to look at; for edit: the one piece a skip or restore is for. */
  story?: string;
  skip?: string;
  restore?: string;
  add?: string;
  after?: string;
  before?: string;
}

export const WORKFLOW_ACTIONS = ["derive", "show", "edit"] as const;

/** A series named by --series: one the rules have a layer for, as a story that names it needs. */
function workflowSeries(project: Project, id: string): WorkflowScope {
  const rel = `${RULES_DIR}/layers/series/${checkId("series", id)}.json`;
  if (!exists(path.join(project.root, ...rel.split("/"))))
    throw configError(
      "unknown_series",
      `No series "${id}": ${rel} does not exist. --series names the series a story names (its rules layer), not a series bible. Nothing was read or recorded.`,
    );
  return { kind: "series", id };
}

/**
 * The workflow record `next` reads for a story (D-63): its series' record
 * when one was derived, else the project's; null when neither was. `hint`
 * is the scope a derive for this story would write.
 */
function workflowOfStory(
  project: Project,
  story: Story,
): { record: WorkflowRecord | null; hint: WorkflowScope } {
  const hint: WorkflowScope =
    story.series !== undefined ? { kind: "series", id: story.series } : { kind: "project" };
  if (story.series !== undefined) {
    const own = loadWorkflow(project, hint);
    if (own) return { record: own, hint };
  }
  return { record: loadWorkflow(project, { kind: "project" }), hint };
}

/** Write a workflow record, if nobody wrote it since it was read. */
function writeWorkflow(project: Project, record: WorkflowRecord, readAt: number): void {
  const now = loadWorkflow(project, record.scope)?.revision ?? 0;
  if (now !== readAt)
    throw conflict(
      "revision_conflict",
      `The workflow of ${scopeText(record.scope)} is at revision ${now}, expected ${readAt}. Run the command again.`,
    );
  writeJson(path.join(project.root, ...workflowRel(record.scope).split("/")), record);
}

/** The process as numbered lines, with the person's edits under it. */
function workflowLines(record: WorkflowRecord): string[] {
  const total = record.derived.pieces.length;
  const lines = [
    `Process of ${scopeText(record.scope)}, derived ${record.derived.derived_at} from ${total} piece${total === 1 ? "" : "s"}${total > 0 ? ` (${record.derived.pieces.map((p) => p.story).join(", ")})` : ""}; revision ${record.revision}, in ${workflowRel(record.scope)}:`,
    ...(record.process.length > 0
      ? record.process.map((stage, i) => `  ${i + 1}. ${stageLine(stage, total)}`)
      : ["  no stage yet: no piece of it has an accepted copy, a rewrite or a production record"]),
  ];
  if (record.edits.length > 0) {
    lines.push("The person's edits, oldest first (kept by every derive):");
    const taken = legacyNames(record.edits);
    for (const edit of record.edits) {
      // As the edit reads now (D-71, D-73): a pre-0.23.0 edit names the person's step by its id.
      const c = recordedChange(edit.change, taken);
      const what =
        c.op === "add"
          ? `add ${c.stage} ${c.after !== undefined ? `after ${c.after}` : `before ${c.before ?? ""}`}`
          : `${c.op} ${c.stage}${c.story !== undefined ? ` for ${c.story}` : ""}`;
      lines.push(
        `  ${edit.id}  ${what}${record.dormant_edits.includes(edit.id) ? "  (dormant: the stage is not in the process now)" : ""}  ${sourceText(edit.source)}: "${edit.words}"`,
      );
    }
  }
  return lines;
}

/**
 * `bungo workflow derive|show|edit` (D-63): the process a series' pieces,
 * or the project's, went through, derived from the ledger, and the
 * person's edits to it in their own words. It is a recommendation for
 * `bungo next` and never blocks anything.
 */
export async function cmdWorkflow(
  deps: Deps,
  projectDir: string | undefined,
  action: string,
  options: WorkflowOptions,
): Promise<CommandResult> {
  if (!(WORKFLOW_ACTIONS as readonly string[]).includes(action))
    throw configError(
      "unknown_workflow_action",
      `workflow takes an action (${WORKFLOW_ACTIONS.join(", ")}); "${action}" is not one. See bungo workflow --help.`,
    );
  const project = openProject(projectDir ?? deps.cwd);
  const story = options.story !== undefined ? loadStory(project, options.story) : null;
  const named: WorkflowScope | null =
    options.series !== undefined ? workflowSeries(project, options.series) : null;
  // Without --series, a story's workflow is the one next reads for it; else the project's.
  let scope: WorkflowScope = named ?? { kind: "project" };
  if (named === null && story) {
    const of = workflowOfStory(project, story);
    scope = of.record?.scope ?? of.hint;
  }
  const rel = workflowRel(scope);
  // Stories are read where they are needed: show reads them only for
  // stale, so one that cannot be read never fails it.
  const scopeStoriesOf = (stories: readonly Story[]): string[] =>
    stories.filter((s) => inScope(s, scope)).map((s) => s.id);

  if (action === "derive") {
    requireHost(deps.env, "Deriving a workflow");
    // A record that cannot be read is moved aside, beside it, and a fresh
    // one written: derive is how a broken record is mended, and the
    // ledger's files are never edited by hand.
    let before: WorkflowRecord | null = null;
    let movedAside: { file: string; reason: string } | null = null;
    try {
      before = loadWorkflow(project, scope);
    } catch (error) {
      if (!(error instanceof BungoError) || !UNREADABLE_WORKFLOW.includes(error.code)) throw error;
      const aside = `${rel}.unreadable-${deps.now().toISOString().replace(/[:.]/g, "-")}`;
      fs.renameSync(
        path.join(project.root, ...rel.split("/")),
        path.join(project.root, ...aside.split("/")),
      );
      movedAside = { file: aside, reason: error.code };
    }
    const fresh = deriveWorkflow(loadStories(project), scope, deps.now().toISOString());
    const record = buildRecord(scope, fresh, before?.edits ?? [], (before?.revision ?? 0) + 1);
    writeWorkflow(project, record, before?.revision ?? 0);
    return {
      exit: 0,
      data: { workflow: record, file: rel, ...(movedAside ? { moved_aside: movedAside } : {}) },
      text: [
        ...(movedAside
          ? [
              `Moved aside: ${rel} was not a readable workflow record (${movedAside.reason}); it is now ${movedAside.file}, and a fresh record was written. Edits in it were not carried over: look at that file, and relay your person's edits again if they still want them.`,
            ]
          : []),
        `Derived: the process of ${scopeText(scope)} from what its pieces' records show; nothing else was read or changed.`,
        ...workflowLines(record),
        ...(before && before.edits.length > 0
          ? [
              `Kept: the person's ${before.edits.length} edit${before.edits.length === 1 ? "" : "s"}, applied again in order.`,
            ]
          : []),
        `Next: bungo next --story <id> recommends from it for a piece of ${scopeText(scope)}. When your person changes the process, relay their words: bungo workflow edit${scopeFlag(scope)} --skip <stage> | --add <stage> --after <stage> ${RELAY_HINT}`,
      ],
    };
  }

  const record = loadWorkflow(project, scope);
  if (action === "show") {
    if (!record)
      return {
        exit: 0,
        data: { workflow: null, file: rel },
        text: [
          `No workflow on record for ${scopeText(scope)}. To derive it from the pieces' records: bungo workflow derive${scopeFlag(scope)}`,
        ],
      };
    const stale = staleOrUnknown(() =>
      staleFor(record, deriveWorkflow(loadStories(project), scope, ""), null),
    );
    const view = story ? viewPiece(record, story) : null;
    return {
      exit: 0,
      data: {
        workflow: record,
        file: rel,
        stale,
        ...(view ? { piece: { story: story?.id, ...view } } : {}),
      },
      text: [
        ...workflowLines(record),
        ...(stale
          ? [
              `Stale: the pieces' records changed since it was derived. bungo workflow derive${scopeFlag(scope)} refreshes it and keeps every edit.`,
            ]
          : stale === null
            ? [STALE_UNKNOWN]
            : []),
        ...(story && view ? pieceLines(story.id, view, record, "show") : []),
      ],
    };
  }

  // edit
  requireHost(deps.env, "Editing a workflow");
  if (!record)
    throw configError(
      "no_workflow",
      `No workflow on record for ${scopeText(scope)} to edit. Derive it first: bungo workflow derive${scopeFlag(scope)}. Nothing was recorded.`,
    );
  const ops = (["skip", "restore", "add"] as const).filter((op) => options[op] !== undefined);
  if (ops.length !== 1)
    throw configError(
      "edit_needs_one_change",
      `workflow edit takes one change: --skip <stage>, --restore <stage> or --add <stage> --after|--before <stage>${ops.length > 1 ? `; ${ops.map((op) => `--${op}`).join(" and ")} were given` : ""}. Nothing was recorded.`,
    );
  const op = ops[0] as "skip" | "restore" | "add";
  if (op !== "add" && (options.after !== undefined || options.before !== undefined))
    throw configError(
      "place_only_with_add",
      "--after and --before say where an added stage goes; they go with --add only. Nothing was recorded.",
    );
  if (op === "add" && options.story !== undefined)
    throw configError(
      "add_is_for_the_scope",
      `An added stage is part of the process of ${scopeText(scope)}; --story goes with --skip or --restore only. Nothing was recorded.`,
    );
  const stageGiven = options[op] as string;
  const change: WorkflowChange =
    op === "add"
      ? {
          op,
          stage: parseStage(stageGiven).id,
          ...(options.after !== undefined ? { after: parseStage(options.after).id } : {}),
          ...(options.before !== undefined ? { before: parseStage(options.before).id } : {}),
          // The kind as it is now, so a later release never reclassifies it (D-68).
          kind: parseStage(stageGiven).kind,
        }
      : {
          op,
          stage: parseStage(stageGiven).id,
          ...(story ? { story: story.id } : {}),
          // The kind as it is now, so a later release never reads it another way (D-69).
          kind: parseStage(stageGiven).kind,
        };
  checkChange(record, change, scopeStoriesOf(loadStories(project)));
  const changeText =
    change.op === "add"
      ? `add ${change.stage} ${change.after !== undefined ? `after ${change.after}` : `before ${change.before ?? ""}`}`
      : `${change.op} ${change.stage}${change.story !== undefined ? ` for story ${change.story}` : ` for every piece of ${scopeText(scope)}`}`;
  const flags =
    change.op === "add"
      ? `--add ${arg(change.stage)} ${change.after !== undefined ? `--after ${arg(change.after)}` : `--before ${arg(change.before ?? "")}`}`
      : `--${op} ${arg(change.stage)}${story ? ` --story ${story.id}` : ""}`;
  const template = `bungo workflow edit${scopeFlag(scope)} ${flags} ${RELAY_HINT}`;
  const relay = relayed(deps, options, "Editing a workflow", template);
  let words: string;
  let source: PersonSource;
  if (relay) {
    words = relay.words;
    source = relayedSource(relay.from, relay.words);
  } else {
    requirePerson(deps.human, deps.env, "Editing a workflow", template);
    heading(deps.human, `Change the process of ${scopeText(scope)}: ${changeText}`, [
      "Your words are recorded exactly as typed, beside the change. The change is the one named by the flags.",
      "",
    ]);
    const typed = await deps.human.ask(
      "What do you want changed, and why? Say it in your own words.",
    );
    if (typed.trim() === "")
      throw notReady("words_empty", "No answer was typed. Nothing was recorded.");
    await confirm(deps.human, [`${changeText}: "${brief(typed, 200)}"`], "edit_declined");
    words = typed;
    source = HUMAN_SOURCE;
  }
  const edit: WorkflowEdit = {
    id: `workflow-edit-${deps.randomHex(8)}`,
    change,
    words,
    source,
    recorded_at: deps.now().toISOString(),
  };
  const next = buildRecord(scope, record.derived, [...record.edits, edit], record.revision + 1);
  writeWorkflow(project, next, record.revision);
  return {
    exit: 0,
    data: { workflow: next, edit, file: rel },
    text: [
      ...recorded(
        [
          `${changeText} (${edit.id}, revision ${next.revision}), ${sourceText(source)}: "${brief(words, 200)}"`,
        ],
        [
          `bungo next recommends from the edited process; a derive keeps this edit. To take a skip back: bungo workflow edit${scopeFlag(scope)} --restore <stage> ${RELAY_HINT}`,
        ],
      ),
      ...workflowLines(next),
    ],
  };
}

/**
 * What a piece is against the process, in lines: where it is, what comes
 * next, what it passed. `mode` says whose the command is: "runs" when the
 * workflow supplies next's recommended (Run:), else next's own
 * recommendation, which the line names and never contradicts (the stage
 * is named without a command of its own), and "show" for workflow show
 * (the command, for reading).
 */
function pieceLines(
  storyId: string,
  view: PieceView,
  record: WorkflowRecord,
  mode: "runs" | "show" | { recommended: string },
): string[] {
  const of = `${view.of} past piece${view.of === 1 ? "" : "s"} of ${scopeText(view.scope)}`;
  const lines = [
    `Workflow (${scopeText(view.scope)}, ${workflowRel(record.scope)}): story ${storyId} is ${view.at ? `at ${view.at}` : "at no stage of the process yet"}.`,
  ];
  for (const step of view.outside_before_next)
    lines.push(
      `Workflow: the person added a step bungo has no record of: ${step.stage}${step.words !== "" ? ` ("${brief(step.words, 120)}")` : ""}. It is done outside bungo.`,
    );
  if (view.next) {
    const n = view.next;
    const why = n.answers_reaction
      ? `the person reacted to rewrite ${n.answers_reaction.rewrite} (${n.answers_reaction.reaction}) and nothing answered it yet, so it is written again from its script before anything after it`
      : n.added_by_person
        ? "the person added it to the process"
        : `${n.pieces} of ${of} went through it (${n.observed_in.join(", ")})${n.went_next > 0 ? `, and ${n.went_next} went on to it first from where this piece is` : ""}`;
    const command =
      n.command === null
        ? ""
        : typeof mode === "object"
          ? mode.recommended === n.command
            ? " It is what next recommends."
            : ` Not now: next recommends ${mode.recommended} first.`
          : `${mode === "runs" ? " Run:" : " Its command:"} ${n.command}${n.kind === "rewrite-accepted" ? " (your person's decision: ask them and relay their words)" : ""}`;
    const missing = n.missing
      ? ` No command: story ${storyId} has no ${MISSING_TEXT[n.missing.record]} on its chain for it to name${n.missing.skipped.length > 0 ? `; the person skipped ${n.missing.skipped.join(", ")}` : ""}. Ask your person; nothing is blocked.`
      : "";
    lines.push(`Workflow: next in the process is ${n.stage}: ${why}.${command}${missing}`);
  } else
    lines.push(
      view.of === 0 && record.process.every((stage) => stage.added === undefined)
        ? `Workflow: no other piece of ${scopeText(view.scope)} is on record, so there is nothing to recommend from yet.`
        : "Workflow: no stage of the process is left for this piece.",
    );
  for (const skip of view.skipped_by_person)
    lines.push(
      `Workflow: ${skip.stage} is skipped by the person${skip.for === "piece" ? " for this piece" : ""}: "${brief(skip.words, 120)}"`,
    );
  return lines;
}

/** A record a stage needs, as a person reads it. */
const MISSING_TEXT: Record<MissingRecord, string> = {
  rewrite: "rewrite",
  "production-handoff": "production handoff",
  "production-build": "production build",
};

/** A warning for a stage a piece went on past without, with how to skip it in the person's words. */
function passedWarning(
  storyId: string,
  view: PieceView,
  passed: PieceView["passed_without"][number],
): string {
  const why = passed.added_by_person
    ? "the person added it to the process"
    : `${passed.pieces} of ${view.of} past piece${view.of === 1 ? "" : "s"} of ${scopeText(view.scope)} went through it (${passed.observed_in.join(", ")})`;
  return `Workflow: story ${storyId} went on past ${passed.stage} without it; ${why}. Ask your person. If they want it skipped, relay their words: bungo workflow edit${scopeFlag(view.scope)} --skip ${arg(passed.stage)} --story ${storyId} ${RELAY_HINT} (without --story, for every piece). Nothing is blocked.`;
}

/**
 * What `next` says from the workflow record (D-63): a `workflow` field, lines
 * and warnings, and the command it recommends when the draft loop has none.
 * Without a record it only says how to derive one.
 */
function workflowForNext(
  project: Project,
  story: Story,
  recommended: string | null,
): {
  data: Record<string, unknown>;
  lines: string[];
  warnings: string[];
  recommends: string | null;
} {
  // The record only recommends: one that cannot be read (or a story of its
  // scope that cannot) is a warning, never a reason for next to fail.
  try {
    return workflowForNextOf(project, story, recommended);
  } catch (error) {
    if (!(error instanceof BungoError)) throw error;
    const scope = unreadableWorkflow(project, story);
    const mend =
      scope === null
        ? ""
        : ` bungo workflow derive${scopeFlag(scope)} moves ${workflowRel(scope)} aside, beside it, and writes a fresh record; the edits in it stay in the file it was moved to.`;
    // The mend above names the derive with its scope: the record's own
    // message, which names it without one, is cut to what is wrong.
    const reason =
      error.code === "invalid_workflow" && scope !== null
        ? notWorkflowRecord(workflowRel(scope))
        : error.message.replace(/[.\s]+$/, "");
    return {
      data: {
        recorded: false,
        error: { code: error.code, message: error.message },
        ...(scope ? { derive: `bungo workflow derive${scopeFlag(scope)}` } : {}),
      },
      lines: [],
      warnings: [
        `Workflow: the record could not be read, so nothing is recommended from it: ${reason}.${mend}`,
      ],
      recommends: null,
    };
  }
}

/** The scope whose workflow record next would read for a story and cannot; null when none. */
function unreadableWorkflow(project: Project, story: Story): WorkflowScope | null {
  const scopes: WorkflowScope[] = [
    ...(story.series !== undefined ? [{ kind: "series", id: story.series } as const] : []),
    { kind: "project" },
  ];
  for (const scope of scopes) {
    try {
      if (loadWorkflow(project, scope)) return null;
    } catch {
      return scope;
    }
  }
  return null;
}

/** What next and workflow show say when a story could not be read to tell whether the record is stale. */
const STALE_UNKNOWN =
  "Workflow: whether other pieces' records changed since it was derived is unknown: a story of the project could not be read.";

/** The codes of a workflow record that is there but cannot be read: derive moves it aside. */
const UNREADABLE_WORKFLOW = ["invalid_workflow", "invalid_json"];

/** Whether the record is stale; null when a story it needs cannot be read. */
function staleOrUnknown(check: () => boolean): boolean | null {
  try {
    return check();
  } catch (error) {
    if (error instanceof BungoError) return null;
    throw error;
  }
}

function workflowForNextOf(
  project: Project,
  story: Story,
  recommended: string | null,
): {
  data: Record<string, unknown>;
  lines: string[];
  warnings: string[];
  recommends: string | null;
} {
  const { record, hint } = workflowOfStory(project, story);
  if (!record)
    return {
      data: { recorded: false, derive: `bungo workflow derive${scopeFlag(hint)}` },
      lines:
        recommended === null
          ? [
              `Workflow: none on record for ${scopeText(hint)}. bungo workflow derive${scopeFlag(hint)} records the process its pieces went through, so next can recommend the stage after this one.`,
            ]
          : [],
      warnings: [],
      recommends: null,
    };
  const view = viewPiece(record, story);
  // Other stories are read only to say whether the record is stale: one
  // that cannot be read makes that unknown (null), never the recommendation.
  const stale = staleOrUnknown(() =>
    staleFor(record, deriveWorkflow(loadStories(project), record.scope, ""), story.id),
  );
  const recommends = recommended === null ? (view.next?.command ?? null) : null;
  return {
    data: {
      recorded: true,
      file: workflowRel(record.scope),
      revision: record.revision,
      stale,
      recommends: recommends !== null,
      ...view,
    },
    lines: [
      ...pieceLines(
        story.id,
        view,
        record,
        recommended === null ? (recommends !== null ? "runs" : "show") : { recommended },
      ),
      ...(stale
        ? [
            `Workflow: other pieces' records changed since it was derived; bungo workflow derive${scopeFlag(record.scope)} refreshes it and keeps the person's edits.`,
          ]
        : stale === null
          ? [STALE_UNKNOWN]
          : []),
    ],
    warnings: view.passed_without.map((passed) => passedWarning(story.id, view, passed)),
    recommends,
  };
}
