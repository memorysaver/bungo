#!/usr/bin/env node
/**
 * bungo CLI entry. Parses arguments, wires the real dependencies and prints
 * one result: JSON on stdout with --json, otherwise plain lines. Progress and
 * questions for the person go to stderr.
 */
import { randomBytes } from "node:crypto";
import * as os from "node:os";
import { BungoError, configError, type ExitCode } from "./core/errors.ts";
import type { GoalQuestion } from "./core/model.ts";
import { JsonRpcHcClient } from "./hc/jsonrpc.ts";
import { connectHc } from "./hc/stdio.ts";
import {
  cmdAccept,
  cmdDirection,
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdDraft,
  cmdFeel,
  cmdReframe,
  cmdRewrite,
  cmdGoal,
  cmdInit,
  cmdLock,
  cmdNext,
  cmdProduction,
  cmdRound,
  cmdRun,
  cmdSeries,
  cmdSetup,
  cmdStatus,
  cmdStory,
  cmdStoryLimits,
  cmdTechnique,
  cmdVideoPrompt,
  cmdVideoPromptFinal,
  cmdWorkflow,
  type CommandResult,
  type Deps,
} from "./host/commands.ts";
import { ttyHuman } from "./host/human.ts";
import { commandHelp, COMMANDS, renderCommandHelp, renderHelp } from "./help.ts";
import { MAIN_SKILL, procedure, PROCEDURES, reference, REFERENCES } from "./skill/index.ts";

/** Kept equal to the version in package.json; a test compares the two. */
export const VERSION = "0.25.0";

/** `bungo --help`: the command map, for the agent that drives bungo. */
export const HELP = renderHelp(VERSION);

interface Parsed {
  positional: string[];
  flags: Map<string, string[]>;
}

/** Flags that take a value. A test holds the help and the skills to these. */
export const VALUE_FLAGS = new Set([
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
  "topic",
  "material",
  "kind",
  "genre",
  "genre-kind",
  "max-rounds",
  "variant",
  "brand",
  "series",
  "replay",
  "replay-source",
  "relayed-from",
  "verbatim",
  "verbatim-file",
  "direction",
  "keep-text",
  "edit-text",
  "add",
  "replayed-words",
  "audience",
  "desired-action",
  "takeaway",
  "channel",
  "language",
  "pick-text",
  "drop-text",
  "skip-text",
  "effect",
  "ref",
  "from",
  "from-rewrite",
  "rewrite",
  "series",
  "episode",
  "style",
  "align-to",
  "design-tokens-sha256",
  "producer",
  "handoff",
  "artifact-sha256",
  "source-ref",
  "mode",
  "build",
  "url",
  "visibility",
  "text-file",
  "final",
  "decided-by",
  "text",
  "start-timeout",
  "wait-timeout",
  "skip",
  "restore",
  "after",
  "before",
  "label",
]);
export const BOOLEAN_FLAGS = new Set([
  "json",
  "dry-run",
  "fresh",
  "check",
  "offline",
  "help",
  "version",
  "skill",
  "no-entries",
  "pick-none",
  "supersede",
  "agree",
  "house-rule",
  "needs-source-quote",
  "drop",
  "no-terms",
]);

/**
 * Flags that named an item of a proposal by number or id until 0.6.6. A
 * relayed pick now names each item by its text (docs/design/bungo-design.md D-14); these are
 * refused with the flag that takes the text, before anything is read.
 */
const RETIRED_FLAGS: Readonly<Record<string, string>> = {
  pick: "pick-text",
  keep: "keep-text",
  edit: "edit-text",
  drop: "drop-text",
};

const RELAY = ["relayed-from", "verbatim", "verbatim-file"];

/**
 * The flags each command takes, besides --project, --json and --help. A flag
 * another command knows is still refused here: dropping it without a word
 * would let `bungo feel --dry-run` record what the caller meant to only try.
 * `setup` is keyed by its action. `--skill` after `setup` is "skill-id".
 * A test holds the usage lines of the help to this table.
 */
export const COMMAND_FLAGS: Readonly<Record<string, readonly string[]>> = {
  init: ["story", "topic", "material", "kind", "brand", "genre", "genre-kind", "max-rounds"],
  story: ["story", "topic", "material", "kind", "brand", "series"],
  "story limits": ["story", "max-rounds", "start-timeout", "wait-timeout", "decided-by", ...RELAY],
  draft: ["story", "dry-run", "start-timeout", "wait-timeout"],
  rewrite: [
    "story",
    "style",
    "align-to",
    "from",
    "from-rewrite",
    "series",
    "episode",
    "dry-run",
    "fresh",
    "start-timeout",
    "wait-timeout",
  ],
  series: ["story", "series", "direction", "dry-run", "fresh", ...RELAY],
  round: ["story"],
  feel: [
    "story",
    "rewrite",
    "replay",
    "replay-source",
    ...RELAY,
    "direction",
    "keep-text",
    "edit-text",
    "add",
    "no-entries",
    "needs-source-quote",
    "replayed-words",
    "run",
    "drop",
  ],
  accept: ["story", "variant", "text-file", "rewrite", ...RELAY],
  direction: ["story", "decided-by", "text", "text-file", "house-rule", ...RELAY],
  next: ["story"],
  run: ["story", "role", "with", "dry-run"],
  status: ["story", "run"],
  collect: ["run", "offline"],
  resume: ["run", "offline"],
  adopt: ["run", "expect"],
  lock: ["check"],
  // --verbatim is taken only to say how a goal is relayed instead (goal_takes_answers);
  // --verbatim-file holds the answers as a JSON object.
  goal: ["story", "stage", "audience", "desired-action", "takeaway", "effect", ...RELAY],
  approve: ["story", "gate", ...RELAY],
  "setup status": ["skill-id"],
  "setup lint": ["skill-id"],
  "setup assist": ["skill-id", "story", "dry-run"],
  "setup converge": [],
  "setup goal": ["channel", "language", "audience", "desired-action", "takeaway", ...RELAY],
  "setup voice": ["skill-id", ...RELAY],
  "setup keep": ["skill-id", "sentence", ...RELAY],
  "setup choose": ["pick-text", "pick-none", ...RELAY],
  "setup log": ["keep-text", "edit-text", "no-entries", ...RELAY],
  "setup decide": ["flag", "supersede", "agree", ...RELAY],
  "setup standard": ["pick-text", "pick-none", "keep-text", "drop-text", "edit-text", ...RELAY],
  "setup principles": ["keep-text", "edit-text", "no-entries", ...RELAY],
  "technique list": ["story", "effect"],
  "technique suggest": ["story", "effect"],
  "technique pick": ["story", "effect", "pick-text", "skip-text", "pick-none", ...RELAY],
  reframe: ["story", "from", "material", "keep-text", "edit-text", "add", "no-terms", ...RELAY],
  "production handoff": ["story", "rewrite", "design-tokens-sha256", "producer"],
  "production build": ["story", "handoff", "artifact-sha256", "source-ref", "producer", "mode"],
  "production reaction": ["story", "build", ...RELAY],
  "production release": ["story", "build", "url", "visibility"],
  "production list": ["story"],
  "video-prompt": ["story", "rewrite", "label", "final", "text-file", "dry-run"],
  "workflow derive": ["series"],
  "workflow show": ["series", "story"],
  "workflow edit": ["series", "story", "skip", "restore", "add", "after", "before", ...RELAY],
  "reframe terms": [],
};

/** Flags every command takes. */
const EVERY_COMMAND = new Set(["project", "json", "help", "version"]);

/** Refuse a flag the command does not take, before anything is read or written. */
function onlyOwnFlags(parsed: Parsed, command: string): void {
  const key =
    command === "setup"
      ? `setup ${parsed.positional[1] ?? "status"}`
      : command === "technique"
        ? `technique ${parsed.positional[1] ?? "list"}`
        : command === "production"
          ? `production ${parsed.positional[1] ?? "list"}`
          : command === "workflow"
            ? `workflow ${parsed.positional[1] ?? "show"}`
            : command === "reframe" && parsed.positional[1] === "terms"
              ? "reframe terms"
              : command === "story" && parsed.positional[1] === "limits"
                ? "story limits"
                : command;
  const own = COMMAND_FLAGS[key];
  // An unknown command or setup action is refused by the command itself, with its own message.
  if (own === undefined) return;
  for (const name of parsed.flags.keys()) {
    if (EVERY_COMMAND.has(name) || own.includes(name)) continue;
    // `--drop` is feel's own flag; anywhere else it is the retired pick by number.
    if (RETIRED_FLAGS[name] !== undefined) throw retiredFlag(name, command);
    const shown = name === "skill-id" ? "skill" : name;
    throw configError(
      "unknown_option",
      `bungo ${key} does not take --${shown}. Nothing was read or recorded. See bungo ${command} --help.`,
    );
  }
}

function retiredFlag(name: string, command: string): Error {
  return configError(
    "pick_needs_text",
    `--${name} named an item by its number or id until 0.6.6. A relayed pick now names each item by its full text, word for word as the person was shown it: --${RETIRED_FLAGS[name] ?? ""} "<the item's text>". Nothing was read or recorded. See bungo ${command} --help.`,
  );
}

/** The flags every command that takes a person's relayed words shares. */
function relayFlags(parsed: Parsed): {
  relayedFrom?: string;
  verbatim?: string;
  verbatimFile?: string;
} {
  const relayedFrom = one(parsed, "relayed-from");
  const verbatim = one(parsed, "verbatim");
  const verbatimFile = one(parsed, "verbatim-file");
  return {
    ...(relayedFrom !== undefined ? { relayedFrom } : {}),
    ...(verbatim !== undefined ? { verbatim } : {}),
    ...(verbatimFile !== undefined ? { verbatimFile } : {}),
  };
}

/** The answers of a goal, each the person's words as given in its own flag. */
function goalAnswers(parsed: Parsed): Partial<Record<GoalQuestion, string>> {
  const audience = one(parsed, "audience");
  const desiredAction = one(parsed, "desired-action");
  const takeaway = one(parsed, "takeaway");
  return {
    ...(audience !== undefined ? { audience } : {}),
    ...(desiredAction !== undefined ? { desired_action: desiredAction } : {}),
    ...(takeaway !== undefined ? { takeaway } : {}),
  };
}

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
      const typed = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      // `--skills` is read as `--skill`: both are how people ask for the guidance.
      const name = typed === "skills" ? "skill" : typed;
      if (BOOLEAN_FLAGS.has(name) && !(name === "skill" && positional[0] === "setup")) {
        push(name, "");
      } else if (VALUE_FLAGS.has(name) || name === "skill") {
        const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
        if (value === undefined) throw configError("missing_value", `--${name} needs a value.`);
        // A flag where the value should be is the value left out (D-68):
        // \`--label --dry-run\` never takes "--dry-run" as the label and runs.
        if (eq === -1 && isOption(value))
          throw configError(
            "missing_value",
            `--${name} needs a value; "${value}" is an option. To give a value that starts with --, write --${name}=<value>. Nothing was read or recorded.`,
          );
        push(name === "skill" ? "skill-id" : name, value);
      } else if (RETIRED_FLAGS[name] !== undefined) throw retiredFlag(name, positional[0] ?? "");
      else throw configError("unknown_option", `Unknown option --${name}. See bungo --help.`);
    } else positional.push(arg);
  }
  return { positional, flags };
}

/** Whether a token is one of bungo's options, as parseArgs reads them. */
function isOption(token: string): boolean {
  if (token === "-h" || token === "-V") return true;
  if (!token.startsWith("--")) return false;
  const eq = token.indexOf("=");
  const name = eq === -1 ? token.slice(2) : token.slice(2, eq);
  return (
    BOOLEAN_FLAGS.has(name) ||
    VALUE_FLAGS.has(name) ||
    name === "skill" ||
    name === "skills" ||
    RETIRED_FLAGS[name] !== undefined
  );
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

/**
 * A whole number of at least 1 from a flag, or nothing when the flag is not
 * given. Anything else is refused before anything is read or written.
 */
function wholeFlag(parsed: Parsed, name: string, what: string): number | undefined {
  const value = one(parsed, name);
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value) || Number(value) < 1)
    throw configError(
      `invalid_${name.replaceAll("-", "_")}`,
      `--${name} takes ${what}, a whole number of at least 1. Nothing was read or recorded.`,
    );
  return Number(value);
}

/** The agent timeouts a command takes for one run (D-60). */
function timeoutFlags(parsed: Parsed): { startTimeout?: number; waitTimeout?: number } {
  const startTimeout = wholeFlag(parsed, "start-timeout", "seconds");
  const waitTimeout = wholeFlag(parsed, "wait-timeout", "seconds");
  return {
    ...(startTimeout !== undefined ? { startTimeout } : {}),
    ...(waitTimeout !== undefined ? { waitTimeout } : {}),
  };
}

/** Refuse words a command would otherwise drop without saying so. */
function noExtraWords(parsed: Parsed, allowed: number, hint: string): void {
  const extra = parsed.positional.slice(allowed);
  if (extra.length > 0)
    throw configError(
      "extra_arguments",
      `Unexpected argument${extra.length > 1 ? "s" : ""} "${extra.join(" ")}": ${hint}. See bungo --help.`,
    );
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
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    progress: (line) => {
      process.stderr.write(`${line}\n`);
    },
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
    // `bungo --skill [NAME] [--ref NAME|PATH]`: the bundled guidance for agents,
    // printed as it is. It needs no project and no key. (`setup ... --skill <id>`
    // is another thing: there the flag names a skill of the project.)
    if (parsed.flags.has("skill") || parsed.flags.has("ref")) {
      noExtraWords(parsed, 1, "--skill takes one name");
      const ref = one(parsed, "ref");
      const doc =
        ref !== undefined
          ? reference(ref)
          : command !== undefined
            ? procedure(command)
            : MAIN_SKILL;
      if (!doc)
        throw configError(
          ref !== undefined ? "unknown_reference" : "unknown_procedure",
          ref !== undefined
            ? `No reference "${ref}". References: ${REFERENCES.map((d) => d.name).join(", ")}. See bungo --skill.`
            : `No procedure "${command ?? ""}". Procedures: ${PROCEDURES.map((d) => d.name).join(", ")}. See bungo --skill.`,
        );
      out(doc.text.trimEnd());
      return 0;
    }
    if (parsed.flags.has("help") || command === undefined) {
      if (command === undefined) {
        out(HELP);
        return 0;
      }
      const about = commandHelp(command);
      if (!about)
        throw configError(
          "unknown_command",
          `Unknown command "${command}". Commands: ${COMMANDS.map((c) => c.name).join(", ")}. See bungo --help.`,
        );
      out(renderCommandHelp(about));
      return 0;
    }
    onlyOwnFlags(parsed, command);
    const project = one(parsed, "project");
    let result: CommandResult;
    switch (command) {
      case "init": {
        noExtraWords(parsed, 1, "init takes options only; use --project <dir> for another folder");
        const story = one(parsed, "story");
        const topic = one(parsed, "topic");
        const kind = one(parsed, "kind");
        const brand = one(parsed, "brand");
        const genre = one(parsed, "genre");
        const genreKind = one(parsed, "genre-kind");
        const maxRounds = one(parsed, "max-rounds");
        if (maxRounds !== undefined && !/^\d+$/.test(maxRounds))
          throw configError("invalid_max_rounds", "--max-rounds takes a whole number.");
        result = await cmdInit(deps, project, {
          ...(story !== undefined ? { story } : {}),
          ...(topic !== undefined ? { topic } : {}),
          material: parsed.flags.get("material") ?? [],
          ...(kind !== undefined ? { kind } : {}),
          ...(brand !== undefined ? { brand } : {}),
          ...(genre !== undefined ? { genre } : {}),
          ...(genreKind !== undefined ? { genreKind } : {}),
          ...(maxRounds !== undefined ? { maxRounds: Number(maxRounds) } : {}),
        });
        break;
      }
      case "story": {
        const action = parsed.positional[1] ?? "show";
        if (action === "limits") {
          noExtraWords(parsed, 2, "story limits takes options only");
          const decidedBy = one(parsed, "decided-by");
          const maxRounds = wholeFlag(parsed, "max-rounds", "the number of rounds");
          result = await cmdStoryLimits(deps, project, need(parsed, "story"), {
            ...(decidedBy !== undefined ? { decidedBy } : {}),
            ...(maxRounds !== undefined ? { maxRounds } : {}),
            ...timeoutFlags(parsed),
            ...relayFlags(parsed),
          });
          break;
        }
        const rest = parsed.positional.slice(2);
        const kind = one(parsed, "kind");
        const brand = action === "brand" ? need(parsed, "brand") : one(parsed, "brand");
        const series = one(parsed, "series");
        const flagTopic = one(parsed, "topic");
        // Bare words are the topic of `story topic` and the files of
        // `story add-material`. Anywhere else they would be dropped, so they are refused.
        if (action === "topic" && flagTopic !== undefined && rest.length > 0)
          throw configError(
            "extra_arguments",
            "Give the topic once: as --topic <text>, or as the words after the command. See bungo --help.",
          );
        if (action !== "topic" && action !== "add-material" && action !== "remove-material")
          noExtraWords(parsed, 2, `story ${action} takes options only`);
        if (action === "remove-material") {
          const extra = ["material", "kind", "topic", "brand", "series"].filter((flag) =>
            parsed.flags.has(flag),
          );
          if (extra.length > 0)
            throw configError(
              "unknown_option",
              `story remove-material takes --story <id> and the names or sha256 of the files to take out, nothing else (${extra.map((f) => `--${f}`).join(", ")} given). Nothing was changed.`,
            );
        }
        const topic = flagTopic ?? (action === "topic" ? rest.join(" ") : undefined);
        result = cmdStory(deps, project, action, {
          story: need(parsed, "story"),
          ...(topic !== undefined ? { topic } : {}),
          material: [
            ...(parsed.flags.get("material") ?? []),
            ...(action === "add-material" || action === "remove-material" ? rest : []),
          ],
          ...(kind !== undefined ? { kind } : {}),
          ...(brand !== undefined ? { brand } : {}),
          ...(series !== undefined ? { series } : {}),
        });
        break;
      }
      case "draft":
        noExtraWords(parsed, 1, "draft takes --story <id>");
        result = await cmdDraft(deps, project, need(parsed, "story"), {
          dryRun: parsed.flags.has("dry-run"),
          ...timeoutFlags(parsed),
        });
        break;
      case "rewrite": {
        noExtraWords(parsed, 1, "rewrite takes --story <id> --style <word>");
        const from = one(parsed, "from");
        const fromRewrite = one(parsed, "from-rewrite");
        const alignTo = one(parsed, "align-to");
        const series = one(parsed, "series");
        const episode = one(parsed, "episode");
        if (episode !== undefined && !/^\d+$/.test(episode))
          throw configError("invalid_episode", "--episode takes a whole number, from 1.");
        result = await cmdRewrite(deps, project, need(parsed, "story"), need(parsed, "style"), {
          dryRun: parsed.flags.has("dry-run"),
          fresh: parsed.flags.has("fresh"),
          ...(from !== undefined ? { from } : {}),
          ...(fromRewrite !== undefined ? { fromRewrite } : {}),
          ...(alignTo !== undefined ? { alignTo } : {}),
          ...(series !== undefined ? { series } : {}),
          ...(episode !== undefined ? { episode: Number(episode) } : {}),
          ...timeoutFlags(parsed),
        });
        break;
      }
      case "series": {
        noExtraWords(parsed, 2, "series takes an action (draft, feel, accept, show) and options");
        const action = parsed.positional[1] ?? "show";
        const series = one(parsed, "series");
        const direction = one(parsed, "direction");
        result = await cmdSeries(deps, project, need(parsed, "story"), action, {
          dryRun: parsed.flags.has("dry-run"),
          fresh: parsed.flags.has("fresh"),
          ...(series !== undefined ? { series } : {}),
          ...(direction !== undefined ? { direction } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
      case "feel": {
        noExtraWords(
          parsed,
          1,
          "feel takes --story <id>; your words are asked for at the terminal",
        );
        const replay = one(parsed, "replay");
        const replaySource = one(parsed, "replay-source");
        const rewrite = one(parsed, "rewrite");
        const direction = one(parsed, "direction");
        const replayedWords = one(parsed, "replayed-words");
        const heldRun = one(parsed, "run");
        result = await cmdFeel(deps, project, need(parsed, "story"), {
          ...(rewrite !== undefined ? { rewrite } : {}),
          ...(replay !== undefined ? { replay } : {}),
          ...(replaySource !== undefined ? { replaySource } : {}),
          ...relayFlags(parsed),
          ...(direction !== undefined ? { direction } : {}),
          ...(parsed.flags.has("keep-text")
            ? { keepText: parsed.flags.get("keep-text") ?? [] }
            : {}),
          ...(parsed.flags.has("edit-text")
            ? { editText: parsed.flags.get("edit-text") ?? [] }
            : {}),
          ...(parsed.flags.has("add") ? { add: parsed.flags.get("add") ?? [] } : {}),
          ...(parsed.flags.has("no-entries") ? { noEntries: true } : {}),
          ...(parsed.flags.has("needs-source-quote") ? { needsSourceQuote: true } : {}),
          ...(replayedWords !== undefined ? { replayedWords } : {}),
          ...(heldRun !== undefined ? { run: heldRun } : {}),
          ...(parsed.flags.has("drop") ? { drop: true } : {}),
        });
        break;
      }
      case "accept": {
        noExtraWords(
          parsed,
          1,
          "accept takes --story <id> and one of --variant <id>, --text-file <path>, --rewrite <rewrite id>",
        );
        const variant = one(parsed, "variant");
        const textFile = one(parsed, "text-file");
        const rewrite = one(parsed, "rewrite");
        result = await cmdAccept(deps, project, need(parsed, "story"), {
          ...(variant !== undefined ? { variant } : {}),
          ...(textFile !== undefined ? { textFile } : {}),
          ...(rewrite !== undefined ? { rewrite } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
      case "direction": {
        noExtraWords(
          parsed,
          1,
          "direction takes --story <id>, --decided-by and the direction in flags",
        );
        const decidedBy = one(parsed, "decided-by");
        const text = one(parsed, "text");
        const textFile = one(parsed, "text-file");
        result = await cmdDirection(deps, project, need(parsed, "story"), {
          ...(decidedBy !== undefined ? { decidedBy } : {}),
          ...(text !== undefined ? { text } : {}),
          ...(textFile !== undefined ? { textFile } : {}),
          ...(parsed.flags.has("house-rule") ? { houseRule: true } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
      case "next":
        // Without --story, next takes the project's only story, or says how to start (D-102).
        result = cmdNext(deps, project, one(parsed, "story"));
        break;
      case "round":
        noExtraWords(parsed, 1, "round takes --story <id>");
        result = cmdRound(deps, project, need(parsed, "story"));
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
      case "goal": {
        result = await cmdGoal(
          deps,
          project,
          need(parsed, "story"),
          one(parsed, "stage") ?? "copy",
          {
            ...relayFlags(parsed),
            answers: goalAnswers(parsed),
            ...(parsed.flags.has("effect") ? { effects: parsed.flags.get("effect") ?? [] } : {}),
          },
        );
        break;
      }
      case "technique": {
        noExtraWords(parsed, 2, "technique takes an action (list, suggest, pick) and options");
        const story = one(parsed, "story");
        const list = (name: string, key: string): Record<string, string[]> =>
          parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
        result = await cmdTechnique(deps, project, parsed.positional[1] ?? "list", {
          ...(story !== undefined ? { story } : {}),
          ...list("effect", "effects"),
          ...list("pick-text", "pickText"),
          ...list("skip-text", "skipText"),
          ...(parsed.flags.has("pick-none") ? { pickNone: true } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
      case "reframe": {
        noExtraWords(parsed, 2, "reframe takes --story <id>, or the action terms");
        const story = one(parsed, "story");
        const from = one(parsed, "from");
        const material = one(parsed, "material");
        const list = (name: string, key: string): Record<string, string[]> =>
          parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
        result = await cmdReframe(deps, project, parsed.positional[1], {
          ...(story !== undefined ? { story } : {}),
          ...(from !== undefined ? { from } : {}),
          ...(material !== undefined ? { material } : {}),
          ...list("keep-text", "keepText"),
          ...list("edit-text", "editText"),
          ...list("add", "add"),
          ...(parsed.flags.has("no-terms") ? { noTerms: true } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
      case "production": {
        noExtraWords(
          parsed,
          2,
          "production takes an action (handoff, build, reaction, release, list) and options",
        );
        const opt = (name: string, key: string): Record<string, string> => {
          const value = one(parsed, name);
          return value !== undefined ? { [key]: value } : {};
        };
        result = await cmdProduction(
          deps,
          project,
          need(parsed, "story"),
          parsed.positional[1] ?? "list",
          {
            ...opt("rewrite", "rewrite"),
            ...opt("design-tokens-sha256", "designTokensSha256"),
            ...opt("producer", "producer"),
            ...opt("handoff", "handoff"),
            ...opt("artifact-sha256", "artifactSha256"),
            ...opt("source-ref", "sourceRef"),
            ...opt("mode", "mode"),
            ...opt("build", "build"),
            ...opt("url", "url"),
            ...opt("visibility", "visibility"),
            ...relayFlags(parsed),
          },
        );
        break;
      }
      case "video-prompt": {
        noExtraWords(parsed, 1, "video-prompt takes options only");
        // A value given empty, blank or over several lines is refused before
        // anything is read (D-69): an empty shell variable never picks
        // another rewrite or drops the label in silence.
        for (const name of ["story", "rewrite", "label", "final", "text-file"]) {
          const value = one(parsed, name);
          if (value !== undefined && value.trim() === "")
            throw configError(
              "missing_value",
              `--${name} was given an empty value; give it one, or leave the option out. Nothing was read or recorded.`,
            );
          if (value !== undefined && /[\r\n]/.test(value))
            throw configError(
              "invalid_value",
              `--${name} takes one line; this value has several. Nothing was read or recorded.`,
            );
        }
        const rewrite = one(parsed, "rewrite");
        const label = one(parsed, "label");
        // Filing the final-pass copy of a prompt already made (D-84).
        const final = one(parsed, "final");
        const textFile = one(parsed, "text-file");
        if (final !== undefined || textFile !== undefined) {
          if (final === undefined || textFile === undefined)
            throw configError(
              "missing_value",
              "--final <video-prompt id> and --text-file <path> go together: the prompt the final pass was made on, and the file that holds your copy. Nothing was read or recorded.",
            );
          if (rewrite !== undefined || label !== undefined)
            throw configError(
              "invalid_value",
              "--final files a copy of a prompt already made, so it takes no --rewrite and no --label. Nothing was read or recorded.",
            );
          result = await cmdVideoPromptFinal(deps, project, need(parsed, "story"), {
            final,
            textFile,
            dryRun: parsed.flags.has("dry-run"),
          });
          break;
        }
        result = await cmdVideoPrompt(deps, project, need(parsed, "story"), {
          ...(rewrite !== undefined ? { rewrite } : {}),
          ...(label !== undefined ? { label } : {}),
          dryRun: parsed.flags.has("dry-run"),
        });
        break;
      }
      case "workflow": {
        noExtraWords(parsed, 2, "workflow takes an action (derive, show, edit) and options");
        const opt = (name: string, key: string): Record<string, string> => {
          const value = one(parsed, name);
          return value !== undefined ? { [key]: value } : {};
        };
        result = await cmdWorkflow(deps, project, parsed.positional[1] ?? "show", {
          ...opt("series", "series"),
          ...opt("story", "story"),
          ...opt("skip", "skip"),
          ...opt("restore", "restore"),
          ...opt("add", "add"),
          ...opt("after", "after"),
          ...opt("before", "before"),
          ...relayFlags(parsed),
        });
        break;
      }
      case "approve":
        noExtraWords(parsed, 1, "approve takes --story <id> and --gate <gate>");
        result = await cmdApprove(
          deps,
          project,
          need(parsed, "story"),
          need(parsed, "gate"),
          relayFlags(parsed),
        );
        break;
      case "setup": {
        const skill = one(parsed, "skill-id");
        const sentence = one(parsed, "sentence");
        const flag = one(parsed, "flag");
        const task = parsed.positional[2];
        const story = one(parsed, "story");
        const channel = one(parsed, "channel");
        const language = one(parsed, "language");
        const answers = goalAnswers(parsed);
        const list = (name: string, key: string): Record<string, string[]> =>
          parsed.flags.has(name) ? { [key]: parsed.flags.get(name) ?? [] } : {};
        result = await cmdSetup(deps, project, parsed.positional[1] ?? "status", {
          ...(story !== undefined ? { story } : {}),
          ...(skill !== undefined ? { skill } : {}),
          ...(sentence !== undefined ? { sentence } : {}),
          ...(flag !== undefined ? { flag } : {}),
          ...(parsed.flags.has("supersede") ? { supersede: true } : {}),
          ...(parsed.flags.has("agree") ? { agree: true } : {}),
          ...(task !== undefined ? { task } : {}),
          ...(channel !== undefined ? { channel } : {}),
          ...(language !== undefined ? { language } : {}),
          ...(Object.keys(answers).length > 0 ? { answers } : {}),
          ...list("pick-text", "pickText"),
          ...list("drop-text", "dropText"),
          ...list("keep-text", "keepText"),
          ...list("edit-text", "editText"),
          ...(parsed.flags.has("pick-none") ? { pickNone: true } : {}),
          ...(parsed.flags.has("no-entries") ? { noEntries: true } : {}),
          ...relayFlags(parsed),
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

/**
 * A reader that stops early (`bungo ... | head`) closes the pipe while bungo
 * is still printing. That is not an error. When the result on stdout has no
 * reader any more, there is nothing left to do: stop quietly. When only the
 * progress on stderr lost its reader, the work goes on without it, so a round
 * that is being written is never cut short by a pager.
 */
function quietOnClosedPipe(stream: NodeJS.WriteStream, whenClosed: () => void): void {
  stream.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code !== "EPIPE") throw error;
    whenClosed();
  });
}

const entry = process.argv[1] ?? "";
if (/(?:^|[\\/])(?:cli\.(?:mjs|js|ts)|bungo)$/.test(entry)) {
  quietOnClosedPipe(process.stdout, () => process.exit(0));
  quietOnClosedPipe(process.stderr, () => undefined);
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
