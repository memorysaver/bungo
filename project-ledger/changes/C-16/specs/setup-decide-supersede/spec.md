## ADDED Requirements

### Requirement: A decided flag is refused without --supersede
`bungo setup decide --flag <id prefix>` on a flag that already has a decision SHALL be refused with `flag_decided`, exit 2, and record nothing. The message SHALL name the decision on record (its id, where it was said, when, the words) and the exact command to revise it, and `error.details` SHALL carry `flag_id`, `decision` and `command`. A first decision SHALL be recorded and printed exactly as before: the same record fields, with no `supersedes`, the same output and exit code.

#### Scenario: decided-flag-refused
- **GIVEN** a contradiction flag the person has already decided
- **WHEN** `bungo setup decide --flag <id prefix>` is relayed without `--supersede`
- **THEN** it exits 2 with `flag_decided`, names the decision on record and the command with `--supersede`, and records nothing

#### Scenario: first-decision-unchanged
- **GIVEN** a live, undecided flag
- **WHEN** the person decides it
- **THEN** the decision is recorded with the same fields as before and no `supersedes`

### Requirement: --supersede appends a revision and keeps the earlier one
`bungo setup decide --flag <id prefix> --supersede`, typed at a terminal or relayed with `--relayed-from` and `--verbatim`, SHALL append a new decision with `supersedes`, the id of the decision it replaces. The earlier record SHALL stay in `voice-check-decisions.json` byte for byte. For each flag the latest decision SHALL be current and every earlier one superseded, so a second revision supersedes the current one. `--supersede` on a flag with no decision SHALL be refused with `flag_not_decided`, exit 2, naming the command without the option.

#### Scenario: revision-appended
- **GIVEN** a decided flag
- **WHEN** `bungo setup decide --flag <id prefix> --supersede --relayed-from <where> --verbatim "<their words>"` is run
- **THEN** a new decision with `supersedes` naming the earlier one is appended, the earlier record is unchanged, and the new one is current

#### Scenario: second-revision-supersedes-current
- **GIVEN** a flag whose decision was revised once
- **WHEN** it is revised again with `--supersede`
- **THEN** the new decision supersedes the current one, not the first

#### Scenario: supersede-on-undecided-refused
- **GIVEN** a flag with no decision
- **WHEN** `bungo setup decide --flag <id prefix> --supersede` is run
- **THEN** it exits 2 with `flag_not_decided` and records nothing

### Requirement: A flag whose sentence is gone can still be decided
A flag SHALL be looked up in the voice check on record and in the person's decisions, not only in the files as they are now, with a live, undecided flag matched first. An undecided flag whose sentence was reworded or removed SHALL be decidable, and a decided flag SHALL be found for a revision also when a later check dropped it from `voice-check.json`.

#### Scenario: reworded-sentence-decidable
- **GIVEN** an undecided flag on record whose sentence was since reworded in the skill file
- **WHEN** `bungo setup decide --flag <id prefix>` is relayed with the person's words
- **THEN** the decision is recorded and not refused as `flag_not_found`

### Requirement: setup status shows current and superseded decisions
`bungo setup status` SHALL list every decision with its state (`current` or `superseded`, with `supersedes` and `superseded_by`) and print one line for each revised decision naming which id is current and what it supersedes. A superseded decision SHALL NOT count as open, and only the current decision's words MAY go to the voice log.

#### Scenario: status-lists-states
- **GIVEN** a flag decided and then revised with `--supersede`
- **WHEN** `bungo setup status` is run
- **THEN** the first decision is listed as `superseded`, the revision as `current`, and a line says which id is current and what it supersedes
