## ADDED Requirements

### Requirement: Production is recorded, never run
bungo SHALL record production decisions on the story's ledger as four record types, `production-handoff`, `production-build`, `production-reaction` and `production-release`, written by `bungo production handoff|build|reaction|release` and read by `bungo production list`. bungo SHALL store hashes and references only, and SHALL NOT run a build, pick a producer, fetch an artifact or publish anything; the producer is free text.

#### Scenario: handoff-binds-a-rewrite
- **GIVEN** a rewrite on the story's ledger
- **WHEN** `bungo production handoff` names it with a design-token digest and a producer
- **THEN** a handoff is recorded with the rewrite, the digest in lowercase and the producer

#### Scenario: handoff-unknown-rewrite-refused
- **GIVEN** a rewrite id that is not on the story's ledger
- **WHEN** `bungo production handoff` names it
- **THEN** the handoff is refused and nothing is recorded

### Requirement: Every reference and digest is checked before anything is written
A build SHALL name its handoff and record the artifact digest, an opaque source reference, the producer and a mode of `production` or `exploration`. A digest that is not 64 hex characters SHALL be refused, for design tokens and for the artifact alike. A reference that does not resolve on the story's own ledger SHALL be refused. A refusal records nothing.

#### Scenario: build-binds-its-handoff
- **GIVEN** a handoff on the ledger
- **WHEN** `bungo production build` names it with an artifact digest, a source reference, a producer and a mode
- **THEN** a build is recorded with all four

#### Scenario: build-unknown-handoff-or-mode-refused
- **GIVEN** an unknown handoff id, or a mode other than `production` or `exploration`
- **WHEN** `bungo production build` is run
- **THEN** it is refused and nothing is recorded

#### Scenario: bad-digest-refused
- **GIVEN** a design-token or artifact digest that is not 64 hex characters
- **WHEN** a handoff or a build is recorded with it
- **THEN** it is refused with `invalid_sha256` and nothing is recorded

### Requirement: An exploration build is never released
A release SHALL record a URL and a visibility of `private`, `public` or `unlisted` for a build. A release of an exploration build SHALL be refused (`exploration_not_releasable`), and so SHALL a release of a build whose chain back to a rewrite is not on the ledger (`production_chain_broken`).

#### Scenario: production-build-releases
- **GIVEN** a production build on the ledger
- **WHEN** `bungo production release` names it with a URL and a visibility
- **THEN** the release is recorded

#### Scenario: exploration-build-release-refused
- **GIVEN** an exploration build on the ledger
- **WHEN** `bungo production release` names it
- **THEN** the release is refused, naming the mode, and nothing is recorded

### Requirement: A reaction to a build is the person's own words
A reaction to a build SHALL be the person's words, typed at a terminal or relayed word for word, recorded on its own record type, apart from `bungo feel`: it moves no draft loop and runs no extractor.

#### Scenario: relayed-reaction
- **GIVEN** a build on the ledger
- **WHEN** `bungo production reaction` is given `--relayed-from` and `--verbatim`
- **THEN** the person's words are recorded against the build with a relayed source

#### Scenario: no-terminal-no-relay
- **GIVEN** no terminal and no relayed words
- **WHEN** `bungo production reaction` is run
- **THEN** nothing is recorded

### Requirement: Each action takes only its own flags; list records nothing
Each `bungo production` action SHALL refuse another action's flags before recording. `bungo production list` SHALL print the chain oldest first and record nothing.

#### Scenario: foreign-flag-refused
- **GIVEN** a `bungo production` action
- **WHEN** it is given a flag that belongs to another action
- **THEN** it is refused before anything is recorded

#### Scenario: list-reads-the-chain
- **GIVEN** a handoff, a build, a reaction and a release on the ledger
- **WHEN** `bungo production list` is run
- **THEN** the four records are listed in order and the ledger is unchanged
