import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextStep } from "../src/core/next.ts";
import {
  type HcClient,
  type HcRunParams,
  type HcRunResult,
  type HcTerminal,
  HcRpcError,
  HcTransportError,
} from "../src/hc/client.ts";
import {
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdGoal,
  cmdLock,
  cmdNext,
  cmdRun,
  cmdSetup,
  type CommandResult,
  type Deps,
} from "../src/host/commands.ts";
import type { HumanInput } from "../src/host/human.ts";
import { type AnyRun, loadAnyRun, loadRun, type SetupRunFile } from "../src/host/runs.ts";
import { openProject } from "../src/host/project.ts";

export const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "sample-project",
);
export const STORY = "demo-story";

export class FakeHc implements HcClient {
  terminals: (HcTerminal & { params: HcRunParams })[] = [];
  calls: string[] = [];
  /** "refuse": hc answers with an error. "drop": the connection dies after hc started the terminal. "drop-before": it dies and nothing started. */
  failRun: null | "refuse" | "drop" | "drop-before" = null;
  failConnect = false;
  methods = ["hello", "terminal.run", "terminal.get", "terminal.list", "terminal.read"];

  hello() {
    this.calls.push("hello");
    return Promise.resolve({
      version: "fake",
      generation: 1,
      core_id: "fake-core",
      methods: this.methods,
    });
  }
  run(params: HcRunParams): Promise<HcRunResult> {
    this.calls.push("terminal.run");
    if (this.failRun === "refuse")
      return Promise.reject(new HcRpcError("spawn_failed", -32000, "could not start"));
    if (this.failRun === "drop-before")
      return Promise.reject(new HcTransportError("connection lost"));
    const terminal = {
      address: `t${this.terminals.length + 1}`,
      name: params.name,
      state: "live",
      status: "working" as string | null,
      turn: 0,
      labels: params.labels,
      exit_code: null,
      params,
    };
    this.terminals.push(terminal);
    if (this.failRun === "drop") return Promise.reject(new HcTransportError("connection lost"));
    return Promise.resolve({ ...terminal, first_message: { sent: true, started: true, turn: 0 } });
  }
  get(address: string): Promise<HcTerminal> {
    this.calls.push("terminal.get");
    const found = this.terminals.find((t) => t.address === address);
    return found
      ? Promise.resolve(found)
      : Promise.reject(new HcRpcError("not_found", -32000, "no such terminal"));
  }
  list(labels: Record<string, string>): Promise<HcTerminal[]> {
    this.calls.push("terminal.list");
    return Promise.resolve(
      this.terminals.filter((t) => Object.entries(labels).every(([k, v]) => t.labels[k] === v)),
    );
  }
  read() {
    return Promise.resolve({ text: "", complete: true });
  }
  interrupt() {
    return Promise.resolve();
  }
  kill() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
  /** Mark every terminal as having finished its turn. */
  finishAll(): void {
    for (const terminal of this.terminals) {
      terminal.status = "done";
      terminal.turn += 1;
    }
  }
}

export class FakeHuman implements HumanInput {
  interactive = true;
  said: string[] = [];
  asked: string[] = [];
  answers: string[];
  constructor(answers: string[] = []) {
    this.answers = answers;
  }
  say(line: string): void {
    this.said.push(line);
  }
  ask(question: string): Promise<string> {
    this.asked.push(question);
    return Promise.resolve(this.answers.shift() ?? "");
  }
}

export interface World {
  root: string;
  home: string;
  runsRoot: string;
  hc: FakeHc;
  human: FakeHuman;
  deps: Deps;
  cleanup: () => void;
}

/** Copy the sample project into a fresh temp dir and lock its skills. */
export function makeWorld(options: { lock?: boolean } = {}): World {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "bungo-test-"));
  const root = path.join(base, "project");
  const home = path.join(base, "home");
  const runsRoot = path.join(base, "runs");
  fs.cpSync(FIXTURE, root, { recursive: true });
  fs.mkdirSync(home);
  fs.mkdirSync(path.join(root, ".bungo"), { recursive: true });
  fs.writeFileSync(
    path.join(root, ".bungo", "config.json"),
    JSON.stringify({ runs_root: runsRoot }),
  );
  const hc = new FakeHc();
  const human = new FakeHuman();
  let tick = 0;
  let counter = 0;
  const deps: Deps = {
    cwd: root,
    env: {},
    home,
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)),
    randomHex: (length) => (counter++).toString(16).padStart(length, "0").slice(-length),
    connectHc: () =>
      hc.failConnect
        ? Promise.reject(new HcTransportError("hc is not reachable"))
        : Promise.resolve(hc),
    human,
  };
  if (options.lock !== false) cmdLock(deps, root, { check: false });
  return {
    root,
    home,
    runsRoot,
    hc,
    human,
    deps,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

export function candidateDir(world: World, runId: string): string {
  const run = loadAnyRun(openProject(world.root), runId);
  return path.join(run.run_dir, ...run.candidate_dir.split("/"));
}

export function writeCandidate(world: World, runId: string, name: string, value: unknown): void {
  fs.writeFileSync(
    path.join(candidateDir(world, runId), name),
    typeof value === "string" ? value : JSON.stringify(value, null, 2),
  );
}

export function resultFor(
  run: AnyRun,
  artifacts: string[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    schema: "bungo-worker-result/v1",
    run_id: run.run_id,
    round: run.round,
    attempt: run.attempt,
    nonce: run.nonce,
    package_sha256: run.package_sha256,
    outcome: "done",
    artifacts: artifacts.map((p) => ({ path: p })),
    blockers: [],
    ...overrides,
  };
}

export interface AgentScript {
  /** Verdict a reviewer returns. Defaults to pass. */
  verdict?: "pass" | "fail";
  /** Text that makes each draft unique. */
  text?: string;
  /**
   * For a reviewer that scores against the project's standard: what it says
   * about single bars. Bars not named here pass, with evidence from the
   * research when the bar is data-backed.
   */
  bars?: Record<string, { verdict: "pass" | "fail"; evidence?: { ref: string; shows: string }[] }>;
  /** For a reviewer: its own verdict on single targets, by role. */
  targets?: Record<string, "pass" | "fail">;
}

/** The source the fake researcher records, and so the only evidence a scored review may cite. */
export const RESEARCH_REF = "https://example.com/a";

interface FixtureBar {
  id: string;
  evidence_source?: string;
}

export function standardFile(world: World): string {
  return path.join(world.root, "story-rules", "setup", "standard.json");
}

export function sharedLayerFile(world: World): string {
  return path.join(world.root, "story-rules", "layers", "shared.json");
}

/** Change the shared layer of this world's project. */
export function editShared(world: World, change: (layer: Record<string, unknown>) => void): void {
  const layer = JSON.parse(fs.readFileSync(sharedLayerFile(world), "utf8")) as Record<
    string,
    unknown
  >;
  change(layer);
  fs.writeFileSync(sharedLayerFile(world), JSON.stringify(layer, null, 2));
}

function scoresFor(world: World, script: AgentScript): unknown[] {
  const standard = JSON.parse(fs.readFileSync(standardFile(world), "utf8")) as {
    bars: FixtureBar[];
  };
  return standard.bars.map((bar) => {
    const said = script.bars?.[bar.id];
    const verdict = said?.verdict ?? "pass";
    const evidence =
      said?.evidence ??
      (bar.evidence_source !== undefined && verdict === "pass"
        ? [{ ref: RESEARCH_REF, shows: "the fetched titles this draft was compared with" }]
        : undefined);
    return {
      bar: bar.id,
      verdict,
      notes: verdict === "pass" ? `${bar.id} holds for this draft` : `${bar.id} falls short here`,
      ...(evidence !== undefined ? { evidence } : {}),
    };
  });
}

/** Stand in for the agent: write a valid candidate for the run's role. */
export function playAgent(world: World, runId: string, script: AgentScript = {}): void {
  const run = loadRun(openProject(world.root), runId);
  const text = script.text ?? `${run.stage} ${run.role} round ${run.round}`;
  let file: string;
  let doc: unknown;
  switch (run.role) {
    case "researcher":
      file = "research.json";
      doc = {
        schema: "bungo-research/v1",
        goal_ref: run.goal_id,
        findings: [{ claim: text, sources: [{ ref: RESEARCH_REF, note: "primary" }] }],
      };
      break;
    case "trend-checker":
      file = "trend-check.json";
      doc = { schema: "trend-check/v1", spreading: true, evidence: [text] };
      break;
    case "writer":
      file = "draft.json";
      doc = {
        schema: "bungo-draft/v1",
        goal_ref: run.goal_id,
        pieces: [{ id: "p1", text, serves_goal: "the confirmed takeaway" }],
        open_questions: ["How should the closing line be worded?"],
      };
      break;
    case "reviewer":
    case "fact-checker": {
      const scored = run.standard_sha256 !== undefined && run.role === "reviewer";
      const barFailed = Object.values(script.bars ?? {}).some((b) => b.verdict === "fail");
      const verdict = script.verdict ?? (scored && barFailed ? "fail" : "pass");
      file = "review.json";
      doc = {
        schema: "bungo-review/v1",
        verdict,
        reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
          role,
          attempt_id,
          tree_sha256,
          ...(script.targets?.[role] !== undefined ? { verdict: script.targets[role] } : {}),
        })),
        ...(scored ? { scores: scoresFor(world, script) } : {}),
        findings: verdict === "fail" ? [{ target: "p1", problem: "does not serve the goal" }] : [],
        cards:
          verdict === "fail"
            ? [{ target: "p1", rewrite: "a tighter line", serves_goal: "the confirmed takeaway" }]
            : [],
      };
      break;
    }
    case "recommender":
      file = "recommendations.json";
      doc = {
        schema: "bungo-recommendations/v1",
        goal_ref: run.goal_id,
        items: [
          {
            question: "How should the closing line be worded?",
            serves_goal: "the confirmed desired action",
            default: {
              text: "Default closing line",
              rationale: "Matches what comparable pieces do",
            },
            sources: [{ ref: "https://example.com/a", note: "comparable piece" }],
            alternatives: [{ text: "Alternative closing line", rationale: "Shorter" }],
          },
        ],
      };
      break;
  }
  writeCandidate(world, runId, file, doc);
  writeCandidate(world, runId, "result.json", resultFor(run, [file]));
}

export const GOAL_ANSWERS = [
  "People who build small products alone",
  "Subscribe to the channel",
  "One thing they can try this week",
];

function runIdOf(result: CommandResult): string {
  return result.data["run_id"] as string;
}

export function nextStep(world: World): NextStep {
  return cmdNext(world.deps, world.root, STORY).data["next_action"] as NextStep;
}

/** Dispatch the next role, let the fake agent answer, and collect. Returns the run id. */
export async function dispatchAndCollect(world: World, script: AgentScript = {}): Promise<string> {
  const step = nextStep(world);
  if (step.kind !== "dispatch") throw new Error(`expected a dispatch step, got ${step.kind}`);
  const started = await cmdRun(world.deps, world.root, step.stage, STORY, {
    with: [],
    dryRun: false,
  });
  const runId = runIdOf(started);
  playAgent(world, runId, script);
  world.hc.finishAll();
  const collected = await cmdCollect(world.deps, world.root, runId, { offline: false });
  if (collected.exit !== 0) throw new Error(`collect failed: ${collected.text.join(" | ")}`);
  return runId;
}

/**
 * Drive the story forward with a well-behaved agent and an approving person
 * until `stop` says so. Returns the step it stopped at.
 */
export async function advance(
  world: World,
  stop: (step: NextStep) => boolean,
  limit = 80,
): Promise<NextStep> {
  for (let i = 0; i < limit; i++) {
    const step = nextStep(world);
    if (stop(step)) return step;
    if (step.kind === "dispatch") await dispatchAndCollect(world);
    else if (step.kind === "adopt") {
      const revision = cmdNext(world.deps, world.root, STORY).data["revision"] as number;
      cmdAdopt(world.deps, world.root, step.run_id, revision);
    } else if (step.kind === "human" && step.record === "goal") {
      world.human.answers.push(...GOAL_ANSWERS);
      await cmdGoal(world.deps, world.root, STORY, step.stage);
    } else if (step.kind === "human") {
      world.human.answers.push("Yes, go ahead with this.", "yes");
      await cmdApprove(world.deps, world.root, STORY, step.gate);
    } else throw new Error(`cannot advance past ${JSON.stringify(step)}`);
  }
  throw new Error("advance: limit reached");
}

/** Dispatch one setup task, let the fake agent write `doc` as `file`, and collect it. */
export async function assistAndCollect(
  world: World,
  task: string,
  file: string,
  doc: (run: SetupRunFile) => unknown,
  options: { skill?: string; story?: string } = {},
): Promise<{ runId: string; collected: CommandResult }> {
  const started = await cmdSetup(world.deps, world.root, "assist", { task, ...options });
  const runId = runIdOf(started);
  const run = loadAnyRun(openProject(world.root), runId) as SetupRunFile;
  writeCandidate(world, runId, file, doc(run));
  writeCandidate(world, runId, "result.json", resultFor(run, [file]));
  world.hc.finishAll();
  return { runId, collected: await cmdCollect(world.deps, world.root, runId, { offline: false }) };
}

/** Run the voice check with a reviewer that finds no contradiction, so the check is on record and current. */
export async function cleanVoiceCheck(world: World, skill?: string): Promise<string> {
  const { runId, collected } = await assistAndCollect(
    world,
    "voice-check",
    "voice-check.json",
    (run) => ({ schema: "bungo-voice-check/v1", voice: run.context.voice, flags: [] }),
    skill !== undefined ? { skill } : {},
  );
  if (collected.exit !== 0) throw new Error(`voice check failed: ${collected.text.join(" | ")}`);
  return runId;
}

export function readStory(world: World): { revision: number; records: Record<string, unknown>[] } {
  return JSON.parse(
    fs.readFileSync(path.join(world.root, "story-ledger", "stories", `${STORY}.json`), "utf8"),
  ) as {
    revision: number;
    records: Record<string, unknown>[];
  };
}
