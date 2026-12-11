# Cinematography v2: a locked look, colour and sound per scene, one statement per seam, and a frame sheet (D-50 to D-55)

Status: built in 0.16.0. It extends `cinematography.md` (D-43 to
D-47, 0.15.0) and `skill-principles-fixes.md` (D-48, D-49, 0.15.1) and
replaces neither.

## Where 0.15 stands

A script type that names a cinematographer runs

```
brief -> rewrite (writer) -> cinematography (cinematographer) -> align (reviewer)
```

The cinematographer hands back the writer's script with a `camera`
section on every scene (shot size, move, motivation, lens, focus,
transition in and out, an effect from the configured set, light). The
host checks that no copy changed and that every effect is a configured
technique. A third model checks the camera in the align step. The
script type's reference images are copied into the cinematography and
align packets.

That structure holds. Six things went wrong inside it during the first
cinematographed episode and the rewrites before it.

1. **The look is re-derived in every scene.** `camera.light` is free
   text, and the cinematographer writes the Sun's rim, the black, the
   bent light and the corner haze again for each scene, in different
   words each time. Nothing carries one wording from scene to scene or
   from episode to episode. The reference images lock the look as
   pictures; no text locks it.
2. **Colour is one free sentence.** The project's colour rule says two
   colours stay distinguishable. It does not say which one owns the
   frame, and the two decisions that matter most to this look, how
   black the black is and how the brightest point behaves, are never
   named, so nobody checks them.
3. **A seam is described twice and checked by nobody in particular.**
   Scene 1's `transition_out` and scene 2's `transition_in` are two
   descriptions of one moment, and they can disagree. The reviewer
   checks continuity as a whole; the breaks it found in the first
   episode (a jump of the camera back toward the Sun between scenes, a
   scene leaving the space) are failures at one specific seam, found
   late.
4. **Sound is not designed.** The script has no sound. Effects and
   music are improvised when the video is built, scene by scene, so
   the sound breaks at exactly the places the picture hands over. The
   owner's first complaint about the videos was the transitions.
5. **No scene says where it comes to rest.** A camera section says how
   the shot moves. It does not state the frame the shot ends on, so
   the next shot has nothing stated to start from.
6. **The production step invents the stills.** Reference plates are
   generated from prompts somebody writes by hand from the picture and
   camera text. The look, the subjects and the composition are
   re-typed there once more, with nothing tying a plate to the script
   version it was made for.

## What was studied, and what is taken

Four published skill packs on prompting generative film models were
read as research on 2026-12-11: one on style, one on colour, one on
directing performance, one on storyboarding. The notes are kept
outside this repository. Their licence is not stated, so this design
takes methods and structure, in its own words, and none of their text,
cards or examples.

Their pipeline differs from this one. They write one prompt per shot
for a video model and re-roll. Here bungo produces a designed script,
the video is built in code from that design, and an image tool makes
only the plates. So the structural methods transfer (write the look
once, describe each shot's state, classify handovers, check adjacent
shots in pairs), and the prompt-literalism advice applies only to the
one file that does become prompt text: the frame sheet below.

### The four items, and the layer each one lands in

| Item                                | Schema (bungo)                                                                                               | Cinematographer procedure                                              | Reviewer check                                                                                             | Project principles                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Word-for-word look and lock cards   | A lock-cards file named by the script type, hashed, copied into every packet; frames cite cards by id (D-50) | Never restate the look; say only what is particular to the scene       | A scene text that restates or contradicts the anchor is a break                                            | The text of the anchor and the cards is the project's, written by a person        |
| Five colour knobs and who dominates | The anchor names all five knobs once; each scene names dominant, accent, rest and any departure (D-51)       | Hold the anchor's knobs; depart from one only with a stated reason     | Per scene: one owner, accents only punctuate, every departure earns its reason                             | What each colour means, which may own a frame, how much haze: the project's words |
| Sound design                        | A `sound` section on the script and on every scene, cues tied to a second or to a quoted span (D-52)         | One bed under the whole piece; a handover sound starts before the seam | A `sound` section in the alignment: the bed never breaks, no sound states a fact, nothing fights the voice | Whether this world has a bed at all, what is never heard                          |
| Handover kinds and pair checks      | One `seams` entry per adjacent pair, kind from a configured set, one shared state (D-53)                     | State the frame each scene ends on; the next scene starts there        | One verdict per seam, and the host refuses an alignment that skips a pair                                  | Which kinds this production allows (a one-shot series allows no cut)              |

Why these layers:

- **What can be checked by lookup goes in the schema**, because bungo
  already works that way (a quote is checked, not believed). A card
  cited by id either exists or does not. A seam between two scenes is
  either stated or missing. A cue quoted from the voiceover is either
  in the voiceover or not.
- **What is a judgement goes to the reviewer**, and the schema's job
  is to make the judgement impossible to skip: one verdict per seam,
  the way 0.15.1 made screen-only text a named check at every layer.
- **What is this project's taste stays in the project.** bungo gets
  the knob names and the shapes. It gets no colour, no proportion, no
  list of handover kinds and no sound of its own.
- **The cinematographer procedure gets the discipline that the schema
  cannot hold**: do not write the look again.

The strongest version of "word for word" is not a reviewer comparing
two texts. It is that the cinematographer never types the anchor at
all. It cites a card by id, and the host puts the card's own words
where they are needed. A text nobody retypes cannot drift.

### Performance direction: only the abstract layer

The performance pack is about actors' faces. This production has no
face and no actor, so none of its technique applies. Two of its ideas
survive without an actor, and one more is noted for the project.

- **Settle.** Its rule is that every beat ends by returning to a held
  state, or the model keeps performing. The camera equivalent: every
  scene ends on a stated frame. This design takes it structurally, as
  the `state` of each seam and the `end` frame of each scene. The last
  seam of a script (`to: null`) is the frame the piece rests on, which
  is also what the next episode starts from.
- **Restraint.** Its central idea is that what is felt and what is
  shown are two dials, and the gap between them is the performance.
  The equivalent for an explainer: the bigger the claim, the less the
  picture shows, and the little it does show carries the belief. That
  is a line about how this channel's pictures should read, so it
  belongs in the project's principle skill if the owner wants it
  (rule 19). bungo takes nothing for it.
- **Calibrate before swapping a model.** Re-run one known episode
  before changing a role's model. It is an operating habit, not part
  of this design.

### Not taken in this design

| From the research                                               | Why not here                                                                                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Style cards, colourist cards, director or film names as anchors | Their content is not ours, and naming a film pulls that film's elements in                                                     |
| Expression vocabulary, line delivery                            | No face, no actor, one voice                                                                                                   |
| Shot/reverse-shot, the dialogue axis                            | One sightline, no dialogue. The underlying rule (left and right never swap) is kept as a pair check                            |
| A colour script across the series                               | It changes the bible's shape and touches accepted outlines. The anchor is built so one can sit on top later (open question 5)  |
| Diagnosis order, change one layer at a time                     | A rule for the feel and rewrite loop, not for the shot design. One piece is taken: unchanged scenes keep their previous design |
| A beat field ("what changes for the viewer")                    | It belongs to the writer's layer and changes the writer's schema; it deserves its own decision                                 |
| Re-run verdicts and a re-run cap for renders                    | The video pipeline's rule, outside bungo; a cap would also be a number bungo does not own (rule 13)                            |

Three smaller items are taken only inside the frame sheet, because a
file that becomes prompt text needs them: concrete negatives per
frame, lens written as its effect on the space, and ids that are
never renumbered.

## Design overview

```
brief -> rewrite (writer) -> cinematography (cinematographer) -> align (reviewer)
            script v1            script v2 + frames.json            alignment
                                        |
                                 host files frame-sheet.json
```

- The four steps, their order, the three-model rule and the writer's
  shape do not change. The writer still writes `bungo-script/v1`.
- A script type opts in with a `shot_book` block. With it, the
  cinematographer hands back the same script as `bungo-script/v2`
  (camera with `colour`, a `sound` section, `seams`) and a second
  file, `frames.json`: the frames each scene starts and ends on.
- The host resolves every card the frames cite, checks what can be
  looked up, and files a `frame-sheet.json` with the rewrite: each
  frame as an ordered list of text parts with where each part came
  from, the images it rests on, and a digest. A downstream tool joins
  the parts to get an image prompt. It never needs to retype the look.
- The align step checks every seam by name and gains `sound` and
  `frames` sections.
- Without a `shot_book`, everything runs exactly as in 0.15.1.

## Schema changes

### D-50 — the shot book and the lock cards

A script type may add one block:

```json
"script_types": {
  "<style word>": {
    "writer": { "...": "as before" },
    "cinematographer": { "...": "as before" },
    "reviewer": { "...": "as before" },
    "vfx_techniques": ["<as before>"],
    "reference_images": ["<as before>"],
    "shot_book": {
      "lock_cards": "<path relative to the project root>",
      "transition_kinds": ["<a way one shot may hand over to the next in this production>"]
    }
  }
}
```

- `lock_cards` is required inside `shot_book`. A later layer's path
  replaces an earlier one. The file must be a regular file inside the
  project in the shape below; anything else refuses the assembly
  before any agent starts, the way an unusable reference image does.
- `transition_kinds` is optional and a union in layer order, like
  `vfx_techniques`. When it is configured, a seam's kind must be one
  of them. When it is not, any kind word is the reviewer's to judge.
  bungo ships no list.
- A `shot_book` on a script type with no cinematographer route runs
  nothing: the rewrite is the old three steps, and `--dry-run` says
  so.
- The project chooses the path. Keeping the file under `story-rules/`
  puts it behind rule 10: agents never write it.

The lock-cards file:

```json
{
  "schema": "bungo-lock-cards/v1",
  "anchor": {
    "format": "<aspect ratio and orientation of every frame>",
    "light": "<where light comes from in this world, how hard it is, what it passes through>",
    "colour": {
      "dominant": "<the colour or value that owns most of a frame>",
      "accents": "<the colours that only punctuate, what each one means, and what every other colour does>",
      "saturation": "<how strong colour is, and where it is allowed to be strongest>",
      "contrast": "<how far apart light and dark sit>",
      "blacks": "<what the darkest part of a frame is>",
      "highlights": "<how the brightest part behaves>"
    },
    "texture": "<what the image is made of: line, shading, grain, what sits between viewer and subject>",
    "sound": "<the sound of this world, written once: the bed, and what is never heard; or null>",
    "negatives": ["<a concrete thing that appears in no frame>"]
  },
  "cards": [
    {
      "id": "<short id, never reused for another thing>",
      "names": "<what this card locks: a subject, a place, a recurring graphic>",
      "text": "<its description, written once>",
      "reference_images": ["<one of the script type's configured reference images>"]
    }
  ]
}
```

- The anchor is the part of the look that does not change from shot
  to shot: light, colour and texture. Composition is not in it,
  because composition changes with every frame. Mood is not in it,
  because mood is the result of the other three.
- Light and colour sit in one anchor and change together. Editing
  either changes the file's digest, which is reported (D-55).
- The five knobs are `saturation`, `contrast`, `blacks`, `highlights`
  and the main colour, which is split into `dominant` and `accents`
  so that the anchor has to say who owns the frame. The host checks
  that all six fields are present. What they say is the project's.
- A card is a text lock, and its `reference_images` are the picture
  lock for the same thing. Text holds a shape and a material; only an
  image holds an exact look. Each named image must be among the
  script type's `reference_images`, so it is already hashed and
  already in the packets.
- `names` is a free word. bungo has no card kinds.
- The file is a person's. An agent may propose card text as ordinary
  candidate work; it becomes a card only when a person puts it in the
  file. A setup command for that is open question 2.

In packets: the cinematography and align packets carry the file as a
named input, and the packet text prints the anchor word for word. The
writer's packet carries it too, read-only, so that a picture names a
subject the way its card does and leaves the look alone.

### D-51 — colour on every scene

The v2 camera section:

```json
"camera": {
  "shot_size": "<as 0.15>",
  "camera_move": "<as 0.15>",
  "motivation": "<as 0.15>",
  "lens": "<as 0.15>",
  "focus": "<as 0.15>",
  "vfx": { "technique": "<one of the configured techniques>", "serves": "<the technical detail it explains>" },
  "light": "<this scene's source and direction, and the surfaces it falls on>",
  "colour": {
    "dominant": "<what owns the frame in this scene, in the anchor's own colour words>",
    "accent": "<what only punctuates, and where in frame>",
    "rest": "<what every other colour does here>",
    "departures": [
      { "knob": "<dominant|accents|saturation|contrast|blacks|highlights>", "to": "<what it becomes in this scene>", "why": "<what in this scene asks for it>" }
    ]
  }
}
```

- `light` narrows. It says where this scene's light comes from and
  what it falls on (the geometry D-49 already asks for). It no longer
  carries the look.
- `colour.dominant`, `accent` and `rest` are required. `departures`
  is a list, empty when the scene holds the anchor. An entry names
  one of the six anchor fields; the host checks the name.
- `transition_in` and `transition_out` are gone from the v2 camera
  section. The seam owns the handover (D-53). A v2 script that still
  carries them is a shape problem, so there is never a second
  description of a seam.
- No proportion is a number the host checks. "Most of the frame" is a
  word the reviewer reads (rule 13).

### D-52 — sound, on the script and on every scene

Sound is the cinematographer's layer, not the writer's. It is how the
piece is carried from one shot to the next, which is shot design, and
the writer's fields stay exactly what the copy check already
protects. The voiceover remains the writer's and the only voice.

On the script:

```json
"sound": {
  "bed": "<the ambience that runs under the whole piece without a break, and how it changes when the space changes; or null when the anchor says this world has none>",
  "music": "<where music enters, where it is fullest and where it leaves, by scene id; or null>"
}
```

On every scene:

```json
"sound": {
  "bed": "<what the bed does under this scene: holds, thins, muffles, opens>",
  "cues": [
    { "at": "<seconds from the scene's start, as a number>", "sound": "<what is heard>", "serves": "<what it carries or explains>" },
    { "on": "<the exact span of this scene's voiceover it lands on>", "sound": "<what is heard>", "serves": "<what it carries or explains>" }
  ],
  "music": "<enters, holds, ducks under the voice, leaves; or null>"
}
```

- A cue has `at` or `on`, never both. The host checks that `at` lies
  inside the scene's `timing_seconds` and looks an `on` span up in
  its own copy of that scene's voiceover (rule 16). A span it cannot
  find rejects the candidate.
- `cues` may be empty. A silent scene is a choice, and the scene's
  `bed` says what the silence is.
- A sound that crosses a handover is written on the seam, not here.
- Every cue names what it serves, the way an effect does. A sound
  with nothing to serve is decoration.

### D-53 — seams: one statement per adjacent pair

On the script, beside `scenes`:

```json
"seams": [
  {
    "from": "<scene id, or null for the opening>",
    "to": "<scene id, or null for the ending>",
    "kind": "<one of the configured transition kinds>",
    "carries": "<what takes the eye or the ear across: the move, an object, a colour, a sound>",
    "state": "<the one state the first scene ends in and the second starts in: where the camera is and which way it looks, what sits where in frame, the shot size, who owns the colour>",
    "sound": "<the sound that starts before the seam and runs across it; or null>"
  }
]
```

- A script of n scenes has exactly n + 1 seams, in order: the
  opening (`from: null`), one per adjacent pair, the ending
  (`to: null`). The host checks the count, the order and the ids.
- `state` is written once for both sides. Scene 1 cannot end somewhere
  scene 2 does not start, because there is one sentence, not two.
- The opening seam of an episode with a previous episode states the
  frame that episode ended on; the reviewer checks it against the
  host's copy of the previous script (D-39 already supplies it). The
  ending seam states the frame the piece rests on.
- `kind` is a word. With `transition_kinds` configured it must be one
  of them, so a project whose series is one continuous shot simply
  does not list a cut. The classification is a tool for checking, not
  a licence: the bible's continuous space still decides (D-42).

### D-54 — the frames file and the frame sheet

The cinematographer hands in a second file, `frames.json`:

```json
{
  "schema": "bungo-frames/v1",
  "goal_ref": "<the id of the goal the script is for>",
  "frames": [
    {
      "id": "scene-1.start",
      "scene": "scene-1",
      "moment": "<start|end|key>",
      "at_seconds": 0,
      "same_as": null,
      "cards": ["<lock card id>"],
      "reference_images": ["<a reference image input this frame is built on>"],
      "composition": "<shot size, camera height and direction, where each subject sits in the frame, what is left empty>",
      "content": "<what is in the frame at this instant: each subject, its position and facing, what is lit and what is dark>",
      "depth": "<what sits in the foreground, the midground and the background>",
      "light": "<this frame's source and direction, and the surfaces it falls on>",
      "colour": {
        "dominant": "<as the scene>",
        "accent": "<as the scene>",
        "rest": "<as the scene>"
      },
      "keep_clear": "<the region left empty for the scene's on-screen text; or null>",
      "negatives": ["<a concrete thing that must not appear in this frame>"]
    }
  ]
}
```

How frames map to the script:

- Every scene has exactly one `start` frame and one `end` frame, and
  any number of `key` frames. `at_seconds` is 0 for a start, the
  scene's `timing_seconds` for an end, and strictly between for a key
  frame.
- An id is the scene id, a dot, then `start`, `end` or `key-<word>`.
  Ids come from the scene id and the moment, so they are stable
  across rewrites, and a frame added later never renumbers another.
- A start frame may be `same_as` the previous scene's end frame. It
  then carries only `id`, `scene`, `moment`, `at_seconds` and
  `same_as`, and the host reads the other frame for it. In a series
  shot as one continuous move most start frames are this, and the
  two sides of the seam are the same frame by construction.
- `cards` cites lock cards by id; the anchor applies to every frame
  and is never cited. `reference_images` cites reference image inputs
  by the names the packet gives them.

What a frame may hold:

- **Content, not look.** A frame says who, where and how it is
  composed. Light quality, palette and texture come from the anchor.
  The frame's `colour` says only who owns this frame.
- **Nothing the picture does not have.** A frame is a still from the
  writer's picture as the camera section shoots it. It is not a place
  to add an object, a place or an event. The cinematographer still
  changes no copy, and this is the same rule applied to the stills.
- **No figure and no legible text.** An image tool draws what a
  prompt says. The host runs its number-token reader over every text
  field of a frame, and a figure there rejects the candidate. The
  scene's on-screen text is composited by the production step into
  the `keep_clear` region, so a figure still reaches the screen once,
  from `on_screen`, and never a second time out of a generated plate.
- **Lens as effect.** In a frame, write what the lens does to the
  space (wide and deep, long and flattened). A focal length is a weak
  signal to an image tool. The camera section may keep its numbers;
  there they are intent for a human or a renderer.
- **Negatives name a thing.** "No thruster flame", not "keep it
  clean".

The frame sheet is what the host files. It is the host's file, not
the agent's: the host writes it into the rewrite's evidence when the
rewrite is recorded (rule 2).

```json
{
  "schema": "bungo-frame-sheet/v1",
  "story": "<story id>",
  "rewrite": "<rewrite id>",
  "series": { "id": "<bible id>", "episode": 1, "bible_digest": "<digest>" },
  "locks": {
    "script_sha256": "<digest of the filed script>",
    "frames_sha256": "<digest of the frames file as handed in>",
    "lock_cards": {
      "path": "<as configured>",
      "sha256": "<digest of the file>",
      "anchor_sha256": "<digest of the anchor alone>",
      "cards": [{ "id": "<card id>", "sha256": "<digest of that card>" }]
    },
    "reference_images": [{ "path": "<as configured>", "sha256": "<digest>" }],
    "pairing_digest": "<the script type pairing this was shot under>"
  },
  "frames": [
    {
      "id": "scene-1.start",
      "scene": "scene-1",
      "moment": "start",
      "at_seconds": 0,
      "sha256": "<digest over this frame's parts, negatives and image digests>",
      "images": [{ "path": "<reference image>", "sha256": "<digest>" }],
      "parts": [
        { "from": "anchor.format", "text": "<word for word>" },
        { "from": "anchor.light", "text": "<word for word>" },
        { "from": "anchor.colour.dominant", "text": "<word for word>" },
        { "from": "frame.composition", "text": "<as the cinematographer wrote it>" },
        { "from": "card:<id>", "text": "<word for word>" },
        { "from": "frame.content", "text": "<as the cinematographer wrote it>" }
      ],
      "negatives": [
        { "from": "anchor", "text": "<word for word>" },
        { "from": "frame", "text": "<as the cinematographer wrote it>" }
      ]
    }
  ]
}
```

- `series` is null for a plain rewrite.
- The order of `parts` is fixed: `anchor.format`; `anchor.light`; the
  six `anchor.colour` fields in the order the anchor lists them;
  `anchor.texture`; `frame.composition`; each cited card in the order
  the frame cites it; `frame.content`; `frame.depth`; `frame.light`;
  `frame.colour.dominant`, `accent`, `rest`; `frame.keep_clear` when
  it is not null. `images` is the frame's own reference images, then
  those of its cards, without repeats.
- A `same_as` frame is written out in full under its own id, with the
  digest of the frame it resolves to.
- A prompt for an image tool is the `text` of the parts, joined in
  order, with the negatives after them and the images attached. How
  they are joined, in what language and with what tool syntax is the
  downstream tool's business. bungo names no image tool. The sheet
  guarantees only that the locked words arrive unchanged and that
  every word can be traced to the anchor, a card or the frame.
- `bungo rewrite show` prints, for a cinematographed rewrite with a
  sheet, each frame's id, digest and joined parts, and `--json`
  carries the sheet.

### D-55 — how a version is locked

Nothing new is invented. The lock is the existing pattern: record
the digest, report the drift, never fix it and never block on it
(D-40).

- **The agent's files** (`script.json`, `frames.json`) are in the
  cinematography candidate tree. The tree digest covers both, and
  the align step is already refused when it read other bytes than
  the ones the rewrite holds.
- **The pairing digest** gains the `lock_cards` path and the
  `transition_kinds` when a `shot_book` is configured. A pairing
  without one digests exactly as it does today, so no recorded
  digest changes.
- **The rewrite record** gains, under `cinematography`:

  ```json
  "shot_book": {
    "lock_cards": { "path": "<as configured>", "sha256": "<digest>" },
    "transition_kinds": ["<as configured>"],
    "frames": 14,
    "frame_sheet_sha256": "<digest of the filed sheet>"
  }
  ```

- **Each frame has its own digest**, over its resolved parts and the
  digests of its images. Change the anchor and every frame's digest
  changes. Change one card and only the frames citing it change.
  Shoot the episode again with one scene redesigned and the frames
  of the untouched scenes keep their digests.
- **A generated image is the production pipeline's record, not
  bungo's.** The pipeline stores, with each image, the frame id and
  the frame digest it was made from. An image whose digest no longer
  matches the current sheet is stale, and the pipeline can see that
  without asking anyone. bungo does not track images.
- **Drift is reported.** `bungo rewrite show` and `bungo series show`
  compare the recorded lock-cards digest with the file on disk and
  mark a rewrite shot against other cards. Nothing is re-shot for it
  and no rewrite is blocked.
- **The sheet has the standing of its rewrite.** It is filed with the
  rewrite and is final only when the rewrite is, by a person's word.
  There is no separate acceptance of frames.

### The alignment

A rewrite shot under a shot book gets:

```json
"camera": {
  "fit": "<yes|partly|no>",
  "notes": "<short>",
  "breaks": ["<as 0.15.1, a list of plain strings>"],
  "pairs": [
    { "from": "<scene id or null>", "to": "<scene id or null>", "holds": "<yes|no>", "note": "<short; when no, what does not carry>" }
  ]
},
"sound": { "fit": "<yes|partly|no>", "notes": "<short>", "breaks": ["<plain string>"] },
"frames": { "fit": "<yes|partly|no>", "notes": "<short>", "breaks": ["<plain string>"] }
```

- `pairs` has one entry per seam of the script, the same `from` and
  `to`. The host checks the coverage: an alignment that leaves a seam
  without a verdict is a shape problem, named by its pair. This is
  the only list of objects in an alignment. The task states its exact
  type with an example, and the host reads `holds` leniently the way
  D-48 reads lists of text.
- `sound` and `frames` have the shape `continuity` and `camera`
  already have, so the existing validation and the D-48 normalisation
  apply unchanged.
- Colour findings go in `camera.breaks`. Colour is part of how a
  scene is shot, and a fourth section would not make the check
  harder to skip; the per-seam verdict and the named checks do that.

## Flow changes

1. **Assembly.** With a `shot_book`, the host resolves and validates
   the lock-cards file, checks every card's reference images are
   configured ones, and hashes the file. A failure refuses the
   rewrite before any agent starts and writes nothing. `--dry-run`
   shows the shot book, the cards by id and the transition kinds.
2. **Packets.** All three steps get the lock cards. The
   cinematography and align packets print the anchor word for word
   and list the cards by id and `names`. Every episode's packet
   therefore carries the same words, from the same file, with a
   recorded digest.
3. **The cinematography step** hands in `script.json` (v2) and
   `frames.json`. Its task gains, in this order:
   - Read the anchor and the cards before the reference images. Do
     not write the look again in any field; write what is particular
     to the scene.
   - For each scene, state who owns the colour, and depart from an
     anchor knob only with a reason from that scene.
   - Design the seams first: for each adjacent pair, the one state
     both sides share and what carries the viewer across. Then
     design each scene between its two seams.
   - Lay one sound bed under the whole piece. A sound that carries a
     handover starts before the seam.
   - Write the frames last, from the finished design, as stills of
     it.
4. **Unchanged scenes keep their design.** A rewrite from a rewrite
   already hands the cinematography step the previous script. With a
   shot book it also hands it the previous frames, and the task says:
   where the writer's fields of a scene are unchanged and the
   person's reaction asks for no change to it, hand back the previous
   camera, sound and frames for that scene as they were. The look is
   not re-derived, one change can be told from another, and the
   frame digests of untouched scenes stay valid. Episode rewrites
   cannot use this today (open question 6).
5. **Host checks**, on the cinematography candidate, added to the
   three it does now:
   - the script is v2 and every scene has a complete `camera.colour`
     and `sound` section; a departure names an anchor field;
   - there are n + 1 seams in order with matching ids, and every kind
     is a configured one when kinds are configured;
   - every cue is inside its scene's timing or quotes its voiceover;
   - every scene has one start and one end frame; ids are well
     formed and unique; `same_as` points at the previous scene's end
     frame; `at_seconds` fits the scene;
   - every cited card exists and every cited image is an input;
   - no frame text holds a number token;
   - a scene with on-screen text has a frame with a `keep_clear`
     region.

   Any failure rejects the candidate, as a changed line of copy does.

6. **The align step** reads the v2 script, the frames file, the lock
   cards and the reference images, and writes the alignment above.
7. **Filing.** The host writes the frame sheet into the rewrite's
   evidence and records the shot book on the rewrite record.
8. **Showing.** `bungo rewrite show` prints the seams with the
   reviewer's verdict on each, the sound and frames findings, and
   the frames; `bungo series show` marks episodes shot against other
   lock cards.

## What the reviewer newly checks

The order becomes: voice, goal, facts, continuity, camera (with
pairs and colour), sound, frames, visuals. Everything 0.15.1 checks
stays, including scale honesty, staging inside the space, camera
geometry and screen-only text.

**Every seam, one verdict each** (`camera.pairs`). For each adjacent
pair the reviewer answers:

1. Does the first scene's design really end in the seam's `state`,
   and does the second really start there: camera position and
   direction, what sits where, shot size?
2. Do left and right hold? The fixed reference of the space stays on
   the side the bible's sightline puts it.
3. Does the colour carry: the same owner on both sides, or a
   departure that one of the two scenes declares?
4. Where shot size or scale jumps, does something take the eye
   across, and is the jump honest about the scale the episode is
   built on (D-49)?
5. Is the seam the kind it claims? A seam called a continuous move
   whose two frames differ is a cut.
6. Does the sound cross: a handover sound that starts before the
   seam, a bed that does not break?
7. Is anything skipped across the seam that a viewer cannot fill in?
8. Does the first scene reach its end state inside its own timing?

A "no" on any of these is `holds: "no"` with the reason, and the
break is also listed under `camera.breaks`, quoted.

**Colour, scene by scene** (into `camera.breaks`):

- One owner per frame. Two colours sharing a frame evenly is a break.
- The accent only punctuates, and `rest` says what happens to
  everything else.
- Each of the five knobs holds the anchor unless the scene declares a
  departure, and each departure's reason comes from that scene.
- No scene text restates the anchor in other words or contradicts it.
- A colour the project's principles give a meaning keeps that
  meaning.

**Sound** (`sound`):

- The bed runs under the whole piece and changes only when the space
  does.
- Every cue serves what it says it serves.
- No sound states a fact: a sound that implies a physical event the
  material does not source, or that the physics being explained
  forbids, is a break, the way an effect that contradicts the physics
  is.
- Nothing competes with the voiceover. No second voice, no words, and
  music ducks under speech.
- Music enters and leaves where the script turns, and not on a seam
  by accident.

**Frames** (`frames`), with the reference images open:

- Each frame agrees with its scene's picture, its camera section and
  the seam next to it.
- No frame adds an object, a place or an event the picture does not
  have.
- No frame restates the look, and none holds legible text.
- A subject that has a card cites it, and the frame does not
  contradict the card or the image the card rests on.
- Every surface a frame calls lit faces the stated camera position.
- Negatives name things. `keep_clear` does not sit on the subject.

None of this changes what a review is. The findings are notes; the
person reads the script either way, and it is final only when they
say so.

## Compatibility

- **No shot book, no change.** A script type without `shot_book`
  runs 0.15.1 exactly: v1 script, the nine-field camera section with
  `transition_in` and `transition_out`, no sound, no seams, no frames
  file, no sheet, the 0.15.1 alignment. A style with no script type
  or no cinematographer runs the old three steps.
- **The writer's shape does not move.** The writer writes v1 in both
  flows. The host's copy check compares the same five fields.
- **Old records read as before.** A filed v1 script stays valid and
  is never upgraded. Readers accept both schemas. The record's new
  `shot_book` field is absent on old records, and recorded pairing
  digests do not change.
- **A v1 previous script under a v2 rewrite.** The first rewrite
  after a project adds a shot book has a previous script with no
  seams and no frames. The cinematography step is told so and
  designs every scene fresh, once.
- **Layers.** `shot_book` is a new key inside a script type entry.
  A bungo older than this design refuses a layer that has it, since
  it refuses unknown keys. That is the safe direction, and the
  project pins its bungo version anyway.
- **Adopting it in a project** takes three edits, all a person's: the
  lock-cards file, the `shot_book` block in a layer, and any lines
  the project wants in its principle skill.

## What it must not do

- No built-in look, colour, proportion, card kind, transition kind,
  sound or image tool. bungo holds shapes and lookups (rules 5, 13,
  14, 19).
- No copy change by the cinematographer, in the script or by way of a
  frame that shows what the picture does not.
- No figure reaching a generated plate. Numbers come to the screen
  once, from `on_screen`.
- No anchor text written by the cinematographer, and no card text
  resolved by anyone but the host.
- No fourth role and no way around the three-model rule: the sound
  and the frames are the cinematographer's, and a different model
  reviews them.
- No gate. A stale sheet, a changed card or a failed pair is
  reported. A person decides what happens next.

## BDD scenarios

- A script type with a shot book runs the four steps; the filed
  script is v2 with colour, sound and n + 1 seams; a frame sheet is
  filed; the record carries the lock-cards digest and the sheet's.
- A script type without a shot book files exactly what 0.15.1 files.
- A lock-cards file that is missing, outside the project, misshapen
  or missing an anchor colour field refuses the assembly; nothing is
  written.
- A frame citing a card id that is not in the file is rejected. So is
  a frame text holding a figure, and a cue quoting words the
  voiceover does not have.
- A script with a missing seam, a seam out of order, or a kind
  outside the configured set is rejected.
- An alignment whose `pairs` leaves out one seam is refused, naming
  the pair.
- Two frames citing the same card carry byte-identical text for it in
  the sheet, and every frame carries the anchor byte-identical.
- Editing one card and showing the rewrite marks it as shot against
  other lock cards; nothing is re-run.
- A rewrite from a rewrite in which one scene's copy changed files
  frames whose digests match the previous sheet for every other
  scene.
- The cinematographer changing a voiceover is still rejected.

## Acceptance test (GlitchonautTV story 01, throwaway copy)

On a throwaway copy of the project, never the real ledger: a person
writes a lock-cards file from the three locked reference plates and
the colour discipline of the project's principles, and adds a
`shot_book` naming it with the handover kinds a one-shot series
allows. Rewrite episode 1 against the accepted bible. Then:

- the anchor appears in the cinematography and align packets and in
  every frame of the sheet, the same bytes each time;
- no scene's `light` describes the Sun's rim or the black again;
- every seam has one state and one verdict, and the seam where the
  first episode's camera jumped back toward the Sun is caught at
  that pair;
- the scene with the archival page is staged inside the space, or its
  seam is marked as not holding;
- joining one frame's parts gives a prompt a person can paste into
  the image tool without adding a word about the look;
- no frame holds a figure, and the fact lock is intact.

## What this asks of the project

These are the project's to write, not bungo's, and not part of this
change. They are listed so the owner can see the whole cost.

- **A lock-cards file**: the anchor (format, light, the six colour
  fields, texture, the sound of the world, the standing negatives
  such as no thruster flame) and a card for each recurring subject
  the plates lock.
- **Colour discipline, extended**: who owns a frame. The current rule
  says the two lights stay distinguishable; it should also say which
  may dominate and that the other only punctuates. Blue-white and
  gold are facts here (whose light is whose), so no departure and no
  later colour script may swap their meanings.
- **A sound line**: what the bed is, and what is never heard.
- **Optionally, the restraint line** from the performance research.

## Open questions

1. **One switch or several.** This design turns on colour, sound,
   seams and frames together with one `shot_book` block. The
   alternative is a switch each. One switch is proposed: the four
   parts lean on each other (frames need the anchor, pairs need
   seams, a seam carries sound), and four switches give sixteen
   states to test.
2. **Who drafts the cards.** The file is a person's. Should bungo
   gain a setup step in which an agent proposes cards from the
   reference images and the person keeps, rewords or drops each one,
   the way other setup choices work (rule 4)? Proposed: not in the
   first version; write the first file by hand and learn its shape.
3. **Printing joined prompt text.** The sheet holds ordered parts.
   Should `bungo rewrite show` also print them joined, or should
   joining stay entirely downstream? Proposed: print them joined for
   a person to read, and keep tool syntax out of bungo.
4. **A figure in a frame: rejected or reported.** Proposed: rejected,
   because a figure in prompt text gets drawn. The softer choice
   reports it and leaves it to the reviewer.
5. **A colour script for the series.** If the owner wants colour to
   move across episodes, the bible would name, per episode, which
   anchor departures that episode may make. The anchor and
   `departures` are shaped so this can be added without changing
   either. It changes the bible and is a separate decision.
6. **Episode rewrites start from nothing.** `--series` refuses
   `--from-rewrite`, so an episode shot again does not get its
   previous design, and "unchanged scenes keep their design" cannot
   apply to it. Either the episode path hands the cinematography
   step the previous attempt at the same episode, or episode frames
   are re-derived every time. This matters most for exactly the
   series the feature was asked for.
7. **A sound palette.** Effects come from a configured achievable
   set. Should sounds? Proposed: not yet; nothing has gone wrong
   there that a list would have caught.
8. **The weight of the align step.** One reviewer run now checks
   voice, goal, facts, continuity, camera, every seam, sound and
   frames. If one run cannot hold all of it well, the shot review
   becomes a step of its own, still by a model that is neither the
   writer nor the cinematographer. Proposed: measure on the
   acceptance test before splitting.
9. **Start and end frames for every scene.** Proposed as required,
   because the pair check rests on them. If that proves heavy for
   long scripts, the end frame could be required only where the next
   start is not `same_as`.
10. **Naming the research source.** The four packs are described and
    not named here, because their licence is not stated and the
    notes are not in this repository. The owner may prefer a named
    credit.
