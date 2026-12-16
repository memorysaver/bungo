## ADDED Requirements

### Requirement: A style opts into the single-shot video prompt mode
A rules layer's `script_types.<style>.video_prompt` object SHALL turn the single-shot video prompt mode on for that style; its optional `label` SHALL be free text that bungo shows and records; one that names something else than the target SHALL be a warning, and no label SHALL change the target, the format or the limits. In the mode, `bungo rewrite` SHALL hand the writer the video script shape, the art-direction anchor and the cards in force, and the bundled craft references; SHALL hand the cinematographer (when the style has one) and the reviewer the references, the anchor and the cards. The cards SHALL reach all three whole — id, kind, names, text and expressions — listed in the packet and as the hashed packet input `video-prompt/cards.json` with where each came from. The mode's packet section SHALL say where the mode reads the general rewrite task differently: a voiceover is null where nothing is narrated and a piece may be silent or have dialogue only; on-screen text spoken in dialogue counts as spoken; the rule for flowing narration applies to every spoken line; the cinematographer times the cues of a scene without narration with `at`, and under a shot book, where a cue's `on` quotes the scene's voiceover only, a cue on a dialogue line with `at` too; the reviewer reads fluency over what is spoken, and in a piece with no spoken words judges each transition on picture and sound; under a shot book the writer still writes `piece` once while each scene's look, sound section, the seams and the frames stay the cinematographer's. `bungo rewrite` SHALL refuse a writer's script that lacks what the mode requires; SHALL refuse a cinematographed script that changed `piece`, a scene's `beats` or a scene's `dialogue`, and a cinematographer's file that is not a JSON object, with its problems and never a crash; and SHALL require a `video_prompt` section (fit, notes, breaks) in the alignment. A style without `video_prompt` SHALL rewrite exactly as before, and its pairing digest SHALL be unchanged: on a script without `piece`, a cinematographer's `beats` and `dialogue` SHALL NOT be compared with the writer's, and an alignment's `video_prompt` key, null or not, SHALL be ignored. The mode's packet SHALL tell the writer, the cinematographer and the reviewer to write only what the camera can see, to keep seconds in the beats' timing and out of camera, performance and sound text, and to keep each beat's camera short, and SHALL list the layers' standing negatives. A style's `video_prompt` MAY set `max_chars` and `max_camera_chars`, each a whole number of at least 1, and `camera_rounds`, a whole number from 0 to 3; none SHALL enter the pairing digest, and any other key SHALL refuse the layer. The mode's packet SHALL tell the writer to fill `piece.continuity` and each scene's `state`, that a negative never forbids what a beat needs (given its `except` instead), and that every spoken line fits its seconds, a scene's lines together fit the scene, and a beat under about a second carries no three of an action, a camera move (its own or one running through it), a performance and the start of a line; SHALL tell the cinematographer to keep each camera text under the person's `max_camera_chars`, else about 120 characters, and that it may make a scene's state more exact; and SHALL give the reviewer a checklist that covers lines that cannot be said in their seconds, crowded beats, continuity across cuts (a prop back in a reset state, a hand that changes what it holds with no beat) and negatives that forbid what a beat needs. The writer's packet SHALL say the piece is one generation request, of several shots joined by cuts or one continuous take. On a script without a readable `piece`, a scene's `beats` and `dialogue` SHALL be held as filed and never read: not in the script's text, the fact check, the printed script or the accepted copy. In the mode a rewrite's record SHALL keep every valid camera, sound and frames check the reviewer hands in, also when no cinematographer or shot book asked for it. The writer's packet SHALL say that the person's words or a direction saying "only these lines", "nothing else is said", "no narration" or "no voiceover" need a dialogue lock, and that at least one beat must give its performance, which the host requires; the mode's packet SHALL say that a camera's motivation names a visible thing the move follows or reveals, and that `camera_through` counts the scene's beats from 0.

#### Scenario: mode-reaches-every-role
- **GIVEN** a style whose script type has `video_prompt` and a cinematographer, and an art-direction anchor and a card with an expression in the story's layers
- **WHEN** `bungo rewrite --story <id> --style <style>` runs its steps
- **THEN** the writer's, the cinematographer's and the reviewer's packets carry the four craft references and `video-prompt/cards.json` as inputs, the input's digest matches its text, and each packet's prompt holds the card's text and its expression

#### Scenario: writer-performance-minimum
- **GIVEN** a style in the mode with a cinematographer
- **WHEN** the writer's packet is written
- **THEN** it says at least one beat must give its performance, never "none", and that the host refuses a piece without one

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

#### Scenario: lock-from-direction
- **GIVEN** a style in the mode
- **WHEN** `bungo rewrite` hands the writer its packet
- **THEN** the packet says that a person's "no narration" or "only these lines" needs a dialogue lock, that `camera_through` counts the scene's beats from 0, and that a camera's motivation names a visible thing

### Requirement: Optional camera rounds send a camera the reviewer did not pass back to the cinematographer
With `camera_rounds` above 0 in the style's `video_prompt` and a cinematographer in the style, when the reviewer's camera check is not "yes", `bungo rewrite` SHALL run the cinematographer again with that check (the input `camera-review`: fit, notes and breaks) and its previous script (under `previous/cinematography/`), then the reviewer again, until the camera passes or the rounds run out. The rewrite's record SHALL carry `camera_rounds`, each round with the check that asked for it and the cinematography and align runs it replaced, with their evidence; the record's runs SHALL be the last round's. A round that does not finish SHALL leave the rewrite as the reviewer checked it before, with the round's `failed` reason, and the rewrite SHALL still be recorded. Without `camera_rounds`, or with 0, the rewrite SHALL run as before and its record SHALL carry no `camera_rounds`. The round's packet SHALL ask the cinematographer only for what the host takes from it — each scene's camera section and state, and under a shot book the scene's sound, the seams and the frames — and SHALL say that the beats, their camera and `camera_through` included, are the writer's and are refused when changed. A round that does not finish for any reason — a rejected pass, a wait that runs out, an uncertain start or a lost connection to hc — SHALL end every cinematography or align run the round started that is still in flight — by its terminal, or, when its start was uncertain and no terminal is on record, by the terminal hc lists for its start labels, over a new connection when the connection dropped — SHALL record a plain reason in `failed` that never tells to run the command again (a start that failed giving its own reason), SHALL name in the round's `still_running`, and print, every terminal it could not end or find or that a failed start left running, with how to end it — a run of the round that was rejected, stopped without a result, or answered with an error by hc after its terminal started SHALL keep a terminal it could not end as `left_running` for this, while a held run SHALL be left as it was — and SHALL keep the last reviewed pair and file the rewrite. A malformed cue in a round's pass SHALL be a named problem or ignored, never a crash that stops the rewrite being filed. Every command that reads a rewrite's script or its digest — `bungo video-prompt`, `accept --rewrite`, `feel --rewrite`, `--from-rewrite` and a series' previous episode — SHALL read the cinematography run named in the record's `runs`, else its rewrite run, never the first or the last run by time; when the record names runs, only those SHALL be read, and a named run that is no longer on record SHALL refuse the read with `evidence_missing`; a record that names none of its runs SHALL read as before. The script and every file handed on from the run (a `--from-rewrite`'s previous rewrite, a series' previous episode) SHALL come from the one copy that matched the run's digest: the filed evidence, else the host's frozen copy, never the filed files when only the frozen copy holds. `bungo rewrite` SHALL print a cue timed by its quote (`at` null or absent) as `on "<quote>"`. On a script that carries `piece`, the rewrite's printed script, its printout when the alignment did not finish, `bungo feel --rewrite` and the accepted copy SHALL show a scene's narration and spoken lines in the order the dialogue lock's resolution places them, in the one order the prompt and the quoted text use too: by scene, then by the second within the scene (a line's own second, else its lock line's second less the scene's start, the lock's second where the scene's start is unknown, else the scene's start), two seconds within 1e-12 of each other, or a run of such, being one second, and at one second as written, the narration first (a voiceover of only spaces no narration); any other script SHALL show its voiceover as before.

#### Scenario: camera-rounds
- **GIVEN** a mode style with a cinematographer and `camera_rounds` 2, whose reviewer gives the camera "no" with a break, then "yes"
- **WHEN** `bungo rewrite` runs
- **THEN** the cinematographer runs twice, the second time with the input `camera-review` and its previous script, the record's camera check is "yes", and `camera_rounds` holds one round with the "no" check and the two runs it replaced, whose evidence exists

#### Scenario: round-camera-is-read
- **GIVEN** a mode style with a cinematographer and `camera_rounds` 1, whose reviewer gives the camera "no", then "yes", and whose second pass changes each scene's camera move and a scene's state
- **WHEN** `bungo rewrite` runs, then `bungo video-prompt`, `accept --rewrite`, and after a reaction a rewrite `--from-rewrite`
- **THEN** the prompt holds the second pass's camera and state, the accepted script and its tree digest are the second pass's, and the new rewrite's writer is handed the second pass's script

#### Scenario: review-fails-after-good-pass
- **GIVEN** the same style, a second camera pass that changes the camera, and a second review handed in without its video_prompt section
- **WHEN** `bungo rewrite` runs, then `bungo video-prompt`
- **THEN** the rewrite is recorded with the first pass and its "no" check, the round is `failed` as a rejected review, and the prompt holds the first pass's camera

#### Scenario: round-beat-edit-refused
- **GIVEN** the same style and a second camera pass that changes a beat's camera
- **WHEN** `bungo rewrite` runs
- **THEN** the round's packet says the beats are the writer's, the pass is rejected for its changed beats, the round is `failed` with that problem, and the prompt holds the first pass

#### Scenario: round-timeout-and-lost-hc
- **GIVEN** the same style, and a second camera pass that never finishes, or during which the connection to hc is lost
- **WHEN** `bungo rewrite` runs
- **THEN** the round's terminal is ended (on a timeout), `failed` says plainly that the cinematographer did not finish within the wait cap or that the connection to hc was lost, and the rewrite is recorded with the first pass

#### Scenario: named-runs-only
- **GIVEN** a rewrite whose camera round mended the camera, and then the kept cinematography run removed from the runs on record
- **WHEN** `bungo video-prompt` runs on that rewrite
- **THEN** it exits non-zero with `evidence_missing` naming the missing run, and reads neither the writer's script nor the replaced camera; with the run back it assembles; with every named run removed, so that only the runs the round replaced are on record, it exits with `evidence_missing` naming each of them, and with them back it assembles

#### Scenario: verified-copy-handed-on
- **GIVEN** a rewrite whose filed script was altered after it was filed, and a reaction to it
- **WHEN** `bungo rewrite --from-rewrite` runs from that rewrite
- **THEN** the writer's previous script and the previous rewrite's files in its packet are the host's frozen copy, never the altered file

#### Scenario: cue-by-quote-printed
- **GIVEN** a mode style with a cinematographer whose scene sound has a cue with `at: null` and `on` quoting the scene's dialogue
- **WHEN** `bungo rewrite` prints the script
- **THEN** the cue prints as `on "<quote>"`, never `nulls`

#### Scenario: spoken-order
- **GIVEN** a mode script whose second scene narrates and speaks a line with no second of its own, and a dialogue lock that places the line at 4 s and the narration at 8 s
- **WHEN** `bungo rewrite` prints it, `bungo feel --rewrite` shows it, and `bungo accept --rewrite` writes the accepted copy
- **THEN** each shows the line before the narration, as the prompt does; on a script without `piece` the voiceover is shown as before

#### Scenario: round-ends-what-it-started
- **GIVEN** the style with `camera_rounds` 1 and a reviewer that gives "no"; a second camera pass whose start drops the connection after hc started it; the same with hc's terminal list failing; a second pass that sits on its boot screen with every kill refused; a second pass during whose wait the connection is lost for good, with a new connection to be had; the same with no new connection; and, each with the kill of its terminal refused, a second pass the host rejects for a changed beat camera, one that stops without a result file, and one whose terminal hc answers with an error after it started
- **WHEN** `bungo rewrite` runs each time
- **THEN** the uncertain start's terminal is found by label and ended; the unlisted one is named in `still_running` by its labels; the one not started gives its own reason in `failed` and is named in `still_running` with `hc kill`; the lost one is ended over the new connection, with "the connection to hc was lost while the cinematographer worked"; without a new connection it is named in `still_running`; the rejected, stopped and erroring passes keep their terminal as `left_running` and are named in `still_running` with `hc kill`; each time the run is failed or invalid and the rewrite recorded

#### Scenario: malformed-cue-in-round
- **GIVEN** a mode style with a shot book and `camera_rounds` 1, a reviewer that gives "no", and a second camera pass with a cue whose `on` is null
- **WHEN** `bungo rewrite` runs, then `bungo video-prompt`
- **THEN** nothing crashes, the rewrite is recorded with its round, and the prompt is assembled

#### Scenario: camera-rounds-off-and-capped
- **GIVEN** the same style with `camera_rounds` 1 and a reviewer that gives "no", then "partly"; and then the style with no `camera_rounds` and a reviewer that gives "no"
- **WHEN** `bungo rewrite` runs each time
- **THEN** the first records one round and the camera "partly"; the second runs the cinematographer once, records the camera "no" and carries no `camera_rounds`

#### Scenario: camera-round-fails
- **GIVEN** the style with `camera_rounds` 1, a reviewer that gives "no", and a cinematographer whose second file is not JSON
- **WHEN** `bungo rewrite` runs
- **THEN** the rewrite is recorded with the camera the reviewer checked first, and `camera_rounds` holds the round with its `failed` reason and no replaced runs

### Requirement: The script carries a whole-piece section, beats, dialogue and a dialogue lock, checked by the host
Both script versions SHALL accept an optional `piece` section (`total_seconds`, `art_direction`, `cards`, `extra_cards`, `performance`, `sound`, `negatives`, `dialogue_lock`, `punchline`), and per scene optional `beats` (each with `seconds` as a range from the scene's start, or `duration`, never both, lasting at least 0.00001 s, and `action`, with optional `camera`, `performance` and `sound`) and `dialogue` (speaker, line, optional `at_seconds`). `voiceover` SHALL be optional on every scene of every script. Null SHALL be the same as absent, a card's `kind` and `expressions` included. In the mode, and outside it only on a script that carries `piece`, the host SHALL check the fields present: a scene with beats has numeric seconds and its beats run from 0 without gap or overlap, each lasting at least 0.00001 s less a billionth of a second for floating-point subtraction, measured as the shorter of its own range and the span from where the beat before it ends to its own end, and end at the scene's seconds; with `piece.total_seconds` the scenes add up to it; a dialogue entry's `at_seconds` is from 0 and before its scene's seconds; a scene's `sound` has a bed and well-formed cues and a camera's `colour` has its owners and departures, else a named problem; in the mode without a shot book, a cue's `at` lies inside its scene and its `on` quotes words the scene speaks in its voiceover or dialogue; the punchline's seconds lie inside the piece, and start before its end by more than the checks' tolerance; with a punchline, or a lock line with `at_seconds`, every scene's seconds are numeric; in the mode a scene's id is used once, and a script outside the mode is not checked for it. With a dialogue lock, one resolution SHALL both check and place every spoken thing: a dialogue entry speaks a lock line with the same speaker and words (whitespace normalised), a scene's voiceover (when `no_narration` is false) one with the same words; a lock line's `at_seconds` lies in the span of the scene that speaks it, narration included, and in the entry's own second when the entry gives one; an entry with its own second speaks the lock line at exactly that second, else the nearest one in that second (the least distance found first, then the lock lines within the tolerance of it told apart as below), else one with no second, and such entries are resolved before entries without a second, and of those without, dialogue before narration, so the result never depends on the order of the lock's lines; each lock line is spoken once; a spoken thing with no second of its own that fits lock lines at different seconds is refused as ambiguous; `no_narration: true` allows no narrated scene. A script outside the mode without `piece` SHALL validate as before, and a filed script read back outside the mode SHALL never be refused for these fields: on a script with a readable `piece`, beats, dialogue, a scene sound or a colour that do not read are left out of the script as the host holds it; a `piece` that does not read is left out; on a script without `piece`, beats and dialogue are held as filed, and a scene sound and a camera's colour are kept as filed — null cues as none, text cues and an empty `why` as they are, a sound given as text or a list spread into an object with no cues and an empty sound left out, as 0.22.1 read them — apart from the typed values the renderers read. A beat with a `camera` MAY carry `camera_through`, the index of a later beat of its scene, counting the scene's beats from 0, or `"end"`; any other value, or one on a beat without a camera, SHALL be a named problem, and SHALL be left out when read back. With `piece`, a scene with a dialogue entry that gives `at_seconds` SHALL have numeric seconds. Lock lines that fit a spoken thing equally well SHALL be told apart by their second (the earlier first, an untimed one last), then the speaker, then the words, never by their order in the lock. In the mode a camera that says only a placeholder (empty, "none", "n/a" and the like), on a beat or as a camera section's shot size and move, SHALL NOT count as a scene's camera. In the mode `piece.negatives` SHALL hold at least one text unless the layers set standing negatives, when it MAY be empty. With a readable `piece`, `bungo rewrite` SHALL read a scene's dialogue as copy in its fact, voice-marker and continuity checks, a scene read as its picture, its narration and lines in the order they are spoken, then its on-screen text, as the next rewrite's base text is too; a script without `piece` SHALL read as before. `piece` MAY carry `continuity` (`space`, `light`, `hands`, each text or null) and a scene MAY carry `state` (`start`, `end`, each text or null); any other key or a value that is not text SHALL be a named problem; their content SHALL NOT be checked. A `piece.negatives` entry SHALL be text, or an object with `text` and an optional `except`, both text and no other key. In the mode a beat performance that says only a placeholder SHALL NOT count as the performance the piece needs.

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

#### Scenario: lock-order-independent
- **GIVEN** a lock with `no_narration: false` and the same words for a speaker and for the narrator, in either order, and a scene that narrates them and has that speaker say them
- **WHEN** the script is checked in the mode
- **THEN** it passes in both orders, each lock line spoken once

#### Scenario: duplicate-scene-id
- **GIVEN** a mode script whose two scenes share an id, and an ordinary script whose two scenes share an id
- **WHEN** each is checked, and the first is assembled
- **THEN** the mode script is refused naming the repeated id, and the ordinary script passes as before

#### Scenario: numeric-seconds-with-piece
- **GIVEN** a script outside the mode with `piece` holding a lock line at 50 seconds and a punchline, and a scene timed "about 4 s"
- **WHEN** the script is checked
- **THEN** it is refused because that scene's seconds are not a number; with numbers the lock line and the punchline are refused outside the piece; a script without `piece` and the same scene passes

#### Scenario: lock-tie-order-independent
- **GIVEN** lock lines "Ready." by one speaker at 7.25 and 7.75 seconds, in either order, and a scene that speaks it at 7.5 seconds and once with no second
- **WHEN** the script is checked and the spoken lines are placed
- **THEN** both orders pass and place the second, untimed line at 7.75 seconds

#### Scenario: camera-through
- **GIVEN** a mode script whose beat's camera has `camera_through` 1, or `"end"`
- **WHEN** the prompt is assembled
- **THEN** the camera section shows the move from that beat's start to the end of beat 1, or of the scene; `camera_through` 0 on beat 0, or on a beat without a camera, is a named problem

#### Scenario: timed-line-needs-numeric-seconds
- **GIVEN** a script with `piece`, and a scene timed "about 4 s" whose dialogue line gives `at_seconds` 50
- **WHEN** the script is checked
- **THEN** the scene's seconds are refused as not a number; the same script without `piece` passes

#### Scenario: ordinary-script-opaque
- **GIVEN** a style outside the mode whose writer's script has no `piece` and string `dialogue` and `beats`, and whose cinematographer adds a dialogue line
- **WHEN** the rewrite runs
- **THEN** it is recorded, `--json` carries the string fields as filed, and the printed script holds neither them nor the added line

#### Scenario: legacy-read-back
- **GIVEN** a script with no `piece`, filed by a style outside the mode, whose scene has `dialogue` as text, `beats` as plain strings, or `sound` with cues as text
- **WHEN** it is validated outside the mode and read back
- **THEN** no problem is reported; the scene reads back with its `dialogue`, `beats` and `sound` held exactly as filed, beats and dialogue never read as copy, and a sound whose cues are text read by the renderers as no sound

#### Scenario: ordinary-sound-colour-as-filed
- **GIVEN** an ordinary rewrite, outside the mode and without `piece`, whose scene has `sound` `{bed: "Rain", music: "", cues: null}` and a camera whose colour departure has an empty `why`
- **WHEN** the rewrite is recorded
- **THEN** its `--json` script holds the sound with `cues: []` and the colour as filed, and the printed lines read the typed values

#### Scenario: continuity-and-state-shape
- **GIVEN** a mode script whose `piece.continuity` has a key `weather`, whose scene `state.start` is a number, and whose negative is `{ "text": "a dog", "unless": "never" }`
- **WHEN** it is checked
- **THEN** each is a named problem, while a null continuity value or a null state is accepted

#### Scenario: placeholder-performance
- **GIVEN** a mode script whose only beat performance is "none"
- **WHEN** it is checked
- **THEN** it is refused as needing a performance, and a placeholder beat performance or sound is left out of the prompt

#### Scenario: legacy-sound-shapes
- **GIVEN** ordinary scripts without `piece` whose scene sound is `{bed: "Rain", cues: ["a click"]}`, `"Rain"`, `["Rain"]` or `""`
- **WHEN** each is read back
- **THEN** the first keeps its cues, the text and the list are spread into objects with `cues: []`, the empty one has no sound, and the renderers find no sound in any of them

#### Scenario: ordinary-sound-colour-kept
- **GIVEN** an ordinary rewrite, outside the mode and without `piece`, whose scene has `sound` `{bed: "Rain", music: "", cues: []}` and a camera with `colour: null`
- **WHEN** the rewrite is recorded
- **THEN** its `--json` script holds that sound and the null colour as filed

#### Scenario: dialogue-is-copy
- **GIVEN** a mode rewrite whose only spoken line, in dialogue, holds a number the base and material state and one they do not, and a voice marker quoted from it
- **WHEN** the rewrite is recorded
- **THEN** the stated number is kept, the other is invented, and the marker is found

#### Scenario: one-spoken-order
- **GIVEN** a script with `piece` whose first scene's timing is "about 7 s" and whose second scene writes lines at 3 s then 1 s, and a mode script whose second scene starts at 0.3 s with a line 0.6 s into it and narration locked at 0.9 s
- **WHEN** the prompt is assembled, the scene's spoken things are listed and voice markers are checked against the script's text
- **THEN** the first lists the 1 s line first and finds the marker quoting that order only; the second puts the narration first in the prompt, the list and the quoted text, and with the narration at 0.9000004 s the line first

#### Scenario: quote-in-spoken-order
- **GIVEN** a mode script whose scene writes two lines in reverse, the dialogue lock speaking "Fine." at 7 s before "Not today, toaster." at 10 s
- **WHEN** voice markers are checked against the script's text
- **THEN** a marker quoting "Fine. Not today, toaster." is found, one quoting the lines as written is missing, and a script without `piece` reads as before

#### Scenario: nearest-then-content
- **GIVEN** lock lines with the same words at 0.1, 0.10000075, 0.1000015 and 0.1 seconds, spoken twice at 0.3 seconds and once with no second
- **WHEN** the script is checked with the lock in that order and rotated
- **THEN** both orders give the same problems and the same placing

#### Scenario: placeholder-camera
- **GIVEN** a mode script whose scene's only camera is a beat camera "none" or "n/a"
- **WHEN** it is checked
- **THEN** the scene is refused as needing a camera, and in a prompt a placeholder beat camera or seam clause is left out

#### Scenario: empty-negatives-with-standing
- **GIVEN** a mode script with `piece.negatives` empty
- **WHEN** it is checked with the layers setting standing negatives, and without
- **THEN** it passes and is assembled with the standing negatives with them, and is refused without

### Requirement: Art-direction anchor and cards are settings slots of the layers
A rules layer SHALL accept a top-level `video_prompt` object with an optional `art_direction` text and optional `cards` (id, optional kind, names, text, optional expressions with name and text). The latest layer's `art_direction` SHALL win; cards SHALL be a union by id in layer order, a later card with the same id replacing the earlier one. bungo SHALL ship no anchor and no card. A misshapen slot, or a card or expression with a key it does not have, SHALL be refused as a layer error. A null `kind` or `expressions` SHALL be absent. The slot SHALL also accept `negatives`, a list of text: joined over the layers in layer order, each text once, with the layer it came from.

#### Scenario: brand-anchor-and-series-cards
- **GIVEN** a brand layer with an `art_direction` and a series layer with two cards
- **WHEN** a mode prompt is assembled for a story of that brand and series
- **THEN** the art-direction section holds the anchor word for word and the cards section holds both cards word for word, with their expressions

#### Scenario: unknown-card-key
- **GIVEN** a layer card with a key `expression`
- **WHEN** the layer is read
- **THEN** it is refused as `invalid_layer`

### Requirement: bungo video-prompt assembles the prompt, checks it and records it
`bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label <text>] [--dry-run]` SHALL read the rewrite's script from the host's own evidence (the latest finished rewrite when none is named), the anchor and cards in force and the label (the flag, else the style's label, else the target's name), SHALL check the script in the mode and every id of `piece.cards` against the cards, and on any problem SHALL exit 1 with `video_prompt_invalid`, list every problem, give a command that runs as printed, each word quoted so that a shell reads it back as it is and a value starting with a dash given as `--<name>=<value>` (a new rewrite from the copy in force in a style that turns the mode on; starting from the rewrite needs a reaction first, which it names) and record nothing. A value option given no value, or another option where its value should be, SHALL be refused before anything is read or written; so SHALL an empty, blank or several-line `--story`, `--rewrite` or `--label`, with exit 2. A label SHALL be one line in the settings, and the alignment sheet SHALL print a label on one line, the model prompt never. Otherwise it SHALL build the full record, kept as `sections` in `video-prompt.json` and `--json`: exactly eight sections in this order: art direction, character and prop cards, beats second by second, camera, performance timing, sound and dialogue, negatives, punchline; each part SHALL be text from a field with where it came from, and seconds SHALL count from the piece's start. Spoken lines SHALL be placed where the lock's resolution placed them; the sound section SHALL hold every seam's non-null sound at its handover's second; every ` (screen-only)` marker in a scene's on-screen text SHALL be left out; under a lock "No narration." (when it says so) SHALL come first and the spoken lines SHALL nest under the lock's sentence, and "No spoken words." SHALL stand when nothing is spoken; a text of several lines SHALL stay inside its bullet, a line ending at a line feed, a carriage return and line feed, or a lone carriage return; and no line of a field's text SHALL make a heading, however indented or nested: a heading marker at its start (also after quote or list markers), and a setext underline SHALL be escaped with a backslash, an HTML heading tag's `<` SHALL be written as `&lt;` in every field and in the label (a tag inside a raw HTML block, or a bare `<h2` at a line's end, included), and other text left as written. It SHALL write `video-prompt.md` (the model prompt), `alignment.md` (the alignment sheet) and `video-prompt.json` (`bungo-video-prompt/v1`) under the story's evidence and append a `video-prompt` record naming the rewrite with the digests of the three files and of the script. `--dry-run` SHALL write nothing. It SHALL call no model and no video API, and a run's shell SHALL NOT record one. It SHALL read the rewrite's alignment and, for each of its camera, video_prompt, frames and sound checks that is not "yes", warn with that check's breaks and the commands for a rewrite that mends them, and SHALL carry `review` (`fit`, the worst of those checks or null, and `checks`) in `--json` and on the record; nothing SHALL be blocked. The alignment sheet's title SHALL say one video in one generation request, and one fixed sentence under it SHALL give the number of shots and the length and say that the shots are generated together and joined by the cuts and transitions the shots give, not one continuous take, or, when a handover between two shots names a continuous take with no denying word ("not", "never", "no", "no longer", "instead of", "rather than") and, unless the name is "no cut" or "without a cut", no ending word ("ends", "ending", "breaks", "broken") right before it, with only "a", "an", "the", "one", "single", "long", "true" or "real" between, and after a denying word also "in" (a transition kind read with `-` and `_` as spaces), that some handovers carry the take on, or with one shot that it is one continuous take with no cut, and that every second counts from the piece's start; the prompt's `shots` SHALL always be the number of scenes. The camera section, and the camera lines of the model prompt, SHALL hold no field name, no scene id and no empty or "none" value, a beat's camera and a seam's clauses included, and a beat's move SHALL span the seconds to its `camera_through`. It SHALL add "shot", "lens", "focus" or an article only to a known bare term and print any other text as written, in any language; a text ending in a stop in any script, also before a closing quote or bracket, SHALL get no second stop. Two moves over the same seconds SHALL be a warning, never a refusal. The negatives section SHALL list the layers' standing negatives first, each with where it came from, then the piece's. It SHALL print and record the model prompt's length in characters, warn when it exceeds the style's `max_chars`, tell the writer that number, and warn when the punchline ends before the piece does. Joined camera text SHALL end with one stop in any script, the entry handover SHALL come before the exit, and a known handover and a clause SHALL keep their order. No beat or spoken line SHALL be printed past its scene's end, and no beat SHALL print with no length: a beat SHALL be placed from where the beat before it ends to its own end (a range's declared end, or a duration after the beat before), the same edges the check measured; the punchline SHALL print with its end no later than the piece's, and its seconds SHALL be among those printed apart; seconds SHALL print with six decimals unless that joins two different seconds of the piece (a sound cue's second among them), then with as many more as keep them apart, the title and the header sentence included. An exception that says nothing ("none", "n/a") SHALL be no exception. `piece.continuity` SHALL be printed in the art-direction section as kept across every cut, and a scene's `state` around its beats in the beats section; a negative with `except` SHALL be printed as "<text>, except <when>". It SHALL warn, as `feasibility` in the text, in `--json` and on the record, at about 5 characters a second in a language written without spaces and about 3 words a second otherwise, of a line placed at a second that needs more than the time to its scene's next later start or its end, lines that start at the same second (within the checks' tolerance) sharing that time, of a line with no second that is longer than its scene, of a scene whose lines together need more than the scene when no line alone was warned of, and of a beat under a second that carries three of an action, a camera move (its own, or one an earlier beat's `camera_through` runs on through it; a camera that only says it stays still is no move, unless it also names a move such as a pan, a truck with a direction, "trucks" or "trucking", a rise or a sink, each only at the start of a clause (an "-ly" word allowed) or after "then", "camera", "it", "we" or "lens", or leading, never "the delivery truck in the rain", "two delivery trucks", "leading lines" or "steam rises"), a performance and the start of a spoken line; and SHALL print and record the longest camera text (`camera_longest`), warning for each camera text longer than the style's `max_camera_chars`. None of these SHALL block the prompt.

#### Scenario: feasibility-windows
- **GIVEN** a ten-second scene with "Hey." at 0.5 s and an untimed eight-word line; one with a twelve-word narration and a line at 2 s; one with four untimed twenty-word lines; one with two twenty-word lines at the same second; and a four-second scene with two untimed ten-word lines
- **WHEN** each prompt is assembled
- **THEN** the first two give no feasibility warning, and each of the others gives one

#### Scenario: running-move-crowds
- **GIVEN** a four-second scene whose first beat's move runs to the end with `camera_through`, a half-second beat with an action and a performance under it, and then a line that starts in that beat
- **WHEN** the prompt is assembled
- **THEN** the half-second beat is crowded by a camera move that runs through it, and with the line also by the start of a spoken line; a half-second beat with only an action and a line's start is not

#### Scenario: no-zero-length-beat
- **GIVEN** a seven-second scene with beats of 6.9999996 and 0.0000004 seconds, one with 7 and 0.0000004, one with 6.9999999999996 and 0.0000000000004, one with 6.99999 and 0.00001, and one with ranges [0, 6.99999] and [6.99999, 7]; a four-second scene of sixteen ranges that each start 0.0000009 s before the last one ended, the last ending at 3.999989, then a duration of 0.000011; and a four-second scene with ranges [0, 3.9999905] and [3.99999, 4]
- **WHEN** each prompt is assembled
- **THEN** the first three are refused, each naming the beat shorter than 0.00001 s; the fourth and fifth print as 0–6.99999 s and 6.99999–7 s, and ordinary seconds print as before; the sixteen ranges print the last beat as 3.999989–4 s, never 4–4 s, and every beat with a length; the last is refused, naming its second beat as lasting 0.0000095 s

#### Scenario: punchline-inside-piece
- **GIVEN** a four-second piece with a punchline at [4, 4.0000004], and one with beats [0, 3.99998] and [3.99998, 4] and a punchline at [3.9999804, 4.0000004]
- **WHEN** each prompt is assembled
- **THEN** the first is refused, saying the punchline starts at 4 s and the piece ends at 4 s; the second prints the punchline as 3.9999804–4 s and the last beat as 3.99998–4 s

#### Scenario: lone-carriage-return
- **GIVEN** an art direction "Blue\r## 0. Place\rOr green"
- **WHEN** the prompt is assembled
- **THEN** the model prompt has its own section and shot headings only, and "## 0. Place" stays inside its bullet

#### Scenario: no-field-heading
- **GIVEN** an anchor and a beat's action that put `## ` at a line's start, indented inside the item, in a nested or numbered list, in a quote (with or without a space), as a setext underline (`===`, `---`) or as an HTML heading tag
- **WHEN** the prompt is assembled and parsed as Markdown
- **THEN** the model prompt and the alignment sheet each have bungo's own headings only, and "Shot #2" and "C# and F#" are left as written

#### Scenario: header-precision
- **GIVEN** a piece of 5.0000004 seconds with a sound cue just before its end
- **WHEN** the prompt is assembled
- **THEN** the sheet's title and header, the model prompt's opening sentence and its shot heading give 5.0000004 seconds

#### Scenario: blank-voiceover-order
- **GIVEN** a mode script under `no_narration` whose scene has a voiceover of only spaces and two lines written out of the lock's order
- **WHEN** the scene's spoken things are listed
- **THEN** there is no narration and the lines are in the lock's order; on a script without `piece` the voiceover is shown as before

#### Scenario: html-heading-entity
- **GIVEN** fields holding a bare `<h2` split across lines and tags inside a raw HTML block (`<div><h2>Extra</h2></div>`), and labels `<h2>Extra</h2>` and `<div><h2>Extra</h2></div>`
- **WHEN** the prompt is assembled and parsed as Markdown
- **THEN** the model prompt and the alignment sheet each have bungo's own headings only, with no HTML heading

#### Scenario: not-yet-aligned-lines
- **GIVEN** a dialogue-only mode script whose two lines are written out of the lock's order, and an alignment the host rejects
- **WHEN** `bungo rewrite` prints the script as not yet aligned
- **THEN** both lines are printed, in the lock's order, and no voiceover

#### Scenario: cue-seconds-apart
- **GIVEN** a scene's cues at 1 s and 1.0000004 s
- **WHEN** the prompt is assembled
- **THEN** they print as 1 s and 1.0000004 s

#### Scenario: fine-line-second
- **GIVEN** a line placed a ten-millionth of a second after a beat's edge
- **WHEN** the prompt is assembled
- **THEN** the line prints with the decimals that keep it apart from the edge

#### Scenario: one-start
- **GIVEN** two short lines in a seven-second scene at one second, one given as its own second and the other reached from its lock line's second by subtraction (8.4 − 2.3, and 0.4 − 0.1)
- **WHEN** the prompt is assembled
- **THEN** there is no feasibility warning; and two lines at one second that need more than the rest of the scene give one warning with the time to the scene's end

#### Scenario: still-camera
- **GIVEN** a ten-second scene whose first beat's camera runs to the end, then a half-second beat with an action and a performance; the camera is in turn "Locked off wide", "Static wide", "Static wide on the delivery truck", "Static wide on the delivery truck in the rain", "Locked off wide, two delivery trucks parked outside", "Locked off wide, leading lines to the counter" and "Static, steam rises from the cup"; then "Slow push in", "Locked off, then a whip pan", "Locked off, then truck left fast", "Static, then trucking right with Pip", "Static, then the camera rises", "Locked off, then it sinks to the floor", "Static at first, then leading Pip out" and "Locked off, slowly rising over the counter"
- **WHEN** the prompt is assembled
- **THEN** the first seven give no warning, and the last eight crowd the half-second beat

#### Scenario: denied-take-and-seam-kind
- **GIVEN** a way out to the next shot of "hard cut, not a continuous take", "a hard cut that ends the oner", "cut, never one take", "no continuous take", "not a single continuous take", "not in one take", "never a long continuous take", "ends the long oner" or "instead of one long continuous take"; one of "the push ends on her hand with no cut", "not a cut but one continuous take" or "the push ends in one continuous take into the next shot"; and a v2 seam between two scenes of kind `continuous-take`, `continuous_take` or `Continuous Take`
- **WHEN** each prompt is assembled
- **THEN** the first nine keep "not one continuous take" and `takes_on` false; the next three give `takes_on` true and the header's "some handovers carrying the take on"; the seams give `takes_on` true and the same header

#### Scenario: header-takes-on-and-empty-exception
- **GIVEN** a scene whose way out to the next shot is "continuous take into the next shot", and a negative whose `except` is "none"
- **WHEN** the prompt is assembled
- **THEN** the header says some handovers carry the take on and never "not one continuous take", and the negative is printed with no exception

#### Scenario: one-request-header
- **GIVEN** a mode script of two scenes, and one of a single scene
- **WHEN** each prompt is assembled
- **THEN** the first says 2 shots generated together as one video and joined by cuts and transitions, not one continuous take, and the second one continuous take with no cut

#### Scenario: feasibility
- **GIVEN** a locked line of fourteen words with one second to its scene's end, and a half-second beat with an action, a camera and a performance
- **WHEN** `bungo video-prompt --story <id> --json` runs
- **THEN** `feasibility` holds both warnings, they are in `warnings` and on the record, and the prompt is recorded

#### Scenario: continuity-state-and-scoped-negatives
- **GIVEN** a mode script with `piece.continuity`, a scene `state` and a negative `{ "text": "Mouth movement", "except": "when Pip says the locked line." }`
- **WHEN** the prompt is assembled
- **THEN** the art direction holds the continuity, each shot its start and end state around its beats, and the negatives "Mouth movement, except when Pip says the locked line"

#### Scenario: camera-length
- **GIVEN** a style whose `video_prompt` sets `max_camera_chars` 20
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** it prints the longest camera text, `camera_longest` is in `--json` and on the record, and a warning names the limit for each longer text

#### Scenario: camera-joins
- **GIVEN** camera texts ending in `.` or `。`, an exit handover before an entry in the fields, and a clause transition beside a known one
- **WHEN** the camera line is rendered
- **THEN** each sentence ends with one stop, the entry comes before the exit, and the clause keeps its place

#### Scenario: inside-its-scene
- **GIVEN** a beat that ends a millionth of a second before its scene's end
- **WHEN** the prompt is assembled
- **THEN** no beat or line is printed past its scene's end

#### Scenario: full-prompt-in-order
- **GIVEN** a finished rewrite whose script carries every field of the mode
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** the model prompt has its sections in order, the sheet holds the rest, the record is on the ledger, and `--json` carries the record and the eight sections in order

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

#### Scenario: recovery-shell-safe
- **GIVEN** a finished rewrite in a style named `short gag`, `under $5` or `--label`, whose prompt is refused
- **WHEN** the recovery command is split as a shell splits it and run
- **THEN** it rewrites in that very style and the prompt is then assembled

#### Scenario: review-breaks-reported
- **GIVEN** a finished rewrite in the mode whose reviewer gave its video_prompt check "partly" with a break
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** it warns with the break and the commands for a mending rewrite, `review` in `--json` and on the record holds the check, and the prompt is recorded

#### Scenario: readable-camera-section
- **GIVEN** a scene camera with a move, its motivation, a lens and focus of "none", no effect and an outgoing handover
- **WHEN** the prompt is assembled
- **THEN** its camera section holds a plain sentence for the shot and "Ends with a whip pan." and no field name, no scene id and no "none"

#### Scenario: standing-negatives
- **GIVEN** a brand layer and a series layer each with standing negatives, one text in both
- **WHEN** the prompt is assembled
- **THEN** the negatives section lists the layers' negatives first, that text once, each with its layer, then the piece's

#### Scenario: prompt-length
- **GIVEN** a style whose `video_prompt` sets `max_chars` 200
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** it prints the prompt's length in characters, `characters` is in `--json` and on the record, a warning names the limit, and the prompt is recorded

#### Scenario: punchline-ends-early
- **GIVEN** a punchline that ends at 10 seconds in a 12-second piece
- **WHEN** the prompt is assembled
- **THEN** a warning says so, and the prompt is built

#### Scenario: missing-option-value
- **GIVEN** a story with a finished rewrite in the mode
- **WHEN** `bungo video-prompt --story <id> --label --dry-run` runs
- **THEN** it exits 2 with `missing_value`, and no record and no evidence file is written

#### Scenario: blank-option-value
- **GIVEN** a story with a finished rewrite in the mode
- **WHEN** `bungo video-prompt --story <id> --rewrite=` runs, or with a blank `--rewrite`, or `--label=`
- **THEN** each exits 2 with `missing_value`, and no record and no evidence file is written

#### Scenario: known-terms-only
- **GIVEN** camera fields "cuts on the click", "fades to black", focus "on the cup", a shot size "中景" and a text ending in `。` or `."`
- **WHEN** the camera line is rendered
- **THEN** each is printed as written with no added word and no second stop, while `wide`, `35mm`, `shallow` and `whip pan` read "Wide shot", "35mm lens", "Shallow focus" and "ends with a whip pan"

#### Scenario: overlapping-moves
- **GIVEN** a beat with `camera_through: 2` and a later beat of the scene with its own camera
- **WHEN** the prompt is assembled
- **THEN** it is filed with a warning naming both beats

#### Scenario: review-kept-without-role
- **GIVEN** a mode style with no cinematographer, and a reviewer's camera check "no" with breaks and a sound check "partly", beside a video_prompt check "yes"
- **WHEN** the rewrite is recorded and `bungo video-prompt` runs
- **THEN** the rewrite's record keeps both checks, and the prompt warns about both and carries them in `review`, in `--json` and on its record

### Requirement: The output has two parts, and each content belongs to one
`bungo video-prompt` SHALL give two texts. The assembled draft of the model prompt (`video-prompt.md`, `markdown` in `--json`) SHALL hold text for the model only: one sentence that gives the length and the number of shots (with one shot, that it is one continuous take with no cut), then, each only when it holds something, the sections Art direction, Characters and props, Shots, Audio and Negatives. The alignment sheet (`alignment.md`, `alignment` in `--json`) SHALL hold what is for the person: the opening lines, the label, each shot's seconds and scene id, the lengths, every warning, the punchline section, the reasons the script gives (what an effect or a cue serves, why a colour departs), what the draft left out and its likely repeats. The draft SHALL hold no label, warning, reason or punchline section. Shots SHALL be one list in playing order, with no separate list of cameras, performances or sounds: a shot's heading SHALL give its seconds, and its picture, entry, camera, text on screen, sound bed, states, beats, lines and exit SHALL stand under it, a beat's camera, performance, sounds and lines nested under the beat. A beat after the first SHALL give only its start. Sounds and lines of a beat SHALL stand in the order they are heard, lines in the one spoken order; each SHALL give its second only when it is not its beat's start, or say that the shot ends, and those at one second SHALL stand together under that second, written once. A thing with no second SHALL stand with its shot, or with its only beat; a line spoken as the shot starts that comes before a line with no second SHALL stand there before it. A cue on quoted words SHALL stand with the line that says them, found as the script check finds it, under a shot book the narration only; when they are said at more than one second, with the shot. A scene a writer's field names SHALL be given as its shot number only when nothing about the name can be read another way; in every other case the whole field SHALL stay exactly as written, with a warning that says which name, in which field, and why. A name is the word "scene" and an id, or an id that itself says "scene" or "shot"; names SHALL be read once, in each field as it was written, before the prompt changes a capital, shortens, joins or compares anything. A name SHALL be resolved only when one scene alone fits it, every id that stands there or across it counted, in any spelling, so that ids that read alike and an id inside another are never told apart; when it is the whole name, no mark joining it to more; when it is written as the id is, but for its case and the mark before its number; when the words around it are ones a reference stands between, by a list of those let through; when no number and no other id is listed with it, and no number in its sentence stands before a mark, before a word such as "and" or "to", or at the sentence's end, a second and a shot's own number aside; when it is not in quotes, and nothing the piece shows on screen, has spoken or quotes has the same words; and, for an id "shot-<n>" without the word "scene", when it is that shot's own number. One name in doubt SHALL keep every name of its field. An id MAY be of any characters, and none SHALL keep the prompt from being assembled. What the host cannot tell, and gives no warning of: a scene meant by a number alone that stands away from the name with another word after it, or in another sentence ("in scene-4 while 5 stays quiet", "in scene-4. None in 5."); the writer SHALL be told to name each scene on its own. Any other text with an id in it SHALL stay as written, with a warning that names the field when the id has a number or a hyphen, or stands as a place in the piece's music or sound. The writer SHALL be asked for `scene <id>`. Seconds that differ only by arithmetic SHALL be one second wherever the prompt orders, groups or writes them. Sound and speech rules of the whole piece SHALL stand in Audio; its performance, and camera settings every shot shares, at the top of Shots. The negatives SHALL stand on one line, as written and in their order, the standing ones first, after a lead that says how a thing and a text that says no itself are read. The sheet SHALL give no duration to set when the piece is longer or shorter than the target makes. A warning on the sheet SHALL speak to the person; `warnings` and the printed lines for the agent SHALL name the commands. The printed output SHALL name who each text is for and its file. The record SHALL carry `alignment_sha256`, and `video-prompt.json` SHALL keep its eight sections and gain `target`, `model` and `reasons`

#### Scenario: two-parts
- **GIVEN** a finished rewrite in the mode with a punchline, an effect with what it serves and a reviewer's break
- **WHEN** `bungo video-prompt --story <id>` runs
- **THEN** `alignment.md` holds the label, the punchline, the reason and the warning in the person's words, `video-prompt.md` holds none of them and no scene id, and the output prints each text under a line that says who it is for

#### Scenario: one-shot-list
- **GIVEN** a mode script of two scenes with beats, cameras, performance, sounds and a locked line
- **WHEN** the prompt is assembled
- **THEN** the model prompt has one Shots section with a heading for each shot, and each beat's camera, performance, sound and line are nested under that beat

#### Scenario: seconds-once
- **GIVEN** scenes of 0 to 7 and 7 to 12 seconds with beats that start at 3, 9 and 10.5 seconds and a line at 8 seconds
- **WHEN** the prompt is assembled
- **THEN** the only seconds bungo writes in the shots are 0–7 s, 3 s, 7–12 s, 8 s, 9 s and 10.5 s, each once

#### Scenario: heard-in-order
- **GIVEN** a beat with cues given at 8.5 and then at 8 seconds and a line at 8 seconds; and a shot with a line at its start, then one with no second
- **WHEN** the prompt is assembled
- **THEN** the cue and the line at 8 seconds stand together under "At 8 s", before the cue at 8.5 s; and the line at the start stands before the line with no second

#### Scenario: quoted-cue
- **GIVEN** a cue on "Not today" wrapped over two lines; the same words said at two seconds; and, under a shot book, said by a character at 8 seconds and in the narration at 10
- **WHEN** each prompt is assembled
- **THEN** the cue stands with the line that says them, then with the shot, then with the narration at 10 seconds

#### Scenario: shot-names
- **GIVEN** a script whose music is "strings enter at scene-1 and stop at scene 2", and one whose sound names its scene "cold-open"
- **WHEN** each prompt is assembled
- **THEN** the first reads "strings enter at shot 1 and stop at shot 2", and the second is left as written with a warning that names shot 1 and the field

#### Scenario: ids-that-are-content
- **GIVEN** a scene "A1" and the action "Mochi steps on tile A1"; and scenes "bridge" and "chorus" with the music "strings enter at bridge and stop at chorus", and then "at scene bridge" and "at scene chorus"
- **WHEN** each prompt is assembled
- **THEN** the tile stays "tile A1"; the first music is left as written with a warning for each id; the second reads "at shot 1" and "at shot 2" with none

#### Scenario: exact-scene
- **GIVEN** scenes "scene-1" and "scene_1" with music at "scene-1" and "scene_1", and then at "scene 1"; scenes "A1" and "a1" with music at "scene A1" and "scene a1"; and scenes "scene-1" and "scene-2" with music at "scene scene-2"
- **WHEN** each prompt is assembled
- **THEN** the first three stay as written with a warning that names both shots, and the last reads "shot 2"

#### Scenario: whole-scene-name
- **GIVEN** scenes "scene-1" and "scene-1.red" with music at "scene scene-1.red"; scenes "bridge" and "bridge two" with music at "scene bridge two"; and scenes "scene-1" and "scene-2" with music at "scene-1.red"
- **WHEN** each prompt is assembled
- **THEN** the first reads "shot 2", and the other two stay as written with a warning

#### Scenario: names-before-words
- **GIVEN** scenes "scene-1" and "Scene-1", a beat's camera "scene-1 slow pan" in the second, and the music "scene-1 theme" in the first and "Scene-1 theme" in the second
- **WHEN** the prompt is assembled
- **THEN** the camera reads "scene-1 slow pan.", each shot has its own music as written, none is given as the music of every shot, and each is a warning

#### Scenario: listed-names
- **GIVEN** scenes "scene-1", "scene-3" and "scene-4", and the sound "strings from scene 3 and 4", "scene-3 and 4", "scene 3 to 4", "scenes 3 and 4", "scenes 3-4" or "at scene-1, then scene 3 and 4"; and "strings from scene 3 and scene-1"
- **WHEN** each prompt is assembled
- **THEN** every one but the last stays as written with a warning, and the last reads "strings from shot 2 and shot 1"

#### Scenario: name-inside-a-name
- **GIVEN** scenes "scene-1" and "alternate scene-1", and "When scene alternate scene-1 starts, play a chime."; and a scene "scene-1" with "crime scene-1 tape" or "at scene 1 cup falls"
- **WHEN** each prompt is assembled
- **THEN** each stays as written with a warning

#### Scenario: names-as-text
- **GIVEN** a scene "scene-1" whose picture is "A slate marked ‘Scene 1’", whose text on screen is "Scene 1" and whose action is "Pip points at Scene 1", and an action that names scene-2
- **WHEN** the prompt is assembled
- **THEN** the three stay "Scene 1", the picture's and the action's with a warning, and the other action names shot 2

#### Scenario: never-another-shot
- **GIVEN** ids that begin with each other, differ only in case or in their hyphen, have dots, spaces or slashes, or are Chinese
- **WHEN** a field names each of them in full after "scene"
- **THEN** it reads that scene's own shot, or stays as written with a warning

#### Scenario: ids-of-any-characters
- **GIVEN** scenes "𠮷" and "🎬" with the sound "Chime at scene 🎬, then at scene 𠮷"
- **WHEN** the prompt is assembled
- **THEN** it reads "Chime at shot 2, then at shot 1"

#### Scenario: one-second
- **GIVEN** a scene that starts at 0.1 s, a narration locked at 0.6000005 s and a line 0.5000005 s into the scene
- **WHEN** the prompt is assembled
- **THEN** both stand under one second, the narration first

#### Scenario: negatives-line
- **GIVEN** the standing negative "無臉的路人" and the piece's "不自然的手部變形", "no-name brand labels", "不要字幕" and "pas de sous-titres"
- **WHEN** the prompt is assembled
- **THEN** the five stand in that order, as written, on one line after 'Not allowed, seen or heard (an entry that itself says "no" is the same ban, never its opposite):'

#### Scenario: over-the-limit-duration
- **GIVEN** a piece of 50 seconds
- **WHEN** `bungo video-prompt` runs
- **THEN** the sheet warns and gives no duration to set, and the prompt is recorded

### Requirement: bungo leaves out only what is certain, and points to the rest
The host SHALL leave a text out of the model prompt only as a whole field, and only when the same words already stand in the same role over the same time: two fields of the whole piece in the same role, the space, the light and the hands being three roles; a cut both its shots give, the same or a known kind beside that kind "on" a moment; a start state that is the end state of the shot before; a shot's move on its one beat, when the beat's runs the whole shot or every other second has a camera of its own; the picture of a one-beat shot that is its action; a camera setting, bed or music every shot gives, said once for every shot; a negative given twice; a negative that bans music, narration, subtitles, captions, a watermark or a logo when the field that holds for the whole piece is that ban and nothing else: the piece's sound or its rule on narration for what is heard, its art direction for what is seen. Beside any other words, or under the space, the light, the hands, the performance, a bed or the music, which may hold it to a part of the piece, the ban SHALL stay in the negatives too, and the sheet and `near_repeats` SHALL list both places, wherever in a line of the whole piece the ban's whole phrase stands. Two texts SHALL be the same only when every word, number and symbol is, its capitals too, one closing stop and the spacing outside quotes aside; the spaces and lines inside a quote SHALL count, and a negative SHALL be written with those its quotes have, each further line set in. A capital SHALL be set aside only where all of both texts is one listed phrase: the first letter of such a ban, and a known kind of cut. The lens, focus, light, effect and colour of every shot SHALL be compared as the prompt prints them, so one that prints the same in every shot is said once for all. Two whole texts in places that can repeat each other that differ in capitals, or in the spaces of a quote, alone SHALL both stay and SHALL be listed on the sheet and in `near_repeats`; of two that differ only in the spaces or lines of a quote, `same_words` SHALL be false and the sheet SHALL say that this is the difference. A text wrapped over lines in its field SHALL be read as the one line it is written as. No card, text on screen, beat or state at another moment SHALL ever be a reason to leave a text out. Everything left out SHALL be listed on the sheet and in `model.left_out` with where the draft says it. The host SHALL list on the sheet and in `model.near_repeats` the texts that share most of their telling words across the whole piece's lines, the cards, a shot, its beats and the negatives, and a shot's camera move that reads like its beat's, with every place, and SHALL cut none of them; two beats, two shots' own events, two things at different seconds, in one shot or in two, and two spoken lines SHALL never be compared, and a place SHALL be given with its second

#### Scenario: left-out
- **GIVEN** a scene whose entry repeats the exit of the scene before, whose start state repeats the end state of the scene before, and whose move is also given on its one beat while its other beats have cameras of their own; and sound and negatives that both say "No background music."
- **WHEN** the prompt is assembled
- **THEN** each is said once, the sheet lists what was left out and where it is said, and the full record keeps every field as filed

#### Scenario: ban-with-a-time
- **GIVEN** the sound "From shot 4 to the end:", a new line, "No music.", or "From shot 2 on, a low hum. No music.", and the one negative "No music"
- **WHEN** each prompt is assembled
- **THEN** the negatives say "No music", nothing is left out, and both places are listed as a likely repeat

#### Scenario: ban-of-a-part
- **GIVEN** the hands "No logos." and the negatives "no logos" and "a second cat"; and the sound "No music until shot 4." and the negative "No music"
- **WHEN** each prompt is assembled
- **THEN** every ban stands in both places, nothing is left out, and each pair is listed as a likely repeat

#### Scenario: capitals-that-count
- **GIVEN** the negatives "MΩ readings" and "mΩ readings"; a shot that ends with "mA scale glowing." before one that starts with "MA scale glowing."; and, with a cat named Mochi, "Mochi on the plate" before "mochi on the plate"
- **WHEN** each prompt is assembled
- **THEN** every one of them stands in the model prompt

#### Scenario: printed-alike
- **GIVEN** two shots, one with the light "Morning light through the blind." and the lens "50mm lens", the other with "morning light through the blind" and "50mm"
- **WHEN** the prompt is assembled
- **THEN** the light and the lens stand once, in "Camera in every shot"

#### Scenario: capitals-are-words
- **GIVEN** a picture 'A tabby named "Mochi" is on the counter.', a shot that ends with "Mochi on the plate" before one that starts with "mochi on the plate"; and the sound "No music." with the negatives "no music" and "No\nsubtitles"
- **WHEN** each prompt is assembled
- **THEN** both states stand and are listed as a likely repeat, "no music" is left out of the negatives, and "No subtitles" stands there on one line

#### Scenario: never-left-out
- **GIVEN** a beat's performance that a card's expression or the piece's performance also says; a beat's sound that the piece's sound or the text on screen also says; a shot that starts and ends with "Both eyes open" around a beat that closes them; a move given for the shot and on its middle beat only; lights of "-2 EV" and "+2 EV"; "Screen left." as the space and as the light; "No bells." in the sound and "no bells" in the negatives; and "fade to black" beside "fade to black and white"
- **WHEN** each prompt is assembled
- **THEN** every one of them stands in the model prompt

#### Scenario: near-repeats
- **GIVEN** an invented piece of eight shots that restates its art direction, continuity, card, performance and sound in every shot, sums its beats up in each picture, gives each still camera again on a beat and says the opposite of its cards in two negatives
- **WHEN** the prompt is assembled
- **THEN** the sheet lists each restatement with every place it stands, none is cut, and a piece that says each thing once, or has the same click at 1 s and at 2 s in one beat or the same handover sound at two cuts, has no such list for it

### Requirement: The final pass is filed as the text to paste
`bungo video-prompt --story <id> --final <video-prompt id> --text-file <path>` SHALL check the agent's copy against the filed draft by its structure. Each line of the copy SHALL be a line of the draft, in its order and under the line, shot and section it stands under there, so a line SHALL go only with everything under it; a line that gives a beat or a second MAY lose its words and keep its second while something stands under it. What goes out of a line SHALL be whole sentences, whole entries of the negatives, or whole parts of a sentence between its marks or in brackets, the rest letter by letter, but that a part which the cut made open its sentence MAY take a capital; the part that opens a sentence, or a half of one before a semicolon, SHALL stay while the rest of it does; a part with a listed word that says no or sets a limit, a side or a condition, or that ends in a colon, SHALL go only with its whole sentence; two sentences SHALL stay two; text in paired quotation marks (single and double, straight and curly, low, angled, corner and lenticular, and backticks) or in brackets SHALL not be split, spaces inside the marks or not, a single quote between two letters or after a shortened word of a script that has apostrophes being one and anywhere else a quote, the longest plausible quote taken where more than one mark could close it, a plural's mark after a quote that closed before a comma or a stop closing nothing, a mark after a number, which may be an inch or a foot, and one that may open a quote in the quote, text of any script following it at once, ending it only when no later mark could, and a mark that never closes or has no certain pair holding to the end; the lines of a field that one quote or bracket runs over, list lines too, SHALL all stay as they are or all go; quoted text that stays SHALL keep its signs, its spaces and its lines, each compared with the quote in its own place, and the copy SHALL change no space and no tab of a line it keeps, before its bullet, after it, at the start of a further line of its text or between its words, but for those a line ends in; what a cut brings to the start of a line SHALL stand as far in as that line of the draft; a mark that another quote or bracket holds SHALL close none around it, and a bracket with a quote in it that never closes SHALL hold to the end; a mark right after a letter or a number SHALL open a quote too, unless it is an apostrophe or an inch or a foot that nothing near it contradicts; the words a sound stands on ("Sound on") SHALL never be cut; no cut SHALL leave a line that Markdown reads as a heading, a list or a quote. Where the draft has equal lines and the copy keeps fewer of them, those that are never cut SHALL be taken as the ones kept, and a copy that cut such a one and kept its equal SHALL be refused, with which of the two to keep where both stand under the same line. The opening sentence, the shots' headings, the spoken lines, the text on screen, the rule on what is spoken, the person's anchor and the cards SHALL be whole, as they are written character by character and with the blank lines inside them, but for spaces at a line's end; no section SHALL go whole; a beat that a camera move counts ("on through the next 2 beats") SHALL stay while that move does; and no heading or bare second SHALL stand with nothing under it. Any other copy SHALL exit 1 (`final_pass_invalid`) with every problem, and nothing SHALL be written. Otherwise it SHALL print the copy's length in characters beside the draft's and every cut, warn as the draft's command does, in words for the agent and for the person, write the copy beside the draft as `final-prompt.md` (a later one as `final-prompt-2.md`, and so on, its number above every one on file and on record, so that none is overwritten and no name is given twice, also when an earlier file is missing, which SHALL be said; a copy that could not be recorded SHALL be taken out of the folder again, unless the ledger names it or cannot be read) and append a `video-prompt-final` record with the digests, the lengths and the number of cuts. `--dry-run` SHALL write nothing, and SHALL say of no copy that it can be pasted before it is filed: `ready_to_paste` SHALL be false, and `within_target` SHALL say whether the copy would fit. `--final` and `--text-file` SHALL go together, without `--rewrite` or `--label`. The sheet, the printed next steps, the help and the skill SHALL all name the latest final-pass copy as the text to paste and `video-prompt.md` as the draft, and the output that files a copy SHALL name that copy's own file. A copy of a piece over or under the target's seconds, or over its prompt limit, SHALL be filed and never called ready to paste, in the banner, the warnings or the next step, with `ready_to_paste` false in `--json`; the sheet of a piece over or under the target's seconds SHALL say that nothing can be pasted until it is shortened or split, or made longer. `bungo next` SHALL name the pass, with its command and as `video_prompt_final`, while the latest rewrite's own latest video prompt has no filed copy and its rewrite no handoff, and SHALL change no stage and no recommendation for it.

The check is of structure and words, not of meaning, and bungo SHALL say so in the procedure. Its limits: the words that say no or set a limit are a list of English and Chinese, not complete, and decide only whether a part may leave its sentence, never whether a word may leave a part; a part that limits the rest in a word not listed, or in another language, MAY be cut; a whole sentence MAY be cut whatever it says, also one another sentence leans on; a beat with no spoken line MAY be cut with all that is under it, and the beat before it then runs on over its seconds; a quote in marks not named above MAY be split; the few Chinese words let through because they only contain such a character are a list too, and one not on it only makes the check stricter. A stop before a focal length, and before another number after a word of four letters or more, ends its sentence. A stop after a number ("take 3. 50mm lens.") or after a short form ("No. 5", "Chap. 3") ends nothing, before a focal length either. The list of short forms is not complete, so one not on it MAY be parted from its number. A line of so many like parts that its cut cannot be told within a fixed number of steps SHALL be refused. Every cut is listed for the agent and the person to judge

#### Scenario: final-pass
- **GIVEN** a filed video prompt and a copy of its draft with a sentence cut
- **WHEN** it is given with `--final` and `--text-file`
- **THEN** `final-prompt.md` holds the copy, the draft is as it was, the output gives both lengths and the cut, and the record names the prompt

#### Scenario: final-pass-latest
- **GIVEN** a prompt with a filed copy
- **WHEN** a second copy is filed
- **THEN** it is `final-prompt-2.md`, the first is as it was, and the paste line and the next step of the output name `final-prompt-2.md`

#### Scenario: final-pass-refused
- **GIVEN** copies that add a word, reword, move a beat, change a second, drop a "not", cut a spoken line, a card, the anchor or a shot's heading, or leave a heading empty
- **WHEN** each is given with `--final`
- **THEN** each exits 1 with `final_pass_invalid` and the problem, and nothing is written or recorded

#### Scenario: final-pass-tree
- **GIVEN** a draft with a spoken line under "From 3 s:" and two sounds under "At 5 s:"
- **WHEN** a copy drops the line "From 3 s:" or "At 5 s:" and keeps what stands under it; keeps "- From 3 s:" without its words; or drops "At 5 s:" with both sounds
- **THEN** the first two are refused with the line and what stood under it, and the last two are accepted

#### Scenario: final-pass-parts
- **GIVEN** "Pip cannot move.", "Neither paw touches the cup.", "Two ducks walk in.", "The bell rings twice.", "Slow push in.", "兩隻鴨走進來。", "小貓走兩步再轉身。", "No dog, cat or bird walks in." and "A placard. ## Breakfast"
- **WHEN** a copy takes "not", "Neither", "Two", "twice", "in", "兩", "走兩步再", "No dog," and "A placard." out of them
- **THEN** each is refused, and so is every single word taken out of the first two shots of a long draft

#### Scenario: final-pass-protected
- **GIVEN** text on screen with the lines "- 2 °C" and "- 4 °C", and a spoken line with a line "- 3 below"
- **WHEN** a copy writes "-2 °C", "-4 °C" or "-3 below"
- **THEN** each is refused

#### Scenario: final-pass-blank-lines
- **GIVEN** a spoken line "On your marks.", a blank line, "Go!", and text on screen with blank lines in it
- **WHEN** a copy takes a blank line out of either, adds one to either, or changes only the blank lines between two lines of the prompt
- **THEN** the first two are refused, and the last is accepted

#### Scenario: final-pass-quotes
- **GIVEN** "A sign reads 'Tea, toast, and cake'.", the same in curly single quotes, signs in « » and 【】, "牌子寫著‘茶，吐司，蛋糕’。" in curly and in straight single quotes, the same with spaces inside the marks, "牌子寫著'停，小偷，快跑'3次。", and "牌子寫著‘Kids’ club, tea, toast’3次。"
- **WHEN** a copy takes a part out of the quoted text
- **THEN** each is refused, and a part between two parts with apostrophes may still go

#### Scenario: camera-line-cuts
- **GIVEN** the camera line "Medium shot, slow push in — the duck walking past. 50mm lens. Deep focus."
- **WHEN** a copy drops "— the duck walking past", "50mm lens.", or both; or drops "50mm" alone, or "5" from "Bus No. 5 stops."
- **THEN** the first three are accepted, and the last two are refused

#### Scenario: final-pass-cue
- **GIVEN** the line `Sound on "Listen: red, tea, green": clack, then a ring`
- **WHEN** a copy drops "tea" from it, or drops "then a ring"
- **THEN** the first is refused, and the second accepted

#### Scenario: final-pass-quoted-lines
- **GIVEN** the picture "A menu reads “Tea\n- toast\n- butter”.\n- A spoon."
- **WHEN** a copy drops the line of the toast, or of the spoon, or the whole picture
- **THEN** the first is refused, and the others accepted

#### Scenario: inch-marks
- **GIVEN** the pictures `A placard reads "Small 5" frame, Scene 2, large 8" frame".` and `A menu reads "5" pie\n- toast\n- 7" pie".`
- **WHEN** each prompt is assembled, and a copy of the second drops the line of the toast
- **THEN** "Scene 2" stands as written with a warning, and the copy is refused

#### Scenario: quotes-in-quotes
- **GIVEN** the picture `海報上寫著"今晚放映："紅茶、Scene 2、吐司"特輯"。`
- **WHEN** the prompt is assembled, and a copy drops "Scene 2" from it
- **THEN** "Scene 2" stands as written with a warning, and the copy is refused

#### Scenario: final-pass-quoted-signs
- **GIVEN** the picture "A freezer display reads “Temperatures\n- 1 °C\n- 2 °C\n- 3 °C”."
- **WHEN** a copy writes "2 °C" for "- 2 °C", or adds a space in it
- **THEN** it is refused

#### Scenario: final-pass-dry-run
- **GIVEN** a copy of 7,100 characters, within what Kling 4.5 takes
- **WHEN** it is checked with `--dry-run`, then filed
- **THEN** the first output says that it can be pasted once it is filed, and the second that it can be pasted

#### Scenario: final-pass-indent
- **GIVEN** a shot whose second 3 has a sound and a line under "  - At 3 s:"
- **WHEN** a copy writes that line with one space more before its bullet, or after it
- **THEN** it is refused

#### Scenario: quotes-in-brackets
- **GIVEN** the pictures "A menu (reading “1) Tea, 2) Cake, 3) Jam”) hangs above the stove." and "A placard [reading “Type ], Scene 2, then Enter”]"
- **WHEN** each prompt is assembled, and a copy of the first drops "2) Cake"
- **THEN** "Scene 2" stands as written with a warning, and the copy is refused

#### Scenario: quoted-spaces
- **GIVEN** a picture "The display changes from “NO  ENTRY” to “NO ENTRY”.", and a shot that ends with "“NO ENTRY”" before one that starts with "“NO ENTRY”" on two lines
- **WHEN** the prompt is assembled, and a copy writes the first quote as the second
- **THEN** both states stand and are listed as a likely repeat, and the copy is refused

#### Scenario: final-pass-tab
- **GIVEN** a beat "- From 4 s: …" with a performance, a sound and a line under it
- **WHEN** a copy writes a space and a tab after its bullet, with or without a cut in it
- **THEN** it is refused, and told that only its spaces differ where no words were cut

#### Scenario: prefixed-quotes
- **GIVEN** the pictures 'The screen [shows r"Type ], Scene 2, then Enter"]' and 'The screen (shows r"1) Tea, 2) Cake, 3) Jam")'
- **WHEN** each prompt is assembled, and a copy of the second drops "2) Cake"
- **THEN** "Scene 2" stands as written with a warning, and the copy is refused

#### Scenario: negatives-quoted
- **GIVEN** the negatives "a sign “NO  ENTRY”", "a sign “NO ENTRY”" and one that has the quote on two lines
- **WHEN** the prompt is assembled
- **THEN** the three stand, each quote with its own spaces and lines

#### Scenario: quoted-spaces-told
- **GIVEN** a shot that ends with "The display reads “NO ENTRY”" before one that starts with the same on two lines
- **WHEN** the prompt is assembled
- **THEN** the sheet says the pair has the same words but other spaces or lines inside its quotes, and `same_words` is false

#### Scenario: final-pass-equal-lines
- **GIVEN** a shot with the picture "On screen: TEA" and the text on screen "TEA", which print as two equal lines
- **WHEN** a copy keeps one of them, or none
- **THEN** the first is accepted, and the second refused

#### Scenario: final-pass-unrecorded
- **GIVEN** a story that another command changes while a copy is being filed
- **WHEN** the filing exits with `revision_conflict`
- **THEN** no file of it is left in the folder, and the next copy takes its number

#### Scenario: final-pass-number
- **GIVEN** a prompt with two filed copies, and `final-prompt.md` no longer in its folder
- **WHEN** another copy is filed
- **THEN** it is `final-prompt-3.md`, and the output says that `final-prompt.md` is on record and missing

#### Scenario: final-pass-case
- **GIVEN** "The needle moves, mA scale glowing." and "The needle moves. mA scale glowing."
- **WHEN** a copy writes "MA" and cuts nothing
- **THEN** each is refused

#### Scenario: final-pass-moves
- **GIVEN** a camera move on through the next beat, and one on through the next 2 beats
- **WHEN** a copy drops a beat the move counts, a beat it does not count, or a counted beat and the move
- **THEN** the first is refused with the beat and the move, and the other two are accepted

#### Scenario: final-pass-sections
- **GIVEN** a draft with negatives, and one with an art direction and no anchor
- **WHEN** a copy drops the whole section
- **THEN** each is refused with the section

#### Scenario: not-ready
- **GIVEN** a piece of 50 seconds, and a copy of more than 22,000 characters that are not English
- **WHEN** each copy is filed, filed a second time, or given with `--dry-run`
- **THEN** each is filed but the dry run, its banner and its next step say it is not to be pasted yet and why, and nothing in the output calls it the text to paste

#### Scenario: final-pass-pending
- **GIVEN** a filed video prompt
- **WHEN** `bungo next` runs before and after its final-pass copy is filed
- **THEN** the first names the prompt and the command that files the copy, and the second does not; a prompt made since of an older rewrite changes neither

### Requirement: The target is Kling 4.5 text to video
bungo SHALL write video prompts for Kling 4.5, text to video, and SHALL claim no other model as supported, in the skill, the help and the docs. `bungo video-prompt` SHALL warn, on the alignment sheet and in `warnings`, never refusing, when the piece runs over 45 seconds or under 3; when the model prompt's ASCII characters over 52,000 plus its other characters over 22,000 come to more than 1; when the model prompt is over 7,000 characters, whatever the style's `max_chars`, one warning for both when it is over both; when it is under 4,000, whatever the style's `max_chars`; and when the label names something else. The warning past the length SHALL name the steps: the final pass, then `bungo feel` and `bungo rewrite --from-rewrite`. Without a label it SHALL be `Kling 4.5`. The record SHALL carry `target` with the model and the share of the limit the prompt takes. bungo SHALL call no video model

#### Scenario: target-limits
- **GIVEN** pieces of 45 and 50 seconds, and prompts of 26,000 ASCII and 11,000 other characters, and of one ASCII character more
- **WHEN** each is checked
- **THEN** the piece of 50 seconds and the longer prompt are each a warning, the others give none for it, and each prompt is still recorded

#### Scenario: too-short
- **GIVEN** a piece of 2 seconds
- **WHEN** `bungo video-prompt` runs, and its final-pass copy is filed
- **THEN** both are recorded, the sheet warns and gives no duration to set, and the copy's banner and next step say it is not to be pasted yet and has to be made longer

#### Scenario: length-guide
- **GIVEN** model prompts of 3,999, 4,000, 7,000 and 7,001 characters, one of 12,274 with a `max_chars` of 15,000 and of 9,000, and one of 1,500 with a `max_chars` of 2,000
- **WHEN** each is checked
- **THEN** 3,999 and 7,001 are a warning, 4,000 and 7,000 none, and 12,274 one warning each time, the second naming both lengths, and 1,500 one warning

#### Scenario: other-label
- **GIVEN** the label "another model", and no label
- **WHEN** `bungo video-prompt` runs
- **THEN** the first warns that the format and limits are Kling 4.5's and changes neither, and the second shows "For: Kling 4.5" with no such warning

### Requirement: The skill says what belongs where, and requires the final pass
`bungo --skill` and its procedure `video-prompt` SHALL say which content goes to the model prompt and which to the alignment sheet, that the final-pass copy is the one text to paste, and how it is made and filed. The procedure SHALL require the pass for every prompt: go through the sheet's list, cut what is said twice in other words and what the model cannot use, reword nothing, leave spoken lines, text on screen, the anchor and the cards alone, leave the evidence files as filed, file the copy, and tell the person its length and what was cut. The packets of the mode SHALL say that each thing is written once in the field it belongs to, that a scene never restates a rule of the whole piece in any words, that a picture never sums up its beats and a negative never says the opposite of a card, the length to aim for, and that the punchline section is not sent, so the beats show it; the reviewer SHALL be asked to check these

#### Scenario: skill-rule
- **GIVEN** an installed bungo
- **WHEN** `bungo --skill`, `bungo --skill video-prompt` and `bungo video-prompt --help` run, and a mode rewrite hands out its packets
- **THEN** the first names the files and the final pass, the second holds the table of what goes where and the final pass with its command, the third names the sheet, the final pass and Kling 4.5, and the writer's and the reviewer's packets hold the rule

### Requirement: The craft knowledge ships with bungo and is discoverable
bungo SHALL ship four references, `camera-moves`, `performance`, `punchline` and `negatives`, printed by `bungo --skill --ref <name>` and listed in the main skill and the help's agent block; each entry SHALL give a term, its meaning and when to use it. `camera-moves` SHALL include a section on what the camera can see: screen direction, the side of a face toward the camera, an expression reading only on that side, light written from the camera's position, a framing that includes the feet for footwork, the back of a head in an over-the-shoulder shot, and the 180-degree line across cuts.

#### Scenario: camera-can-see
- **GIVEN** the bundled skill
- **WHEN** `bungo --skill --ref camera-moves` runs
- **THEN** it has a section on what the camera can see, with screen direction, the side of a face, light from the camera, framing for the feet, the back of a head and the 180-degree line

#### Scenario: knowledge-discoverable
- **GIVEN** the bundled skill
- **WHEN** `bungo --skill --ref camera-moves` runs
- **THEN** it prints the camera-move vocabulary, and `bungo --skill` names all four references

### Requirement: The video prompt is a stage of the recorded process
`video-prompt` SHALL be a stage bungo observes: a `video-prompt` record of a piece, ordered after `frame-sheet` and before `rewrite-accepted`. For the piece in hand it SHALL count only when it names the current rewrite; its command SHALL be `bungo video-prompt --story <id> --rewrite <current rewrite>`, and with no rewrite on the live chain it SHALL have no command and `next.missing` SHALL name `rewrite`. Workflow records derived before it SHALL read as before. A record SHALL be read as this release reads it as soon as it is loaded, before `show`, `next` or `edit` use it. Every edit SHALL record its stage's kind. In an edit recorded before 0.23.0, with no kind, a stage or anchor named `video-prompt` SHALL name the person's own step, which SHALL read as `video-prompt (outside bungo)`, a step outside bungo, on every derive; when the pieces also have bungo's `video-prompt` records, the process SHALL hold both, bungo's derived stage with its command and no edit of the person's, and the person's step with their edit and words, and next SHALL never give the person's step bungo's command. A recorded change whose optional anchor, story or kind is of another type SHALL make the record unreadable (`invalid_workflow`): a warning in next, mended by a derive, never a crash. `workflow show` SHALL list each edit as it reads now. The name a person's old step is read under SHALL never collide with another stage, anchor or skip of the record: when `video-prompt (outside bungo)` is taken, the next free `video-prompt (outside bungo <n>)` SHALL be used.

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

#### Scenario: legacy-edit-before-derive
- **GIVEN** a workflow record stored before 0.23.0 whose person added a step `video-prompt`, with no derive since
- **WHEN** `bungo workflow show` runs, and edits skip, add after and restore `video-prompt (outside bungo)`, then the pieces gain bungo's records and the process is derived
- **THEN** show and every edit name the person's step, a skip of `video-prompt` is refused as `unknown_stage`, the added step follows the person's step, and after the derive the skip stays on the person's step and bungo's stage is not skipped

#### Scenario: legacy-names-collision-free
- **GIVEN** a workflow record from before 0.23.0 whose person added a step `video-prompt` and a step `video-prompt (outside bungo)`
- **WHEN** the process is derived and shown
- **THEN** they stay two steps under two names, each with its own edit

#### Scenario: malformed-workflow-edit
- **GIVEN** a workflow record whose pre-0.23.0 add edit has `after: null`
- **WHEN** `bungo next`, `bungo workflow show` and `bungo workflow derive` run
- **THEN** next warns with `invalid_workflow` and recommends as without it, show is refused with `invalid_workflow`, and derive writes a fresh record
