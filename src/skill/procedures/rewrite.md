---
name: bungo-rewrite
description: Rewrite the accepted copy into a full script in another style, aligned to a named person's voice.
---

# Rewrite

Rewrite the accepted copy (or a draft variant) into a full script in
another style, aligned to a named person's voice.

```text
bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--fresh] [--dry-run]
bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id> [--align-to <person>] [--fresh] [--dry-run]
bungo rewrite --story <id> --style <word> --series <series id> --episode <n> [--align-to <person>] [--fresh] [--dry-run]
```

## What it is

A draft round writes copy variants. A rewrite starts from one of them and
writes it again as a complete script — scenes with a picture, a voiceover,
timing and on-screen text — in the style the person asked for. The style is
a word, a parameter: `screenplay`, `storyboard-script`, `narration-script`,
whatever the person names. There is no fixed list, and bungo never branches
on it: it is a word told to the agents, the way a genre's kind is a word.

The rewrite is a loop of its own, built on the draft machinery: a brief
first (the reader card and the material check, never a gate), then a writer
step on the script stage, then an alignment step by the reviewer's role, in
a run of its own. The writer never reviews its own rewrite. One rewrite
record per invocation goes on the ledger; the script is final only when a
person says so.

## The base

The base is the variant the person accepted. `--from <variant>` names
another variant of any round instead, and with no acceptance the latest
round's `v1`. The base text is read from the round's own evidence, as the
host holds it — never from a file handed in now. When the person accepted
their own text (`bungo accept --text-file`), that text is the base: the
host's copy of it, checked against the digest the acceptance recorded. A
story with no draft round and no accepted text of the person's has nothing
to rewrite: write one first.

The brief, the writer, the cinematographer and the reviewer are also given
what the person said about the copy on the way there, and which variant they
took and passed over, with the texts they read. It is history, not a list of
changes: the copy they took has mostly answered it already. You do not need
to say it again in a direction.

## Iterating a rewrite

A rewrite is polished the way a round is: the person says how it reads,
and the next rewrite answers them.

```text
bungo feel --story <id> --rewrite <rewrite id> --relayed-from chat --verbatim "<their exact words>"
bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id>
```

- `bungo feel --rewrite <id>` records their reaction to that rewrite, in
  their own words, relayed verbatim. The alignment step offers no
  directions, so a direction is their own words when they gave one, else
  none; their words are the direction. No extractor runs for a rewrite
  reaction, and there are no entries to decide. The reaction does not move
  the draft loop.
- `bungo rewrite --from-rewrite <id>` starts the next rewrite from the
  previous script — read from the host's own evidence, never from a file
  handed in now — and answers the person's open reaction to it. It refuses
  when no reaction to that rewrite is on record. `--from` and
  `--from-rewrite` together are refused: a rewrite starts from one base.
- The writer changes only what the person asked to change, and keeps
  everything else, including the voiceover where they asked for no change.
  The fact gate holds as before: locked numbers are kept, gaps are never
  filled, a claim the material says is wrong must not reappear.
- There is no cap on rewrites: one rewrite per invocation, and the person
  asks again to rewrite again. See the procedure `feel` for how a rewrite
  reads.

## Writing an episode of a series

When the piece is one episode of a series, it is written against the
series bible: see the procedure `series`.

```text
bungo rewrite --story <id> --style <word> --series <series id> --episode <n>
```

- `--series` names the accepted bible; `--episode` names which episode of
  it. Both are required together. A rewrite bound to a bible that is not
  accepted is refused, naming `bungo series accept`.
- To rewrite an episode again, use `--from-rewrite <its rewrite id>` alone:
  the new rewrite is the same episode of the same bible, and it carries
  that bible and the previous episode's script again. It is not moved to a
  newer bible on its own: when one was accepted since, the rewrite warns,
  naming it and the command that rebinds. Every iteration records the episode and the bible digest, so
  `bungo series show` lists it and marks it stale like any episode.
  Naming `--series <id> --episode <n>` with it is allowed only for the same
  episode (to bind it to a bible accepted since); another episode, or an
  episode for a rewrite that is none, is refused: an episode starts from
  the accepted base and the bible, not from another episode's script.
- The writer receives the bible as an input and writes only that episode
  — one minute, one concept — starting where the previous episode ended
  and ending where the next one starts. The align step checks continuity
  after the facts and before the visuals, against the bible and the
  previous episode's script when one exists; a continuity break is
  reported like a fact failure. The episode records the bible digest it
  was written against.
- A detail the bible gives to another episode is explained there, not
  here. When this episode must mention it so the piece stands alone,
  the mention is accurate and minimal: never restated in a form the
  material contradicts, and never expanded into the other episode's
  explanation. An accurate minimal mention is not a continuity break; a
  misstated one is, quoted exactly.

## Alignment: a person's voice, not the visuals

`--align-to` names the person whose writing voice the rewrite aligns to —
a writer, a director, a performer. Alignment means the rewrite reads in
that person's voice. It does not mean the script agrees with its visuals;
that check is secondary, one line inside alignment.

The alignment step checks, in this order:

1. **Voice.** Does the script read in the named person's voice? The
   reviewer names concrete markers — diction, rhythm, sentence shape,
   devices — and quotes the exact span in the script each marker rests on.
   The host looks every span up in its own copy of the script; a span it
   cannot find is rejected. The voice is composed as a skill, the way a
   persona is a skill: when the project's layers declare a style skill for
   that person, it is composed for the rewrite and align steps. When none
   is declared, the person is named as a word and the markers stay
   unconfirmed, never passed.
2. **Goal.** Is the content right for the goal the person set?
3. **Facts.** Every fact-locked number the material explains must be kept,
   as written; a claim the material says is wrong must not reappear; a
   claim the material does not source is invented. Gaps are listed by claim
   id and never filled — by the writer, the reviewer or the host.
4. **Fluency and transitions.** The reviewer reads the whole
   voiceover aloud in scene order as one piece of speech: fragment
   sentences that leave the ear hanging, missing logic bridges,
   pronouns or negations whose target is unclear, tense or modality
   that overstates, verbs that exaggerate the sourced process, and
   repetitions that do no work are breaks, quoted exactly. One verdict
   per narration transition — opening, each adjacent pair, ending —
   holds only when a listener hearing it once can carry subject, place,
   time and logic across without inventing a bridge; the host refuses
   an alignment that skips a transition. The reviewer is given the list
   for this script: the opening is `"from": null`, the ending `"to": null`
   (the words `opening` and `ending` are read as the same).
5. **Visuals, secondary.** Each scene's visual direction must agree with
   its words. Every on-screen text that is not spoken in its scene and
   not flagged screen-only (the writer flags it by ending the text with
   ` (screen-only)`) is named as a mismatch, every time, scene by
   scene; none is passed over. A mismatch is a note, not a refusal.

With no `--align-to`, the alignment step checks genre and style fit, the
goal, the fact gate and visual consistency, and says so.

The alignment file's lists are lists of plain strings, never lists of
objects: `facts.kept`, `facts.missing`, `facts.invented`,
`visuals.mismatches`, `left_out`, `fluency.breaks`, `continuity.breaks`
and `camera.breaks` all take the same shape:

```json
"breaks": ["scene 2 leaves the continuous space"]
```

not `"breaks": [{ "text": "scene 2 leaves the continuous space" }]`. The
host reads the object form for its text rather than discarding the
review, but the plain-string form is the contract; write that.

## Shot language: the cinematographer

How a scene is shot is part of the rewrite, not a later invention. When
a rules layer's `script_types` entry for this style names a
`cinematographer` route, the rewrite runs brief, writer,
cinematography, align:

- The writer writes copy and picture intent, as before.
- The cinematographer — a separate role on its own model, because shot
  design is visual work — reads the entry's `reference_images` (the host
  copies the image files into its packet and names them in the prompt)
  and hands back the same script with a `camera` section on every scene:
  shot size, camera move and its motivation, lens, focus and depth
  behaviour, transition in and out, the effect if the shot needs one,
  and the light. It changes no copy: scene ids, picture, voiceover,
  timing and on-screen text must come back exactly as written, and the
  host rejects a candidate that changes them.
- An effect may only be one of the entry's `vfx_techniques` — the
  techniques the production pipeline can actually do — and must name the
  technical detail it serves. A shot that needs no effect says so.
- The reviewer checks the camera after continuity and before the
  visuals: no teleporting out of the continuous space, no effect
  contradicting the physics, every effect serving its detail, every
  shot serving the hook. Breaks are listed under `camera.breaks`.
- Three shot-design principles the cinematographer designs to and the
  reviewer checks:
  - **Scale honesty.** A shot must not visually contradict the distance
    or scale the episode is built on. If a move cannot cover the scale,
    the shot ends before the event and a later shot owns it; the event
    never arrives while its scale cue still reads near.
  - **Continuous-space staging.** Pages, graphics and diagrams are
    staged inside the bible's continuous space, on the sightline it
    names, unless the bible explicitly allows leaving it. An interior
    or cutaway is a break even when its match-cut is motivated.
  - **Camera geometry.** The design states the camera position relative
    to the subject's facing, and every surface it calls visible must
    actually face that position. Light behaviour is written only on
    surfaces the camera can see.
- On-screen text is checked at every layer: the writer flags unspoken
  text screen-only, the cinematographer names any unflagged unspoken
  text in its notes (it may not change the copy), and the reviewer
  names each one as a mismatch.
- Writer, cinematographer and reviewer must be three different models;
  the assembly refuses otherwise. Nobody reviews their own layer.
- The record carries the pairing digest, the three routes that ran, the
  technique list and each reference image's digest, so changing a model
  in a layer is a recorded change.

A style with no `script_types` entry, or an entry with no
cinematographer, rewrites exactly as before: no camera section is
required. See the reference `settings` for the pairing shape.

### The shot book

When the entry also names a `shot_book`, the look is locked in a
person's lock-cards file: an anchor (format, light, the six colour
fields, texture, the sound of the world, standing negatives) and cards
for recurring subjects. The cinematographer never retypes the anchor or
a card; frames cite cards by id and the host resolves their words.

- The script comes back as v2: camera with per-scene colour (dominant,
  accent, rest, departures naming an anchor knob with a reason), sound
  on the script and every scene (one bed; cues at a second inside the
  scene or on an exact quoted voiceover span, each serving something),
  and n + 1 seams — one statement per adjacent pair, kind from the
  configured transition kinds, the one state both sides share. There
  are no `transition_in`/`transition_out` fields; the seam owns the
  handover.
- A second file, `frames.json`: a start and end frame per scene, key
  frames, `same_as` the previous end when the move is continuous.
  Content and composition only, never the look again, never a figure or
  legible text; on-screen text is composited into `keep_clear`.
- The host files `frame-sheet.json` in the rewrite's evidence: each
  frame as ordered parts with provenance and a digest. Joining the
  parts, with negatives after them and images attached, is the image
  prompt; the locked words arrive byte-identical.
- The reviewer gives one verdict per seam in `camera.pairs` (the host
  refuses an alignment that skips a pair), colour findings in
  `camera.breaks`, and `sound` and `frames` sections. `camera.pairs`
  and `fluency.transitions` are the alignment's only lists of objects;
  every breaks list stays plain strings. Outside a shot book `sound` and
  `frames` are not asked for, and are not checked when they are there.
- The record carries the lock-cards digest and the frame sheet's;
  drift is reported (`bungo series show` marks episodes shot against
  other lock cards), never re-shot and never blocking.

## A single-shot video prompt

When the entry sets `video_prompt`, the rewrite is written for Kling 4.5,
text to video, which takes one whole prompt for the whole piece. The writer puts
every global setting once in `piece` (total seconds, the art direction
this piece adds, the cards it uses, performance, sound, negatives, an
optional dialogue lock, the punchline) and splits every scene into
beats with their seconds; `voiceover` is null when nothing is narrated
and spoken lines go in each scene's `dialogue`. The host checks the
seconds and the lock, the cinematographer keeps `piece`, beats and
dialogue as written, and the reviewer adds a `video_prompt` section.
Then `bungo video-prompt` writes the draft of the model prompt and the
alignment sheet for your person, and you make the final pass on the draft. See the procedure
`video-prompt`.

`voiceover` is optional in every script, in the mode or not: a scene
with nothing narrated gives null (or leaves it out), and the printed
script shows no voiceover line for it.

## Routes

The rewrite and align steps compose for the script stage
(`script.writer`, `script.reviewer`) when a layer declares them; otherwise
they use the story's copy routes. A `script_types` entry for the style
overrides the writer, cinematographer and reviewer routes for that
style only. That is not a model pick and not a default route: the routes
still come from the project's layers, and bungo still picks no model. A
role with no route at all is not dispatched.

## Reading the result

The command prints the script scene by scene, then the alignment: the
voice fit and its notes, the goal fit, the facts the host found kept,
dropped or invented, any voice markers whose span the host could not find
(rejected), any markers that stay unconfirmed for want of a voice skill,
fluency breaks and failed transitions, camera breaks when the rewrite
was cinematographed, seam verdicts,
sound and frames findings under a shot book, the frames with their
joined parts, visual mismatches,
and gaps left out. Each scene prints its camera line when it has one. `--json` carries the same, plus the
rewrite record, the script and the alignment in full.

A rewrite whose alignment did not finish is not on record: the script is
printed as not yet aligned, and running the same command again finishes
it, under the same rewrite id. Run the command bungo prints: it names the
base too (`--from-rewrite`, `--series`). A finished step is used again when
what it is given has not changed, and the step that was rejected is told
the reasons. `--fresh` starts a new rewrite instead and uses none of the
finished steps: for when your person wants the script written anew, not for
a step that was rejected.

Once a rewrite is on record, the same command is refused
(`rewrite_waiting_for_reaction`) until something your person said is on
record since. A second script written without their words loses what they
said about the first. Relay it with `bungo feel --rewrite`, then use
`--from-rewrite`. Use `--fresh` only when they said nothing about it and
the script is wanted again, for example after a change of settings.

## What you never do

- Rewrite from a file the person hands you in chat. The base is a variant
  on the ledger; a new base is a new draft round, or an acceptance.
- Present the alignment's voice judgement as checked when it says
  unconfirmed. Unconfirmed means no voice skill was composed for that
  person; tell your person, and offer to declare one in a rules layer.
- Accept a script for your person, or choose the style or the person to
  align to for them. Those are theirs to name.
