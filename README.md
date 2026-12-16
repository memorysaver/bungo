<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/cover-ink-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/cover-paper-light.png">
    <img src="assets/brand/cover-ink-dark.png" alt="bungo, written 文豪 in brush calligraphy" width="1280">
  </picture>
</p>

# bungo

bungo is a system that helps AI agents write copy, implemented as a single-file Node CLI. It walks an AI agent through producing copy step by step and adapts to a wide range of copywriting needs: from topic, title and hook to scripts and social posts, with a look back once the piece is live.

The AI agent writes the drafts. bungo decides what step comes next, which rules apply to that step, and whether the result can be adopted. Running terminals and agents is handled by hc (herdr-core).

> Status: version 0.24.0. `docs/design/bungo-design.md` records the decisions behind it, the status of each item and the known limits; `CHANGELOG.md` lists what each version added.

> For agents: this page is a short overview for people. The agent that drives bungo reads `bungo --help` (a command map) and `bungo --skill` (the bundled skill, with a procedure for each part of the work).


## Install

bungo is not on the npm registry. It installs only from a GitHub tag, and each tag carries the built `dist/cli.mjs`. It needs Node 24.11 or later.

It starts agents through hc (herdr-core) 0.1.23 or later: check with `hc --version`, update with `hc update`.

```bash
npm i -g github:memorysaver/bungo#v0.24.0
bungo --version      # prints 0.24.0
```

The global install puts `bungo` on your PATH. Then run `bungo --help` and `bungo --skill`.

To run it once without installing, use `npx` with the same tag:

```bash
npx github:memorysaver/bungo#v0.24.0 --help
```

To upgrade, install again with a newer tag from the [tags page](https://github.com/memorysaver/bungo/tags), for example `npm i -g github:memorysaver/bungo#vX.Y.Z`, then check that `bungo --version` prints the new version.

## Why

Copywriting rules keep piling up: how to write a title, how many words go on a cover, how conversational the narration should be, how facts are checked, who is not allowed to review their own draft. These rules end up scattered across skills and repositories, the same rule often exists in two versions, and an agent may not read the right one.

bungo sets out to solve three problems:

1. **A single source of state**: where each piece of copy stands is read only from the ledger, not from memory or chat history.
2. **Explicit rule composition**: the skills applied at each stage are computed by the CLI, not picked by the agent.
3. **Reproducible results**: every run records and locks which skill versions and which inputs it used.

## The copy workflow

```text
draft → feel → draft → … → accept
```

Copy is written in a loop of three commands. One command writes a round, one independent review pass reads it, and you answer with how it reads.

- `bungo draft` writes one round: a writer writes two or three variants in one work package, and a reviewer that did not write them reads exactly those variants.
- Before the writer starts, a brief is made and shown to you without waiting for you: a reader card (who reads the piece, what they already know, what they should walk away with) and a check of the material that lists what it explains and what it only names. With the `fill` module on, bungo then sends an agent to the original sources for the gaps: it brings back the passages that explain them, each with its address, where in the source it is and the day it was fetched; bungo looks every passage up in the copy of the source the agent saved, attaches what holds to the story as material, and has those gaps checked again before the writer starts. A gap nobody could fill stays a gap, with the reason, and the writer has to explain a thing from the material or leave it out. With the module off nothing is fetched.
- The review gives short notes on three questions: do the principles fit this genre, is the content right for its goal, and what does the reader gain from each paragraph. Terms the copy uses and never explains are printed as rejected. It never passes or fails a round, and you always see the drafts.
- `bungo feel` records how the round reads, in your own words, with a direction for the next one. The next round is written from that; a round is never followed by another without your reaction.
- `bungo accept` is your decision that one variant is the piece. Nothing is final before it, and it publishes nothing.
- How many rounds are written is the project's setting. At that cap you accept the current draft or raise the cap.
- Goals, reactions, acceptances and approvals are your own words. You type them at a terminal, or the agent you talk to passes them on word for word and says where you said them (`--relayed-from`, `--verbatim`); a relayed record is marked as relayed and counts as yours. The same holds for every setup decision: the project's default goal (`setup goal`), `setup voice`, `keep`, `decide`, and the choices among proposals (`setup choose`, `log`, `standard`, `principles`, which name what you picked with flags and carry your reply as you said it). No step needs a terminal. When you change your mind about a contradiction you decided, `setup decide --supersede` records the new decision; the earlier one stays on record as superseded. An agent's summary or its own wording does not belong there, and an agent that bungo started for a run can record nothing as yours.
- Every reaction is kept in the project's voice log, and enough of them make an update of the project's principles due, which you confirm edit by edit.

### Optional modules and the staged path

Topic research, outline, fact check and fill are optional modules. They are off until the project's rule layers switch them on, for the whole project, for a genre or for one story. With a module on, `bungo draft` runs its step in the same round. The fill step also needs to be told what it may spend (`"fill": {"max_attempts": n, "max_gaps": n}` in a rule layer); bungo has no number of its own. A module's step is routed under its own stage: `outline.*` and `script.*` routes (such as `outline.writer`, `outline.reviewer`, `script.writer`) do not inherit `copy.*`. A bare `writer` or `reviewer` key applies to that role in every stage. Setup work (`bungo setup assist`) is routed from the shared layer by `setup.<role>`, then the bare `<role>`; the setup reviewer then falls back to `copy.reviewer`, and an explicit `setup.reviewer` always wins.

The research, outline and fact-check switches also open the stages of the staged path, for projects that want to go one stage at a time:

```text
topic → outline → copy → script → social → ready → published → learned
```

- The topic and outline stages run only when their module is on; otherwise they are passed over.
- With topic research on, a topic must pass a trend check and receive a GO before any final title, cover text or hook is written.
- Every stage that is on must pass its checks before moving on; jumping straight to a later stage does not bypass earlier gates.
- Reviews always happen in a separate context; a writer never reviews their own draft. This has no switch, on either path.
- Publishing requires human approval, typed by a person at a terminal or relayed word for word by the agent they talk to (`bungo approve ... --relayed-from "<where>" --verbatim "<their words>"`).
- After release, bungo records observations and rule proposals only; it never edits active rules directly.

## Main commands

```text
bungo init --story <id> [--brand <id>] --topic "<text>"  # Lay out a project and a first story
bungo story add-material --story <id> <path>...   # Attach what the piece is written from
bungo story add-material --story <id> <path> --kind base-draft
                                                  # The version to rewrite: kept where you ask no change
bungo story remove-material --story <id> <name>   # Take a file out of the material (a new revision)
bungo draft --story <id>                          # Write one round and have it reviewed
bungo round --story <id>                          # Print the latest round again
bungo feel --story <id>                           # (you) Say how it reads, pick a direction,
                                                  #       then keep, edit or delete what it comes down to
bungo feel --story <id> --relayed-from chat --verbatim "<your exact words>"
                                                  # The same, passed on by the agent you talk to
bungo reframe --story <id> [--from feel|goal|direction]
                                                  # (you) Keep, reword or drop named terms for how it should feel
bungo accept --story <id> [--variant <id>]        # (you) Take one variant as the piece
bungo video-prompt --story <id> [--rewrite <id>]  # The prompt for Kling 4.5, and a sheet for you
bungo workflow derive [--series <id>]             # Record the process the series' pieces went through
bungo workflow edit --series <id> --skip <stage> --relayed-from chat --verbatim "<your exact words>"
                                                  # (you) Change that process in your own words
bungo --skill                                     # For agents: the bundled skill; --skill <name> for one procedure
```

`init` writes the rule layers, a story and the host config, and prints what to fill in. The agent routes are placeholders: bungo names no model. `story add-material` attaches an existing script, outline or notes; bungo copies and hashes each file into the story's evidence, and the writer works from it instead of starting again from the topic. Two kinds mark a version of the piece itself, and neither is evidence for the brief: `--kind prior-draft` is an earlier version the writer must not copy, and `--kind base-draft` is the one version you want rewritten: the writer starts from it, keeps every passage you did not ask to change, and lists what it removed or rewrote and why. A story takes one base draft, never next to a prior draft.

At a terminal, `init` may ask: "Record the project's default goal now? It is five short answers." You can skip it and run `bungo setup goal` later, or give a piece's goal with `bungo goal --story <id>`. Your agent can relay the answers exactly with `--relayed-from`, `--audience`, `--desired-action` and `--takeaway` (and, for the project's goal, `--channel` and `--language`), or all of them in one JSON file with `--verbatim-file`.

Use `--brand <id>` on `bungo init` or `bungo story add` for a new story. Fresh `init` writes a minimal `story-rules/layers/brand/<id>.json` if it is missing and never overwrites one. For an existing story, run `bungo story brand --story <id> --brand <id>`; this needs no terminal, and the brand layer file must already exist. It must also exist when `init` only adds a story to an existing project.

Before `bungo draft`, fill the `copy.writer` and `copy.reviewer` routes, set `"review_loop": {"max_rounds": <n>}` in a rules layer, record a goal (`bungo setup goal` or `bungo goal --story <id>`), and give a topic or material (`bungo story topic` or `bungo story add-material`). Voice and the scoring standard are not required for `draft`. With fill on, also set the `copy.researcher` route and the fill caps. Register the skills you use as described below, then run `bungo lock`.

`draft` is what dispatches work. It assembles the genre's principles, the goal, the round cap and the routes from the project's settings and shows them without asking. Then it freezes inputs and skills, hands each step to an agent, checks that the agent really started, validates what it wrote, and writes the round to the ledger. It runs in the foreground and can be run again: finished steps are kept, the brief and what was fetched included. `goal`, `feel` and `accept` record your own words: typed at a terminal, or relayed word for word by the agent you talk to.

`feel` keeps your words exactly as typed. When the project routes an extractor (`"feel.extractor"` under `routing`), an agent then proposes what the words come down to in five fields: how you read the material, why you decided what you decided, rhetoric you want and what it is tied to, the version you had in mind, and what you say you have not seen. Each entry is shown next to the words it was taken from, and you keep, edit or delete it, answer or skip one short question per empty field, and add your own. The next round's writer has to answer every entry, and the reviewer says for each entry whether each variant did. When you tie rhetoric to what the sources say, every rhetorical line needs a real quote from the material: bungo looks each cited quote up itself and prints the lines without one as rejected.

When you say how a piece should feel only in open words ("make it grab people", "warmer"), a reframer can propose two to four named terms for them, from literary craft, rhetoric or visual design: Traditional Chinese first, the English name alongside, a plain line of what each would mean, and the exact words of yours each names. It runs after `feel` records your words when the project routes a reframer of its own (`"feel.reframer"`), and on demand with `bungo reframe` (which can also use the extractor's route), also on your goal or a note attached with `--kind direction` before the first round. You keep, reword or drop each term; nothing is kept by default, your words are never changed, and a term from outside bungo's bank (`bungo reframe terms`) is marked new. The next round's writer and reviewer are given each kept term next to your words. A term about a picture (色調, 構圖, 景深) is applied to what copy controls: cover text, its layout and line breaks, and the image the copy asks for. A term is neither a goal effect nor a technique pick.

`workflow derive` reads what the pieces of a series (or, without `--series`, of the project) went through on the ledger, such as accepted copy, a rewrite in a style, the frame sheet and the production records, and writes it as one JSON record in `story-ledger/workflows/`, with the pieces each stage was seen in. `bungo next` then recommends the next stage of that process for an accepted piece, the one most past pieces went on to, and warns when a piece went on past a stage the others went through. It never blocks anything. Your changes to the process (`--skip`, `--restore`, `--add <stage> --after <stage>`) are kept with your own words, and a later derive keeps them.

Entries that were proposed and never decided stay held in their run, also after you accept a variant. `feel --run <run id>` decides them, and `feel --run <run id> --drop` sets them aside with no entry; the refusal `no_entries_to_decide` names each held run. Neither records a reaction, so an accepted piece stays accepted; what you keep counts for later pieces.

`feel --replay <file> --replay-source "<where>"` is the older path, for words the running agent did not hear from you itself, such as an old log. It records them as a replay, never as yours. It confirms nothing: the entries taken from it stay unconfirmed, nothing of it reaches the voice log, and a second replay is refused until you confirm the first or set it aside, at a terminal or in an answer your agent relays.

For the staged path:

```text
bungo next --story <id>            # Show what to do next (preview only, starts nothing)
bungo run <stage> --story <id>     # Build this stage's work package and hand it to hc
bungo collect --run <id>           # Check what the agent wrote and hold it if valid
bungo adopt --run <id> --expect <revision>   # Write a held result to the ledger
bungo approve --story <id> --gate <gate>     # Record your decision for a gate: typed, or relayed with --relayed-from and --verbatim
```

`next` reads the ledger, says where the draft loop stands, finds the earliest unmet condition of the staged path, and reports the next step and the skills it will apply. `run` freezes inputs and skills and hands them to an agent; `collect` validates the candidate outputs, and `adopt` writes back to the ledger only if they pass.

## Four-axis skill composition

The skills used at each stage are split into four axes:

| Axis | Responsibility | Examples |
|---|---|---|
| `route` | What this step does, who does it, and what it delivers | copy first draft, fact check, independent review |
| `style` | The voice, visuals and format of a brand or channel | indiehack in Chinese voice, Kinetic Light |
| `principles` | Quality floors that apply across stages | unslop, question-title principle, spoken on-screen text |
| `persona` | How an agent talks to you about the work: its notes, questions and read-backs. Never how the copy reads | talk like a friend, loose in form and strict in facts |

bungo ships no persona and no writing principle of its own. A project composes a skill where it fits, for a layer, a genre or a single role, swaps it for another, or leaves it out. `tests/fixtures/sample-project` has an example of each: a persona, and a principle for pieces that relay other people's views (who the reader is, when a view may be used, what every paragraph has to give).

Composition layers from the outside in: **shared → brand/channel → series → story**, with each layer's stage-specific settings applied on top.

For example, split `house/voice` (voice and channel visuals/format, `style`), `house/principles` (quality floors, `principles`) and `house/youtube-ops` (title and YouTube step procedures, `route`). In the brand layer, put `house/voice` in `stages.copy.skills.style`, `stages.script.skills.style` and `stages.social.skills.style`. In that same brand layer, put `house/principles` in `skills.principles`, and `house/youtube-ops` in both `stages.copy.roles.writer.skills.route` and `stages.copy.roles.reviewer.skills.route`: the reviewer judges titles, descriptions and tags against it too. Shared holds only what applies to every brand.

- Lists are unions; a skill missing from an upper layer does not remove a lower layer's requirement.
- Removing a skill requires an explicit, stated reason.
- Hard rules and required gates can only be strengthened, never removed.
- If the same skill appears in two different versions, bungo reports a conflict instead of choosing one.

The composed result is written into the work package, so the agent receives exact skill paths and digests rather than discovering skills on its own.

## Version locking

Register small skill folders in `story-rules/skill-sources.json`. If a flat kit must stay where it is, link only the needed files into a skill folder:

```bash
mkdir -p skills/voice
ln -s ../../brand/kit/README.md skills/voice/README.md
ln -s ../../brand/kit/host.md skills/voice/host.md
```

```json
{
  "schema": "bungo-skill-sources/v1",
  "roots": {
    "house": { "kind": "in-repo", "path": "story-rules/skills" },
    "kit": { "kind": "in-repo", "path": "skills" }
  },
  "skills": {
    "house/voice": { "root": "kit", "path": "voice", "entry": "host.md", "axis": "style" }
  }
}
```

`root` names a configured root relative to the project; `path` is the skill folder inside it; `entry` is its entry file (default `SKILL.md`); `axis` is `route`, `style`, `principles` or `persona`. The entry must resolve to a regular file. Symlinks to regular files inside the project are followed; links outside the project, to directories or special files, dangling links and loops are refused. Run packets store the target content as regular files at the links' paths.

Keep data files (json, keyword lists, About paste), dated logs and binaries (png, mp4) out of skill folders. `bungo lock` and the packet copy everything in the folder. Do not register `path: "."` for a whole brand kit. The lock records file hashes and a digest of the whole folder; a linked file's content changes that digest too. Relative links to files missing from the locked tree warn.

`bungo setup lint --skill <id>` checks a style (voice) skill. On other axes it warns and flags nothing: words such as never, always and model names are normal in principles and route skills.

- Before each run, skills are frozen from the lock file and saved into that run's record.
- A past run always remembers the versions it used; later skill updates never alter old records.
- If a source is missing or a hash does not match, bungo stops rather than proceeding with the wrong rules.

## Division of work with hc

| bungo | hc |
|---|---|
| Workflow state, rule composition, version locking | Opening terminals, sending input, collecting output |
| Building work packages, validating outputs, writing to the ledger | Cross-machine connections, reporting terminal state |

bungo talks to hc over stdio through `hc connect`. When hc reports "done", it only means the agent finished its turn; whether the output is usable is decided by bungo's validation.

bungo supports hc 0.1.23 or later: check with `hc --version` and update with `hc update`; on an older hc a run still starts, with a warning on every step and in the run's record.

## Examples

[`examples/README.md`](examples/README.md) lists them all:

- [Video prompts for Kling 4.5](examples/README.md#video-prompts-kling-45-text-to-video): three everyday-life themes, each with the model prompt to paste and the alignment sheet for the person.
- [`indiehack-in`](examples/indiehack-in/README.md): a full bungo project you can run.

## Architecture

- **core**: parses rules, composes skills, runs checks and gates. It does not touch the file system or connect to hc directly.
- **CLI host**: reads and writes files, spawns processes, and acts as the hc client.
- **agent adapters**: translate model, reasoning effort and permissions into each agent CLI's actual invocation.
- Distributed as a single JS file, `dist/cli.mjs`, built with Vite+ (`vp pack`); requires Node at runtime.

## Directory layout

In a project that uses bungo:

```text
story-rules/     Rule layers, skill sources, skills lock file, project setup
story-ledger/    Single source of state: goals, approvals, reviews, adoptions
story-roadmap/   Per-run evidence: each adopted result and its manifest
.bungo/          Host config and run states (runtime, not a record)
```

## License

MIT License

Copyright (c) 2026 Ming-Cheng Ho

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
