## ADDED Requirements

### Requirement: Material of the kind base-draft is the version to rewrite
Material attached with the kind `base-draft` (`bungo story add-material --story <id> <path> --kind base-draft`, `story add --kind base-draft`, or a layer's `"kind": "base-draft"`) SHALL mark the version of the piece the person wants rewritten, and `story show` and `add-material` SHALL label it so. Every step's packet SHALL list it under its own heading, "The base draft of this piece", apart from the material and from a prior draft. The writer starts from it, keeps every passage the person did not ask to change and changes what the goal, the person's words and the direction ask for; the reviewer compares each variant with it; no step takes it as a source.

#### Scenario: base-draft-has-its-own-heading
- **GIVEN** a story with one file attached as `base-draft` and other material
- **WHEN** a draft round's packets are built
- **THEN** each packet lists that file under "The base draft of this piece", apart from the material

### Requirement: The brief never cites the base draft
The host's check of the brief SHALL turn a claim whose cited passage is only in the base draft into a gap with the reason `base_draft`, distinct from `prior_draft`.

#### Scenario: claim-from-base-draft-is-a-gap
- **GIVEN** a brief that cites a passage found only in the base draft as explaining a claim
- **WHEN** the host checks the brief
- **THEN** the claim is a gap with the reason `base_draft`

### Requirement: The writer lists what it changed from the base, the reviewer notes drops
When a round has a base draft, the writer's output SHALL give every variant `changes_from_base`: each passage of the base draft it removed or substantially rewrote, as written there, with `change` (`removed` or `rewritten`) and `why`; an empty list says it kept every passage. The review SHALL give one `base_draft` note per variant. Either missing or malformed SHALL reject the step. The host SHALL look every listed passage up in its own copy of the base draft and tell the reviewer which are not there, without refusing for it, and SHALL run no textual diff between the base draft and a variant. The round prints the writer's list under each variant.

#### Scenario: missing-changes-from-base-rejected
- **GIVEN** a round with a base draft
- **WHEN** the writer's output has a variant without `changes_from_base`
- **THEN** the write step is rejected like any malformed output

#### Scenario: missing-base-draft-note-rejected
- **GIVEN** a round with a base draft
- **WHEN** the review's output lacks a `base_draft` note for a variant
- **THEN** the review step is rejected

#### Scenario: unfound-passage-told-to-reviewer
- **GIVEN** a writer's `changes_from_base` entry whose passage is not in the host's copy of the base draft
- **WHEN** the host prepares the review
- **THEN** the reviewer is told that passage is not there, and the write step is not refused for it

### Requirement: One base draft, never next to a prior draft
A story SHALL take at most one base draft; a second SHALL be refused with `base_draft_twice`, exit 2, nothing attached. A base draft and a prior draft together SHALL be refused either way round with `draft_kinds_mixed`, exit 2, nothing attached, with a message that says what each kind means and how to take one out with `story remove-material`. Both checks SHALL run again when a round is assembled, so a layer that names such files stops `draft` with the same codes. The draft-name warning SHALL skip both kinds and ask whether a file is `prior-draft` or `base-draft`.

#### Scenario: second-base-draft-refused
- **GIVEN** a story with one base draft
- **WHEN** `bungo story add-material --story <id> <other path> --kind base-draft` is run
- **THEN** it exits 2 with `base_draft_twice` and nothing is attached

#### Scenario: base-next-to-prior-refused
- **GIVEN** a story with a `prior-draft`
- **WHEN** a file is attached with `--kind base-draft`
- **THEN** it exits 2 with `draft_kinds_mixed`, nothing is attached, and the message names `story remove-material`

#### Scenario: layer-mixing-kinds-stops-draft
- **GIVEN** rules layers that name both a `base-draft` and a `prior-draft` for a story
- **WHEN** `bungo draft` assembles a round
- **THEN** it stops with `draft_kinds_mixed`, exit 2
