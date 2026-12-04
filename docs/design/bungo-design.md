# Design decisions

This file records what bungo has decided up to version 0.5.0, and maps every finding of the 2026-12-01 design review to a decision and to the code and tests that carry it. `README.md` states the goals; this file states how they are met so far and what is still open. Section 4 is the status at 0.5.0 in one table; section 5 lists the known limits.

0.2.0 added one owner decision (D-4, the scoring standard and the review loop) and changed one answer under D-3 (a voice check that is missing or out of date now blocks).

0.3.0 is a redesign (D-5). A real piece was taken through 0.2.0: it took over two hours and never reached a line of copy. Topic research went through three review rounds, the scoring-standard proposal failed review twice, an outline that already existed had to be written again, a review loop had no way to say "accept this as it is", and an agent's folder-trust dialog stalled runs. The owner's conclusion: bungo is not deterministic code generation; what matters most is how the copy feels to a person and whether it is aligned with them, and two hours per version without knowing its quality costs too much. So the copy path is now one command that writes a round, one independent review pass that gives notes, and the person's own words about how it reads. D-5 says what changed in D-1 to D-4 and in the review findings; where an older section describes the staged path, it still holds for that path.

0.4.0 adds two owner decisions made after the first real round was read (D-6, D-7). The round worked, and reading it showed what the loop lost: one free-text reaction and one picked direction dropped most of what the person had said. D-6 keeps the words as they are and takes them apart into five fields the next round has to answer. D-7 makes the way agents talk to the person a skill a project composes, not a rule of the code.

0.5.0 adds one owner decision made after the second real round was read (D-8). The round was sourced line by line and told its reader nothing: the material only named the stances it relayed, the writer strung the names together, and the review checked sources without asking what a reader gains. D-8 puts a brief in front of every round (who reads it, and what the material explains or only names), gives the writer a rule to explain a thing or leave it out, and has the review say what each paragraph gives the reader. It adds a step to the draft loop of D-5 and a third question to its review.

D-21 (reading comprehension, 2026-12-03) is an owner decision accepted as a design and not built: an agent reads a story's sources before anything is written, another role checks the reading, bungo lists what to read further and which facts to check and has a routed worker fetch them into the same reading, the reading is read again automatically within the project's cap, and the person says what they think of the source, typed or relayed. From that viewpoint and the person's past feedback bungo derives a goal proposal, and from viewpoints across stories a proposal for the house voice and principles; the person confirms both. Nothing of it is built.

Status words: **fixed** means implemented and tested; **partial** means the main risk is handled and a named part is not; **not yet** means nothing in the code addresses it; **built** means implemented and tested for a decision the owner has not accepted yet.

## 1. The model

### One set of names: stage → roles → work packets

- A **stage** is a step in a story's life: `topic → outline → copy → script → social → ready → published → learned`.
- A **role** is who does one piece of work inside a stage. Roles come from a closed list of nouns: `researcher`, `trend-checker`, `writer`, `fact-checker`, `reviewer`, `recommender`, and `extractor`, the one role that belongs to no stage (D-6). Skills, agent routes and permissions are keyed by (stage, role). There is no separate "step" key and no `S2`-style names.
- A **work packet** is one dispatch of one role: story + stage + role + run id + round + attempt.

| Stage              | Before (a person)       | Roles, in order                              | After (a person)           |
| ------------------ | ----------------------- | -------------------------------------------- | -------------------------- |
| topic              |                         | researcher → trend-checker → reviewer        | `topic-go`                 |
| outline            |                         | writer → reviewer                            | `outline-approved`         |
| copy               | `goal-confirmed`        | researcher → writer → reviewer → recommender | `recommendation-confirmed` |
| script             |                         | writer → fact-checker → reviewer             |                            |
| social             |                         | writer → reviewer                            |                            |
| ready              |                         |                                              | `publish-approved`         |
| published, learned | not driven by bungo yet |                                              |                            |

Every role that writes content has at least one reviewer role in the same stage. A stage model that breaks this is rejected (`modelProblems` in `src/core/model.ts`). This table is the staged path. Since 0.3.0 copy is written with the draft loop, and the topic and outline stages run only when their module is on (see "Two paths" below and D-5).

The copy stage is **scored**: its reviewer scores the draft against the project's scoring standard, and every role of the stage is given that standard (D-4). A scored stage must have a reviewer that reviews a draft and a human gate after it; a model without either is rejected.

### Two paths

Since 0.3.0 a story can be worked on in two ways. They share the layers, the skills lock, the write boundary and the ledger.

- **The draft loop** (D-5) is how copy is written: `bungo draft` → `bungo feel` → `bungo draft` → … → `bungo accept`. One command runs a round in the foreground. Its ledger records are `draft`, `reaction`, `feedback` (what a reaction comes down to, D-6) and `acceptance`.
- **The staged path** is the stage table above, driven step by step with `next`, `run`, `collect`, `adopt` and `approve`. It is kept for projects that want a stage at a time. The topic and outline stages, and the script stage's fact-checker, belong to optional modules and are passed over while their module is off.

**Optional modules** are `research`, `outline` and `fact_check`. Every one is off unless a rules layer switches it on with `"modules": {"research": true}`. The switches apply in this order, the later one winning: the project's layers (shared, brand, series), then the genre, then the story's own layer. So a project can switch a module on, a genre can rule it out for everything written in it, and one story can still say otherwise. In a draft round a module that is on adds its step to the same command (research and outline before the writer, the fact check after it). On the staged path the same switch opens the stage. Independent review is not a module and has no switch.

**Genres** are the project's. A layer declares them under `genres`, each with a free word for its `kind`, an optional description, the principle skills that belong to it (`skills`) and the modules it switches (`modules`); `genre` names the one that applies, the latest layer that names one winning. A genre's skills are composed for every role of a story in that genre. bungo has no genre list, and the code never tests a kind: a genre whose kind is fiction skips the fact check because its own entry says `"modules": {"fact_check": false}`. → `resolveGenre`, `resolveModules`, `composeRules` in `src/core/compose.ts`; `applyModules` in `src/core/model.ts`; tests "optional modules…" and "genres are the project's…" in `tests/core/draft.test.ts` and `tests/host/draft.test.ts`.

### Who writes what

| Place                                       | Written by                                                                                                                                   | Holds                                                                                                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `story-rules/`                              | the host only (`bungo init`, `bungo lock`, `bungo setup`, `bungo feel` for the voice log, `bungo collect` for voice-check flags), and people | rule layers, skill sources, skills lock, setup, scoring standard, voice log                                                                                 |
| `story-ledger/`                             | the host only                                                                                                                                | the single source of state: goals, approvals, reviews, adoptions, draft rounds, reactions, feedback, acceptances; a story's topic and its attached material |
| `story-roadmap/…/evidence/runs/<run>/`      | the host only, at adoption or when a draft round is filed                                                                                    | the verified candidate and a manifest                                                                                                                       |
| `story-roadmap/…/evidence/material/`        | the host only (`bungo story add-material`, `bungo init`, `bungo draft`)                                                                      | the host's copy of every file a story is written from, named by its digest                                                                                  |
| `story-roadmap/…/accepted/copy.md`          | the host only (`bungo accept`)                                                                                                               | the text of the variant the person accepted                                                                                                                 |
| `.bungo/`                                   | the host only                                                                                                                                | config, run states, frozen candidates (runtime)                                                                                                             |
| `<runs root>/<run>/attempts/<n>/candidate/` | the worker                                                                                                                                   | the only place a worker's files are read from                                                                                                               |

A worker's cwd is an isolated run dir outside the project. Goals and approvals can only be recorded by a command that needs a person at a terminal; nothing a worker writes is ever read as one. Agents never write `story-rules/`: an agent's setup work is a candidate like any other, and the host writes what follows from it (section 2, D-3).

### Model choice is the project's

Which agent, model and effort does a role's work is configuration of each project, in the `routing` block of its own `story-rules` layers: `<role>`, `<stage>.<role>`, `setup.<role>` for setup work, and `feel.extractor` for the role that reads a reaction. bungo only reads it. There is no default route and no fallback, and the code names no model as a route (the only model words in the source are the ones the voice lint looks for). A role with no route is not dispatched (`no_route`, exit 2, nothing started, nothing written), a route with a blank kind, model or effort is a config error, and an agent kind without an adapter is refused, never replaced. (Owner decision, 2026-12-01.)
Code: `composeRules`, `setupRoute`, `parseLayer` (`src/core/compose.ts`); `cmdRun`, `setupAssist` (`src/host/commands.ts`); `adapterFor` (`src/adapters/index.ts`). Tests: `tests/routing.test.ts` (5 tests), "model choice belongs to the project" in `tests/core/setup.test.ts`, "routing is a value…" in `tests/core/compose.test.ts`.

### The scoring standard and the round cap are the project's too

What a draft is scored against, and how many failed review rounds send it back before a person takes over, are configuration of each project in the same sense as routing. The standard is read from `story-rules/setup/standard.json` and the cap from `review_loop.max_rounds` in the rules layers. bungo has neither: no default bars, no benchmark name, no threshold, no fallback number. A scored stage with no standard is not dispatched (`no_standard`, exit 2), and a review with no cap is not dispatched (`no_round_cap`, exit 2). D-4 has the details. (Owner decision, 2026-12-01.)

In the draft loop (D-5) the same cap counts rounds, since each round has exactly one review pass: no round is written without a cap, and at the cap the person accepts or raises it. A standard is optional there. The number of reactions that makes a principles update due is the project's as well (`compounding.reactions_before_update`), and so are its genres.

### Files are JSON

Everything the host validates or writes is JSON: layers, sources, lock, ledger, results, review cards, recommendations, setup. This keeps the CLI at zero runtime dependencies. (Owner decision, 2026-12-01, answers 0 and 9.) Skills themselves stay Markdown.

## 2. Owner decisions made during implementation (2026-12-01)

### D-1: the goal comes from the person; fixed copy and hook types are abolished

- The copy stage has a `goal-confirmed` gate before any role. `bungo run copy` stops with exit 3 and prints the three questions (who it is for, what they should do, what they take away) until a goal record exists. → `STAGE_MODEL` in `src/core/model.ts`; `evaluateStage` in `src/core/next.ts`; tests "run copy stops and asks for the goal…" in `tests/host/flow.test.ts`.
- The record is written only by `bungo goal`, which refuses without a person at a TTY and refuses inside a worker's environment. Answers are stored exactly as typed, with source `{kind: "human", channel: "tty", recorded_by: "bungo-host"}`. A goal record without a human source does not satisfy the gate. → `cmdGoal` in `src/host/commands.ts`, `src/host/human.ts`; tests "the goal is recorded verbatim…" and "a goal record without a human source…".
- There is no `hook_type` enum in any schema. Review cards carry `serves_goal`, free text that says which confirmed goal a rewrite serves. A candidate that contains `hook_type` (or a similar fixed-type field) anywhere is rejected. → `validateReview`, `abolishedKeys` in `src/core/contracts.ts`; tests in `tests/core/model.test.ts`.
- No title or hook template exists in code or default rules. Role tasks describe process only.
- Changing the goal makes copy work built on the old goal stale. → test "changing the goal makes copy work…stale".

Limit: a TTY check and a host-only environment check make it hard for an agent to record a goal by accident; they are not proof that a human typed it.

### D-2: the system recommends the writing; the person confirms or tweaks

- Copy stage order: goal → `researcher` (best direction for the confirmed goal, with examples, data, sources; says so when there is no data) → `writer` (draft; open writing questions are listed, not asked) → `reviewer` (independent) → `recommender` → person.
- The recommender writes `recommendations.json`: per open question one default with its rationale, sources (or `no_data_reason`), one or two alternatives, and `serves_goal`. The host rejects anything else. → `validateRecommendations`; test "a recommendation without sources, or with a fixed hook type, is rejected".
- `bungo approve --gate recommendation-confirmed` shows the defaults and alternatives and records the person's words. → `cmdApprove`; test "the full order holds…".

Limit: a tweak is recorded as the person's words bound to the adopted recommendation. bungo does not yet turn "use the default but shorten the last line" into a new adopted text; the next stage's writer receives both.

### D-3: project setup, voice as a style skill, axis lint, voice log

A project is one channel and one language. Setup files live in `story-rules/setup/` and are written by the host. The person leads; an agent only assists.

Setup is a project-level step, not a story stage. An agent's part is one of six **setup tasks**, each a work packet dispatched with `bungo setup assist <task>` and collected with `bungo collect`, through the same write boundary and result identity as story work. Roles come from the same closed list. The candidate of a setup task is a proposal; what a person said or chose is recorded only by a command that needs them at a terminal.

| Setup task       | Role        | Candidate                                             | How it reaches the project                                              |
| ---------------- | ----------- | ----------------------------------------------------- | ----------------------------------------------------------------------- |
| `samples`        | writer      | `samples.json`: pairs of contrasting sample lines     | never directly; needs `samples-review`                                  |
| `samples-review` | reviewer    | `review.json` naming exactly the held samples' bytes  | on a pass, `bungo setup choose` shows the pairs to the person           |
| `voice-check`    | reviewer    | `voice-check.json`: contradictions, both sides quoted | flags are recorded at collect; the person decides each (`setup decide`) |
| `voice-log`      | recommender | `voice-log.json`: proposed entries                    | the person confirms each one (`bungo setup log`)                        |

The other two setup tasks, `standard` and `standard-review`, propose and review a scoring standard. They use the same machinery and are described under D-4.

| Owner answer | Decision                                                                                                                                                                                            | Status                                                                                                                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0, 9         | Files the host validates are JSON, the goal file included.                                                                                                                                          | fixed                                                                                                                                                                                                                                           |
| 1            | The keyword lint only flags. Only an unresolved flag blocks. "This sentence stays" is recorded per sentence and not flagged again until its wording changes.                                        | fixed: `src/core/axislint.ts`, `checkSetup` in `src/host/setup.ts`, `bungo setup lint` / `keep`                                                                                                                                                 |
| 2            | The project goal is a default; each piece still gets its own confirmation (Enter keeps a default, and the record says which answers were kept).                                                     | fixed: `askAnswers`, `cmdGoal`, `bungo setup goal`                                                                                                                                                                                              |
| 3            | Project = one channel + one language.                                                                                                                                                               | fixed as recorded fields in `setup/goal.json`; one setup per repo. Several brands in one repo: not yet                                                                                                                                          |
| 4            | Path is `story-rules/setup/`.                                                                                                                                                                       | fixed                                                                                                                                                                                                                                           |
| 5            | The voice is a locked skill on the style axis. Changing it makes copy work stale, and it must be confirmed again. A voice update is proposed only after three voice-log entries point the same way. | fixed: `bungo setup voice`, `voice_changed` blocker; `voiceUpdateProposals` (threshold 3, counted since the voice was last confirmed). "Keep the old result anyway": not yet. The new voice text is written by the person, not drafted by bungo |
| 6            | Voice-log entries are proposed by an agent as candidates, confirmed by the person, written by the host.                                                                                             | fixed: task `voice-log`, `bungo setup log`, `story-rules/setup/voice-log.json`                                                                                                                                                                  |
| 7            | Contrasting sample lines pass independent review before the person sees them.                                                                                                                       | fixed: tasks `samples` and `samples-review`, `independentReview`, `bungo setup choose`                                                                                                                                                          |
| 8            | Projects that never ran setup are allowed, with a warning.                                                                                                                                          | fixed: `checkSetup`; test "a project that never ran setup is allowed, with a warning". This did not change in 0.2.0                                                                                                                             |

Once setup has started, the copy stage needs both the confirmed default goal and the confirmed voice, and the voice must be among the role's composed skills. → tests in `tests/host/lock-setup.test.ts` ("project setup: …").

**The agent-assisted flow.** The order is the person's; `bungo setup status` says what is waiting. A typical first setup: `setup goal` → `setup assist samples` → `setup assist samples-review` → `setup choose` → the person writes the voice skill → `bungo lock` → `setup assist voice-check --skill <id>` → `setup decide` for each flag → `setup voice --skill <id>`. → `setupAssist`, `setupCollectSpec`, `cmdSetup` in `src/host/commands.ts`; the task model and contracts in `src/core/setup.ts`; tests "project setup with an agent assisting: the person leads" in `tests/host/setup-assist.test.ts`.

**Sample lines.** `bungo setup choose` is the only place sample lines are shown. It refuses until the latest held samples have a review that passed, came from a different run and a different role, and names the samples' attempt and tree digest. A failed review keeps them hidden; a new set is a new round and needs its own review. Each pick becomes a voice-log entry whose direction is the picked line's trait. → tests "contrasting sample lines pass independent review before the person sees them".

**Voice log.** The host hands the agent the words a person already typed (approvals, "this sentence stays", contradiction decisions), each with a ref. A proposed entry must point at one of those refs; the host shows the person their own words from the record, not the agent's copy, and writes only the entries they confirm. Words already in the log are not handed out again. The voice log is never part of a story's work packet. → tests "voice log: an agent proposes, the person confirms, the host writes".

**Voice update.** bungo proposes that the voice be updated only when three confirmed entries point the same way (same direction, ignoring case and spacing) since the voice was last confirmed. Confirming the voice again, changed or not, answers the proposal. → tests "a voice update is proposed only after three entries pointing the same way".

**Contradiction check.** A reviewer run gets the locked voice and every locked principles and route skill, and reports contradictions by quoting both sentences; a flag whose quotes are not in the files, or a check whose skills changed while it ran, is rejected. Flags are recorded in `story-rules/setup/voice-check.json` at collect (raising a flag needs no confirmation; deciding one does). A flag is identified by its two sentences. Since 0.3.0 the host lays out the scope of a check (every voice sentence with an id, the skills, the pairs already on record), takes both sentences of a flag in its own split of the text, and treats a pair raised again under a shorter quote as the flag already on record, so reruns no longer produce a different set of flags for the same pairs (D-5). A live, undecided flag blocks composing the voice and confirming it. `bungo setup decide --flag <id>` records the person's decision in their words, and the same pair is not flagged again unless either wording changes; rewording a sentence ends its flag. A decision is revised with `--supersede`, and a flag whose sentence is gone can still be decided (D-25). A later check cannot make a live flag disappear. → `flagStatuses`, `mergeFlags`, `checkSetup`; tests "contradictions between the voice and principles or route skills".

**The check is required on the staged path (owner answer for 0.2.0; narrowed in 0.3.0).** `bungo draft` only warns about a missing or stale check and about undecided contradictions; what follows holds for the staged copy, script and social stages. In 0.1.0 a check that was never run, or was out of date, only warned. It now blocks: once setup has a confirmed voice, copy, script and social work is not composed until a check is on record that covers the voice and every principles and route skill exactly as they are locked now. The two cases have their own codes, `voice_check_missing` and `voice_check_stale` (exit 3), and the message names the commands to run. A voice with nothing to be compared with (no principles or route skill is locked) is not held up, because that check cannot be run. A project that never ran setup is still let through with a warning (answer 8). → `voiceCheckState` in `src/core/setup.ts`, `checkSetup` in `src/host/setup.ts`; tests "a voice check that was never run, or is out of date, blocks copy and says what to run" and "a voice with nothing to be compared with…" in `tests/host/lock-setup.test.ts`.

Flags are still written to `story-rules/setup/voice-check.json` by the host at collect, without a confirmation step (owner answer: keep). bungo still only reports that a voice update is due and leaves the new text to the person, and setup work is still routed by `setup.<role>`, then `<role>`, from the shared layer (owner answers: keep).

Limits of D-3:

- Whether a contradiction is found depends on the reviewing agent. A check that reports nothing is on record as a check all the same.
- The required check covers the skills as they are locked. Editing a skill without running `bungo lock` is caught as lock drift, not as a stale check.
- `writer brief gets goal + voice body only` as a per-reader split of a skill: not yet. What holds is that the voice log never enters a story packet.
- A voice-log proposal the person skipped is proposed again next time.
- Setup work is routed by the shared layer only, and there is one setup per repo.

### D-4: a swappable scoring standard and a self-iterating review loop

**The standard is the project's.** It lives in `story-rules/setup/standard.json` and nowhere in the code. `src/core/standard.ts` exports types and checks only; a test fails if any source file holds a bar, a round cap or the name of an award or benchmark, or if anything that module exports is a usable standard. → tests "the scoring standard is the project's; bungo has none" in `tests/core/standard.test.ts`.

A standard is a list of **bars**. Each bar has:

| Field             | Meaning                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `id`              | short name, unique in the standard                                                                                     |
| `kind`            | `craft`, `performance` or `other`                                                                                      |
| `description`     | what is judged, and against what                                                                                       |
| `pass`            | when a reviewer counts the bar as passed                                                                               |
| `evidence_source` | where the real data comes from. A bar that has one is **data-backed**. A `performance` bar must have one; any bar may. |

So a standard can combine bars. An example of what a project might choose (it is an example here and in the sample project, not a default anywhere): a craft bar that holds the writing to the level of ad copywriting awards such as D&AD Writing for Advertising, One Show copywriting or Cannes Lions, next to a performance bar that compares the title and cover text with those of same-topic videos that did well, fetched with a data tool. A bar says how good the copy has to be. It never says how to build it: there are no formulas, templates or fixed copy or hook types in a standard, in the prompts or in the code (D-1), and the abolished field names are rejected in standards and proposals as they are everywhere else.

**Recommending one (D-1 + D-2).** People are not expected to know award or benchmark names. The flow reuses the setup machinery: a candidate, an independent review, a person's choice at a terminal, and a host write.

| Step                                 | Who                            | What                                                                                                                                                                   |
| ------------------------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bungo setup assist standard`        | `researcher`, in a work packet | `standard-proposal.json`: one recommended standard and one or two alternatives, each with a one-line reason and its bars. Made from a goal a person typed (see below). |
| `bungo setup assist standard-review` | `reviewer`, in a separate run  | `review.json` naming exactly the held proposal's bytes. Until it passes, nobody is shown the proposal.                                                                 |
| `bungo setup standard`               | a person at a terminal         | sees the candidates, the recommended one first; picks one or none; for each bar keeps it, drops it, or types their own pass criterion; confirms with `yes`.            |
| the same command                     | the host                       | writes `story-rules/setup/standard.json` with the bars, the proposal and review runs it came from, the person's tweaks and words, and a human source.                  |

The goal the proposal is made from is the project's default goal (`bungo setup goal`), or, with `--story <id>`, that story's confirmed goal (`bungo goal`). Either way it is the person's words; without one the task is not dispatched (`goal_missing`). The proposer is a `researcher` and the reviewer a `reviewer`: a setup model in which a proposal is unreviewed, or reviewed by its own role, is rejected. Routing follows the existing scheme, `setup.researcher` then `researcher` and `setup.reviewer` then `reviewer` in the shared layer, with no default. The researcher is the one setup role allowed to look things up. → `SETUP_MODEL` in `src/core/setup.ts`; `validateStandardProposal`, `parseStandardChoice`, `parseBarAnswer` in `src/core/standard.ts`; `setupAssist` and the `standard` action of `cmdSetup` in `src/host/commands.ts`; tests "recommending a standard: an agent proposes, another reviews, the person chooses, the host writes" in `tests/host/standard.test.ts`.

A standard can also be written into the rules dir by hand, like a layer. bungo uses it and says so: `bungo next`, `bungo run` and `bungo setup status` report that it carries no record of a person choosing it.

**Who needs it.** The copy stage is scored. The standard is an input of every role of that stage, like the goal: the researcher is told which data the data-backed bars need, the writer is told what the draft will be scored against, the reviewer scores, and the recommender knows what the draft passed. So without a standard no copy role is dispatched, the review included, and the error names the three commands above. Changing the standard makes copy work built on the old one stale, and a review dispatched under one standard is rejected under another. → `scored` in `STAGE_MODEL`, `expectedInputs` in `src/core/next.ts`, `cmdRun`; tests "the scoring standard is read from the project; there is no default" (5 tests).

**Scoring.** The copy reviewer's `review.json` carries `scores`: one entry per bar with `pass` or `fail` and notes; a review that leaves a bar out is rejected. The host does not take the review's word for the result. It reads the scores itself (`judgeScores`):

- A bar passes when the reviewer passed it and, if it is data-backed, cited evidence that points at a source the reviewed research recorded (`findings[].sources[].ref` or `examples[].ref` in the host's frozen copy of that research).
- A data-backed bar with no such evidence fails, whatever the reviewer wrote, and the ledger records both what the reviewer said and why the host did not accept it. A number the reviewer brings itself is not evidence.
- The review passes only when the reviewer passed it and every bar passes.

The ledger's review record holds the host's verdict, the per-bar results and the digest of the standard. → `validateScores`, `judgeScores`, `evidenceRefs`; `cmdCollect`, `cmdAdopt`; tests "a data bar without evidence cannot pass, whatever the reviewer wrote" (core) and "a data bar without evidence fails, even when the reviewer wrote pass…" (host).

**The loop.** A failed review sends the work back, and the rewrite packet carries what the writer needs: `revision-notes.json` (every failed bar with its description, pass criterion, the reviewer's notes and the host's note, plus findings and rewrite cards), the previous attempt under `previous/`, and a prompt section that says this is a rewrite and how many rounds are used. The next review covers the new bytes only. This repeats until every bar passes or the cap is reached.

A review can now fail one of the things it reviewed and pass another (`reviewed[].verdict`; the review record keeps a verdict per target). For a scored review two things are decided by the scores and cannot be overruled by the reviewer: the draft fails when any bar fails, and the research fails when a data-backed bar has no evidence, because that data has to be fetched before the bar can be judged. So a craft failure sends back the writer only, and missing data sends the researcher to fetch it. → `scoredTargetVerdicts`, `statedTargetVerdicts`, `verdictOn` in the evaluator, `buildRevisionNotes`; tests "the review loop: score, send back with notes, repeat until every bar passes or the cap" (8 tests).

**The cap.** `"review_loop": {"max_rounds": n}` in a rules layer (the latest layer that sets it wins) is how many failed review rounds send work back. It replaces the cap of 3 that 0.1.0 had fixed in the code, and it applies to the review loop of every stage, not only the scored one. With no cap no review is dispatched, and a failed review that finds none is not sent back. At the cap the step is `blocked` with `handed_to_person`: the failed draft is not adopted, nothing after it can start, and the message points at the reviewer's notes. → `reviewLoopCap` in `src/core/compose.ts`, `evaluateStage`; tests "the review loop stops at the project's cap; bungo has no number of its own".

**Passing is not approving.** The loop sits inside the copy stage's independent-review gate. Passing it lets the draft be adopted, after which the recommendation is still confirmed by a person, and publishing still needs `publish-approved` from a person at a terminal. No gate was added or removed. → tests "passing the loop is not an approval: a person still confirms, and still approves publishing" and "the recommendation is not asked for until the draft has passed the loop".

Limits of D-4:

- Only the copy stage is scored. Script and social reviews are independent reviews without bars.
- There is one standard per project. A standard per brand, series or story is not offered, though the proposal can be made from one story's goal.
- The host checks that evidence points at a source the research recorded. It cannot check that the research run really fetched that data, or that the data says what the reviewer says it shows.
- Nothing in the CLI takes a draft that was handed to a person any further. The person can raise the cap in the rules layer, change the goal or the standard, or act outside bungo.
- The count of failed rounds is per stage and role over the story's whole ledger; a new goal or a new standard does not start it over.
- At the terminal a person can keep, drop or reword the bars of a proposed standard. Adding a bar means editing the file or asking for a new proposal.
- A reason is checked to be one line; whether it is a good reason is the reviewer's and the person's call.

### D-5: the draft loop: one command writes, one review pass notes, the person says how it reads (0.3.0)

Owner decision, 2026-12-01, after the real test described at the top of this file. It replaces the gate-by-gate copy path as the way copy is written. The staged path stays for the optional modules.

**One command drafts.** `bungo draft --story <id>` runs a whole round in the foreground:

| Step                  | What happens                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| assemble              | From the project's own settings: the genre, the modules, the skills by axis (the genre's principle skills included), the routes, the goal, the scoring standard if there is one, the round cap, the story's topic and material. It is printed and nothing is asked. |
| brief (0.5.0)         | Every round, see D-8: a reader card and a check of what the material explains or only names. It is printed and nothing is asked.                                                                                                                                    |
| fill, recheck (0.6.0) | Only with the `fill` module on and a gap in the brief, see D-9: an agent fetches the original sources for the gaps, the host checks and attaches what it brought back, and the gaps that got passages are checked again.                                            |
| research, outline     | Only with their module on. Each is one run whose result goes to the steps after it.                                                                                                                                                                                 |
| write                 | The writer (`copy.writer`) writes two or three variants in one packet, each with one line on what it tries.                                                                                                                                                         |
| fact-check            | Only with its module on: every factual sentence of every variant against the material and the research.                                                                                                                                                             |
| review                | One pass by the reviewer (`copy.reviewer`), in its own run, of exactly the writer's bytes.                                                                                                                                                                          |
| file and print        | The host files evidence for every step, appends one `draft` record to the ledger, and prints the variants with the reviewer's notes.                                                                                                                                |

For every step the host builds the packet, starts the agent through hc, checks that it really started, waits, verifies the candidate dir exactly as `collect` does, and freezes it. Progress lines carry local time with the zone. The command can be run again at any point: a step whose result is already held for the same inputs is reused, a step that is still at work is waited for again, and nothing is started twice. The target is about ten minutes for a round with every module off, which was two agent runs and is three since 0.5.0 (D-8). → `cmdDraft`, `assembleDraft`, `runStep` in `src/host/commands.ts`; `draftPlan`, `DRAFT_STEPS` in `src/core/draft.ts`; `buildDraftPacket` in `src/core/packet.ts`; tests "draft: one command writes a round, end to end" and "a round can be picked up again" in `tests/host/draft.test.ts`.

**The review gives notes, not a verdict.** The reviewer judges two things only: (a) whether the aesthetic principles are the right ones for this genre and well combined in these drafts, and (b) whether the content is right for its goal. It answers each with `yes`, `partly` or `no` and a short note, adds a short note per variant and, when the project has a standard, a note per bar. Nothing in a draft review passes or fails, and the person sees the drafts whatever it says. What stays fixed: the review is a different run with a different role than the writer, it counts only for the bytes the host gave it (bound by the host, D-18), and a round whose review did not finish is not on record (the variants are still shown, marked as not yet reviewed, and neither `feel` nor `accept` is offered until the review is in). → `validateDraftReview`, `draftPlanProblems`; tests "what a draft round hands in" in `tests/core/draft.test.ts`.

**The person's feeling is the core.** `bungo feel --story <id>` needs a person at a terminal. It shows the latest round, asks "How does it read?" in free words, and offers the three or four directions the reviewer wrote for these drafts (the reviewer's contract asks for directions about these drafts; there is no list in the code). The person picks one by number, types their own, or picks none. Their words are recorded exactly as typed in a `reaction` record with a human source. The next round's packet carries the words, the chosen direction and the previous round (its variants and the notes on them), and the prompt says that the person's words outrank the reviewer's notes. A round is never followed by another without a reaction: `draft` refuses and names the command. This is what the yes-or-no gates of the copy path were replaced with. → `cmdFeel`; `draftState`, `parseDirection`, `rewriteBrief`; tests "feel: the person says how it reads…".

**Accepting.** `bungo accept --story <id> [--variant <id>]` needs a person at a terminal. It records an `acceptance` bound to the writer's bytes and writes the accepted text to `story-roadmap/stories/<id>/accepted/copy.md`. It works at any round, including at the cap, and it publishes nothing. A reaction after an acceptance reopens the piece. → `cmdAccept`; tests "the round cap is the project's, and accepting is the person's".

**The round cap.** `review_loop.max_rounds` is how many rounds are written. Without it no round is written (`no_round_cap`). At the cap `draft` refuses (`round_cap_reached`) and says the two things the person can do: accept the current draft, or raise the cap in a rules layer. There is no money budget and no number in the code.

**Existing material.** A story has a `topic` and material: files it is written from, such as an existing script, an outline or notes. Material is attached with `bungo story add-material` or `bungo init --material`, or named in the story's own layer (`"material": [{"path": …, "kind": …}]`, next to `"topic"`). The host copies every file into the story's evidence under its digest, and a packet reads the host's copy, so the bytes a round was written from stay on record and a later change to the original changes nothing. The writer is told to work from the material and not to start again from the topic. A stage that researches a topic is not dispatched without one (`topic_missing`), and every story packet carries the topic. → `resolveMaterial`, `attachMaterial`, `cmdStory`; tests "existing material is used directly and kept reproducible".

**Compounding.** Every reaction is also appended, as typed, to the project's voice log (`story-rules/setup/voice-log.json`, kind `reaction`). bungo counts the reactions since the last principles update. With `"compounding": {"reactions_before_update": n}` in a rules layer it says when an update is due; without it, it only reports the count. An update goes through the machinery setup already had: `bungo setup assist principles` has a writer propose edits to the principle skills (add, replace or remove a passage, each resting on named voice-log entries), `bungo setup assist principles-review` has a reviewer check exactly that proposal in its own run, and `bungo setup principles` shows the person each edit with their own words from the record. The host writes a confirmed edit into the skill file when the skill lives in the project, and only where the quoted passage is found exactly once; then the person reviews the change and runs `bungo lock`. → `validatePrinciplesProposal`, `applyPrincipleEdit`, `reactionsSinceUpdate` in `src/core/setup.ts`; tests in `tests/host/compounding.test.ts`.

**What D-5 changes in the earlier decisions.**

| Earlier decision                                                    | In 0.3.0                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1: the goal comes from the person, as a gate before any copy role | The goal still comes only from a person at a terminal. `draft` takes the piece's own goal when it has one and the project's default goal otherwise, without asking again. With neither, nothing is written (`goal_missing`).                                                                                                  |
| D-2: the system recommends, the person confirms or tweaks           | In the draft loop the variants are the recommendation and the reaction is the tweak, and the tweak now becomes the next round. The recommender role remains on the staged path.                                                                                                                                               |
| D-3: a missing or stale voice check blocks copy                     | It still holds up the staged copy stage. `draft` only warns: about the check, undecided contradictions, an unconfirmed or changed voice. A warning never stops a round.                                                                                                                                                       |
| D-3: a flag is identified by its two sentences                      | It still is, and both sentences are now taken in the host's own split of the text. The check is given an explicit scope: every voice sentence with an id, the skills it is compared with, and the pairs already on record. A pair raised again, even under a shorter quote, is the same flag and keeps the person's decision. |
| D-4: copy work needs a standard                                     | The staged copy stage still does. `draft` does not: without one the reviewer judges from the principles and the goal, and `draft` prints a one-line hint. With one, the reviewer notes each bar; no bar passes or fails a round.                                                                                              |
| D-4: a second standard proposal starts from nothing                 | A proposal is given the genre, the principle skills (copied into its packet) and every earlier proposal that failed review with the reviewer's findings. The reviewer is given the same genre and principles.                                                                                                                 |
| D-4: at the cap the step is `blocked` and no command goes further   | In the draft loop the person accepts the current draft with `bungo accept`. The staged path's hand-off is unchanged.                                                                                                                                                                                                          |
| Finding 1: adapters pass no flag by default                         | Every adapter now passes its CLI's flag for running without permission prompts (owner decision; nobody sits at a worker's terminal). The write boundary is still the host's check of the candidate dir and does not rely on any flag.                                                                                         |
| Finding 3: `run` returns at once                                    | `run` and `setup assist` return once the agent is seen at work, or fail with what is on its screen. `draft` is a foreground command by design and can be picked up again.                                                                                                                                                     |
| Finding 16: independent review as a switch                          | Still no switch. Modules can be switched; the review of a draft cannot. `skip_review` and similar layer keys are still rejected by name, and `modules` accepts only the three module names.                                                                                                                                   |

**Starting agents (the blockers of the real test).**

- _Unattended runs._ `claude --dangerously-skip-permissions`, `codex --dangerously-bypass-approvals-and-sandbox` (or `-s <mode> -a never` when a sandbox is asked for) and `agy --dangerously-skip-permissions`, each read from the CLI's own `--help`.
- _Folder trust._ `agy --help` has no trust flag, but it has `--settings` (settings for this session only, never saved) and its settings file has `trustedWorkspaces`. The adapter passes `--settings '{"trustedWorkspaces":["<run dir>"]}'`: it trusts the one folder the host created for this run. As a second line, should the dialog still open, the host confirms it: only a dialog the adapter declares, only when its text is on screen, only in the terminal whose `bungo_run` label is this run's, and at most three times. `claude --help` has no trust flag or setting for an interactive session (only `-p` skips the dialog, and bungo never runs headless), and Claude Code 2.1.335 opens the dialog in every new run dir even with `--dangerously-skip-permissions`, with its cursor on "No, exit". So the claude adapter declares the dialog too, and the host chooses an option only when its cursor is seen on it: it presses the adapter's move key (down) until "Yes, I trust this folder" is selected on screen, then enter. The list wraps, so the same keys pressed twice could land on "No, exit"; keys are never pressed blind. A known trust or permission dialog the adapter has no answer for, one whose trust option is not on screen, or one that stays open after it was answered, fails the run at once (`agent_trust_prompt`, with the agent kind, the dialog's text and the screen), not after the start timeout. No agent's own configuration is changed.
- _First-output check._ After a launch the host looks at the terminal until the agent reports itself working, its screen changes twice, or a file appears in its candidate dir. When none of that happens in time (`hc.start_timeout_seconds`, 180 by default), the run is failed, its terminal is ended, and the last lines of its screen are printed. Nothing waits on an agent that never started. While a step is waited for, an agent that reports a status other than working and has left no result for a minute is ended as well, and the step fails with its screen shown; an agent that reports no status at all is waited for until the wait timeout. A run that is given up on after its terminal exists never leaves the agent behind: the terminal is ended. A step still in flight is picked up again only for the inputs it was started from; when they changed (a new reaction, another topic, a rewritten draft), it is ended and the step starts again, and a round is filed only when its review names the draft it holds.
- _Names and labels._ Terminal names are at most 32 characters (`b-<tag>-<8 hex of the run id>-r<round>a<attempt>`); the readable parts are in the labels. A project can add its own labels with `"hc": {"labels": {…}}` in `.bungo/config.json`; labels starting with `bungo_` are bungo's.

→ `src/adapters/index.ts`; `confirmStarted`, `waitForResult` in `src/host/watch.ts`; `launchRun` in `src/host/commands.ts`; `terminalName` in `src/core/draft.ts`; tests "hc: an agent that does not start is not waited for" and "agent adapters".

**The terminal experience.** Every command that records what a person says works the same way (`src/host/ux.ts`): a heading, questions answered in the person's own words, then what is about to be recorded and one confirmation, `[y] record · [n] cancel`, where anything but `y` or `yes` cancels and nothing is written; it ends with `Recorded: …` and `Next: …` lines. Times shown to a person are local time with the zone named (`src/host/clock.ts`); records on disk keep ISO UTC. `bungo … | head` ends quietly. `bungo init` lays out a project with the two routes a draft round needs as placeholders the person fills in; it names no model, sets no cap unless given one, and writes no goal (with a person at the terminal it offers to ask for the default goal right away). → tests in `tests/host/init.test.ts`.

Limits of D-5:

- One real round has been run (2026-12-01): `bungo draft` against a live hc core with an agy writer and a claude reviewer. It took 8m18s on the clock (write 5m41s, review 2m37s), the host saw first output from both agents after about 4 seconds, and three variants were printed with the reviewer's notes and four directions. That is one round of one piece. It shows the round works end to end and fits the ten-minute target once; it does not show how often it does, or how good the variants and directions are.
- Not yet run with real agents: `bungo feel`, `bungo accept` and so a second round written from a reaction; the principles update; the codex adapter; and the module steps (research, outline, fact check). All of these are tested with the fake hc and the fake agent only.
- The first-output check is a heuristic. A CLI that redraws a waiting screen could be taken for an agent at work; then the round stops at the wait timeout instead of the start timeout.
- In the real round no folder-trust dialog opened for agy in its new run dir, where the 0.2.0 test had one for every new folder. The session trust setting is the likely reason; the round was not repeated without it to make sure. The host's second line, confirming the dialog with Enter, was therefore not exercised; the text it looks for (`trust this folder`) is the one seen in the 0.2.0 test.
- claude and agy have a dialog the host may confirm. A known trust dialog of another CLI (codex declares none; none opened in a new folder with codex-cli 0.167.0) fails the run at once with `agent_trust_prompt`; any other first-run dialog fails it at the start timeout with the screen shown.
- The accepted copy does not feed the staged script and social stages. Those still follow the staged copy stage.
- The host applies a confirmed principle edit only to a skill kept in the project, and only on an exact, single match. Other edits are recorded and left to the person.
- The round count is per story and never starts over; a story that reached its cap needs the cap raised to be written further.
- Steps of a round run one after another. The fact check and the review are not run side by side.
- One genre applies to a story. A piece cannot be in two.

### D-6: structured feedback: a reaction is kept as said, taken apart into five fields, and answered entry by entry (0.4.0)

Owner decision, 2026-12-01, after reading the first real round. The person's feedback on that round, given in chat, held five different things: how they read the material, why they picked what they picked, a wish for rhetoric tied to a condition, two lines of their own, and something they said they had not seen. A single free-text reaction and one picked direction passed none of that on in a form anyone had to answer.

**The words first.** `bungo feel` records the person's words exactly as typed, with the direction they picked, before anything else happens. That is unchanged from D-5. → `cmdFeel`; test "the owner's feedback, typed at a terminal…" in `tests/host/feedback.test.ts`.

**Five fields.** An agent then proposes what the words come down to:

| Field              | What it holds                                                                | In the next round                                              |
| ------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `material_reading` | how the person reads the source material: its conflict or structure, to them | the piece is built on this reading                             |
| `rationale`        | why they decided what they decided                                           | the reason is kept, not only the outcome                       |
| `rhetoric`         | a rhetorical preference, with the condition it is tied to                    | rhetoric is used only under its condition                      |
| `own_version`      | the version they had in mind: their own title or line, word for word         | it is a real candidate: used, or the writer says what changed  |
| `blind_spots`      | what they say they have not seen or do not know                              | the writer fills it in from the material and does not ask them |

The five are a closed list in the code (`FEEDBACK_FIELDS`). They are kinds of things a person says about a draft, not kinds of copy, so rule 5 is not touched. A field may hold several entries or none.

**The extractor.** The agent is a new role, `extractor`, in a scope of its own (`feel`), with the routing key `feel.extractor` or `extractor`. Like every role it has no default route: without one, `feel` records the words as before and says what is missing. It runs in the foreground with the same launch, first-output check and wait as a draft step, and its candidate is checked and frozen the same way. Its packet carries the person's words, the round they read, the topic and the genre, and the persona skills composed for every role (D-7); it is given no principles and no voice, because it writes no copy. → `composeFeel` in `src/core/compose.ts`; `buildFeelPacket`, `EXTRACTOR_TASK` in `src/core/packet.ts`; `runExtraction`, `feelExtractor` in `src/host/commands.ts`.

**Every entry quotes a span, and the host looks it up.** An entry names the exact span of the person's words it comes from. The host finds that span in the words on the ledger (compared without whitespace, so a re-wrapped quote is still found) and keeps the person's own characters, not the agent's retyping. An entry whose quote is not there is rejected, and so is an `own_version` that the person did not write. For each field with no entry the extractor has to give one short question. → `validateExtraction`, `findSpan`, `extractionOf` in `src/core/feedback.ts`; tests "what an extractor hands in is checked against the words".

**The person goes through the entries.** At the terminal each proposed entry is shown with the person's own words next to the agent's reading, and they keep it, reword it or delete it (`[y] keep · [e] edit · [d] delete`). An answer that is none of the three is asked for once more and the entry is then dropped: nothing is kept by default. For each empty field they are asked the extractor's question and may skip it. They can add entries of their own by field number. One confirmation at the end, and the host writes one `feedback` record with a human source. An entry says where its wording comes from: `extracted` (the agent's, kept), `edited`, `answered` or `added` (the person's typing). Cancelling records no entry; the words stay on record, and the same command picks the work up without asking for them again, reusing an extraction that is already held. How the extractor is set up, and whether it can run, never holds up the recording of the words. → `goThroughEntries`, `confirmReaction`, `fileFeedback`; `keepEditDelete` in `src/host/ux.ts`.

**The next round answers each entry.** The writer's packet lists every entry by id with the person's own words and says what each field asks of the writer. The reviewer's contract grows by one part: for every entry and every variant, `answered`, `partly` or `not`, with a short note. These are notes like its others; nothing is passed or failed, and the person sees the drafts whatever they say (rule 3). `draft` prints them entry by entry. A review that skips an entry is rejected like any review that does not match its contract. → `feedbackBrief`, `validateReviewFeedback`, `draftReviewShape`; `feedbackAnswerLines`.

**Rhetoric tied to the sources is checked against the sources.** The condition of a rhetoric entry is data: a free description and one flag, `requires_source_quote`. There is no list of condition kinds in the code. When an entry carries the flag, the reviewer lists every rhetorical line of every variant, each exactly as the variant has it, and either the material file and the exact words in it that the line rests on (`traced`) or `rejected`. The host then looks every cited quote up in its own copy of the material the round was written from, ignoring whitespace and the quote marks of a markdown file. A quote it cannot find is a made-up quote: its line is reported as rejected, with the reason, next to the lines the reviewer rejected itself. The check is stored on the `draft` record (`rhetoric_check`) and `draft` prints the rejected lines first. A line the reviewer quotes differently from the variant is a contract error, so what is printed as the draft's line is the draft's line. → `checkAnchors`, `quotedInMaterial`, `anchorReason`; `rhetoricLines`; test "the next round: … lines without a real quote are rejected".

**Accumulating.** Confirmed `rationale` and `rhetoric` entries are appended to the project's voice log with their kind and, for rhetoric, their condition. The host only counts: when entries of one kind are on record from two or more reactions since the last principles update, `feel` and `setup status` say so and name the command. Whether two of them say the same thing is not decided by string match. It goes through the machinery compounding already had: `bungo setup assist principles` hands the points over with their kind, an edit may say a point came back (`recurs`) only when it names entries of that kind from two different reactions, `principles-review` checks that they really mean the same, and a person confirms each edit with `bungo setup principles`. "Second time" is the meaning of the word, not a threshold: the code holds no number of occurrences that makes a principle. → `pointsSinceUpdate`, `validatePrinciplesProposal` in `src/core/setup.ts`; `kindsToCompare`; `recurrenceLines`.

**Seeds.** `material_reading` entries stay with their story. A story that has no confirmed reading of its own is offered the confirmed readings of other stories as seed context for the writer, under one rule a person can check: same genre, and the two topics share at least one term (words of three characters or more; for text written without spaces, pairs of neighbouring characters). `draft` prints a `seed:` line with the reason whenever one is used, and the writer is told the reading is about another piece. → `seedReason`, `topicTerms`, `materialReadings`; `findSeeds`.

**Replay.** `bungo feel --story <id> --replay <file> --replay-source "<where it was said>"` records feedback a person already gave somewhere else. It exists because the first real feedback was given in chat, and the only other way to get it onto the record was to have the person type it again. It is the one exception to rule 4, and it is kept narrow:

- The reaction is recorded with a replay source (`kind: "replay"`, the stated place, the digest of the file), never a human one. A banner says so on every run, and the words are named as replayed wherever they are shown or handed to an agent.
- The extractor runs, and what it proposes is recorded as `unconfirmed-replay`. Nobody went through it.
- Nothing of a replay enters the voice log, so it never counts towards a principles update and never seeds another story. It chooses no direction.
- The next round may be written from it, marked as replayed and unconfirmed in the assembly, in both packets and in the printed round. `accept` tells the person when the round in front of them was written that way.
- It needs the host, not a worker (`host_only`). It is refused when the round already has what the person typed, and when the piece was accepted.
- A second replay is refused while an earlier one is unconfirmed (`replay_unconfirmed`). This is the shape I chose over a plainer "replay any time": without it an agent could write round after round on feedback it replays, with no person ever at the terminal.
- `bungo feel` at a terminal settles a replay first. The person is shown the words and where they are said to come from and asked whether they are theirs. If yes, they go through the entries as above; the confirmed record takes the place of the unconfirmed one, and only now do the words and the rationale and rhetoric entries reach the voice log. If no, the replay is set aside (`disowned`) and the round waits for what they say. What a person set aside stays set aside: the same words are not replayed again, and that round takes only what they type (`replay_disowned`), so a visit to say "not mine" does not buy another replayed round. A round that was already written from a replay keeps saying so in `next` and in `accept`, also after the replay was set aside. A replay stays confirmable when no agent can read it: the person confirms the words and adds entries by hand.

→ `feelReplay`, `unconfirmedReplays`, `disowned`; `ReplaySource` in `src/core/next.ts`; tests "replay: words the person already said elsewhere, labelled, never a confirmation".

Limits of D-6:

- Nothing of it has run to the end with real agents yet. The extractor, the reviewer's new parts and the replay are tested with the fake hc and a fake agent that hands in well-formed files. The first live extractor run (2026-12-01, a replay on a real project, 53 seconds) was rejected by the host: the agent had put an empty anchor (`{"description": "", "requires_source_quote": false}`) on every entry that is not about rhetoric. Such an anchor says nothing and is now read as none; one that says something on a non-rhetoric entry is still rejected, and the prompt and the shape tell the extractor to leave the key out. How well a real extractor splits real words, and how carefully a real reviewer copies quotes, is not known.
- bungo cannot tell whether a replayed file holds what the person said. The label, the banner, the unconfirmed status and the one-replay limit make a replay visible and stop it from standing in for the person; they do not prove it.
- The host checks that a cited quote is in the material. It does not check that the quote supports the line, that the reviewer found every rhetorical line, or who in the material said it.
- A quote is compared character for character apart from whitespace and markdown quote marks. A quote the reviewer normalised (other quotation marks, a dropped particle) is reported as not found. Quotes shorter than six characters are not accepted as proof.
- A review that misquotes a line of the draft is rejected and has to be run again; `draft` reruns only the review.
- The seed rule is deliberately crude. Topics that share a common word are matched, and two pieces on the same subject in different words are not.
- The words of a reaction are split by one agent in one pass, with no independent review in between. The check on it is the person going through every entry, and the span lookup.
- Only `rationale` and `rhetoric` accumulate across stories. `own_version` and `blind_spots` stay with their round.
- While the entries of a typed reaction are open, `feel` offers them first; typing `new` there takes a different reaction instead. An extractor that cannot run ends that sitting with exit 3 and the words kept; it never blocks a new reaction.
- Spans are found on the characters as they are. Words typed in a decomposed Unicode form and quoted back in the composed form (or the other way round) are reported as not found.
- Material is read as UTF-8 text. For a binary or differently encoded file every cited quote is reported as not found.

### D-7: a persona is a skill on its own axis, composed where it fits (0.4.0)

Owner decision, 2026-12-01. How the agents talk to the person about the work (the reviewer's notes and directions, the extractor's read-backs and questions, a writer's one-line approach) should suit what is being written. For video copy an everyday spoken tone is comfortable; for a formal report or a technical document it is not. bungo's design is that principles are composed per kind of copy, so the tone is composed too, and is not a rule of the code.

**A fourth axis.** Skills sit on `route`, `style`, `principles` or `persona`. A persona skill says how an agent talks to the person in what they read from it. It never says how the copy reads: that stays with the voice (`style`) and the principles. → `AXES` in `src/core/model.ts`.

**Selected by composition, like any skill.** A persona is declared in `skill-sources.json` with `"axis": "persona"`, locked with `bungo lock`, and composed wherever a skill can be: for the whole project or a brand or series (`skills.persona` in a layer), for a genre (`genres.<id>.skills.persona`), for one story (its own layer), or for one role (`stages.copy.roles.reviewer.skills.persona`). It is swapped by naming another, and taken out with `skills_remove` and a reason. Where no layer composes one, there is none. `draft` prints a `persona:` line when a round has one. The extractor belongs to no stage, so it is given the persona skills composed for every role (layers and genre), and nothing else.

**Nothing in the code is a persona.** bungo ships no persona text, has no default persona and no code path that needs one. The one sentence the prompt adds, only when a packet carries a persona skill, says what the axis is: about talking to the person, not about the copy. A persona is not compared with the voice in the voice check, since the two are about different things. The host's own fixed strings are not a persona and do not follow one.

**An example.** `tests/fixtures/sample-project/story-rules/skills/persona-friend/` is one persona: talk like a friend, short, in the project's language, conclusion first, no ids or paths unless asked. Its rule is a tension stated as such, **loose in form, strict in facts** (口語自然，但描述必須正確), with good and bad examples in zh-TW and English: a friendly short reply that is still exact, a chatty one that exaggerates, an exact one that reads like a report, and the conclusion first after a step. It also says where it stops: the copy, and any field that holds a quote, an id or a file name. The sample composes it for `quick-story` only.

→ `composeRules`, `composeFeel`; `renderPrompt`; `skillsToCheck`; tests in `tests/host/persona.test.ts` and "it writes no copy: of the skills composed for every role it is given the persona only".

Limits of D-7:

- Setup tasks (`bungo setup assist …`) are not given a persona. Their packets carry a fixed set of skills for the task.
- A persona is advice to an agent. Nothing checks that notes follow it.
- The extractor cannot be given a persona of its own, apart from the other roles; it takes what is composed for every role.
- The example is one persona for one kind of work. A project that writes formal documents writes its own, or composes none.

### D-8: the brief: who reads it and what the material holds, before anything is written; reader value in the review (0.5.0)

Owner decision, 2026-12-01, after the second real round was read. The round was sourced and it was hollow. Of its three variants the owner said the title of one was what they wanted, and of its description: 「普普通通.. 應該說看不到對我有用的資訊 感覺是素材的問題。 舉例來說 什麼叫做一路走到回圈外？ 讀者看了一頭霧水 完全沒內容跟講解」.

What had happened: the material held one line per person and stance ("leave the loop entirely") with no account of how it works and no example. The writer strung the stance names together. The review traced 91 rhetorical lines to real quotes in the material and rejected two, and never asked whether a reader would understand a single one of them. A line can be traced to its source and still tell the reader nothing. The owner's direction: the flow lacked a check of the writing material, and of who the reader is and what would mean something to them.

**A brief is made first, in every round.** `bungo draft` now starts with a step called `brief`: one agent run that hands in two things and writes no copy.

| Part           | What it holds                                                                                                                                                                                                                                                                                 |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| reader card    | Who reads the piece, what they already know, what they should walk away with as concrete takeaways, and what the card rests on. It starts from the person's goal; what the goal leaves open is read from the material and marked as the agent's reading.                                      |
| material check | Every stance, claim or term the piece is likely to lean on, and whose it is. Each is either `explained`, with the file and the exact passage that says how it works or gives an example, or a `gap`, with what is missing, where it was looked for and what someone would have to go and get. |

The step runs as the reviewer's role (`copy.reviewer`: its skills and its route), in a run of its own. So it needs no new routing key, bungo still names no model, and the brief is never made by the writer's role. It is still a different run from the review of the drafts. → `DRAFT_STEPS`, `draftPlanProblems` in `src/core/draft.ts`; `validateBrief` in `src/core/brief.ts`.

**A cited passage is looked up, not believed.** The host looks every passage the brief cites up in its own copy of the material, the same lookup the rhetoric check uses. A passage it cannot find, one that is too short to explain anything, or one in a file that is not material turns the claim into a gap, and the person is told that the cited passage is not there. The writer and the reviewer are handed the host's checked copy (`packet/inputs/brief.json`, schema `bungo-brief-checked/v1`), never the agent's own file. → `checkBrief`, `heldBrief`, `planStep`.

**Shown, not gated.** The owner's words: 「自動產出給我看就好，不用等我」. The card and the gap list are printed as soon as the step is held, so they can be read while the writer works, and again at the top of the printed round. Nothing is asked and nothing waits. They are on record: the brief's run and evidence like any step, and `reader` and `material_check` on the `draft` record. The card is labelled wherever it is shown as written by an agent and not the person's words; it is never recorded as theirs (rule 4). A person corrects it the way they correct anything else in the loop, by saying so in `bungo feel`: the next round's brief is given their words, the variants they read and the previous card, and is told to change the card where their words call for it. → `briefLines`, `cmdDraft`; `DraftRecord`.

**A gap is told, never filled.** _(Changed in 0.6.0 by D-9: with the `fill` module on, a separate step fetches the original sources for the gaps. What follows is how it stood in 0.5.0, and still how it is with the module off.)_ bungo does not research to fill a gap. The brief step has no network and is told to look nothing up; the gap list says what to go and get; and the person decides whether the material is worth getting, attaches it with `bungo story add-material`, and writes another round. An agent that found a gap and filled it in the same breath would be papering over exactly what the owner asked to see. (The optional `research` module is unchanged: it is a step a project switches on, it is not handed the gap list, and the material check is about the attached material only.)

**The writer explains it or leaves it out.** The writer's packet carries the reader card, the checked claims and the gaps, and one hard rule added by the host (`explain-or-leave-out`): do not name a stance, a term or someone's position unless the copy also says concretely how it works or gives the example, taken from what the writer was given; what is only named is left out; an explanation is never made up. → `EXPLAIN_OR_LEAVE_OUT`, `buildStep`.

**The review asks a third question.** After (a) principles and (b) goal: (c) the reader. For every variant the reviewer goes through the copy paragraph by paragraph, names each paragraph by its first words, and says whether the reader on the card gains something from it (`yes`, `partly`, `no`, with a note). It lists every term, name or stance the copy uses that this reader could not explain afterwards: `unexplained`, or `not_in_material` when the copy explains it with something the material does not hold. The host checks that every paragraph and every term named is in the variant as written. `draft` prints the rejected terms first, then every paragraph per variant. These are notes: a rejected term is shown as rejected and the round still goes to the person. → `validateReaderValue`, `readerValueLines`.

**How to explain well is a skill, not code.** The steps above are process. What makes a reader card good, when a view counts as explained, and what a paragraph has to give are principles, and bungo's design is that principles are composed per kind of copy (D-7 says the same of tone). So they live in a principle skill, and the prompts say so and defer to it: "is for the principle skills to say, not for this packet". The sample project carries one, `house/reader-first`, composed by its genre `explainer`:

- its guiding line is the owner's, kept word for word: 「用講故事的形式講解一次，精彩深刻一點，要有記憶點。」 (explain each idea once, in the form of a story; make it vivid and make it go deep; give it something the reader will remember);
- the reader card: a person in a situation, what they already know, takeaways they can use;
- a view may be used only when the material holds its mechanism and an example or evidence; otherwise the brief lists a gap and the writer leaves it out;
- writing: the situation before the name; each paragraph introduces the view, explains concretely what it means, and ties it to what the reader gains; one idea, one explanation, one hook; no list of stances;
- reviewing: when a paragraph gains, gains partly or gives nothing (a list of names, a restatement, a promise never kept), and what to say per idea about once, story and hook;
- an exemplar the owner named, the video 「重新思考 Claude Code 的最佳實踐｜Anthropic 工程師 Lydia Hallie」 (ADAM LIL, <https://youtu.be/JEQmOjb80A8>), read from its description and chapter list only, since it has no captions.

A genre that does not compose it is written without it and still gets its brief. No source file holds the line or the exemplar; a test checks. → `tests/fixtures/sample-project/story-rules/skills/reader-first/`; tests "the principles live in a skill a project composes, not in bungo's code" in `tests/host/brief.test.ts`.

**What it costs.** One more agent run per round, on the reviewer's route, and a longer review. The brief is bounded (at most 24 claims, short lines) and is expected to take two to four minutes on a route like the one the real rounds used; that is an estimate and has not been measured. The ten-minute target of D-5 was met by the first real round (8m18s) and missed by the second (16m47s, with the rhetoric check); this adds to it. The round cap is still the only cost control.

**Running it again.** The brief is kept like any step: held for the same inputs, it is reused and shown again, and neither made nor paid for twice. Its inputs are the goal, the topic, the material and, from the second round on, the person's reaction, so each round has its own.

Limits of D-8:

- The brief has no switch. It is not a module, because it is what was missing from every round. Should a genre not want it, making it one is a small change.
- The reader card is one agent's reading and is not independently reviewed. It is shown so that the person can correct it.
- The host checks that a cited passage exists. Whether it explains the claim is the brief agent's judgement, and so is whether the list of claims is complete.
- The host checks that the paragraphs and terms the reviewer names are in the variant. It cannot tell whether the reviewer went through every paragraph.
- When the `research` module is on, something the research explains is still listed as a gap of the material.
- None of it has run with real agents yet.

**Amended after the first real rounds of a project (unreleased, RM-51, RM-52).** A real first round listed the person's goal ("understand the place's and the person's situation then, feel with them, remember one line or one action") as two claims of the material check, attributed to the goal, and marked them gaps because no material held such an episode. With the fill module off the writer was told to leave every gap out, and the round said so only in one line that pointed up the output. The person's reaction was that the direction was off and asked whether bungo had run at all. Its second round then failed three times in a row on `reader.basis is longer than 400 characters`, a number the prompt never showed, each attempt with the same prompt. What changed:

- **Every limit is in the prompt, from the validator's own constant.** One table (`LIMITS` in `src/core/limits.ts`) lists every limit a validator holds a draft step or the extractor to, with its exported constant, its numbers and its line; each step's prompt renders its lines under "Limits the host checks". A test reads the constants the validators' modules export (`MAX_*`, `MIN_*`, objects of numbers) and fails when one is missing from the table, has other numbers, or is not in the prompt of a step it applies to. A rejection says the field, its measured length and the limit (`reader.basis is 543 characters long; the limit is 400`).
- **A retry is told why.** Every step, not only the fill steps (D-9), is given what the host rejected in the earlier attempts at it in the same round for the same inputs: the validator's messages, most recent attempt first, each once, labelled by attempt, at most 12 and each cut to 500 characters. They are the host's words; what an agent handed in reaches them only as the validator quotes it. An attempt made for other inputs is not shown.
- **The goal is never a claim.** The brief is told what goes into the material check (facts, stances, terms about the subject, each with whose it is in the material) and what does not (the goal, which is the reader card's, and how to write the piece). The validator rejects a claim whose `who` names the goal (`goal`, `目標`, `目标`) or whose text holds one of the goal's answers word for word; the next attempt is told why. Limits: the words are English and Chinese only, a `who` that names the person without the word passes, and a paraphrase or translation of an answer is not caught. The prompt carries the rest.
- **What is left out is said loudly.** A `draft` record carries `left_out` (the gap ids and `fill_off` or `not_filled`); records made before it are read from their material check. The round ends with a `LEFT OUT` block (how many, which, why nothing filled them, and what to do: attach material, switch the fill step on, or say the piece does not need it); `draft --json` and `round --json` carry `left_out`, and `next` and `story show` repeat it for the latest round while that round waits for the person. Once the person has reacted and a new round is next, the list is history and no longer an instruction (D-19).
- `draft --dry-run --json` carries the first step's `prompt`, so the brief's prompt can be read without starting anything.

→ `LIMITS`, `limitLines`; `goalClaimProblems`; `rejectedEarlier`; `leftOut`, `leftOutLines`; tests in `tests/core/limits.test.ts`, `tests/core/brief-goal.test.ts` (with a de-identified copy of the real brief as fixture) and `tests/host/brief-goal-material.test.ts`.

### D-9: the fill step: bungo sends an agent to the sources for the gaps, and the person only reads (0.6.0)

Owner decision, 2026-12-01, after the third real round. That round had a reader card and a list of six gaps, and then the loop left bungo: the gap list was handed to a person, who passed it to another researcher, who was to come back with material for someone to attach. The owner: 「我覺得模擬的方式怪怪的 我的目標示 bungo 直接引導 coding agent Claude code or codex 直接完成任務。」, and not a list handed from one agent to the next. And what they approved: 「bungo 自己派 agent 補素材、寫完，人只讀感」.

The relay was the bottleneck, and it was a pretend step: bungo already starts agents, checks what they hand in and keeps the record, and here it stopped and asked people to carry a list between agents by hand. So bungo owns that part of the loop too. This changes D-8, which said a gap is told and never filled.

**One more module.** `fill` is a module like `research`, `outline` and `fact_check`: off unless a rules layer switches it on, for the project, for a genre or for one story. A genre whose pieces have no sources (fiction) switches it off. With it on, a round is:

| Step    | Runs as           | What it does                                                                                                              |
| ------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------- |
| brief   | `copy.reviewer`   | As in D-8: the reader card and the material check. It still looks nothing up.                                             |
| fill    | `copy.researcher` | Only when the brief found a gap. Goes to the original sources and hands in passages, or says why it could not.            |
| recheck | `copy.reviewer`   | Only when a passage held. Says for each gap that got passages whether the material now explains it, and quotes the words. |
| write   | `copy.writer`     | Gets the material with what was fetched, and the check as it stands after the fetch.                                      |
| review  | `copy.reviewer`   | As before. A fetched passage counts as material.                                                                          |

The fill step needs no new routing key: it runs as the researcher's role in the copy stage (`copy.researcher`, or `researcher`), the same role the optional `research` step uses. bungo still names no model; with the module on and no route for that role, nothing is dispatched (`no_route`). → `DRAFT_STEPS`, `draftPlanProblems` in `src/core/draft.ts`; `MODULES` in `src/core/model.ts`.

**What the fill agent may do.** Reach the web: it is started with the same flags every worker gets (nobody sits at its terminal) and with the adapter's network switch, so for codex that is `--dangerously-bypass-approvals-and-sandbox --search`, for claude `--dangerously-skip-permissions`. Search, open pages, download, use command-line tools. For each gap it was given: find the original (the page, the comment, the talk, the episode, not a summary of it), save the text of the source as it retrieved it into its candidate dir (`source-1.txt` … `source-24.txt`), and record the passages that explain the gap.

**What it may not do.** Write a passage of its own: a quote is what the source says, in the source's language, and nothing comes from memory. Write copy, or judge the piece. Decide an editorial question: a gap that is a decision about the piece comes back as `editorial`. Say that a gap is now explained: that is the re-check's. Write anywhere but its candidate dir. Fill a gap it was not given.

**Provenance.** Every passage carries: the address of its source (http or https), the source's title, where in the source the words are (for a recording the time it starts at, which the host requires; for a page the heading, the comment's author and date, the paragraph), the day it was fetched, and the saved copy it was found in with that copy's digest. The host writes the passages that held into one material file (`fetched-r<round>.md`) and attaches it to the story as material of the kind `fetched`, with a `fetched` block on the material entry: the round, the fill run and its candidate digest, the gaps it fills, and every source with its address, day and saved-copy digest. The saved copies themselves are kept in the run's evidence. `fetched` is bungo's own kind: `story add-material --kind fetched` and a layer's `"kind": "fetched"` are refused, so a file with that label was never attached by a person. → `renderFetched`, `FetchedProvenance`; `attachFetched` in `src/host/commands.ts`.

**A passage is looked up, not believed.** The host cannot open a web page (it starts no connection of its own, and tests never reach the network). What it can do is hold the agent to its own evidence: every quote is looked up in the saved copy of the source it is said to come from, compared without whitespace, and the words kept are the saved copy's own characters, not the agent's retyping. A quote that is not there is rejected and shown as rejected; a gap left with no passage is a gap, whatever the agent called it. This catches the failure that is most likely, a model "quoting" from what it remembers or tidying a sentence. It does not prove the saved copy is what the source says, and bungo says so wherever a fetched passage is shown: "bungo found each passage in the copy of the source the agent saved, and did not open the sources itself". The address is there so a person can. → `validateFill`, `checkFill` in `src/core/fill.ts`.

What is rejected with the whole attempt (the file is not a result): a source without an address, a day or a saved copy that was handed in; a passage tied to no source or to a gap that was not asked about; a gap marked filled with no passage; a gap left unanswered; an unfilled gap with no reason. What is rejected passage by passage (the rest of the fetch stands): words that are not in the saved copy, and words too short to be found in one place.

**Unfilled is a result.** A gap comes back `unfilled` with one of `not_found`, `no_access` (a paywall, a login, a block), `no_transcript` (a recording with no captions that could be got), `editorial` or `other`, and a note on what was tried. The host adds three of its own: `rejected` (every passage for it was rejected), `not_attempted` (past `max_gaps`) and `no_result` (no fetch handed in anything usable). All of them are printed under the gap they belong to.

**The re-check.** Whoever fetched a passage does not get to say that it explains the claim. A lighter step than a second brief, `recheck`, runs as the brief's role in a run of its own: it is given the reader card, the check as it stood, the fetched material file and the host's check of the fetch (never the fill agent's own file), and answers only the gaps that got passages: `explained` with the file and the exact words, or still a `gap` with what is still missing. The host looks that quote up in its own copy of the material, the fetched file included, exactly as it does for a brief (D-8). I chose this over running the whole brief again because the reader card should not change in the middle of a round, and because a second full brief costs a second full reading of all the material for a question about a few claims. → `validateRecheck`, `applyRecheck`; `firstBrief`, `heldBrief`.

**Unattended, and never a gate.** `bungo draft` runs brief → fill → recheck → write → review with nobody in between. What was fetched is printed per gap (source, address, where, the passage) and what stayed unfilled with its reason, as soon as the fetch is checked and before the writer starts, then the material check as it stands after the re-check, and all of it again at the top of the printed round. Nothing is asked. A fetch or a re-check whose result the host rejects is followed by another attempt, which is told what was rejected; when the attempts are used up the round goes on with the gaps as gaps and says so. What stops a round here is only what stops any step: an agent that cannot be started, a lost connection.

**Caps.** The round cap is still the only limit on rounds. The fill step has two of its own, set by the project in a rules layer, `"fill": {"max_attempts": n, "max_gaps": n}`: how many times one round may send an agent to fetch (attempts whose result was rejected count; a run that never started does not), and how many gaps one fetch is given (the rest stay gaps, `not_attempted`). The same `max_attempts` bounds the re-check. bungo has no number of its own for either: with the module on and no `fill` block, no round is written (`no_fill_cap`), which is how the round cap already works. Running the command again does not reset used attempts; raising the cap is how a person asks for another try. One fetch hands in at most 24 sources and 4 passages a gap, each at most 4000 characters; those are bounds of the file format, like the brief's.

**Running it again.** Finished steps are kept, as everywhere. The fetched file is attached to the story as soon as the fetch is checked, so it is the story's material whatever becomes of the round. For that to work the brief and the fill step of a round read the material the round started from, without what that same round fetched, so they are found unchanged when the round is run again; every later step reads all of it. What an earlier round fetched is ordinary material for the next round's brief. The host renders the fetched file from the frozen candidate, so the same fetch always gives the same bytes and nothing is attached twice.

**In the record.** The `draft` record carries `fill` (the state, the attempts, the caps, every gap with its passages or its reason, the material file) next to `material_check`, which is the check after the fetch. `draft --json` carries the same, and `assembly.fill` the caps. `--dry-run` lists the steps with their routes and prints how the fill agent would be started.

→ tests in `tests/core/fill.test.ts` and `tests/host/fill.test.ts`.

Limits of D-9:

- The host does not open the sources. A passage is proven to be in the copy the agent saved, not on the page. An agent that made up a whole page would pass; the address, the saved copy and its digest are there so that can be found out.
- Whether a saved copy is the text "as retrieved" is the agent's doing. A copy that is still markup, or one a tool summarised, makes real quotes fail the lookup; they are then rejected, which is the safe direction.
- A quote is compared character for character apart from whitespace. A source's curly quotes retyped as straight ones are not found.
- One fetch per round. A gap that came back unfilled is not tried again in the same round, and the next round's fetch is not told what the last one tried.
- The re-check answers only the gaps that got passages. A fetched passage that happens to explain another claim is not noticed until the next round's brief.
- `fill` is off unless a project switches it on, and a project that switches it on has to set both caps and route the researcher's role. `bungo init` writes none of that.
- The fill step and the optional `research` step are different things on the same role: `research` looks up what a piece needs before it is written and is not given the gap list.
- None of it has run with real agents yet. How well a real agent finds a comment, a timestamp or a transcript, and how long it takes, is not known.

### D-10: a person's words relayed by the agent they talk to count as theirs (0.6.0)

Owner decision, 2026-12-01. It reverses a decision that had stood since D-1: that a goal, a reaction and an acceptance are recorded only from a person at a terminal, with the labelled replay of D-6 as the one narrow exception.

The owner's usage model, in their words: 「我要的使用情境就是我跟 main agent 講，你利用 bungo 組合維護文案，並且發給 hc 呼叫 multi agent 來撰寫，驗證也靠 agent。 所以 cli 本身應該要導引你 也要導引 hc 呼叫起來的 coding agent 。」 And who that main agent is, as the owner then made clear: the channel's own agent, which goes through the whole flow with bungo itself, with nobody to hand the work to. The person talks to one agent, their channel's own. That agent drives bungo, and nobody sits at a terminal. Under the old rule every round stopped until the person opened a terminal and typed again what they had already said in the chat, or their words went in as a replay that confirmed nothing and could not be followed by a second one. The rule protected the person's words from being written by an agent; in this model it mostly kept the person's own words out.

**What changed.** `goal`, `feel` and `accept` take the person's words relayed:

```text
bungo goal   --story <id> --relayed-from "<where>" --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
bungo feel   --story <id> --relayed-from "<where>" --verbatim "<their words>" [--direction "<number, id or their words>"]
bungo feel   --story <id> --relayed-from "<where>" --verbatim "<their answer>" [--keep <numbers|all>] [--edit "<n>=<their words>"]... [--add "<field>=<their words>"]... | --no-entries
bungo accept --story <id> --variant <id> --relayed-from "<where>" --verbatim "<their words>"
```

`--verbatim-file <path>` takes words that do not fit a flag. Typing at a terminal still works and is unchanged.

**A relayed record is the person's own.** Its source is `{"kind": "relayed", "channel": "relay", "said_at": "<where>", "words_sha256": "<digest of the exact words>", "recorded_by": "bungo-host"}`. Everything that asked "did a person say this" now asks `fromPerson`, which is true for `human` and for `relayed` and false for `replay`. So relayed words count the same as typed ones everywhere: the loop moves on, the next round is written from them with nothing marked as unconfirmed, the words and the confirmed `rationale` and `rhetoric` entries go to the voice log, and they count towards a principles update and may seed another story. → `RelayedSource`, `PersonSource`, `fromPerson` in `src/core/next.ts`; `relayedSource`, `requireRelay` in `src/host/human.ts`; `relayed`, `feelRelayed`, `relayedEntries` in `src/host/commands.ts`.

**What is still refused.**

- A relay without the words, or without where they were said (`relay_needs_verbatim`, `relay_needs_source`). The source is always stated and always recorded.
- A relay from inside a run. A shell that belongs to a run bungo started cannot record anything as the person's (`host_only`), so a writer, a reviewer or a fetching agent still cannot produce a person's words. Only the agent that drives bungo can.
- Choosing for the person. `accept` needs the variant named (`variant_required`); it is not read out of their words. A direction is recorded only when one is given.
- Keeping an agent's reading by default. The extractor's entries are still a proposal: after the words are recorded, the entries are printed with numbers for the agent to read back, and only what the person decided is recorded, with the words in which they said so. An entry that is not named is dropped (`--keep`, `--edit`, `--add`, `--no-entries`). An extractor entry still has to quote a span of the words, and the host still looks it up.
- A summary. Every message, the help and the bundled skill say the same thing: pass on the person's exact words, never a summary, a tidied version or your own wording.

**What bungo cannot check, said plainly.** It cannot tell a quote from a paraphrase, or a relayed sentence from an invented one. At a terminal the TTY was the signal that a person typed; here there is no such signal. What is left is that the record says it was relayed, from where and with which digest, that the round shown to the person and the voice log carry that source, and that the agent that relays is the one the person talks to and can be asked. That is a weaker guarantee than before, and it is the one the owner chose: an agent they talk to directly is trusted to pass on their words. Workers started by bungo are not.

**Replay.** `feel --replay <file> --replay-source "<where>"` stays, unchanged, as the legacy path for words the running agent did not hear from the person itself, such as an old log. It still records them as a replay, confirms nothing and cannot follow another unconfirmed replay. I kept it and did not make it an alias for a relay, because the two say different things about where the words come from: "the person told me this" and "this file says the person said this". For what a person tells their agent, a relay is the right command and a replay is no longer needed. A replay nobody confirmed can now be settled without a terminal: the agent shows the person the words and relays the answer with `--replayed-words mine` (plus what they decided about the entries) or `--replayed-words not-mine`. A relayed reaction is refused while a replay is unconfirmed (`replay_unconfirmed`), as it is at a terminal.

**What still needed a terminal.** `bungo setup goal`, `choose`, `log`, `standard` and `principles`. They were not part of this decision. None of them is needed for a draft loop once a story has a goal, which `bungo goal` records relayed. (At 0.6.0 this list also held `setup voice`, `keep`, `decide` and `bungo approve`; D-12 takes them out, and D-13 the rest. Since 0.6.5 no step needs a terminal.)

→ tests in `tests/host/relay.test.ts`.

Limits of D-10:

- Nothing proves that relayed words are the person's. See above.
- A goal is relayed as three answers, one flag each, or (since 0.6.5) one JSON file of them. There is no single `--verbatim` for a goal (`goal_takes_answers` shows the template; a longer note goes in as material of the kind `direction`). The project's default goal is relayed the same way since 0.6.5 (D-13).
- Going through the entries is two commands. Until 0.6.5 the second one named entries by the numbers the first one printed, and a new proposal in between could move them. Since 0.6.6 it names each entry by its text, and a text that is not in the latest proposal is refused (D-14).
- `--add` for a `rhetoric` entry takes no condition; `--needs-source-quote` sets the one flag for every rhetoric entry added in that command.
- The read-back is the agent's to do. bungo prints the entries and cannot see whether the person was shown them.

### D-11: the CLI guides the agent: a command map for help, and a skill bundled in the executable (0.6.0)

Owner decision, 2026-12-01, from the same usage model as D-10. 「所以我一直以為有 —skills 的存在就是在導引你，讓你知道怎麼用 bungo」 and then: 「所以我建議不需要給人看的 —help —skills 就可以了」. The reader of the CLI's guidance is an agent: the main agent that drives bungo, and the coding agents hc starts for it. The help had grown into a tutorial for a person at a terminal, and `--skill` printed one flat manual.

**`bungo --help` is a command map.** "Start here" (`next`, `status`), then the groups of the work (set up a project, material, the draft loop, the staged path), one line per command, the options, a few examples, the exit codes, and a closing block:

```text
For coding agents:
  bungo --skill                 Read the bundled SKILL.md and discover project procedures
  bungo --skill <name>          Read one procedure: setup, material, draft, feel, accept
  bungo --skill --ref <name>    Read a reference: settings, json, worker
```

`bungo <command> --help` gives the exact arguments of one command, every form of it, and ends with the same block. The prose about models, genres, rounds and modules moved to the reference `settings`. → `COMMAND_GROUPS`, `renderHelp`, `renderCommandHelp` in `src/help.ts`.

**`bungo --skill [NAME] [--ref NAME|PATH]` prints guidance straight from the executable.** With no name, the main skill: a `SKILL.md` with frontmatter (`name`, `description`) and a body. With a name, one procedure. With `--ref`, a supporting reference, by name or by its path in the skill folder. `--skills` is read as `--skill`. It needs no project, no network and no key. After `setup`, `--skill <id>` still names a skill of the project, as before. The files are Markdown in `src/skill/`, imported as text and bundled into `dist/cli.mjs` (`pack.loader` in `vite.config.ts`; a small plugin there does the same for the tests). They replace the operating manual. → `src/skill/`, `src/skill/index.ts`.

**Who the main skill is written for.** A channel agent that is itself the main agent. It talks to its own person, runs `draft`, `feel` and `accept` itself, reads the round back, and passes on its person's words. There is no copy editor step and no hand-off to another agent in between, and the skill says so. It tells the agent to read the project's own `AGENTS.md` and `README.md` first, to ask `bungo next` and `bungo status` where things stand when it comes back, which command each state calls for, to use `--json` when the lines leave something out, how to relay words (D-10), when to stop and ask its person, and what it never does (write the copy, pick a model, fill a gap, choose a variant).

**One source for what a worker is told.** An agent inside a run is told what to do by its packet (`packet/prompt.md`), which the code builds. The reference `worker` does not repeat the packet: it says the packet is the authority, gives the few things that hold for every run, and one line per step. A test checks that those lines agree with the step definitions.

**The guidance is held to the code.** Tests check that every command and every flag the skills and the usage lines name exists in the CLI, that the steps, modules, feedback fields, stages and route keys they list are the code's own lists, that every command on the map answers to `--help`, and that `--help` ends with the agent block. → `tests/skill.test.ts`.

**`bungo round`.** An agent that comes back to a project has to be able to read a round to its person without writing a new one. `bungo round --story <id>` prints the latest round from the record, as `draft` printed it, and `--json` carries the same keys. It reads only.

Limits of D-11:

- The skills describe; they do not check. An agent that does not read them is held only by what the commands refuse.
- The tests compare names (commands, flags, steps, fields). They cannot tell whether a sentence of guidance is still true.
- `bungo round` shows the latest round only.
- The per-command help lists arguments and a few notes. Error codes are named in the procedures, not listed exhaustively.

### D-12: relayed decisions: approve, keep, and what stays terminal-only (0.6.4)

Owner decision, 2026-12-03, from the same usage model as D-10: an agent has to be able to drive the whole flow without the person's terminal, so wherever a person's decision is recorded, it can also be recorded from the words they said to that agent. There is one mechanism, D-10's, and nothing new beside it.

**What changed.** `approve`, `setup voice`, `setup keep` and `setup decide` take the relayed form:

```text
bungo approve      --story <id> --gate <gate> --relayed-from "<where>" --verbatim "<their words>"
bungo setup voice  [--skill <id>] --relayed-from "<where>" --verbatim "<their words>"
bungo setup keep   --sentence <sha256 prefix> [--skill <id>] --relayed-from "<where>" --verbatim "<their words>"
bungo setup decide --flag <id prefix> --relayed-from "<where>" --verbatim "<their words>"
```

`--verbatim-file` works as for `feel`. The same helpers do the work: `relayed` reads the words and the place and refuses a shell that belongs to a run (`host_only`), `relayedSource` writes the source, `requirePerson` names the relayed form when there is neither a terminal nor a relay. The records (`ApprovalRecord`, the axis waiver, `SetupVoice`, `VoiceCheckDecision`) take a `PersonSource`, and every place that asked `source.kind === "human"` of them now asks `fromPerson`. A relayed approval is bound to the stage's seal exactly as a typed one: `bound_sha256` is the seal when it is recorded, and a later change to the stage undoes it. Each of these four is one free-form answer about one thing that bungo shows first (the gate's questions, the voice, a flagged sentence, a contradiction), so the relay carries the whole decision. The output, `setup status`, `setup lint` and the words an agent proposes voice-log entries from say `relayed from "<where>"` wherever such a record is shown.

**What stayed terminal-only at 0.6.4.** `setup goal` (a channel, a language and three answers), `setup choose` (one choice per pair of sample lines), `setup log` (one answer per proposed entry), `setup standard` (a choice, then keep, drop or rewrite per bar) and `setup principles` (yes or no per edit). Each is several answers in a row about things shown one at a time. A relay of them would need a numbered, two-command form like `feel --keep`; that was a larger change and the owner had not asked for it then. At the command line they refused the relay flags outright (exit 2). The owner then asked for it: D-13 gives each of them that form.

**What is still refused.** Everything D-10 refuses: a relay without words or without a place, a relay from inside a run, and an agent's reading kept by default. `approve` still records only the gate that is pending (`not_next`).

**A command takes only its own flags.** Before 0.6.4 the parser knew one set of flags for every command, so a flag that belonged to another command was taken and dropped without a word. `bungo feel --relayed-from chat --verbatim "…" --dry-run` recorded the reaction, moved the ledger on and wrote the voice log, because `feel` has no dry run. Each command, and each `setup` action, now has its own list (`COMMAND_FLAGS` in `src/cli.ts`), and a flag that is not on it is refused with exit 2 before anything is read or written. A test holds the usage lines of the help to those lists in both directions.

**Smaller things in the same release.** `setup lint --skill <id>` (and `status`, `voice`, `keep`) refuses an id that is not registered and names the closest registered ids (`unknown_skill`, `closestIds` in `src/core/suggest.ts`); a typo was linted as an empty skill and reported clean. `setup status` says axis lint was not run when no voice is confirmed or named, instead of "0 flagged". `no_route` and `route_not_filled` name the key to add and show its shape with placeholders; for a stage other than copy they say that its routes do not inherit `copy.*`.

→ tests in `tests/host/relayed-decisions.test.ts` and `tests/host/setup-assist.test.ts`.

Limits of D-12:

- Everything D-10 says bungo cannot check holds here too: a relayed approval is the agent's word that the person said it.
- The agent shows the person what they decide on (the gate's recommendations, the flagged sentence, the contradiction). bungo prints them from `next`, `setup lint` and `setup status`, and cannot see whether the person was shown them.
- Multiple reviewers per stage are not offered: there is one `copy.reviewer` route. That is for a later release.

### D-13: relayed goal and setup: no step needs a terminal (0.6.5)

Owner decision, 2026-12-03, from the same usage model as D-10: the owner never wants to touch a terminal, and agents drive the whole of bungo. Every command that recorded a person's words only from a TTY gets a relayed form, the same mechanism as D-10 and D-12, with nothing new beside it: `--relayed-from` and the person's exact words, stored as given, never summarized, recorded with a `relayed` source and counted as the person's own (`fromPerson`). A shell that belongs to a run still relays nothing (`host_only`), on every new path.

**The project's default goal.** `bungo setup goal` takes the channel, the language and the three answers of a goal, each the person's words in its own flag:

```text
bungo setup goal --relayed-from "<where>" --channel "<their words>" --language "<their words>" --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
```

It mirrors `bungo goal`: an answer not given keeps what the project has, as Enter does at a terminal, and is listed in `kept_previous`; without a goal on record it is refused (`goal_incomplete`). The digest of the source covers the answers that were given, as a JSON list of `[key, words]` pairs, as for a piece's goal. The goal is shown as relayed in `setup status`, and `draft` uses it like a typed one (it asked `source.kind === "human"` before; it asks `fromPerson` now). A terminal keeps a channel and a language already on record without asking again; a relay can change them. For a piece, `bungo goal` keeps that piece's own earlier answer first and takes the project's default only for a question the piece never answered; the goal record names what it kept in `kept_story_goal` (the earlier goal's id and the questions) and `kept_project_default`. Before this was fixed, a piece's goal given again with only some answers took the project's default for the rest and dropped what the person had said for the piece.

**A goal's answers in one file.** Both `bungo goal` and `bungo setup goal` take `--verbatim-file <file>`: a JSON object with one key per answer, named like its flag (`audience`, `desired-action`, `takeaway`, and for the project `channel`, `language`), each a non-empty string stored as it is. The file must hold every answer and nothing else (`answers_file_invalid`): a file is the whole answer, and nothing in it is read as "keep the default". A file and answer flags together are refused (`relay_one_verbatim`). I chose JSON over a Markdown file with labelled headings because JSON keeps every answer byte for byte, several lines and quotes included, and cannot mistake a line of the person's words for the next heading. `--verbatim` stays refused with the template (`goal_takes_answers`), which now also names the file form.

**The choices among proposals.** `choose`, `log`, `standard` and `principles` decide several things at once. Each is reduced to what the person picked, named by an id or a number in flags, and their reply, word for word, in `--verbatim`:

```text
bungo setup choose     --relayed-from "<where>" --pick <pair id>=<a|b>[,...]... --verbatim "<their reply>"
bungo setup log        --relayed-from "<where>" --keep <numbers|all> [--edit "<n>=<the direction in their words>"]... --verbatim "<their reply>"
bungo setup standard   --relayed-from "<where>" --pick <number|id|none> [--drop <bar id>]... [--edit "<bar id>=<their pass criterion>"]... --verbatim "<their reply>"
bungo setup principles --relayed-from "<where>" --keep <numbers|all> --verbatim "<their reply>"
```

(These were the shapes of 0.6.5. Since 0.6.6 each item is named by its text instead of its number or id; see D-14 for the shapes now.) The shapes follow `feel --keep` (D-10). What a terminal asks per item maps onto them one to one: a, b or neither per pair (`--pick <pair>=<a|b>`; a pair not named is set aside, as "neither"); yes, no or `direction: <words>` per entry (`--keep`, or `--edit` with their direction); a number or none, then Enter, `drop` or a pass criterion per bar (`--pick`, then a bar not named stays as Enter keeps it, `--drop`, `--edit` with their criterion); yes or no per edit (`--keep`). Nothing at a terminal asks for anything that cannot be named this way, so no step needed a decision of the owner's. None is `--pick none` or `--no-entries`. The reply is stored where the terminal stores what was typed: `confirmation` of a voice-log entry and of the standard, `answer` of each principle edit, and `verbatim` of a dropped bar's tweak; the text of an `--edit` is the person's words for that item. The records (`VoiceLogEntry`, `ScoringStandard`, `PrinciplesUpdate`, `SetupGoal`) take a `PersonSource`; a standard chosen by relay counts as chosen by a person, and the warning about a hand-written standard asks `fromPerson`.

**Two steps, like `feel`.** Without a terminal and without a relay, these four commands still record nothing, but the refusal (`needs_person`) now holds what the person decides on, as the terminal would show it (pairs by id, entries and edits numbered, standards numbered and with their ids) and the relayed form, and `--json` carries the items in `error.details`. The agent shows that to its person and relays the answer. The proposal is loaded and checked before that, so a missing or unreviewed proposal is reported first; nothing unreviewed is ever shown.

**What is refused.** A pick named without a relay (`relay_needs_source`): it would be a choice with no words of the person's behind it. A relay without the reply (`relay_needs_verbatim`), with an empty one, or without a pick (`decision_required`): nothing is chosen for the person and nothing is kept by default. An id or number that is not shown (`unknown_pair`, `unknown_entry`, `unknown_bar`), an unclear side (`choice_unclear`), two picks of one pair or of the standard, `none` beside a pick (`invalid_pick`), a bar both dropped and rewritten, or an `--edit` without words (`invalid_edit`), `--no-entries` beside `--keep` (`invalid_selection`). A standard with no bar left is refused as at a terminal (`standard_empty`). Each command takes only its own decision flags (`COMMAND_FLAGS`): `principles` takes no `--edit`, because the terminal offers no rewording of an edit.

**What is left of the terminal.** Typing at a terminal works and is unchanged. `bungo init` still offers to ask for the default goal when a person is at its terminal; without one it names the relayed `setup goal`. `requirePerson` now always names a relayed form, and `bungo next` names the relayed goal when a story has none for its first round. Every place that tells an agent how to relay says the same as before: the person's exact words, never a summary, a tidied version or the agent's own wording.

→ tests in `tests/host/relayed-setup.test.ts`.

Limits of D-13:

- Everything D-10 says bungo cannot check holds here too. A relayed pick is the agent's word that the person picked it, and bungo cannot see whether the person was shown the items it printed.
- At 0.6.5 the numbers and ids were those of the latest reviewed proposal: if a new proposal was reviewed between showing and relaying, a number could name another item than the one shown. 0.6.6 replaces numbers and ids with the items' text, so that pick is refused instead (D-14).
- One reply is stored for all the items of a relay; at a terminal each item has its own answer. A dropped bar's tweak carries the whole reply.
- Multiple reviewers per stage are still not offered: one `copy.reviewer` route.

### D-14: a relayed pick is bound to the content the person was shown (0.6.6)

Owner decision, 2026-12-03. D-13 left a limit: a relayed pick named an item by its number or id in the latest reviewed proposal, so a proposal reviewed between showing and relaying could turn the number the person meant into another item. The owner asked for a guard against a stale or mismatched pick, and said what to confirm: 「好做防呆，但是我覺得要的不是數字，是確認的內容。」 Not a number, and not a run id: the content. So a relayed pick carries the item's text as it was shown, and bungo records the pick only when that text is one item of the proposal it is about to record from.

**The command shapes.** One shape everywhere a relay picks among items:

```text
bungo setup choose     --relayed-from "<where>" --pick-text "<the line's text>"... --verbatim "<their reply>"
bungo setup choose     --relayed-from "<where>" --pick-none --verbatim "<their reply>"
bungo setup log        --relayed-from "<where>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<the direction in their words>"]... --verbatim "<their reply>"
bungo setup standard   --relayed-from "<where>" --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their reply>"
bungo setup standard   --relayed-from "<where>" --pick-none --verbatim "<their reply>"
bungo setup principles --relayed-from "<where>" --keep-text "<the edit's text>"... --verbatim "<their reply>"
bungo feel --story <id> --relayed-from "<where>" --verbatim "<their answer>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<their words>"]... [--add "<field>=<their words>"]...
```

`--no-entries` stays for `log`, `principles` and `feel`. Each `--…-text` is one item: a value is never split on commas, because an item's text may hold commas. I chose separate flags over a JSON file of picks because a pick is usually one line and flags need no file, and over numbers paired with text because a number that has to agree with the text adds nothing the text does not already say. The flags of 0.6.5 (`--pick`, `--keep`, `--edit`, `--drop`) are refused before anything is read (`pick_needs_text`, exit 2), with the flag that takes the text, so an agent that learned the old form cannot record by number. `--add` is unchanged: it names a field, not an item.

**What an item's text is.** What follows the item's number in the listing, and `text` in `--json` (`error.details.items` of `needs_person`, `proposal.items` of `feel`):

- a sample line: the line;
- a voice-log entry: `<proposed direction>: <the words the person said>`. The direction alone is not enough: several of the person's sayings can point the same way, and that is what the voice log counts;
- a standard: its title; each of its bars: its description;
- a principle edit: `add to <skill>: <text>`, `remove from <skill>: <passage>`, `replace in <skill>: <passage> -> <text>`;
- an entry of `feel`: the entry's text.

The listing prints every item numbered and in full. Its later lines are indented under the first, and everything that goes with an item (a trait, a note, a reason, where the words come from) follows on lines marked with a dot, so the text ends where the dots begin. The numbers stay, for the person and the agent to talk about the items; bungo does not take them.

**How a text is matched.** Exactly, once whitespace is normalized: trimmed, and every run of whitespace (JavaScript's `\s`: spaces, tabs, line breaks, the ideographic space) read as one space. No case folding, no substring, no fuzzy match, so the same relay always gives the same answer, and a text the person did not see cannot match by accident. For `--edit-text "<item text>=<their words>"`, an item's text and the person's words may both hold "=": every "=" is tried as the divider, and the one whose left side is an item's text is taken. → `src/core/picks.ts`.

**What is refused, and nothing is recorded.**

- A text that is no item's (`pick_mismatch`, exit 2). The message says the proposal may have changed since the person saw it and lists the items proposed now in full, with the relayed form; `error.details.items` has them. The agent shows them to the person again and asks again; it does not re-pick for them from the new list.
- A text that is two items' (`pick_ambiguous`, exit 2): nothing tells them apart, so neither is picked, and both are listed. An item whose text is its own can still be picked.
- An empty text, or a pick by the old number or id flags (`pick_needs_text`, exit 2).
- For a standard, a bar not named (`bar_not_named`, exit 2) and a bar named twice in two ways (`invalid_pick`). Every bar of the standard is named once: `--keep-text` when it stays as shown, `--drop-text` when it goes, `--edit-text` with their own pass criterion. In 0.6.5 a bar not named stayed as proposed, as Enter keeps it at a terminal. With the title bound to content and the bars not, a new proposal with the same title and another bar would have recorded a bar the person never saw. That is the one place where this release asks for more than 0.6.5 did.
- Everything D-13 refuses: a pick without a relay, a relay without the reply or without a pick, both lines of a pair, `--pick-none` beside a pick, `--no-entries` beside `--keep-text` or `--edit-text`, an edit without words, and a shell that belongs to a run (`host_only`).

**What is stored.** The item's text as the proposal holds it and the listing showed it, byte for byte (not the normalized text and not the text as the agent typed it), with `matched_by: "content"`, beside the person's reply and the relayed source: `picked` on a voice-log entry, on a confirmed principle edit, and on the scoring standard (its title, and for each bar its id, text and whether it was kept, dropped or given their criterion), and `picked` on a feedback record (each kept or reworded entry's text as read back, with the id it is filed under). A record without `picked` was typed at a terminal, where each item is asked about as it is shown, or was made before 0.6.6.

→ tests in `tests/core/picks.test.ts`, `tests/host/relayed-setup.test.ts` and `tests/host/relay.test.ts`.

Limits of D-14:

- Everything D-10 says bungo cannot check holds here too. A matching text proves that the agent named an item that is in the proposal, not that the person was shown it or picked it.
- A proposal can change and keep an item's text. Then the pick is of the same text, and that is what the person agreed to; what goes with it (a sample line's trait, an entry's note) is not part of the text and is recorded from the proposal as it is now.
- "None" names no item, so it binds nothing: `--pick-none` and `--no-entries` set aside the latest proposal even if it is not the one the person saw. Nothing of it is recorded as chosen.
- Two items with the same text cannot be picked by relay; at a terminal they can. A proposal holds such duplicates only when its reviewer let them through.
- One reply is still stored for all the items of a relay (D-13).
- Multiple reviewers per stage are still not offered: one `copy.reviewer` route.

### D-15: a format is a series layer with route skills, not a code path

Owner decision, 2026-12-03, recorded as `D-carousel-format`. A channel's producer wanted bungo to write the copy for a carousel of teaching cards, page by page, with the images made from it afterwards. In the owner's words, paraphrased: have bungo write the teaching copy, what each page needs, and make the images after; and for what was missing, add the rules that are needed, through aep. The question was whether that needs a new code path or only rules.

**No code.** The writer's variant `text` is free text and the review is notes against the composed skills (D-5), so a page contract is a route skill: what a variant's `text` holds (a cover, the teaching pages, an ending), the four lines of each page (`Page n / role`, `Headline:`, `Body:`, `Image:`), a length cap per line in the project's language, and what the image line says. The reviewer's bars for the cards and for the set are a second route skill. Pages are separated by one blank line, so a reviewer names a page the way it names a paragraph, and the host's lookup of a cited paragraph (rule 16) works unchanged. Rule 5 still holds: nothing in `src/` knows a page, a cover or a card; the format is the project's.

**How one story picks it.** Layers are unions, and a skill is taken out only by `skills_remove` with a reason. A genre carries skills for every role of every stage and no removals, so a genre alone cannot swap the copy stage's route skills. A series layer can: it removes the route skills the format does not use, adds its own on `stages.copy.roles.writer` and `.reviewer`, and names the genre whose kind, description and modules go with the format. The person picks it when the story is added, with a flag `bungo story add` already has:

```text
bungo story add --story <id> --brand <brand> --series <format> --topic "<…>"
```

No layer is written per story, and the brand layer is not touched. Other stories keep what the shared layer composes. → `examples/indiehack-in`: genre `social-carousel` in `story-rules/layers/shared.json`, series layer `story-rules/layers/series/social-carousel.json`, route skills `ih/carousel-cards` and `ih/carousel-review-axes`, the story `password-out-of-chat`; tests in `tests/examples.test.ts`.

**The voice belongs to the project, not only to a brand.** `bungo setup voice` confirms one voice for the project, and the copy stage is held up for any writer that is not given it (`voice_not_composed`). The example composed `ih/voice` only in its brand layer, so a story added without `--brand` had no voice and `bungo draft --dry-run` warned. The code was right; the example was not. It now composes the voice on the style axis for `copy`, `script` and `social` in its shared layer too.

Limits of D-15:

- A story has one series, and `--series` is taken only by `bungo story add`. An existing story changes format through its own story layer, with the same removals and additions; there is no command for it yet.
- A genre cannot scope skills to a stage or a role, or remove one. If it could, a format would be a genre alone.
- The page contract is advice to the writer and bars for the reviewer. The host does not count pages or characters.
- Adding route skills makes the voice check out of date, and running it again needs an agent. In the example it is out of date until it runs: `bungo draft` warns, and the staged copy stage waits.

### D-16: an earlier draft of the piece is material of the kind `prior-draft` (released in 0.7.0)

Proposed 2026-12-03 and accepted by the owner the same day (decision record D-16, RM-52). A real first round was written from material that held an earlier draft of the same piece and a review of it. The writer's packet told it to work from the material directly ("when it already holds a script or an outline, work from that"), so it anchored to the old draft, and the brief cited the old draft's sentences as passages that explain claims about the subject.

Kinds stay free words. One more word gets a meaning, as `fetched` did in D-9: `prior-draft` marks an earlier version of the piece itself. No existing kind fits, because every other kind means material to work from. It is not reserved: the person attaches it (`story add-material --kind prior-draft`, or a layer's `"kind": "prior-draft"`).

- `story show` and `add-material` label it as an earlier draft.
- Every step's packet lists it under its own heading, "An earlier draft of this piece", apart from the material, with what that step does with it: the writer does not copy its wording, structure or order of points and does not take it as fact, and follows the goal, the person's words and the direction; the reviewer judges against the goal and the direction and says where a variant copies it; the brief and the re-check do not cite it and do not list its sentences as claims.
- The host's check of the brief turns a claim whose passage is in a prior draft into a gap, `prior_draft`.
- `add-material` and `story add` warn, and attach all the same, when a file under another kind has a name or a kind that holds the word `draft`, in any case (`drafts`, `About-Draft`), or `草稿`, the same word in Chinese. A version mark alone (`v2`) does not warn: it warned at first, and a review named `review-craft-v2.md` was taken for a draft.

Limits of D-16: the review's rhetoric check is not told about the kind; the warning reads names and kinds only, so a draft named `about.md` or `about-v2.md` is not noticed; whether a writer copied anyway is the reviewer's note and the person's reading, not a check of the host.

### D-17: `bungo story remove-material` (released in 0.7.0)

Proposed 2026-12-03 and accepted by the owner the same day, with no person gate (decision record D-17, RM-53). 0.6.6 could attach material and not take it out, so a project took three files out of a story by editing its ledger by hand: they left the list and the revision went up, and nothing on the ledger said they had been there.

```text
bungo story remove-material --story <id> <name|sha256>...
```

- A file is named as `story show` lists it, or by its sha256 or a start of it of at least four hex digits that names one file. All or nothing: an unknown reference (`unknown_material`) or one that names two files (`ambiguous_material`) is refused, exit 2, and nothing is written. A file named by the story's rules layer is refused (`material_from_layer`): it is taken out of the layer, which bungo does not write (rule 10).
- One new revision, through the revision check every story write has. The entries leave `material` and a `material-removal` record is appended with the removed entries as they were, what was asked, the draft records whose material check cites them (`cited_by`) and the revision. Earlier records are not touched: a past round keeps citing the file, as history, and later rounds are not given it.
- The host's copy in the story's evidence is kept, so the bytes an earlier round was written from stay on record; attaching the same file again undoes the removal.
- Removing a file that is already out changes nothing, exits 0 and says when it was taken out. `--json` carries `removed`, `already_removed`, `cited_by`, `record`, `revision` and what is left; `story show` lists removed files.
- It records no words of a person, so neither rule 4 nor the relayed forms of D-10, D-12 and D-13 apply: like `add-material` it needs no terminal and no relay, and like every story change it is refused from a run's shell.

Limits of D-17: bungo never deletes the copy in the evidence; a run in flight that was given the file is ended as stale by the next `draft`, since its inputs changed; fetched material can be removed like any other.

### D-18: the host binds a result to the attempt it dispatched; agents copy no ids (released in 0.7.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-18, RM-54, lesson LL-6). A real draft round was rejected at its brief step with `package digest mismatch`: the agent had written the 64-hex package digest into `result.json` with five digits missing. Every prompt told the agent to copy the run id, the round, the attempt, a 32-hex nonce and the 64-hex package digest, and reviewers to copy the attempt id and the 64-hex tree digest of what they reviewed. Agents cannot transcribe such values reliably, and the host already knows every one of them.

- No prompt asks for a host-known id any more. `result.json` is `{"outcome":"done","blockers":[]}`; the output shapes leave out `schema`, `goal_ref`, `reaction`, `reviewed[].attempt_id`, `reviewed[].tree_sha256` and the voice check's `voice`; the prompt lists inputs, skills, the standard and review targets without their digests and says to write no id, attempt, nonce or digest.
- The host binds instead: it makes each attempt's candidate dir itself, empty, in a run dir of its own (a dir that already holds files is refused), records its device and inode in the run state, and at collect reads only that dir and checks that the packet beside it still has the recorded digest.
- What a worker still repeats is advisory (`src/core/echo.ts`). Absent or equal: fine. An id (run id, round, attempt, attempt id, goal id, reaction id, skill id, schema name) that differs: refused, it names another run, attempt, goal or kind of file. A digest or nonce within ⌊length/8⌋ edits of the host's (the real 59-character slip is 5 edits away), or not a hex string at least half as long: ignored with a note in the run's warnings. Any other hex value: refused, it names another package or tree; another package's digest lies that close only by chance far below anything that happens.

Limits of D-18: the binding is the host's own file system state, as the write boundary is; a worker that copies another attempt's content files into its dir and writes a fresh `result.json` is not caught, which was true of the echoes as well. Runs prepared by an earlier bungo carry no recorded dir and are checked by their packet digest and echoes only.

### D-19: an earlier round's left-out list is history, not an order for the next writer (released in 0.7.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-19, RM-55, lesson LL-7). In a real run, round 1 left seven gaps out with the fill module off; the person reacted, and three files that explain several of them (install steps, key generation, a teaser for what comes next) were attached. Until round 2 was written, `bungo next` and `bungo story show` still printed round 1's `LEFT OUT` block, "The writer was told to leave them out of every variant", as if it held for the next round. It did not: round 2's brief checked the material again, its writer used the new files, and it left out only one gap. An agent reading `next` could still have told the person, or a writer, to keep those seven out.

- `draft.left_out` of `next` and `story show` is the current list: the latest round's while that round waits for the person (`feel`), at the cap (`cap`) or as accepted (`accepted`). Once the person has reacted and a new round is next (`next: "draft"`), it is null.
- The old list is then `draft.previous_left_out`: the same fields, plus `material_added_since` (the names of the story's material attached after that round was recorded). The text says it as history ("History: round N left out K gap(s), given the material it had then. Not an instruction for the next round"), lists the gaps without the `✗` of the `LEFT OUT` block, and names the material attached since, or says that none was and how to add some.
- Once a later round exists, only its list is shown; an earlier round's is not repeated. `round --json` and the `draft` record keep `left_out` as a fact of their round.
- The next round's brief is told, when it gets the previous round's material check, that the check is history: look every claim up again in the material as it is now, and carry no gap over only because that round had it. The writer's gaps always come from its own round's brief; a test keeps an earlier round's gap out of the next writer's prompt.

Limits of D-19: "attached since" compares each file's `added_at` with the round's `recorded_at`; a file removed since is not named here (`story show` lists removals). Whether the new material explains a gap is for the next brief to find, not for `next` to say.

### D-20: effect-tagged technique principles, suggested for the effect a goal names, picked by the person (released in 0.7.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-20, RM-56 to RM-61). The owner wants principles that help when a piece should have a certain effect, because their own preference may not suit that effect: 「我可能有偏好 可是效果可能不適合 要吸引人需要技巧 這時候原則可以組合上來建議」. The order should come from what the person decided before, not from a table: 「自動的原則 應該也要從過去使用者給的 回饋中總結 而不是自己隨機選」. The seed is Tuan Le, "A Masterclass On The Cognitive Biases Behind Creating Cult-like Fans", X Article, 2026-12-02 (https://x.com/tuanle/status/2128215753988165962), read together with a fact-checked reading of it.

- A technique principle is a skill on the `principles` axis, locked like every skill. Its entry file has a `technique:` block in its front matter: `title`, `effects`, `fits`, `not_for`, `evidence`, `source`, and optionally `requires` and `clashes` (`src/core/technique.ts` reads it). A rules layer offers techniques with `"techniques": [<skill id>, ...]`. Being offered composes nothing into any step.
- bungo knows no effect and no technique. An effect is a name the offered techniques carry. The eight seeded techniques and their five effects (`click`, `hold`, `trust`, `remember`, `join`) live in `tests/fixtures/sample-project`, one per bias of the article, each with the article's own words as its source text.
- `bungo goal --effect <name>` records the effects on the goal. At a terminal the person gives it on their own command line; no question is added. An unknown name is refused before anything is recorded (`effect_unknown`). Effects left out keep the story's earlier ones.
- `bungo technique list` and `bungo technique suggest` read only. The suggestion is written for someone who has not seen the record: the summary first (which fit, in what order and why), that nothing is applied until the person picks, then each technique with when it fits, when it does not, what it needs from the material, its evidence and source, why it stands where it stands, and its conflicts. A conflict is a `clashes` phrase found in the person's own goal or confirmed feedback, quoted where it was found, or their own earlier set-aside: it is shown and the technique stays offered. A technique whose `requires` a story with no material cannot meet is withheld with the reason, because a title built on it would promise what the piece cannot deliver. A technique not locked, or changed since the lock, is withheld.
- `bungo technique pick` records a `technique-choice` from the person's words, relayed or typed, each technique named by its title as shown (D-14); what is not named is not chosen (D-13). Only the latest choice counts; `--pick-none` clears it.
- Only a pick changes a round, and only its write and review steps: they compose the picked skills through an invocation layer, and their prompts say to use a technique only where the material holds what it needs and never to make a title or an opening promise what the piece does not deliver. The reviewer says where a variant does. The brief, fill and re-check steps never see a technique. The `draft` record carries `techniques`.
- The order comes from the person's own decisions in stories of the same brand: picked again after a round used it, or accepted, moves up; set aside moves it down; ties keep the layers' order. With no such decision the order is the layers' order and the output says so. What the person said in `feel` after a round that used a technique is quoted beside it and not scored.
- The seeded skills and the suggestion text follow the Claude Fable 5.2 prompting guide (https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2): key point first for a reader without context, plain full sentences, no unscoped "never", the steps that need no approval named, ownership stated, and an ordinary obstacle (no history, a conflict) worked through rather than treated as a stop.

Limits of D-20: a clash is found only when a declared phrase is in the person's words, so the agent is told to read `not_for` against the goal too. Whether the material really shows what `requires` names is not checked by the host; the writer and the reviewer are told. Effects cannot be cleared from a goal except by naming others. History counts within one brand only.

### D-21: reading comprehension: an agent reads the sources, another checks the reading, bungo lists what to read further and check, the person says what they think, before anything is written (accepted design, not built)

**Status: accepted by the owner on 2026-12-03, as a design. Nothing of it is built.** No code, help text, skill, test or version changed with it. The rule changes it needs are listed under "Proposed rule changes" and are not in `AGENTS.md` yet; they go in with the code that carries them. The owner answered every open question of the proposal the same day; their answers are bound below ("The owner's answers") and are not open again.

The owner's request, 2026-12-03: 「我想幫 bungo 做一個功能 叫做閱讀理解 在寫我們的腳本之前 我們很常需要 先理解素材 我才能提供觀點」. Before a script is written, the material has to be understood, so that the person can give a viewpoint on it. The example the owner named is an X Article, "Your Ambition is your Agent's Bottleneck." by Addy Osmani (<https://x.com/addyosmani/status/2128026328871952420>), worked through at the end of this section.

What bungo has today does not cover it. The brief (D-8) asks who reads the piece and whether the material explains what the piece will lean on: it is about the reader, it is remade every round, and nobody answers it. The fill step (D-9) fetches passages for gaps. `feel` (D-6) takes the person's words about a round that is already written; its `material_reading` field is the closest thing, and it only exists after a draft. Nothing reads the source as an argument (what it claims, on what evidence, whose idea each part is, what it leaves out), nothing says what to read next or which fact to check, and nothing asks the person what they think of it before the first line is written.

#### Three standing principles

With their answers the owner gave three principles that hold for the whole feature. In the owner's words:

1. 「核心是幫助使用者理解素材」: the core purpose is to help the person understand the material. The reading is for the person's understanding, not a summary to publish; `read show` is ordered for that (what the text lost first, then the thesis, the claims with their findings, what to read further and check, then the questions).
2. 「bungo 應該引導延伸閱讀 跟你剛講的事實確認」: bungo guides further reading and fact checks. From the reading it lists where an idea comes from (a cited name such as Astro Teller in the example), what the text lost (a table, an image), what it links to, and which figures stand without evidence; a worker the project routes fetches them, and what it brings back joins the same reading (see "Further reading and fact checks").
3. 「自動的原則 應該也要從過去使用者給的 回饋中總結 而不是自己隨機選 所有的功能都是要逐漸跟使用者對齊」: whatever bungo chooses on its own is summarized from what the person has said before (reactions, picks, goals, viewpoints), never chosen arbitrarily, and every feature aligns with the person step by step. In D-21 that governs three things: the goal derived from a viewpoint, the proposals for the house voice and principles, and the order in which leads are followed. Each of them cites the person's own recorded words for every part, and the host looks those words up. Where nothing the person said bears on a part, bungo says so and asks; it does not fill the part in.

The reading itself is not such a choice. It is a reading of the source, and it is kept blind to the goal, the voice and the person's past feedback on purpose, so that it finds what the source says and not what the person is expected to want (principle 1 outranks a reading tuned to the person).

#### Where it sits

**A story-level step before the draft loop, in an optional module.** The module is `reading`, off unless a rules layer switches it on, for the project, a genre or one story, like `research`, `outline`, `fact_check` and `fill`. It is never a precondition of `draft` (rule 3), and nothing in it waits for the person (rule 18 holds the brief to the same line).

**It belongs to no stage.** Like the extractor of `feel` (D-6), its roles run in a scope of their own, `reading`. It is not a stage of the staged path, because it is about the source, not about a piece at a stage, and a source read once serves the outline, the copy and the script alike.

**Existing roles, one new scope.** The reading, the following of leads and a re-read are done by `researcher`; the review of the reading and the check of what a lead brought back by `reviewer`; the goal proposal by `recommender`, all in the scope `reading`. No role noun is added to the closed list. Routing keys: `reading.<role>`, then `<role>`. As with `outline.*` and `script.*`, the `reading.*` routes do not inherit `copy.*`. bungo names no model (rule 9); the reading runs as every worker does, in an isolated run dir through hc. Without a route nothing is dispatched (`no_route`); for the goal proposal, without a route the person is asked for the goal as today.

**The order on the draft path.**

```text
[goal] → read → read-review → [follow → lead-check] → [re-read → read-review]… → (person: view → [goal proposal → person: goal]) → draft: brief → [fill → recheck] → [research] → [outline] → write → [fact-check] → review → feel → …
```

`read run` runs everything up to the person in the foreground and unattended: the reading, its review, the following of leads when the project has set its caps, and the automatic re-reads up to the project's cap. `bungo next` proposes, when the module is on and no round exists yet: `read run`, then `read view` once the latest revision is reviewed, then `goal` if the piece has none of its own (with the derived proposal when one is held), then `draft`. When the module is on and `draft` finds no reading held for the current sources, it runs `read run` as its first steps, as any module adds its step to a round, and goes on without a viewpoint. It prints `viewpoint: none on record; the round is written from the reading alone` and names `bungo read view`. It does not wait (owner answer 2).

**The order on the staged path.** `topic` (module `research`) → `read run` → (person: view) → `outline` → `copy` → `script` → `social`. No stage and no gate is added, and in the first version the outline does not wait for a viewpoint (owner answer 3). `next` lists the reading before the outline stage when the module is on, as information.

**Relation to what exists.**

| Existing                 | How the reading relates                                                                                                                                                                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| goal (`bungo goal`, D-1) | The goal is still the person's answers. After a viewpoint, bungo derives a goal **proposal** from it and from the person's past feedback; it becomes the goal only when the person confirms it, typed or relayed (owner answer 5). Nothing derived is the goal by default.                   |
| material (D-5)           | A source is material with provenance. One store, one digest scheme; the brief, the fill step and the writer already read material.                                                                                                                                                           |
| brief (D-8)              | Still made every round. It is given the checked reading and the viewpoint as inputs. The reader card starts from the goal and the viewpoint. The material check still cites its own passages and the host still looks them up.                                                               |
| fill (D-9)               | Unchanged. The reading's leads are followed by the reading's own `follow` step before the first round; what the piece still needs becomes a gap of the brief, which the fill step may fetch in the round. Both steps fetch with the same contract and the same host lookup.                  |
| research (module)        | Unchanged. Research looks for what a topic needs; reading reads what is attached and what its leads bring back.                                                                                                                                                                              |
| outline (module)         | The outline writer is given what the copy writer is given (below).                                                                                                                                                                                                                           |
| `feel` (D-6)             | Separate. `feel` is about a round; a viewpoint is about the source and comes before any round. A later reaction outranks an earlier viewpoint where they differ: the packet orders them reaction, viewpoint, reading.                                                                        |
| voice log, compounding   | A viewpoint is appended to the voice log as the person's words, like a reaction. Viewpoints from enough stories that point the same way make bungo draft a proposal for the house voice and principles; it is integrated only when the person confirms it, between pieces (owner answer 13). |

#### Sources

**A source is material with a `source` block.** It is attached with the existing command and new flags:

```text
bungo story add-material --story <id> <file> --url <address> --author "<name>" --retrieved <YYYY-MM-DD>
    [--title "<title>"] [--published <date as the source gives it>] [--credit "<credit line>"] [--source-note "<what the text lost>"] [--kind <word>] [--lead <lead id>]
```

The host copies and hashes the file as it does any material and adds to its entry:

```json
"source": {
  "url": "https://…",
  "title": "…",
  "author": "…",
  "published": "…",
  "retrieved_on": "2026-12-03",
  "credit": "<the line given, or author — title — url>",
  "note": "<what the person's agent says the text lost>",
  "attached_by": "add-material | follow",
  "lead": "<lead id, when it answers one>"
}
```

- `--url`, `--author` and `--retrieved` are required together (`source_incomplete`, exit 2). One file per command when `--url` is given (`source_one_file`, exit 2): provenance belongs to one file.
- The file must be UTF-8 text (`source_not_text`, exit 2). A PDF, a video or an image is attached as text the person's agent extracted (a transcript, the text of a PDF, a table typed from an image, with `--source-note` saying so), and the original may be attached beside it with another kind. D-6 already reads material as UTF-8 only.
- `kind` stays a free word told to the agents: `x-article`, `x-thread`, `essay`, `pdf-text`, `transcript`. The code never tests it (rule 14). What a kind tends to lose in extraction is for the reading skill to say.
- `--lead <id>` says the file answers an open lead of the story's reading (see "Further reading and fact checks"); an id that is not an open lead is refused (`lead_unknown`, exit 2). It is how the person's agent attaches by hand what a worker could not reach.
- `fetched` stays bungo's own kind and is refused here, as now.
- `story show` lists every source with its provenance and credit line; `--json` carries the `source` block.

**Who fetches.** Never the host: it opens no connection (D-9), and that does not change. Not the reading, the review, the lead check or a re-read: they run with `network: false` and read only the host's copies, so every reviewer checks the same bytes the reader had. The first sources are attached by the agent the person talks to, as material (rule 4 is not involved). What the reading leads to is fetched by the `follow` step, a worker with `network: true` like the fill step, or attached by hand by the person's agent with `--lead`.

**Several sources per story.** One reading covers all of a story's sources and marks the relations between them (owner answer 4). Every claim names the file it is from; `relations` says where two sources meet or differ, with a quote from each.

**Credit flows by data, not by wording.** The writer's packet carries a `credits` list: each source's credit line from its provenance, and every person the reading says a claim is `cited` from, with the source that cites them and, when a lead found it, the original. How credit appears in the copy, and how long a quote may be, is a principle skill's to say (rule 19); bungo holds no quote limit and no credit format. `accept` writes `accepted/sources.json` beside `accepted/copy.md`: the provenance of every source the round was written from.

**Keeping the text.** Sources are kept with the story's evidence, because every quote is looked up in them (owner answer 8). Third-party originals stay local to the project: they are not committed to a public repository, and `story add-material --url` prints a one-line reminder that third-party text lands in the project's evidence. This repository's own `examples/` and fixtures hold no third-party source text.

#### What the reading is given

The host's copies of the sources with their provenance, the story's topic, the project's language when setup has one, and the skills composed for the scope `reading` (below). On a re-read, also the previous revision's checked reading, its held findings and what the leads brought back. Not the goal, not the voice, not the style, not the person's past feedback: the reading is about the source, not about the piece, and a reading made for one reader tends to find only what that reader wants. Claims and questions are written in the project's language; quotes stay in the source's language and characters.

#### What it produces

**The reading** (`reading.json`, schema `bungo-reading/v1`), written by `reading.researcher` in its candidate dir. Bounds are of the file format, like the brief's: at most 16 claims, 4 quotes per claim, each quote at most 600 characters and at least 6.

| Field                  | Required             | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sources`              | yes                  | Every source read: `file` (the material file), `role` (`primary`, `linked` or `context`, the reader's call), `language`.                                                                                                                                                                                                                                                                                                                                           |
| `thesis`               | yes                  | One sentence: what the source argues as a whole, with `quotes`.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `claims`               | yes, at least one    | Each: `id`, `text` (one sentence in the project's language; what the person is shown and picks by), `file`, `evidence` (quotes, each with a free `kind` word such as argument, example, data, anecdote, analogy, citation), `strength` (`asserted`, `argued` or `evidenced`), `origin` (`author`, `cited` with `cited_name`, or `common`), and optionally `verify`: what would confirm it, when the claim rests on a figure or a fact the source does not support. |
| `definitions`          | no                   | Terms the source uses and what it means by them, each with a quote.                                                                                                                                                                                                                                                                                                                                                                                                |
| `caveats`              | no                   | Limits of the argument. `by: "source"` (the source's own concession, quoted) or `by: "reader"` (a weak point the reader sees, labelled as the reader's, optionally with `verify`).                                                                                                                                                                                                                                                                                 |
| `not_said`             | yes, may be empty    | What a reader might take the source to say and it does not: no data for a figure, a step it does not name, a mapping it leaves out. Each with `why_it_matters`. Nothing here is filled in by the reading.                                                                                                                                                                                                                                                          |
| `open_questions`       | no                   | Questions the source raises and does not answer.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `relations`            | when several sources | Where two sources meet or differ, with a quote from each.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `links_out`            | no                   | Addresses in the source text that the argument leans on, with why. The address must be in the source text.                                                                                                                                                                                                                                                                                                                                                         |
| `source_quality`       | yes, may be empty    | What the text visibly lost: each with the `file` and an `anchor`, the words just before the loss (a sentence that announces a table, a list or an image that is not there).                                                                                                                                                                                                                                                                                        |
| `angles`               | no                   | Ways a piece could take the source, each written as a question and tied to claims (`about`). An angle that is not a question is rejected. They are not hooks or titles, and no field or list in the code names kinds of angle (rule 5).                                                                                                                                                                                                                            |
| `questions_for_person` | yes, at least one    | Short questions that ask for the person's stance, each tied to claims (`about`). The persona composed for the scope applies to their wording (D-7).                                                                                                                                                                                                                                                                                                                |
| `responses`            | on a re-read         | One per held finding and per checked lead of the previous revision: `fixed` (naming the items changed) or `kept` (with a reason and a quote from a source). See "The automatic re-read".                                                                                                                                                                                                                                                                           |

Whether something is new or already known is carried by `origin` and `strength`: what the author brings, what they cite from someone else, and what is common ground. That was chosen over a free "new or known" label because it can be checked in part (a `cited_name` must be in the source text) and because it is what credit needs.

**The host's check** (`bungo-reading-checked/v1`). The host looks every quote up in its own copy of the file it is said to come from, compared without whitespace, and keeps the source's own characters (rule 16), as for a brief (D-8) and a fill (D-9). It also looks up every `cited_name`, every `links_out` address and every `source_quality` anchor. A claim with no quote found is moved to `rejected` with the reason and shown as rejected; a definition, a source caveat or a relation whose quote is not found is dropped and listed. A `reader` caveat needs no quote and stays labelled as the reader's. Rejected with the whole attempt (not a result): a missing required field, a claim with no `file` or with a file that is not a source of the story, two claims with the same `text` (they could not be picked apart, D-14), an angle or a question that is not a question, and on a re-read a held finding or checked lead left without a response. Every later step is handed the checked copy, never the agent's file. Each checked reading is a **revision** of the story's one reading: revision 1 is the first read, and each re-read adds one.

**The review of the reading** (`reading-review.json`, `bungo-reading-review/v1`), written by `reading.reviewer` in its own run, given the sources and the checked revision and naming its digest. It is the writer≠reviewer rule of rule 3 applied to reading, and it holds for every revision. It reports findings, each tied to an item by id (`c3`, `thesis`, `not_said[1]`, …) or to `none` for something missing:

| Kind               | What it says                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------- |
| `misread`          | The source says something else. Quotes what it says.                                            |
| `overclaim`        | The reading states it more strongly, more generally or more certainly than the source.          |
| `missing`          | A claim, a caveat or a turn of the argument the reading left out. Quotes it.                    |
| `counter_evidence` | Something in the source, or a known objection, that cuts against a claim and was not listed.    |
| `out_of_context`   | A quote that is real and reads differently in its place.                                        |
| `origin`           | A claim marked as the author's that the source credits to someone else, or the other way round. |
| `source_quality`   | A loss in the text the reading did not note.                                                    |

A finding that says what the source says must quote it, and the host looks the quote up; one it cannot find is rejected and shown as rejected. On a re-read the reviewer is also given the previous findings and the reader's responses and says, per response, `settled` or `not_settled` with a note. The review gives notes and no verdict, as for drafts (D-5): it never keeps the reading from the person and never stands in for them. `read show` prints each finding under the item it is about.

**Not the person's words.** The reading, its review, the leads and the lead check are agents' work, labelled so wherever they are shown or handed on, never recorded as the person's (rule 4), like the reader card (D-8).

#### Further reading and fact checks

Owner answer 7: bungo guides further reading and fact checks; the person's side fetches; bungo itself still opens no connection.

**Who lists: the host, from the checked reading.** After each review, the host builds the story's **leads** from fields that were checked, so nothing on the list is an agent's say-so about a source it did not quote:

| Lead kind         | Built from                                                                                                            | What following it brings back                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `further_reading` | a `links_out` address whose url is not already a source of the story                                                  | the linked text, saved whole, to be read as a source of the next revision                     |
| `origin`          | a claim with `origin: cited` and its `cited_name`; an `origin` finding                                                | the cited person's own words, where they said it first, with its address                      |
| `recover`         | a `source_quality` note, a material's `--source-note`, a `source_quality` finding                                     | the lost table, list or image as text, from the original page or another copy                 |
| `fact_check`      | a claim's or a reader caveat's `verify`; a `counter_evidence` finding that names an objection from outside the source | a passage that supports or contradicts the figure or fact, or a statement that none was found |

The four kinds are kinds of following up a reading, not kinds of copy (rule 5). A lead names the item it comes from, what to get, and where to start (the address, the cited name, the anchor). Leads are numbered `L1`, `L2`, … in the order they are followed, which is not a choice of bungo's own (principle 3): leads tied to a claim the person took a stance on come first, in the order of their stances, then the rest in the order of the reading. Before any viewpoint that is the reading's order.

**Who fetches: a worker, the `follow` step; or the person's agent by hand.** The `follow` step runs as `reading.researcher` with `network: true`, started with the same flags as the fill step (rule 15). It is chosen over leaving all fetching to the person's agent for the reason D-9 gave: 「bungo 自己派 agent 補素材、寫完，人只讀感」. A list handed from one agent to another was the bottleneck D-9 removed, and a reading that says "the table is missing" and stops would leave the person to go and get it. The person's agent keeps a path of its own, `story add-material --lead <id>`, for what a worker cannot reach: a page behind the person's login, an image only a person or their agent can transcribe, a source the person already has. Both paths end in the same reading the same way.

The `follow` contract is the fill contract (D-9) with leads in place of gaps: for each lead it was given, passages from the original, each with the source's address, title, where in it the words are, the day, and a saved copy (`source-1.txt` … `source-24.txt`); or `unfilled` with `not_found`, `no_access`, `no_transcript`, `editorial` or `other` and a note on what was tried. It never writes a claim, a passage of its own or a verdict on what it found. For a `further_reading` lead it saves the linked text whole.

**How what comes back joins the same reading.** The host checks every passage against the saved copy it is said to come from (rule 16), keeps the saved copy's own characters, and then:

- the saved copy of a `further_reading` lead is attached as a source of the story, with a `source` block that says `attached_by: "follow"`, the lead, the address and the day; the next revision reads it as a `linked` source;
- the passages of the other kinds are written into one material file of the kind `fetched` (`fetched-reading-r<revision>.md`) with the `fetched` provenance block of D-9 naming the follow run and the leads;
- each lead is marked `fetched`, `unfilled` with its reason, or with the host's own `rejected` (every passage rejected), `not_attempted` (past `max_leads`) or `no_result`.

A file attached by hand with `--lead` marks its lead `attached` and is a source like any other.

**Who checks it: the reviewer's role, never the role that fetched.** A `lead-check` step runs as `reading.reviewer` in its own run, given the item each lead came from, the fetched material and the host's check of the fetch (never the follow agent's file). For each `origin`, `recover` and `fact_check` lead with a held passage it says `confirms`, `contradicts`, `qualifies` or `does_not_bear`, with the exact words it rests on, which the host looks up in its copy of the fetched file or the attached source. A quote not found is rejected. A `further_reading` source is not judged here; it is read by the next revision and that revision is reviewed. So writer≠reviewer holds on the extended reading: the researcher's role reads and fetches, the reviewer's role checks both, and every quote either of them leans on is looked up by the host.

**Shown, never a gate.** `read show` prints the leads after the claims, each under the item it came from: what it asked for, its state, what came back with address, place and day, the lead check's verdict, and for an open or unfilled lead the `story add-material --lead` form the person's agent can use. It says, as D-9 does: "bungo found each passage in the copy of the source the agent saved, and did not open the sources itself". `next` prints one line, `leads: n (fetched a, unfilled b, open c)`. Nothing waits on a lead: a lead that stays open goes to the brief as a gap where the piece needs it, and the writer explains a thing from what it was given or leaves it out (rule 18).

**Caps.** From the project's rules layers, in the block `reading_loop` (rule 13): `max_leads` (how many leads one follow is given; the rest stay `not_attempted`) and `max_fetch_attempts` (how many follow and lead-check attempts one reading may use across its revisions; rejected attempts count, a run that never started does not). Without both, leads are listed and nothing is fetched, and `read show` and `read run --dry-run` say so. bungo has no number of its own.

#### The automatic re-read

Owner answer 12: v1 includes an automatic re-read from the reviewer's findings, capped by the project, and the person is not waited for.

**When it fires.** After a review of the latest revision (and its lead check, when there is one), `read run` writes another revision when at least one of these holds and the project's cap allows it:

- the review holds a finding that was not rejected (a finding whose quote was not found does not count);
- the lead check holds a verdict other than `does_not_bear`;
- a source was attached by `follow` or by hand with `--lead` since the latest revision.

There is no score and no threshold: any held finding is a reason, because every kind of finding says the reading is wrong or incomplete somewhere.

**The cap.** `reading_loop.max_rereads` in the project's rules layers: how many re-reads one reading may have, counted across `read run` and `draft`. Without it no automatic re-read is dispatched (the `review_loop` pattern): the findings travel with the reading to the person and the writer, and `read show` and `next` say `re-read: no cap set (reading_loop.max_rereads)`. At the cap the same happens and they say `re-read: cap reached (n of n)`. Raising the cap, then `read run`, is how a person asks for more. Running the command again never resets what was used. `read run` may be called with the module off (owner answer 11), and then it runs the same loop with the same caps.

**What is reused and what is handed on.** The sources and their digests are reused; nothing already held is made again. The re-read (`reading.researcher`, no network) is given the sources (new ones included), the previous checked revision, the held findings with their quotes, and the checked lead results. It is told to keep a claim's `text` exactly as it was where no finding or lead touches the claim, so that the person's stances on it carry over (D-14), and to answer every held finding and every checked lead in `responses`: `fixed`, naming what changed, or `kept`, with a reason and a quote from a source that the host looks up. A response that is missing rejects the attempt. Each revision is reviewed again by `reading.reviewer` in its own run, which says per response `settled` or `not_settled`; the loop goes on until a review holds nothing new or the cap is reached.

**What it never does.** It never waits for the person: `read view` is refused while a revision's review is not in (`reading_unreviewed`), and a person who wants to answer sooner reads what is held. It never drops a finding silently: a finding the last revision did not settle is shown under its item.

**`--dry-run` and `next`.** `read run --dry-run` lists the steps with their routes and how each agent would be started (`follow` with its network switch), and the caps as they stand: `follow: up to 4 leads, 2 attempts (reading_loop)` or `follow: no caps; leads listed only`, `re-read: up to 1 (reading_loop.max_rereads)` or `re-read: none, no cap`. It starts nothing. `next` names `read run` while a re-read is due within the cap, and `read view` once the latest revision is reviewed and nothing more is due.

#### The person's viewpoint

The agent the person talks to reads the reading back item by item with the findings and the leads under each, asks the questions, and relays what the person says. No terminal is needed (D-13); typing at a terminal works too.

```text
bungo read view --story <id> --relayed-from "<where>" --verbatim "<their reply, exactly>"
    [--stance-text "<claim text>=<agree|disagree|extend|unsure|misread>[: <a short summary, the agent's>]"]...
    [--angle-text "<angle text>"]...
bungo read view --story <id> --relayed-from "<where>" --verbatim "<their reply, exactly>" --no-stances
```

- **The reply is the take.** `--verbatim` (or `--verbatim-file`) holds what the person said, exactly; it is stored as given with the relayed source and its digest (D-10). It is the part of the viewpoint that is the person's words, and it is what later steps quote when they quote the person.
- **A stance is a pick bound to content** (D-14). The claim is named by its `text` as shown; it must match exactly one claim of the latest reviewed revision after whitespace is normalized (`pick_mismatch`, `pick_ambiguous`, `pick_needs_text`). A claim not named gets no stance. Nothing is kept by default.
- **A stance word is one of five**, a closed list like the feedback fields (D-6): `agree`, `disagree`, `extend` (agrees and goes further), `unsure`, and `misread` (the person says the reading misstates the source; owner answer 9). The list is kinds of things a person says about a claim, not kinds of copy. Another word is refused (`stance_unknown`, exit 2).
- **The words after a stance may be a summary** (owner answer 10). After the stance, optional words say what the person meant about this claim. They may be the relaying agent's short summary; they are not looked up in the reply. They are stored as the stance's `note` with `by: "relaying agent"` and are labelled wherever they are shown or handed on: `summary by the relaying agent, not the person's words`, followed by the take. They are never `fromPerson`, never enter the voice log, and are never quoted as the person's in a goal proposal or a house-rules proposal; where a note and the take differ, the take wins, and the writer and the copy reviewer are told so. A note is at most 400 characters, a bound of the format (`stance_note_too_long`, exit 2). The stance word is the person's pick, relayed like any pick; the summary only labels it. At a terminal the person types their own words for a stance, and the note is stored with `by: "person"`.
- **An angle is picked by content** the same way; an angle not picked never reaches the writer.
- **Refused as everywhere** (D-10, D-13): a relay without words or a place, a shell that belongs to a run (`host_only`), neither a stance nor `--no-stances` (`decision_required`), `--no-stances` beside `--stance-text` (`invalid_selection`), `--dry-run` (D-12), and a viewpoint while the latest revision's review is not in (`reading_unreviewed`, exit 3), so the person is always shown the review's findings with the reading.
- **At a terminal**: each claim with its findings and leads, `[a] agree · [d] disagree · [e] extend · [u] unsure · [m] misread · [s] skip`, then "In your words, why? (Enter to skip)", then the free take, then one confirmation, `[y] record · [n] cancel` (D-5's terminal experience).

**The record.** A `viewpoint` ledger record, written by the host only (rule 2):

```json
{
  "kind": "viewpoint",
  "story": "<id>",
  "reading": { "revision": 2, "run_id": "…", "checked_sha256": "…", "review_sha256": "…" },
  "sources": [{ "file": "…", "sha256": "…" }],
  "take": "<the reply, exactly>",
  "stances": [
    {
      "claim_id": "c3",
      "text": "<claim text, byte for byte as shown>",
      "matched_by": "content",
      "stance": "agree",
      "note": { "text": "<a short summary>", "by": "relaying agent" }
    }
  ],
  "angles": [{ "text": "<angle text as shown>", "matched_by": "content" }],
  "source": {
    "kind": "relayed",
    "channel": "relay",
    "said_at": "<where>",
    "words_sha256": "<digest of the take>",
    "recorded_by": "bungo-host"
  },
  "recorded_at": "<ISO UTC>"
}
```

The record counts as the person's own wherever a typed one does (`fromPerson`): the take, the stance words and the picked angles. The notes inside it carry their own `by`, and a note by the relaying agent is not the person's. A new `read view` adds a record; the latest one is the viewpoint. The host appends the take and the stances (claim text and stance word, without the notes) to the project's voice log as an entry of the kind `viewpoint`, as it appends a reaction (D-5); what follows from that is under "Viewpoints and the house voice and principles".

After recording, `read view` runs, in the foreground and unattended, the goal proposal when it is due, and the drafting of a house-rules proposal when that is due (both below). The viewpoint is on record first; neither step can undo it or hold it up (D-6's order: words first).

#### A goal derived from the viewpoint

Owner answer 5 overturns the proposal's "the viewpoint does not feed the goal". What a person thinks of a source often decides what the reader should take away, so bungo derives a goal from the viewpoint, under principle 3, and the person confirms it.

**When.** After a viewpoint is recorded on a story that has no goal of its own (the project's default goal does not count: it does not know this source), or whose goal is older than the viewpoint, in which case the proposal is offered beside the goal and replaces it only when the person confirms it. A story whose own goal is newer than its viewpoint gets no proposal.

**What it is derived from.** The latest viewpoint (the take, the stances, the picked angles) and the person's past feedback: every record that is `fromPerson` in the project, that is, goals of other stories and the default goal, reactions and confirmed feedback entries, voice-log entries, setup picks, and earlier viewpoints. The host hands them over with a ref each, as it hands words to the voice-log task (D-3). Nothing else: no agent's reading, no stance note, no replay nobody confirmed, no reader card.

**No past feedback.** When the project holds no record of the person's beyond this viewpoint, no proposal is dispatched. `read view` and `next` say `goal: no earlier feedback on record to derive a goal from; ask the person` and name the relayed `bungo goal` with the three answers, and the `read` procedure tells the agent to read the viewpoint back when it asks. bungo does not invent a goal from the source.

**Who proposes.** `reading.recommender` (then `recommender`), in its own run, with no network. Without a route nothing is dispatched and the person is asked as above. It writes `goal-proposal.json` (`bungo-goal-proposal/v1`): for each of the three answers (`audience`, `desired-action`, `takeaway`) either a proposed `text` with `rests_on`, a list of refs each with the exact words of that record it rests on, or `ask` with one short question when nothing the person said bears on it. The host looks every quoted span up in the record it names, ignoring whitespace (rule 16); a span not found is rejected, and an answer left with no span found becomes `ask`. Every proposed answer has to rest on the viewpoint or on at least one past record, and the proposal as a whole has to rest on the viewpoint at least once, or the attempt is rejected: a goal derived from nothing the person said is exactly what principle 3 forbids. There is no separate review: as with the extractor (D-6), the checks are the host's span lookup and the person going through every answer.

**The proposal record.** A `goal_proposal` ledger record written by the host: the story, the viewpoint it was derived from (ledger id and take digest), the run and the checked candidate's digest, and per answer the proposed text and its checked `rests_on`, or the question. It has no person source and is never `fromPerson`. A newer viewpoint makes it stale; the next `read view` makes another.

**Confirming.** The goal is recorded only from the person's own words, typed or relayed (rule 4, D-13), and only what they name is kept:

```text
bungo goal --story <id> --relayed-from "<where>" --keep-text "<answer as shown>"... [--audience "<their words>"] [--desired-action "<their words>"] [--takeaway "<their words>"] --verbatim "<their reply>"
```

- An answer's item text is `<key>: <proposed text>`, as `goal` prints it and as `--json` carries it; it is matched to the latest proposal exactly as D-14 matches (`pick_mismatch`, `pick_ambiguous`).
- An answer the person rewords, or gives instead, goes in its existing flag, in their words. Two ways of settling one answer are refused (`invalid_pick`).
- An answer neither kept nor given is not taken from the proposal: nothing is kept by default. It falls back to what `bungo goal` does today (the project's default answer, listed in `kept_previous`) or, without one, the goal is refused (`goal_incomplete`).
- `--verbatim` (or `--verbatim-file` holding the reply as text) is required with `--keep-text`: it is the person's reply, stored as the goal's `confirmation`. Without `--keep-text`, `goal` is exactly as today, and `--verbatim` alone is still `goal_takes_answers`.
- At a terminal each proposed answer is shown with the person's own words it rests on, `[y] keep · [e] edit · [d] drop`; an edit is typed; a dropped answer is asked as today.

**The goal record.** The existing `goal` record, with a `PersonSource` as today and so `fromPerson`, plus `derived_from` (the proposal's ledger id and digest), `picked` (each kept answer's text byte for byte, `matched_by: "content"`), each answer's `from` (`proposal`, `person` or `default`), and `confirmation` (the reply). The source's digest covers the reply and the answers given in the person's words, as a JSON list of `[key, words]` pairs with the reply as `["reply", …]`. Only this record is the person's goal; the proposal never is.

**What `next` says.** With a proposal held: `goal: a proposal from the viewpoint is waiting for the person` and the `--keep-text` form, and `next --json` carries the items. With an `ask`: the question beside the answer. With no past feedback or no route: as above. `draft` never uses a proposal: it takes the piece's goal, else the project's default goal, as D-5 says, and prints `goal: a proposal from the viewpoint is not confirmed; the round uses <which goal>` when one is waiting.

#### Viewpoints and the house voice and principles

Owner answer 13 overturns the proposal's "viewpoints do not go to the voice log or principles". The owner's words: 「我要自動寫 但是要慎選提案整合的時機」: write automatically, and choose with care the moment a proposal is integrated.

**What is written automatically.** Two things, and neither is a rule of the project yet:

- every viewpoint, as an entry of the kind `viewpoint` in the voice log (the take and the stances; never the notes), by the host at `read view`;
- the text of a proposal for the house voice and principles, drafted by agents from the accumulated viewpoints, when one is due (below). The person does not draft it from nothing. That changes D-3, where bungo only said a voice update was due and the person wrote the new text; it is still the person who decides what of it is written.

**When a proposal is drafted.** The host counts the distinct stories with a `viewpoint` entry in the voice log since the last integration from viewpoints. When the count reaches the project's `compounding.viewpoint_stories_before_update`, `read view` drafts, unattended, through the machinery compounding already has: `setup assist principles` with the viewpoint entries as its points (routed `setup.writer`, then `writer`), then `setup assist principles-review` in its own run (`setup.reviewer`, then `reviewer`). Without the setting, bungo only reports the count (rule 13). Without a route, it says so and drafts nothing.

**What a proposed edit must hold.** Each edit adds to, replaces in or removes from a skill kept in the project: a principle skill, or the voice skill on the style axis. It states its `direction` in one line and rests on viewpoint entries from at least `viewpoint_stories_before_update` distinct stories, each cited with the exact words of that entry's take (or a stance word and its claim text). The host looks every quote up in the take it names and counts the distinct stories; an edit that rests on fewer, or on a quote not found, is rejected. A stance note cannot be cited: it is not in the voice log. The review says per edit whether the cited viewpoints really point the same way (`same` or `not_same`) and whether the edit says no more than they do (`says_no_more` or `overreaches`); an edit that is `not_same` or `overreaches` is not offered and is listed in `setup status` with the review's note. Sameness is never a string match (D-6): an agent proposes it, another checks it, and the person confirms it.

**When it is integrated: between pieces, never per piece.** "Across stories" means two or more stories, the way "came back" means two reactions in D-6, so a `viewpoint_stories_before_update` below 2 is refused as a config error (`compounding_per_piece`, exit 2): one story's viewpoint never changes the house rules. A drafted proposal is then **offered** only at a boundary between pieces: right after `bungo accept` of any story, and by `next` and `setup status` on a story that has no round yet. Inside a piece (rounds written and nothing accepted), `next` says only `house rules: an update from viewpoints across n stories is drafted; it is offered between pieces`. The reason is concrete: an edit to the voice or a principle skill changes what the next round is composed from (lock drift, a changed voice, D-3), and a person who is reacting to a draft is not asked, in the same breath, to change the rules that draft was written under. `bungo setup principles` can still be run at any time; the moment is when bungo offers it, not when the person may act.

This keeps D-3's pattern (an update only after the same direction comes back several times) and changes two things in it: the count is of stories with viewpoints, set by the project, not D-3's fixed three voice-log entries, and the new text arrives drafted.

**The person sees what would be integrated, and decides each edit.**

```text
bungo setup principles --relayed-from "<where>" [--keep-text "<the edit's text>"]... [--edit-text "<the edit's text>=<their wording>"]... --verbatim "<their reply>"
bungo setup principles --relayed-from "<where>" --no-entries --verbatim "<their reply>"
```

The edit's text is D-14's (`add to <skill>: <text>`, `replace in <skill>: <passage> -> <text>`, `remove from <skill>: <passage>`); the listing shows each edit with the person's own words it rests on, from the record. `--edit-text` is new for `setup principles`: the person's wording replaces the proposed text and is stored as theirs (`edited`); at a terminal it is `[y] keep · [e] edit · [d] drop`. Nothing is kept by default; an edit not named is dropped. The host writes what the person kept or reworded into the skill file, only where the quoted passage is found exactly once (D-5), and nothing else; then the person reviews the change and runs `bungo lock`. An edit to the voice skill makes the voice changed (D-3): it is confirmed again with `setup voice` and the voice check covers it. Agents never write `story-rules/` (rule 10): they wrote a candidate, and the host wrote what the person decided.

Answering the proposal, by keeping, rewording or dropping, ends that integration: the count of stories starts again from it. A direction the person dropped comes back only when that many more stories point that way.

**Why this is consistent with rule 4 and with aligning step by step.** The person's words are the take, recorded as given; the agents' part is a draft that cites them and is labelled as a proposal; the review checks the agents' claim of sameness; the person keeps, rewords or drops every edit; the host writes only that. Nothing an agent wrote is recorded as the person's, and nothing is kept by default. What is automatic is that bungo notices the person saying the same thing about sources across stories and puts it in front of them as a rule, which is what "gradually align with the person" asks. No new confirmation rule is needed: rule 4 gains `read view`, `--keep-text` on `goal` and `--edit-text` on `setup principles`, each with a relayed form (see "Proposed rule changes").

#### How later steps use it

| Step            | Given                                                                                                                                                                                                                          | Not given                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| brief           | the latest checked revision, its findings, the leads with what came back and the lead check, the viewpoint (take, stances with labelled notes), credits                                                                        |                                                                                                               |
| fill            | through the brief: gaps it lists from `not_said` and open or unfilled leads                                                                                                                                                    | the reading itself                                                                                            |
| outline, writer | checked claims with each finding attached to its item; definitions; caveats; `not_said`; leads with checked results; credits; the viewpoint: the take, the stances (notes labelled as the relaying agent's), the picked angles | rejected items; angles the person did not pick; `questions_for_person`; the review file; unchecked lead files |
| copy reviewer   | everything above, plus the review file and the sources                                                                                                                                                                         |                                                                                                               |
| fact check      | sources, fetched lead material and the checked reading, as material                                                                                                                                                            |                                                                                                               |
| goal proposal   | the viewpoint and the person's past feedback (above)                                                                                                                                                                           | the reading, the leads, any agent's text                                                                      |

**One rule added by the host to the writer, like `explain-or-leave-out` (D-8): `source-faithful`.** What the copy says a source says is one of the checked claims or a quote found in a source; a claim with a `misread` stance, a held `misread` or `overclaim` finding, or a lead check that `contradicts` it is not used as stated; a `fact_check` lead that stayed open or unfilled means the figure is not presented as fact; where the person disagrees, the piece does not present the claim as its own view. It is process, not taste: how to write a stance well is a principle skill's (rule 19).

**The copy reviewer gets a fourth part,** after principles, goal and reader (D-5, D-8): source and stance. For every variant, each sentence that attributes something to a source is `faithful`, `overclaims` or `not_in_source`, with the source quote it rests on, looked up by the host; one not found is reported as rejected. For every stance, `kept`, `contradicted` or `not_used`, judged against the take and not the note, with a note. Notes only: nothing passes or fails and the person sees every draft (rule 3).

**Staleness.** A reading is held for its inputs: the digests of the sources, the topic, the language and the locked digests of the composed skills. It is reused for the same inputs and made again from revision 1 when a source the person attached changes or is added; a source attached by `follow` or with `--lead` leads to a re-read instead (above). With the module on, `draft` does that itself. A viewpoint names the revision it was given on. When a newer revision exists, a stance whose claim text is still a claim of the new revision carries over and is marked `carried` (the same text is what the person agreed to, D-14); the others are `orphaned` and shown. `next`, `read show` and `draft` say `viewpoint given on an earlier revision: n of m stances carry over` and name `read view`. Nothing waits: the writer is given the carried stances and the take, marked as given on an earlier revision.

**Per story.** A reading is held per story; stories with the same sources do not share one (owner answer 14). Sharing needs a project-level store and is not part of this design.

#### Skills and layers

The reading roles are given the skills composed for the scope `reading` and the persona composed for every role (D-7), and nothing else: no style, no voice, no genre principles, because they write no copy. A layer composes reading skills under a key that mirrors a stage's shape:

```json
"reading": {
  "skills": { "principles": ["house/close-reading"] },
  "roles": { "reviewer": { "skills": { "principles": ["house/close-reading"] } } }
}
```

Layers compose it shared → brand → series → story as everywhere; a genre may add its own (`genres.<id>.reading`). bungo ships none (rule 19); the sample project would carry the examples.

**Skill inventory delta.** Examples for `tests/fixtures/sample-project`, not text in `src/`:

| Skill                    | Axis       | Composed for                                                         | Purpose                                                                                |
| ------------------------ | ---------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `house/close-reading`    | principles | `reading.researcher`, `reading.reviewer`                             | How to read an argument, what is worth following up, and how to check a reading.       |
| `house/credit-and-quote` | principles | `copy.writer`, `copy.reviewer`, by a genre that relays others' views | How sources and the people they cite are credited in copy, and how much may be quoted. |

Outline of `house/close-reading`: (1) what a reading is for: the person's understanding of the material, not a summary to publish; (2) thesis in one sentence; (3) claims apart from evidence, and the kinds of evidence; (4) origin: the author's, cited (name them), common ground, and why it matters for credit; (5) strength: asserted, argued, evidenced, and when to write `verify`; (6) steelman before weak points, and the source's own concessions first; (7) definitions as the source uses the words; (8) what the text does not say, without filling it in; (9) source kinds and what their text loses (an X Article through an API drops its images and tables; a thread drops order and replies; a PDF drops columns and footnotes; a transcript drops speakers and times); (10) following up: an origin is the cited person's own words, a lost table comes from the original, a figure needs its source; (11) angles as questions, never hooks; (12) questions for the person: one claim each, answerable with a stance; (13) reviewing a reading and judging a lead's result: misread, overclaim, missing, counter-evidence, out of context, origin; confirms, contradicts, qualifies; good and bad examples for each; (14) a re-read: answer every finding, keep claim texts where nothing touches them.

Outline of `house/credit-and-quote`: credit the source and the person it cites, not only the one who relayed it; where the credit line goes for the project's formats; quote or paraphrase, and the project's own limit on quote length; never put the person's stance in the source's mouth, or the source's claim in the person's.

Persona and style are not on the list: a persona already applies to how the questions are put (D-7), and style is about copy. The route axis gets nothing: what each reading step does is in its packet, which the code builds (rule 20).

The bundled CLI skill (`src/skill/`) gains a procedure `read` for the agent that drives bungo: attach sources with provenance, run the reading, read it back item by item with its findings and leads, attach by hand what a lead could not reach, ask the questions, relay the reply with the stances (the reply exact, a note only as a labelled summary), go through a goal proposal, and offer a house-rules proposal between pieces. The references `settings` (module, scope, route keys, layer key, `reading_loop`, `compounding.viewpoint_stories_before_update`), `json` (the schemas and `next --json`) and `worker` (one line each for `read`, `read-review`, `follow`, `lead-check`, `re-read` and `goal-proposal`) grow with it.

#### Settings

All of them are the project's, in its rules layers. bungo has none of its own (rules 9 and 13).

| Setting                                        | What it controls                                                         | Without it                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------ |
| `modules.reading`                              | whether `draft` runs `read run` and `next` proposes it                   | off; `read run` can still be called by hand            |
| `routing`: `reading.researcher`                | the reading, `follow` and re-reads                                       | `no_route`; nothing is dispatched                      |
| `routing`: `reading.reviewer`                  | the review of every revision and the lead check                          | `no_route`; nothing is dispatched                      |
| `routing`: `reading.recommender`               | the goal proposal                                                        | no proposal; the person is asked for the goal          |
| `reading_loop.max_leads`, `max_fetch_attempts` | how many leads one follow is given; follow and lead-check attempts       | leads are listed; nothing is fetched                   |
| `reading_loop.max_rereads`                     | automatic re-reads per reading                                           | no automatic re-read; findings travel with the reading |
| `compounding.viewpoint_stories_before_update`  | stories with viewpoints that make a house-rules proposal due (2 or more) | the count is reported; nothing is drafted              |
| `reading` (layer key), `genres.<id>.reading`   | skills for the reading roles                                             | none                                                   |

#### CLI surface

One new command with three actions, and flags on three existing commands.

| Command                                            | Why it exists                                                                                                                                                           |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bungo story add-material … --url … [--lead <id>]` | A source is material; only its provenance is new. `--lead` attaches what a lead asked for.                                                                              |
| `bungo read run --story <id> [--dry-run]`          | Runs the reading loop in the foreground, like `draft`: read, review, follow and lead check, re-reads up to the cap; picks up again; reuses what is held; prints it all. |
| `bungo read show --story <id>`                     | Prints the latest revision, its review, the leads, the questions, the viewpoint and any goal proposal from the record; reads only, like `round` (D-11).                 |
| `bungo read view --story <id> …`                   | Records the person's viewpoint, typed or relayed; then runs a due goal proposal and a due house-rules draft.                                                            |
| `bungo goal … --keep-text … --verbatim …`          | Confirms answers of a goal proposal by their text, with the person's reply.                                                                                             |
| `bungo setup principles … --edit-text …`           | Rewords an edit in the person's words; edits drafted from viewpoints are confirmed here.                                                                                |

Every form takes `--project` and `--json`, and only its own flags (D-12): `--dry-run` belongs to `read run` alone; on `read view` it is refused before anything is read. `read run --dry-run` lists the steps with their routes and how each agent would be started, and the caps as they stand, and starts nothing.

`read show --json` and `read run --json`:

```json
{
  "story": "<id>",
  "state": "none | reading | reviewed | rereading | viewed | stale",
  "revision": 2,
  "sources": [
    {
      "file": "…",
      "sha256": "…",
      "source": { "url": "…", "credit": "…", "attached_by": "add-material" }
    }
  ],
  "reading": {
    "schema": "bungo-reading-checked/v1",
    "claims": [{ "id": "c1", "text": "…", "evidence": [{ "quote": "…", "found": true }] }],
    "rejected": []
  },
  "review": {
    "findings": [
      {
        "item": "c3",
        "kind": "overclaim",
        "note": "…",
        "quotes": [{ "quote": "…", "found": true }],
        "settled": null
      }
    ],
    "rejected": []
  },
  "leads": [
    {
      "id": "L1",
      "kind": "origin",
      "from": "c4",
      "ask": "…",
      "state": "open | fetched | attached | unfilled | rejected | not_attempted | no_result",
      "reason": null,
      "passages": [{ "quote": "…", "url": "…", "where": "…", "retrieved_on": "…", "found": true }],
      "check": { "verdict": "confirms", "quote": "…", "found": true }
    }
  ],
  "caps": {
    "max_leads": 4,
    "max_fetch_attempts": 2,
    "max_rereads": 1,
    "fetch_attempts_used": 1,
    "rereads_used": 1
  },
  "items": [
    { "kind": "claim | angle", "id": "c1", "text": "<what --stance-text or --angle-text names>" }
  ],
  "questions": [{ "text": "…", "about": ["c1"] }],
  "viewpoint": null,
  "goal_proposal": null,
  "next": "read run | read view | goal | null"
}
```

`bungo next --json` gains a `reading` block: `{ "module": true, "state": "…", "revision": n, "rereads": { "used": n, "cap": n | null }, "leads": { "open": n, "fetched": n, "unfilled": n }, "goal": { "state": "none | proposed | confirmed | no_past_feedback | no_route" }, "house_rules": { "state": "counting | drafted | offered | none", "stories": n, "needed": n | null }, "next": "read run | read view | goal | null" }`. `draft.next` keeps its four values: the reading never stops a round. `story show` lists the sources and the reading's state.

New error codes:

| Code                    | Exit | Meaning                                                                                          |
| ----------------------- | ---- | ------------------------------------------------------------------------------------------------ |
| `source_incomplete`     | 2    | `--url` without `--author` or `--retrieved`, or one of them without `--url`.                     |
| `source_one_file`       | 2    | `--url` with more than one file.                                                                 |
| `source_not_text`       | 2    | A source file that is not UTF-8 text.                                                            |
| `lead_unknown`          | 2    | `--lead` with an id that is not an open lead of the story's reading.                             |
| `sources_missing`       | 3    | `read run` on a story with no material that has a `source` block. Names the `add-material` form. |
| `reading_missing`       | 3    | `read show` or `read view` with no reading held.                                                 |
| `reading_unreviewed`    | 3    | `read view` while the latest revision's review is not in.                                        |
| `stance_unknown`        | 2    | A stance word not in the list of five.                                                           |
| `stance_note_too_long`  | 2    | A stance note over the format's bound.                                                           |
| `compounding_per_piece` | 2    | `compounding.viewpoint_stories_before_update` below 2: one story would change the house rules.   |

Reused as they are: `no_route`, `route_not_filled`, `host_only`, `relay_needs_source`, `relay_needs_verbatim`, `decision_required`, `invalid_selection`, `invalid_pick`, `pick_mismatch`, `pick_ambiguous`, `pick_needs_text`, `goal_incomplete`, `goal_takes_answers`, `lock_drift`. `span_not_in_reply` of the proposal is dropped (owner answer 10). The help map lists `read` under "Material": `read  understand the sources first: an agent reads them, another checks the reading, bungo lists what to read further and check, the person says what they think`. The agent block names the procedure `read`.

**Rejected alternatives.**

- _The viewpoint as a `feel` on a round 0._ `feel` is bound to a round: directions, the round count, replay. A stance per claim, bound to the claim's text, is another shape, and a "round 0" would make "no round without a reaction" mean two things.
- _The viewpoint inside `goal`._ A goal is three answers about the reader; a stance is about the source. The goal is derived from the viewpoint as a proposal instead, and stays a record of its own.
- _A derived goal recorded as the goal until the person objects._ That would keep an agent's text by default (rule 4). The proposal is a proposal until the person names what they keep.
- _The reading inside the brief._ The brief is made every round, by the reviewer's role, and is not reviewed. A reading has to stay put while the person answers it, and needs its own check.
- _A separate `bungo source add`._ It would duplicate the material store and its digests.
- _A top-level `bungo view`._ One record does not need its own entry on the map; the three actions belong together.
- _A `reading` stage on the staged path._ It would add a stage and a gate for a step that is not about a piece at a stage; the scope of `feel` is the precedent.
- _Letting the reading step reach the web._ The reviewer could then not check the reading against the bytes the reader had. The network belongs to `follow`, whose results are checked by the host and by another role before a re-read reads them.
- _Only the person's agent fetches leads._ It would hand a list from one agent to another, the relay D-9 removed. It stays as a second path (`--lead`) for what a worker cannot reach.
- _The host fetching leads itself._ bungo opens no connection; that is unchanged.
- _A re-read on every finding with no cap, or with a cap in the code._ The cap is the project's (rule 13); without one the findings travel to the person instead.
- _Stance words required to be a span of the reply._ Overturned by the owner (answer 10). The reply is kept whole beside a labelled summary instead.
- _Integrating a house-rules proposal at the end of each piece._ That is per piece, which the owner ruled out. It is offered only when viewpoints from enough stories point the same way, and only between pieces.

#### Proposed rule changes (not applied)

These go into `AGENTS.md` with the code that carries them, not before.

- **Rule 3**: `reading` joins the optional modules; its `follow` step and automatic re-reads belong to it and run only within the project's caps. Every revision of a reading is reviewed by the reviewer's role in another run, and a lead's result is judged by that role, never by the one that fetched it.
- **Rule 4**: `bungo read view` joins the commands that record a person's words; stances and angles are picks bound to content; the reply is stored exactly and is the person's; the words after a stance may be the relaying agent's summary, stored labelled as the agent's, never as the person's, never cited as the person's and never written to the voice log. `bungo goal --keep-text` confirms a derived proposal's answers by their text with the person's reply; `bungo setup principles --edit-text` rewords an edit in the person's words. A goal proposal and a house-rules proposal are agents' text until the person keeps or rewords each part; nothing is kept by default.
- **Rule 9**: the `reading.researcher`, `reading.reviewer` and `reading.recommender` routes do not inherit `copy.*`; without a route, nothing of that step is dispatched, and without `reading.recommender` the person is asked for the goal.
- **Rule 10**: unchanged, and restated for viewpoints: an edit drafted from viewpoints is a candidate; the host writes into `story-rules/` only what the person kept or reworded.
- **Rule 13**: `reading_loop.max_rereads`, `reading_loop.max_leads`, `reading_loop.max_fetch_attempts` and `compounding.viewpoint_stories_before_update` are the project's; without each, its automatic step is not dispatched and bungo only lists or counts. "Across stories" means two or more, as "came back" means two reactions, so a value under two is refused.
- **Rule 15**: `read`, `read-review`, `lead-check`, `re-read` and the goal proposal run without network; `follow` runs with `network: true`, like the fill step.
- **Rule 16**: looked up by the host: a reading's quotes, cited names, links and quality anchors; a review's quotes; a re-read's `kept` quotes; a follow passage in the saved copy; a lead check's quote in the fetched material; a goal proposal's quote in the person's record it names; a house-rules edit's quote in the take it names. A stance note is not looked up, and is labelled as the relaying agent's wherever it appears.
- **Rule 18**: the leads list is shown and never a gate; a lead is filled only from its source, by `follow` or by the person's agent with `--lead`, and checked like a fill.
- **A new rule 21**: a reading is an agent's reading, checked by another role, shown and never a gate; it is never recorded as the person's words; an angle the person did not pick never reaches the writer. What bungo chooses on its own (a derived goal, a house-rules proposal, the order of leads) is summarized from the person's own recorded words, each part citing them, and is never recorded as the person's until they confirm it; a house-rules proposal is integrated only across stories and only between pieces.

#### What D-21 changes in earlier decisions

| Earlier decision                                                    | With D-21                                                                                                                                                                     |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1: the goal comes from the person                                 | Still. bungo may now derive a goal **proposal** from a viewpoint and past feedback; it is the goal only once the person keeps or rewords its answers, typed or relayed.       |
| D-3: a voice update after three entries; the person writes the text | For viewpoints the count is the project's (stories, not entries) and the text arrives drafted as a proposal; the person still decides each edit. D-3's own path is unchanged. |
| D-6: what accumulates is rationale and rhetoric                     | Viewpoints accumulate too, in the voice log, and count towards a house-rules proposal by story.                                                                               |
| D-8: the brief                                                      | It is given the reading, the leads and the viewpoint.                                                                                                                         |
| D-9: the fill step                                                  | Its contract and host lookup are reused by `follow`, which runs before the first round and is bounded by `reading_loop`, not by `fill`.                                       |
| D-13 / D-14: relayed picks by content                               | `read view`, `goal --keep-text` and `setup principles --edit-text` use the same matching. A stance's note is the one place a relay may carry the agent's summary, labelled.   |

#### Worked example: "Your Ambition is your Agent's Bottleneck."

Source: an X Article by Addy Osmani, posted 2026-12-02, <https://x.com/addyosmani/status/2128026328871952420>. It links an essay by Felix Rieseberg, "How to be more ambitious: A tutorial for humans with models", 2026-10-13, <https://felixrieseberg.com/how-to-be-more-ambitious-a-tutorial-for-humans-with-models/>. What follows paraphrases both; the few short quotes are the authors' and are credited to them. Everything the person says below, every past record of theirs, the settings and every result of a fetch are **invented** to show the shapes. Nobody said them, and no fetch was run.

The project's settings for the example (invented): `"modules": {"reading": true}`, routes for `reading.researcher`, `reading.reviewer` and `reading.recommender`, `"reading_loop": {"max_leads": 4, "max_fetch_attempts": 2, "max_rereads": 1}`, `"compounding": {"viewpoint_stories_before_update": 3}`.

**1. Attaching.** The person's agent retrieves the article's text through an API, which returns the text without its images and tables, and the essay's page as text.

```text
bungo story add-material --story ambition --kind x-article article.txt \
  --url https://x.com/addyosmani/status/2128026328871952420 --author "Addy Osmani" \
  --title "Your Ambition is your Agent's Bottleneck." --published 2026-12-02 --retrieved 2026-12-03 \
  --source-note "API text: the post lists 18 media items (images, tables); none is in the text"
bungo story add-material --story ambition --kind essay essay.txt \
  --url https://felixrieseberg.com/how-to-be-more-ambitious-a-tutorial-for-humans-with-models/ \
  --author "Felix Rieseberg" --title "How to be more ambitious: A tutorial for humans with models" \
  --published 2026-10-13 --retrieved 2026-12-03
bungo read run --story ambition
```

**2. Revision 1, abbreviated.** Claims are paraphrases; `quote` fields hold the source's words.

```json
{
  "schema": "bungo-reading/v1",
  "sources": [
    { "file": "article.txt", "role": "primary", "language": "en" },
    { "file": "essay.txt", "role": "linked", "language": "en" }
  ],
  "thesis": {
    "text": "With agents, producing work is no longer the limit; checking it, deciding on it and killing it are, so aim far higher and build those checks first.",
    "quotes": [{ "file": "article.txt", "quote": "10x validated production is the goal now" }]
  },
  "claims": [
    {
      "id": "c1",
      "text": "Teams under-use agents by giving them only small tasks, and the model's own modest estimates add to it.",
      "file": "article.txt",
      "strength": "argued",
      "origin": "author",
      "evidence": [{ "kind": "anecdote", "quote": "…" }]
    },
    {
      "id": "c2",
      "text": "Asking what you would do if the work were 2x, 5x, 10x or 100x cheaper shows where the bottleneck is, because each multiplier breaks at a different point.",
      "file": "article.txt",
      "strength": "argued",
      "origin": "author",
      "evidence": [
        { "kind": "argument", "quote": "Not as a productivity statement, but as a question" }
      ]
    },
    {
      "id": "c3",
      "text": "You may skip rungs of ambition but not the checks that go with them.",
      "file": "article.txt",
      "strength": "asserted",
      "origin": "author",
      "evidence": [
        { "kind": "argument", "quote": "You can skip rungs, but you can't skip the checks." }
      ]
    },
    {
      "id": "c4",
      "text": "A 10x improvement is often easier than a 10% one, because it forces a different framework.",
      "file": "article.txt",
      "strength": "asserted",
      "origin": "cited",
      "cited_name": "Astro Teller",
      "evidence": [{ "kind": "citation", "quote": "…" }]
    },
    {
      "id": "c5",
      "text": "Cheap to build is not cheap to maintain, so experiments need a metric, a kill date and a small blast radius.",
      "file": "article.txt",
      "strength": "argued",
      "origin": "author",
      "evidence": [{ "kind": "argument", "quote": "…" }]
    }
  ],
  "relations": [
    {
      "text": "The article maps its 2x rung to the essay's Speed and its 100x rung roughly to Range; the essay names four kinds of ambition.",
      "files": ["article.txt", "essay.txt"],
      "quotes": [
        {
          "file": "essay.txt",
          "quote": "I think of ambition in four types: Speed, Altitude, Depth, and Range."
        }
      ]
    }
  ],
  "caveats": [
    {
      "by": "source",
      "text": "The author says the 'divide by 30' estimate is an experiment, not a commitment, and that most readers work under a token budget.",
      "quotes": [{ "file": "article.txt", "quote": "…" }]
    },
    {
      "by": "reader",
      "text": "The figure that slop is now 1000x cheaper is stated without the evidence it mentions.",
      "verify": "Where the 1000x figure comes from, and what it measures."
    }
  ],
  "not_said": [
    {
      "text": "What the bottleneck is at each rung: the article points at a table for it, and the table is not in the text.",
      "why_it_matters": "A piece that explains the ladder needs those rows."
    },
    {
      "text": "Where the essay's Altitude and Depth sit on the ladder.",
      "why_it_matters": "Only two of the essay's four kinds are mapped."
    }
  ],
  "source_quality": [
    {
      "file": "article.txt",
      "text": "A list of three kinds of answer is announced and missing.",
      "anchor": "notice that they fall into three categories:"
    },
    {
      "file": "article.txt",
      "text": "The ladder's table, the validation list and the list of prompts are referred to and missing; the mention of the essay ends in a closing bracket with no opening one, where words before it are missing."
    }
  ],
  "angles": [
    {
      "text": "What would change in our own work if it were 10x cheaper, and which check would we need first?",
      "about": ["c2", "c3"]
    }
  ],
  "questions_for_person": [
    {
      "text": "Do you agree that most teams are at 2x and believe they are at 10x?",
      "about": ["c2"]
    },
    {
      "text": "Is 'validated production' the right goal for writing, or only for software?",
      "about": ["c3", "c5"]
    }
  ]
}
```

The host finds the quotes that are spelled out above in the two files; the anchor of the first quality note is found; the cited name "Astro Teller" is found. (The `…` quotes are abbreviated here, not in a real file.)

**3. What the reviewer of the reading might find.** These are illustrations of the kinds, checked against the source text:

- `overclaim` on a reading that wrote c2 as "agents make teams 10 to 100 times more productive": the source offers the multipliers as a question to ask, quoted above, not as a productivity figure.
- `counter_evidence` on a reading that left out c5: the article itself argues that what is cheap to build is costly to maintain, and that tempers the call for more ambition.
- `source_quality` on a reading that described the ladder's bottlenecks rung by rung: the text has no such rows; they were in a table the extraction dropped, so whatever the reading said about them came from elsewhere.
- `origin` on a reading that gave c4 to the author: the source credits it to Astro Teller.

For the rest of the example, suppose the review of revision 1 holds one finding, a `missing` on `thesis`: the reading never says what the article means by "validated", quoting "10x validated production is the goal now". (An illustration of the kind, not a finding a real review made.)

**4. The leads bungo lists.** From revision 1 and its review, the host lists, in the reading's order since there is no viewpoint yet:

| Lead | Kind         | From                       | What to get                                                                                           |
| ---- | ------------ | -------------------------- | ----------------------------------------------------------------------------------------------------- |
| L1   | `origin`     | c4, cited "Astro Teller"   | Where Astro Teller says that 10x is easier than 10%, in his own words.                                |
| L2   | `recover`    | `--source-note`, quality 2 | The ladder's table: its rows and the bottleneck column, from the post with its media.                 |
| L3   | `recover`    | quality 1 (anchor found)   | The three kinds of answer the article announces after "notice that they fall into three categories:". |
| L4   | `fact_check` | reader caveat, `verify`    | Where the "1000x cheaper" figure comes from, and what it measures.                                    |

The essay's link is not a lead: its address is already a source of the story.

**5. Following them (invented results).** `follow` is given all four (`max_leads` 4). Suppose it comes back with: for L1, an essay published under Teller's own name, saved as `source-1.txt`, and one passage where he makes the 10x-versus-10% argument; for L2 and L3, `unfilled: no_access`, note "the post's media are images behind a login; the page as fetched has no table text"; for L4, `unfilled: not_found`, note "the article names no source; searches for the figure found only re-posts of this article". The host finds the L1 passage in `source-1.txt` and attaches it in `fetched-reading-r1.md` with its address and day. `lead-check`, as the reviewer's role, says L1 `confirms` c4's origin and quotes Teller's words from the fetched file; the host finds them. `read show` names, under L2 and L3, the form for the person's agent:

```text
bungo story add-material --story ambition --lead L2 ladder-table.txt --kind table-text \
  --url https://x.com/addyosmani/status/2128026328871952420 --author "Addy Osmani" --retrieved 2026-12-03 \
  --source-note "typed from the post's table image by the person's agent"
```

Suppose the person's agent, which can see the post with the person's login, does that for L2 (the file and its content are invented here). L3 stays open; L4 stays unfilled, so `source-faithful` keeps the 1000x figure from being presented as fact.

**6. The automatic re-read.** Three reasons hold: a held finding (`missing` on `thesis`), a lead check that is not `does_not_bear` (L1), and a source attached with `--lead` (L2). `max_rereads` is 1, so `read run` writes revision 2. It is given the sources (with `ladder-table.txt`), revision 1, the finding and the checked L1 result. Revision 2 answers both in `responses`: the finding `fixed` (the thesis now says what "validated" means, quoting the article), L1 `fixed` (c4's evidence now carries Teller's words from the fetched file beside the article's citation). It reads the ladder table as a `context` source and adds c6 for the bottleneck at each rung, quoting the table file, which the reading labels as typed from an image. c1 to c5 keep their texts. The review of revision 2 says both responses are `settled` and holds no new finding, so the loop ends; had it held one, the cap would have been reached and the finding would travel with the reading. `read show` says `re-read: 1 of 1`.

**7. What the person is shown.** `read show` prints the sources with credit lines and the quality notes first (so the person knows the table was missing and how it was recovered), the thesis, the claims numbered with their findings under them, the leads with what came back (L1 with Teller's words and their address, L2 attached by hand and labelled as typed from an image, L3 open, L4 unfilled with its note), what the source does not say, and the questions. The agent asks the questions one at a time.

**8. A relayed viewpoint (invented).** Suppose the person replied, in chat (an illustration, not anyone's words): _"[invented] Yes on the checks, that is our problem too. The 2x-thinks-10x line is true for us. The 100x part reads like it was written from inside an AI lab. I want the piece to ask what our channel's checks are."_ The agent relays it, with a short summary of its own for each stance:

```text
bungo read view --story ambition --relayed-from "chat, 2026-12-03" \
  --verbatim "[invented] Yes on the checks, that is our problem too. The 2x-thinks-10x line is true for us. The 100x part reads like it was written from inside an AI lab. I want the piece to ask what our channel's checks are." \
  --stance-text "You may skip rungs of ambition but not the checks that go with them.=agree: checks are the channel's own problem as well" \
  --stance-text "Asking what you would do if the work were 2x, 5x, 10x or 100x cheaper shows where the bottleneck is, because each multiplier breaks at a different point.=extend: the gap between 2x and believed 10x holds for their own team" \
  --angle-text "What would change in our own work if it were 10x cheaper, and which check would we need first?"
```

The host matches both claim texts and the angle to revision 2, stores the reply whole as the take, and stores each summary as a note `by: "relaying agent"`, without looking it up. `read show` prints each stance as `agree · summary by the relaying agent, not the person's words: checks are the channel's own problem as well`, with the take beneath. The remark about the AI lab is in the take; the agent did not turn it into a stance, and nothing was chosen for the person. The take and the two stances go to the voice log as a `viewpoint` entry; the notes do not.

**9. The goal proposal (invented).** The story has no goal of its own. Suppose the project holds past feedback of the person's: a default goal whose audience is "[invented] people who run a small channel and use agents for it", and a reaction to an earlier story, "[invented] don't sell the tool, tell them what to check". `reading.recommender` proposes:

| Answer           | Proposed (invented)                                                             | Rests on                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `audience`       | People who run a small channel with agents.                                     | the default goal's audience: "people who run a small channel and use agents for it"                                |
| `desired-action` | Name the one check their own work needs before they aim higher.                 | the take: "I want the piece to ask what our channel's checks are"; the earlier reaction: "tell them what to check" |
| `takeaway`       | `ask`: "What should a viewer remember a week later: the ladder, or the checks?" | nothing the person said bears on it                                                                                |

The host finds every quoted span in the record it names. `next` says the proposal is waiting and shows the `--keep-text` form. The agent reads it back and asks the question; suppose the person answers "[invented] yes to both; they should remember that the checks come first". The agent relays:

```text
bungo goal --story ambition --relayed-from "chat, 2026-12-03" \
  --keep-text "audience: People who run a small channel with agents." \
  --keep-text "desired-action: Name the one check their own work needs before they aim higher." \
  --takeaway "[invented] they should remember that the checks come first" \
  --verbatim "[invented] yes to both; they should remember that the checks come first"
```

The goal record is `fromPerson`, with two answers `from: "proposal"` (picked by content), one `from: "person"`, the reply as `confirmation`, and `derived_from` naming the proposal.

**10. What the brief and the writer get.** The brief is given revision 2, the settled findings, the leads with their results, the viewpoint and the credits. Its reader card starts from the confirmed goal and the take; its material check finds the ladder's rows explained by the table source and the three kinds of answer (L3) still a gap, which with `fill` on the fill step may try again. The writer is given c2, c3 and c6 with the stances (notes labelled as the agent's, the take beside them), the picked angle, c5 and the source's caveats, the credit lines for both authors, Teller with the original L1 found, and the table labelled as typed from an image, and the rule `source-faithful`: the 1000x figure is not presented as fact. It is not given the questions, the angle nobody picked, or anything marked as an overclaim as stated. The copy reviewer then says, per variant, whether each sentence about the article is faithful to it and whether the person's two stances are kept, judged against the take.

**11. The house rules (invented).** Suppose two earlier stories also have viewpoints in the voice log, and in each the person said something like "[invented] the piece should ask what this means for our own checks". With `ambition` that is three stories, `viewpoint_stories_before_update` is 3, and `read view` drafts a proposal: `add to <the project's principle skill>: When a source claims a gain of scale, the piece asks what check the reader would need first.`, resting on a span of each of the three takes. `principles-review` says the three point the same way and the edit says no more than they do. Since `ambition` has no accepted round yet, `next` says only that an update is drafted and will be offered between pieces. After `bungo accept --story ambition …`, the edit is offered with the three spans of the person's words under it, and the agent relays the answer:

```text
bungo setup principles --relayed-from "chat, 2026-12-04" \
  --keep-text "add to <the project's principle skill>: When a source claims a gain of scale, the piece asks what check the reader would need first." \
  --verbatim "[invented] yes, keep that one"
```

The host writes the line into the skill, the person reviews it and runs `bungo lock`, and the count of stories starts again from here.

#### The owner's answers (2026-12-03)

The fourteen questions of the proposal, as the owner answered them. They are decided; the sections above carry them.

| #   | Question                                      | Answer                                                                                                                                                                                                  | Where                                         |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1   | A new `read` command?                         | Yes, as proposed.                                                                                                                                                                                       | CLI surface                                   |
| 2   | Does a missing viewpoint stop drafting?       | No, as proposed.                                                                                                                                                                                        | Where it sits                                 |
| 3   | Does the staged outline wait for a viewpoint? | Not in v1, as proposed.                                                                                                                                                                                 | Where it sits                                 |
| 4   | One reading for all sources?                  | Yes, one reading that marks the relations between sources, as proposed.                                                                                                                                 | Sources                                       |
| 5   | Does the viewpoint feed the goal?             | Overturned: the goal is derived from the viewpoint, summarized from it and the person's past feedback, shown as a proposal, recorded only when the person confirms it; nothing kept by default.         | A goal derived from the viewpoint             |
| 6   | Where does the reading run?                   | An isolated hc run on the project's `reading.*` routes; bungo names no model, as proposed.                                                                                                              | Where it sits, Settings                       |
| 7   | Who fetches?                                  | Overturned in part: bungo lists further reading and fact checks; the person's side (a routed worker, or the person's agent) fetches and attaches them into the same reading; bungo opens no connection. | Further reading and fact checks               |
| 8   | Where are sources kept?                       | With the story's evidence; third-party originals stay local, never in the public repository, as proposed, with the reminder at attach.                                                                  | Sources                                       |
| 9   | Is `misread` a fifth stance?                  | Yes, as proposed.                                                                                                                                                                                       | The person's viewpoint                        |
| 10  | Must stance words be a span of the reply?     | Overturned: they may be a summary, labelled as the agent's; the full reply is stored verbatim beside it and is the person's.                                                                            | The person's viewpoint                        |
| 11  | May `read run` be called with the module off? | Yes, as proposed.                                                                                                                                                                                       | The automatic re-read                         |
| 12  | Redo a reading from its findings?             | Overturned: v1 re-reads automatically, capped by the project's rules layers; without a cap no re-read is dispatched; the person is not waited for.                                                      | The automatic re-read                         |
| 13  | Do viewpoints accumulate like reactions?      | Overturned: 「我要自動寫 但是要慎選提案整合的時機」. Viewpoints write voice and principles proposals automatically; integration only at a chosen moment, never per piece, confirmed by the person.      | Viewpoints and the house voice and principles |
| 14  | Share a reading between stories?              | Not yet; each story does its own reading, as proposed.                                                                                                                                                  | How later steps use it                        |

#### Risks and what is not built

- **A reading is one agent's reading.** The host proves its quotes exist; whether a paraphrase is faithful is the reviewer's judgement, and the reviewer can miss things. The person reads both.
- **Extraction loss.** A text that lost its tables reads complete (LL-8). `source_quality`, `--source-note` and `recover` leads make the loss visible and give a way to get it back; a table typed from an image is the typist's reading and is labelled so.
- **What `follow` saved.** As in D-9, a passage is proven to be in the copy the agent saved, not on the page; the address and the saved copy are there so a person can check.
- **Cost.** The reading, its review, a follow, a lead check, re-reads and a goal proposal are up to six agent runs before the first round, and a house-rules draft adds two; no estimate has been measured. The project's caps are the only cost control, and without them the steps that cost most are not dispatched.
- **Fatigue.** Sixteen claims and their leads read back one by one is a lot. The bound is of the format; how many claims a reading should have is the reading skill's to say.
- **Summaries in a relay.** A stance note is the relaying agent's and may not say what the person meant. It is labelled, kept out of the voice log and of every citation of the person, and the take outranks it; it is still read by the writer.
- **Derived proposals.** A goal or a house rule drafted from the person's words can still miss what they meant. Each part cites their words, the host finds them, and nothing is kept until the person names it.
- **Relays.** Everything D-10 and D-14 say bungo cannot check holds here: a matching text proves an item was named, not that the person saw it.

Not built, on purpose: the host fetching anything; a summary meant for publishing; angle or hook kinds; a score or a pass for a reading; a stance chosen for the person; a goal or a house rule recorded without the person's words; a default route, model, cap or threshold; the reading inside the brief; a reading shared between stories.

#### Staged implementation plan

Each stage is a roadmap record (RM-66 for the feature, RM-62 to RM-65 for the stages), pending until it is built. Tests describe behaviour, with the fake hc and fake agents (rule 7).

1. **Sources with provenance (RM-62).** `add-material` with `--url` and its companions; `source` on the material entry; `--lead` (refused until a reading exists); the reminder that third-party text stays local; `story show`. Tests: `--url` without `--author` or `--retrieved` records nothing; two files with `--url` are refused; a non-UTF-8 file is refused; `--kind fetched` is still refused; provenance appears in `story show --json`; attaching the same bytes twice attaches once; `--lead` with an unknown id is `lead_unknown`.
2. **The reading loop (RM-63).** `read run` and `read show`: the reading and the host's check, the review, the leads the host lists, `follow` and `lead-check`, the automatic re-read, the `reading_loop` caps, `--dry-run`. Tests: without a `reading.researcher` route nothing starts (`no_route`) and a `copy.researcher` route is not used; the reading packet holds the sources and no goal, voice, style or past feedback; a quote not in the source rejects its claim and is printed as rejected; two claims with one text reject the attempt; the review is another run and role and names the revision's digest; a review quote not in the source is rejected; leads are built only from checked fields, a link that is already a source is no lead, and leads on claims with stances come first; without `max_leads` and `max_fetch_attempts` nothing is fetched and the leads are listed; `follow` starts with the network switch and the reading steps without; a follow passage not in its saved copy is rejected; a lead check runs as the reviewer's role and its quote is looked up; a `--lead` attachment marks its lead; a re-read fires on a held finding, a bearing lead check or a source attached for a lead, and not on a rejected finding; without `max_rereads` no re-read is dispatched, and at the cap the findings travel; a re-read that leaves a finding without a response is rejected; claim texts that nothing touched are kept; a held reading is reused and a new person-attached source starts again from revision 1; `--dry-run` starts nothing and prints the caps.
3. **The viewpoint and the derived goal (RM-64).** `read view`, typed and relayed; the `viewpoint` record and its voice-log entry; the goal proposal; `goal --keep-text`. Tests: a claim text not in the latest revision is `pick_mismatch` and records nothing; a stance note is stored `by: "relaying agent"`, is not looked up, is not in the voice-log entry and is labelled wherever shown; a note over the bound is `stance_note_too_long`; nothing named and no `--no-stances` is `decision_required`; before the latest review is in, `reading_unreviewed`; a run's shell is `host_only`; `--dry-run` is refused; the record is `fromPerson` with the take's digest; after a new revision, stances on unchanged claim texts carry and the rest are orphaned; with no past feedback no proposal is dispatched and `next` asks; without a `reading.recommender` route nothing is dispatched; a proposal span not found turns its answer into `ask`, and a proposal that rests on no span of the viewpoint is rejected; the proposal is never `fromPerson` and `draft` never uses it; `goal --keep-text` records only named answers, by content, with the reply, and an answer neither kept nor given falls back as today; `--verbatim` without `--keep-text` is still `goal_takes_answers`.
4. **Use in the round and the house rules (RM-65).** The `reading` module in `draft` and `next`; the reading, leads and viewpoint in the brief, outline, writer, copy reviewer and fact-check packets; `source-faithful`; the copy reviewer's source-and-stance part; `accepted/sources.json`; the house-rules proposal from viewpoints, its count, its offer between pieces and `setup principles --edit-text`; `compounding.viewpoint_stories_before_update`; the help map entry, the `read` procedure and the `settings`, `json` and `worker` references; the sample project's `house/close-reading`. Tests: with the module on and no reading, `draft` runs the reading loop first and does not wait for a viewpoint; with it off nothing of a reading is in any packet; the writer gets picked angles only and no questions, and notes labelled with the take beside them; an open `fact_check` lead reaches the writer as not to be presented as fact; a reviewer source quote not in the source is reported rejected and the round still reaches the person; with the setting below 2, `compounding_per_piece`; without it only the count is reported; an edit resting on fewer stories or on a span not in a take is rejected; an edit reviewed `not_same` is not offered; inside a piece the proposal is announced and not offered, after `accept` it is offered; nothing is written to `story-rules/` until the person keeps or rewords an edit, and an edit to the voice skill makes the voice changed; answering the proposal restarts the count; `tests/skill.test.ts` holds the new names to the code; no reading skill text is in `src/`.

After stage 4, one live run on the worked example, with real agents, before the decision's limits are rewritten from evidence.

### D-22: `bungo feel --run <id>` decides a held proposal, `--drop` sets it aside; neither reopens an accepted piece (released in 0.8.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-22, RM-67 to RM-69, lesson LL-10). In a real project a person's words about a round were relayed, the extractor's proposal was held in its run, and the person accepted a variant before the entries were gone through. Then `feel --no-entries` exited 3 with `no_entries_to_decide` and named no run: the entry flags only decided the open reaction's proposal, and an accepted piece has none. Recording a new reaction to get past it would have reopened the piece (D-5).

- `bungo feel --story <id> --run <run id>` decides one held run's proposal with the entry flags of D-6 and D-14, typed or relayed (D-10), whatever the loop is doing.
- `bungo feel --story <id> --run <run id> --drop` sets it aside: a feedback record with status `dropped`, no entries, the person's words (`words`) and the source; the run's state is `dropped`. A dropped record gives the next round no feedback.
- Neither records a reaction: an accepted piece stays accepted, and no round is written. Kept entries reach the voice log for later pieces.
- `--drop` needs `--run` and takes no entry flag; `--run` takes no `--direction` or replay flag. An unknown run is `unknown_run`; a run that is not a held run of feel for the story (another kind, another story, a replay nobody confirmed, still at work, nothing usable) is `run_not_held_feel`; a decided one is `run_already_decided`. Each lists the held runs. `no_entries_to_decide` names each held, undecided run and the exact commands.

Limits of D-22: a run that was never collected has to be collected first; a held run of a replay is settled with `--replayed-words`, not `--run`.

### D-23: the setup reviewer falls back to `copy.reviewer` (released in 0.8.0)

Proposed 2026-12-04 from a scope addition the owner approved, and accepted by the owner the same day (decision record D-23, RM-70). A real project routes its reviewers per stage (`copy.reviewer`, `outline.reviewer`) and has no `setup.reviewer` and no bare `reviewer`, so `bungo setup assist voice-check` stopped with `no_route`.

- The setup reviewer's route is looked up in the shared layer as `setup.reviewer`, then `reviewer`, then `copy.reviewer` (`SETUP_ROUTE_FALLBACK`, `setupRouteChoice` in `src/core/compose.ts`). An explicit `setup.reviewer` wins; a bare `reviewer` keeps its place. No other setup role and no other stage falls back.
- When the fallback is used, `setup assist` says so, and `--dry-run --json` carries `route_key`.
- With none set, `no_route` lists the keys looked up in order, names `story-rules/layers/shared.json` and shows an example `setup.<role>` entry.

Limits of D-23: the fallback is a key of the project's own routing, so bungo still picks no model; AGENTS.md rule 9 ("a role without a route is not dispatched") is unchanged.

### D-24: the version of the piece to rewrite is material of the kind `base-draft` (released in 0.8.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-24, RM-71). In a real run the person said, in their own words, to take a version of the piece as the base and rewrite it. The only kind for a version of the piece was `prior-draft` (D-16), which means the opposite: do not copy it. The writer, told so, deleted passages the person had already approved.

Kinds stay free words. One more word gets a meaning, as `prior-draft` did: `base-draft` marks the one version of the piece the person wants rewritten. It is not reserved: the person attaches it (`story add-material --kind base-draft`, `story add --kind base-draft`, or a layer's `"kind": "base-draft"`).

- `story show` and `add-material` label it as the base draft: the writer starts from it, keeps every passage the person did not ask to change and lists what it removed or rewrote, and the brief does not cite it.
- Every step's packet lists it under its own heading, "The base draft of this piece", apart from the material and apart from a prior draft, with what that step does with it. The writer and the outline start from it and revise it, keep every passage the person did not ask to change, and change what the goal, the person's words and the direction ask for; it is not a source. The reviewer compares each variant with it passage by passage. The brief and the re-check list its claims about the subject like any other claim, look for their passage in the other material and never cite it. The fill step fetches nothing for it; every other step is told not to take it as a source.
- The host's check of the brief turns a claim whose passage is in the base draft into a gap, `base_draft`, with its own reason. The kind is not folded into `prior_draft` because the reason a person reads differs: an earlier draft that was set aside, against the piece's own current text.
- The writer's output, when the round has a base draft, gives every variant `changes_from_base`: each passage of the base draft it removed or substantially rewrote, as written there, with `change` (`removed` or `rewritten`) and `why` (what in the goal, the person's words, the direction or a gap of the brief asks for it). An empty list says it kept every passage. The reviewer's output gains `base_draft`: one note per variant, naming a dropped or rewritten passage that is not listed, a listed change whose reason is in nothing the person said, or saying that it kept what nobody asked to change. The round prints the writer's list under each variant and the reviewer's notes with the others.
- What the host checks: that `changes_from_base` is there for every variant and well formed (a passage, one of the two changes, a reason), and that the review has one `base_draft` note per variant; either missing rejects the step, like any malformed output. It looks every listed passage up in its own copy of the base draft (whitespace and quote marks ignored, as for source quotes) and tells the reviewer which ones are not there; that is not a refusal, because a retyped quote is no reason to throw a round away. What the reviewer judges: whether the list is complete, and whether each reason is in the goal, the person's words, the direction or a gap. The host runs no textual diff between the base draft and a variant: ordinary rewriting moves and rewords passages, and a diff gate would fail on it.
- A story has at most one base draft. A second is refused, `base_draft_twice`, exit 2, nothing written. A base draft and a prior draft together are refused either way round, `draft_kinds_mixed`, exit 2, nothing written: the message says they mean opposite things (start from this and keep what was not asked to change, against do not copy) and how to take one out (`story remove-material`) and attach the other. Attaching the same bytes again under the other of the two kinds is refused the same way, not skipped as already attached. Both checks run again when a round is assembled, so a layer that names such files stops `draft` with the same codes.
- The draft-name warning of D-16 does not fire for either kind, and now names both: ask the person whether the file is an earlier version not to copy (`prior-draft`) or the version to rewrite (`base-draft`).

Recommended and built: refuse the combination rather than define a silent interaction between the two kinds. Open for the owner: whether to accept the decision as it stands.

Limits of D-24: a claim the base draft states and no other material explains is a gap like any other, and the writer's rule for gaps still holds, so an approved passage that rests on such a claim is left out (and listed with the gap as its reason); to keep it, attach material that explains it. Whether a variant kept a passage the person did not ask to change is the reviewer's note and the person's reading, not a check of the host. From the second round on, `changes_from_base` is still measured against the base draft, not against the previous round. The review's rhetoric check is not told about the kind, as for `prior-draft`.

### D-25: `setup decide --supersede` revises a decision; a flag whose sentence is gone can still be decided (released in 0.8.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-25, RM-72). In a real project a contradiction flag still showed the person's earlier decision ("no winner"). Later the person answered differently (put the subscribe sentence first, then the hashtag), and the skill file was edited to match. `bungo setup decide` could record neither: it looked a flag up only among live, undecided flags, so a decided flag and a flag whose sentence had been removed were both `flag_not_found`.

- A flag is looked up in the voice check on record and in the person's decisions, not only in the files as they are now. A live, undecided flag is matched first, as before, so a prefix that named one still names it.
- An undecided flag whose sentence was reworded or removed can be decided. It no longer blocks anything; the decision records what the person said about it.
- A flag that already has a decision is refused without the option: `flag_decided`, exit 2, nothing recorded. The message names the decision on record (its id, where it was said, when, the words) and the exact command to revise it. `error.details` carries `flag_id`, `decision` and `command`.
- `bungo setup decide --flag <id prefix> --supersede`, typed at a terminal or relayed with `--relayed-from` and `--verbatim` as before, appends a new decision with `supersedes`: the id of the decision it replaces. The earlier record stays in `voice-check-decisions.json` byte for byte; nothing is edited or deleted. A decided flag is found also when a later check dropped it from `voice-check.json`: its decision holds both sentences. `--supersede` on a flag with no decision is `flag_not_decided`, exit 2, with the command without the option.
- A decision's id is the digest of its record as written; records are append-only, so it does not change. For each flag, the person's latest decision is current and every earlier one is superseded, so a flag never has two current decisions, whatever the file holds; a second revision supersedes the current one, not the first. `supersedes` records which one a revision replaced.
- `bungo setup status` lists every decision with its state (`decisions`: `current` or `superseded`, with `supersedes` and `superseded_by`) and prints one line for each revised decision: which id is current and what it supersedes. A superseded decision does not count as open; a flag stays decided. Only the current decision's words can go to the voice log, a revision under its own ref.
- A first decision is recorded and printed exactly as before: same record fields (no `supersedes`), same output, same exit code.

Recommended and built: an explicit `--supersede`, so a relay cannot change a decision by mistake.

Limits of D-25: `bungo lock` and `lock --check` do not read decisions; they are unchanged and stay `ok` across a revision. A flag that a later check dropped and that was never decided is not on record any more, so it cannot be decided by its old id; it is raised again only if a check reports the pair again. Whether the new words really change the earlier decision is the person's; bungo records what is relayed, as for every decision.

### D-26: bungo supports hc 0.1.23 or later; an older core is warned about, not refused (released in 0.9.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-26, RM-73). The hc core bungo dispatches through moved from 0.1.21 to 0.1.23. The protocol generation is still 1, and no method bungo calls was removed or renamed; bungo already talks to hc only through `hc connect` and never through `hc run` or `hc send`. Three changes reach bungo: terminals no longer inherit the environment of whatever process started the core; `terminal.run` can answer with an error although the program already started (while saving hc's registry fails), so a caller has to look before it retries; and `terminal.kill` (with `wait`, `rm`, `keep`, `label`) can answer with a new error kind, `unavailable` (code -32000).

- _The minimum._ `MIN_HC_VERSION` is `0.1.23`, in `src/hc/version.ts`, with a pure compare that reads `major.minor.patch` as numbers (`0.1.9` is older than `0.1.23`), allows a leading `v` and ignores a suffix (`0.1.23-rc.1` counts as `0.1.23`). A version it cannot read gives no answer.
- _An older core is warned about._ At launch, after `hello`, a core older than the minimum is not refused: the run starts, `run.hc` keeps the version `hello` reported, and the run's `warnings` gain one line that names both versions and says to run `hc update` and check `hc --version`. `draft` prints it once per step (`brief: warning: …`); `run` and `setup assist` print it with their result. A version that cannot be read never blocks and gives no warning; it is still recorded as hc said it. Commands that only preview (`next`, `status`, `run --dry-run`, `draft --dry-run`) still do not contact hc. A core without a method bungo needs is still refused with `hc_capability`, as before.
- _A failed start is looked up first._ When `terminal.run` answers with an hc error, the host lists the attempt's terminals by its `bungo_attempt` label (`terminal.list` with `all: true`) before it decides anything. A terminal found is this run's: the run goes on with it through the first-output check, and nothing is started again. None found fails the run as before, and the note says hc listed none. A list that fails too leaves the run `delivery_uncertain`, which `collect` or the next `draft` reconciles by label, as for a dropped connection, which is unchanged.
- _`unavailable` is retried, a few times._ The calls that are safe to repeat — `terminal.get`, `terminal.read`, `terminal.list`, and `terminal.kill` of a terminal the host started — are tried again when hc answers `unavailable`, up to three more times, one poll apart (`hc.poll_seconds`). Then the error stands as before: a `get` that still fails ends `draft` with `hc_lost`, the run left in place; a kill that still fails is ignored, as every failed kill was. hc 0.1.23's schema lists the kind for `terminal.kill` and not for `get`, `read` or `list`; retrying those costs nothing. `terminal.run` is never repeated. `not_found` is handled as before.
- _Polling stays._ `terminal.wait` is not used: the signal bungo waits for is the result file in the candidate dir, and the first-output check reads the screen and that dir; a wait on the terminal sees neither, so the poll would stay anyway.
- _The worker's environment._ `SCRUBBED_ENV` is unchanged. Under 0.1.23 a terminal gets `HC_SOCKET`, `HC_TERMINAL_ID`, `HC_TERMINAL_SOCKET` and `HC_SCOPE` from the core itself and nothing of the caller's, so blanking `HC_SOCKET` and `HC_TERMINAL_ID` still matters; `HC_SESSION` and `HC_PARENT` no longer arrive from the caller and stay blanked for older cores; `BUNGO_PROJECT` can still come from a login profile. The terminal's own `HC_TERMINAL_SOCKET` and `HC_SCOPE` are left alone.
- _The claude adapter_ puts `--` before the first message, so the prompt is never read as the value of a flag that takes several values (Claude Code's `--allowedTools` does). Proven through hc with Claude Code 2.1.336: the prompt after `--` arrived as the first message.

Recommended and built: warn, not refuse. No functional reason was found that makes a run on 0.1.21 wrong without bungo seeing it: the protocol is the same, an environment leak that stops an agent shows up in the first-output check with its screen, and a misreported start is now looked up.

Limits of D-26: a kill hc still refuses after the retries can leave a terminal live; blanking variables is not a sandbox (an empty `HC_SOCKET` still reaches the default core socket); a core older than 0.1.23 can still hand an agent the environment of whatever started it.

### D-27: named terms for how a piece should feel, proposed from the person's words and confirmed by them (released in 0.10.0)

Proposed 2026-12-04 and accepted by the owner the same day (decision record D-27, RM-74). The owner often says how a piece should feel only in open words: it should grab people, it should be warmer. The writer and the reviewer then guess. The owner asked for a literary version of a reframe: take those words and name them in the terms of literary craft, rhetoric and visual design, so the person can say which name is what they meant. The owner asked for it both after `feel` and as its own command, and for the visual terms in full (color tone and composition included).

- _Two ways in, one record._ After `bungo feel` has recorded new words, a reframer reads them, when the project routes a reframer of its own (see the route below). `feel --run`, `--drop` and `--replay` record no new words and start none. `bungo reframe --story <id> [--from feel|goal|direction] [--material <name>]` does the same on demand: on the reaction the next round answers (`draftState().reaction`, the one a round's packets are given terms for; the default while there is one), on the goal's answers, or on a note attached as material of the kind `direction`, also before the first round. Once a later round is written or the piece is accepted, `--from feel` is refused with `no_open_reaction` and points to the goal and the direction notes, because terms for those words would reach no round. A replayed reaction counts once the person confirmed it is theirs; one they disowned is refused with its own code, `replay_disowned`. It reads words only from the record; no flag passes words of the driving agent's. Both write the same `reframe` record.
- _The words come first._ `feel` records the reaction and its voice-log entry exactly as before, and only then starts the reframer. A missing route, a reframer that hands in nothing valid, or hc going away is said after the words are on record and changes nothing about them.
- _The proposal._ The reframer either says there is nothing to reframe, with one reason (`already_specific`, `names_a_term`, `no_evaluative_span`), and the host shows no terms and says why; or it proposes 2 to 4 terms. Each has the term in Traditional Chinese and its English name (shown `中文 (English)`), a one-line plain meaning in the language the person wrote in, the exact span of their words it names, and its origin: `bank` with the bank id, or `new`. When one span could be two or three devices, each candidate carries a short sign that tells it apart (still 2 to 4 in all).
- _What the host checks._ Every span is looked up in the words it handed out, part by part (a reaction's words, each goal answer, the direction file), as feedback entries are (`findSpan`), and the person's own characters are kept; a term whose span is not there rejects the proposal. A `bank` term must name an id of the bank and copy both names exactly; a mismatch is rejected, never read as `new`. A `new` term needs a known category and may not carry a bank name under either language. Two to four terms, none twice (by either name or by bank id). A rejected proposal is handled like any other rejected candidate: the run is not adopted and nothing is shown.
- _What the agents judge._ Whether the words are vague, which term fits, and whether a variant overdoes a device are judgements: the reframer's, the person's and the reviewer's. bungo has no list of vague words and matches nothing against the bank's hint phrases (rules 5 and 19). Whether the reframer fires or stays quiet is its call and can be wrong; `bungo reframe` runs it again on demand: a "nothing to reframe" answer is never reused, so asking again for the same words starts a new attempt (a term proposal nobody decided is reused, as other held results are).
- _The person decides._ At a terminal they keep, reword or drop each term, may add a bank term of their own (`<term>=<the words of theirs it names>`), and confirm. Relayed: `--relayed-from`, `--verbatim` (their reply) and `--keep-text "<term as shown>"`, `--edit-text "<term as shown>=<their words for what it means>"`, `--add "<bank term>=<their words>"` or `--no-terms`. Terms are matched by their text as in D-14 (`pick_mismatch`, `pick_ambiguous`; no number, no partial text). A term not named is dropped and nothing is kept by default. `--add` takes only a bank term, only one whose name the person's reply contains, and only with a span the host finds in their words: the driving agent cannot add a term without the person's words. Where a longer bank name holds a name at the same place, the longer one is what was said (naming 版面留白 does not name 留白, "color contrast" does not name "contrast"), and English names count as whole words only ("stone" does not name "tone"). At most 4 terms are added at once, as at a terminal, and empty words after `=` are refused (`add_empty_words`). When no term proposal waits for the words (none was made, or the reframer found nothing to reframe), `--add` alone records the terms the person named, with `proposal: null`; that is built rather than left as a limit, because every check that guards an add (their words name the term, the span is theirs) holds without a proposal. Adding is additive: the new record carries the terms the latest record for the same words already held (same source, same digest), so an add never sets a kept term aside; a repeat is refused (`term_twice`). Only `--no-terms` sets earlier terms aside. An edited meaning is folded to one line and refused over 200 characters (`meaning_too_long`), as a proposed one is; at a terminal the limit is said and the person is asked again. Words after `feel` are decided with `bungo reframe`, not with `feel`'s own entry flags, so an entry and a term are never named by the same flag.
- _The record._ `reframe` is written by the host only, next to the words: `from` (the reaction and its round, the goal and whether it is the story's or the project's default, or the direction file's name and digest), `words_sha256`, each kept term (`id`, `term_zh`, `term_en`, `category`, the confirmed meaning, `quote` and `span`, `origin` and `bank_id`, `worded` `proposed|edited|added`, and `proposed_meaning` when edited), the reframer's run as filed evidence, `picked` when relayed, and the person's words and source as for every relayed decision. The reaction, the goal and the direction file are never rewritten, wrapped, shortened or replaced; a test holds them byte for byte. The latest record for the same words is the one that counts, so `--no-terms` sets earlier terms for them aside.
- _Later rounds._ The write and review packets of later rounds list every term in force under "How the person wants it to feel, in named terms", each with the person's words it names, the confirmed meaning and where it came from, and `new` terms marked as not in the bank. The writer uses each device only as far as its confirmed meaning allows; the reviewer gives, per term and per variant, `answered`, `partly` or `not` with a short note, and is asked about over-use as well as absence. These are notes, not a gate (rule 3). A reaction's terms go with the round that answers it, as feedback entries do; a goal's while its answers are unchanged; a direction note's while it is attached with the same digest. Proposals nobody confirmed never reach a packet; rounds already written do not change (the `draft` record carries the terms its steps were given).
- _Pictures._ bungo writes copy. Two categories are about a picture (`文字上的畫面感`, the text set on a cover or a thumbnail; `畫面美學`, the picture itself: color tone, composition, depth of field, lighting, motion and more). They are in the bank because they are how the person says what they feel, and the person asked for them. The packet tells the writer to apply such a term to what copy controls (cover or thumbnail text, on-screen text, its layout and line breaks, the image the copy asks for) and to keep anything else as a note for whoever makes the picture, never claiming the copy achieves it.
- _Separate from effect and technique._ A goal's effect (D-20) is what the piece should do to a reader; a technique is a house principle the person picks for it; a reframe term names how the person wants it to feel. A reframe never sets `goal.effects`, never writes or changes a `technique-choice`, and `technique suggest` and `pick` do not read reframe records.
- _The route._ A new role, `reframer`, in the feel scope. For `bungo reframe` its route is `feel.reframer`, then `reframer`, then the extractor's (`feel.extractor`, `extractor`); `--json` carries the key used (`route_key`). bungo picks no model (rule 9): with none of the keys, `bungo reframe` stops with `no_route` naming them. The run after `feel` is the project's opt-in: only `feel.reframer` or `reframer` starts it, never the extractor's route, so a project that routes only the extractor sees `feel` exactly as before; a placeholder under those keys is named after the words are recorded, and a reframer that cannot be set up is reported only to a project that names one of those keys. Terms proposed after `feel` are decided before the next `bungo draft`; once that round is written they are refused (`no_open_reaction`) and the proposal is lost for that reaction. The run has no network, no subagents and no ledger write; the host checks and freezes its candidate like any other role's. It is given the persona skills only, as the extractor is (rule 17).
- _The bank is data in the CLI._ `src/core/terms.ts`: five categories, 37 terms, each with a stable id (`<category>/<slug>`), the Traditional Chinese term, the English name its field uses, a plain meaning in both languages and a few hint phrases for the reframer's prompt. `bungo reframe terms` prints it (also `--json`); it needs no project. The bank squares with the rules as a vocabulary for naming a feeling: it is not a list of copy types, hooks or templates (rule 5); it belongs to no genre and nothing branches on a category (rule 14); it says nothing about how copy should be written (rule 19); it names no model (rule 9). A term only enters a packet after a person confirms it for their own words.
- _Where it differs from the design note it was built from._ The bank is read with `bungo reframe terms`, not `--skill --ref terms`, because it is data the code validates against, not prose. Terms that are not established terms of a field were left out or renamed (a line that sticks; situation before the name; one idea per line), the copy-adjacent `對比` became `文字層級 (typographic hierarchy)`, and `留白` on a cover is `版面留白 (white space)` so every Chinese name is unique. After review, names follow how the fields use them: `留白 (leaving things unsaid)` (not "ellipsis", which is 省略), `比喻 (figurative comparison)` (the umbrella of simile and metaphor), `提問 (hypophora)` (the asking-and-answering half of 設問), `視覺層次 (visual hierarchy)`, `光影 (light and shadow)` and `鏡頭語言 (shot language)`; `斷行` is defined, not prescribed. A term carries no separate line on what would change in the next draft, and no condition: its confirmed meaning carries both, and an edit changes the meaning only. Proposals are not ranked by the person's earlier confirmations. The reframer has its own route, with the extractor's as a fallback on demand only, instead of riding on the extractor's run.

Recommended and built: both ways in, one record, the bank inside the CLI, and confirmation exactly as for feedback entries. Open for the owner: whether to accept the decision as it stands.

Limits of D-27: a term outside the bank is only as good as the reframer that proposed it; the host checks its span and its flag, not that the term is real or well used. Whether the reframer fires or stays quiet can be wrong in either direction. Confirmed terms do not go into the voice log and do not feed a principles update in this version. Project-specific additions to the bank are out of scope; a project cannot add or rename a term. The bank's hint phrases are in Traditional Chinese and English only. A picture term reaches only the copy; whoever makes the picture has to be told by the person.

### D-28: `bungo feel` before the first draft round (proposed, not accepted)

Proposed 2026-12-04 (decision record D-28, RM-75), not accepted yet. A real case: a story was at the outline stage, its outline writer still at work, and the owner gave word-choice feedback for the whole brand (in short: prefer a whole word of two characters or more to a single character, which reads as broken off). `bungo feel --relayed-from … --verbatim …` stopped with `no_draft` ("Write a round first"), and the agent relaying it could record it nowhere. Feedback at the outline stage is the normal case, not an edge. The owner approved the fix on 2026-12-04, as proposed: feel records the person's words at the outline stage too, before there is a draft, and takes them apart into entries the person confirms; what they keep goes to the brand's voice log for every later piece, and to this story's next outline and draft; a run already at work is not touched.

- _What is recorded, and what it claims._ While a story has no draft round, `bungo feel` (typed at a terminal, or relayed with `--relayed-from` and `--verbatim`/`--verbatim-file`) records the words first and exactly, as a `reaction` record of a second shape: `before_draft: true`, no `draft`, no `round`, `stage` and `about`. Nothing in it claims a round that does not exist. The record does not move the draft loop (`draftState` only reads reactions to its latest round), so `next`, `draft`, `round` and `accept` see no round, as before.
- _The anchor._ `about.stage` is the stage the staged path derives for the story at that moment (`derive().stage`), and `about.stage_from` says how it was obtained: `derived`, or `default` when nothing could be derived (the lock or the rules cannot be read, or every stage is done); then the stage is `copy`, the stage the draft loop writes in, and `about.stage_note` says why. The ledger never claims a stage nothing derived. `about.outline` is the latest outline run of the story that is held, adopted or still at work, staged (`outline.writer`) or the outline step of an unfinished round, with its `run_id`, `role`, its `state` at that moment and, once it handed something in, its `attempt_id` and `tree_sha256`. The words are said next to that run; nothing says the person read it, since a run at work has nothing to read yet. At the copy stage `about.copy` names the latest staged copy writer run the same way: a staged story never has a draft round on record, so its held or adopted copy draft is named next to the words, and once its outline is adopted the output no longer promises the words to a next outline. Chosen over tying the words to one run only: the stage is always there, the run is not, and when there is a run the record names it with the state it really had.
- _Entries and terms, as after a round._ The extractor proposes entries in the same five fields and the person keeps, rewords, adds or drops them exactly as after a round (D-6), typed or relayed (D-10), each named by its text as shown (D-14: exact text after whitespace, no part, no number). `--run <id>` and `--drop` decide a held proposal of words said before a round the same way (D-22). A reframer of the project's own reads the words after them (D-27), and the `reframe` record's `from` carries `stage` in place of `round`. When no reaction waits for the next round, `bungo reframe --from feel` reads these words, before round 1 and after it: those whose term proposal still waits for the person, else the latest. So a proposal for them can be decided after round 1 too, since their terms reach every round. It is the default before the first round when such words exist, and after it while such a proposal waits; otherwise the goal. `no_open_reaction` is left for a story with no such words, and says that older words would reach no packet, and for an accepted piece: no round follows it, so the words are not read, no reframer is started and no held proposal is decided.
- _What the extractor and the reframer see instead of a round._ The words, labelled as said at the stage before any draft round (the reframer's heading reads "what the person said at the <stage> stage, before any draft round"; it never names a round). In place of the round's variants and the reviewer's notes, the extractor is given the outline the words were said next to, under `previous/outline/`, when the host holds a frozen copy of it that still matches its digest; a run still at work gives nothing to read, and the prompt says so. The run is numbered 0 (`r0`) in its identity and its candidate dir; that is a run number, not a round, and no ledger record carries it.
- _Never held up._ The words, and their voice-log entry, are on record before anything is read: a missing route (`Hint:`, exit 0), an extractor that fails or hands in something the host rejects (exit 3, `entries_problem`) or a reframer that fails changes nothing about them, as after a round.
- _Where it goes._ The words go to the project's voice log at once (kind `reaction`, `origin.stage` in place of `origin.round`), and kept `rationale` and `rhetoric` entries as they always do; the voice log is what `feel` already feeds for later pieces (principles updates, the recurrence count). This story's later outline and draft packets carry the words with the entries the person kept (entries nobody confirmed, or set aside, are not handed on; the words always are) in a packet input of their own, `said-before` (`bungo-said-before/v1`), under "What the person said before any draft round": draft-loop steps `outline`, `brief`, `write` and `review`, and on the staged path `outline` and `copy` for `writer` and `reviewer`. They stay with every later round of the story: they are about the piece, not about a round, and words said about a round since come first. Terms confirmed for them travel with them in the same input, never in a round's own `reframe` input, so they reach every later outline and round as well and never make a held step look changed. They are numbered `b1`, `b2`, … there, so they never share an id with a round's `r1`, `r2`, …, and are shown with the words without a per-term check. The output promises a next outline only when the story has the outline module on.
- _A run at work or held is never changed._ `said-before`, with the entries and terms in it, is kept out of the digest a held run is reused by (the draft loop's step digest, the staged path's expected inputs), so a step that is held or still at work is neither redone nor ended as stale because of the words: it keeps the packet it was given, and only packets built from then on carry them. That holds within one `bungo draft` too: each packet reads `said-before` from the story as it is when the packet is built, so words recorded while an earlier step of the same draft is at work reach the steps built after it. Tests hold a staged outline writer at work, a held draft-loop outline and write step, and a held write with an entry and a term kept, byte for byte, show that only the review runs next, show the same for a held write that was given seeds while a reading of the material is kept, show a brief at work picked up and not ended, show words said while the brief of a running draft is at work reaching that draft's write and review, and show the next outline packet carrying the words.
- _Seeds._ A `material_reading` entry kept for words said before any round does not count as the story's own reading when seeds are chosen: it reaches the steps in `said-before`, and a held or running write keeps the `seeds` input it was given (that input is in the step digest). For another story it is a reading like any other: a `material_reading` entry kept for story A's words before its first round is a seed for story B of the same genre with a shared topic term, as an entry kept after a round is. The same rule holds for fresh rounds, not only for a write already held or at work: a story whose only `material_reading` was kept before round 1 keeps being given other stories' seeds in every later round, next to its own reading in `said-before`. Whether such a reading should switch seeds off for rounds whose write has not started is open for the owner.
- _A reviewer of work started before the words._ The work it reads kept its packet, so it may not follow words its writer never had. The host compares the reviewed run's own `said-before` input with the one it hands the reviewer. Where the reviewed run had none, the reviewer is told "The work you read was started before these words were said: note where it does not follow them as information, not as a failure"; where it had fewer words or entries, that some of them came later. The input says the same (`work_read`). This holds on both paths, so a review does not fail an untouched outline or draft for words that came after it. Only reviewed runs whose role is given `said-before` are compared: at the staged copy stage the writer, not the copy researcher, so a copy writer dispatched after the words is held to them as to any other note.
- _Replay and directions._ `--replay` stays round-only: before a round it is refused (`no_draft`) with a message that says to relay the person's words or let them type them. A replay is the legacy path for words about a round, never a confirmation, and its guards are per round. `--direction` is refused before a round (`no_directions`): no reviewer has offered one, and the words are the direction.
- _The other `no_draft` exits stay._ `accept` and `round` need a round; `accept`'s message now also says that what the person says before a round goes to `bungo feel`.
- _Next to D-21._ D-21's viewpoint (not built) is about a source and comes from `bungo read view`; D-28's words are about the piece. When D-21 is built, its packet order (reaction, viewpoint, reading) needs a place for these words; the proposal is reaction, words said before any round, viewpoint, reading. D-21's table row "`feel` is about a round" is narrowed by this decision.

Recommended and built: the stage (with how it was obtained) plus the outline run, and at the copy stage the copy run, as the anchor, the same confirmation as after a round, the words for every later round of the story, and a digest that leaves runs already made alone. Open for the owner: whether to accept the decision as it stands, whether words said before a round should stay with every later round of the story (built) or only with the first one, and whether a `material_reading` kept for such words should count as the story's own reading for rounds whose write has not started, so that it switches seeds off there (built: it never does).

Limits of D-28: the anchor is the stage the staged path derives, which for a story driven by `bungo draft` alone is `copy` (`stage_from: derived`); the outline run is the latest one, not necessarily the one the person read; a round that was written but failed its review is not a round on record, so words said then are recorded as said before any round; a reviewer is told to note where work does not follow the words, and nothing checks it per entry or per term as it does for a round's feedback and terms; `feel --replay` cannot record words before a round; in `--json`, a held proposal of such words lists `round` 0, which is no round.

## 3. Review findings → decisions

Numbers and titles follow the review.

### High

**1. Write boundary relies on agent flags the reference repo forbids — fixed (host-verified); prevention at OS level not yet.**
The boundary does not depend on any agent flag. Adapters pass no sandbox flag by default. (Since 0.3.0 every adapter passes its CLI's flag for running without permission prompts, by owner decision: see D-5. The boundary still does not rely on it.) Workers get an isolated cwd outside the project and one candidate dir per attempt. At collect the host lists the candidate dir without following links and rejects symlinks, hard links, special files, subdirectories, path escapes, unexpected, missing and oversized files; then copies the verified files into host-owned storage and re-hashes the copy. Only `adopt`, `goal`, `approve`, `lock` and `setup` write protected state, and they refuse to run inside a worker's environment. The host also notices a ledger file that changed during a run without a host write.
Code: `verifyCandidate` (`src/core/contracts.ts`), `scanDir`/`copyFiles` (`src/host/fsio.ts`), `cmdCollect`/`cmdAdopt` (`src/host/commands.ts`), `requireHost` (`src/host/human.ts`), `SCRUBBED_ENV` (`src/adapters/index.ts`). Tests: "write boundary is enforced by the host" (9 tests).
Open: nothing stops a worker process from writing elsewhere on disk or calling hc itself; the host only refuses to read or adopt it. hc variables are blanked in the worker's environment, and the "worker cannot list terminals" probe the review asked for is not implemented.

**2. stage / role / step keys have no mapping — fixed.**
One model (section 1). Skills attach per role: `stages.<stage>.roles.<role>.skills`. Routing keys are `<role>` or `<stage>.<role>`. Unknown stages, unknown roles and roles that do not belong to the stage are config errors, so `research` vs `researcher` cannot pass silently. Terminal names and labels carry stage, role and attempt.
Code: `src/core/model.ts`, `parseLayer`/`composeRules` (`src/core/compose.ts`). Tests: `tests/core/model.test.ts` "stage -> roles -> work packets"; `tests/core/compose.test.ts` "unknown stages, roles…", "role settings apply only to that role".

**3. `run` is a long foreground command with no way back in — fixed.**
`run` saves the intent, hands the packet to hc and returns at once (exit 3, run id). (Since 0.3.0 it returns once the agent is seen at work, or fails with what is on its screen; `bungo draft` is a foreground command by owner decision and can be picked up again: see D-5.) `status` reads local state. `collect` (alias `resume`) reconciles with hc by label, checks the candidate and is safe to repeat. `adopt --expect <revision>` is a separate step. `next` reports a run in flight from local state and never connects to hc; `run --dry-run` connects to nothing and writes nothing. A dropped connection while starting becomes `delivery_uncertain` and is reconciled, never re-sent.
Code: `cmdRun`, `cmdStatus`, `cmdCollect`, `cmdAdopt`; `src/host/runs.ts`. Tests: "run returns at once and can be picked up again" (8 tests), "next is a pure preview".

**4. A revision round can pick up the previous round's result — fixed.**
Every attempt has an identity: run id + round + attempt + nonce + packet digest, and its own candidate dir, made empty by the host in a run dir of its own. Since D-18 the host binds a result to that identity itself: it reads only the candidate dir it made for the attempt (checked by its device and inode), and the packet beside it must still have the digest the host recorded. `result.json` repeats none of it; a value a worker still repeats is advisory: one that names another run, round, attempt or package is rejected, a digest or nonce copied with a slip is ignored with a note. Each round runs in a fresh terminal, so a stale `done` from an earlier turn cannot be mistaken for the new one, and completion is judged from the result file for this attempt. Inputs are digested; a held run whose inputs changed cannot be adopted (exit 4).
Code: `checkResult`, `attemptId`, `judgeCompletion` (`src/core/contracts.ts`); `checkEcho` (`src/core/echo.ts`); `bindingProblems`, `prepareRunDir` (`src/host/commands.ts`); `expectedInputs`, `adoptionProblems` (`src/core/next.ts`). Tests: "result identity: the host binds a result to the attempt it dispatched" in `tests/host/flow.test.ts`, `tests/host/echo.test.ts`, `tests/core/echo.test.ts`.
Not done: revising inside the same terminal with `terminal.send`. It is not needed by the model above and would need the turn check the review describes.

**5. The skill inventory was written against an old checkout — fixed.**
`decisions/skill-inventory.md` is regenerated against the reference repo's main (`ih-*` names, commit cited) and the global folder, and lists the conflicts that exist between those sources today.

**6. Dependency locking with cross-skill references — fixed.**
Closure rules: only files inside a skill's own folder count in its tree digest; a link to another skill becomes an edge to that skill's own lock entry (not inlined, does not stop locking); a link to a non-skill file inside the same root is listed with its own digest; a link outside every root, or to an unregistered skill, is a warning or an error by policy (`missing_skill_ref`, `out_of_root_ref`). Skills named only in prose resolve through `name_aliases`. Referenced skills travel in the packet at the same relative place, marked `referenced`, and are verified like selected ones.
Code: `buildLock`, `skillClosure` (`src/core/lock.ts`). Tests: `tests/core/lock.test.ts` "references between skills"; "skills referenced by a selected skill travel with it…".

**7. What the agent loads is more than what bungo records — partial.**
Agents run in an isolated run dir. Before dispatch the host scans the run dir's ancestors and the home directory for the files and skill folders the chosen agent discovers on its own (each adapter declares them). Anything in an ancestor refuses the run (`isolation: strict`, the default). What remains visible under the home directory is recorded with digests. The evidence manifest has two lists, `skills_selected_by_bungo` and `visible_in_environment`, and does not claim the first is everything.
Code: `src/host/discover.ts`, `NativeDiscovery` in `src/adapters/index.ts`, `cmdRun`. Tests: "evidence and the record of what was loaded".
Not yet: a "repo mode" for production work that must run inside the channel repo, and choosing between bungo's composition and the repo's own trigger-based router for that mode.

**8. Lock lifecycle and ownership — fixed.**
`bungo lock` is the only writer, run explicitly by a person or the host, never inside a run. `run` and `next` only verify; on drift `run` stops with exit 4 and lists the changed files. In-repo skills are pinned by working-tree content with no commit, so the lock never points at an earlier commit of its own repo. A skill in another git checkout records that checkout's commit and must be committed there. A plain folder is pinned by content only. The lock is read from the checkout the command runs in.
Code: `cmdLock`, `src/host/lock-io.ts`, `verifyLock`. Tests: "lock lifecycle" (7 tests).
Not yet: reusing the reference repo's existing third-party lock and pins files as the single source for third-party skills; a lock update flow through review.

### Mid

**9. Rules dir collides with the existing project CLI's rules dir — fixed by owner decision.** bungo's rules dir is `story-rules/` (`RULES_DIR` in `src/host/project.ts`).

**10. Three axes vs the repo's five layers; style is mostly not a skill — partial.** A lock entry has an `entry` field, so a style can be a folder whose entry is not `SKILL.md`. Templates, catalogs and research tools are dependencies reached through `skill_refs`, not axes (mapping in the inventory). "route" names the skill axis and "routing" names model choice; the axis was not renamed.

**11. Paragraph-level overrides — not yet.** Composition works on whole skills.

**12. Template vs direct argv — partial.** Direct argv is the one path. The run state and the evidence manifest record the argv that was sent, built from the route in the packet. hc templates are not used. hc's `first_message` answer is saved in the run state, but nothing acts on `sent: false` yet; in practice a missing first message shows up as a run that never produces the result file for this attempt. Since 0.3.0 the first-output check catches it at the start: an agent that shows no sign of work is failed with its screen printed (D-5).

**13. Agents that report no status — fixed.** Completion is the result file for this exact attempt with the required files; a status of "working" only delays collection. `judgeCompletion`; test "completion is judged from the result file…".

**14. `--skills` semantics and hard skills — fixed.** The flag is `--with <axis>=<skill>`, a fifth layer that can only add. Removal exists only as `skills_remove` with a reason in a rules layer. The registry gives each skill an `axis` and `removable`; a mismatch is exit 2. Every composed skill records which layer and scope it came from. Tests: "--with adds…", "a skill marked not removable…".

**15. Skills missing from the settings schema; three ways to name a style — partial.** `skills` and `stages` are part of the layer schema (`bungo-layer/v1`), layer files have fixed paths (`story-rules/layers/shared.json`, `brand/<id>.json`, `series/<id>.json`, `story/<id>.json`), and a style is named in one place, `skills.style`. The other per-stage settings of the design draft (research depth, caps per layer, and so on) are not implemented.

**16. Independent review as a switch — fixed.** There is no switch. The gate is derived by core from the stage model; the packet only records it; `adopt` derives it again from the ledger and needs a passing review, from a different run, of exactly the candidate's bytes. Layer keys such as `independent_review` are rejected by name, and layers can only add gates and hard rules. The round cap of D-4 is not a way around it: it decides when failed work stops being sent back, never whether unreviewed or failed work is adopted. Tests: "independent review is a gate in core" (4 tests), "required gates only grow…".

**17. Real gates live in issue labels and the editor's words — not yet.** bungo reads only its ledger.

### Low

**18. Small contradictions.**

| Point                                | Decision                                                                            | Status  |
| ------------------------------------ | ----------------------------------------------------------------------------------- | ------- |
| Where `result.json` lives            | In the candidate dir; the host freezes a copy                                       | fixed   |
| Attempt ids                          | run id + round + attempt, in names and labels                                       | fixed   |
| Lock file format and name            | JSON at `story-rules/skills-lock.json`, with an outer structure and schema          | fixed   |
| Skill id grammar                     | Ids are opaque (`<root>/<name>`); the axis comes from the registry, not the id      | fixed   |
| Stage keys                           | Only story stages; production steps (TTS, render) are not stages                    | partial |
| Where frozen skills go               | Copied into the run dir's `packet/skills/` before dispatch                          | fixed   |
| "Condensed" hard rules in the prompt | Hard rules are quoted from the layers verbatim; skills are given by path and digest | fixed   |
| Work done by the caller itself       | No way to record it                                                                 | not yet |

**19. `--skills` clashes with "print the manual" — fixed.** Selection is `--with`; `bungo --skill` prints the guidance for agents (since 0.6.0 a bundled skill with procedures and references, and `--skills` is read as `--skill`; see D-11).

### Pitfalls listed by the review

| Pitfall                                           | Status                                                                                                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Evidence grows with a copy of every skill per run | fixed: evidence holds the candidate and a manifest of digests; skills are not copied                                              |
| RPC logs could capture secrets from `env`         | not applicable yet: no RPC log is written; the only `env` sent blanks variables                                                   |
| `--expect` only protects one checkout             | not yet                                                                                                                           |
| A second routing source for production work       | not yet (production is out of scope)                                                                                              |
| Terminals stay after adoption                     | partial: `bungo draft` ends a step's terminal once its result is collected (unless `hc.keep_terminals`); the staged path does not |
| Three digests for one third-party skill           | not yet                                                                                                                           |
| Reading files while they are still written        | handled locally: collect waits while the agent reports "working", and re-hashes the frozen copy                                   |

## 4. Status at 0.6.0

The table was first written for 0.6.0 and has been updated through 0.10.0. A later item that has shipped says "released in 0.x.0" in the last column.

| Item                                                         | Status  | What is missing                                                                                                     |
| ------------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------- |
| 1. Write boundary relies on agent flags                      | fixed   | host-verified only; adapters now pass the unattended flag, which the boundary does not rely on; nothing at OS level |
| 2. stage / role / step keys                                  | fixed   |                                                                                                                     |
| 3. `run` as a long foreground command                        | fixed   | `run` returns once the agent is seen at work; `draft` is foreground by decision and can be picked up again          |
| 4. A revision round picking up the previous result           | fixed   | revising inside the same terminal is not offered                                                                    |
| 5. Skill inventory against an old checkout                   | fixed   |                                                                                                                     |
| 6. Locking with cross-skill references                       | fixed   |                                                                                                                     |
| 7. The agent loads more than bungo records                   | partial | a mode for work that must run inside the channel repo, next to that repo's own router                               |
| 8. Lock lifecycle and ownership                              | fixed   | reusing the reference repo's third-party lock; a lock update flow through review                                    |
| 9. Rules dir name                                            | fixed   |                                                                                                                     |
| 10. Three axes vs five layers                                | partial | the mapping is a proposal in the inventory; it has not been applied to the reference skill set                      |
| 11. Paragraph-level overrides                                | not yet | composition works on whole skills                                                                                   |
| 12. Template vs direct argv                                  | partial | hc templates are not used; a first message that never lands is now caught by the first-output check                 |
| 13. Agents that report no status                             | fixed   | the start check also accepts a changing screen or a first file                                                      |
| 14. `--skills` semantics and hard skills                     | fixed   |                                                                                                                     |
| 15. Skills in the settings schema; naming a style            | partial | the other per-stage settings of the design draft                                                                    |
| 16. Independent review as a switch                           | fixed   | modules have switches; the review of a draft has none                                                               |
| 17. Gates that live in issue labels and the editor's words   | not yet | bungo reads only its ledger                                                                                         |
| 18. Small contradictions                                     | partial | production steps are not stages; work done by the caller itself cannot be recorded                                  |
| 19. `--skills` vs "print the manual"                         | fixed   |                                                                                                                     |
| D-1. The goal comes from the person; no fixed types          | fixed   | typed at a TTY, or relayed word for word by the person's agent (D-10); `draft` uses the project's default goal      |
| D-2. The system recommends; the person confirms or tweaks    | fixed   | in the draft loop a tweak becomes the next round; on the staged path it is still recorded as words                  |
| D-3. Agent-assisted setup flow                               | fixed   |                                                                                                                     |
| D-3. Sample lines reviewed before the person sees them       | fixed   |                                                                                                                     |
| D-3. Voice log: proposed, confirmed, host-written            | fixed   | skipped proposals come back; reactions to drafts are filed as they are                                              |
| D-3. Voice update only after three same-direction entries    | fixed   | bungo says an update is due; the person writes the new text                                                         |
| D-3. Contradiction check between voice and principles/route  | fixed   | explicit scope and stable identities since 0.3.0; it holds up the staged copy stage and only warns in `draft`       |
| D-3. Voice as a locked style skill; axis lint; default goal  | fixed   | "keep the old result anyway" after a voice change; several brands in one repo                                       |
| Model routing is per-project configuration                   | fixed   | `init` writes placeholders; a placeholder routes nothing                                                            |
| D-4. The scoring standard is per-project; no default         | fixed   | one standard per project; optional for `draft`, required by the staged copy stage                                   |
| D-4. Recommend flow: propose, review, person chooses         | fixed   | a person can keep, drop or reword bars, not add one; a second proposal is given the first one's findings            |
| D-4. Data-backed bars need real evidence                     | partial | staged path only; in `draft` a bar gets a note and the reviewer says when it could not be judged                    |
| D-4. Review loop with the notes going back                   | fixed   | staged path; in `draft` the person's words go back, with the notes                                                  |
| D-4. Round cap is the project's; hand-off at the cap         | fixed   | in `draft` the person accepts with `bungo accept`; the staged hand-off is still a stop                              |
| D-4. Passing the loop is not an approval                     | fixed   |                                                                                                                     |
| D-5. One command drafts a round, end to end                  | fixed   | one real round so far (agy writer, claude reviewer, 8m18s); module steps and codex not run for real                 |
| D-5. Optional modules, off by default, by project and genre  | fixed   | one genre per story                                                                                                 |
| D-5. The review gives notes on two questions, not a verdict  | fixed   | whether the notes and directions are specific depends on the reviewer                                               |
| D-5. Existing material, copied and hashed                    | fixed   | text and other files are copied as they are; nothing is converted                                                   |
| D-5. `feel`: the person's words become the next round        | fixed   | typed at a TTY, or relayed word for word by the person's agent (D-10)                                               |
| D-5. `accept`: the person's decision, at any round           | partial | the accepted copy does not feed the staged script and social stages                                                 |
| D-5. Compounding: reactions, threshold, principle edits      | partial | the host applies an edit only to a skill kept in the project, on an exact single match                              |
| D-5. Unattended agents, trust dialog, first-output check     | partial | claude's trust dialog answered in a real round; codex's flags are not exercised; the check is a heuristic           |
| D-5. `init`, short terminal names, labels, local time, pipe  | fixed   |                                                                                                                     |
| D-5. One way of asking and confirming at the terminal        | fixed   |                                                                                                                     |
| D-6. `feel`: words first, then five fields, entry by entry   | partial | fake agents only; one extractor pass with no independent review, checked by the person and by the span lookup       |
| D-6. The next round answers each entry; reviewer per entry   | partial | fake agents only; whether a variant "answered" an entry is the reviewer's note, not a check                         |
| D-6. Rhetoric traced to real quotes; host looks them up      | partial | fake agents only; the lookup proves the quote exists, not that it supports the line                                 |
| D-6. Rationale and rhetoric accumulate; a point that recurs  | partial | the host counts kinds across reactions; sameness is an agent's reviewed proposal, confirmed by a person             |
| D-6. Seeds from confirmed readings of similar pieces         | fixed   | same genre and one shared topic term; a crude rule on purpose                                                       |
| D-6. Replay of feedback already given, labelled              | partial | bungo cannot check that the file holds what the person said; one unconfirmed replay at a time                       |
| D-7. Persona as a skill on its own axis; none shipped        | partial | not composed for setup tasks; the extractor takes the persona composed for every role                               |
| D-8. A brief before writing: reader card and material check  | partial | fake agents only; the card is one agent's reading, shown and not reviewed; the claim list may be incomplete         |
| D-8. Gaps are shown; the writer's rule                       | partial | filled only by the fill step when its module is on (D-9); the rule is an instruction, checked by the reviewer       |
| D-8. Reader value in the review, rejected terms printed      | partial | fake agents only; the host checks the quotes of paragraphs and terms, not that every paragraph was gone through     |
| D-8. The principles are a skill the genre composes           | fixed   | one example skill in the sample project; a project writes its own                                                   |
| D-9. Fill step: an agent fetches the sources for the gaps    | partial | fake agents only; the host checks a passage against the copy the agent saved and does not open the source itself    |
| D-9. Fetched passages attached as material, with provenance  | fixed   | one file per round; the saved copies stay in the run's evidence                                                     |
| D-9. Re-check by another role; host looks the quote up       | partial | fake agents only; it answers only the gaps that got passages                                                        |
| D-9. Fill caps are the project's; unattended, never a gate   | fixed   | one fetch per round; a gap left unfilled is not tried again in the same round                                       |
| D-16. An earlier draft is material of the kind `prior-draft` | fixed   | released in 0.7.0; a draft named `about.md` is not warned; whether the writer copied is the reviewer's note         |
| D-17. `bungo story remove-material`                          | fixed   | released in 0.7.0; the evidence copy is kept; a run in flight given the file is ended as stale                      |
| D-20. Effect-tagged technique principles, picked by person   | fixed   | released in 0.7.0; a clash is found only when a declared phrase is in the person's words                            |
| D-18. The host binds results; agents copy no ids             | fixed   | content files copied from another attempt with a fresh result are not caught                                        |
| D-19. An earlier left-out list is history, not an order      | fixed   | "attached since" is by time; whether new material explains a gap is the next brief's to find                        |
| D-10. Relayed words count as the person's own                | partial | every command that records a person's words (D-12, D-13); bungo cannot tell a quote from a paraphrase               |
| D-10. A replay can be confirmed by a relayed answer          | fixed   | `feel --replay` stays as the legacy path for words the agent did not hear itself                                    |
| D-11. Help as a command map; a skill bundled in the CLI      | fixed   | tests hold names to the code, not the truth of each sentence                                                        |
| D-11. `bungo round` prints the latest round again            | fixed   | the latest round only                                                                                               |
| D-12. Relayed approve and one-answer setup decisions         | fixed   | the rest of setup is relayed since D-13                                                                             |
| D-12. A command refuses flags it does not take               | fixed   |                                                                                                                     |
| D-13. Relayed project goal; a goal's answers in one file     | fixed   | a file must hold every answer                                                                                       |
| D-13. Relayed choose, log, standard, principles              | fixed   | one reply for every item of a relay; numbers name the latest reviewed proposal                                      |
| D-21. Reading comprehension before writing (accepted)        | not yet | accepted as a design on 2026-12-03; nothing of it is built (RM-62 to RM-66)                                         |
| D-22. `feel --run` decides, `--drop` sets aside a held run   | fixed   | released in 0.8.0; a run must be collected before it can be decided                                                 |
| D-23. Setup reviewer falls back to `copy.reviewer`           | fixed   | released in 0.8.0; the reviewer only; rule 9 unchanged                                                              |
| D-24. A base draft to rewrite, kept where no change is asked | fixed   | released in 0.8.0; the host runs no diff; an approved passage no other material supports is still a gap             |
| D-25. `setup decide --supersede`; removed flags              | fixed   | released in 0.8.0; lock does not read decisions; an undecided flag a later check dropped is gone                    |
| D-26. hc 0.1.23 or later; an older core is warned            | fixed   | released in 0.9.0; a start hc reports as failed is looked up by label; an older core is warned, not refused         |
| D-27. Named terms for how a piece should feel (reframe)      | fixed   | released in 0.10.0; terms are confirmed by the person; the bank is fixed in the CLI                                 |
| D-28. `feel` before the first draft round                    | built   | proposed, not accepted; built on a branch, not released; a run at work or held keeps its packet                     |
| Pitfalls listed by the review                                | partial | see the table in section 3; a draft step's terminal is ended once its result is collected                           |

## 5. Known limits

What is true of 0.5.0 and easy to assume otherwise:

- **Nothing reads a source as an argument before writing.** The brief (D-8) checks what the material explains for the reader, and `feel` (D-6) takes the person's reading of the material only after a round; before a round it takes what they say about the piece (D-28), not a viewpoint on the source. Reading comprehension, further reading and fact checks from the reading, and the person's viewpoint before the first round are accepted as a design in D-21 and not built; so are a goal derived from the viewpoint and house-rules proposals from viewpoints across stories.
- **The brief and the reader-value check have not run with real agents.** The reader card, the material check, the writer's rule and what the review says about the reader (D-8) are tested with a fake hc and a fake agent. The two real rounds predate them; how long the brief takes is an estimate.
- **A material check finds what the brief agent finds.** The host proves that a passage cited as an explanation exists in the material. It does not prove that the passage explains anything, or that no claim was missed.
- **A gap stays a gap until someone adds material.** bungo looks nothing up to fill one, and a writer is told to leave it out.
- **The goal-as-claim check reads words, not meaning** (D-8, amended). A claim attributed to the goal in English or Chinese, or holding a goal answer word for word, is rejected; a paraphrase, a translation or a `who` that names the person without the word "goal" is not.
- **A prior draft is labelled, not quarantined** (D-16). The writer is told not to copy it; nothing measures whether it did.
- **A reframe term is only as good as the reframer** (D-27). The host checks every span, the bank names and the `new` flag; it cannot tell whether a new term is real or well used, or whether the reframer should have fired. Confirmed terms do not reach the voice log, and a project cannot add terms to the bank.
- **A base draft is kept by instruction, not by a diff** (D-24). The writer lists what it removed or rewrote and the reviewer says where a passage went without a reason; the host checks that the list is there and looks its passages up, and runs no diff of its own.
- **Structured feedback has not run with real agents.** The extractor, the per-entry answers of the reviewer, the rhetoric check and the replay (D-6) are tested with a fake hc and a fake agent. The one real round predates them.
- **A replay is a labelled claim, not a proof.** `bungo feel --replay` records what a file says a person said. It is marked as a replay everywhere, confirms nothing, feeds no principles update and cannot follow another unconfirmed replay; bungo still cannot know the words are the person's. They can confirm or set them aside at a terminal.
- **The host checks that a source quote exists, nothing more.** Not that it supports the rhetorical line, and not that the reviewer listed every such line.
- **No persona comes with bungo.** How agents talk to the person is a skill a project composes on the `persona` axis; without one, agents are told nothing about tone. Setup tasks are not given one.

- **The draft loop has run for real twice, both before 0.5.0.** One round of `bungo draft` ran against a live hc core with an agy writer and a claude reviewer (2026-12-01): 8m18s on the clock (write 5m41s, review 2m37s), first output seen after about 4 seconds for both agents, no folder-trust dialog, three variants printed with the reviewer's notes and four directions. One round of one piece says the path works end to end and met the ten-minute target that time. A second round of the same piece, written from a replayed reaction with the rhetoric check on, took 16m47s (write 10m22s, review 6m25s). How often the target is met, and how useful the variants, notes and directions are, is still open.
- **The rest of the loop has not run with real agents.** `bungo feel` and `bungo accept`, a second round written from a reaction, the principles update, and the module steps (research, outline, fact check) are tested with a fake hc and a fake agent that hand in well-formed files.
- **hc: the calls of a plain round are proven, the others are not.** That round started terminals under 0.3.0's own short names and labels, read their screens for the first-output check and waited on them, with no shim in between. `terminal.keys` was not called, because no dialog opened, and the paths that end a terminal the host gave up on were not taken. Those are tested against the fake only; their method names and parameters were read from `hc schema`.
- **The agent CLIs: agy and claude have been started with their unattended flags, codex has not.** The codex adapter's argv is still only checked by unit tests against what its `--help` says. For agy no dialog opened in the new run dir, most likely because of the session-only trust setting; that was not checked by running without it.
- **The first-output check is a heuristic.** It accepts an agent that reports itself working, a screen that changes twice, or a first file. A waiting screen that redraws could pass it; then the round stops at the wait timeout (`hc.wait_timeout_seconds`, 30 minutes by default) with the run left in place. For an agent that reports no status that is the only stop: to give up on it sooner, end its terminal with `hc kill` and run `draft` again.
- **The host answers the folder-trust dialogs of claude and agy, as read from the versions on the box** (Claude Code 2.1.335, agy 1.5.22). claude's answer ran in a real round on 2026-12-03. A CLI that changes the dialog's wording or cursor mark is not answered: a known trust dialog fails the run at once with `agent_trust_prompt`, anything else at the start timeout. Claude Code saves the trust it was given for each run dir in its own settings, as it does when a person answers.
- **The write boundary is checked, not enforced.** The host refuses to read or adopt anything outside an attempt's candidate dir. Agents now run with their permission prompts off, so nothing but the isolated run dir and the host's check stands between a worker and the rest of the disk. hc variables are only blanked in its environment.
- **A TTY is the signal for "a person typed this".** Together with the host-only environment check it makes recording a goal, a reaction, an acceptance or a setup answer by accident hard. It is not proof of a human. The same signal is what turns an extractor's proposal into a person's confirmed entries. Since 0.6.5 every such command also takes relayed words (D-10, D-12, D-13); there the stated place and the digest are what is left, and nothing proves a human either.
- **A review does not gate a draft round.** That is the design: the person reads every round. What is enforced is that the review exists, comes from another run and role, and is bound by the host to the writer's exact bytes (D-18).
- **The accepted copy stops at `accepted/copy.md`.** The staged script and social stages do not read it; they still need the staged copy stage. `published` and `learned` are not driven, and bungo publishes nothing.
- **The staged path is kept, not polished.** Its copy stage still needs a scoring standard and a current voice check, its review loop still hands a draft to a person by stopping, and its count of failed rounds does not start over.
- **Repo mode is missing (item 7).** Agents run in an isolated run dir. Work that has to run inside the channel repo is refused or warned about, not supported.
- **No Grok adapter.** Adapters exist for `claude`, `codex` and `agy`. An unknown agent is an error, never a substitution.
- **No model, cap, standard, genre, threshold, persona or writing principle comes with bungo.** `bungo init` writes the two routes of a draft round as placeholders and lists what a person has to fill in; the extractor's route (`feel.extractor`) is not written by `init` and is added by hand. Until then nothing is dispatched. That is intended.
- **One genre per story, one standard per project, one setup per repo.**
- **Evidence is checked for where it points, not for whether it is true** (staged path, D-4). In a draft round a bar gets a note only.
- **The attempt cap of the staged path is still fixed** at 2 failed attempts per round. A draft step has no attempt cap: every new attempt is a person running `bungo draft` again.
- **Principle edits are applied narrowly.** The host writes a confirmed edit only into a skill kept in the project, where the quoted passage is found exactly once. The person still reviews the change and runs `bungo lock`; until then `draft` stops on lock drift.
- **A standard written by hand is accepted**, and so is a layer: bungo reports that a standard carries no record of being chosen by a person, typed or relayed, and uses it.
- **Setup limits** are listed under D-3: the new voice text is the person's to write, a contradiction is found only if the reviewing agent finds it, and the keyword lint matches wording, not meaning.
- **Local only.** No remote hosts, no hc events or framed mode. bungo supports hc 0.1.23 or later and warns on an older core (D-26). The client uses line-delimited JSON-RPC and the methods `hello`, `terminal.run`, `terminal.get`, `terminal.list`, `terminal.read`, `terminal.keys` and `terminal.kill` (plus `interrupt`, unused). Staged-path terminals are not ended after adoption.
- **`--expect` protects one checkout.** Two checkouts of the same project can both adopt, and both can file a draft round.
- **Rule files are JSON only.** YAML authoring is not offered.
- **Not published as a package.** `dist/cli.mjs` is built locally with `npx vp pack`.

## 6. Toolchain

The project is a Vite+ project (`vite-plus` 1.8.0 as a dev dependency, run through `npx vp`): `vp pack` builds `src/cli.ts` into the single file `dist/cli.mjs`, `vp test` runs the tests, `vp check` formats, lints and type-checks. Configuration is in `vite.config.ts`.

The version has one value. `package.json` holds it, `VERSION` in `src/cli.ts` repeats it for `bungo --version`, and a test (`tests/version.test.ts`) fails when the two, or the top entry of `CHANGELOG.md`, disagree.

Vite+ keys and flags are read from `npx vp help <command>` and the Vite+ docs, not guessed. 0.3.0 and 0.4.0 changed none of them.
