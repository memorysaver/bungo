/**
 * Talking to the person at the terminal. Goals and approvals are only ever
 * recorded from here: typed by someone at a TTY, never taken from a flag, a
 * file or anything a worker wrote.
 */
import { createInterface } from "node:readline";
import { notReady } from "../core/errors.ts";
import type { HumanSource } from "../core/next.ts";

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

/** Refuse to record a person's words unless a person is at the terminal. */
export function requirePerson(
  human: HumanInput,
  env: Record<string, string | undefined>,
  action: string,
): void {
  requireHost(env, action);
  if (!human.interactive) {
    throw notReady(
      "needs_person",
      `${action} records a person's own words, so it needs someone at a terminal. Nothing was recorded.`,
    );
  }
}
