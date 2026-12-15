## ADDED Requirements

### Requirement: A reaction to a rewrite is a feel on it
bungo SHALL offer `bungo feel --story <id> --rewrite <rewrite-id>` to record the person's reaction to that rewrite, typed at a terminal or relayed verbatim with `--relayed-from` and `--verbatim` or `--verbatim-file`. The record SHALL have the shape of a draft reaction plus a `rewrite` field naming the rewrite, with `draft` and `round` naming that rewrite's base draft round, and a voice-log entry SHALL be appended as for a draft reaction. The direction SHALL be the person's own words given with `--direction`, or none, in which case their words are the direction. No extractor and no reframer SHALL run for a rewrite reaction.

#### Scenario: feel-rewrite-relayed-verbatim
- **GIVEN** a story with a rewrite record
- **WHEN** `bungo feel --story <id> --rewrite <rewrite-id> --relayed-from <where> --verbatim "<their words>"` is run
- **THEN** a reaction record is appended with `rewrite` set to that rewrite id, the words exactly as relayed and the source kind `relayed`, and no extractor or reframer is dispatched

#### Scenario: feel-rewrite-refuses-entry-flags
- **GIVEN** a story with a rewrite record
- **WHEN** `bungo feel --story <id> --rewrite <rewrite-id>` is run with `--replay` or with an entry-deciding flag such as `--keep-text`, `--edit-text`, `--add`, `--no-entries`, `--needs-source-quote`, `--replayed-words`, `--run` or `--drop`
- **THEN** bungo refuses with `rewrite_feel_takes_words` and nothing is recorded

#### Scenario: feel-rewrite-unknown-rewrite
- **GIVEN** a story with no rewrite of the given id
- **WHEN** `bungo feel --story <id> --rewrite <rewrite-id>` is run
- **THEN** bungo refuses with `rewrite_missing` and nothing is recorded

### Requirement: A rewrite reaction never moves the draft loop
A reaction with `rewrite` set SHALL be ignored by the draft loop's state: it answers the rewrite, not a draft round, and SHALL NOT change what `bungo next` reports for the draft loop.

#### Scenario: draft-next-unchanged-by-rewrite-reaction
- **GIVEN** a story whose draft loop is in some state, with a rewrite record
- **WHEN** a reaction to that rewrite is recorded with `bungo feel --rewrite`
- **THEN** the draft loop's next step is the same as before the reaction

### Requirement: The next rewrite starts from the previous script
bungo SHALL accept `bungo rewrite --story <id> --style <word> --from-rewrite <rewrite-id>`, which starts the rewrite from the previous rewrite's script, read from the host's own evidence (the rewrite step's candidate dir checked against its recorded digest, with the host's frozen copy as fallback) and never from a file handed in now. The new record's `base` SHALL gain a `rewrite` field naming the previous rewrite, while `draft` and `variant` still name the accepted base draft variant. `--from` and `--from-rewrite` together SHALL be refused with `conflicting_base`, and nothing SHALL be written.

#### Scenario: from-and-from-rewrite-refused
- **GIVEN** a story with a rewrite record
- **WHEN** `bungo rewrite --story <id> --style <word> --from v1 --from-rewrite <rewrite-id>` is run
- **THEN** bungo refuses with `conflicting_base` and nothing is written

#### Scenario: second-rewrite-records-its-base
- **GIVEN** a rewrite with an open reaction to it
- **WHEN** a second rewrite is run with `--from-rewrite <rewrite-id>`
- **THEN** the writer is handed the first rewrite's script as the host holds it, and the new record's base names that rewrite in `rewrite` and the original draft and variant in `draft` and `variant`

### Requirement: A rewrite from a rewrite answers an open reaction
`--from-rewrite` SHALL be refused with `no_rewrite_reaction` when no reaction from the person to that rewrite, recorded after it, is on record; the refusal SHALL name `bungo feel --story <id> --rewrite <rewrite-id>`, and nothing SHALL be written. When a reaction is on record, the packet SHALL carry the reaction words as the `reaction` input for the brief, rewrite and align steps, and the previous script in full as the `previous-script` input for the rewrite and align steps, with its candidate dir under `previous/rewrite/`. The writer's task SHALL say to start from the previous script and change only what the person asked to change, keeping everything else, including the voiceover where they asked for no change. No cap SHALL be added: one rewrite per invocation.

#### Scenario: from-rewrite-without-reaction-refused
- **GIVEN** a rewrite with no reaction from the person recorded after it
- **WHEN** `bungo rewrite --story <id> --style <word> --from-rewrite <rewrite-id>` is run
- **THEN** bungo refuses with `no_rewrite_reaction`, names `bungo feel --story <id> --rewrite <rewrite-id>`, and nothing is written

#### Scenario: dry-run-carries-reaction-and-previous-script
- **GIVEN** a rewrite with a reaction from the person recorded after it
- **WHEN** `bungo rewrite --story <id> --style <word> --from-rewrite <rewrite-id> --dry-run` is run
- **THEN** the packet carries the reaction words and the previous script, the prompt names the previous script, and nothing is written

#### Scenario: fact-gate-unchanged-for-iteration
- **GIVEN** a rewrite from a previous rewrite
- **WHEN** the host checks the new script's facts
- **THEN** the locked numbers are the number tokens in the previous script and the material, gaps stay unfilled, and the align step checks the new script the way it checked the first
