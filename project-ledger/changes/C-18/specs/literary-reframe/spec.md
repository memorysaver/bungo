## ADDED Requirements

### Requirement: A reframer proposes named terms from the person's recorded words
`bungo reframe --story <id> [--from feel|goal|direction] [--material <name>]` SHALL have a reframer read the person's words from the record only: the reaction the next round answers (the default while there is one), the goal's answers, or a note attached as material of the kind `direction`, also before the first round. It SHALL propose 2 to 4 named terms, each in Traditional Chinese with its English name, a one-line plain meaning in the person's language, the exact span of their words it names, and its origin (`bank` with the bank id, or `new`), or say there is nothing to reframe with one reason (`already_specific`, `names_a_term`, `no_evaluative_span`). Once a later round is written or the piece is accepted, `--from feel` SHALL be refused with `no_open_reaction`; a replay the person disowned SHALL be refused with `replay_disowned`. A "nothing to reframe" answer SHALL never be reused.

#### Scenario: reframe-on-open-reaction
- **GIVEN** a story whose latest reaction is the one the next round answers and a routed reframer
- **WHEN** `bungo reframe --story <id>` is run
- **THEN** the reframer reads that reaction from the record and its checked proposal of 2 to 4 terms is shown

#### Scenario: no-open-reaction
- **GIVEN** a story whose piece is accepted
- **WHEN** `bungo reframe --story <id> --from feel` is run
- **THEN** it is refused with `no_open_reaction`, pointing to the goal and the direction notes

#### Scenario: nothing-to-reframe-not-reused
- **GIVEN** the reframer answered that there is nothing to reframe for the same words
- **WHEN** `bungo reframe` is run again on them
- **THEN** the reframer is started again rather than the earlier answer reused

### Requirement: The host checks every proposed term
The host SHALL look every span up in the words it handed out and keep the person's own characters; a span not found SHALL reject the proposal. A `bank` term SHALL match a bank id and both names exactly, and a mismatch SHALL be rejected, never read as `new`. A `new` term SHALL name a known category and SHALL NOT carry a bank name. A proposal SHALL hold 2 to 4 terms, none twice. A rejected proposal SHALL not be adopted and nothing of it shown. bungo SHALL hold no list of vague words and match nothing against the bank's hint phrases.

#### Scenario: span-not-found-rejected
- **GIVEN** a reframer proposal whose term cites a span not in the person's words
- **WHEN** the host checks the candidate
- **THEN** the proposal is rejected and no term is shown

#### Scenario: bank-name-mismatch-rejected
- **GIVEN** a `bank` term whose English name differs from the bank entry for its id
- **WHEN** the host checks the candidate
- **THEN** the proposal is rejected and the term is not read as `new`

### Requirement: The person keeps, rewords or adds terms; nothing is kept by default
At a terminal the person SHALL keep, reword or drop each term and may add a bank term of their own; relayed, `--relayed-from` and `--verbatim` SHALL come with `--keep-text "<term as shown>"`, `--edit-text "<term as shown>=<their words>"`, `--add "<bank term>=<the span of their words>"` or `--no-terms`. Terms SHALL be matched by their text as in D-14, a term not named SHALL be dropped, and nothing is kept by default. `--add` SHALL take only a bank term the person's reply names, with a span the host finds in their words, at most 4 at once; empty words after `=` SHALL be refused (`add_empty_words`), a repeat (`term_twice`), and an edited meaning over 200 characters (`meaning_too_long`). Adding SHALL be additive to the terms already kept for the same words; only `--no-terms` sets earlier terms aside.

#### Scenario: relayed-keep-records-reframe
- **GIVEN** a checked term proposal waiting for the person's words
- **WHEN** `bungo reframe --story <id> --keep-text "<term as shown>" --relayed-from <where> --verbatim "<their words>"` is run
- **THEN** a `reframe` record is written with that term as `worded` `proposed`, the person's words and source, and the other terms are dropped

#### Scenario: add-needs-the-person-to-name-it
- **GIVEN** a relayed reply that does not contain the name of a bank term
- **WHEN** `--add "<that bank term>=<a span of their words>"` is given
- **THEN** it is refused and nothing is recorded

#### Scenario: words-never-changed
- **GIVEN** terms confirmed for a reaction, a goal or a direction file
- **WHEN** the `reframe` record is written
- **THEN** the reaction, the goal and the direction file stay byte for byte as they were

### Requirement: Confirmed terms reach later write and review packets
Later write and review packets SHALL list each confirmed term in force with the person's words under "How the person wants it to feel, in named terms", mark `new` terms as not in the bank, and tell the writer to apply a picture term only to what copy controls. The reviewer SHALL note `answered`, `partly` or `not` per term and variant in `reframe`, as notes and not a gate. A reaction's terms SHALL go with the round that answers it, a goal's while its answers are unchanged, and a direction note's while its digest is. Proposals nobody confirmed SHALL never reach a packet. The `draft` record and `draft`/`round` output carry `reframe`. A reframe SHALL never set a goal's effects or change a technique pick.

#### Scenario: confirmed-term-in-packet
- **GIVEN** a term the person kept for the reaction the next round answers
- **WHEN** that round is written
- **THEN** the write and review packets list it with the person's words under "How the person wants it to feel, in named terms", and the `draft` record carries `reframe`

#### Scenario: unconfirmed-proposal-stays-out
- **GIVEN** a term proposal nobody decided
- **WHEN** the next round is written
- **THEN** no packet names any of its terms

### Requirement: The reframer has its own route; feel starts it only on opt-in
A role `reframer` SHALL exist in the feel scope. For `bungo reframe` its route SHALL be `feel.reframer`, then `reframer`, then the extractor's route, and `--json` SHALL carry `route_key`; with none, `bungo reframe` SHALL stop with `no_route` naming the keys. After `bungo feel` records new words, the reframer SHALL run only when the project routes `feel.reframer` or `reframer`, and only after the words are recorded; a project that routes only the extractor sees `feel` as before. `feel --run`, `--drop` and `--replay` SHALL start no reframer. The run has no network and writes only its candidate.

#### Scenario: no-route
- **GIVEN** a project that routes none of `feel.reframer`, `reframer`, `feel.extractor` or `extractor`
- **WHEN** `bungo reframe --story <id>` is run
- **THEN** it stops with `no_route` naming those keys and dispatches nothing

#### Scenario: extractor-only-project-feel-unchanged
- **GIVEN** a project that routes the extractor and no reframer key
- **WHEN** `bungo feel` records new words
- **THEN** no reframer is started and `feel` behaves as before

### Requirement: The term bank ships in the CLI
The term bank SHALL ship in the CLI as data: five categories and 37 terms, each with a stable id, plain meanings and hint phrases the reframer is shown. `bungo reframe terms` SHALL print it and needs no project. A project cannot add or rename a term.

#### Scenario: print-bank
- **GIVEN** no project
- **WHEN** `bungo reframe terms --json` is run
- **THEN** it prints the five categories and their terms with their ids
