## ADDED Requirements

### Requirement: A step's prompt states every limit the host checks
Every hard limit a validator holds a draft step (brief, fill, recheck, write, review) or the extractor of `bungo feel` to SHALL be stated in that step's prompt, with its number, from the same constant the validator uses (`src/core/limits.ts`); a test SHALL fail when a constant is missing from the table or from a prompt. A rejection for length SHALL name the field, its measured length and the limit.

#### Scenario: brief-prompt-states-the-card-line-limit
- **GIVEN** a draft round whose first step is the brief
- **WHEN** the brief's prompt is built
- **THEN** it states that `reader.basis` and the other reader card lines are at most 400 characters each, the value of the constant the validator checks

#### Scenario: rejection-names-length-and-limit
- **GIVEN** a brief whose `reader.basis` is 543 characters long
- **WHEN** the host validates it
- **THEN** the step is rejected with `reader.basis is 543 characters long; the limit is 400 (the brief is short)`

### Requirement: A retry is told what the host rejected before
Every step of a round, not only the fill steps, SHALL tell its next attempt for the same inputs what the host rejected in the earlier attempts: the validator's own messages, labelled by attempt, at most 12, each at most 500 characters. An attempt made for other inputs SHALL NOT be shown. `draft --dry-run --json` SHALL carry the first step's `prompt`, numbered as the next real attempt and with those earlier rejections.

#### Scenario: retry-sees-earlier-rejection
- **GIVEN** a brief attempt rejected for an over-long `reader.basis`
- **WHEN** the next attempt at the brief is dispatched for the same inputs
- **THEN** its prompt lists that rejection, labelled with the earlier attempt's number

#### Scenario: dry-run-shows-the-retry-prompt
- **GIVEN** a round whose first step was rejected once
- **WHEN** `bungo draft --dry-run --json` is run
- **THEN** the output carries the first step's `prompt` for attempt 2, including what the host rejected in attempt 1

### Requirement: The goal is never a claim
The brief SHALL be told that the goal is the effect on the reader and never a claim. The host SHALL reject a brief claim whose `who` names the goal (the word goal, or 目標 or 目标) or whose text holds one of the goal's answers word for word, spacing and case aside.

#### Scenario: claim-attributed-to-the-goal-rejected
- **GIVEN** a brief with a claim whose `who` is the person's goal
- **WHEN** the host validates the brief
- **THEN** the brief is rejected with a message that the goal is not a claim about the subject

#### Scenario: claim-restating-a-goal-answer-rejected
- **GIVEN** a goal and a brief with a claim whose text holds one of the goal's answers word for word
- **WHEN** the host validates the brief
- **THEN** the brief is rejected, naming the goal answer the claim restates

### Requirement: Gaps left out are said loudly
Gaps the writer was told to leave out SHALL be said at the end of the round in a `LEFT OUT` block, as `left_out` in `draft --json`, in `round --json` and on the `draft` record, and in `next` and `story show` for the latest round (`draft.left_out`).

#### Scenario: round-ends-with-left-out-block
- **GIVEN** a round whose brief found gaps and the fill module off
- **WHEN** the round is written
- **THEN** its output ends with a `LEFT OUT` block that lists each gap, and `draft --json` and the `draft` record carry them as `left_out`

### Requirement: An earlier draft of the piece is material of the kind prior-draft
Material of the kind `prior-draft` SHALL be an earlier version of the piece. Every step's packet SHALL list it apart from the material under the heading "An earlier draft of this piece", the writer told not to copy its wording, structure or order of points nor take it as fact, and the reviewer told what it is. A brief claim whose passage is in a prior draft SHALL become a gap with the reason `prior_draft`. `add-material` and `story add` SHALL warn, and attach all the same, when a file under another kind has a name or kind that holds the word `draft` in any case or `草稿`; a version mark alone, like `v2`, SHALL NOT warn.

#### Scenario: prior-draft-is-no-evidence
- **GIVEN** a story with a file attached as `--kind prior-draft`
- **WHEN** the brief cites a passage from that file for a claim
- **THEN** the host's check makes the claim a gap with the reason `prior_draft`

#### Scenario: draft-named-file-warns
- **GIVEN** a file whose name holds `About-Draft`
- **WHEN** it is attached with `bungo story add-material` under another kind
- **THEN** it is attached, and the command warns that it looks like a draft and says how to attach it as `prior-draft`

#### Scenario: version-mark-alone-does-not-warn
- **GIVEN** a file named `review-craft-v2.md`
- **WHEN** it is attached under another kind
- **THEN** no draft warning is given

### Requirement: Material is taken out with a record
`bungo story remove-material --story <id> <name|sha256>...` SHALL take files out of a story's material, each named as `story show` lists it, or by its sha256 or a start of it of at least four hex digits that names one file. It SHALL be all or nothing: an unknown reference (`unknown_material`), one that names two files (`ambiguous_material`) or a file named by the story's rules layer (`material_from_layer`) is refused, exit 2, and nothing is written. Otherwise it SHALL write one new revision with a `material-removal` record holding the removed entries, what was asked, the draft records that cite them (`cited_by`) and the revision; the host's copy in the evidence and earlier records SHALL be kept. It needs no terminal, and like every story change it SHALL be refused from a shell that belongs to a run.

#### Scenario: remove-writes-a-record
- **GIVEN** a story with a file in its material that an earlier round cited
- **WHEN** `bungo story remove-material` names that file
- **THEN** the file leaves `material`, a `material-removal` record with `cited_by` is appended at a new revision, and the evidence copy and the earlier draft record are unchanged

#### Scenario: unknown-reference-writes-nothing
- **GIVEN** a story and two references, one that names no file of its material
- **WHEN** `bungo story remove-material` is run with both
- **THEN** it is refused with `unknown_material`, exit 2, and the story's revision does not change

#### Scenario: already-removed-is-a-no-op
- **GIVEN** a file that was already taken out of the story
- **WHEN** `bungo story remove-material` names it again
- **THEN** nothing changes, it exits 0, and it says at which revision and in which record the file was taken out
