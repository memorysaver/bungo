## ADDED Requirements

### Requirement: Rewrite command built on the draft machinery
bungo SHALL offer `bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]`, which runs the steps `brief`, `rewrite` and `align` in that order on the draft run machinery. `--style` and `--align-to` SHALL be words told to the agents: bungo SHALL hold no style list and no person list, and no code SHALL branch on either word. The host SHALL write exactly one `rewrite` record to the ledger per invocation, holding the style, the person to align to, the base, the runs, the script and the alignment; the command SHALL add no round cap, scoring standard or threshold. `--dry-run` SHALL print the assembly, the packet and the argv and contact nothing.

#### Scenario: screenplay-from-accepted-variant
- **GIVEN** a story with an accepted variant and routes for the rewrite and align steps
- **WHEN** `bungo rewrite --story <id> --style screenplay` is run
- **THEN** the rewrite is written from that variant, the record names the style word `screenplay`, and the script handed in has scenes, each with a picture, a voiceover, timing and on-screen text

#### Scenario: one-record-per-invocation
- **GIVEN** a story on which a rewrite has finished its rewrite and align steps
- **WHEN** the host files the rewrite
- **THEN** exactly one record of type `rewrite` is appended to the story's ledger by the host, and no agent writes the ledger

#### Scenario: rewrite-dry-run-contacts-nothing
- **GIVEN** a story that can be rewritten
- **WHEN** `bungo rewrite --story <id> --style <word> --dry-run` is run
- **THEN** bungo prints the assembly, the packet and the argv of the first step, hc is not contacted and nothing is written

### Requirement: The rewrite base
The base of a rewrite SHALL be the variant named by `--from` when it is given; otherwise the accepted variant of the story; otherwise the `v1` variant of the latest draft round. The base text SHALL be read from the round's own evidence as the host holds it, never from a file handed in at the time of the rewrite, and the writer SHALL keep the base's words where the person did not ask to change them.

#### Scenario: base-falls-back-to-latest-v1
- **GIVEN** a story with draft rounds and no acceptance
- **WHEN** `bungo rewrite --story <id> --style <word>` is run without `--from`
- **THEN** the record's base names the latest round and the variant `v1`

#### Scenario: from-names-a-missing-variant
- **GIVEN** a story none of whose draft rounds has the variant named by `--from`
- **WHEN** `bungo rewrite --story <id> --style <word> --from <variant>` is run
- **THEN** bungo refuses with `base_variant_missing` and nothing is written

### Requirement: Rewrite routes come from the rules layers
The rewrite and align steps SHALL use the `script.writer` and `script.reviewer` routes when a rules layer declares them, and otherwise the story's `copy.writer` and `copy.reviewer` routes. This fallback SHALL NOT be a model pick or a default route: the routes come from the project's rules layers, and a role with no route at all SHALL NOT be dispatched.

#### Scenario: copy-routes-when-no-script-routes
- **GIVEN** a project whose rules layers declare `copy.writer` and `copy.reviewer` routes and no script-stage routes
- **WHEN** a rewrite is assembled
- **THEN** the rewrite step runs on the copy writer's route and the align step on the copy reviewer's route

#### Scenario: no-route-not-dispatched
- **GIVEN** a project whose rules layers declare neither a script nor a copy route for the reviewer role
- **WHEN** a rewrite is assembled
- **THEN** bungo refuses before any agent starts, names the step with no route, and picks no model

### Requirement: The writer never reviews its own rewrite
The align step SHALL be the reviewer's role, in a run of its own, with the rewrite run as its review target; the writer SHALL NOT review its own rewrite. A rewrite SHALL be final only when a person says so: no alignment verdict stands in for that.

#### Scenario: align-run-targets-rewrite-run
- **GIVEN** a rewrite whose rewrite and align steps have run
- **WHEN** the host files the rewrite
- **THEN** the align run is the reviewer's role, separate from the writer's run, and its review target is the rewrite run's tree; a review of other bytes is refused and nothing is recorded

### Requirement: Alignment checks the named voice first, against spans the host looks up
The align step SHALL hand in `alignment.json` and check, in order, voice, goal, facts, and visuals second. For voice it SHALL name concrete markers (diction, rhythm, sentence shape, devices), each with the exact span in the script it rests on. The host SHALL look every quoted span up in its own copy of the script and report a span it cannot find as rejected. A voice skill whose id names the person to align to SHALL be composed for the rewrite and align steps when the project's layers declare one; when none is composed, every marker SHALL be recorded as unconfirmed, never as passed, and bungo SHALL say so.

#### Scenario: declared-voice-skill-composed
- **GIVEN** a project whose rules layers declare a style skill whose id names `shakespeare`
- **WHEN** `bungo rewrite --story <id> --style <word> --align-to shakespeare` runs
- **THEN** the voice skill is composed for the rewrite and align steps, and the alignment names concrete voice markers whose spans the host found in the script

#### Scenario: no-voice-skill-markers-unconfirmed
- **GIVEN** a project with no composed voice skill for the person named by `--align-to`
- **WHEN** the rewrite is filed
- **THEN** every voice marker of the alignment is listed in the record's `voice_markers_unconfirmed`, none is reported as passed, and the assembly carries a hint saying no voice skill for that person is composed

#### Scenario: marker-span-not-found-rejected
- **GIVEN** an alignment with a voice marker whose quoted span is not in the host's copy of the script
- **WHEN** the rewrite is filed
- **THEN** that marker is reported as resting on a span the host cannot find, and rejected

### Requirement: Facts, visuals and gaps in the alignment
The alignment SHALL list facts as `kept`, `missing` and `invented`, visual mismatches under `visuals.mismatches`, and gaps by claim id under `left_out`. Every fact-locked number and claim the material explains SHALL be kept as written, a claim the material marks as failed SHALL NOT reappear, a claim the material does not source SHALL be left out or listed as invented, and gaps SHALL never be filled by the writer, the reviewer or the host. The host SHALL check number tokens itself from its own copies of the script, the base and the material. A visual mismatch SHALL be a note, not a refusal.

#### Scenario: dropped-and-invented-facts
- **GIVEN** a base and material that both state a fact-locked number
- **WHEN** a rewrite drops that number and states a number token that neither the base nor the material states
- **THEN** the host's fact check lists the dropped number as missing and the other as invented, and the align step lists a restated failed claim under `facts.invented`

#### Scenario: visual-mismatch-is-a-note
- **GIVEN** a rewrite whose visual direction for a scene contradicts its words
- **WHEN** the align step reviews it
- **THEN** the mismatch is listed under `visuals.mismatches` and shown to the person, and the rewrite is still filed

#### Scenario: acceptance-test-real-story
- **GIVEN** a real project's story whose accepted copy and material lock 550 AU, 100 billion×, 10 km, a $2M study and the string of pearls, and mark as failed $40B as approved, five pearls as fixed and Starship as part of NASA's plan, with no `--align-to`
- **WHEN** it is rewritten with `--style screenplay` into a full script
- **THEN** the script has scenes or shots with picture, voiceover, timing and on-screen text, keeps every locked number and claim, never reintroduces a failed claim, and the alignment checks genre and style fit, the goal, the fact gate and visual consistency and says no named voice was checked
