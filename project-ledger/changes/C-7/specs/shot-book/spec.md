## ADDED Requirements

### Requirement: A script type opts in to a shot book of lock cards
A script type MAY name `script_types.<style>.shot_book`, with a required `lock_cards` path inside the project and optional `transition_kinds`. The lock-cards file SHALL be `bungo-lock-cards/v1`: an anchor naming format, light, the six colour fields (dominant, accents, saturation, contrast, blacks, highlights), texture, sound (text or null) and negatives, plus cards each with a unique id, `names`, `text` and reference images that are among the script type's configured `reference_images`. A file that is missing, an absolute path, outside the project, not a regular file, not JSON or misshapen SHALL refuse the assembly with `lock_cards_unusable` before any agent starts, and nothing SHALL be written. The lock cards SHALL be a packet input of the rewrite, cinematography and align steps, and the cinematography and align packets SHALL carry the anchor word for word and the cards by id and `names`. A `shot_book` on a script type with no cinematographer SHALL run nothing and say so; a script type without a `shot_book` SHALL run exactly as in 0.15.1.

#### Scenario: shot-book-files-v2-and-sheet
- **GIVEN** a script type with a cinematographer and a `shot_book` naming a valid lock-cards file
- **WHEN** a rewrite in that style runs
- **THEN** it runs brief, rewrite, cinematography and align, the filed script is `bungo-script/v2` with colour, sound and n + 1 seams, a frame sheet is filed, and the record carries the lock-cards digest and the frame sheet's digest

#### Scenario: no-shot-book-unchanged
- **GIVEN** a script type with a cinematographer and no `shot_book`
- **WHEN** a rewrite in that style runs
- **THEN** the cinematographer hands in a v1 script with the 0.15.1 camera section, no frames file and no frame sheet are filed, and the pairing digest is the same as without this change

#### Scenario: unusable-lock-cards-refused
- **GIVEN** a `shot_book` whose lock-cards file is missing, outside the project, misshapen, or has an anchor missing a colour field
- **WHEN** a rewrite in that style is assembled
- **THEN** bungo refuses with `lock_cards_unusable`, no agent starts and nothing is written

### Requirement: Colour on every scene, held to the anchor's knobs
Under a shot book every scene's camera section SHALL carry `colour` with `dominant`, `accent` and `rest`, and a `departures` list, empty when the scene holds the anchor; each departure SHALL name one of the six anchor colour fields as its knob, with `to` and `why`. `transition_in` and `transition_out` SHALL NOT appear in a v2 camera section: the seam owns the handover. Colour findings SHALL go in the alignment's `camera.breaks`. No proportion SHALL be a number the host checks.

#### Scenario: departure-with-unknown-knob-rejected
- **GIVEN** a v2 script under a shot book
- **WHEN** a scene's colour departure names a knob that is not one of dominant, accents, saturation, contrast, blacks or highlights
- **THEN** the cinematography candidate is rejected naming the departure

#### Scenario: v2-camera-with-transition-rejected
- **GIVEN** a v2 script under a shot book
- **WHEN** a scene's camera section still carries `transition_in` or `transition_out`
- **THEN** the candidate is rejected, saying the seam states the handover

### Requirement: Sound on the script and on every scene
Under a shot book the script SHALL carry a `sound` section with `bed` and `music`, each text or null, and every scene SHALL carry a `sound` section with a `bed`, a list of `cues` and `music` (text or null). A cue SHALL name what is heard and what it serves, and SHALL have `at` or `on`, never both. The host SHALL check that a numeric `at` lies inside the scene's timing and SHALL look an `on` span up in its own copy of that scene's voiceover; a cue that fails either check SHALL reject the candidate. The voiceover SHALL stay the writer's and the only voice.

#### Scenario: cue-quoting-missing-words-rejected
- **GIVEN** a v2 script under a shot book
- **WHEN** a scene's cue has `on` quoting words that scene's voiceover does not have
- **THEN** the host rejects the candidate, naming the cue

#### Scenario: cue-outside-scene-timing-rejected
- **GIVEN** a v2 script under a shot book
- **WHEN** a scene's cue has an `at` greater than the scene's timing
- **THEN** the host rejects the candidate, naming the cue and the scene's timing

### Requirement: One seam per adjacent pair, one verdict per seam
A v2 script of n scenes SHALL carry exactly n + 1 `seams`, in scene order: the opening (`from` null), one per adjacent pair, and the ending (`to` null), each with `kind`, `carries`, `state` and `sound` (text or null). When `transition_kinds` is configured, a seam's kind SHALL be one of them, else the candidate is rejected. The alignment of a shot-book rewrite SHALL carry `camera.pairs` with one verdict per seam (`from`, `to`, `holds` yes or no, `note`) and `sound` and `frames` sections; an alignment that leaves a seam without a verdict SHALL be refused, naming the pair. `holds` SHALL be read leniently the way lists of text are.

#### Scenario: missing-or-misordered-seam-rejected
- **GIVEN** a v2 script under a shot book
- **WHEN** it has fewer than n + 1 seams, or a seam whose `from` and `to` do not follow the scene order
- **THEN** the candidate is rejected naming the seam count or the seam

#### Scenario: unconfigured-seam-kind-rejected
- **GIVEN** a shot book with `transition_kinds` configured
- **WHEN** a seam's kind is not one of them
- **THEN** the candidate is rejected naming the kind

#### Scenario: alignment-skipping-a-seam-refused
- **GIVEN** a shot-book rewrite whose script has its seams on record
- **WHEN** the align step's `camera.pairs` has no verdict for one seam
- **THEN** the alignment is refused, naming that seam's pair

### Requirement: The cinematographer hands in frames; the host files a frame sheet
Under a shot book the cinematographer SHALL hand in `frames.json` (`bungo-frames/v1`) beside the script. The host SHALL check that every scene has one start and one end frame, that ids are the scene id and the moment and are unique, that `at_seconds` is 0 for a start, the scene's timing for an end and strictly inside for a key frame, that `same_as` names only the previous scene's end frame, that every cited card is in the lock cards and every cited image is an input, that no frame text holds a number token, and that a scene with on-screen text has a frame with a `keep_clear` region; any failure SHALL reject the candidate. When the rewrite is filed, the host SHALL write `frame-sheet.json` into the rewrite's evidence: each frame as ordered text parts with where each came from, its negatives, its images and a per-frame sha256, with the anchor and card words resolved by the host byte-identical to the lock-cards file.

#### Scenario: frame-citing-unknown-card-rejected
- **GIVEN** a frames file under a shot book
- **WHEN** a frame cites a card id that is not in the lock-cards file
- **THEN** the candidate is rejected naming the frame and the card

#### Scenario: frame-holding-a-figure-rejected
- **GIVEN** a frames file under a shot book
- **WHEN** a frame's text holds a number token
- **THEN** the candidate is rejected, naming the figure, because no figure belongs in a frame

#### Scenario: locked-words-byte-identical
- **GIVEN** two frames that cite the same card
- **WHEN** the host builds the frame sheet
- **THEN** both frames carry that card's text byte-identical, and every frame carries the anchor's words byte-identical, each part labelled with where it came from

### Requirement: A shot-book version is locked by digest; drift is reported
The cinematography candidate tree digest SHALL cover both `script.json` and `frames.json`. The pairing digest SHALL include the `lock_cards` path and `transition_kinds` only when a `shot_book` is configured, so a pairing without one digests as before. The rewrite record SHALL carry, under `cinematography.shot_book`, the lock-cards path and sha256, the transition kinds, the frame count and the frame sheet's sha256. Each frame's digest SHALL be computed over its resolved parts, negatives and image digests. A rewrite from a rewrite under a shot book SHALL hand the cinematographer the previous frames, and its task SHALL say to hand back the previous camera, sound and frames of each scene whose writer fields are unchanged and that the person's reaction asks no change to. `bungo series show` SHALL mark an episode whose recorded lock-cards digest no longer matches the file on disk as shot against other lock cards; nothing SHALL be re-shot for it and no rewrite SHALL be blocked.

#### Scenario: edited-card-reported-in-series-show
- **GIVEN** an episode rewrite filed under a shot book, and the lock-cards file edited afterwards
- **WHEN** `bungo series show --story <id>` is run
- **THEN** the episode is marked as shot against other lock cards, and nothing is re-run

#### Scenario: previous-frames-handed-on
- **GIVEN** a shot-book rewrite with a reaction from the person, and a second rewrite run with `--from-rewrite`
- **WHEN** the cinematography step's packet is built
- **THEN** it carries the previous frames as an input, and a frame handed back unchanged gets the same digest in the new sheet as in the previous one

#### Scenario: cinematographer-voiceover-change-still-rejected
- **GIVEN** a shot-book rewrite
- **WHEN** the cinematographer hands back a v2 script that changes a voiceover
- **THEN** the candidate is rejected as a change to the writer's copy
