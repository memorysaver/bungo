# Design decisions

This file records what the first implementation of bungo decided, and maps every finding of the 2026-12-01 design review to a decision and to the code and tests that carry it. `README.md` states the goals; this file states how they are met so far and what is still open.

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

### Who writes what

| Place                                       | Written by                                              | Holds                                                            |
| ------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| `story-rules/`                              | the host only (`bungo lock`, `bungo setup`), and people | rule layers, skill sources, skills lock, setup                   |
| `story-ledger/`                             | the host only                                           | the single source of state: goals, approvals, reviews, adoptions |
| `story-roadmap/…/evidence/runs/<run>/`      | the host only, at adoption                              | the verified candidate and a manifest                            |
| `.bungo/`                                   | the host only                                           | config, run states, frozen candidates (runtime)                  |
| `<runs root>/<run>/attempts/<n>/candidate/` | the worker                                              | the only place a worker's files are read from                    |

A worker's cwd is an isolated run dir outside the project. Goals and approvals can only be recorded by a command that needs a person at a terminal; nothing a worker writes is ever read as one.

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

### D-3: project setup, voice as a style skill, axis lint

A project is one channel and one language. Setup files live in `story-rules/setup/` and are written by the host from a person's words. The person leads; an agent only assists.

| Owner answer | Decision                                                                                                                                                     | Status                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1            | The keyword lint only flags. Only an unresolved flag blocks. "This sentence stays" is recorded per sentence and not flagged again until its wording changes. | fixed: `src/core/axislint.ts`, `checkSetup` in `src/host/setup.ts`, `bungo setup lint` / `keep`                                                                 |
| 2            | The project goal is a default; each piece still gets its own confirmation (Enter keeps a default, and the record says which answers were kept).              | fixed: `askAnswers`, `cmdGoal`, `bungo setup goal`                                                                                                              |
| 3            | Project = one channel + one language.                                                                                                                        | fixed as recorded fields in `setup/goal.json`; one setup per repo. Several brands in one repo: not yet                                                          |
| 4            | Path is `story-rules/setup/`.                                                                                                                                | fixed                                                                                                                                                           |
| 5            | The voice is a locked skill on the style axis. Changing it makes copy work stale, and it must be confirmed again.                                            | fixed: `bungo setup voice`, `voice_changed` blocker. "Keep the old result anyway": not yet. "Propose an update after three same-direction log entries": not yet |
| 6            | Voice-log entries are proposed by an agent as candidates, confirmed by the person, written by the host.                                                      | not yet                                                                                                                                                         |
| 7            | Contrasting sample lines pass independent review before the person sees them.                                                                                | not yet (needs the setup packets below)                                                                                                                         |
| 8            | Projects that never ran setup are allowed, with a warning.                                                                                                   | fixed: `checkSetup`; test "a project that never ran setup is allowed, with a warning"                                                                           |
| 9            | The goal file is JSON.                                                                                                                                       | fixed                                                                                                                                                           |

Once setup has started, the copy stage needs both the confirmed default goal and the confirmed voice, and the voice must be among the role's composed skills. → tests in `tests/host/lock-setup.test.ts` ("project setup: …").

Not yet for D-3: agent-assisted setup packets (sample lines to choose from, reviewed first), the voice-log, the three-entry update rule, contradiction checks between a voice and principles or route skills (the lint finds rule-like sentences by wording only), and `writer brief gets goal + voice body only` as a per-reader split of a skill.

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
`decisions/skill-inventory.md` is regenerated against the reference repo's main (`ih-*` names, commit cited) and the global folder, and lists today's conflicts, starting with the copy first-draft route.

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

**16. Independent review as a switch — fixed.** There is no switch. The gate is derived by core from the stage model; the packet only records it; `adopt` derives it again from the ledger and needs a passing review, from a different run, of exactly the candidate's bytes. Layer keys such as `independent_review` are rejected by name, and layers can only add gates and hard rules. Tests: "independent review is a gate in core" (4 tests), "required gates only grow…".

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

## 4. Other things not done yet

- `published` and `learned` stages; publishing itself.
- Remote hosts; hc events and framed mode. The client uses plain line-delimited JSON-RPC and the methods `hello`, `terminal.run`, `terminal.get`, `terminal.list` (plus `read`, `interrupt`, `kill`, unused by commands so far).
- Caps from configuration. Defaults are 3 review rounds and 2 attempts per round; absent never means unlimited.
- A Grok adapter. Adapters exist for `claude`, `codex` and `agy`; an unknown agent is an error, never a substitution.
- YAML authoring for rule files.

## 5. Toolchain

The project is a Vite+ project (`vite-plus` 1.8.0 as a dev dependency, run through `npx vp`): `vp pack` builds `src/cli.ts` into the single file `dist/cli.mjs`, `vp test` runs the tests, `vp check` formats, lints and type-checks. Configuration is in `vite.config.ts`.

Two sentences in `README.md` describe the state before this work and were left for the owner to update: the status line ("not yet implemented") and the line that names a different bundler.
