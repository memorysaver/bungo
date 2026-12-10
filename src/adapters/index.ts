/**
 * Agent adapters: turn {model, effort, permissions} into the argv of one agent
 * CLI, always in interactive mode. An adapter never swaps the model, never
 * falls back to another agent, and never claims an isolation it cannot give:
 * the write boundary is enforced by the host when it checks the candidate dir.
 *
 * Nobody sits at a worker's terminal, so every adapter passes its CLI's flag
 * for running without permission prompts. The flag names were read from each
 * CLI's own `--help`. A worker runs in a run dir the host made for it, and
 * the host reads nothing but its candidate dir.
 */
import { configError } from "../core/errors.ts";

export type PermissionMode = "auto" | "acceptEdits" | "bypassPermissions";

/** The permission modes a route may name. */
export const PERMISSION_MODES: readonly PermissionMode[] = [
  "auto",
  "acceptEdits",
  "bypassPermissions",
];

/**
 * The mode used when a route names none. Auto approves edits and safe
 * commands in the run dir; it never silently turns on bypass mode.
 */
export const DEFAULT_PERMISSION_MODE: PermissionMode = "auto";

/** Resolve a route's permission mode, or the safe default when it names none. */
export function resolvePermissionMode(value: unknown): PermissionMode {
  if (value === undefined) return DEFAULT_PERMISSION_MODE;
  if (typeof value === "string" && (PERMISSION_MODES as readonly string[]).includes(value))
    return value as PermissionMode;
  throw configError(
    "invalid_route",
    `permission_mode must be one of ${PERMISSION_MODES.map((m) => `"${m}"`).join(", ")}; bungo does not substitute another mode.`,
  );
}

export interface AgentPermissions {
  /**
   * "agent-default" passes no sandbox flag at all, so a project's own launcher
   * rules stay in force. The other values ask the agent CLI for its sandbox,
   * where it has one; they are extra, not the boundary.
   */
  sandbox: "agent-default" | "workspace-write" | "read-only";
  /** Whether the role may search the web. */
  network: boolean;
}

export interface AgentLaunch {
  model: string;
  effort: string;
  /** How the agent may act without asking; resolved by the host, default auto. */
  permissionMode?: PermissionMode;
  permissions: AgentPermissions;
  /** First message, delivered as the agent's initial interactive prompt. */
  firstMessage: string;
  /**
   * The run dir the agent starts in. The host made it for this run. An
   * adapter may tell its CLI to trust exactly this folder, and nothing else.
   */
  cwd: string;
}

/**
 * A dialog an agent CLI may open before it reads its first message, which
 * the host is allowed to answer for the run dir it created. It is a list of
 * options with a cursor. The host chooses `option` only when the cursor is
 * seen on it: some CLIs put the cursor on "No, exit" first, and a list may
 * wrap around, so the same keys pressed twice can land on another option.
 * Screen text is matched without regard to case, with whitespace runs read
 * as one space.
 */
export interface StartupDialog {
  /** Text that is on screen while the dialog is open. */
  text: string;
  /** The option that trusts the run dir, as it reads on screen. */
  option: string;
  /** The mark in front of the option the cursor is on, e.g. "❯". */
  cursor: string;
  /** Keys that move the cursor to the next option. */
  move: string[];
  /** Keys that choose the option the cursor is on. */
  keys: string[];
}

/**
 * Text of the folder-trust and permission dialogs the agent CLIs bungo knows
 * open at startup. Such a dialog waits for a person, and nobody sits at a
 * worker's terminal: when one is on screen and the adapter has no answer for
 * it, or the answer does not close it, the run fails at once instead of
 * waiting out the start timeout. Matched without regard to case.
 */
export const TRUST_PROMPT_TEXTS = [
  "trust this folder",
  "quick safety check",
  "do you trust the contents",
  "do you trust the files",
];

export interface NativeDiscovery {
  /** Instruction files the agent loads from the cwd and every ancestor directory. */
  ancestorFiles: string[];
  /** Skill folders the agent discovers in the cwd and every ancestor directory. */
  ancestorDirs: string[];
  /** Files and folders under the home directory the agent loads on its own. */
  homePaths: string[];
}

export interface AgentAdapter {
  kind: string;
  buildArgv(launch: AgentLaunch): string[];
  discovery: NativeDiscovery;
  /** The CLI's flag for running without permission prompts, as its `--help` names it. */
  unattendedFlag: string;
  /** The "trust this folder" dialog of the CLI, when it has one the host may confirm. */
  trustDialog?: StartupDialog;
}

/** Effort value meaning "the model id already says it"; adapters emit no effort flag for it. */
export const MODEL_ENCODED = "model-encoded";

/**
 * Variables that would let a worker reach the hc API or mistake itself for
 * the host. They are blanked in the worker's environment. This lowers the
 * chance of accidents; it is not a sandbox.
 */
export const SCRUBBED_ENV = [
  "HC_SOCKET",
  "HC_SESSION",
  "HC_TERMINAL_ID",
  "HC_PARENT",
  "BUNGO_PROJECT",
];

function requireValue(kind: string, name: string, value: string): void {
  if (value.trim() === "")
    throw configError("invalid_route", `${kind}: ${name} is required; bungo does not pick one.`);
}

const claude: AgentAdapter = {
  kind: "claude",
  buildArgv(launch) {
    requireValue("claude", "model", launch.model);
    requireValue("claude", "effort", launch.effort);
    if (launch.permissions.sandbox !== "agent-default") {
      throw configError(
        "sandbox_unsupported",
        'claude: no filesystem sandbox flag is used by this adapter. Use sandbox "agent-default"; the host checks the candidate dir.',
      );
    }
    const mode = resolvePermissionMode(launch.permissionMode);
    const argv =
      mode === "bypassPermissions"
        ? ["claude", "--dangerously-skip-permissions", "--model", launch.model]
        : ["claude", "--permission-mode", mode, "--model", launch.model];
    if (launch.effort !== MODEL_ENCODED) argv.push("--effort", launch.effort);
    // `--` ends the options, so the first message is never read as the value
    // of a variadic flag (Claude Code's --allowedTools takes several). Proven
    // through hc with Claude Code 2.1.336: the prompt after `--` arrives as
    // the first message.
    argv.push("--", launch.firstMessage);
    return argv;
  },
  unattendedFlag: "--permission-mode",
  // Claude Code opens its folder-trust dialog in a new folder even with
  // --permission-mode auto, and its --help names no flag or setting
  // that skips it in an interactive session (only -p does, which bungo never
  // uses). The cursor starts on "No, exit" and the list wraps, so the host
  // moves it down until it is on the trust option, then presses enter.
  // Read from Claude Code 2.1.335; only in the terminal of the run dir the
  // host created.
  trustDialog: {
    text: "trust this folder",
    option: "Yes, I trust this folder",
    cursor: "❯",
    move: ["down"],
    keys: ["enter"],
  },
  discovery: {
    ancestorFiles: ["CLAUDE.md", "CLAUDE.local.md", "AGENTS.md"],
    ancestorDirs: [".claude/skills", ".agents/skills"],
    homePaths: [".claude/CLAUDE.md", ".claude/skills"],
  },
};

const codex: AgentAdapter = {
  kind: "codex",
  buildArgv(launch) {
    requireValue("codex", "model", launch.model);
    requireValue("codex", "effort", launch.effort);
    const mode = resolvePermissionMode(launch.permissionMode);
    const argv = ["codex", "--no-daemon", "-m", launch.model];
    if (launch.effort !== MODEL_ENCODED) argv.push("-c", `model_reasoning_effort=${launch.effort}`);
    // Auto and acceptEdits run sandboxed to the workspace and never ask;
    // bypass is explicit only, and only when no sandbox is asked for.
    if (mode === "bypassPermissions" && launch.permissions.sandbox === "agent-default")
      argv.push("--dangerously-bypass-approvals-and-sandbox");
    else
      argv.push(
        "-s",
        launch.permissions.sandbox === "agent-default"
          ? "workspace-write"
          : launch.permissions.sandbox,
        "-a",
        "never",
      );
    if (launch.permissions.network) argv.push("--search");
    argv.push(launch.firstMessage);
    return argv;
  },
  unattendedFlag: "-a",
  // codex-cli 0.167.0 opened no trust dialog in a new folder, with either set
  // of flags above. Should one appear, the host fails the run at once.
  discovery: {
    ancestorFiles: ["AGENTS.md", "AGENTS.override.md"],
    ancestorDirs: [".agents/skills", ".codex/skills"],
    homePaths: [".codex/AGENTS.md", ".codex/skills", ".agents/skills"],
  },
};

const agy: AgentAdapter = {
  kind: "agy",
  buildArgv(launch) {
    requireValue("agy", "model", launch.model);
    if (launch.effort !== MODEL_ENCODED) {
      throw configError(
        "invalid_route",
        `agy: effort is part of the model id; set effort to "${MODEL_ENCODED}" instead of "${launch.effort}".`,
      );
    }
    if (launch.permissions.sandbox !== "agent-default") {
      throw configError(
        "sandbox_unsupported",
        'agy: its sandbox flag does not map onto these modes. Use sandbox "agent-default"; the host checks the candidate dir.',
      );
    }
    // `--settings` holds for this session only and is never saved. The one
    // key set here trusts the run dir the host created, and no other folder.
    // Agy's `--mode` is its execution mode (auto / accept-edits); only an
    // explicit bypassPermissions uses --dangerously-skip-permissions.
    const mode = resolvePermissionMode(launch.permissionMode);
    const modeArg =
      mode === "bypassPermissions"
        ? ["--dangerously-skip-permissions"]
        : ["--mode", mode === "acceptEdits" ? "accept-edits" : "auto"];
    // `--print` runs a single prompt non-interactively and prints the
    // response, then exits. `--prompt-interactive` showed a first-run
    // onboarding picker (color scheme, Terms of Service / data-collection
    // consent) in a terminal nobody can press, so it is never used.
    // `--print` takes the prompt as its value, so `--model` comes before
    // it and the prompt is last.
    // `--print` cannot prompt, so a tool that needs a permission is
    // auto-denied and the run produces nothing ("jetski: no output
    // produced"). The agent orients itself with a shell command first, so
    // the session also allows `command(*)`: the same grant `--mode auto`
    // gives interactively, for this one run only, never saved. Narrower
    // per-command rules were not verified to lift the deny.
    // Text output stays silent until the whole turn ends, so the host
    // cannot tell a working agent from a stuck one and ends it after its
    // start timeout. `stream-json` streams one event per step, so the
    // screen keeps changing while the agent works; the result file is
    // still what the host reads.
    return [
      "agy",
      ...modeArg,
      "--settings",
      JSON.stringify({
        trustedWorkspaces: [launch.cwd],
        permissions: { allow: ["command(*)"] },
      }),
      "--model",
      launch.model,
      "--output-format",
      "stream-json",
      "--print",
      launch.firstMessage,
    ];
  },
  unattendedFlag: "--mode",
  // Should the dialog still open for a new folder, the host confirms it: only
  // this dialog, and only in the terminal of the run dir it created. Its
  // cursor starts on the trust option (agy 1.5.22).
  trustDialog: {
    text: "trust this folder",
    option: "Yes, I trust this folder",
    cursor: ">",
    move: ["down"],
    keys: ["enter"],
  },
  discovery: {
    ancestorFiles: ["AGENTS.md", "GEMINI.md"],
    ancestorDirs: [".agents/skills"],
    homePaths: [".gemini/GEMINI.md", ".gemini/skills", ".agents/skills"],
  },
};

const ADAPTERS: Record<string, AgentAdapter> = { claude, codex, agy };

export function adapterFor(kind: string): AgentAdapter {
  const adapter = ADAPTERS[kind];
  if (!adapter) {
    throw configError(
      "unknown_agent",
      `No adapter for agent "${kind}". Known: ${Object.keys(ADAPTERS).join(", ")}. bungo does not substitute another agent.`,
    );
  }
  return adapter;
}

/**
 * Flags that would turn an interactive agent into a one-shot print run.
 * Claude and codex never emit them. Agy runs with `--print` by design
 * (D-30): `--prompt-interactive` showed a first-run onboarding picker
 * nobody can press, so agy is started non-interactively.
 */
export const HEADLESS_FLAGS = ["-p", "--print", "--prompt", "exec"];
