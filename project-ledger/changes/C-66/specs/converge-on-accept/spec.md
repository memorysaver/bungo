## ADDED Requirements

### Requirement: Accepting a piece takes the person's words to a reviewed proposal
After an acceptance of a variant, the person's own text or a rewrite is on the ledger, `bungo accept` SHALL take every word of the person's that no principles update answered, what they said on accepting included, to a principles proposal and its independent review, and print what the person decides. It SHALL change no principle. An acceptance without words SHALL add none. Where `compounding.propose_on_accept` is false, or is not set and `offer_on_iterate` is false, it SHALL do none of this.

#### Scenario: accept-proposes
- **GIVEN** a round with a reaction
- **WHEN** the person accepts a variant and says why
- **THEN** a proposal is made from both, reviewed by another run, and printed with the text of each edit and the relayed form of the answer; the skill files are unchanged

#### Scenario: switched-off
- **GIVEN** a project whose layers set `propose_on_accept` to false
- **WHEN** a piece is accepted
- **THEN** no agent is started

### Requirement: The acceptance never depends on the proposal
The acceptance SHALL be on the ledger before any agent is started, and the command SHALL say so and name `bungo setup converge` before it waits. Whatever fails after that SHALL be printed with that command, and SHALL leave the exit code 0 and the acceptance as it is.

#### Scenario: accept-stands
- **GIVEN** a proposal that is rejected, a reviewer that leaves nothing, or an hc that cannot be reached
- **WHEN** a piece is accepted
- **THEN** the acceptance is on record, the exit code is 0, and the output says what failed and what goes on

### Requirement: One command converges, from wherever it stopped
`bungo setup converge` SHALL wait for a run under way, have an unreviewed proposal reviewed, or make a new proposal and have it reviewed, with at most one proposal and one review, and print what the person decides.

#### Scenario: one-command
- **GIVEN** a proposal whose review left no result
- **WHEN** `bungo setup converge` is run until the review is in
- **THEN** no second proposal is made

### Requirement: What is missing is named at once
Before any agent is started, every missing route, a missing principles file and a lock that does not hold SHALL be named together. `bungo setup converge` SHALL lay out, register, compose and lock an empty principles file in a project with no skill on the principles axis, where that is all that is missing; `bungo accept` SHALL NOT.

#### Scenario: missing-at-once
- **GIVEN** a project with no `setup.writer` route and a principle skill that drifted
- **WHEN** a piece is accepted
- **THEN** both are named, and no agent is started

#### Scenario: first-principles-file
- **GIVEN** a new project with its routes filled in and no principles
- **WHEN** a piece is accepted and `bungo setup converge` is run
- **THEN** an empty principles file is laid out and locked, and the proposal for it is printed

### Requirement: A kept edit is locked by the host
When the host writes an edit the person kept into a skill that was as locked before, it SHALL update that skill's lock entry and no other. Otherwise it SHALL name `bungo lock`.

#### Scenario: kept-and-locked
- **GIVEN** a reviewed proposal
- **WHEN** the person keeps an edit
- **THEN** the next round is written with it, with no command in between

#### Scenario: other-drift
- **GIVEN** another skill changed by hand
- **WHEN** the person keeps an edit
- **THEN** the lock still differs for that other skill

### Requirement: The person is not asked twice
No new proposal SHALL be made at an acceptance while one waits for the person's answer. An edit the person dropped SHALL be given to later proposals and reviews, and the same edit SHALL NOT be shown again unless it quotes words of the person's, found in what it rests on, that ask for it. Words that a proposal was given and that led to nothing to decide SHALL NOT start another by themselves, and `next` SHALL NOT bring them up.

#### Scenario: waiting
- **GIVEN** a reviewed proposal with no answer
- **WHEN** another piece is accepted
- **THEN** no agent is started, and the output says that the earlier one waits

#### Scenario: dropped-once
- **GIVEN** an edit the person dropped
- **WHEN** a later proposal makes the same edit
- **THEN** it is not shown, and with nothing else in it there is nothing to decide

#### Scenario: asked-again
- **GIVEN** that edit, and a reaction in which the person asks for it
- **WHEN** a later proposal makes it and quotes those words
- **THEN** it is shown, with the words that brought it back

#### Scenario: nothing-found
- **GIVEN** a proposal with no edits
- **WHEN** it is collected
- **THEN** no review is started, `next` is silent, and the words go along with the next proposal

### Requirement: A rewrite waits for the person's words
When the latest rewrite of the same style, person, base and episode is on record, and nothing of the person's nor any material is on record since, `bungo rewrite` SHALL refuse it (`rewrite_waiting_for_reaction`, exit 3) with the commands that relay their words and answer them. `--fresh` SHALL write it again.

#### Scenario: rewrite-unheard
- **GIVEN** a rewrite on record with no reaction
- **WHEN** the same command is run again
- **THEN** nothing is started; after `bungo feel --rewrite`, `--from-rewrite` is written, and with `--fresh` the same request is
