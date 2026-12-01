# Design decisions

This file records what bungo has decided up to version 0.2.0, and maps every finding of the 2026-12-01 design review to a decision and to the code and tests that carry it. `README.md` states the goals; this file states how they are met so far and what is still open. Section 4 is the status at 0.2.0 in one table; section 5 lists the known limits.

0.2.0 added one owner decision (D-4, the scoring standard and the review loop) and changed one answer under D-3 (a voice check that is missing or out of date now blocks). Everything else stands as it did in 0.1.0.

Status words: **fixed** means implemented and tested; **partial** means the main risk is handled and a named part is not; **not yet** means nothing in the code addresses it.

## 1. The model

### One set of names: stage → roles → work packets

- A **stage** is a step in a story's life: `topic → outline → copy → script → social → ready → published → learned`.
- A **role** is who does one piece of work inside a stage. Roles come from a closed list of nouns: `researcher`, `trend-checker`, `writer`, `fact-checker`, `reviewer`, `recommender`. Skills, agent routes and permissions are keyed by (stage, role). There is no separate "step" key and no `S2`-style names.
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

Every role that writes content has at least one reviewer role in the same stage. A stage model that breaks this is rejected (`modelProblems` in `src/core/model.ts`).

The copy stage is **scored**: its reviewer scores the draft against the project's scoring standard, and every role of the stage is given that standard (D-4). A scored stage must have a reviewer that reviews a draft and a human gate after it; a model without either is rejected.

### Who writes what

| Place                                       | Written by                                                                                         | Holds                                                            |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `story-rules/`                              | the host only (`bungo lock`, `bungo setup`, and `bungo collect` for voice-check flags), and people | rule layers, skill sources, skills lock, setup, scoring standard |
| `story-ledger/`                             | the host only                                                                                      | the single source of state: goals, approvals, reviews, adoptions |
| `story-roadmap/…/evidence/runs/<run>/`      | the host only, at adoption                                                                         | the verified candidate and a manifest                            |
| `.bungo/`                                   | the host only                                                                                      | config, run states, frozen candidates (runtime)                  |
| `<runs root>/<run>/attempts/<n>/candidate/` | the worker                                                                                         | the only place a worker's files are read from                    |

A worker's cwd is an isolated run dir outside the project. Goals and approvals can only be recorded by a command that needs a person at a terminal; nothing a worker writes is ever read as one. Agents never write `story-rules/`: an agent's setup work is a candidate like any other, and the host writes what follows from it (section 2, D-3).

### Model choice is the project's

Which agent, model and effort does a role's work is configuration of each project, in the `routing` block of its own `story-rules` layers: `<role>`, `<stage>.<role>`, and `setup.<role>` for setup work. bungo only reads it. There is no default route and no fallback, and the code names no model as a route (the only model words in the source are the ones the voice lint looks for). A role with no route is not dispatched (`no_route`, exit 2, nothing started, nothing written), a route with a blank kind, model or effort is a config error, and an agent kind without an adapter is refused, never replaced. (Owner decision, 2026-12-01.)
Code: `composeRules`, `setupRoute`, `parseLayer` (`src/core/compose.ts`); `cmdRun`, `setupAssist` (`src/host/commands.ts`); `adapterFor` (`src/adapters/index.ts`). Tests: `tests/routing.test.ts` (5 tests), "model choice belongs to the project" in `tests/core/setup.test.ts`, "routing is a value…" in `tests/core/compose.test.ts`.

### The scoring standard and the round cap are the project's too

What a draft is scored against, and how many failed review rounds send it back before a person takes over, are configuration of each project in the same sense as routing. The standard is read from `story-rules/setup/standard.json` and the cap from `review_loop.max_rounds` in the rules layers. bungo has neither: no default bars, no benchmark name, no threshold, no fallback number. A scored stage with no standard is not dispatched (`no_standard`, exit 2), and a review with no cap is not dispatched (`no_round_cap`, exit 2). D-4 has the details. (Owner decision, 2026-12-01.)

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

**Contradiction check.** A reviewer run gets the locked voice and every locked principles and route skill, and reports contradictions by quoting both sentences; a flag whose quotes are not in the files, or a check whose skills changed while it ran, is rejected. Flags are recorded in `story-rules/setup/voice-check.json` at collect (raising a flag needs no confirmation; deciding one does). A flag is identified by its two sentences. A live, undecided flag blocks composing the voice and confirming it. `bungo setup decide --flag <id>` records the person's decision in their words, and the same pair is not flagged again unless either wording changes; rewording a sentence ends its flag. A later check cannot make a live flag disappear. → `flagStatuses`, `mergeFlags`, `checkSetup`; tests "contradictions between the voice and principles or route skills".

**The check is required (owner answer for 0.2.0).** In 0.1.0 a check that was never run, or was out of date, only warned. It now blocks: once setup has a confirmed voice, copy, script and social work is not composed until a check is on record that covers the voice and every principles and route skill exactly as they are locked now. The two cases have their own codes, `voice_check_missing` and `voice_check_stale` (exit 3), and the message names the commands to run. A voice with nothing to be compared with (no principles or route skill is locked) is not held up, because that check cannot be run. A project that never ran setup is still let through with a warning (answer 8). → `voiceCheckState` in `src/core/setup.ts`, `checkSetup` in `src/host/setup.ts`; tests "a voice check that was never run, or is out of date, blocks copy and says what to run" and "a voice with nothing to be compared with…" in `tests/host/lock-setup.test.ts`.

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

## 3. Review findings → decisions

Numbers and titles follow the review.

### High

**1. Write boundary relies on agent flags the reference repo forbids — fixed (host-verified); prevention at OS level not yet.**
The boundary does not depend on any agent flag. Adapters pass no sandbox flag by default. Workers get an isolated cwd outside the project and one candidate dir per attempt. At collect the host lists the candidate dir without following links and rejects symlinks, hard links, special files, subdirectories, path escapes, unexpected, missing and oversized files; then copies the verified files into host-owned storage and re-hashes the copy. Only `adopt`, `goal`, `approve`, `lock` and `setup` write protected state, and they refuse to run inside a worker's environment. The host also notices a ledger file that changed during a run without a host write.
Code: `verifyCandidate` (`src/core/contracts.ts`), `scanDir`/`copyFiles` (`src/host/fsio.ts`), `cmdCollect`/`cmdAdopt` (`src/host/commands.ts`), `requireHost` (`src/host/human.ts`), `SCRUBBED_ENV` (`src/adapters/index.ts`). Tests: "write boundary is enforced by the host" (9 tests).
Open: nothing stops a worker process from writing elsewhere on disk or calling hc itself; the host only refuses to read or adopt it. hc variables are blanked in the worker's environment, and the "worker cannot list terminals" probe the review asked for is not implemented.

**2. stage / role / step keys have no mapping — fixed.**
One model (section 1). Skills attach per role: `stages.<stage>.roles.<role>.skills`. Routing keys are `<role>` or `<stage>.<role>`. Unknown stages, unknown roles and roles that do not belong to the stage are config errors, so `research` vs `researcher` cannot pass silently. Terminal names and labels carry stage, role and attempt.
Code: `src/core/model.ts`, `parseLayer`/`composeRules` (`src/core/compose.ts`). Tests: `tests/core/model.test.ts` "stage -> roles -> work packets"; `tests/core/compose.test.ts` "unknown stages, roles…", "role settings apply only to that role".

**3. `run` is a long foreground command with no way back in — fixed.**
`run` saves the intent, hands the packet to hc and returns at once (exit 3, run id). `status` reads local state. `collect` (alias `resume`) reconciles with hc by label, checks the candidate and is safe to repeat. `adopt --expect <revision>` is a separate step. `next` reports a run in flight from local state and never connects to hc; `run --dry-run` connects to nothing and writes nothing. A dropped connection while starting becomes `delivery_uncertain` and is reconciled, never re-sent.
Code: `cmdRun`, `cmdStatus`, `cmdCollect`, `cmdAdopt`; `src/host/runs.ts`. Tests: "run returns at once and can be picked up again" (8 tests), "next is a pure preview".

**4. A revision round can pick up the previous round's result — fixed.**
Every attempt has an identity: run id + round + attempt + nonce + packet digest, and its own candidate dir. `result.json` must repeat all five; anything else is rejected. Each round runs in a fresh terminal, so a stale `done` from an earlier turn cannot be mistaken for the new one, and completion is judged from the result file for this attempt. Inputs are digested; a held run whose inputs changed cannot be adopted (exit 4).
Code: `validateResult`, `attemptId`, `judgeCompletion` (`src/core/contracts.ts`); `expectedInputs`, `adoptionProblems` (`src/core/next.ts`). Tests: "result identity: …" (7 tests).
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

**12. Template vs direct argv — partial.** Direct argv is the one path. The run state and the evidence manifest record the argv that was sent, built from the route in the packet. hc templates are not used. hc's `first_message` answer is saved in the run state, but nothing acts on `sent: false` yet; in practice a missing first message shows up as a run that never produces the result file carrying the attempt's nonce.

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

**19. `--skills` clashes with "print the manual" — fixed.** Selection is `--with`; `bungo --skill` prints the operating manual.

### Pitfalls listed by the review

| Pitfall                                           | Status                                                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Evidence grows with a copy of every skill per run | fixed: evidence holds the candidate and a manifest of digests; skills are not copied            |
| RPC logs could capture secrets from `env`         | not applicable yet: no RPC log is written; the only `env` sent blanks variables                 |
| `--expect` only protects one checkout             | not yet                                                                                         |
| A second routing source for production work       | not yet (production is out of scope)                                                            |
| Terminals stay after adoption                     | not yet: the host does not kill or remove terminals                                             |
| Three digests for one third-party skill           | not yet                                                                                         |
| Reading files while they are still written        | handled locally: collect waits while the agent reports "working", and re-hashes the frozen copy |

## 4. Status at 0.2.0

| Item                                                        | Status  | What is missing                                                                                             |
| ----------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| 1. Write boundary relies on agent flags                     | fixed   | host-verified only; nothing at OS level stops a worker writing elsewhere; the "cannot list terminals" probe |
| 2. stage / role / step keys                                 | fixed   |                                                                                                             |
| 3. `run` as a long foreground command                       | fixed   |                                                                                                             |
| 4. A revision round picking up the previous result          | fixed   | revising inside the same terminal is not offered                                                            |
| 5. Skill inventory against an old checkout                  | fixed   |                                                                                                             |
| 6. Locking with cross-skill references                      | fixed   |                                                                                                             |
| 7. The agent loads more than bungo records                  | partial | a mode for work that must run inside the channel repo, next to that repo's own router                       |
| 8. Lock lifecycle and ownership                             | fixed   | reusing the reference repo's third-party lock; a lock update flow through review                            |
| 9. Rules dir name                                           | fixed   |                                                                                                             |
| 10. Three axes vs five layers                               | partial | the mapping is a proposal in the inventory; it has not been applied to the reference skill set              |
| 11. Paragraph-level overrides                               | not yet | composition works on whole skills                                                                           |
| 12. Template vs direct argv                                 | partial | nothing acts on hc's `first_message.sent: false`                                                            |
| 13. Agents that report no status                            | fixed   |                                                                                                             |
| 14. `--skills` semantics and hard skills                    | fixed   |                                                                                                             |
| 15. Skills in the settings schema; naming a style           | partial | the other per-stage settings of the design draft                                                            |
| 16. Independent review as a switch                          | fixed   |                                                                                                             |
| 17. Gates that live in issue labels and the editor's words  | not yet | bungo reads only its ledger                                                                                 |
| 18. Small contradictions                                    | partial | production steps are not stages; work done by the caller itself cannot be recorded                          |
| 19. `--skills` vs "print the manual"                        | fixed   |                                                                                                             |
| D-1. The goal comes from the person; no fixed types         | fixed   | a TTY is the signal that a person typed it                                                                  |
| D-2. The system recommends; the person confirms or tweaks   | partial | a tweak is recorded as words; it is not turned into a new adopted text                                      |
| D-3. Agent-assisted setup flow                              | fixed   |                                                                                                             |
| D-3. Sample lines reviewed before the person sees them      | fixed   |                                                                                                             |
| D-3. Voice log: proposed, confirmed, host-written           | fixed   | skipped proposals come back                                                                                 |
| D-3. Voice update only after three same-direction entries   | fixed   | bungo says an update is due; the person writes the new text                                                 |
| D-3. Contradiction check between voice and principles/route | fixed   | since 0.2.0 a missing or out-of-date check blocks; whether a contradiction is found depends on the reviewer |
| D-3. Voice as a locked style skill; axis lint; default goal | fixed   | "keep the old result anyway" after a voice change; several brands in one repo                               |
| Model routing is per-project configuration                  | fixed   |                                                                                                             |
| D-4. The scoring standard is per-project; no default        | fixed   | one standard per project; only the copy stage is scored                                                     |
| D-4. Recommend flow: propose, review, person chooses        | fixed   | a person can keep, drop or reword bars, not add one                                                         |
| D-4. Data-backed bars need real evidence                    | partial | the host checks that evidence points at a source the research recorded, not that it was really fetched      |
| D-4. Review loop with the notes going back                  | fixed   |                                                                                                             |
| D-4. Round cap is the project's; hand-off at the cap        | partial | the hand-off is a stop with the notes; no command takes the draft further                                   |
| D-4. Passing the loop is not an approval                    | fixed   |                                                                                                             |
| Pitfalls listed by the review                               | partial | see the table in section 3                                                                                  |

## 5. Known limits

What is true of 0.2.0 and easy to assume otherwise:

- **hc has not been driven for real.** The stdio JSON-RPC client is tested against an in-memory transport and a fake client only. It has not been run against a live hc core, so the method names, the answer shapes and the reconcile-by-label path are unproven outside the tests.
- **The agent CLIs have not been driven for real either.** Each adapter's argv is checked by unit tests against what this repo believes the CLI accepts, not by starting `claude`, `codex` or `agy`.
- **The write boundary is checked, not enforced.** The host refuses to read or adopt anything outside an attempt's candidate dir. Nothing at OS level stops a worker process from writing elsewhere or from calling hc itself; hc variables are only blanked in its environment.
- **A TTY is the signal for "a person typed this".** Together with the host-only environment check it makes recording a goal, an approval or a setup answer by accident hard. It is not proof of a human.
- **Repo mode is missing (item 7).** Agents run in an isolated run dir. Work that has to run inside the channel repo, where the agent would also load that repo's own instructions, is refused or warned about, not supported.
- **No Grok adapter.** Adapters exist for `claude`, `codex` and `agy`. An unknown agent is an error, never a substitution.
- **No model is ever chosen by bungo.** A project that has not written `routing` for a role cannot dispatch it. That is intended; it also means there is no quick start without writing a rules layer.
- **No scaffolding.** There is no `init`: `story-rules/`, the layers, `skill-sources.json` and each story file in `story-ledger/stories/` are created by hand. `tests/fixtures/sample-project` shows the shape.
- **`published` and `learned` are not driven**, and bungo publishes nothing.
- **No scoring standard and no round cap come with bungo.** A project that has not chosen a standard cannot start copy work, and one that has not set `review_loop.max_rounds` cannot dispatch any review. That is intended; like routing, it means there is no quick start. A project that used 0.1.0 has to add both, and copy work in flight from 0.1.0 is stale.
- **The scoring loop has not been run with real agents.** It is tested with a fake agent that writes well-formed scores. How well a real reviewer scores against a bar, and whether a real researcher fetches the data a bar asks for, is unproven.
- **Evidence is checked for where it points, not for whether it is true.** A data-backed bar passes only with evidence that names a source the reviewed research recorded. The host cannot tell whether that research run really fetched the data. Limits of D-4 lists the rest: one standard per project, only the copy stage scored, no way to add a bar at the terminal.
- **Handing a draft to a person is a stop.** At the cap the step is `blocked` and says where the reviewer's notes are. Nothing in the CLI lifts it; the person raises the cap in the rules layer, changes the goal or the standard, or works outside bungo. The count of failed rounds does not start over.
- **The attempt cap is still fixed** at 2 failed attempts per round. It guards against retrying a broken run and is not the review loop's cap. Setup tasks have no cap: each one is started by an explicit command.
- **A standard written by hand is accepted.** Like a layer, `story-rules/setup/standard.json` can be written by a person; bungo reports that it carries no record of being chosen at a terminal and uses it.
- **Setup limits** are listed under D-3: the new voice text is the person's to write, a contradiction is found only if the reviewing agent finds it, and the keyword lint matches wording, not meaning.
- **A recommendation tweak stays words (D-2).** The next stage's writer receives the adopted recommendation and the person's words; bungo does not merge them.
- **Local only.** No remote hosts, no hc events or framed mode. The client uses line-delimited JSON-RPC and the methods `hello`, `terminal.run`, `terminal.get`, `terminal.list` (plus `read`, `interrupt`, `kill`, unused by commands so far). Terminals are not killed or removed after adoption.
- **`--expect` protects one checkout.** Two checkouts of the same project can both adopt.
- **Rule files are JSON only.** YAML authoring is not offered.
- **Not published as a package.** `dist/cli.mjs` is built locally with `npx vp pack`.

## 6. Toolchain

The project is a Vite+ project (`vite-plus` 1.8.0 as a dev dependency, run through `npx vp`): `vp pack` builds `src/cli.ts` into the single file `dist/cli.mjs`, `vp test` runs the tests, `vp check` formats, lints and type-checks. Configuration is in `vite.config.ts`.

The version has one value. `package.json` holds it, `VERSION` in `src/cli.ts` repeats it for `bungo --version`, and a test (`tests/version.test.ts`) fails when the two, or the top entry of `CHANGELOG.md`, disagree.
