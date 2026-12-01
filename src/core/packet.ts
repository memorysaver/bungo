/**
 * The work packet: everything one role needs for one attempt, frozen before
 * dispatch. The prompt is rendered from the packet, so the agent is told exact
 * skill paths and digests instead of discovering skills on its own.
 */
import { attemptId, type AttemptIdentity, type ReviewTarget } from "./contracts.ts";
import type { Composition, HardRule, RouteSpec } from "./compose.ts";
import { digestJson } from "./digest.ts";
import {
  type Axis,
  CORE_GATE_INDEPENDENT_REVIEW,
  RESULT_FILE,
  type RoleDef,
  type RoleId,
  type StageId,
} from "./model.ts";
import type { GoalRecord } from "./next.ts";
import { SETUP_SCOPE, type SetupTaskDef, type SetupTaskId } from "./setup.ts";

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

export interface WorkPacket {
  schema: "bungo-work-packet/v1";
  identity: Omit<AttemptIdentity, "package_sha256"> & { attempt_id: string };
  /** Null for project setup work, which belongs to no story. */
  story: string | null;
  stage: StageId | typeof SETUP_SCOPE;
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
  inputs: PacketInput[];
  inputs_sha256: string;
  /** For review roles: exactly what is being reviewed. */
  review_targets: ReviewTarget[];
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
  goal: GoalRecord | null;
  inputs: PacketInput[];
  inputsSha256: string;
  reviewTargets: ReviewTarget[];
  candidateDir: string;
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
    route: { kind: input.route.kind, model: input.route.model, effort: input.route.effort },
    skills: input.skills,
    hard_rules: input.composition.hard_rules.map((r) => ({ id: r.id, text: r.text })),
    goal: input.goal
      ? { id: input.goal.id, answers: input.goal.answers, recorded_at: input.goal.recorded_at }
      : null,
    inputs: input.inputs,
    inputs_sha256: input.inputsSha256,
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
    route: { kind: input.route.kind, model: input.route.model, effort: input.route.effort },
    skills: input.skills,
    hard_rules: input.hardRules.map((r) => ({ id: r.id, text: r.text })),
    goal: input.goal,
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

/** Shape of each contract's main output file, shown in the prompt. */
export const CONTRACT_HINTS: Record<RoleDef["contract"], string> = {
  research:
    '{"schema":"bungo-research/v1","goal_ref":"<goal id or null>","findings":[{"claim":"...","sources":[{"ref":"<url or citation>","note":"..."}]}],"examples":[{"text":"...","ref":"..."}]}',
  draft:
    '{"schema":"bungo-draft/v1","goal_ref":"<goal id or null>","pieces":[{"id":"...","text":"...","serves_goal":"<which part of the confirmed goal this serves>"}],"open_questions":["<writing questions you could not settle>"]}',
  review:
    '{"schema":"bungo-review/v1","verdict":"pass|fail","reviewed":[{"role":"...","attempt_id":"...","tree_sha256":"..."}],"findings":[{"target":"...","problem":"..."}],"cards":[{"target":"...","rewrite":"...","serves_goal":"<which confirmed goal the rewrite serves>"}]}',
  recommendations:
    '{"schema":"bungo-recommendations/v1","goal_ref":"<goal id>","items":[{"question":"...","serves_goal":"...","default":{"text":"...","rationale":"..."},"sources":[{"ref":"...","note":"..."}],"no_data_reason":"<only when there are no sources>","alternatives":[{"text":"...","rationale":"..."}]}]}',
  generic: '{"schema":"<name>/v1", "...": "..."}',
};

/** Render the first message for the agent. Paths are relative to the run dir, which is its cwd. */
export function renderPrompt(packet: WorkPacket, packageSha256: string, shape: string): string {
  const lines: string[] = [];
  const id = packet.identity;
  const setup = packet.setup_task !== undefined;
  lines.push(`# bungo work packet ${id.attempt_id}`, "");
  lines.push(
    setup
      ? `You are the **${packet.role}** for project setup, task \`${packet.setup_task}\`. ` +
          "The person leads this setup and you assist: what you write is a proposal, never their words or their choice."
      : `You are the **${packet.role}** for the **${packet.stage}** stage of story \`${packet.story}\`.`,
    "",
  );
  lines.push("## Task", "", packet.task, "");
  if (packet.goal) {
    lines.push(
      setup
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
        `Goal id: \`${packet.goal.id}\`. Decide every piece from this goal. There are no fixed copy or hook types.`,
        "If something about how to write it is unclear, do not ask the person: record it as an open question.",
        "",
      );
    }
  }
  lines.push("## Skills to read", "");
  if (packet.skills.length === 0) lines.push("None were composed for this role.", "");
  for (const skill of packet.skills) {
    lines.push(
      `- [${skill.axis}] \`${skill.id}\` (${skill.why}): read \`${skill.path}/${skill.entry}\` — tree sha256 \`${skill.tree_sha256}\``,
    );
  }
  lines.push(
    "",
    packet.setup_task === "voice-check"
      ? "Read exactly these copies. Where the voice and another skill disagree is what you report; do not settle it."
      : "Read exactly these copies. If two of them disagree, stop and report it as a blocker instead of choosing one.",
    "",
  );
  if (packet.hard_rules.length > 0) {
    lines.push("## Hard rules", "");
    for (const rule of packet.hard_rules) lines.push(`- (${rule.id}) ${rule.text}`);
    lines.push("");
  }
  lines.push("## Inputs", "");
  if (packet.inputs.length === 0) lines.push("None.");
  for (const input of packet.inputs)
    lines.push(`- ${input.name}: \`${input.path}\` — sha256 \`${input.sha256}\``);
  lines.push("");
  if (packet.review_targets.length > 0) {
    lines.push("## What you are reviewing", "");
    for (const target of packet.review_targets) {
      lines.push(
        `- role \`${target.role}\`, attempt \`${target.attempt_id}\`, tree sha256 \`${target.tree_sha256}\``,
      );
    }
    lines.push(
      "",
      "Copy these three values into `reviewed` exactly. A review counts only for the bytes it names.",
      "",
    );
  }
  lines.push("## Output", "");
  lines.push(
    `Write only inside \`${packet.output.dir}/\`. Anything written elsewhere is ignored and may fail the run.`,
  );
  lines.push(
    `Required: ${packet.output.required.map((f) => `\`${f}\``).join(", ")}. Optional: ${packet.output.optional.map((f) => `\`${f}\``).join(", ") || "none"}.`,
  );
  lines.push("No other files, no subfolders, no links.", "");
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
  );
  lines.push(
    JSON.stringify(
      {
        schema: "bungo-worker-result/v1",
        run_id: id.run_id,
        round: id.round,
        attempt: id.attempt,
        nonce: id.nonce,
        package_sha256: packageSha256,
        outcome: "done",
        artifacts: packet.output.required.map((path) => ({ path })),
        blockers: [],
      },
      null,
      2,
    ),
  );
  lines.push("```", "");
  lines.push(
    'Use outcome "blocked" with `blockers` filled in when you cannot finish. Do not start other agents.',
  );
  lines.push(
    "You cannot approve, adopt or publish anything: the host decides that after checking your files.",
    "",
  );
  return lines.join("\n");
}
