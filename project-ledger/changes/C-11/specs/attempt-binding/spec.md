## ADDED Requirements

### Requirement: No agent is asked to copy a value the host knows
No prompt SHALL ask an agent for an id, attempt, nonce or digest the host already knows. `result.json` SHALL be `{"outcome":"done","blockers":[]}`, with no `schema`, `run_id`, `round`, `attempt`, `nonce`, `package_sha256` or `artifacts` asked for. The output shapes SHALL leave out `schema`, `goal_ref`, the extractor's `reaction`, a reviewer's `reviewed[].attempt_id` and `reviewed[].tree_sha256`, and the voice check's `voice`; the prompt SHALL list inputs, skills, the standard and review targets without their digests, and say to write no id, attempt, nonce or digest.

#### Scenario: result-shape-has-no-echoes
- **GIVEN** any step that dispatches an agent
- **WHEN** its prompt is built
- **THEN** the `result.json` it asks for is `{"outcome":"done","blockers":[]}`, no input, skill or review target is shown with a digest, and the prompt says to write no id, attempt, nonce or digest

### Requirement: The host binds a result to the attempt it dispatched
The host SHALL make each attempt's candidate dir itself, empty, in a run dir of its own, and SHALL refuse a dir that already holds files (`candidate_dir_not_empty`). It SHALL record the dir's device and inode in the run state (`candidate_bind`). At collect it SHALL refuse a candidate dir that is not that dir, and a run dir whose `packet/work-packet.json` no longer has the package digest it recorded. A run prepared by an earlier bungo, with no `candidate_bind`, MAY be checked by its packet digest and echoes only.

#### Scenario: non-empty-candidate-dir-refused
- **GIVEN** a run whose candidate dir already holds files
- **WHEN** the host prepares the run dir for dispatch
- **THEN** it refuses with `candidate_dir_not_empty` and dispatches nothing

#### Scenario: replaced-candidate-dir-refused
- **GIVEN** a dispatched attempt whose candidate dir was replaced by another dir at the same path
- **WHEN** the host collects the attempt
- **THEN** it refuses the result, because the dir's device and inode differ from `candidate_bind`

#### Scenario: changed-packet-refused
- **GIVEN** a dispatched attempt whose `packet/work-packet.json` was changed in the run dir
- **WHEN** the host collects the attempt
- **THEN** it refuses the result, because the packet's digest is not the one the host dispatched

### Requirement: A value a worker still repeats is advisory
A value a worker still writes SHALL be read by one pure check (`src/core/echo.ts`). Absent, null or equal to the host's value SHALL be fine. An id that differs (run id, round, attempt, attempt id, goal id, reaction id, voice skill, schema name) SHALL be refused, with a message that names what the host dispatched and says to leave the field out. A digest or nonce within ⌊length/8⌋ edits of the host's, or one that is not a hex string at least half its length, SHALL be ignored as a slip with a note in the run's `warnings`; any other hex value SHALL be refused as naming another package, tree or attempt.

#### Scenario: digest-slip-ignored-with-note
- **GIVEN** a worker that writes a 64-hex `package_sha256` with five digits missing
- **WHEN** the host collects its result
- **THEN** the result is accepted and the run's `warnings` note the ignored slip

#### Scenario: other-digest-refused
- **GIVEN** a worker that writes a full hex `package_sha256` more than ⌊length/8⌋ edits from the host's
- **WHEN** the host collects its result
- **THEN** the result is refused as naming another package

#### Scenario: differing-id-refused
- **GIVEN** a worker that writes a `run_id` that differs from the dispatched run's
- **WHEN** the host collects its result
- **THEN** the result is refused with a message naming the dispatched value and saying to leave the field out
