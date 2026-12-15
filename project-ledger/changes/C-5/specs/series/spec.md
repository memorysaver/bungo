## ADDED Requirements

### Requirement: A series bible is a ledger record
A series bible SHALL be a ledger record of type `series` on the story it belongs to, not a second story. Its bible SHALL follow the `bungo-series/v1` shape: a logline, the episodes (each with a whole number from 1, a hook and the details it owns), the continuous space the episodes share, the handoffs between episodes, and the shared fact lock as a reference to the story's material, never a second copy of the facts. bungo SHALL hold no fixed episode count, episode shape, hook template or handoff list and SHALL NOT branch on an episode number in code. The bible record SHALL NOT rename the `series` rules-layer kind: the two live in different namespaces.

#### Scenario: series-draft-records-a-bible
- **GIVEN** a story with accepted copy and routes for the series and series-review steps
- **WHEN** `bungo series draft --story <id>` is run
- **THEN** a writer step hands in a bible with a logline, an episode breakdown, a space setting and handoffs, and the host records it on the ledger as a `series` record that is not yet accepted

#### Scenario: misshapen-bible-rejected
- **GIVEN** a series step candidate whose bible has no episodes, an episode with no hook or nothing it owns, a repeated episode number, no space or no fact lock
- **WHEN** the host checks the candidate
- **THEN** the candidate is rejected with the shape problems named, and no series record is written from it

### Requirement: The bible goes through the same loop as a draft
`bungo series draft --story <id>` SHALL run a writer step that drafts the bible from the accepted copy and the person's words, then a reviewer step in a run of its own that checks it against the goal, the facts and the arc and reports findings as notes, not a verdict. `bungo series feel --story <id> --series <series-id>` SHALL record the person's reaction to a bible, typed or relayed verbatim, and SHALL NOT move the draft loop. `bungo series accept --story <id> --series <series-id>` SHALL make a bible final only from a person's acceptance, typed or relayed, and SHALL record the bible's digest on the record; the reviewer SHALL never accept. `bungo series show --story <id> [--series <series-id>]` SHALL read the bibles back. `bungo series draft` SHALL refuse `--series` with `series_draft_takes_no_series`.

#### Scenario: bible-reviewed-in-own-run
- **GIVEN** a bible drafted by the writer's role
- **WHEN** the series-review step runs
- **THEN** it runs as the reviewer's role in its own run, and its findings are recorded as notes on the series record

#### Scenario: accept-records-digest
- **GIVEN** a series record that is not accepted
- **WHEN** `bungo series accept --story <id> --series <series-id> --relayed-from <where> --verbatim "<their words>"` is run
- **THEN** the record is marked accepted with the bible's digest and the person's words and source, and accepting it again is refused with `series_accepted`

#### Scenario: series-feel-leaves-draft-loop
- **GIVEN** a story with a series record
- **WHEN** the person's reaction to the bible is recorded with `bungo series feel`
- **THEN** the reaction names the bible and the draft loop's next step does not change

### Requirement: An episode rewrite binds to an accepted bible
`bungo rewrite --story <id> --style <word> --series <series-id> --episode <n>` SHALL write one episode against an accepted bible. `--series` and `--episode` SHALL be given together or not at all; either alone SHALL be refused with `series_needs_episode`. `--series` with `--from-rewrite` SHALL be refused with `series_with_from_rewrite`. A bible that does not exist SHALL be refused with `series_missing`, one that is not accepted with `series_not_accepted` naming `bungo series accept`, and an episode number the bible lacks with `episode_missing`. Each refusal SHALL write nothing and start no agent. The writer SHALL receive the bible, the episode's hook and owned details and the handoffs into and out of it, and SHALL write only that episode; the record SHALL carry the bible id, the episode number and the bible digest it was written against. The style SHALL stay a free word; bungo SHALL NOT branch on the word `series`.

#### Scenario: episode-records-bible-digest
- **GIVEN** an accepted bible
- **WHEN** `bungo rewrite --story <id> --style screenplay --series <series-id> --episode 1` is run
- **THEN** episode 1 is written against the bible and its rewrite record carries the series id, the episode number and the bible digest it used

#### Scenario: series-without-episode-refused
- **GIVEN** a story with an accepted bible
- **WHEN** `bungo rewrite` is run with `--series` but no `--episode`, or with `--episode` but no `--series`
- **THEN** bungo refuses with `series_needs_episode`, nothing is written and no agent starts

#### Scenario: unaccepted-bible-refused
- **GIVEN** a bible that is not accepted
- **WHEN** an episode rewrite names it with `--series`
- **THEN** bungo refuses with `series_not_accepted`, the message names `bungo series accept`, and nothing is written

#### Scenario: series-with-from-rewrite-refused
- **GIVEN** a story with an accepted bible and an earlier rewrite
- **WHEN** `bungo rewrite` is run with both `--series` and `--from-rewrite`
- **THEN** bungo refuses with `series_with_from_rewrite` and nothing is written

### Requirement: Continuity is a check the align step reports
For an episode rewrite, the align step SHALL hand in a `continuity` section in `alignment.json` (fit `yes`, `partly` or `no`, notes, and `breaks`), checked after the facts and before the visuals: an opening that does not follow the previous episode's ending and its hook, an ending that does not hand off to the next episode, or a detail the bible gives to another episode. The previous episode's script, when one exists, SHALL be supplied to the align step from the host's own evidence, never from a file handed in now; for the first episode the align step checks against the bible's handoffs alone and says so. The host SHALL add its own check: a detail the bible gives to another episode, found in the script in the bible's words, SHALL be reported as a break. A continuity break SHALL be reported like a fact failure and SHALL NOT refuse the rewrite. The align run SHALL be the reviewer's role in its own run, targeting the episode's rewrite run.

#### Scenario: previous-episode-break-reported
- **GIVEN** an accepted bible and a filed episode 1 bound to it
- **WHEN** episode 2 is rewritten and the align step lists an opening that does not follow episode 1's ending under `continuity.breaks`
- **THEN** the align step was given episode 1's script from the host's evidence, and the break is reported with the rewrite

#### Scenario: owned-detail-of-another-episode
- **GIVEN** an accepted bible that gives a detail to episode 2
- **WHEN** episode 1's script states that detail in the bible's words
- **THEN** the host lists it as a continuity break naming episode 2, marked as the host's check, and the rewrite is still filed

#### Scenario: episode-writer-never-reviews
- **GIVEN** an episode rewrite whose steps have run
- **WHEN** the host files it
- **THEN** the align run is the reviewer's role in its own run, and its review target is the episode's rewrite run

### Requirement: A re-accepted bible marks episodes stale and rewrites nothing
`bungo series show` SHALL list every episode with the bible digest it was written against and mark as stale each episode whose digest no longer matches the latest accepted bible. The host SHALL NOT rewrite a stale episode on its own and SHALL NOT block a new rewrite on staleness.

#### Scenario: re-accepted-bible-marks-stale
- **GIVEN** an episode written against an accepted bible, and a new bible drafted and accepted with a different digest
- **WHEN** `bungo series show --story <id>` is run
- **THEN** the episode is listed with its old digest and marked stale, and no rewrite is started or recorded for it
