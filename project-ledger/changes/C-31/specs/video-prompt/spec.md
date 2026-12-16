## ADDED Requirements

### Requirement: A style opts into the single-shot video prompt mode
A rules layer's `script_types.<style>.video_prompt` object SHALL turn the single-shot video prompt mode on for that style; its optional `label` SHALL be free text that bungo shows and records and never branches on. In the mode, `bungo rewrite` SHALL hand the writer the video script shape, the art-direction anchor and the cards in force, and the bundled craft references; SHALL hand the cinematographer (when the style has one) and the reviewer the references, the anchor and the cards. The cards SHALL reach all three whole — id, kind, names, text and expressions — listed in the packet and as the hashed packet input `video-prompt/cards.json` with where each came from. The mode's packet section SHALL say where the mode reads the general rewrite task differently: a voiceover is null where nothing is narrated and a piece may be silent or have dialogue only; on-screen text spoken in dialogue counts as spoken; the rule for flowing narration applies to every spoken line; the cinematographer times the cues of a scene without narration with `at`; the reviewer reads fluency over what is spoken, and in a piece with no spoken words judges each transition on picture and sound; under a shot book the writer still writes `piece` once while each scene's look, sound section, the seams and the frames stay the cinematographer's. `bungo rewrite` SHALL refuse a writer's script that lacks what the mode requires; SHALL refuse a cinematographed script that changed `piece`, a scene's `beats` or a scene's `dialogue`, and a cinematographer's file that is not a JSON object, with its problems and never a crash; and SHALL require a `video_prompt` section (fit, notes, breaks) in the alignment. A style without `video_prompt` SHALL rewrite exactly as before, and its pairing digest SHALL be unchanged: on a script without `piece`, a cinematographer's `beats` and `dialogue` SHALL NOT be compared with the writer's, and an alignment's `video_prompt` key, null or not, SHALL be ignored.

#### Scenario: mode-reaches-every-role
- **GIVEN** a style whose script type has `video_prompt` and a cinematographer, and an art-direction anchor and a card with an expression in the story's layers
- **WHEN** `bungo rewrite --story <id> --style <style>` runs its steps
- **THEN** the writer's, the cinematographer's and the reviewer's packets carry the four craft references and `video-prompt/cards.json` as inputs, the input's digest matches its text, and each packet's prompt holds the card's text and its expression

#### Scenario: silent-and-dialogue-only-instructions
- **GIVEN** a style in the mode with a cinematographer
- **WHEN** the steps' packets are written
- **THEN** the writer's says a voiceover is null where nothing is narrated and the flow rule covers every spoken line, the cinematographer's says cues without narration use `at`, and the reviewer's says how fluency is read with no spoken words

#### Scenario: non-mode-cinematography
- **GIVEN** a style without `video_prompt` and with a cinematographer, whose writer's script has no `piece` but has `beats` and `dialogue`
- **WHEN** the cinematographer hands the script back without them and the reviewer's alignment has `video_prompt: null`
- **THEN** the rewrite is recorded, and its alignment has no `video_prompt` section

#### Scenario: cinematographer-not-json
- **GIVEN** a style in the mode with a cinematographer whose file is not JSON
- **WHEN** the rewrite collects it
- **THEN** the step is rejected with its problems and no rewrite is recorded

### Requirement: The script carries a whole-piece section, beats, dialogue and a dialogue lock, checked by the host
Both script versions SHALL accept an optional `piece` section (`total_seconds`, `art_direction`, `cards`, `extra_cards`, `performance`, `sound`, `negatives`, `dialogue_lock`, `punchline`), and per scene optional `beats` (each with `seconds` as a range from the scene's start, or `duration`, never both, and `action`, with optional `camera`, `performance` and `sound`) and `dialogue` (speaker, line, optional `at_seconds`). `voiceover` SHALL be optional on every scene of every script. Null SHALL be the same as absent, a card's `kind` and `expressions` included. In the mode, and outside it only on a script that carries `piece`, the host SHALL check the fields present: a scene with beats has numeric seconds and its beats run from 0 without gap or overlap and end at the scene's seconds; with `piece.total_seconds` the scenes add up to it; a dialogue entry's `at_seconds` is from 0 and before its scene's seconds; a scene's `sound` has a bed and well-formed cues and a camera's `colour` has its owners and departures, else a named problem; in the mode without a shot book, a cue's `at` lies inside its scene and its `on` quotes words the scene speaks in its voiceover or dialogue; the punchline's seconds lie inside the piece. With a dialogue lock, one resolution SHALL both check and place every spoken thing: a dialogue entry speaks a lock line with the same speaker and words (whitespace normalised), a scene's voiceover (when `no_narration` is false) one with the same words; a lock line's `at_seconds` lies in the span of the scene that speaks it, narration included, and in the entry's own second when the entry gives one; an entry with its own second speaks the lock line at exactly that second, else the nearest one in that second, else one with no second, and such entries are resolved before entries without a second; each lock line is spoken once; a spoken thing with no second of its own that fits lock lines at different seconds is refused as ambiguous; `no_narration: true` allows no narrated scene. A script outside the mode without `piece` SHALL validate as before, and a filed script read back outside the mode SHALL never be refused for these fields: beats, dialogue, a scene sound, a colour or a `piece` that do not read are left out of the script as the host holds it.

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

#### Scenario: lock-narration-window
- **GIVEN** a lock line at 8 seconds with `no_narration` false and a scene of 0 to 7 seconds that narrates it
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names 0-7 seconds and 8 seconds

#### Scenario: lock-ambiguous
- **GIVEN** two lock lines with the same speaker and words at 8 and 10 seconds, and a dialogue entry with no second that speaks them
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names both seconds and asks for the entry's `at_seconds`

#### Scenario: lock-exact-seconds
- **GIVEN** two lock lines with the same speaker and words at 8 and 8.5 seconds, and dialogue entries that speak them at exactly 8 and 8.5 seconds
- **WHEN** the script is validated and the prompt is assembled
- **THEN** no problem is reported, and the prompt places the lines at 8 s and 8.5 s

#### Scenario: lock-scene-window
- **GIVEN** a scene that ends at 6.5 seconds and an entry in it at 6.1 seconds that speaks a lock line locked at 6.7 seconds
- **WHEN** the script is validated
- **THEN** it is refused with a problem that names 6.1 and 6.7 seconds

#### Scenario: mode-cues
- **GIVEN** a mode script whose scene of 7 seconds has a cue at 22 seconds, and a scene with nothing spoken whose cue quotes words with `on`
- **WHEN** the script is validated
- **THEN** it is refused with a problem for each cue

#### Scenario: legacy-read-back
- **GIVEN** a script with no `piece`, filed by a style outside the mode, whose scene has `dialogue` as text, `beats` as plain strings, or `sound` with cues as text
- **WHEN** it is validated outside the mode and read back
- **THEN** no problem is reported, and the scene reads without those fields

### Requirement: Art-direction anchor and cards are settings slots of the layers
A rules layer SHALL accept a top-level `video_prompt` object with an optional `art_direction` text and optional `cards` (id, optional kind, names, text, optional expressions with name and text). The latest layer's `art_direction` SHALL win; cards SHALL be a union by id in layer order, a later card with the same id replacing the earlier one. bungo SHALL ship no anchor and no card. A misshapen slot, or a card or expression with a key it does not have, SHALL be refused as a layer error. A null `kind` or `expressions` SHALL be absent.

#### Scenario: brand-anchor-and-series-cards
- **GIVEN** a brand layer with an `art_direction` and a series layer with two cards
- **WHEN** a mode prompt is assembled for a story of that brand and series
- **THEN** the art-direction section holds the anchor word for word and the cards section holds both cards word for word, with their expressions

#### Scenario: unknown-card-key
- **GIVEN** a layer card with a key `expression`
- **WHEN** the layer is read
- **THEN** it is refused as `invalid_layer`

### Requirement: bungo video-prompt assembles one paste-ready prompt, checks it and records it
`bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label <text>] [--dry-run]` SHALL read the rewrite's script from the host's own evidence (the latest finished rewrite when none is named), the anchor and cards in force and the label (the flag, else the style's label), SHALL check the script in the mode and every id of `piece.cards` against the cards, and on any problem SHALL exit 1 with `video_prompt_invalid`, list every problem, give a command that runs as printed, its words quoted where they need it (a new rewrite from the copy in force in a style that turns the mode on; starting from the rewrite needs a reaction first, which it names) and record nothing. A value option given no value, or another option where its value should be, SHALL be refused before anything is read or written; so SHALL an empty, blank or several-line `--story`, `--rewrite` or `--label`, with exit 2. A label SHALL be one line in the settings, and the prompt SHALL print a label on one line. Otherwise it SHALL build exactly eight sections in this order: art direction, character and prop cards, beats second by second, camera, performance timing, sound and dialogue, negatives, punchline; each part SHALL be text from a field with where it came from, and seconds SHALL count from the piece's start. Spoken lines SHALL be placed where the lock's resolution placed them; the sound section SHALL hold every seam's non-null sound at its handover's second; every ` (screen-only)` marker in a scene's on-screen text SHALL be left out; under a lock "No narration." (when it says so) SHALL come first and the spoken lines SHALL nest under the lock's sentence, and "No spoken words." SHALL stand when nothing is spoken; a text of several lines SHALL stay inside its bullet. It SHALL write `video-prompt.md` and `video-prompt.json` (`bungo-video-prompt/v1`) under the story's evidence and append a `video-prompt` record naming the rewrite with the digests of both files and of the script. `--dry-run` SHALL write nothing. It SHALL call no model and no video API, and a run's shell SHALL NOT record one.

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

#### Scenario: seam-sound
- **GIVEN** a rewrite under a shot book in the mode whose seam from scene 1 to scene 2 carries a sound
- **WHEN** the prompt is assembled
- **THEN** the sound section holds that sound at the second scene 2 starts, from `seams[<n>].sound`

#### Scenario: missing-option-value
- **GIVEN** a story with a finished rewrite in the mode
- **WHEN** `bungo video-prompt --story <id> --label --dry-run` runs
- **THEN** it exits 2 with `missing_value`, and no record and no evidence file is written

#### Scenario: blank-option-value
- **GIVEN** a story with a finished rewrite in the mode
- **WHEN** `bungo video-prompt --story <id> --rewrite=` runs, or with a blank `--rewrite`, or `--label=`
- **THEN** each exits 2 with `missing_value`, and no record and no evidence file is written

### Requirement: The craft knowledge ships with bungo and is discoverable
bungo SHALL ship four references, `camera-moves`, `performance`, `punchline` and `negatives`, printed by `bungo --skill --ref <name>` and listed in the main skill and the help's agent block; each entry SHALL give a term, its meaning and when to use it.

#### Scenario: knowledge-discoverable
- **GIVEN** the bundled skill
- **WHEN** `bungo --skill --ref camera-moves` runs
- **THEN** it prints the camera-move vocabulary, and `bungo --skill` names all four references

### Requirement: The video prompt is a stage of the recorded process
`video-prompt` SHALL be a stage bungo observes: a `video-prompt` record of a piece, ordered after `frame-sheet` and before `rewrite-accepted`. For the piece in hand it SHALL count only when it names the current rewrite; its command SHALL be `bungo video-prompt --story <id> --rewrite <current rewrite>`, and with no rewrite on the live chain it SHALL have no command and `next.missing` SHALL name `rewrite`. Workflow records derived before it SHALL read as before. Every edit SHALL record its stage's kind. In an edit recorded before 0.23.0, with no kind, a stage or anchor named `video-prompt` SHALL name the person's own step, which SHALL read as `video-prompt (outside bungo)`, a step outside bungo, on every derive; when the pieces also have bungo's `video-prompt` records, the process SHALL hold both, bungo's derived stage with its command and no edit of the person's, and the person's step with their edit and words, and next SHALL never give the person's step bungo's command.

#### Scenario: workflow-stage
- **GIVEN** past pieces that each went from a rewrite to a video prompt, and a piece with a finished rewrite and no video prompt
- **WHEN** `bungo next` runs for it with a derived workflow
- **THEN** `recommended` is `bungo video-prompt --story <id> --rewrite <its current rewrite>`

#### Scenario: legacy-external-stage
- **GIVEN** a workflow record with an add edit of `video-prompt`, recorded before 0.23.0 with no kind, and pieces with no video-prompt record
- **WHEN** the process is derived again
- **THEN** the stage `video-prompt (outside bungo)` is `outside-bungo` and next names it in the person's words, never as a `bungo video-prompt` command

#### Scenario: legacy-external-stage-beside-bungo
- **GIVEN** the same edit, and pieces that have bungo's own `video-prompt` records
- **WHEN** the process is derived, and derived again
- **THEN** each time the process holds bungo's `video-prompt` stage, with no edit of the person's, and `video-prompt (outside bungo)` with their edit, and next recommends bungo's command for bungo's stage only
