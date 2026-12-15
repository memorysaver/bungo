## ADDED Requirements

### Requirement: Accept takes the person's own text, or a rewrite
`bungo accept --story <id> --text-file <path>` SHALL record text the person wrote or settled themself as their own (`piece.kind` `own-text`, with its sha256 and a host copy), write it to `accepted/copy.md` and settle the draft loop. `bungo accept --story <id> --rewrite <rewrite id>` SHALL take a rewrite's script, read from the host's evidence with its digests, into `accepted/copy.md` and `accepted/script.json` without moving the draft loop. `--variant`, `--text-file` and `--rewrite` SHALL exclude each other (`accept_one_piece`). A missing, empty, non-UTF-8 or over-5-MiB file (`text_file_missing`, `text_empty`, `text_not_utf8`, `text_too_large`) and an unknown rewrite (`rewrite_missing`) SHALL be refused. Relayed words stay required and a run's shell still cannot relay.

#### Scenario: own-text-accepted
- **GIVEN** a file of the person's own text and their words relayed word for word
- **WHEN** `bungo accept --story <id> --text-file <path>` is run
- **THEN** the acceptance records `piece.kind` `own-text` with the file's sha256 and `accepted/copy.md` holds the text

#### Scenario: two-pieces-refused
- **GIVEN** an acceptance naming both `--variant` and `--text-file`
- **WHEN** it is run
- **THEN** it is refused with `accept_one_piece` and nothing is written

#### Scenario: unknown-rewrite-refused
- **GIVEN** a rewrite id not on the story's ledger
- **WHEN** `bungo accept --rewrite` names it
- **THEN** it is refused with `rewrite_missing` and nothing is written

### Requirement: Every rewrite of an episode keeps its bible
`rewrite --from-rewrite <id>` of an episode SHALL be that episode again: it carries the bible it was written against and the previous episode and records `series {id, episode, bible_digest}`, so `bungo series show` lists every iteration and marks stale ones. It SHALL NOT be moved to a newer bible on its own; it warns with the rebind command when one was accepted since. `--series`/`--episode` with `--from-rewrite` SHALL be taken for the same episode and refused for another (`series_with_from_rewrite`).

#### Scenario: iteration-keeps-binding
- **GIVEN** an episode rewrite written against an accepted bible
- **WHEN** `bungo rewrite --from-rewrite` iterates it
- **THEN** the new rewrite records the same series, episode and bible digest, and `bungo series show` lists it

#### Scenario: other-episode-refused
- **GIVEN** an episode rewrite of episode 1
- **WHEN** `--from-rewrite` names it with `--episode 2`
- **THEN** it is refused with `series_with_from_rewrite`

### Requirement: Feel holds only the person's words; directions are recorded apart
`bungo direction --story <id> --decided-by person|<agent name>` SHALL record an instruction (the person's exact words) or an agent's decision (its own wording, with the person's delegating words when they left it to the agent) as material of kind `direction` with `decided_by`. Packets SHALL say who decided each direction; `bungo reframe --from direction` SHALL refuse an agent's direction (`direction_not_person`); "the person" SHALL be refused as an agent's name. The feel help, the main skill and the feel procedure SHALL say that only the person's own words go in feel.

#### Scenario: person-direction-recorded
- **GIVEN** the person's instruction relayed word for word
- **WHEN** `bungo direction --decided-by person` records it
- **THEN** it is material of kind `direction` with `decided_by` person

#### Scenario: reframe-refuses-agent-direction
- **GIVEN** a direction decided by an agent
- **WHEN** `bungo reframe --from direction` is run
- **THEN** it is refused with `direction_not_person`

### Requirement: Next offers only what is set up; a series story needs its layer
`bungo next` SHALL offer a staged step only when every role of that stage has a route, say the staged path is not set up otherwise, mark such a `next_action` `runnable: false` in `--json`, and add `recommended` and `staged` to `--json`. The staged goal gate is unchanged. `bungo story add --series <id>` SHALL refuse with `series_layer_missing` (exit 2) unless `story-rules/layers/series/<id>.json` exists.

#### Scenario: staged-step-without-routes
- **GIVEN** a stage with a role that has no route
- **WHEN** `bungo next --json` is run
- **THEN** that stage's step is not offered as runnable

#### Scenario: series-layer-missing
- **GIVEN** no `story-rules/layers/series/<id>.json`
- **WHEN** `bungo story add --series <id>` is run
- **THEN** it exits 2 with `series_layer_missing`
