## ADDED Requirements

### Requirement: Principles are proposed with no route of their own
Where the shared layer routes neither `setup.writer` nor `writer`, the setup writer SHALL use the first route set of `setup.reviewer`, `reviewer` and `copy.reviewer`, and SHALL never use `copy.writer`. A route of its own SHALL win. The proposal and its review SHALL be two runs in two roles whatever they are routed to, and the output SHALL name the agent and the model of each.

#### Scenario: reviewer-by-default
- **GIVEN** a project that routes `copy.writer` and `copy.reviewer` and no setup role
- **WHEN** a piece is accepted with words
- **THEN** the proposal is made on the route of `copy.reviewer`, another run on it reviews the proposal, and the output names both

#### Scenario: own-route-wins
- **GIVEN** the same project with a `setup.writer` route
- **WHEN** a proposal is made
- **THEN** it is made on that route, and reviewed on the reviewer's

#### Scenario: no-reviewer-either
- **GIVEN** a shared layer that routes no reviewer and no setup writer, and a principle skill that drifted
- **WHEN** a piece is accepted
- **THEN** the acceptance is on record, the exit code is 0, one route and the lock are named together, and no agent is started

### Requirement: The first acceptance needs no principles file
Where a project has no skill on the principles axis, there are words to propose from and nothing else is missing, `bungo accept` SHALL lay out, register, compose and lock an empty principles file, say so, and go on. This replaces the last clause of C-66 "What is missing is named at once".

#### Scenario: first-acceptance
- **GIVEN** a new project with the two routes a round needs and no principles
- **WHEN** a piece is accepted with words
- **THEN** an empty principles file is laid out and locked, and a reviewed proposal for it is printed
