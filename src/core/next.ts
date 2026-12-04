/**
 * Next-step derivation, staleness and adoption gates.
 *
 * State comes from two places only: the story's ledger records (written by the
 * host) and the host's own run states. A stage label is never trusted on its
 * own: every earlier stage is re-evaluated, so asking for a later stage cannot
 * skip an earlier gate.
 */
import { attemptId, type ReviewTarget } from "./contracts.ts";
import { digestJson } from "./digest.ts";
import type { AcceptanceRecord, DraftRecord, ReactionRecord } from "./draft.ts";
import type { FeedbackRecord } from "./feedback.ts";
import {
  CORE_GATE_INDEPENDENT_REVIEW,
  GOAL_STAGE,
  GOAL_QUESTION_TEXT,
  GOAL_QUESTIONS,
  type GoalQuestion,
  type HumanGateDef,
  type RoleDef,
  type RoleId,
  reviewersOf,
  type StageDef,
  type StageId,
  STAGE_MODEL,
  STAGES,
  stagedStoryInputs,
} from "./model.ts";
import type { BarResult } from "./standard.ts";
import type { ReframeRecord } from "./reframe.ts";
import type { TechniqueChoiceRecord } from "./technique.ts";

/** What a person typed at a terminal carries this source. Workers cannot produce it. */
export interface HumanSource {
  kind: "human";
  channel: "tty";
  recorded_by: "bungo-host";
}

/**
 * What a person said to the agent they work with, passed on by that agent
 * word for word. It counts as the person's own words, exactly like what they
 * type at a terminal: the agent that drives bungo is the one the person
 * talks to. The record says that it was relayed, where the person said it,
 * and the digest of the exact words that were passed on. A worker inside a
 * run cannot produce it.
 */
export interface RelayedSource {
  kind: "relayed";
  channel: "relay";
  /** Where the person said it, as stated by the agent that relayed it. */
  said_at: string;
  /** Digest of the exact words that were relayed. */
  words_sha256: string;
  recorded_by: "bungo-host";
}

/** A person's own words: typed at a terminal, or relayed word for word by the agent they talk to. */
export type PersonSource = HumanSource | RelayedSource;

/** True for a record that holds a person's own words, typed or relayed. A replay is not one. */
export function fromPerson(source: { kind?: string } | null | undefined): boolean {
  return source?.kind === "human" || source?.kind === "relayed";
}

/**
 * Words a person said somewhere else and that were read from a file, labelled
 * as such. Nobody typed or confirmed them at a terminal, so a record with this
 * source is never a person's confirmation: it can feed the next round, marked
 * as replayed, and nothing more.
 */
export interface ReplaySource {
  kind: "replay";
  channel: "file";
  /** Where the person said it, as stated by whoever ran the replay. */
  said_at: string;
  /** Digest of the file the words were read from. */
  file_sha256: string;
  recorded_by: "bungo-host";
}

/** Where the words of a reaction come from: the person (typed or relayed), or a replay, labelled. */
export type WordsSource = PersonSource | ReplaySource;

export interface GoalRecord {
  type: "goal";
  id: string;
  stage: StageId;
  /** The person's own words, unedited. */
  answers: Record<GoalQuestion, string>;
  source: PersonSource;
  recorded_at: string;
  /** Answers not given this time that were taken from the project's default goal. */
  kept_project_default?: GoalQuestion[];
  /** Answers not given this time that were kept from this story's earlier goal, and which goal. */
  kept_story_goal?: { id: string; answers: GoalQuestion[] };
  /**
   * The effects the person wants the piece to have, each the name of an
   * effect an offered technique principle is tagged with. They select the
   * technique principles bungo suggests; they never enter a packet (D-20).
   */
  effects?: string[];
  /** Set when `effects` were not given this time and were kept from this story's earlier goal. */
  kept_effects_from?: string;
}

/** The latest goal a person gave for this story at this stage, or null. */
export function latestGoal(records: readonly LedgerRecord[], stage: StageId): GoalRecord | null {
  let found: GoalRecord | null = null;
  for (const record of records)
    if (record.type === "goal" && record.stage === stage && fromPerson(record.source))
      found = record;
  return found;
}

/** Where an answer of a goal comes from when the person did not give it this time. */
export type GoalFallbackFrom = "story" | "project-default";

/**
 * What an answer left out falls back to: this story's earlier answer for the
 * stage when it has one, else the project's default goal. A story that
 * answered a question keeps that answer until the person gives another; only
 * a question this story never answered takes the project's default.
 */
export function goalFallbacks(
  earlier: GoalRecord | null,
  projectDefault: Readonly<Record<GoalQuestion, string>> | null,
): Partial<Record<GoalQuestion, { value: string; from: GoalFallbackFrom }>> {
  const out: Partial<Record<GoalQuestion, { value: string; from: GoalFallbackFrom }>> = {};
  for (const question of GOAL_QUESTIONS) {
    const own = earlier?.answers[question];
    const fallback = projectDefault?.[question];
    if (own !== undefined) out[question] = { value: own, from: "story" };
    else if (fallback !== undefined) out[question] = { value: fallback, from: "project-default" };
  }
  return out;
}

export interface ApprovalRecord {
  type: "approval";
  id: string;
  stage: StageId;
  gate: string;
  /** The person's own words, unedited. */
  verbatim: string;
  /** Seal of the stage content the words were given for. */
  bound_sha256: string;
  /** Typed at a terminal, or relayed word for word by the agent the person talks to. */
  source: PersonSource;
  recorded_at: string;
}

export interface ReviewRecord {
  type: "review";
  id: string;
  stage: StageId;
  reviewer_role: RoleId;
  reviewer_run_id: string;
  reviewer_attempt_id: string;
  /** For a scored review this is the host's reading of the scores, not the reviewer's word. */
  verdict: "pass" | "fail";
  /** A target may carry its own verdict; without one the review's verdict applies to it. */
  targets: (ReviewTarget & { run_id: string; verdict?: "pass" | "fail" })[];
  /** Set for a review that scored a draft against the project's scoring standard. */
  standard_sha256?: string;
  scores?: BarResult[];
  evidence: string;
  recorded_at: string;
}

export interface AdoptionRecord {
  type: "adoption";
  id: string;
  stage: StageId;
  role: RoleId;
  run_id: string;
  attempt_id: string;
  tree_sha256: string;
  inputs_sha256: string;
  package_sha256: string;
  evidence: string;
  recorded_at: string;
}

export type LedgerRecord =
  | GoalRecord
  | ApprovalRecord
  | ReviewRecord
  | AdoptionRecord
  | DraftRecord
  | ReactionRecord
  | FeedbackRecord
  | AcceptanceRecord
  | MaterialRemovalRecord
  | TechniqueChoiceRecord
  | ReframeRecord;

/**
 * Material taken out of a story with `bungo story remove-material`. The story's
 * `material` list is what later rounds are given; this record keeps what was
 * taken out of it, as it was, so the ledger still says what earlier rounds
 * were written from. The host's copies stay in the evidence
 * (docs/design/bungo-design.md D-17).
 */
export interface MaterialRemovalRecord {
  type: "material-removal";
  id: string;
  /** The entries taken out of `material`, exactly as they were. */
  removed: StoryMaterial[];
  /** What was asked for: a name or a sha256 (or a prefix of one), per entry. */
  asked: string[];
  /** Draft records whose material check cites a removed file. They keep it, as history. */
  cited_by: { draft: string; round: number; claims: string[] }[];
  /** The revision this record was written at. */
  revision: number;
  recorded_at: string;
}

/** A file a story is written from, as the host copied and hashed it into the story's evidence. */
export interface StoryMaterial {
  /** Name the file travels under in a packet. Unique in the story. */
  name: string;
  /** A free word for what it is, e.g. "script", "outline", "notes". */
  kind: string;
  sha256: string;
  bytes: number;
  /** Where the host's copy is, relative to the project root. */
  path: string;
  /** The path it was given as, for the person's reference only. */
  from: string;
  added_at: string;
  /**
   * Set on material the host attached itself, from what the fill step of a
   * draft round fetched: where it comes from. Material a person attached
   * never has it.
   */
  fetched?: FetchedProvenance;
}

/** Where a fetched material file comes from: the run that fetched it, and every source a passage in it is from. */
export interface FetchedProvenance {
  /** The draft round whose brief found the gaps. */
  round: number;
  /** The fill run whose verified candidate the passages were taken from. */
  run_id: string;
  attempt_id: string;
  tree_sha256: string;
  /** Ids of the brief's gaps that got at least one passage. */
  gaps: string[];
  sources: {
    url: string;
    title: string;
    /** The day the agent says it fetched the source. */
    retrieved_at: string;
    /** Digest of the copy of the source the agent saved, in which the host found the passages. */
    snapshot_sha256: string;
  }[];
}

export interface Story {
  schema: "bungo-story/v1";
  id: string;
  brand?: string;
  series?: string;
  status: "active" | "on_hold" | "cancelled" | "archived";
  /** What the piece is about. A story layer's `topic` takes its place when it sets one. */
  topic?: string;
  /** Files the piece is written from, attached with `bungo story add-material` or `bungo init`. */
  material?: StoryMaterial[];
  /** Bumped by the host on every write. `adopt --expect` checks it. */
  revision: number;
  records: LedgerRecord[];
}

export type RunState =
  | "prepared" // intent saved, nothing sent yet
  | "dispatched" // hc accepted the terminal
  | "delivery_uncertain" // the connection dropped while sending; reconcile before anything else
  | "invalid" // collected, failed host validation
  | "held" // collected and valid, frozen by the host, waiting for its gates
  | "adopted"
  | "dropped" // held, then set aside by a person (`bungo feel --run <id> --drop`); a record on the ledger says so
  | "failed"; // never started, or ended without a usable result

export const IN_FLIGHT: readonly RunState[] = ["prepared", "dispatched", "delivery_uncertain"];

export interface RunSummary {
  run_id: string;
  story: string;
  stage: StageId;
  role: RoleId;
  round: number;
  attempt: number;
  state: RunState;
  inputs_sha256: string;
  /** Set once the host has frozen the candidate. */
  tree_sha256?: string;
  created_at: string;
}

/**
 * Attempts of one round that may fail before a person has to look. This is a
 * guard against blind retries of a broken run, not the review loop's cap.
 */
export const MAX_ATTEMPTS = 2;

export interface DeriveContext {
  story: Story;
  /** Host run states for this story, oldest first. */
  runs: readonly RunSummary[];
  /** Digest of the composed skills and hard rules for a role. */
  compositionDigest: (stage: StageId, role: RoleId) => string;
  /** Human gates configuration added to a stage. */
  addedGates: (stage: StageId) => string[];
  /**
   * The project's review-round cap. Null or absent when the project sets
   * none: there is no built-in number, and absent never means unlimited.
   */
  maxRounds?: number | null;
  /** Digest of the project's scoring standard; null or absent when it has none. */
  standardDigest?: string | null;
  /**
   * Everything the story is written from, as the host resolved it (attached
   * files and the story layer's own). Absent: the story's `material` list.
   * The staged outline carries it, so it is bound into the outline's inputs (D-29).
   */
  material?: readonly MaterialDigest[];
  /**
   * The project's default goal, when a person gave one: the staged outline
   * is given it when the story has no goal of its own (D-29).
   */
  defaultGoal?: Omit<StagedGoal, "from"> | null;
  model?: readonly StageDef[];
}

/** The goal a staged outline is given, and whose it is. */
export interface StagedGoal {
  id: string;
  answers: GoalRecord["answers"];
  recorded_at: string;
  from: "story" | "project-default";
}

/** One file of a story's material, as far as the inputs of a staged run are bound to it. */
export interface MaterialDigest {
  name: string;
  kind: string;
  sha256: string;
}

export interface Candidate {
  role: RoleId;
  run_id: string;
  attempt_id: string;
  tree_sha256: string;
  from: "held" | "adopted";
}

export type NextStep =
  | {
      kind: "human";
      stage: StageId;
      gate: string;
      record: "goal" | "approval";
      questions: string[];
      command: string;
    }
  | {
      kind: "dispatch";
      stage: StageId;
      role: RoleId;
      round: number;
      attempt: number;
      reason: "first" | "revision_after_review" | "inputs_changed" | "retry_after_failure";
      /** Why the inputs changed, when bungo can say: work made before D-29 bound the goal and material. */
      note?: string;
      command: string;
    }
  | { kind: "wait"; stage: StageId; role: RoleId; run_id: string; state: RunState; command: string }
  | { kind: "adopt"; stage: StageId; role: RoleId; run_id: string; command: string }
  | {
      kind: "blocked";
      stage: StageId;
      role?: RoleId;
      reason: string;
      /** Set when the review loop reached the project's cap: the draft is now a person's to decide. */
      handed_to_person?: {
        failed_rounds: number;
        max_rounds: number;
        review: string;
        notes: string;
      };
    }
  | { kind: "unsupported"; stage: StageId; reason: string }
  | { kind: "complete" };

export interface RoleStatus {
  role: RoleId;
  status: "adopted" | "held" | "in_flight" | "reviewed" | "pending";
  detail: string;
}

export interface StageStatus {
  stage: StageId;
  complete: boolean;
  step?: NextStep;
  roles: RoleStatus[];
  /** Gates that apply to the stage and whether they hold now. */
  gates: { id: string; source: "core" | "config"; satisfied: boolean }[];
}

export interface Derivation {
  stage: StageId | null;
  step: NextStep;
  stages: StageStatus[];
}

const MISSING = "missing";

/** Said of outline work made before bungo bound the goal and the material into its inputs (D-29). */
export const BOUND_LATER =
  "The work on record was made before bungo gave the outline the story's goal and material and bound it to them (D-29), so it was written without them and is stale for that reason.";

export function createEvaluator(ctx: DeriveContext) {
  const model = ctx.model ?? STAGE_MODEL;
  const maxRounds = ctx.maxRounds ?? null;
  const story = ctx.story;
  const def = (stage: StageId): StageDef => model.find((s) => s.id === stage) as StageDef;
  const inputsMemo = new Map<string, { items: Record<string, string>; sha256: string }>();
  const sealMemo = new Map<StageId, string>();
  const material: readonly MaterialDigest[] =
    ctx.material ??
    (story.material ?? []).map((m) => ({ name: m.name, kind: m.kind, sha256: m.sha256 }));

  const runsOf = (stage: StageId, role: RoleId): RunSummary[] =>
    ctx.runs.filter((r) => r.story === story.id && r.stage === stage && r.role === role);

  const goalOf = (stage: StageId): GoalRecord | null => {
    const goals = story.records.filter(
      (r): r is GoalRecord => r.type === "goal" && r.stage === stage && fromPerson(r.source),
    );
    return goals[goals.length - 1] ?? null;
  };

  function expectedInputs(
    stage: StageId,
    role: RoleId,
  ): { items: Record<string, string>; sha256: string } {
    const key = `${stage}/${role}`;
    const memo = inputsMemo.get(key);
    if (memo) return memo;
    const stageD = def(stage);
    const roleD = stageD.roles.find((r) => r.id === role) as RoleDef;
    const items: Record<string, string> = { composition: ctx.compositionDigest(stage, role) };
    for (const earlier of STAGES.slice(0, STAGES.indexOf(stage)))
      items[`stage:${earlier}`] = seal(earlier);
    if (stageD.before.some((g) => g.kind === "goal")) {
      const goal = goalOf(stage);
      items["goal"] = goal ? digestJson({ id: goal.id, answers: goal.answers }) : MISSING;
    }
    Object.assign(items, storyInputItems(stage));
    if (stageD.scored === true) items["standard"] = ctx.standardDigest ?? MISSING;
    for (const need of roleD.needs)
      items[`need:${need}`] = candidateOf(stage, need)?.tree_sha256 ?? MISSING;
    for (const need of roleD.needsAdopted)
      items[`adopted:${need}`] = validAdoption(stage, need)?.tree_sha256 ?? MISSING;
    const out = { items, sha256: digestJson(items) };
    inputsMemo.set(key, out);
    return out;
  }

  /**
   * The piece's goal as the staged outline is given it (D-29): the story's
   * own goal for the copy stage, else the project's default goal, as for
   * `bungo draft`. Null when there is neither.
   */
  function outlineGoal(): StagedGoal | null {
    const own = goalOf(GOAL_STAGE);
    if (own)
      return { id: own.id, answers: own.answers, recorded_at: own.recorded_at, from: "story" };
    const fallback = ctx.defaultGoal ?? null;
    return fallback ? { ...fallback, from: "project-default" } : null;
  }

  /**
   * The inputs D-29 binds a stage to besides the 0.10.0 ones: for the stages
   * that are given the story itself (the outline), its material when it has
   * any, and the goal it is given when there is one. Absent when there is
   * nothing, so such a story keeps the digests it had. The goal is bound by
   * its answers, not by the record that holds them: the same words recorded
   * again, or for the story instead of the project, change nothing.
   */
  function storyInputItems(stage: StageId): Record<string, string> {
    const carries = stagedStoryInputs(stage);
    const items: Record<string, string> = {};
    if (carries.goal) {
      const goal = outlineGoal();
      if (goal) items["goal"] = digestJson({ answers: goal.answers });
    }
    if (carries.material && material.length > 0)
      items["material"] = digestJson(
        material.map((m) => ({ name: m.name, kind: m.kind, sha256: m.sha256 })),
      );
    return items;
  }

  /**
   * True when a run was built by a bungo that did not bind the goal and the
   * material yet (0.10.0 and earlier): its digest is the one the current
   * inputs give without the D-29 items, and those items are there now.
   */
  function madeBeforeBinding(run: Pick<RunSummary, "stage" | "role" | "inputs_sha256">): boolean {
    const added = Object.keys(storyInputItems(run.stage));
    if (added.length === 0) return false;
    const items = { ...expectedInputs(run.stage, run.role).items };
    for (const key of added) delete items[key];
    return digestJson(items) === run.inputs_sha256;
  }

  /**
   * The latest adoption of a role, while it still holds. An adoption that a
   * bungo made before the outline was bound to the goal and the material
   * (0.10.0) is kept as it was, so work adopted then and every later stage
   * bound to it stay valid (D-29); such an outline is not bound to a later
   * change of the goal or the material until it is written again. A held run
   * gets no such allowance (`heldRun`): it goes stale and is written again.
   */
  function validAdoption(stage: StageId, role: RoleId): AdoptionRecord | null {
    const expected = expectedInputs(stage, role).sha256;
    const adoptions = story.records.filter(
      (r): r is AdoptionRecord => r.type === "adoption" && r.stage === stage && r.role === role,
    );
    const last = adoptions[adoptions.length - 1];
    if (!last) return null;
    return last.inputs_sha256 === expected || madeBeforeBinding(last) ? last : null;
  }

  function heldRun(stage: StageId, role: RoleId): RunSummary | null {
    const expected = expectedInputs(stage, role).sha256;
    const held = runsOf(stage, role).filter(
      (r) => r.state === "held" && r.tree_sha256 !== undefined,
    );
    const last = held[held.length - 1];
    return last && last.inputs_sha256 === expected ? last : null;
  }

  /** What a role currently offers: its valid adoption, else its latest valid held run. */
  function candidateOf(stage: StageId, role: RoleId): Candidate | null {
    const adoption = validAdoption(stage, role);
    if (adoption) {
      return {
        role,
        run_id: adoption.run_id,
        attempt_id: adoption.attempt_id,
        tree_sha256: adoption.tree_sha256,
        from: "adopted",
      };
    }
    const run = heldRun(stage, role);
    if (!run) return null;
    return {
      role,
      run_id: run.run_id,
      attempt_id: attemptId(run),
      tree_sha256: run.tree_sha256 as string,
      from: "held",
    };
  }

  /** Latest review by `reviewer` that names exactly these candidates. */
  function reviewOf(
    stage: StageId,
    reviewer: RoleId,
    targets: readonly Candidate[],
  ): ReviewRecord | null {
    const reviews = story.records.filter(
      (r): r is ReviewRecord =>
        r.type === "review" &&
        r.stage === stage &&
        r.reviewer_role === reviewer &&
        targets.every((t) =>
          r.targets.some(
            (x) =>
              x.role === t.role && x.attempt_id === t.attempt_id && x.tree_sha256 === t.tree_sha256,
          ),
        ),
    );
    return reviews[reviews.length - 1] ?? null;
  }

  /** A review of one candidate counts only when it comes from a different run. */
  function reviewOfOne(stage: StageId, reviewer: RoleId, target: Candidate): ReviewRecord | null {
    const review = reviewOf(stage, reviewer, [target]);
    if (!review) return null;
    if (
      review.reviewer_run_id === target.run_id ||
      review.reviewer_attempt_id === target.attempt_id
    )
      return null;
    return review;
  }

  /** What a review says about one of its targets: the target's own verdict, else the review's. */
  function verdictOn(
    review: ReviewRecord,
    target: { role: RoleId; attempt_id: string; tree_sha256: string },
  ): "pass" | "fail" {
    const hit = review.targets.find(
      (t) =>
        t.role === target.role &&
        t.attempt_id === target.attempt_id &&
        t.tree_sha256 === target.tree_sha256,
    );
    return hit?.verdict ?? review.verdict;
  }

  /** Reviews in this stage that failed `role`, oldest first. */
  function failedReviews(stage: StageId, role: RoleId): ReviewRecord[] {
    return story.records.filter(
      (r): r is ReviewRecord =>
        r.type === "review" &&
        r.stage === stage &&
        r.targets.some((t) => t.role === role && (t.verdict ?? r.verdict) === "fail"),
    );
  }

  /**
   * The review a rewrite answers: the latest review of `role` in this stage,
   * when it failed that role. Null once a later review passed it.
   */
  function lastFailedReview(stage: StageId, role: RoleId): ReviewRecord | null {
    const reviews = story.records.filter(
      (r): r is ReviewRecord =>
        r.type === "review" && r.stage === stage && r.targets.some((t) => t.role === role),
    );
    const last = reviews[reviews.length - 1];
    const target = last?.targets.findLast((t) => t.role === role);
    return last && target && (target.verdict ?? last.verdict) === "fail" ? last : null;
  }

  function reviewTargets(stage: StageId, reviewer: RoleId): Candidate[] | null {
    const roleD = def(stage).roles.find((r) => r.id === reviewer) as RoleDef;
    const out: Candidate[] = [];
    for (const target of roleD.reviews) {
      const candidate = candidateOf(stage, target);
      if (!candidate) return null;
      out.push(candidate);
    }
    return out;
  }

  /** Seal of everything a stage settled. Later stages and approvals bind to it. */
  function seal(stage: StageId): string {
    const memo = sealMemo.get(stage);
    if (memo) return memo;
    const stageD = def(stage);
    const at = STAGES.indexOf(stage);
    const roles: Record<string, string | null> = {};
    for (const role of stageD.roles) {
      if (role.kind === "review") continue;
      roles[role.id] = validAdoption(stage, role.id)?.tree_sha256 ?? null;
    }
    const goal = stageD.before.some((g) => g.kind === "goal") ? goalOf(stage) : null;
    const previous = STAGES[at - 1];
    const out = digestJson({
      stage,
      upstream: previous !== undefined ? seal(previous) : null,
      roles,
      goal: goal ? digestJson({ id: goal.id, answers: goal.answers }) : null,
    });
    sealMemo.set(stage, out);
    return out;
  }

  function approvalOf(stage: StageId, gate: string): ApprovalRecord | null {
    const bound = seal(stage);
    const approvals = story.records.filter(
      (r): r is ApprovalRecord =>
        r.type === "approval" &&
        r.stage === stage &&
        r.gate === gate &&
        fromPerson(r.source) &&
        r.bound_sha256 === bound,
    );
    return approvals[approvals.length - 1] ?? null;
  }

  function dispatchStep(
    stage: StageId,
    role: RoleId,
    reason: Extract<NextStep, { kind: "dispatch" }>["reason"],
  ): NextStep {
    const runs = runsOf(stage, role);
    const delivered = runs.filter((r) => r.state === "held" || r.state === "adopted").length;
    const round = delivered + 1;
    const failedHere = runs.filter(
      (r) => r.round === round && (r.state === "failed" || r.state === "invalid"),
    ).length;
    if (failedHere >= MAX_ATTEMPTS) {
      return {
        kind: "blocked",
        stage,
        role,
        reason: `${failedHere} attempts of round ${round} failed (cap ${MAX_ATTEMPTS}). A person has to look before another attempt.`,
      };
    }
    const last = runs.filter((r) => r.state === "held" || r.state === "adopted").at(-1);
    return {
      kind: "dispatch",
      stage,
      role,
      round,
      attempt: failedHere + 1,
      reason: failedHere > 0 ? "retry_after_failure" : reason,
      ...(reason === "inputs_changed" && last !== undefined && madeBeforeBinding(last)
        ? { note: BOUND_LATER }
        : {}),
      command: `bungo run ${stage} --story ${story.id} --role ${role}`,
    };
  }

  function humanStep(stage: StageId, gate: HumanGateDef): NextStep {
    if (gate.kind === "goal") {
      return {
        kind: "human",
        stage,
        gate: gate.id,
        record: "goal",
        questions: gate.questions.map((q) => GOAL_QUESTION_TEXT[q as GoalQuestion] ?? q),
        command: `bungo goal --story ${story.id} --stage ${stage}`,
      };
    }
    return {
      kind: "human",
      stage,
      gate: gate.id,
      record: "approval",
      questions: gate.questions,
      command: `bungo approve --story ${story.id} --gate ${gate.id}`,
    };
  }

  function evaluateStage(stage: StageId): StageStatus {
    const stageD = def(stage);
    const roles: RoleStatus[] = [];
    let step: NextStep | undefined;
    const setStep = (next: NextStep): void => {
      step ??= next;
    };
    const gates: StageStatus["gates"] = [];

    if (stageD.off === true) return { stage, complete: true, roles, gates };

    if (!stageD.supported) {
      return {
        stage,
        complete: false,
        step: {
          kind: "unsupported",
          stage,
          reason: `bungo does not drive the "${stage}" stage yet.`,
        },
        roles,
        gates,
      };
    }

    for (const gate of stageD.before) {
      const ok =
        gate.kind === "goal" ? goalOf(stage) !== null : approvalOf(stage, gate.id) !== null;
      gates.push({ id: gate.id, source: "core", satisfied: ok });
      if (!ok) setStep(humanStep(stage, gate));
    }
    // A stage that is given the goal is not written before there is one
    // (D-29): the goal's own question comes first, still recorded for the copy
    // stage. Work already adopted without a goal is left as it is.
    if (
      stagedStoryInputs(stage).goal &&
      outlineGoal() === null &&
      stageD.roles.some((r) => r.kind === "content" && validAdoption(stage, r.id) === null)
    ) {
      const goalGate = def(GOAL_STAGE).before.find((g) => g.kind === "goal");
      if (goalGate) setStep(humanStep(GOAL_STAGE, goalGate));
    }

    let reviewsHold = true;
    for (const role of stageD.roles) {
      const inFlight = runsOf(stage, role.id).find((r) => IN_FLIGHT.includes(r.state));
      const waitStep = (run: RunSummary): NextStep => ({
        kind: "wait",
        stage,
        role: role.id,
        run_id: run.run_id,
        state: run.state,
        command: `bungo collect --run ${run.run_id}`,
      });

      if (role.kind === "review") {
        const targets = reviewTargets(stage, role.id);
        const review = targets ? reviewOf(stage, role.id, targets) : null;
        if (review && targets && targets.every((t) => reviewOfOne(stage, role.id, t) !== null)) {
          roles.push({ role: role.id, status: "reviewed", detail: `verdict ${review.verdict}` });
          if (review.verdict !== "pass") reviewsHold = false;
          continue;
        }
        reviewsHold = false;
        if (inFlight) {
          roles.push({ role: role.id, status: "in_flight", detail: inFlight.state });
          setStep(waitStep(inFlight));
          continue;
        }
        const held = heldRun(stage, role.id);
        if (held) {
          roles.push({
            role: role.id,
            status: "held",
            detail: "review collected, not yet recorded",
          });
          setStep({
            kind: "adopt",
            stage,
            role: role.id,
            run_id: held.run_id,
            command: `bungo adopt --run ${held.run_id} --expect ${story.revision}`,
          });
          continue;
        }
        roles.push({
          role: role.id,
          status: "pending",
          detail: targets ? "ready to review" : "waiting for material",
        });
        if (targets) setStep(dispatchStep(stage, role.id, "first"));
        continue;
      }

      if (validAdoption(stage, role.id)) {
        roles.push({ role: role.id, status: "adopted", detail: "adopted for the current inputs" });
        continue;
      }
      if (inFlight) {
        roles.push({ role: role.id, status: "in_flight", detail: inFlight.state });
        setStep(waitStep(inFlight));
        continue;
      }
      const candidate = candidateOf(stage, role.id);
      const stale = story.records.some(
        (r) => r.type === "adoption" && r.stage === stage && r.role === role.id,
      );
      if (!candidate) {
        const blockedOn = [
          ...role.needs.filter((n) => !candidateOf(stage, n)),
          ...role.needsAdopted.filter((n) => !validAdoption(stage, n)),
        ];
        roles.push({
          role: role.id,
          status: "pending",
          detail:
            blockedOn.length > 0 ? `waiting for ${blockedOn.join(", ")}` : "no valid candidate",
        });
        if (blockedOn.length === 0)
          setStep(
            dispatchStep(
              stage,
              role.id,
              stale || runsOf(stage, role.id).some((r) => r.state === "held")
                ? "inputs_changed"
                : "first",
            ),
          );
        continue;
      }
      const adoptStep: NextStep = {
        kind: "adopt",
        stage,
        role: role.id,
        run_id: candidate.run_id,
        command: `bungo adopt --run ${candidate.run_id} --expect ${story.revision}`,
      };
      if (role.kind === "synthesis") {
        roles.push({ role: role.id, status: "held", detail: "validated, ready to adopt" });
        setStep(adoptStep);
        continue;
      }
      const reviews = reviewersOf(stageD, role.id).map((v) => {
        const review = reviewOfOne(stage, v.id, candidate);
        return review ? verdictOn(review, candidate) : null;
      });
      if (reviews.some((verdict) => verdict === "fail")) {
        const failures = failedReviews(stage, role.id);
        const failed = failures.length;
        const last = failures[failed - 1];
        roles.push({
          role: role.id,
          status: "pending",
          detail: "independent review failed; needs a revision",
        });
        if (maxRounds === null) {
          setStep({
            kind: "blocked",
            stage,
            role: role.id,
            reason:
              "A review failed and the project sets no review-round cap, so bungo does not send the work back on its own. " +
              'Set "review_loop": {"max_rounds": <n>} in a rules layer; bungo has no number of its own.',
          });
        } else if (failed >= maxRounds) {
          setStep({
            kind: "blocked",
            stage,
            role: role.id,
            reason:
              `${failed} review round(s) failed, which is the project's cap (${maxRounds}). The work is not sent back again: it goes to a person as it is. ` +
              `Read the reviewer's notes in ${last?.evidence ?? "the review's evidence"} and decide how to continue.`,
            ...(last
              ? {
                  handed_to_person: {
                    failed_rounds: failed,
                    max_rounds: maxRounds,
                    review: last.id,
                    notes: last.evidence,
                  },
                }
              : {}),
          });
        } else setStep(dispatchStep(stage, role.id, "revision_after_review"));
        continue;
      }
      if (reviews.every((verdict) => verdict === "pass")) {
        roles.push({
          role: role.id,
          status: "held",
          detail: "independent review passed, ready to adopt",
        });
        setStep(adoptStep);
        continue;
      }
      roles.push({ role: role.id, status: "held", detail: "waiting for independent review" });
    }

    const contentRoles = stageD.roles.filter((r) => r.kind !== "review");
    const rolesDone = contentRoles.every((r) => validAdoption(stage, r.id) !== null);
    if (stageD.roles.some((r) => r.kind === "content")) {
      gates.push({
        id: CORE_GATE_INDEPENDENT_REVIEW,
        source: "core",
        satisfied: rolesDone && reviewsHold,
      });
    }
    const after: { gate: HumanGateDef; source: "core" | "config" }[] = [
      ...stageD.after.map((gate) => ({ gate, source: "core" as const })),
      ...ctx
        .addedGates(stage)
        .filter((id) => !stageD.after.some((g) => g.id === id))
        .map((id) => ({
          gate: {
            id,
            kind: "approval" as const,
            questions: [
              `Gate "${id}" was added by the rules. Do you approve? Answer in your own words.`,
            ],
          },
          source: "config" as const,
        })),
    ];
    let afterDone = true;
    for (const { gate, source } of after) {
      const ok = rolesDone && approvalOf(stage, gate.id) !== null;
      gates.push({ id: gate.id, source, satisfied: ok });
      if (!ok) {
        afterDone = false;
        if (rolesDone) setStep(humanStep(stage, gate));
      }
    }
    const complete = step === undefined && rolesDone && afterDone;
    return { stage, complete, ...(step ? { step } : {}), roles, gates };
  }

  function derive(): Derivation {
    const stages: StageStatus[] = [];
    for (const stage of STAGES) {
      const status = evaluateStage(stage);
      stages.push(status);
      if (!status.complete) {
        return {
          stage,
          step: status.step ?? {
            kind: "blocked",
            stage,
            reason: "No actionable step was found for this stage.",
          },
          stages,
        };
      }
    }
    return { stage: null, step: { kind: "complete" }, stages };
  }

  /** Re-derive, at adoption time, whether this held run may be adopted. Never trusts the packet. */
  function adoptionProblems(run: RunSummary): string[] {
    const problems: string[] = [];
    const stageD = def(run.stage);
    const roleD = stageD.roles.find((r) => r.id === run.role);
    if (!roleD) return [`stage "${run.stage}" has no role "${run.role}"`];
    if (run.state !== "held" || run.tree_sha256 === undefined)
      problems.push(`run is "${run.state}", not held`);
    const expected = expectedInputs(run.stage, run.role);
    if (expected.sha256 !== run.inputs_sha256)
      problems.push(
        madeBeforeBinding(run)
          ? "stale: this run was made before bungo gave the outline the story's goal and material and bound it to them (D-29); it was written without them"
          : "stale: the inputs this run was built from have changed",
      );
    for (const [name, value] of Object.entries(expected.items)) {
      if (value === MISSING) problems.push(`input "${name}" is missing`);
    }
    for (const gate of stageD.before) {
      const ok =
        gate.kind === "goal" ? goalOf(run.stage) !== null : approvalOf(run.stage, gate.id) !== null;
      if (!ok) problems.push(`gate "${gate.id}" is not satisfied`);
    }
    if (roleD.kind === "content" && run.tree_sha256 !== undefined) {
      const self: Candidate = {
        role: run.role,
        run_id: run.run_id,
        attempt_id: attemptId(run),
        tree_sha256: run.tree_sha256,
        from: "held",
      };
      const reviewers = reviewersOf(stageD, run.role);
      if (reviewers.length === 0)
        problems.push(`${CORE_GATE_INDEPENDENT_REVIEW}: no reviewer role exists for "${run.role}"`);
      for (const reviewer of reviewers) {
        const review = reviewOfOne(run.stage, reviewer.id, self);
        if (!review)
          problems.push(
            `${CORE_GATE_INDEPENDENT_REVIEW}: no review by "${reviewer.id}" of exactly this candidate, from a separate run`,
          );
        else if (verdictOn(review, self) !== "pass")
          problems.push(
            `${CORE_GATE_INDEPENDENT_REVIEW}: "${reviewer.id}" did not pass this candidate`,
          );
      }
    }
    return problems;
  }

  return {
    derive,
    evaluateStage,
    expectedInputs,
    outlineGoal,
    madeBeforeBinding,
    candidateOf,
    validAdoption,
    reviewTargets,
    goalOf,
    seal,
    adoptionProblems,
    failedReviews,
    lastFailedReview,
  };
}

export type Evaluator = ReturnType<typeof createEvaluator>;

export function deriveNext(ctx: DeriveContext): Derivation {
  return createEvaluator(ctx).derive();
}
