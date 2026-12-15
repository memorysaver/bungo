## ADDED Requirements

### Requirement: Shot design is a step of rewrite
When the script type of a rewrite's style configures a cinematographer, `bungo rewrite` SHALL run the steps brief, rewrite, cinematography, align, in that order; there SHALL be no separate shoot command and no second ledger object, and one rewrite record SHALL be written per invocation. The cinematographer SHALL hand back the writer's script with a `camera` section on every scene and SHALL change no copy: the host SHALL compare scene ids, picture, voiceover, timing and on-screen text with its own copy of the writer's script and SHALL reject a candidate that changes any of them.

#### Scenario: paired-style-runs-four-steps
- **GIVEN** a rules layer whose `script_types` entry for `screenplay` names a writer, a cinematographer and a reviewer on three different models
- **WHEN** `bungo rewrite --story <id> --style screenplay` runs
- **THEN** it runs brief, rewrite, cinematography and align, every scene of the filed script carries a complete `camera` section, and the record carries the pairing digest and the three routes that ran

#### Scenario: cinematographer-changes-copy-rejected
- **GIVEN** a writer's script on record for a cinematographed rewrite
- **WHEN** the cinematographer hands back a script that changes a voiceover, a picture, a timing or an on-screen text
- **THEN** the host rejects the candidate, naming the changed field as the writer's copy

### Requirement: Three roles on three models, with reference images
`cinematographer` SHALL be a role of the script stage beside `writer` and `reviewer`. When a script type configures a cinematographer, the writer, cinematographer and reviewer routes SHALL resolve to three different models (adapter kind and model); otherwise the assembly SHALL be refused with `cinematography_same_model`, naming the two roles that collide, before any agent starts. Reference images the script type names SHALL be copied into the cinematography and align packets as named inputs with their digests, and the prompt SHALL tell the agent to open each image before designing or judging composition; an image that is missing, an absolute path, outside the project, not a regular file or not an image file SHALL refuse the assembly with `reference_image_unusable` before any agent starts. On the staged path the cinematographer SHALL belong to the `rewrite` module, and with that module off the staged script stage SHALL be unchanged.

#### Scenario: same-model-refused
- **GIVEN** a script type whose writer and cinematographer routes resolve to the same adapter kind and model
- **WHEN** a rewrite in that style is assembled
- **THEN** bungo refuses with `cinematography_same_model`, names the two roles, and no agent starts

#### Scenario: reference-images-in-packets
- **GIVEN** a script type that names reference image files inside the project
- **WHEN** the cinematography and align steps are built
- **THEN** each image is copied into both packets as a named input with its sha256, the prompt names the inputs, and the record carries each image's path and digest

#### Scenario: missing-reference-image-refused
- **GIVEN** a script type that names a reference image file that does not exist
- **WHEN** a rewrite in that style is assembled
- **THEN** bungo refuses with `reference_image_unusable` and nothing is written

### Requirement: The script-type pairing lives in the rules layers
A rules layer MAY declare `script_types`, keyed by the exact style word, with a route per role (`writer`, `cinematographer`, `reviewer`), `vfx_techniques` and `reference_images` (paths relative to the project root). bungo SHALL match the style word against the project's own keys and SHALL ship no built-in script type and no built-in model. Layers SHALL merge outside-in: a later layer's route for a role replaces an earlier one, the technique and image lists are unions in layer order, and a placeholder route routes nothing. The resolved pairing SHALL be digested and recorded on the rewrite record with the routes that ran, the technique list and each reference image's path and digest. A style with no `script_types` entry, or an entry with no cinematographer, SHALL rewrite exactly as before; an entry naming only a cinematographer SHALL keep the writer and reviewer routes the story already had. A pairing with an unknown key or a route missing its model SHALL be refused.

#### Scenario: no-cinematographer-runs-old-steps
- **GIVEN** a style with no `script_types` entry, or an entry with no cinematographer
- **WHEN** a rewrite in that style runs
- **THEN** it runs brief, rewrite and align only, and the filed script has no camera requirement

#### Scenario: invalid-pairing-refused
- **GIVEN** a rules layer whose `script_types` entry has an unknown key or a route with no model
- **WHEN** the layers are composed
- **THEN** bungo refuses the layer with a config error

#### Scenario: dry-run-shows-pairing
- **GIVEN** a style whose script type configures a cinematographer
- **WHEN** `bungo rewrite --story <id> --style <word> --dry-run` is run
- **THEN** the output shows the cinematographer route with the pairing digest, the configured effects and the steps it would run, and nothing is started

### Requirement: The camera section, with effects only from the achievable set
Every scene of a cinematographed script SHALL carry a `camera` section with shot size, camera move, its motivation, lens, focus and depth behaviour, transition in, transition out, an effect (`vfx`) and light. `vfx` MAY be null; when present it SHALL name a technique and the technical detail it serves, and when `vfx_techniques` is configured the technique SHALL be one of them, else the host rejects the candidate. bungo SHALL check that shot size, move and lens are present and SHALL NOT check them against a fixed list. Camera text SHALL NOT enter the host's number-token fact check.

#### Scenario: incomplete-camera-rejected
- **GIVEN** a cinematographed script with a scene whose camera section lacks a field such as `motivation`
- **WHEN** the host checks the cinematography candidate
- **THEN** the candidate is rejected naming the missing camera field

#### Scenario: unconfigured-technique-rejected
- **GIVEN** a script type with configured `vfx_techniques`
- **WHEN** a scene's `vfx.technique` is not one of them
- **THEN** the candidate is rejected naming the technique; a scene with `vfx` null passes this check

### Requirement: The reviewer checks the camera
When a rewrite was cinematographed, the alignment SHALL gain a `camera` section (fit `yes`, `partly` or `no`, notes, and `breaks`), checked after continuity and before the visuals: the camera stays inside the series bible's continuous space when the rewrite is an episode, no effect contradicts the physics being explained, every effect serves the detail it claims, and each shot serves the hook; a move with no motivation is a break. A camera break SHALL be reported like a continuity break and SHALL NOT refuse the rewrite. An episode rewrite with a cinematographer SHALL still get the continuity check.

#### Scenario: camera-break-reported
- **GIVEN** a cinematographed rewrite whose align step lists a break under `camera.breaks`
- **WHEN** the host files the rewrite
- **THEN** the break is reported with the rewrite the way a continuity break is, and the rewrite is filed

#### Scenario: episode-alignment-carries-both
- **GIVEN** an episode rewrite bound to an accepted bible, in a style whose script type configures a cinematographer
- **WHEN** the align step is asked for its alignment
- **THEN** the alignment shape it is given carries both a `continuity` and a `camera` section
