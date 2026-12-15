## ADDED Requirements

### Requirement: feel --run decides one held proposal
`bungo feel --story <id> --run <run id>` SHALL decide what one held run of the extractor proposed, with `--keep-text`, `--edit-text`, `--add` or `--no-entries`, typed at a terminal or relayed with `--relayed-from` and `--verbatim`, whatever the loop is doing, also after the piece is accepted. It SHALL record no reaction, so an accepted piece stays accepted and no round is written; kept entries reach the voice log for later pieces.

#### Scenario: decide-held-run-after-accept
- **GIVEN** a story whose piece is accepted and a held, undecided run of the extractor
- **WHEN** `bungo feel --story <id> --run <run id> --keep-text "<entry as shown>" --relayed-from <where> --verbatim "<their words>"` is run
- **THEN** the entry is kept, no reaction is recorded, and the piece stays accepted

#### Scenario: no-entries-names-held-runs
- **GIVEN** a story with held, undecided runs of the extractor and no open reaction to decide
- **WHEN** `bungo feel --story <id> --no-entries` is run without `--run`
- **THEN** it is refused with `no_entries_to_decide`, naming each held, undecided run and the exact `--run` and `--drop` commands

### Requirement: feel --run --drop sets a held proposal aside
`bungo feel --story <id> --run <run id> --drop --relayed-from <where> --verbatim "<their words>"` SHALL write a feedback record with status `dropped`, no entries, the person's words and source, and set the run's state to `dropped`. A dropped record SHALL give the next round no feedback, and SHALL NOT reopen an accepted piece.

#### Scenario: drop-records-dropped
- **GIVEN** a held, undecided run of the extractor for a story
- **WHEN** it is dropped with `--run`, `--drop`, `--relayed-from` and `--verbatim`
- **THEN** a feedback record with status `dropped` and the person's words is written, the run's state is `dropped`, and no reaction is recorded

### Requirement: Malformed or wrong --run and --drop calls are refused
`--drop` without `--run` SHALL be refused with `drop_needs_run`, `--drop` with entry flags with `drop_with_entries`, and `--run` with `--direction` or a replay flag with `run_takes_no_reaction`, before anything is read. An unknown run SHALL be refused with `unknown_run`, a run that is not a held run of feel for the story with `run_not_held_feel`, and a decided one with `run_already_decided`, each listing the held runs. Nothing is recorded on a refusal.

#### Scenario: drop-needs-run
- **GIVEN** any story
- **WHEN** `bungo feel --story <id> --drop` is run without `--run`
- **THEN** it is refused with `drop_needs_run` and nothing is recorded

#### Scenario: run-already-decided
- **GIVEN** a run of the extractor whose proposal was already decided
- **WHEN** `bungo feel --story <id> --run <that run> --no-entries` is relayed
- **THEN** it is refused with `run_already_decided`, the held runs are listed, and nothing is recorded

#### Scenario: run-not-held-feel
- **GIVEN** a run id that belongs to another kind of run or another story
- **WHEN** `bungo feel --story <id> --run <that run> --drop` is relayed
- **THEN** it is refused with `run_not_held_feel` and nothing is recorded

### Requirement: The setup reviewer falls back to copy.reviewer
`bungo setup assist` SHALL route the setup reviewer from the shared layer as `setup.reviewer`, then `reviewer`, then the project's `copy.reviewer`; an explicit `setup.reviewer` SHALL win. When the fallback is used it SHALL say so, and `--dry-run --json` SHALL carry `route_key`. No other setup role and no other stage falls back. With none of the keys set it SHALL stop with `no_route`, naming the keys looked up, `story-rules/layers/shared.json` and an example `setup.<role>` entry.

#### Scenario: falls-back-to-copy-reviewer
- **GIVEN** a shared layer that routes `copy.reviewer` and has no `setup.reviewer` and no `reviewer`
- **WHEN** `bungo setup assist voice-check --dry-run --json` is run
- **THEN** the reviewer is routed from `copy.reviewer`, the output says the fallback was used, and `route_key` is `copy.reviewer`

#### Scenario: explicit-setup-reviewer-wins
- **GIVEN** a shared layer that routes both `setup.reviewer` and `copy.reviewer`
- **WHEN** `bungo setup assist` routes the setup reviewer
- **THEN** the route of `setup.reviewer` is used

#### Scenario: no-reviewer-route
- **GIVEN** a shared layer with none of `setup.reviewer`, `reviewer` or `copy.reviewer`
- **WHEN** `bungo setup assist voice-check` is run
- **THEN** it stops with `no_route`, naming the keys looked up and `story-rules/layers/shared.json`, and dispatches nothing
