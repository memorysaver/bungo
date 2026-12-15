## ADDED Requirements

### Requirement: draft.left_out is only the current list
`draft.left_out` of `bungo next` and `bungo story show` SHALL be the latest round's list while that round waits for the person (`feel`), at the cap (`cap`) or as accepted (`accepted`). Once the person has reacted and a new round is next (`next: "draft"`), it SHALL be null. Once a later round exists, only its list SHALL be shown; `round --json` and the `draft` record keep `left_out` as a fact of their own round.

#### Scenario: left-out-shown-while-round-waits
- **GIVEN** a round that left gaps out and waits for the person's reaction
- **WHEN** `bungo next --json` is run
- **THEN** `draft.left_out` holds that round's gaps

#### Scenario: left-out-null-once-next-round-is-due
- **GIVEN** a round that left gaps out, and the person has reacted to it
- **WHEN** `bungo next --json` is run and its `next` is `draft`
- **THEN** `draft.left_out` is null

### Requirement: An earlier round's list is shown as history
When a new round is next, the earlier round's list SHALL be `draft.previous_left_out`, with the same fields (`round`, `draft`, `because`, `gaps`) plus `material_added_since`, the names of the story's material attached after that round was recorded. The text SHALL say it as history ("History: round N left out K gap(s), given the material it had then. Not an instruction for the next round"), list the gaps without the `✗` of the `LEFT OUT` block, and name the material attached since, or say that none was and how to attach some.

#### Scenario: previous-list-is-history-with-new-material
- **GIVEN** round 1 left gaps out, the person reacted, and a file was attached afterwards
- **WHEN** `bungo next` or `bungo story show` is run
- **THEN** the gaps appear under `draft.previous_left_out` with that file in `material_added_since`, and the text labels them as history, not as an instruction for the next round

#### Scenario: no-material-since-says-how-to-add
- **GIVEN** round 1 left gaps out, the person reacted, and nothing was attached afterwards
- **WHEN** `bungo next` is run
- **THEN** the history text says no material was attached since and how to attach some before the next round

### Requirement: The next brief looks every claim up again
When the next round's brief is handed the previous round's material check, it SHALL be told that the check is history: look every claim up again in the material as it is now, and carry no gap over only because that round had it. The writer's gaps SHALL come only from its own round's brief.

#### Scenario: earlier-gap-not-in-next-writer-prompt
- **GIVEN** a gap left out in round 1, and material attached since that explains it
- **WHEN** round 2 is written and its brief finds the claim explained
- **THEN** round 2's writer prompt does not list that gap as one to leave out
