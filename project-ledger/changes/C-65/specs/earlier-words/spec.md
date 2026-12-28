## ADDED Requirements

### Requirement: Later steps are given what the person said earlier about the piece
The brief, write and review steps of a round, and the brief, rewrite, cinematography and align steps of a rewrite, SHALL be given every reaction and acceptance on the ledger for the piece, oldest first, unedited, each with what it was said about, except the one reaction the step answers. The text it was said about SHALL be an input, or be named where the step has it already. The prompt SHALL say that this is history and that what the person said last outranks it. An acceptance SHALL be told as what was taken and what was passed over, and the prompt SHALL say not to make up a reason. Words the person disowned SHALL be left out, and an unconfirmed replay SHALL be marked. Where there is nothing to tell, the prompt SHALL be as before.

#### Scenario: third-round
- **GIVEN** a round 1 with a reaction, and a round 2 with a reaction
- **WHEN** round 3 is written
- **THEN** its brief, writer and reviewer have the words of round 1 with the text of round 1's variants, and the words of round 2 once, as what this round answers

#### Scenario: two-reactions
- **GIVEN** a round the person reacted to twice
- **WHEN** the next round is written
- **THEN** it answers the second reaction and is given the first as well

#### Scenario: first-round
- **GIVEN** a piece nobody has said anything about, or only the one reaction that is answered
- **WHEN** a round is written
- **THEN** no prompt has a section on earlier words

#### Scenario: reopened
- **GIVEN** a piece whose variant v2 was accepted, and a reaction after that
- **WHEN** the next round is written
- **THEN** the writer is told that v2 was taken and v1 passed over, with the words said then

#### Scenario: rewrite-of-the-copy
- **GIVEN** an accepted variant and the reactions that led to it
- **WHEN** it is rewritten in a style
- **THEN** the brief, the writer and the reviewer of the rewrite are given those words and that choice

#### Scenario: rewrite-of-a-rewrite
- **GIVEN** a rewrite made from a rewrite, each with a reaction
- **WHEN** the next rewrite is made from the last
- **THEN** it answers the last reaction and is given the one before, with the script it was about

### Requirement: Earlier words never stop a step
When the host can no longer vouch for a text that earlier words were about, it SHALL leave that text out, say so in the prompt beside the words, and go on.

#### Scenario: lost-text
- **GIVEN** a round whose evidence was changed on disk, two rounds ago
- **WHEN** the next round is written
- **THEN** the words are given, the prompt says the host has no copy it can vouch for, and the round is filed

### Requirement: A review may name what every variant does and nobody asked for
At most one direction of a round's review MAY carry `in_every_variant`, the words of each variant that show it. The host SHALL look the words up in the variants. Found in every variant, they SHALL be printed under the direction, with the claim that nothing asked for it given as the reviewer's. Otherwise the round SHALL name the variants whose words were not found. Neither SHALL reject the round or hold it up.

#### Scenario: habit-found
- **GIVEN** a review with such a direction whose words are in both variants
- **WHEN** the round is printed
- **THEN** both quotes are under that direction, `in_every_variant.holds` is true in `--json`, and the person can pick the direction as any other

#### Scenario: habit-not-found
- **GIVEN** a review whose words are not in one variant, or that names no words of one
- **WHEN** the round is printed
- **THEN** the round is filed and says for which variants the words were not found

#### Scenario: no-habit
- **GIVEN** a review with no such direction
- **WHEN** the round is printed
- **THEN** nothing is said of it, and `in_every_variant` is null

### Requirement: A round shows what the writer was not sure about
`bungo draft` and `bungo round` SHALL print the writer's `open_questions` after the variants, saying that nothing waits for an answer, and carry them as `open_questions` in `--json`. With none, nothing SHALL be printed.

#### Scenario: open-questions
- **GIVEN** a writer that handed in one open question
- **WHEN** the round is printed
- **THEN** the question is there, and the next step is the same as without it
