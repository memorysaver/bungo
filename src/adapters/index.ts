/**
 * Agent adapters: turn {model, effort, permissions} into the argv of one agent
 * CLI, always in interactive mode. An adapter never swaps the model, never
 * falls back to another agent, and never claims an isolation it cannot give:
 * the write boundary is enforced by the host when it checks the candidate dir.
 */
import { configError } from "../core/errors.ts";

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
  permissions: AgentPermissions;
  /** First message, delivered as the agent's initial interactive prompt. */
  firstMessage: string;
}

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
    const argv = ["claude", "--model", launch.model];
    if (launch.effort !== MODEL_ENCODED) argv.push("--effort", launch.effort);
    argv.push(launch.firstMessage);
    return argv;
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
    const argv = ["codex", "--no-daemon", "-m", launch.model];
    if (launch.effort !== MODEL_ENCODED) argv.push("-c", `model_reasoning_effort=${launch.effort}`);
    if (launch.permissions.sandbox !== "agent-default") argv.push("-s", launch.permissions.sandbox);
    if (launch.permissions.network) argv.push("--search");
    argv.push(launch.firstMessage);
    return argv;
  },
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
    return ["agy", "--model", launch.model, "--prompt-interactive", launch.firstMessage];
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

/** Flags that would turn an interactive agent into a one-shot print run. Never emitted. */
export const HEADLESS_FLAGS = ["-p", "--print", "--prompt", "exec"];
