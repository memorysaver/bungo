## ADDED Requirements

### Requirement: Principle convergence is offered after the person's words, never run by itself
After every form of `bungo feel` and after `bungo direction --decided-by person`, bungo SHALL name pending principle convergence (the person's words no principles update has answered yet: reactions, confirmed points, their directions, their decisions on audit findings) and the one command that moves it on; `bungo next` (`principles_convergence` in `--json`) and `bungo setup status` SHALL name it too. `bungo draft`, `bungo rewrite` and `bungo accept` SHALL print no offer. Nothing SHALL converge by itself and nothing reaches `story-rules/` without the person's keep. `"compounding": {"offer_on_iterate": false}` SHALL switch the offer off; either `compounding` key MAY stand alone.

#### Scenario: offer-after-feel
- **GIVEN** a reaction no principles update has answered
- **WHEN** `bungo feel` records it
- **THEN** bungo names pending principle convergence and the command that moves it on, and writes nothing to `story-rules/`

#### Scenario: offer-switched-off
- **GIVEN** a rules layer with `"compounding": {"offer_on_iterate": false}`
- **WHEN** `bungo feel` records a reaction
- **THEN** no offer is printed

### Requirement: The keep/drop list is offered between pieces unless the person asks for the rule itself
The keep/drop list SHALL be offered between pieces (no round yet, or the piece accepted); inside a piece it is only announced, unless a pending direction carries the mark `bungo direction --decided-by person --house-rule`. An agent's direction with the mark SHALL be refused (`house_rule_person_only`). The person's directions SHALL be inputs of `setup assist principles`; an agent's direction never is one.

#### Scenario: house-rule-from-agent-refused
- **GIVEN** a direction decided by an agent
- **WHEN** it is given with `--house-rule`
- **THEN** it is refused with `house_rule_person_only`

### Requirement: Conflicts are declared, looked up and discussed with the person first
Every proposed principle edit SHALL declare `conflicts` (each passage on record it contradicts, narrows, widens, rescopes or duplicates, quoted, with its skill) and `scope`. bungo SHALL look every quote up and reject an edit that changes what a passage asks without changing the passage, itself or through a linked edit it names. `bungo setup principles` SHALL hold the keep/drop list back (`conflicts_undecided`, exit 3) until the person decides each contradicts, narrows, widens or rescopes conflict with `bungo setup decide --flag <id>`; a declared `duplicates` conflict is settled without discussion and noted beside its edit.

#### Scenario: undecided-conflict-holds-the-list
- **GIVEN** a reviewed proposal with an edit that declares a contradicts conflict
- **WHEN** `bungo setup principles` is run before the person decides it
- **THEN** it exits 3 with `conflicts_undecided` and shows the old passage, the new requirement and the person's words behind each

#### Scenario: misquoted-passage-rejected
- **GIVEN** a proposed edit whose declared conflict quotes a passage that is not in the skill
- **WHEN** the proposal is collected
- **THEN** the host rejects it

### Requirement: The review gives a verdict per edit
`principles-review` SHALL give `edits: [{id, verdict}]` and a finding for each edit it fails; only edits that pass are shown, linked edits pass or fail together, and the next proposal is given the held-back edits with their findings. An update SHALL record `held_back` and SHALL NOT answer the words only held-back edits rested on.

#### Scenario: failed-edit-held-back
- **GIVEN** a review that fails one edit and passes another
- **WHEN** the person is shown the proposal
- **THEN** only the passing edit is offered and the failed one is listed with its finding

### Requirement: The person may reword an edit
`bungo setup principles --edit-text "<the edit's text>=<their wording>"` (and `[e]` at a terminal) SHALL store the person's wording as theirs (`edited`, `proposed_text`) and write it. An edit that declares a conflict, is linked or removes a passage SHALL only be kept or dropped (`edit_locked`), and linked edits are named together (`linked_edits_split`).

#### Scenario: conflicted-edit-cannot-be-reworded
- **GIVEN** an edit that declares a conflict
- **WHEN** the relay rewords it with `--edit-text`
- **THEN** it is refused with `edit_locked`

### Requirement: The principles audit gives one host-checked verdict per section
`bungo setup assist principles-audit` SHALL have a reviewer give every section of every principle skill one verdict (coherent, scope too wide or too narrow, contradicts, duplicates, rests on no person-words, stale); bungo SHALL reject an audit that misses a section or misquotes one. Findings are recorded in `principles-audit.json` and decided by the person with `setup decide`; a principle that rests on no person-words is kept and asked about, and `setup decide --agree` records the person's agreement, in their words, as its basis. bungo schedules no audit.

#### Scenario: audit-missing-a-section-rejected
- **GIVEN** an audit that gives no verdict for one section of a principle skill
- **WHEN** it is collected
- **THEN** the host rejects it
