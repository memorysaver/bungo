## ADDED Requirements

### Requirement: bungo next answers without a story named
`bungo next` SHALL take `--story` as optional. Without it, in a project with exactly one story it SHALL answer for that story and say so (`story_from: only-story` in `--json`, `option` when the story was named); with more than one it SHALL exit 2 (`missing_option`), list the stories in its message and in `error.details.stories`, and answer for none. Where no project is laid out in the folder or any parent, and where the project has no story, it SHALL exit 0, give `story: null`, and name the one command that comes first in its text, in `recommended` and in `next_action.command`: `bungo init --brand <brand>` (with `project: null` and `next_action.kind: init`), or `bungo story add --story <id>` (`next_action.kind: story`). With `--story` named and no project it SHALL refuse as before.

#### Scenario: next-no-project
- **GIVEN** a folder with no `story-rules/` in it or any parent
- **WHEN** `bungo next` is run with no `--story`
- **THEN** it exits 0, names `bungo init --brand <brand>` in its text, in `recommended` and in `next_action.command`, and says nothing of `--story` being required

#### Scenario: next-only-story
- **GIVEN** a project as `bungo init --brand <brand>` leaves it
- **WHEN** `bungo next` is run with no `--story`
- **THEN** it answers for `first-story`, says that it is the project's only story, and gives `story_from: only-story`; with `--story first-story` it gives the same `recommended` and `story_from: option`

#### Scenario: next-several-stories
- **GIVEN** a project with two stories
- **WHEN** `bungo next` is run with no `--story`
- **THEN** it exits 2 with `missing_option`, both ids in the message and in `error.details.stories`, and the form `bungo next --story <id>`

#### Scenario: next-no-story
- **GIVEN** a project whose only story file is gone
- **WHEN** `bungo next` is run with no `--story`
- **THEN** it exits 0 with `story: null` and `bungo story add --story <id>` in `recommended` and `next_action.command`

### Requirement: init and next give the setup of a first round in one order
What a first round needs SHALL have one order: a goal, the routes a round needs, the round cap, a topic or material. `bungo init` SHALL print its next steps in that order (leaving out what it was given or recorded itself), then what is optional (skills and `bungo lock`, genres), then the round and the reaction. `bungo next` SHALL name what is still missing in the same order and, for each of the four, in the words `init` printed.

#### Scenario: one-order
- **GIVEN** a project as `bungo init --brand <brand>` leaves it, with nobody at a terminal
- **WHEN** `bungo next --json` is run
- **THEN** `draft.blockers` has the ids `goal`, `routes`, `round_cap`, `topic` in that order, their messages are the first four of init's `next_steps` word for word, the step on skills and `bungo lock` comes after the topic and before the round, and the text of `next` numbers the four in that order

#### Scenario: goal-recorded-at-init
- **GIVEN** a person at a terminal who records the project's goal while `bungo init` runs
- **WHEN** `bungo next --json` is run
- **THEN** the blockers are `routes`, `round_cap`, `topic`, and they are the first three of init's `next_steps`

### Requirement: With no goal of the project, its goal is what next asks for
Where neither the story nor the project has a goal, `bungo next` SHALL name `bungo setup goal` as what comes first: in its text (`Next: bungo setup goal`), in `recommended`, and in `next_action.command`, where the staged path's goal gate SHALL carry the five questions and, as `alternative`, the command that records this piece's own goal. The text SHALL name the command for this piece alone after the project's, never before it.

#### Scenario: project-goal-first
- **GIVEN** a project as `bungo init --brand <brand>` leaves it
- **WHEN** `bungo next` is run, as text and with `--json`
- **THEN** `recommended` is `bungo setup goal`; `next_action` is the `goal-confirmed` gate with `command: bungo setup goal`, five questions and `alternative: bungo goal --story first-story --stage copy`; `draft.goal` is null; and the text has `Next: bungo setup goal` and names `bungo goal --story first-story` only after it, as the way for this piece alone

### Requirement: A round is recommended only when bungo draft would write it
While a round is what the draft loop has next, `bungo next` SHALL find out what `bungo draft` would refuse it for and SHALL give all of it at once: the goal, the routes, the round cap, the fill caps where the fill module is on, and the topic or material, each looked up by itself; and, when none of these is missing, whatever assembling the round as `bungo draft --dry-run` does is refused for, as one blocker with draft's own code and message. In `--json` this SHALL be `draft.runnable` and `draft.blockers`, each blocker with `id` (`goal`, `routes`, `round_cap`, `fill_cap`, `topic`, `other`), `code`, `message` and, where a command gives the thing, `command`. With a blocker, `recommended` SHALL be the first blocker's command, or null where there is none (a route and a cap are written into a rules layer), and never `bungo draft`; the text SHALL say that a round cannot be written yet, number what it needs, name the round after it and end the list with `Next:`. A workflow on record SHALL NOT supply a recommendation in its place. `bungo setup goal` SHALL end with what comes next: for a project with one story whose next step is a round, `bungo draft --story <id>` when nothing is missing, else the same list; with several stories, `bungo next --story <id>`; with none, `bungo story add --story <id>`. `bungo next` SHALL still read only.

#### Scenario: draft-not-recommended
- **GIVEN** a new project whose goal was just recorded with `bungo setup goal`
- **WHEN** `bungo next` is run, as text and with `--json`
- **THEN** the output of `bungo setup goal` has no `Next: bungo draft` and lists the routes, the round cap and the topic; `next` gives the same three as `draft.blockers`, `draft.runnable: false` and `recommended: null`; and its text says `Then: bungo draft --story first-story` after the list, not `To write one`

#### Scenario: blockers-leave-one-by-one
- **GIVEN** that project
- **WHEN** the routes are filled in, then the round cap, then the topic
- **THEN** the blockers are `round_cap` and `topic`, then `topic` with `recommended` the `bungo story topic` command, then none with `draft.runnable: true` and `recommended: bungo draft --story first-story`; `bungo draft --dry-run` then exits 0, and `bungo setup goal`, said again, ends with `Next: bungo draft --story first-story`

#### Scenario: other-blocker
- **GIVEN** a project with a goal, a cap and a topic, whose writer's route names an agent bungo has no adapter for
- **WHEN** `bungo next --json` is run
- **THEN** `draft.runnable` is false, `recommended` is null and the one blocker has the id `other`

### Requirement: The project's goal confirms the goal gate
The project's default goal, when a person gave it, SHALL be the goal of every piece that has none of its own, on the staged path as in the draft loop: the `goal-confirmed` gate SHALL be satisfied by it, the stage's roles SHALL be dispatched with it, and the stage's inputs and seal SHALL carry it. A goal of the piece's own SHALL take its place, and work built on the other goal SHALL then be stale. A setup file that cannot be read SHALL leave the gate asking for the piece's own goal.

#### Scenario: project-goal-confirms-gate
- **GIVEN** a new project whose goal was recorded with `bungo setup goal`, and a project with a staged path that is set up and the same
- **WHEN** `bungo next --json` is run in each
- **THEN** the copy stage's `goal-confirmed` is `satisfied: true`, `next_action` is no goal gate and holds no questions, `draft.goal` is `project-default`, and nothing in the first answer names `bungo goal --story first-story --stage copy`

#### Scenario: own-goal-takes-its-place
- **GIVEN** a staged path that is set up, the project's goal, and then a goal recorded for the piece with `bungo goal`
- **WHEN** `bungo next` is run after each
- **THEN** both times the staged path stands at its first role and asks for no goal

### Requirement: bungo setup goal says what a language is and keeps the answers it is given
The question on the language SHALL say what an answer looks like: a locale code or the language's name, for example en-US, zh-TW, English, 繁體中文. The help of `bungo setup`, the question asked at a terminal and every refusal for a missing language SHALL say so. The words SHALL be kept as given, and none SHALL be refused for its form. When a relayed goal lacks an answer that the project has no goal to keep it from, the goal SHALL NOT be recorded (`goal_incomplete`, exit 2), and the answers that were given SHALL be kept word for word in `story-rules/setup/goal-partial.json` with the keys still missing and the relay's source; the refusal SHALL name every missing answer, the answers kept, the file, and the relayed form for the missing ones only (`error.details`: `missing`, `kept`, `partial`). A later relay SHALL take the kept answers for those it does not give, SHALL replace a kept answer it gives again, and, once all five are there, SHALL record the goal with `kept_partial` (the keys, and the source and time of the earlier relay) and remove the file. At a terminal the kept channel and language SHALL NOT be asked for again and the kept answers SHALL be offered to keep. Nothing SHALL read the partial file as a goal, and `bungo setup status` SHALL say that it waits and what is missing.

#### Scenario: language-format
- **GIVEN** a new project
- **WHEN** `bungo setup --help` is read, the goal is asked for at a terminal, and a blank language is typed
- **THEN** the help and the question hold "en-US, zh-TW, English, 繁體中文", and the blank answer is refused with exit 3 and the same words

#### Scenario: partial-kept
- **GIVEN** a new project and a relayed `bungo setup goal` with the channel and the three answers and no language
- **WHEN** it is run
- **THEN** it exits 2 with `goal_incomplete`, names `--language`, the format and the form that relays only the language, does not say that nothing was recorded, gives `missing`, `kept` and `partial` in `error.details`, writes no `goal.json`, and `goal-partial.json` holds the four answers word for word; `draft.goal` of `next` is still null

#### Scenario: partial-completed
- **GIVEN** that project
- **WHEN** `bungo setup goal --relayed-from <where> --language 繁體中文` is run
- **THEN** it exits 0, says which answers were kept from what was relayed before, `goal.json` holds all five and `kept_partial` with the four keys, the partial file is gone, and `draft.goal` is `project-default`

#### Scenario: partial-replaced
- **GIVEN** a relay with two answers missing, then one that gives one of them and the channel again
- **WHEN** each is run
- **THEN** the first names both missing answers, the second only the one still missing, the partial file holds the new channel, and `bungo setup status` names the file and the missing flag

#### Scenario: partial-at-terminal
- **GIVEN** four answers kept from a relay, and a person at a terminal
- **WHEN** `bungo setup goal` is run and they type the language and press Enter three times
- **THEN** the channel is not asked for, the goal holds the kept answers and the typed language, and the partial file is gone

### Requirement: bungo init writes the skills lock of a new project
`bungo init` SHALL write `story-rules/skills-lock.json` for a project it lays out, as `bungo lock` writes it for the skills on disk, and SHALL list it among what it created. In a project that exists it SHALL leave the lock as it is.

#### Scenario: lock-at-init
- **GIVEN** a new project
- **WHEN** `bungo init` has run
- **THEN** the lock exists with no skills, `bungo lock --check` exits 0, and `bungo lock` writes the same bytes with nothing added, changed or removed

#### Scenario: lock-kept
- **GIVEN** a project whose lock was changed since
- **WHEN** `bungo init --story <id>` adds a story
- **THEN** the lock is not among what was created and is unchanged
