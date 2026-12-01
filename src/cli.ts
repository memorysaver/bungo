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
  cmdAccept,
  cmdAdopt,
  cmdApprove,
  cmdCollect,
  cmdDraft,
  cmdFeel,
  cmdGoal,
  cmdInit,
  cmdLock,
  cmdNext,
  cmdRun,
  cmdSetup,
  cmdStatus,
  cmdStory,
  type CommandResult,
  type Deps,
} from "./host/commands.ts";
import { ttyHuman } from "./host/human.ts";

/** Kept equal to the version in package.json; a test compares the two. */
export const VERSION = "0.5.0";

export const HELP = `bungo ${VERSION} — helps AI agents write copy

One command writes a round of drafts, one independent review pass reads it,
and you answer with how it reads. Agents write into a candidate folder; only
bungo writes the ledger; only you accept a draft.

Usage: bungo <command> [options]

Start
  init [--story <id>] [--topic <text>] [--material <path>]...
                                 lay out a project and a first story. Routes
                                 are written as placeholders for you to fill
                                 in: bungo names no model
      [--kind <word>]            what the material is: script, outline, notes
      [--genre <id>] [--genre-kind <word>]
                                 declare the genre the project writes in
      [--max-rounds <n>]         the project's round cap, if you know it
  story add --story <id> [--topic <text>] [--material <path>]...
                                 a new story in this project
      [--kind <word>] [--brand <id>] [--series <id>]
                                 what the material is; the brand and series
                                 layers the story is composed with
  story add-material --story <id> <path>... [--kind <word>]
                                 attach what the piece is written from (an
                                 existing script, an outline, notes); bungo
                                 copies and hashes it into the story's evidence
  story topic --story <id> <text>
                                 say what the piece is about
  story show --story <id>        the story as bungo sees it

The draft loop
  draft --story <id>             write one round, start to finish, and print
                                 it: assemble the genre's principles and the
                                 goal from the project's settings (shown, not
                                 asked), make a brief (who reads the piece,
                                 and what the material explains or only
                                 names; shown, not asked), with the fill
                                 module on send an agent to the original
                                 sources for what is only named and check the
                                 material again, have a writer write two or
                                 three variants, have a reviewer who did not
                                 write them give short notes, among them what
                                 each paragraph gives the reader
      [--dry-run]                show what would be assembled, and how the
                                 fill step's agent would be started; start
                                 nothing
  feel --story <id>              (you, at a terminal) say how the round reads
                                 in your own words and pick a direction. Your
                                 words are kept as typed. With an extractor
                                 routed ("feel.extractor"), an agent then
                                 proposes what they come down to in five
                                 fields (how you read the material, why you
                                 decided, rhetoric and what it is tied to,
                                 your own version, what you have not seen);
                                 you keep, edit, delete or add each entry.
                                 The next round answers every entry
      --replay <file> --replay-source "<where it was said>"
                                 record what the person ALREADY said somewhere
                                 else, labelled as a replay. It confirms
                                 nothing: entries stay unconfirmed, nothing
                                 goes to the voice log, and a second replay
                                 in a row is refused until the person runs
                                 feel at a terminal
  accept --story <id> [--variant <id>]
                                 (you, at a terminal) take one variant as the
                                 piece. It is your decision; it publishes
                                 nothing

See where things stand
  next --story <id>              the draft loop and the staged path, and the
                                 skills the next staged step applies
                                 (preview only: starts nothing, writes nothing)
  status [--story <id>] [--run <id>]
                                 runs bungo knows about (does not contact hc)

Optional modules and the staged path
  Topic research, outline, fact check and fill are optional modules. They are
  off until a rules layer switches them on ("modules": {"research": true}),
  for the project, for a genre or for one story. With a module on, draft runs
  its step in the same round.
  fill: when the brief finds gaps, an agent (the route of "copy.researcher")
  goes to the original sources, with network access, and hands in the
  passages that explain them, each with its address, where in the source it
  is and the day it was fetched, next to a saved copy of the source. bungo
  looks every passage up in that copy, attaches what holds to the story as
  material of the kind "fetched", and has the reviewer's role check those
  gaps again. A gap nobody could fill stays a gap, with the reason, and the
  writer leaves it out. It needs "fill": {"max_attempts": n, "max_gaps": n}
  in a rules layer; bungo has no number of its own.
  The research, outline and fact_check switches also open the stages of the
  staged path, which is driven step by step:
  run <stage> --story <id>       build the next role's work packet, hand it to
                                 hc, and return once the agent is seen at work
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
  goal --story <id> [--stage copy]
                                 (you) give one piece its own goal instead of
                                 the project's default
  approve --story <id> --gate <gate>
                                 (you) record your decision for the pending gate

Project setup (you lead; an agent assists)
  setup status                   where setup stands and what is waiting
  setup goal                     (you) the project's default goal: channel,
                                 language and three answers
  setup voice [--skill <id>]     (you) confirm the text of the voice skill
  setup lint [--skill <id>]      flag rule-like sentences in the voice
  setup keep --sentence <sha256 prefix>
                                 (you) "this sentence stays", for a voice
                                 sentence the lint flagged as rule-like
  setup choose                   (you) pick from sample lines that passed review
  setup log                      (you) confirm voice-log entries an agent
                                 proposed
  setup decide --flag <id prefix>
                                 (you) decide a contradiction between the voice
                                 and a principles or route skill
  setup standard                 (you) choose the project's scoring standard
                                 from proposals that passed review; keep, drop
                                 or reword each bar
  setup principles               (you) confirm principle edits proposed from
                                 your reactions; bungo writes the confirmed
                                 ones into skills kept in this project
  setup assist <task> [--dry-run]
                                 hand one setup task to an agent; its result is
                                 a proposal, collected with collect --run <id>
      samples                    contrasting sample lines for the person
      samples-review             independent review of those lines (required
                                 before anyone is shown them)
      voice-check [--skill <id>] compare every voice sentence with the
                                 principles and route skills; contradictions
                                 become flags. It never blocks draft
      voice-log                  propose voice-log entries from words the
                                 person already said
      standard [--story <id>]    propose a recommended scoring standard and one
                                 or two alternatives, for the project's genre,
                                 principles and goal; a second proposal is
                                 given the first one's review findings
      standard-review            independent review of that proposal (required
                                 before anyone is shown it)
      principles                 propose edits to the principle skills from
                                 the reactions in the voice log
      principles-review          independent review of those edits (required
                                 before anyone is shown them)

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

Every command that records what you say asks the same way: your words are
kept as typed, then "Record this? [y] record · [n] cancel", then what was
recorded and what comes next. Times are shown in local time with the zone.

Stages: topic, outline, copy, script, social, ready, published, learned
Models: bungo names none. Each role's agent, model and effort come from
        "routing" in the project's story-rules layers ("copy.writer" and
        "copy.reviewer" for a draft round, "feel.extractor" for taking your
        words apart); a role without a route is not dispatched.
Skills: a skill sits on one axis: route, style, principles or persona. A
        persona skill says how an agent talks to you about the work (its
        notes, questions, read-backs), never how the copy reads. bungo ships
        none: a project composes one in a layer, a genre or a role where it
        fits, swaps it, or leaves it out.
Genres: bungo knows none. A project declares its genres under "genres" in a
        rules layer and chooses one with "genre"; a genre can carry its own
        principle skills and switch modules.
Rounds: bungo has no round cap and no scoring standard of its own. A round
        is written only while fewer than "review_loop": {"max_rounds": n}
        rounds exist; at the cap you accept or raise it. The fill step is
        capped the same way, by "fill" in a rules layer. A standard is
        optional for draft: without one the reviewer judges from the
        principles and the goal. A review never passes or fails a draft in
        front of you, and nothing is final until you accept it.
Exit codes: 0 ok · 1 a check failed · 2 bad arguments or config ·
            3 waiting on a person, a run or evidence · 4 conflict
`;

export const MANUAL = `bungo operating manual (for agents)

1. To write copy for a story, run \`bungo draft --story <id>\`. It runs in
   the foreground until the round is written and reviewed, prints progress on
   stderr and the variants with the reviewer's notes on stdout. It is safe to
   run again: steps that are done are kept, and a step still at work is
   picked up, never started twice.
   A round starts with a brief: a reader card and a list of what the material
   explains and what it only names (the gaps). Both are printed for the
   person and nothing waits for them. With the fill module on, bungo itself
   sends an agent to the original sources for the gaps, checks every passage
   it hands in, attaches what holds as material and has the gaps checked
   again, all inside the same command. Show the person what was fetched and
   what stayed a gap. Do not fill a gap yourself and do not relay one to
   another agent: with the module off, getting more material is the person's.
2. When a round is printed, stop and show it to the person. Only they can run
   \`bungo feel\` (how it reads, in their words) and \`bungo accept\`. Those
   commands need a person at a terminal; nothing you write is read as their
   words. Do not answer for them.
   When the person already told you how it reads somewhere else, and only
   then, you may record exactly what they said with \`bungo feel --story
   <id> --replay <file> --replay-source "<where they said it>"\`. Put their
   words in the file unchanged: do not tidy, shorten, translate or add to
   them, and never write what you think they would say. A replay is labelled
   as one, confirms nothing, and a second one in a row is refused: tell the
   person to run \`bungo feel\` at a terminal.
3. Do not run \`bungo draft\` again before the person has reacted: it refuses
   (exit 3) and names the command they run.
4. If draft says the round cap is reached, tell the person: they accept the
   current draft or raise the cap in a rules layer. Do not raise it yourself.
5. bungo never picks a model. Routes come from the project's rules layers; if
   a role has no route, or a route is still a placeholder, say so and stop.
6. A story is written from its topic and its attached material. To attach an
   existing script, outline or notes: \`bungo story add-material --story <id>
   <path>...\`. Do not paste material into a prompt yourself.
7. If you are the worker inside a run: read packet/prompt.md, read the skills
   it lists from the paths it gives, write only inside your candidate folder,
   and write result.json last with the identity values from the prompt.
8. If you are the reviewer of a draft round: give short notes on three
   things only, whether the principles fit this genre, whether the content
   is right for the goal, and what the reader on the reader card gains from
   each paragraph, and offer three or four directions that are about these
   drafts. List every term, name or stance the copy uses and never explains,
   copied as written. You do not pass or fail anything. If you are the writer:
   explain a stance from what you were given or leave it out, and never make
   an explanation up. If the step is the brief: write no copy, quote the
   material exactly, and mark what it only names as a gap. If the step is the
   fill: go to the original source, save its text as you retrieved it, quote
   it exactly with its address and where in it the words are, and mark what
   you cannot retrieve as unfilled with the reason; never write a passage
   from memory. If the step is the re-check: say for each gap whether what
   was fetched explains it, and quote the words. When the packet lists
   entries of the person's feedback, say for each entry and each variant
   whether it was answered; when an entry needs source quotes, give every
   rhetorical line with the file and the exact words it rests on, or mark it
   rejected. bungo looks every quote up itself.
9. Do not edit story-ledger/, story-rules/ or evidence. bungo checks.
10. Project setup is led by the person. You may run \`bungo setup status\`,
   \`bungo setup lint\`, \`bungo setup assist <task>\` and \`bungo collect\`.
   What a setup run writes is a proposal. Only the person can run setup goal,
   voice, keep, choose, log, decide, standard and principles; tell them the
   command and stop.
11. A scoring standard is optional for draft. When the person wants one, run
   \`bungo setup assist standard\`, then \`bungo setup assist
   standard-review\`, collect both, and tell them to run \`bungo setup
   standard\`. Do not write one yourself.
12. When bungo says a principles update is due, run \`bungo setup assist
   principles\`, then \`bungo setup assist principles-review\`, collect both,
   and tell the person to run \`bungo setup principles\`.
13. The staged path (\`next\`, \`run\`, \`collect\`, \`adopt\`) drives the
   optional modules step by step when a project wants that. Ask \`bungo next
   --story <id> --json\` what comes next and do only that. \`run\` returns
   with a run id once the agent is seen at work (exit 3 means "in progress").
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
  "keep",
  "edit",
  "add",
  "replayed-words",
  "audience",
  "desired-action",
  "takeaway",
]);
const BOOLEAN_FLAGS = new Set([
  "json",
  "dry-run",
  "check",
  "offline",
  "help",
  "version",
  "skill",
  "no-entries",
  "needs-source-quote",
]);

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
      case "init": {
        noExtraWords(parsed, 1, "init takes options only; use --project <dir> for another folder");
        const story = one(parsed, "story");
        const topic = one(parsed, "topic");
        const kind = one(parsed, "kind");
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
          ...(genre !== undefined ? { genre } : {}),
          ...(genreKind !== undefined ? { genreKind } : {}),
          ...(maxRounds !== undefined ? { maxRounds: Number(maxRounds) } : {}),
        });
        break;
      }
      case "story": {
        const action = parsed.positional[1] ?? "show";
        const rest = parsed.positional.slice(2);
        const kind = one(parsed, "kind");
        const brand = one(parsed, "brand");
        const series = one(parsed, "series");
        const flagTopic = one(parsed, "topic");
        // Bare words are the topic of `story topic` and the files of
        // `story add-material`. Anywhere else they would be dropped, so they are refused.
        if (action === "topic" && flagTopic !== undefined && rest.length > 0)
          throw configError(
            "extra_arguments",
            "Give the topic once: as --topic <text>, or as the words after the command. See bungo --help.",
          );
        if (action !== "topic" && action !== "add-material")
          noExtraWords(parsed, 2, `story ${action} takes files as --material <path>`);
        const topic = flagTopic ?? (action === "topic" ? rest.join(" ") : undefined);
        result = cmdStory(deps, project, action, {
          story: need(parsed, "story"),
          ...(topic !== undefined ? { topic } : {}),
          material: [
            ...(parsed.flags.get("material") ?? []),
            ...(action === "add-material" ? rest : []),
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
        });
        break;
      case "feel": {
        noExtraWords(
          parsed,
          1,
          "feel takes --story <id>; your words are asked for at the terminal",
        );
        const replay = one(parsed, "replay");
        const replaySource = one(parsed, "replay-source");
        const direction = one(parsed, "direction");
        const replayedWords = one(parsed, "replayed-words");
        result = await cmdFeel(deps, project, need(parsed, "story"), {
          ...(replay !== undefined ? { replay } : {}),
          ...(replaySource !== undefined ? { replaySource } : {}),
          ...relayFlags(parsed),
          ...(direction !== undefined ? { direction } : {}),
          ...(parsed.flags.has("keep") ? { keep: parsed.flags.get("keep") ?? [] } : {}),
          ...(parsed.flags.has("edit") ? { edit: parsed.flags.get("edit") ?? [] } : {}),
          ...(parsed.flags.has("add") ? { add: parsed.flags.get("add") ?? [] } : {}),
          ...(parsed.flags.has("no-entries") ? { noEntries: true } : {}),
          ...(parsed.flags.has("needs-source-quote") ? { needsSourceQuote: true } : {}),
          ...(replayedWords !== undefined ? { replayedWords } : {}),
        });
        break;
      }
      case "accept": {
        noExtraWords(parsed, 1, "accept takes --story <id> and --variant <id>");
        const variant = one(parsed, "variant");
        result = await cmdAccept(deps, project, need(parsed, "story"), {
          ...(variant !== undefined ? { variant } : {}),
          ...relayFlags(parsed),
        });
        break;
      }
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
      case "goal": {
        const audience = one(parsed, "audience");
        const desiredAction = one(parsed, "desired-action");
        const takeaway = one(parsed, "takeaway");
        result = await cmdGoal(
          deps,
          project,
          need(parsed, "story"),
          one(parsed, "stage") ?? "copy",
          {
            ...relayFlags(parsed),
            answers: {
              ...(audience !== undefined ? { audience } : {}),
              ...(desiredAction !== undefined ? { desired_action: desiredAction } : {}),
              ...(takeaway !== undefined ? { takeaway } : {}),
            },
          },
        );
        break;
      }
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
