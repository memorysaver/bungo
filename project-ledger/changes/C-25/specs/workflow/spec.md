## ADDED Requirements

### Requirement: The process is derived from the ledger, deterministic and explained
`bungo workflow derive [--series <id>]` SHALL read the records of every non-cancelled story of the series (the series a story names; without `--series`, every story of the project) and write the stages they went through to `story-ledger/workflows/series/<id>.json` (`story-ledger/workflows/project.json` without `--series`), schema `bungo-workflow/v1`. A stage SHALL be one of bungo's own record kinds — `copy` (an acceptance of a variant or the person's own text by the person), `series-bible`, `rewrite:<style>` (a finished rewrite in that style), `cinematography`, `frame-sheet`, `rewrite-accepted`, `production-handoff`, `production-build`, `production-release` — each listed with the stories it was seen in and, per story, the ledger record it was first seen at. Every stage seen in at least one story SHALL be in the process; there SHALL be no threshold. The same stories SHALL give the same stages in the same order.

#### Scenario: derive-three-past-pieces
- **GIVEN** three stories of a series, each with accepted copy, a storyboard rewrite that filed a frame sheet, and a production handoff
- **WHEN** `bungo workflow derive --series <id>` runs
- **THEN** the series' workflow file lists copy, rewrite:storyboard, cinematography, frame-sheet and production-handoff, each seen in the three stories

### Requirement: The person edits the process in their own words, and edits survive every derive
`bungo workflow edit` SHALL take one change named by its flag (`--skip <stage>` with an optional `--story <id>`, `--restore <stage>`, or `--add <stage>` with `--after <stage>` or `--before <stage>`) and the person's exact words, typed at a terminal or relayed with `--relayed-from` and `--verbatim` or `--verbatim-file`, and SHALL keep the words unedited beside the change with their source. bungo SHALL NOT read a change out of the words. An edit without words SHALL be refused and record nothing, as SHALL an edit from a run's shell. A derive SHALL replace only what was derived and apply every edit again in the order it was made; an edit whose stage is not in the process SHALL be kept as dormant.

#### Scenario: skip-kept-across-derive
- **GIVEN** a workflow record and the person's relayed words asking to skip a stage for one piece
- **WHEN** `bungo workflow edit --skip <stage> --story <id>` records them and `bungo workflow derive` runs again
- **THEN** the edit is still on the record with the same words and change, and the skip still applies

#### Scenario: edit-without-words-refused
- **GIVEN** a workflow record and nobody at a terminal
- **WHEN** `bungo workflow edit --skip <stage>` runs without relayed words
- **THEN** it exits 3 with `needs_person` and records nothing

### Requirement: next recommends the next recorded stage and warns about a stage passed, without blocking
With a workflow record for the story's series (else the project), `bungo next` SHALL, where its `recommended` would be null, recommend the next stage of the process the piece has not reached and the person did not skip, with the piece's own ids, and SHALL warn for each stage earlier than the latest stage the piece reached that the piece lacks and the person did not skip, naming the stage and how many past pieces went through it. Counts SHALL leave out the piece itself. Without a record `next` SHALL recommend what it did before and only add a `workflow` key and, where it recommends nothing, a line naming `bungo workflow derive`. No command SHALL refuse anything because of the record; `bungo production handoff` SHALL still refuse a rewrite that is not on the story's ledger.

#### Scenario: next-after-accepted-variant
- **GIVEN** a workflow record whose past pieces went through rewrite:storyboard after copy
- **WHEN** `bungo next` runs for a fourth piece whose copy variant the person accepted
- **THEN** `recommended` is `bungo rewrite --story <id> --style storyboard`, not null

#### Scenario: warning-for-a-stage-passed
- **GIVEN** a fourth piece that reached the production handoff through a rewrite in another style
- **WHEN** `bungo next` runs for it
- **THEN** it warns that the piece went on past rewrite:storyboard without it, naming how many past pieces went through it, and blocks nothing

#### Scenario: skip-silences-the-warning
- **GIVEN** that warning
- **WHEN** the person's skip of rewrite:storyboard for that piece is recorded with their words
- **THEN** `bungo next` no longer warns about rewrite:storyboard and lists it as skipped by the person with their words

#### Scenario: handoff-requirement-unchanged
- **GIVEN** a story with no rewrite on its ledger
- **WHEN** `bungo production handoff` names a rewrite
- **THEN** it is refused with `unknown_rewrite` and records nothing
