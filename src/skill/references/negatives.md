---
name: bungo-negatives
description: Generic negatives for a video prompt — the failures video models are known for, how to name them, and how to give one its exception — for piece.negatives. A starting list to pick from, not a list bungo adds by itself.
---

# Negatives

`piece.negatives` lists concrete things that must not appear anywhere in
the piece. bungo puts them on the last line of the prompt, each a short
sentence that opens with 不要, after the one it always writes, 不要字幕。, and
after 不要背景音樂。 where the piece says it has none. Pick the few this piece
could really get wrong from the list below, word them for it, and add what
is particular to it. The project's principle skills and the brand's art
direction may add standing ones.

Every one you give is sent, the standing ones first, each once: two in the
same words are one (the one with an exception stays), and a list that
opens with subtitles (字幕、片名、浮水印) goes on without them, because the
line has just said 不要字幕。 The prompt guide of Kling, the model these
prompts are written for, says a long list makes errors likelier, and names
two negatives as truly needed, each when the piece has none: "no
subtitles" and "no background music". So keep the list to what this piece
could really get wrong: a helmet that falls off on the stairs, a helicopter
over a market that is reached on foot. bungo tells you when the line runs past
400 characters, and the final pass may cut any of the piece's own.

Before you write a negative, try to say it as what is there, where it
belongs: "a live duck that blinks" ruled out is "a plastic hair clip shaped
like a duck" on the card; "no second cat" is "one cat" in the picture. Only
what no card and no look can say is left for this list.

One exception is worth its place every time: a drawn or animated look rules
out a realistic texture by name (照片質感或 3D 算圖質感的畫面). Kling's guide asks
for it, and bungo tells you when a drawn look has none.

Write a negative as a concrete, visible thing, one per entry, and as the
thing itself, in Chinese: 第二隻貓, not 沒有第二隻貓. One that opens with 沒有
may say no or name a thing that lacks something (沒有臉的路人), so bungo
leaves it as written and tells you. "Bad quality" is no thing. A
negative alone is a weak instruction: what should be seen goes in the
beat, the card or the art direction, and then needs no negative that says
the opposite ("one chipped spout" on the card, "a spout without a chip"
here). A ban such as "no background music" is written once, here or in
`piece.sound` ("全片沒有配樂，只有環境音。"). One for a part of the piece
("切斷以後，沒有配樂。") is no ban of the whole, so it stays in the sound. A ban
beside music that the script describes is two opposite things: bungo sends
both, since a radio in the scene is no background music, and tells you.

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

In Chinese, `{ "text": "嘴巴在動", "except": "說台詞或大笑時" }` reads
`不要嘴巴在動（說台詞或大笑時除外）。` The exception is said as you wrote it,
so write 時 where it is a time and none where it is a shot or a thing
(`最後一個鏡頭`, `當機時微張的嘴`). A negative with no exception stays plain
text. The reviewer checks for a negative that contradicts a beat.

## Text and marks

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
