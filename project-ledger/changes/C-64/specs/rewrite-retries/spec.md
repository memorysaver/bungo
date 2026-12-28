## ADDED Requirements

### Requirement: The reviewer of a rewrite is told every handover of its script
The prompt of the align step SHALL list one entry of `fluency.transitions` for each handover of the script that run is given to read, by that script's own scene ids and in order: the opening as `"from": null`, each adjacent pair, the ending as `"to": null`. Under a shot book it SHALL list `camera.pairs` the same way. The host SHALL check an alignment against the script the run was given, by the run its review target names.

#### Scenario: handovers-listed
- **GIVEN** a rewritten script with the scenes `scene-1` and `scene-2`
- **WHEN** the align step is dispatched
- **THEN** its prompt has the entries null to `scene-1`, `scene-1` to `scene-2`, and `scene-2` to null

### Requirement: The opening and the ending are read however they are named
The host SHALL read an end of a handover that is null, left out, or the word `opening` (for `from`) or `ending` (for `to`), in any case, as the opening or the ending, unless a scene of the script has that very id, and SHALL hold it as null on the record. Every handover SHALL still need a verdict with `holds` yes or no and a note. Where the entry from a scene is there and names none of the script's handovers, the problem SHALL quote what it names and say what it must be.

#### Scenario: ending-by-word
- **GIVEN** an alignment whose last transition is from the last scene to `"ending"`, or has no `to`
- **WHEN** the host checks it
- **THEN** it is accepted, and the record holds that transition with `to: null`

#### Scenario: ending-under-another-name
- **GIVEN** an alignment whose last transition is from `scene-2` to `"the end"`
- **WHEN** the host checks it
- **THEN** it is rejected with a problem that quotes `"the end"` and says that it must be `"to": null`; with no entry from `scene-2` the problem says only that there is no verdict for `scene-2 -> ending`

### Requirement: Sections a style does not use are not checked
Outside a shot book the host SHALL NOT reject an alignment for its `sound` or `frames` section. Under a shot book both SHALL be required and checked as before.

#### Scenario: unused-sections
- **GIVEN** a rewrite in the single-shot video prompt mode with no shot book, and an alignment with `sound` and `frames` sections that have no notes
- **WHEN** the host checks it
- **THEN** the rewrite is filed

### Requirement: The same command goes on with an unfinished rewrite
`bungo rewrite` SHALL record on each run the digest of what was asked for: the style, the person to align to, the base with its text, the reaction it answers, and the episode with its bible. Where the latest rewrite of the same digest and number has runs and no record on the ledger, the command SHALL go on with it under the same rewrite id and say so before it starts anything, with the steps it holds, also in `--dry-run` and as `assembly.unfinished` in `--json`. A held step SHALL be used again only when the digest of everything it is given, what its packet says of the rewrite included, is the same. A step that is dispatched again for the same inputs SHALL be told what the host rejected before. Runs that carry no such digest SHALL never be gone on with.

#### Scenario: same-command-goes-on
- **GIVEN** a rewrite whose brief and script are held and whose alignment was rejected
- **WHEN** the same command is run again
- **THEN** no brief and no writer is dispatched, the align step is attempt 2 of the same rewrite id, its prompt has the validator's words, and the rewrite is filed under that id

#### Scenario: step-inputs-decide
- **GIVEN** that rewrite, and a topic changed since
- **WHEN** the same command is run again
- **THEN** the rewrite id is the same and every step that was given the topic runs again

#### Scenario: another-request
- **GIVEN** that rewrite
- **WHEN** `bungo rewrite` is run with another style, person, base or reaction
- **THEN** a new rewrite id is started, and the first is gone on with only by its own command

#### Scenario: still-working
- **GIVEN** a rewrite whose align step ran past the wait cap and was left running
- **WHEN** the same command is run again
- **THEN** that run is picked up and no other is started

### Requirement: A new rewrite is asked for with --fresh
`bungo rewrite --fresh` SHALL start a new rewrite id whatever is unfinished, and SHALL name the unfinished rewrite of the same request that it leaves, the steps it holds and does not use, and any terminal of it that may still be running. Every line that tells the caller to run a rewrite again SHALL give the whole command, with `--from`, `--from-rewrite`, `--series` and `--episode`, and `--align-to` as they were given, and never `--fresh`; after a rejected or failed step it SHALL say what `--fresh` does.

#### Scenario: fresh
- **GIVEN** an unfinished rewrite that holds its brief and its script
- **WHEN** the same command is run with `--fresh`
- **THEN** a new id is minted, all steps run, and the output names the one left behind and what it holds; the same command without `--fresh` then goes on with the new one

#### Scenario: whole-command
- **GIVEN** `bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id> --align-to <person>` whose alignment is rejected
- **WHEN** the message says what to run again
- **THEN** it is that whole command, and running it finishes the rewrite

### Requirement: A bible draft is gone on with the same way
`bungo series draft` SHALL go on with an unfinished bible of the same base and reaction, and take `--fresh`, as a rewrite does. The other actions of `bungo series` SHALL refuse `--fresh` (`fresh_is_for_draft`) and record nothing.

#### Scenario: bible-goes-on
- **GIVEN** a bible whose review was rejected
- **WHEN** `bungo series draft` is run again
- **THEN** only the review is dispatched, under the same series id; with `--fresh` every step is

### Requirement: A record is read by the runs it names
The script of a rewrite, the bible of a series record and the run a reaction to either is logged from SHALL be those of the runs the record names, never of another run with the same id.

#### Scenario: record-names-its-runs
- **GIVEN** a rewrite that was gone on with after its inputs changed, so that it has two writer runs
- **WHEN** the person says how it reads
- **THEN** the voice log's origin is the writer run in the record
