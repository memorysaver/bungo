/**
 * Where a person's words come from. Either they type them at a terminal, or
 * the agent they talk to passes them on word for word and says where they
 * were said (a relay). Both are the person's own words. Nothing a worker
 * wrote is ever read as theirs: a shell that belongs to a run can do neither.
 */
import { createInterface } from "node:readline";
import { notReady } from "../core/errors.ts";
import { createHash } from "node:crypto";
import { configError } from "../core/errors.ts";
import type { HumanSource, PersonSource, RelayedSource } from "../core/next.ts";

export interface HumanInput {
  /** True when a person is at the terminal. */
  interactive: boolean;
  say(line: string): void;
  ask(question: string): Promise<string>;
}

export const HUMAN_SOURCE: HumanSource = {
  kind: "human",
  channel: "tty",
  recorded_by: "bungo-host",
};

/** Set in a worker's environment by the host. Host-only commands refuse to run when it is present. */
export const RUN_ENV = "BUNGO_RUN_ID";

export function ttyHuman(): HumanInput {
  return {
    interactive: process.stdin.isTTY === true && process.stderr.isTTY === true,
    say(line) {
      process.stderr.write(`${line}\n`);
    },
    ask(question) {
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      return new Promise((resolve) => {
        rl.question(`${question}\n> `, (answer) => {
          rl.close();
          resolve(answer);
        });
      });
    },
  };
}

/** Refuse host-only actions inside a worker's environment. */
export function requireHost(env: Record<string, string | undefined>, action: string): void {
  if (env[RUN_ENV] !== undefined && env[RUN_ENV] !== "") {
    throw notReady(
      "host_only",
      `${action} can only be done by the host, outside a run. This shell belongs to run ${env[RUN_ENV]}.`,
    );
  }
}

/**
 * Refuse to record a person's words unless a person is at the terminal.
 * `relay` is the relayed form of the same command, which the refusal names:
 * since 0.6.5 every command that records a person's words has one, so no
 * step needs a terminal (project-designs/bungo-design.md D-13).
 */
export function requirePerson(
  human: HumanInput,
  env: Record<string, string | undefined>,
  action: string,
  relay: string,
): void {
  requireHost(env, action);
  if (!human.interactive) {
    throw notReady(
      "needs_person",
      `${action} records a person's own words. Nobody is at a terminal here, so pass on what they said, word for word, never a summary: ${relay}. Nothing was recorded.`,
    );
  }
}

/** The source of words a person said and the agent they talk to relayed. */
export function relayedSource(saidAt: string, words: string): RelayedSource {
  return {
    kind: "relayed",
    channel: "relay",
    said_at: saidAt.trim(),
    words_sha256: createHash("sha256").update(words).digest("hex"),
    recorded_by: "bungo-host",
  };
}

/**
 * Where the person said it, for a command that was given relayed words.
 * Relayed words are the host's to record, never a worker's, and they always
 * say where they were said.
 */
export function requireRelay(
  env: Record<string, string | undefined>,
  action: string,
  saidAt: string | undefined,
  template?: string,
): string {
  requireHost(env, action);
  const from = saidAt?.trim() ?? "";
  if (from === "")
    throw configError(
      "relay_needs_source",
      `${action} from relayed words needs where the person said them: --relayed-from "<where>", for example --relayed-from chat.${template !== undefined ? ` The relayed form: ${template}.` : ""} Nothing was recorded.`,
    );
  return from;
}

/** How a record's source is named where it is shown. */
export function sourceText(source: PersonSource): string {
  return source.kind === "relayed" ? `relayed from "${source.said_at}"` : "typed at a terminal";
}
