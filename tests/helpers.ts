import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { digestJson } from "../src/core/digest.ts";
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
  /**
   * "refuse": hc answers with an error. "refuse-started": hc answers with an
   * error although the terminal started (hc 0.1.23, a registry save that
   * failed). "drop": the connection dies after hc started the terminal.
   * "drop-before": it dies and nothing started.
   */
  failRun: null | "refuse" | "refuse-started" | "drop" | "drop-before" = null;
  failConnect = false;
  /** The version `hello` reports. */
  version = "fake";
  /** How many of the next calls of each kind hc answers with `unavailable`. */
  unavailable = { get: 0, read: 0, list: 0, kill: 0 };
  /** `terminal.list` answers with an error that is not `unavailable`. */
  failList = false;
  methods = [
    "hello",
    "terminal.run",
    "terminal.get",
    "terminal.list",
    "terminal.read",
    "terminal.keys",
    "terminal.kill",
  ];
  /** What a new terminal says about itself. null: it reports nothing, like an agent sitting at a dialog. */
  startStatus: string | null = "working";
  /** Screens `terminal.read` returns, one per call; the last one repeats. */
  screens: string[] = [];
  /** Called with the screen index when keys are pressed, so a test can change what is on screen. */
  onKeys: ((address: string, keys: string[]) => void) | null = null;
  /** Stands in for the agent: called once the terminal exists. */
  onRun: ((params: HcRunParams, terminal: HcTerminal) => void) | null = null;
  pressed: { address: string; keys: string[] }[] = [];
  killed: string[] = [];
  private reads = 0;

  private busy(kind: "get" | "read" | "list" | "kill"): boolean {
    if (this.unavailable[kind] <= 0) return false;
    this.unavailable[kind] -= 1;
    return true;
  }
  hello() {
    this.calls.push("hello");
    return Promise.resolve({
      version: this.version,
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
      status: this.startStatus,
      turn: 0,
      labels: params.labels,
      exit_code: null,
      params,
    };
    this.terminals.push(terminal);
    if (this.failRun === "drop") return Promise.reject(new HcTransportError("connection lost"));
    if (this.failRun === "refuse-started")
      return Promise.reject(new HcRpcError("internal", -32603, "could not save the registry"));
    this.onRun?.(params, terminal);
    return Promise.resolve({ ...terminal, first_message: { sent: true, started: true, turn: 0 } });
  }
  get(address: string): Promise<HcTerminal> {
    this.calls.push("terminal.get");
    if (this.busy("get"))
      return Promise.reject(new HcRpcError("unavailable", -32000, "terminal is unavailable"));
    const found = this.terminals.find((t) => t.address === address);
    return found
      ? Promise.resolve(found)
      : Promise.reject(new HcRpcError("not_found", -32000, "no such terminal"));
  }
  list(labels: Record<string, string>): Promise<HcTerminal[]> {
    this.calls.push("terminal.list");
    if (this.failList) return Promise.reject(new HcRpcError("internal", -32603, "list failed"));
    if (this.busy("list"))
      return Promise.reject(new HcRpcError("unavailable", -32000, "registry is unavailable"));
    return Promise.resolve(
      this.terminals.filter((t) => Object.entries(labels).every(([k, v]) => t.labels[k] === v)),
    );
  }
  read() {
    this.calls.push("terminal.read");
    if (this.busy("read"))
      return Promise.reject(new HcRpcError("unavailable", -32000, "terminal is unavailable"));
    const text = this.screens[Math.min(this.reads, this.screens.length - 1)] ?? "";
    this.reads += 1;
    return Promise.resolve({ text, complete: true });
  }
  keys(address: string, keys: string[]) {
    this.calls.push("terminal.keys");
    this.pressed.push({ address, keys });
    this.onKeys?.(address, keys);
    return Promise.resolve();
  }
  interrupt() {
    return Promise.resolve();
  }
  kill(address: string) {
    if (this.busy("kill"))
      return Promise.reject(new HcRpcError("unavailable", -32000, "terminal is unavailable"));
    this.killed.push(address);
    const found = this.terminals.find((t) => t.address === address);
    if (found) found.state = "finished";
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

/** The zone the tests show times in, so output does not depend on the machine. */
export const TEST_ZONE = "Asia/Taipei";

export interface World {
  root: string;
  home: string;
  runsRoot: string;
  hc: FakeHc;
  human: FakeHuman;
  /** Progress lines a long command printed. */
  progress: string[];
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
  const progress: string[] = [];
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
    sleep: () => Promise.resolve(),
    progress: (line) => {
      progress.push(line);
    },
    timeZone: TEST_ZONE,
  };
  if (options.lock !== false) cmdLock(deps, root, { check: false });
  return {
    root,
    home,
    runsRoot,
    hc,
    human,
    progress,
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

/**
 * The result.json the prompt asks for: the worker's outcome and nothing the
 * host knows. The host binds it to the attempt it dispatched.
 */
export const BARE_RESULT = { outcome: "done", blockers: [] };

/**
 * A digest copied the way a real agent once copied one: five hex digits
 * dropped from the middle, 59 characters left.
 */
export function slipped(digest: string): string {
  return `${digest.slice(0, 33)}${digest.slice(38)}`;
}

/** A result.json as older prompts asked for it, every identity value repeated. */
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
      // Repeats what an older prompt asked for: values equal to the host's are still accepted.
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
      // As the prompt asks: a role is named only to give it a verdict of its own.
      doc = {
        verdict,
        reviewed: run.review_targets.flatMap(({ role }) =>
          script.targets?.[role] !== undefined ? [{ role, verdict: script.targets[role] }] : [],
        ),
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
    default:
      throw new Error(`the staged path has no role "${run.role}"`);
  }
  writeCandidate(world, runId, file, doc);
  writeCandidate(world, runId, "result.json", BARE_RESULT);
}

/** The three answers of a goal, without the confirmation that follows them. */
export const GOAL_WORDS = [
  "People who build small products alone",
  "Subscribe to the channel",
  "One thing they can try this week",
];

/** What a person types for a goal: the three answers, then `y` to record. */
export const GOAL_ANSWERS = [...GOAL_WORDS, "y"];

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
  writeCandidate(world, runId, "result.json", BARE_RESULT);
  world.hc.finishAll();
  return { runId, collected: await cmdCollect(world.deps, world.root, runId, { offline: false }) };
}

/**
 * A principles review with one verdict per edit (D-59): every edit passes
 * unless `fail` names it; a failed edit gets a finding. The overall verdict
 * is pass when at least one edit passes.
 */
export function principlesReview(
  run: SetupRunFile,
  fail: readonly string[] = [],
  problem = "it says more than the person said",
): unknown {
  const ids = run.context.edit_ids ?? [];
  const verdicts = ids.map((id) => ({ id, verdict: fail.includes(id) ? "fail" : "pass" }));
  const anyPass = verdicts.some((v) => v.verdict === "pass");
  return {
    schema: "bungo-review/v1",
    verdict: ids.length === 0 ? (fail.length > 0 ? "fail" : "pass") : anyPass ? "pass" : "fail",
    reviewed: run.review_targets.map(({ role, attempt_id, tree_sha256 }) => ({
      role,
      attempt_id,
      tree_sha256,
    })),
    edits: verdicts,
    findings: fail.map((target) => ({ target, problem })),
    cards: [],
  };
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

// ---------------------------------------------------------------------------
// The draft loop
// ---------------------------------------------------------------------------

/** The sample story that is written with the draft loop only: every optional module is off for it. */
export const QUICK = "quick-story";

export const SETUP_GOAL_ANSWERS = [
  "demo channel",
  "en",
  "Solo builders",
  "Reply with their own example",
  "One idea to try this week",
  "y",
];

/** Record the project's default goal, as a person at a terminal would. */
export async function recordSetupGoal(world: World): Promise<void> {
  world.human.answers.push(...SETUP_GOAL_ANSWERS);
  await cmdSetup(world.deps, world.root, "goal", {});
}

export const DIRECTIONS = [
  {
    id: "d1",
    label: "open on the habit",
    change: "Start with the habit itself instead of the problem.",
  },
  { id: "d2", label: "one example, slower", change: "Keep one example and give it room." },
  { id: "d3", label: "plainer close", change: "End on the action, without the summary line." },
];

export interface DraftScript {
  /** Text that makes the variants of each round unique. */
  text?: string;
  /** How many variants the writer hands in. */
  variants?: number;
  /** Make the reviewer hand in a review the host rejects. */
  badReview?: boolean;
  /**
   * What the fake agent repeats of what the host knows. "none" (the default)
   * is what the prompt asks for: no schema, goal, reaction, review target,
   * run id, attempt, nonce or digest. "exact" repeats all of them as older
   * prompts asked; "slip" repeats them with every digest cut to 59
   * characters, the way a real agent once copied one.
   */
  echo?: "none" | "exact" | "slip";
  /** Steps the fake agent has played, in order. */
  played?: string[];
  /** The complete text of each variant, in order, instead of the made-up ones. */
  texts?: string[];
  /** What the writer was not sure about; nothing without it. */
  openQuestions?: string[];
  /** The reviewer's directions, in place of DIRECTIONS. */
  directions?: unknown[];
  /** What the extractor hands in for a reaction; without it, one question per field and no entry. */
  extraction?: (feel: { reaction: string; words: string }) => unknown;
  /**
   * What the fake reframer hands in, given the words it was handed. Without
   * it the reframer says there is nothing to reframe.
   */
  reframe?: (reframe: { from: string; parts: { part: string; text: string }[] }) => unknown;
  /** How the reviewer says every entry of the person's feedback was answered. */
  answered?: "answered" | "partly" | "not";
  /** The rhetorical lines the reviewer reports, when an entry needs source quotes. */
  rhetoric?: unknown[];
  /** Leave what the reviewer says about the person's feedback out of the review. */
  noFeedback?: boolean;
  /** The reader card the brief step hands in, instead of the made-up one. */
  reader?: Record<string, unknown>;
  /** The claims the brief step hands in; none unless a test gives them. */
  claims?: unknown[];
  /** Make the brief step hand in a brief the host rejects. */
  badBrief?: boolean;
  /** What the reviewer says each variant gives the reader, instead of one paragraph that gains. */
  readerValue?: (variant: { id: string; text: string }) => unknown;
  /** Leave what the reviewer says about the reader out of the review. */
  noReaderValue?: boolean;
  /**
   * What the fill step hands in for the gaps it is given: its `fill.json`, and
   * the copies of the sources it saved, by file name. Without it, every gap is
   * filled with one passage from one saved page.
   */
  fetch?: (gaps: FakeGap[], attempt: number) => { doc: unknown; files?: Record<string, string> };
  /**
   * When the round has a base draft: what each variant (by index) says it
   * removed or rewrote of it. Without it, every variant lists nothing; with
   * `noBaseChanges` the writer leaves the list out.
   */
  baseChanges?: (index: number) => unknown[];
  noBaseChanges?: boolean;
  /** When the round has a base draft: what the reviewer says per variant; null leaves it out. */
  baseDraftNote?: ((variant: string) => unknown) | null;
  /** The claims the re-check hands in; without it, every gap is explained by its first fetched passage. */
  recheck?: (
    asked: { material: string; gaps: { id: string }[] },
    fetched: { id: string; passages: { quote: string }[] }[],
  ) => unknown[];
}

/** A gap as the fake fill agent reads it from its packet. */
export interface FakeGap {
  id: string;
  claim: string;
  who: string | null;
  missing: string;
  get: string | null;
}

/** The made-up source the fake fill agent fetches from when a test gives none. */
export const FETCHED_URL = "https://example.com/the-original-post";
/** What the fake fill agent's saved page says about a gap. */
export const fetchedLine = (id: string): string =>
  `On ${id}, the author spells it out: write the first line of tomorrow's work, then close the laptop.`;

/** A well-formed fetch: one saved page with a line per gap, and one passage per gap quoting it. */
export function fetchAll(gaps: readonly { id: string }[]): {
  doc: unknown;
  files: Record<string, string>;
} {
  return {
    doc: {
      schema: "bungo-fill/v1",
      sources: [
        {
          id: "s1",
          url: FETCHED_URL,
          title: "The original post",
          kind: "page",
          retrieved_at: "2026-01-01",
          snapshot: "source-1.txt",
        },
      ],
      gaps: gaps.map((gap) => ({
        id: gap.id,
        status: "filled",
        passages: [{ source: "s1", quote: fetchedLine(gap.id), where: "second paragraph" }],
      })),
    },
    files: {
      "source-1.txt": `The original post\n\n${gaps.map((gap) => fetchedLine(gap.id)).join("\n\n")}\n`,
    },
  };
}

/** The reader card the fake brief step writes when a test gives none. */
export const READER = {
  who: "Solo builders who ship small products on their own",
  knows: ["What it is like to lose a morning to getting started"],
  takeaways: ["One habit they can try tonight"],
  basis: "The goal says who it is for; the takeaway is my reading of the notes.",
};

interface DraftPacketFile {
  identity: { run_id: string; round: number; attempt: number; nonce: string };
  goal: { id: string } | null;
  draft?: {
    step: string;
    round: number;
    feedback?: {
      entries: { id: string; field: string; anchor?: { requires_source_quote: boolean } }[];
    };
    brief?: { input: string };
    material?: { input: string; kind: string }[];
    fill?: { gaps: FakeGap[] };
    recheck?: { input: string; material: string; gaps: { id: string }[] };
    reframe?: { terms: { id: string }[] };
  };
  feel?: { reaction: string; words: string };
  reframe?: { from: string; parts: { part: string; text: string }[] };
  output: { dir: string };
  review_targets: { role: string; attempt_id: string; tree_sha256: string }[];
  standard?: { bars: { id: string }[] };
  inputs: { name: string; path: string }[];
}

/** Stand in for the agent of one draft step: read the packet in its cwd, write a valid candidate. */
export function playDraftStep(cwd: string, script: DraftScript = {}): boolean {
  const packetFile = path.join(cwd, "packet", "work-packet.json");
  const text = fs.readFileSync(packetFile, "utf8");
  const packet = JSON.parse(text) as DraftPacketFile;
  if (!packet.draft) return false;
  const step = packet.draft.step;
  script.played?.push(step);
  const dir = path.join(cwd, ...packet.output.dir.split("/"));
  const label = `${script.text ?? "draft"} round ${packet.draft.round}`;
  const hasBase = (packet.draft.material ?? []).some((m) => m.kind === "base-draft");
  const variants = (): { id: string; text: string }[] => {
    const input = packet.inputs.find((i) => i.name === "write/variants.json");
    if (!input) return [];
    const doc = JSON.parse(fs.readFileSync(path.join(cwd, ...input.path.split("/")), "utf8")) as {
      variants: { id: string; text: string }[];
    };
    return doc.variants;
  };
  const variantIds = (): string[] => variants().map((v) => v.id);
  let file: string;
  let doc: unknown;
  switch (step) {
    case "brief":
      file = "brief.json";
      doc = {
        schema: "bungo-brief/v1",
        goal_ref: packet.goal?.id ?? null,
        reader: script.badBrief === true ? { who: "" } : (script.reader ?? READER),
        claims: script.claims ?? [],
      };
      break;
    case "fill": {
      const gaps = packet.draft.fill?.gaps ?? [];
      const made = script.fetch?.(gaps, packet.identity.attempt) ?? fetchAll(gaps);
      for (const [name, body] of Object.entries(made.files ?? {}))
        fs.writeFileSync(path.join(dir, name), body);
      file = "fill.json";
      doc = made.doc;
      break;
    }
    case "recheck": {
      const asked = packet.draft.recheck ?? { input: "fill", material: "", gaps: [] };
      const input = packet.inputs.find((i) => i.name === asked.input);
      const view = input
        ? (JSON.parse(fs.readFileSync(path.join(cwd, ...input.path.split("/")), "utf8")) as {
            gaps: { id: string; passages: { quote: string }[] }[];
          })
        : { gaps: [] };
      file = "recheck.json";
      doc = {
        schema: "bungo-recheck/v1",
        claims:
          script.recheck?.(asked, view.gaps) ??
          asked.gaps.map((gap) => ({
            id: gap.id,
            status: "explained",
            material: asked.material,
            quote: view.gaps.find((g) => g.id === gap.id)?.passages[0]?.quote ?? "",
          })),
      };
      break;
    }
    case "research":
      file = "research.json";
      doc = {
        schema: "bungo-research/v1",
        goal_ref: packet.goal?.id ?? null,
        findings: [{ claim: label, sources: [{ ref: RESEARCH_REF, note: "primary" }] }],
      };
      break;
    case "outline":
      file = "outline.json";
      doc = {
        schema: "bungo-outline/v1",
        angle: `the angle of ${label}`,
        beats: [{ id: "b1", says: "the habit" }],
        kept_from_material: null,
      };
      break;
    case "write":
      file = "variants.json";
      doc = {
        schema: "bungo-variants/v1",
        goal_ref: packet.goal?.id ?? null,
        variants: Array.from({ length: script.variants ?? 2 }, (_unused, i) => ({
          id: `v${i + 1}`,
          approach: `approach ${i + 1} of ${label}`,
          text:
            script.texts?.[i] ??
            `Variant ${i + 1} text, ${label}.\nSecond line of variant ${i + 1}.`,
          ...(hasBase && script.noBaseChanges !== true
            ? { changes_from_base: script.baseChanges?.(i) ?? [] }
            : {}),
        })),
        open_questions: script.openQuestions ?? [],
      };
      break;
    case "fact-check":
      file = "fact-check.json";
      doc = {
        schema: "bungo-fact-check/v1",
        reviewed: packet.review_targets,
        claims: [
          {
            variant: variantIds()[0],
            sentence: "Starting is the expensive part.",
            status: "unsupported",
            source: null,
            note: "no source says this",
          },
        ],
      };
      break;
    default: {
      const entries = script.noFeedback === true ? [] : (packet.draft.feedback?.entries ?? []);
      file = "review.json";
      doc = {
        schema: "bungo-draft-review/v1",
        reviewed: packet.review_targets,
        principles: { fit: "partly", notes: `the principles mostly fit, ${label}` },
        goal: { fit: "yes", notes: "the content serves the goal" },
        variants: variantIds().map((id) => ({ id, notes: `${id} reads cleanly` })),
        directions: script.badReview === true ? [] : (script.directions ?? DIRECTIONS),
        ...(packet.standard
          ? { bars: packet.standard.bars.map((b) => ({ bar: b.id, notes: `${b.id}: close` })) }
          : {}),
        ...(packet.draft.brief && script.noReaderValue !== true
          ? {
              reader_value: variants().map(
                (variant) =>
                  script.readerValue?.(variant) ?? {
                    variant: variant.id,
                    paragraphs: [
                      {
                        starts: variant.text.split("\n")[0],
                        gain: "yes",
                        note: `${variant.id} opens on something the reader can use`,
                      },
                    ],
                    rejected: [],
                  },
              ),
            }
          : {}),
        ...(hasBase && script.baseDraftNote !== null
          ? {
              base_draft: variantIds().map(
                (id) =>
                  script.baseDraftNote?.(id) ?? {
                    variant: id,
                    notes: `${id} kept the base draft where nothing asked for a change`,
                  },
              ),
            }
          : {}),
        ...(entries.length > 0
          ? {
              feedback: entries.map((entry) => ({
                entry: entry.id,
                variants: variantIds().map((id) => ({
                  id,
                  answered: script.answered ?? "partly",
                  note: `${id} on ${entry.id}`,
                })),
              })),
            }
          : {}),
        ...(entries.some((entry) => entry.anchor?.requires_source_quote === true)
          ? { rhetoric: script.rhetoric ?? [] }
          : {}),
        ...((packet.draft.reframe?.terms ?? []).length > 0
          ? {
              reframe: (packet.draft.reframe?.terms ?? []).map((term) => ({
                term: term.id,
                variants: variantIds().map((id) => ({
                  id,
                  answered: script.answered ?? "partly",
                  note: `${id} on ${term.id}`,
                })),
              })),
            }
          : {}),
      };
    }
  }
  writeResult(dir, packet, text, file, echoed(doc, script.echo ?? "none"), script.echo ?? "none");
  return true;
}

/** A doc as the fake agent hands it in, with what it repeats of the host's ids per `echo`. */
function echoed(doc: unknown, echo: "none" | "exact" | "slip"): unknown {
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) return doc;
  const out = { ...(doc as Record<string, unknown>) };
  if (echo === "none") {
    for (const key of ["schema", "goal_ref", "reaction", "reviewed"]) delete out[key];
  } else if (echo === "slip" && Array.isArray(out["reviewed"])) {
    out["reviewed"] = (out["reviewed"] as { tree_sha256: string }[]).map((target) => ({
      ...target,
      tree_sha256: slipped(target.tree_sha256),
    }));
  }
  return out;
}

function writeResult(
  dir: string,
  packet: DraftPacketFile,
  packetText: string,
  file: string,
  doc: unknown,
  echo: "none" | "exact" | "slip",
): void {
  fs.writeFileSync(path.join(dir, file), JSON.stringify(doc, null, 2));
  const packageSha256 = digestJson(JSON.parse(packetText));
  fs.writeFileSync(
    path.join(dir, "result.json"),
    JSON.stringify(
      echo === "none"
        ? BARE_RESULT
        : {
            schema: "bungo-worker-result/v1",
            run_id: packet.identity.run_id,
            round: packet.identity.round,
            attempt: packet.identity.attempt,
            nonce: echo === "slip" ? packet.identity.nonce.slice(0, 29) : packet.identity.nonce,
            package_sha256: echo === "slip" ? slipped(packageSha256) : packageSha256,
            outcome: "done",
            artifacts: [{ path: file }],
            blockers: [],
          },
    ),
  );
}

/** One short question per field: what an extractor hands in when the words hold nothing it can use. */
export const FIELD_QUESTIONS = [
  { field: "material_reading", question: "What is this piece about, as you read the material?" },
  { field: "rationale", question: "Why that one?" },
  { field: "rhetoric", question: "Any rhetoric you want, or want kept out?" },
  { field: "own_version", question: "Did you have a line of your own in mind?" },
  { field: "blind_spots", question: "Anything you have not seen that we should check?" },
];

/** Stand in for the extractor of `bungo feel`: read the packet in its cwd, write a candidate. */
export function playFeelStep(cwd: string, script: DraftScript = {}): boolean {
  const text = fs.readFileSync(path.join(cwd, "packet", "work-packet.json"), "utf8");
  const packet = JSON.parse(text) as DraftPacketFile;
  if (!packet.feel) return false;
  script.played?.push("extract");
  const echo = script.echo ?? "none";
  const doc =
    script.extraction?.(packet.feel) ??
    echoed(
      {
        schema: "bungo-feedback-extract/v1",
        reaction: packet.feel.reaction,
        entries: [],
        questions: FIELD_QUESTIONS,
      },
      echo,
    );
  writeResult(
    path.join(cwd, ...packet.output.dir.split("/")),
    packet,
    text,
    "feedback.json",
    doc,
    echo,
  );
  return true;
}

/** What a reframer hands in when it finds nothing vague in the words. */
export const NOTHING_TO_REFRAME = {
  reframe: "none",
  reason: "already_specific",
  note: "The words say what to change.",
};

/** Stand in for the reframer: read the packet in its cwd, write a candidate. */
export function playReframeStep(cwd: string, script: DraftScript = {}): boolean {
  const text = fs.readFileSync(path.join(cwd, "packet", "work-packet.json"), "utf8");
  const packet = JSON.parse(text) as DraftPacketFile;
  if (!packet.reframe) return false;
  script.played?.push("reframe");
  const echo = script.echo ?? "none";
  const doc = script.reframe?.(packet.reframe) ?? NOTHING_TO_REFRAME;
  writeResult(
    path.join(cwd, ...packet.output.dir.split("/")),
    packet,
    text,
    "reframe.json",
    doc,
    echo,
  );
  return true;
}

/**
 * Let a well-behaved fake agent answer every draft step as soon as its
 * terminal starts, and the extractor and the reframer of `bungo feel` too.
 * Other runs are left to the test.
 */
export function draftAgent(world: World, script: DraftScript = {}): DraftScript {
  world.hc.onRun = (params, terminal) => {
    if (
      playDraftStep(params.cwd, script) ||
      playFeelStep(params.cwd, script) ||
      playReframeStep(params.cwd, script)
    )
      terminal.status = "done";
  };
  return script;
}

/** Change one layer file of this world's project. */
export function editLayer(
  world: World,
  rel: string,
  change: (layer: Record<string, unknown>) => void,
): void {
  const file = path.join(world.root, "story-rules", "layers", rel);
  const layer = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
  change(layer);
  fs.writeFileSync(file, JSON.stringify(layer, null, 2));
}

export function readStoryOf(
  world: World,
  id: string,
): {
  revision: number;
  topic?: string;
  material?: Record<string, unknown>[];
  records: Record<string, unknown>[];
} {
  return JSON.parse(
    fs.readFileSync(path.join(world.root, "story-ledger", "stories", `${id}.json`), "utf8"),
  ) as {
    revision: number;
    topic?: string;
    material?: Record<string, unknown>[];
    records: Record<string, unknown>[];
  };
}

/** The packet the host wrote for a run, read from the run's own dir. */
export function packetOf(world: World, runId: string): Record<string, unknown> {
  const run = loadAnyRun(openProject(world.root), runId);
  return JSON.parse(
    fs.readFileSync(path.join(run.run_dir, "packet", "work-packet.json"), "utf8"),
  ) as Record<string, unknown>;
}

export function promptOf(world: World, runId: string): string {
  const run = loadAnyRun(openProject(world.root), runId);
  return fs.readFileSync(path.join(run.run_dir, "packet", "prompt.md"), "utf8");
}

/** Where the feedback fixtures are: what a person really said about a round, and made-up source material. */
export const FEEDBACK_FIXTURES = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "feedback",
);

export function feedbackFixture(name: string): string {
  return fs.readFileSync(path.join(FEEDBACK_FIXTURES, name), "utf8");
}

/** Route the extractor of `bungo feel` in this world's project. The sample project routes none. */
export function routeExtractor(world: World): void {
  editShared(world, (layer) => {
    (layer["routing"] as Record<string, unknown>)["feel.extractor"] = {
      kind: "claude",
      model: "example-reading-model",
      effort: "medium",
    };
  });
}

export function readVoiceLog(world: World): Record<string, unknown>[] {
  const file = path.join(world.root, "story-rules", "setup", "voice-log.json");
  return fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as { entries: Record<string, unknown>[] }).entries
    : [];
}

/** What the script agent was handed, per step, the last time each step ran. */
export interface ScriptAgentSeen {
  inputs: Record<string, string[]>;
  episodes: Record<string, number | null>;
  /** The prompt each rewrite and align step was given, as the host wrote it. */
  prompts: Record<string, string>;
}

/**
 * Stand in for the agents of a series bible and of a rewrite: the series
 * and series-review steps hand in an invented two-episode bible about a
 * night bakery, the rewrite step a script (one scene when it iterates on a
 * previous script, two otherwise) and the align step an alignment that
 * covers every transition of that script, with continuity when the packet
 * binds the rewrite to a series. Draft steps are played as draftAgent does.
 */
export function scriptAgent(world: World): ScriptAgentSeen {
  const seen: ScriptAgentSeen = { inputs: {}, episodes: {}, prompts: {} };
  let scenes: { id: string }[] = [];
  world.hc.onRun = (params, terminal) => {
    const packet = JSON.parse(
      fs.readFileSync(path.join(params.cwd, "packet", "work-packet.json"), "utf8"),
    ) as {
      draft?: { step: string; rewrite?: { series?: { episode: number } } };
      output: { dir: string };
      goal: { id: string } | null;
      inputs: { name: string; path: string }[];
    };
    const step = packet.draft?.step;
    const dir = path.join(params.cwd, ...packet.output.dir.split("/"));
    const goalRef = packet.goal?.id ?? null;
    const names = packet.inputs.map((i) => i.name);
    const write = (name: string, doc: unknown): void => {
      fs.writeFileSync(path.join(dir, name), JSON.stringify(doc, null, 2));
      fs.writeFileSync(path.join(dir, "result.json"), JSON.stringify(BARE_RESULT));
      terminal.status = "done";
    };
    if (step === "series") {
      // A later bible is a revised one: its logline changes, so its digest does.
      const round = (packet.draft as { round?: number }).round ?? 1;
      write("bible.json", {
        schema: "bungo-series/v1",
        goal_ref: goalRef,
        logline: `A night bakery runs on a schedule nobody in the street ever sees${round > 1 ? ` (revision ${round})` : ""}`,
        episodes: [
          { n: 1, hook: "The dough is alive before the baker is", owns: ["the starter wakes"] },
          { n: 2, hook: "An oven that never cools", owns: ["the deck oven holds its heat"] },
        ],
        space: "One narrow bakery, the proofing shelf at the back and the oven at the front",
        handoffs: ["Episode 1 ends at the oven door; episode 2 opens at the oven door"],
        facts: "By reference to the story's material",
      });
      return;
    }
    if (step === "series-review") {
      write("series-review.json", {
        schema: "bungo-series-review/v1",
        goal_ref: goalRef,
        fit: "yes",
        notes: "The arc holds.",
        findings: [],
      });
      return;
    }
    if (step === "rewrite" || step === "align") {
      seen.inputs[step] = names;
      seen.episodes[step] = packet.draft?.rewrite?.series?.episode ?? null;
      seen.prompts[step] = fs.readFileSync(path.join(params.cwd, "packet", "prompt.md"), "utf8");
      const bound = packet.draft?.rewrite?.series !== undefined;
      if (step === "rewrite") {
        const iterating = names.includes("previous-script");
        const written = iterating
          ? [
              {
                id: "scene-1",
                picture: "The proofing shelf in one long shot",
                voiceover: "Before the street wakes, the dough is already rising.",
                timing_seconds: "12",
                on_screen: "Rising",
              },
            ]
          : [
              {
                id: "scene-1",
                picture: "A dark street, one lit window",
                voiceover: "Before the street wakes, the dough is already rising.",
                timing_seconds: "7",
                on_screen: "Rising",
              },
              {
                id: "scene-2",
                picture: "Flour on a scale, the oven door ahead",
                voiceover: "Then the baker weighs the morning, one loaf at a time.",
                timing_seconds: "8",
                on_screen: null,
              },
            ];
        scenes = written;
        write("script.json", { schema: "bungo-script/v1", goal_ref: goalRef, scenes: written });
        return;
      }
      const ids = [null, ...scenes.map((s) => s.id), null];
      write("alignment.json", {
        schema: "bungo-alignment/v1",
        goal_ref: goalRef,
        voice: {
          fit: "yes",
          notes: "Short sentences, plain words.",
          markers: [
            {
              marker: "short declarative sentences",
              found: "Before the street wakes, the dough is already rising.",
              note: "",
            },
          ],
        },
        goal: { fit: "yes", notes: "One place, one night." },
        facts: { kept: [], missing: [], invented: [] },
        visuals: { mismatches: [] },
        left_out: [],
        fluency: {
          fit: "yes",
          notes: "Reads aloud in order.",
          breaks: [],
          transitions: ids.slice(0, -1).map((from, i) => ({
            from,
            to: ids[i + 1] ?? null,
            holds: "yes",
            note: "Carries.",
          })),
        },
        ...(bound
          ? { continuity: { fit: "yes", notes: "Opens where the last one ended.", breaks: [] } }
          : {}),
      });
      return;
    }
    if (playDraftStep(params.cwd) || playFeelStep(params.cwd)) terminal.status = "done";
  };
  return seen;
}
