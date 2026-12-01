#!/usr/bin/env node
/**
 * bungo CLI entry. Parses arguments, wires the real dependencies and prints
 * one result: JSON on stdout with --json, otherwise plain lines. Progress and
 * questions for the person go to stderr.
 */
import { randomBytes } from "node:crypto";
import * as os from "node:os";
import { BungoError, configError, type ExitCode } from "./core/errors.ts";
import { JsonRpcHcClient } from "./hc/jsonrpc.ts";
import { connectHc } from "./hc/stdio.ts";
import {
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdGoal,
  cmdLock,
  cmdNext,
  cmdRun,
  cmdSetup,
  cmdStatus,
  type CommandResult,
  type Deps,
} from "./host/commands.ts";
import { ttyHuman } from "./host/human.ts";

/** Kept equal to the version in package.json; a test compares the two. */
export const VERSION = "0.2.0";

export const HELP = `bungo ${VERSION} — helps AI agents write copy

bungo decides what step comes next, which skills apply to it, and whether a
result can be adopted. Agents write drafts into a candidate folder; only bungo
writes the ledger.

Usage: bungo <command> [options]

See where a story stands
  next --story <id>              what comes next and the skills it applies
                                 (preview only: starts nothing, writes nothing)
  status [--story <id>] [--run <id>]
                                 runs bungo knows about (does not contact hc)

Do the work
  run <stage> --story <id>       build the next role's work packet, hand it to
                                 hc, and return at once with a run id
      [--role <role>]            must be the role that is next
      [--with <axis>=<skill>]    add a skill for this run (can only add)
      [--dry-run]                show the packet; contact nothing, write nothing
  collect --run <id>             pick a run up again: reconcile with hc, check
                                 the candidate folder, hold it if valid
      [--offline]                judge from the files alone
  resume --run <id>              same as collect
  adopt --run <id> --expect <revision>
                                 write a held result to the ledger, if its
                                 gates hold now

A person at a terminal
  goal --story <id> [--stage copy]
                                 record who the piece is for, what they should
                                 do and what they take away, in your own words
  approve --story <id> --gate <gate>
                                 record your decision for the pending gate
  setup goal                     project setup: record the project's default
                                 goal (channel, language, the three answers)
  setup voice [--skill <id>]     confirm the text of the voice skill
  setup keep --sentence <sha256 prefix>
                                 "this sentence stays", for a voice sentence
                                 the lint flagged as rule-like
  setup choose                   pick from sample lines that passed review
  setup log                      confirm voice-log entries an agent proposed
  setup decide --flag <id prefix>
                                 decide a contradiction between the voice and
                                 a principles or route skill
  setup standard                 choose the project's scoring standard from
                                 proposals that passed review; keep, drop or
                                 reword each bar

Project setup, with an agent assisting (the person leads)
  setup status                   where setup stands and what is waiting
  setup lint [--skill <id>]      flag rule-like sentences in the voice
  setup assist <task> [--dry-run]
                                 hand one setup task to an agent; its result is
                                 a proposal, collected with collect --run <id>
      samples                    contrasting sample lines for the person
      samples-review             independent review of those lines (required
                                 before anyone is shown them)
      voice-check [--skill <id>] compare the voice with principles and route
                                 skills; contradictions become flags
      voice-log                  propose voice-log entries from words the
                                 person already said
      standard [--story <id>]    propose a recommended scoring standard and one
                                 or two alternatives, from the project's default
                                 goal or that story's confirmed goal
      standard-review            independent review of that proposal (required
                                 before anyone is shown it)

Skills
  lock                           write story-rules/skills-lock.json from the
                                 skills on disk (the only command that does)
  lock --check                   compare the lock with the skills on disk

Options
  --project <dir>                project root (default: found from the cwd)
  --json                         print one JSON result on stdout
  -h, --help                     this text
  -V, --version                  version
  --skill                        print the operating manual for agents

Stages: topic, outline, copy, script, social, ready, published, learned
Models: bungo names none. Each role's agent, model and effort come from
        "routing" in the project's story-rules layers; a role without a route
        is not dispatched.
Scoring: bungo has no standard and no round cap of its own. Copy is scored
        against story-rules/setup/standard.json, and a failed review sends the
        draft back until every bar passes or "review_loop": {"max_rounds": n}
        in a rules layer is reached; then it goes to a person. Without a
        standard or a cap the review is not dispatched. Passing never
        publishes: a person still approves.
Exit codes: 0 ok · 1 a check failed · 2 bad arguments or config ·
            3 waiting on a person, a run or evidence · 4 conflict
`;

export const MANUAL = `bungo operating manual (for agents)

1. Ask \`bungo next --story <id> --json\` what comes next. Do what it says and
   nothing else. It never starts anything.
2. When the next action is "human", stop and tell the person the command to
   run. You cannot record a goal or an approval yourself: those commands need
   a person at a terminal, and results you write are never read as approvals.
3. When it is "dispatch", run the printed \`bungo run ...\` command. It returns
   at once with a run id (exit 3 means "in progress", not failure).
4. When it is "wait", run \`bungo collect --run <id>\`. Repeat later while it
   says the run is still working. Never start the same work twice.
5. When it is "adopt", run the printed \`bungo adopt ...\` command.
6. If you are the worker inside a run: read packet/prompt.md, read the skills
   it lists from the paths it gives, write only inside your candidate folder,
   and write result.json last with the identity values from the prompt.
7. Do not edit story-ledger/, story-rules/ or evidence. bungo checks.
8. Project setup is led by the person. You may run \`bungo setup status\`,
   \`bungo setup lint\`, \`bungo setup assist <task>\` and \`bungo collect\`.
   What a setup run writes is a proposal. Only the person can run setup goal,
   voice, keep, choose, log, decide and standard; tell them the command and
   stop.
9. bungo never picks a model. Routes come from the project's rules layers; if a
   role has no route, say so and stop rather than choosing one.
10. bungo has no scoring standard of its own. When \`bungo run\` says the
   project has none, do not write one: run \`bungo setup assist standard\`
   (add --story <id> to work from that story's recorded goal), then
   \`bungo setup assist standard-review\`, collect both, and tell the person
   to run \`bungo setup standard\`. Only they choose it.
11. If you are the reviewer of a scored stage: score every bar, pass or fail,
   with notes. A bar that names an evidence source passes only with data the
   research you are reviewing recorded with its source. Never supply a number.
12. A failed review sends the draft back with the reviewer's notes. When the
   project's round cap is reached the step is "blocked" and the draft goes to
   a person. A passing review is not an approval and never publishes.
`;

interface Parsed {
  positional: string[];
  flags: Map<string, string[]>;
}

const VALUE_FLAGS = new Set([
  "story",
  "run",
  "role",
  "with",
  "expect",
  "project",
  "stage",
  "gate",
  "skill-id",
  "sentence",
  "flag",
]);
const BOOLEAN_FLAGS = new Set(["json", "dry-run", "check", "offline", "help", "version", "skill"]);

function parseArgs(argv: readonly string[]): Parsed {
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  const push = (name: string, value: string): void => {
    flags.set(name, [...(flags.get(name) ?? []), value]);
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === "-h") push("help", "");
    else if (arg === "-V") push("version", "");
    else if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      if (BOOLEAN_FLAGS.has(name) && !(name === "skill" && positional[0] === "setup")) {
        push(name, "");
      } else if (VALUE_FLAGS.has(name) || name === "skill") {
        const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
        if (value === undefined) throw configError("missing_value", `--${name} needs a value.`);
        push(name === "skill" ? "skill-id" : name, value);
      } else throw configError("unknown_option", `Unknown option --${name}. See bungo --help.`);
    } else positional.push(arg);
  }
  return { positional, flags };
}

function one(parsed: Parsed, name: string): string | undefined {
  const values = parsed.flags.get(name);
  return values?.[values.length - 1];
}

function need(parsed: Parsed, name: string): string {
  const value = one(parsed, name);
  if (value === undefined)
    throw configError("missing_option", `--${name} is required. See bungo --help.`);
  return value;
}

export function realDeps(): Deps {
  return {
    cwd: process.cwd(),
    env: process.env,
    home: os.homedir(),
    now: () => new Date(),
    randomHex: (length) =>
      randomBytes(Math.ceil(length / 2))
        .toString("hex")
        .slice(0, length),
    connectHc: (config) => Promise.resolve(new JsonRpcHcClient(connectHc(config))),
    human: ttyHuman(),
  };
}

export async function main(
  argv: readonly string[],
  deps: Deps,
  out: (line: string) => void,
  err: (line: string) => void,
): Promise<ExitCode> {
  let json = argv.includes("--json");
  try {
    const parsed = parseArgs(argv);
    json = parsed.flags.has("json");
    const command = parsed.positional[0];
    if (parsed.flags.has("version")) {
      out(VERSION);
      return 0;
    }
    if (parsed.flags.has("skill") && command === undefined) {
      out(MANUAL);
      return 0;
    }
    if (parsed.flags.has("help") || command === undefined) {
      out(HELP);
      return 0;
    }
    const project = one(parsed, "project");
    let result: CommandResult;
    switch (command) {
      case "next":
        result = cmdNext(deps, project, need(parsed, "story"));
        break;
      case "run": {
        const stage = parsed.positional[1];
        if (stage === undefined)
          throw configError("missing_stage", "run needs a stage: bungo run <stage> --story <id>.");
        const role = one(parsed, "role");
        result = await cmdRun(deps, project, stage, need(parsed, "story"), {
          ...(role !== undefined ? { role } : {}),
          with: parsed.flags.get("with") ?? [],
          dryRun: parsed.flags.has("dry-run"),
        });
        break;
      }
      case "status": {
        const story = one(parsed, "story");
        const run = one(parsed, "run");
        result = cmdStatus(deps, project, {
          ...(story !== undefined ? { story } : {}),
          ...(run !== undefined ? { run } : {}),
        });
        break;
      }
      case "collect":
      case "resume":
        result = await cmdCollect(deps, project, need(parsed, "run"), {
          offline: parsed.flags.has("offline"),
        });
        break;
      case "adopt": {
        const expect = one(parsed, "expect");
        if (expect !== undefined && !/^\d+$/.test(expect))
          throw configError("invalid_expect", "--expect takes a revision number.");
        result = cmdAdopt(
          deps,
          project,
          need(parsed, "run"),
          expect === undefined ? undefined : Number(expect),
        );
        break;
      }
      case "lock":
        result = cmdLock(deps, project, { check: parsed.flags.has("check") });
        break;
      case "goal":
        result = await cmdGoal(
          deps,
          project,
          need(parsed, "story"),
          one(parsed, "stage") ?? "copy",
        );
        break;
      case "approve":
        result = await cmdApprove(deps, project, need(parsed, "story"), need(parsed, "gate"));
        break;
      case "setup": {
        const skill = one(parsed, "skill-id");
        const sentence = one(parsed, "sentence");
        const flag = one(parsed, "flag");
        const task = parsed.positional[2];
        const story = one(parsed, "story");
        result = await cmdSetup(deps, project, parsed.positional[1] ?? "status", {
          ...(story !== undefined ? { story } : {}),
          ...(skill !== undefined ? { skill } : {}),
          ...(sentence !== undefined ? { sentence } : {}),
          ...(flag !== undefined ? { flag } : {}),
          ...(task !== undefined ? { task } : {}),
          dryRun: parsed.flags.has("dry-run"),
        });
        break;
      }
      default:
        throw configError("unknown_command", `Unknown command "${command}". See bungo --help.`);
    }
    if (json)
      out(JSON.stringify({ ok: result.exit === 0, exit: result.exit, ...result.data }, null, 2));
    else for (const line of result.text) out(line);
    return result.exit;
  } catch (error) {
    if (error instanceof BungoError) {
      if (json)
        out(
          JSON.stringify(
            {
              ok: false,
              exit: error.exit,
              error: { code: error.code, message: error.message, details: error.details ?? null },
            },
            null,
            2,
          ),
        );
      else err(`bungo: ${error.message}`);
      return error.exit;
    }
    throw error;
  }
}

const entry = process.argv[1] ?? "";
if (/(?:^|[\\/])(?:cli\.(?:mjs|js|ts)|bungo)$/.test(entry)) {
  main(
    process.argv.slice(2),
    realDeps(),
    (line) => process.stdout.write(`${line}\n`),
    (line) => process.stderr.write(`${line}\n`),
  ).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(
        `bungo: unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
      );
      process.exitCode = 2;
    },
  );
}
