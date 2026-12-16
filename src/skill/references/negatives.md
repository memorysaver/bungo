---
name: bungo-negatives
description: Generic negatives for a video prompt — the failures video models are known for, how to name them, and how to give one its exception — for piece.negatives. A starting list to pick from, not a list bungo adds by itself.
---

# Negatives

`piece.negatives` lists concrete things that must not appear anywhere in
the piece. bungo puts them in the prompt exactly as written, on one line
that opens by saying how to read them, and adds none of its own: pick the few this piece could really get wrong
from the list below, word them for it, and add what is particular to it.
The project's principle skills and the brand's art direction may add
standing ones.

Keep the list short. The prompt guide of Kling, the model these prompts
are written for, says a long list makes errors likelier, and names two
negatives as truly needed, each when the piece has none: "no subtitles"
and "no background music". The model may add both by itself.

Write a negative as a concrete, visible thing, one per entry:
"captions or subtitles of any kind" holds; "bad quality" does not. A
negative alone is a weak instruction: what should be seen goes in the
beat, the card or the art direction, and then needs no negative that says
the opposite ("one chipped spout" on the card, "a spout without a chip"
here). A ban such as "no background music" is written once, here or in
`piece.sound`.

## A negative never forbids what a beat needs

A video model reads a negative as holding for the whole piece. Read each
one against every beat before you keep it: "no mouth movement" fights a
beat where a character laughs, "no camera shake" one that asks for a
handheld jolt, "no text" an insert of a note the scene shows. When a
beat needs what a negative rules out, give the negative its exception
instead of dropping it:

```json
{ "text": "mouths moving", "except": "when a locked line is spoken or a character laughs" }
```

The prompt gives it as "mouths moving, except when a locked line is
spoken or a character laughs". A negative with no exception stays plain
text. The reviewer checks for a negative that contradicts a beat.

## Text and marks

- Subtitles, captions or burned-in text of any kind.
- Watermarks, logos, signatures or channel marks.
- Any on-screen text, sign lettering or labels, unless the scene's
  `on_screen` text names it; then only that text, spelled exactly.
- Mirrored or garbled lettering on objects.
- Interface overlays: buttons, progress bars, frame counters, borders.

## Bodies and faces

- Extra or missing limbs, fingers, hands or heads.
- Fused, bent-backwards or melting fingers.
- Faces that morph, drift or change identity between beats.
- Characters who change age, build, clothing or colours mid-piece.
- Duplicated characters, or a second copy of a character in the background.
- Mouths moving when no line is spoken; a line spoken with a closed mouth.

## Motion

- Sliding feet, floating walks, puppet-like motion with no weight.
- Jittery, boiling or flickering outlines.
- Objects that pass through each other or through the floor.
- Props that appear, vanish or change shape between beats.
- Camera shake, unless a beat asks for handheld.
- Sudden speed-ups or slow motion no beat asks for.

## Style and continuity

- Style drift between shots: a drawn piece turning photographic, a flat
  palette turning glossy, line weight changing.
- Lighting or time of day changing without a cause.
- Screen direction flipping: a subject running left to right, then right
  to left with no turn shown.
- A cut in a piece meant as one continuous take.
- Split screens, picture-in-picture or frames around the image.
- Lens flares, bloom or film grain the art direction does not ask for.

## Sound and voice

- Narration or voice-over, when the dialogue lock says no narration.
- Any spoken words outside the locked lines; extra characters talking.
- Singing, humming or a crowd's chatter, unless the sound section asks
  for it.
- Music swelling over a line of dialogue.
- A laugh track.
