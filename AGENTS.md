Read `README.md` for project context. Run `aep --skill`, then read the procedure it names for the task; project rules are indexed in `project-rules/README.md`.

# AGENTS.md

bungo is a Node CLI that helps AI agents write copy. One command (`bungo draft`) makes a brief (who reads the piece, and what the material explains or only names), has an agent fetch the original sources for what is only named when a project switches that on, writes a round of variants and has it reviewed; a person says how it reads (`bungo feel`) and accepts one (`bungo accept`), typed at a terminal or passed on word for word by the agent they talk to. bungo decides which skills apply, checks what agents hand in, and is the only writer of the ledger. Its help and its bundled skill (`bungo --skill`) are written for agents. Read `README.md` for the goals and `docs/design/bungo-design.md` for the decisions and what is still open (D-5 is the draft loop, D-6 structured feedback, D-7 the persona axis, D-8 the brief and reader value, D-9 the fill step, D-10 relayed words, D-11 help and the bundled skill, D-12 relayed decisions, D-13 relayed goal and setup, D-14 picks bound to content, D-21 reading comprehension: accepted design, not built).

## Install

Node 24.11 or later. bungo is not on the npm registry; install it from a GitHub tag:

```bash
npm i -g github:memorysaver/bungo#v0.22.1
bungo --version      # prints 0.22.1
npx github:memorysaver/bungo#v0.22.1 --help
```

bungo starts its agents through hc (herdr-core) 0.1.23 or later; check with `hc --version` and update with `hc update` (an older hc is warned about, not refused).

The global install puts `bungo` on your PATH (`bungo --help`, `bungo --skill`); `npx` runs it once. To upgrade, install again with the newer tag. `README.md` has the full section.

The commands below are for work on this repository itself.

## Build, test, check

The toolchain is Vite+ (`vite-plus`). There is no global `vp`; run it through npm.

```bash
npm install              # once
npm test                 # run the tests (Vitest)
npm run check            # format check, lint and type check
npm run check -- --fix   # apply formatting and safe lint fixes
npx vp pack              # build the single-file CLI into dist/cli.mjs
node dist/cli.mjs --help
node dist/cli.mjs --skill            # the bundled skill; --skill <name> a procedure, --skill --ref <name> a reference
node dist/cli.mjs next --story demo-story --project tests/fixtures/sample-project
node dist/cli.mjs story show --story quick-story --project tests/fixtures/sample-project
```

Before you hand work back: `npm test` passes, `npm run check` is clean, `npm run bundle` builds. Configuration for all three lives in `vite.config.ts`; do not add separate config files for the formatter, the linter, the test runner or the bundler.

Node 24.11 or later. The CLI itself has no runtime dependencies: keep it that way unless the owner agrees. The built `dist/cli.mjs` is in the tree so a GitHub install has the binary; rebuild it with `npx vp pack`.

## Layout

```text
src/core/       pure logic over in-memory data (draft.ts is the draft loop,
                brief.ts the reader card, the material check and reader value,
                fill.ts what a fetch hands in and how it is checked,
                feedback.ts what a reaction comes down to)
src/host/       file system, run state, ledger, lock and setup IO, the commands;
                watch.ts looks at a started terminal, ux.ts is how a person is asked
src/hc/         HcClient: stdio JSON-RPC through `hc connect`, behind an interface
src/adapters/   agent adapters: {model, effort, permissions, cwd} -> argv
src/cli.ts      argument parsing and exit codes
src/help.ts     the command map of `--help` and the exact arguments of `<command> --help`
src/skill/      the skill bundled into the CLI: SKILL.md, procedures/ and references/ as
                Markdown, imported as text (vite.config.ts sets that up for pack and for tests)
tests/          tests, plus tests/fixtures/sample-project (a small project to try the CLI on)
                and tests/fixtures/feedback (what a person really said about a round)
decisions/      decision records, e.g. the skill inventory
docs/design/bungo-design.md
                the long-form design: decisions, the review-finding map, status and known limits
CHANGELOG.md    one entry per version
```

## Rules for this codebase

1. **Core is pure.** Nothing under `src/core/` touches the file system, starts a process, opens a connection or reads the environment. It may import `node:crypto` and `node:path` for hashing and path arithmetic, and other files in `src/core/`. A test enforces this. If core needs something from disk, the host reads it and passes it in.
2. **Only the host writes state.** The ledger, the skills lock, setup files and evidence are written by `src/host/commands.ts` and nowhere else. Workers write only inside their attempt's candidate dir, and the host checks that dir before reading anything from it.
3. **Every draft is reviewed by someone else, and only a person makes it final.** Two things have no switch: every draft is read by an independent review (a separate run, never the writer's role), and a draft is final only when a person accepts it, at a terminal or in words their agent relays (rule 4). Do not add a setting, flag, module or packet field that turns either off. A review gives notes; it never keeps drafts from the person and never stands in for their acceptance. Topic research, outline, fact check and the fill step are optional modules: off unless a project's rules layers switch them on, for the project, for a genre or for one story (`modules`). Add an optional step as a module and never make one a precondition of `draft`. On the staged path, rule layers may still add gates and hard rules and cannot remove them.
4. **A person's words come from the person: typed, or passed on word for word by the agent they talk to.** A goal (`bungo goal`), a reaction and what it comes down to (`bungo feel`), an instruction of theirs (`bungo direction --decided-by person`), a story's limits they set (`bungo story limits --decided-by person`; an agent sets them only with the person's relayed words that left it to the agent, D-60), an acceptance (`bungo accept`), an approval of a staged gate (`bungo approve`), and every setup decision (`bungo setup goal`, `voice`, `keep`, `decide`, `choose`, `log`, `standard`, `principles`) are recorded either from someone at a terminal or from a relay: the agent that drives bungo passes on what the person said, exactly, and says where they said it (`--relayed-from`, with `--verbatim`, `--verbatim-file` or, for a goal, its answer flags or a JSON file of the answers). No step needs a terminal. A relayed record carries the source kind `relayed`, the stated place and the digest of the words, and counts as the person's own wherever a typed one does (`fromPerson`). What does not change: the words and the place are both required; a shell that belongs to a run can never relay, so nothing a worker writes is read as a person's words; what a person accepts (a variant, their own text by its file, or a rewrite by its id) is named, never read out of their words; an agent's reading of a person's words (the extractor's entries) is a proposal until the person keeps, rewords or drops each entry, and nothing is kept by default, at a terminal or relayed. Every place that tells an agent how to relay says the same thing: the person's exact words, never a summary, a tidied version or the agent's own wording; keep it that way in help, skill and messages. Do not add a way to record a person's words that carries no words or no source, and do not let a relay choose for the person. Feel holds only the person's own words about how a piece reads; an instruction, or what an agent decided for the person (also under their delegation), is direction (`bungo direction`), recorded with who decided it, and an agent's direction is never read as the person's words (D-58). `bungo feel --replay <file> --replay-source <where>` is the legacy path for words the running agent did not hear itself: it is recorded with a replay source, is labelled as a replay wherever it is shown or handed to an agent, and is never a confirmation: what an extractor takes from it stays `unconfirmed-replay`, nothing of it enters the voice log or a principles update, it cannot accept a draft, it cannot follow another replay nobody confirmed, and words a person set aside are not replayed again. A replay becomes the person's only when they confirm it, at a terminal or through a relayed answer (`--replayed-words`). The setup choices among proposals (`bungo setup choose`, `log`, `standard`, `principles`) and the entries of `bungo feel` are relayed as what the person picked, each item named by its content, the text the person was shown (`--pick-text`, `--keep-text`, `--drop-text`, `--edit-text`; `--pick-none`, `--no-entries` for none), together with their reply in `--verbatim`: a pick is never recorded without their words, a relay that names no pick is refused, what is not named is not chosen, exactly as at a terminal (docs/design/bungo-design.md D-13), and a pick is recorded only when its text matches exactly one item of the latest proposal (for setup, the latest reviewed one), after whitespace is normalized and nothing else (D-14). Do not bring back a pick by number or id alone, and do not make the match fuzzy. Do not add a command that records a person's words with no relayed form. A command takes only its own flags: a flag it does not take is refused before anything is recorded, so a `--dry-run` it does not have can never record.
5. **No fixed copy or hook types.** No `hook_type`-style enum in any schema, no title or hook templates in code or default rules. Each piece is decided from the confirmed goal.
6. **bungo's rules dir is `story-rules/`.** Do not introduce another name for it, and do not name bungo concepts after another tool's directories.
7. **hc is never started by tests.** Tests use the fake client in `tests/helpers.ts` and the in-memory transport in `tests/hc/`.
8. **Do not guess Vite+ flags or config keys.** Read `npx vp help <command>` and the Vite+ docs first.
9. **bungo never picks a model.** Routes come from the `routing` block of a project's rules layers. Do not add a default route, a fallback model or a model name to the code; a role without a route is not dispatched. (The one model name in the code is the target `bungo video-prompt` writes for, Kling 4.5, D-83: no route, and bungo never calls it.) That holds for the extractor of `bungo feel` too (`feel.extractor`): without a route the person's words are recorded and nothing is taken from them.
10. **Agents never write `story-rules/`.** An agent's setup work is a candidate like any other. What a person said or chose is written by the host, from a command that takes their own words (rule 4).
11. **The version has one value.** `package.json` and `VERSION` in `src/cli.ts` must agree, and `CHANGELOG.md` needs an entry for it; `tests/version.test.ts` checks.
12. **The fixture is byte-exact.** `tests/fixtures/sample-project` is excluded from formatting because its skills are locked by digest. After changing a fixture skill, regenerate its lock with `node dist/cli.mjs lock --project tests/fixtures/sample-project` and commit both.
13. **bungo has no scoring standard, no round cap and no threshold.** The standard copy is held to comes from the project's `story-rules/setup/standard.json`, the round cap from `review_loop` in its rules layers (for one story, `bungo story limits` writes it into the story's own layer, with who decided, D-60), and the number of reactions that makes a principles update due from `compounding`. What the fill step may spend comes from `fill` in the rules layers (`max_attempts`, `max_gaps`). Do not add a default bar, a threshold, an award or benchmark name, or a fallback number to the code. Without a cap no draft round is written and no review is dispatched; with the fill module on and no `fill` caps, no round is written either. A standard is optional for `draft` (the reviewer then judges from the principles and the goal, and bungo says so); the staged copy stage is still not dispatched without one. Without a `compounding` threshold bungo only reports the count. A data-backed bar never passes without evidence the research recorded, and no review ever stands in for a person's acceptance. Whether a rationale or a rhetoric preference "came back" is not a threshold either: the host only counts kinds said in two or more reactions, an agent's reviewed proposal says whether two entries mean the same, and a person confirms it.
14. **bungo knows no genre.** Genres, their kinds, their principle skills and their module switches are declared in a project's rules layers (`genres`, `genre`). Do not add a genre list to the code and do not branch on a genre's kind: a kind is a word told to the agents. A test checks.
15. **Agent CLI flags are read, not guessed.** An adapter's flags come from that CLI's own `--help`. Every adapter passes its CLI's flag for running without permission prompts, because nobody sits at a worker's terminal. A step that has to reach the web (`network: true` on its step definition: the fill step, research, the fact check) is started with the same flags; do not add a sandbox that would cut it off, and do not give network access to a step that writes or judges copy. The host answers one dialog only: a folder-trust dialog an adapter declares, in the terminal of a run dir the host itself created. Anything else on a screen is shown to the person, never typed at.
16. **A quote is checked, not believed.** An entry the extractor proposes must quote a span of the person's words, and the host looks the span up. A source quote a reviewer cites for a rhetorical line is looked up by the host in its own copy of the material; one it cannot find is reported as rejected. A passage the brief cites as explaining a claim is looked up the same way; one it cannot find makes the claim a gap. A paragraph or a term a reviewer names in a draft has to be in the draft as written. A passage the fill step fetched is looked up in the copy of the source that step saved, and one that is not there is rejected; the host does not open the source itself, and says so wherever a fetched passage is shown. Do not replace any of these lookups with an agent's say-so.
17. **A persona is a skill, not a rule of the code.** How an agent talks to the person (its notes, questions, read-backs) is a skill on the `persona` axis that a project composes by layer, genre or role, swaps, or leaves out. bungo ships none: no persona text in the code, no default persona, and no code path that needs one. An example lives in the sample project. The host's own fixed strings are not a persona and do not follow one.

18. **The brief is shown, never a gate; a gap is filled only from its source, by the fill step.** Every draft round starts with a brief: a reader card and a check of what the material explains or only names. It is printed and nothing waits for an answer; do not add a prompt, a flag or a setting that makes the person approve it before the round is written. The reader card is an agent's reading: it is labelled as that wherever it is shown or handed on, and is never recorded as the person's words. The brief step looks nothing up and fills nothing. With the `fill` module on, a separate step sends the researcher's role to the original sources for the gaps. That step may only bring back what a source says: the exact words, the source's address, where in it they are, the day they were fetched, and a saved copy of the source. It never writes a passage of its own, never writes copy, and returns what it cannot retrieve, or what is a decision and not a fact, as unfilled with the reason. The host checks every passage against the saved copy, attaches what holds as material of the kind `fetched` with its provenance (a kind no person's file is given), and has the gaps checked again by the reviewer's role, never by the role that fetched. Neither step is a gate: a fetch or a re-check that does not come back within the project's cap leaves the gaps as gaps, and the round goes on. The writer is told to explain a thing from what it was given or leave it out. The person's own stance, in their own words (a direction they gave, or their text attached as `verbatim`), is theirs: the brief lists it as a stance, found by the host in that file, never as a gap, and the writer keeps it; a fact, a number, an event or another's words still needs a source (D-60). Do not let the brief, the writer or the host fill a gap, do not make a gap explained without the re-check and the host's lookup, and do not hand a later step an agent's own file in place of the host's checked copy.

19. **How to write well is a skill, not a rule of the code.** What a good reader card holds, when a view counts as explained, what a paragraph has to give a reader, and any line of the owner's about how copy should read live in a principle skill that a project composes by layer or genre. The code holds the steps and the checks; its prompts say that the principle skills decide and do not repeat them. An example, `house/reader-first`, lives in the sample project. Do not move its text, the owner's line or its exemplar into `src/`; a test checks.

20. **The CLI's guidance is for agents, and it is held to the code.** `bungo --help` is a command map: groups by stage, one line per command, options, examples, and the closing "For coding agents" block. `bungo <command> --help` gives exact arguments. Longer guidance lives in the bundled skill (`src/skill/`): the main `SKILL.md`, a procedure per part of the work, and references, printed by `bungo --skill [NAME] [--ref NAME|PATH]`. Do not put tutorial prose back into the help. The main skill is written for the agent a person talks to, which drives bungo itself: no editor and no other agent stands in between; keep it free of channel, brand and agent names. What a worker inside a run is told comes from its packet, which the code builds: the `worker` reference defers to it and must not grow a second set of rules. When a command, a flag, a step, a module or a field changes, change the help and the skills with it; `tests/skill.test.ts` fails when they name something the CLI does not have.

## Public repository rules

This repository is public.

- Do not write the owner's personal name anywhere. The copyright line in `LICENSE` and `README.md` is the only place it appears; leave those lines alone.
- Do not name other internal tools. Refer to the tool that owns the reference repo's development rules as "the existing project CLI".
- No absolute local paths in any tracked file, tests included. Tests use the system temp dir and relative fixtures.
- `docs/` holds AEP-managed project docs, written through `aep`, and uses AEP's default paths under it (the designs store is `docs/design/`). The long-form design is `docs/design/bungo-design.md`. Accepted tradeoffs also live as native records in `project-roadmap/decisions/`. Other decision notes may go in `decisions/`.
- `docs-draft/` is local reference material and is ignored by git. Never stage it.
- `examples/` is public and tracked. An example may be built from a real project's setup, and everything in it is de-identified: no owner's name, no host, channel or account ids or handles, no employer names, no voice ids, no email addresses, no absolute paths, no real quotes of a person (except as below), no unreleased real content, no run state (`.bungo/`) and no evidence of real runs. The words and answers a person gives in an example (goals, reactions, choices) are invented, and the example's README says so. Skills in an example are written for it, not copied from the real project, with one exception: the `ih/voice` skill of `examples/indiehack-in` is the channel's real voice file, because the channel releases that voice itself; its section 1 is kept word for word, and the supporting quotes inside that file are the only real quotes allowed in `examples/`, kept with their dates and without message ids, internal file names or paths (D-examples-voice). Every example runs: `bungo status --project examples/<name>` and `bungo lock --check` exit 0; `tests/examples.test.ts` checks that and scans `examples/` for identifying strings (D-examples-public, D-examples-voice).
- Do not change the wording or positioning of `README.md` without the owner asking.
- Work on a branch. Do not push, merge to main or change remotes unless the owner asks.
- Reference repositories and shared skill folders outside this repo are read-only.
