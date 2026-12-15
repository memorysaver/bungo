## ADDED Requirements

### Requirement: A style opts into the single-shot video prompt mode
A rules layer's `script_types.<style>.video_prompt` object SHALL turn the single-shot video prompt mode on for that style; its optional `label` SHALL be free text that bungo shows and records and never branches on. In the mode, `bungo rewrite` SHALL hand the writer the video script shape, the art-direction anchor and the cards in force, and the bundled craft references; SHALL hand the cinematographer (when the style has one) and the reviewer the references, the anchor and the cards; SHALL refuse a writer's script that lacks what the mode requires; SHALL refuse a cinematographed script that changed `piece`, a scene's `beats` or a scene's `dialogue`; and SHALL require a `video_prompt` section (fit, notes, breaks) in the alignment. A style without `video_prompt` SHALL rewrite exactly as before, and its pairing digest SHALL be unchanged.

#### Scenario: mode-reaches-every-role
- **GIVEN** a style whose script type has `video_prompt` and an art-direction anchor and cards in the story's layers
- **WHEN** `bungo rewrite --story <id> --style <style>` runs its steps
- **THEN** the writer's, the cinematographer's and the reviewer's packets carry the four craft references as inputs, and the writer's packet carries the anchor word for word and the card ids

### Requirement: The script carries a whole-piece section, beats, dialogue and a dialogue lock, checked by the host
Both script versions SHALL accept an optional `piece` section (`total_seconds`, `art_direction`, `cards`, `extra_cards`, `performance`, `sound`, `negatives`, `dialogue_lock`, `punchline`), and per scene optional `beats` (each with `seconds` as a range from the scene's start, or `duration`, never both, and `action`, with optional `camera`, `performance` and `sound`) and `dialogue` (speaker, line, optional `at_seconds`). `voiceover` SHALL be optional on every scene of every script. When present, the host SHALL check: a scene with beats has numeric seconds and its beats run from 0 without gap or overlap and end at the scene's seconds; with `piece.total_seconds` the scenes add up to it; with a dialogue lock every dialogue entry is one of the lock's lines by speaker and words (whitespace normalised), a lock line with `at_seconds` is spoken in that second of the piece, `no_narration: true` allows no narrated scene, and otherwise a narrated scene's voiceover is one of the lock's lines; the punchline's seconds lie inside the piece. A script without these fields SHALL read and validate as before.

#### Scenario: beats-sum
- **GIVEN** a scene of 6 seconds with beats of 0 to 2 seconds and 4 seconds, and a second scene of 4 seconds, and `piece.total_seconds` 10
- **WHEN** the script is validated
- **THEN** no problem is reported

#### Scenario: beats-miss
- **GIVEN** a scene of 6 seconds whose beats add up to 5
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names 5 and 6 seconds

#### Scenario: scenes-miss-total
- **GIVEN** scenes of 6 and 4 seconds and `piece.total_seconds` 12
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names 10 and 12 seconds

#### Scenario: voiceover-optional
- **GIVEN** a v1 script whose scenes have no voiceover
- **WHEN** it is validated and read back
- **THEN** no problem is reported and each scene reads with an empty voiceover

#### Scenario: dialogue-lock-holds
- **GIVEN** a dialogue lock with one line and `no_narration` true, and a scene whose dialogue speaks that line at the locked second and whose voiceover is null
- **WHEN** the script is validated
- **THEN** no problem is reported

#### Scenario: dialogue-lock-violated
- **GIVEN** the same lock and a scene whose dialogue speaks another line
- **WHEN** the script is validated
- **THEN** it is refused with a problem that quotes the line and says it is not one of the lock's lines

#### Scenario: no-narration
- **GIVEN** a dialogue lock with `no_narration` true and a scene with a voiceover
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names the scene's narration

### Requirement: Art-direction anchor and cards are settings slots of the layers
A rules layer SHALL accept a top-level `video_prompt` object with an optional `art_direction` text and optional `cards` (id, optional kind, names, text, optional expressions with name and text). The latest layer's `art_direction` SHALL win; cards SHALL be a union by id in layer order, a later card with the same id replacing the earlier one. bungo SHALL ship no anchor and no card. A misshapen slot SHALL be refused as a layer error.

#### Scenario: brand-anchor-and-series-cards
- **GIVEN** a brand layer with an `art_direction` and a series layer with two cards
- **WHEN** a mode prompt is assembled for a story of that brand and series
- **THEN** the art-direction section holds the anchor word for word and the cards section holds both cards word for word, with their expressions

### Requirement: bungo video-prompt assembles one paste-ready prompt, checks it and records it
`bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label <text>] [--dry-run]` SHALL read the rewrite's script from the host's own evidence (the latest finished rewrite when none is named), the anchor and cards in force and the label (the flag, else the style's label), SHALL check the script in the mode and every id of `piece.cards` against the cards, and on any problem SHALL exit 1 with `video_prompt_invalid`, list every problem and record nothing. Otherwise it SHALL build exactly eight sections in this order: art direction, character and prop cards, beats second by second, camera, performance timing, sound and dialogue, negatives, punchline; each part SHALL be text from a field with where it came from, and seconds SHALL count from the piece's start. It SHALL write `video-prompt.md` and `video-prompt.json` (`bungo-video-prompt/v1`) under the story's evidence and append a `video-prompt` record naming the rewrite with the digests of both files and of the script. `--dry-run` SHALL write nothing. It SHALL call no model and no video API, and a run's shell SHALL NOT record one.

#### Scenario: full-prompt-in-order
- **GIVEN** a finished rewrite whose script carries every field of the mode
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** the Markdown has the eight section headings in order, the record is on the ledger, and `--json` carries the record and the eight sections

#### Scenario: global-section
- **GIVEN** a mode script whose art direction and negatives are in `piece`
- **WHEN** the prompt is assembled
- **THEN** the art-direction and negatives sections hold them, and the beats section holds scene 1 without them

#### Scenario: invalid-prompt-records-nothing
- **GIVEN** a rewrite whose script lacks a punchline and names a card no layer has
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** it exits 1 with `video_prompt_invalid`, names both problems, and the ledger is unchanged

### Requirement: The craft knowledge ships with bungo and is discoverable
bungo SHALL ship four references, `camera-moves`, `performance`, `punchline` and `negatives`, printed by `bungo --skill --ref <name>` and listed in the main skill and the help's agent block; each entry SHALL give a term, its meaning and when to use it.

#### Scenario: knowledge-discoverable
- **GIVEN** the bundled skill
- **WHEN** `bungo --skill --ref camera-moves` runs
- **THEN** it prints the camera-move vocabulary, and `bungo --skill` names all four references

### Requirement: The video prompt is a stage of the recorded process
`video-prompt` SHALL be a stage bungo observes: a `video-prompt` record of a piece, ordered after `frame-sheet` and before `rewrite-accepted`. For the piece in hand it SHALL count only when it names the current rewrite; its command SHALL be `bungo video-prompt --story <id> --rewrite <current rewrite>`, and with no rewrite on the live chain it SHALL have no command and `next.missing` SHALL name `rewrite`. Workflow records derived before it SHALL read as before.

#### Scenario: workflow-stage
- **GIVEN** past pieces that each went from a rewrite to a video prompt, and a piece with a finished rewrite and no video prompt
- **WHEN** `bungo next` runs for it with a derived workflow
- **THEN** `recommended` is `bungo video-prompt --story <id> --rewrite <its current rewrite>`
