---
name: bungo-videoprompt
description: Make one paste-ready prompt for a single-shot video model from a piece. The routed writer fills a rewrite's fields; bungo video-prompt assembles them into eight sections, checks them and records the prompt. bungo calls no video model.
---

# A single-shot video prompt

Use this when your person makes the piece with a video model that takes
one whole prompt for the whole piece, rather than building the video
from a designed script. bungo gives them one paste-ready prompt with
eight sections, in this order:

1. Art direction
2. Character and prop cards
3. Beats, second by second
4. Camera
5. Performance timing
6. Sound and dialogue
7. Negatives
8. Punchline

The routed writer fills the fields of a rewrite; bungo assembles them,
checks them, and records the prompt on the ledger. It works for any
video model: the label is free text, and bungo never branches on it.
bungo never calls a video model or any generation API; pasting the
prompt is your person's step.

## 1. The settings (your person's)

These live in the rules layers, like every setting: change them only when
your person tells you to, and say what you changed.

Turn the mode on for a style word in a rules layer:

```json
"script_types": {
  "<style word>": {
    "video_prompt": { "label": "<optional: what your person pastes it into>" }
  }
}
```

The entry may also name `writer`, `cinematographer` and `reviewer` routes,
effects, reference images and a shot book, exactly as any script type.
Without routes in the entry, the story's script or copy routes write and
review.

The look every piece of a brand shares goes in the brand layer
(`story-rules/layers/brand/<id>.json`); the characters and props a
series keeps goes in the series layer
(`story-rules/layers/series/<id>.json`):

```json
"video_prompt": {
  "art_direction": "<the look, written once by your person>",
  "cards": [
    {
      "id": "<short id>",
      "kind": "<a free word: character, prop, place>",
      "names": "<who or what>",
      "text": "<how it looks and moves>",
      "expressions": [{ "name": "<a free word>", "text": "<how the face reads>" }]
    }
  ]
}
```

Both are optional. bungo ships no anchor and no card. The anchor and the
cards are placed in the prompt word for word; the writer cites cards by
id and never retypes them.

## 2. The rewrite (the routed writer fills the fields)

With the copy accepted, ask for the rewrite in that style:

```text
bungo rewrite --story <id> --style <style word>
```

In the mode, the writer is handed the video script shape, the anchor,
the cards and four craft references, and the cinematographer (if the
style has one) and the reviewer get the references too. The writer puts
the whole piece once in `piece` and splits every scene into beats:

- `piece`: `total_seconds`, `art_direction` (only what this piece adds to
  the anchor), `cards` (ids of layer cards it uses), `extra_cards` (a
  card only this piece needs), `performance`, `sound`, `negatives`, an
  optional `dialogue_lock`, and the `punchline`.
- Each scene: `timing_seconds` as a number, `beats` (each with `seconds`
  from the scene's start, or a `duration`, and an `action`, with
  optional `camera`, `performance` and `sound`), and `dialogue` for the
  lines spoken in it. `voiceover` is optional: null when nothing is
  narrated.
- `dialogue_lock`: the only lines spoken (`speaker`, `line`, optionally
  `at_seconds` from the piece's start) and `no_narration`.

The host checks it before the rewrite goes on: beats run from 0 and add
up to their scene's seconds, scenes add up to `total_seconds`, every
spoken line is one of the lock's lines (and in its second, when the lock
gives one), nothing is narrated under `no_narration`, the punchline sits
inside the piece, and the whole-piece fields, a camera on every scene
and a performance on at least one beat are there. A writer whose script
misses is asked again, with the problems. The reviewer adds a
`video_prompt` section to the alignment: a note, never a refusal.

Read the round's script and the alignment to your person as for any
rewrite (procedure `rewrite`). Their reaction to it is `bungo feel
--story <id> --rewrite <rewrite id>`; the next rewrite answers it with
`--from-rewrite`.

## 3. The prompt (bungo assembles, checks and records)

```text
bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label "<text>"] [--dry-run]
```

- Without `--rewrite`, the story's latest finished rewrite.
- `--label` overrides the style's label for this prompt. bungo shows it
  at the top and never reads it.
- It checks the script in the mode and every card id against the layers.
  Any problem exits 1 (`video_prompt_invalid`), lists every problem, and
  records nothing. Fix it by rewriting, never by editing the evidence.
- Otherwise it prints the paste-ready prompt and writes
  `video-prompt.md` and `video-prompt.json` under
  `story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/`,
  with a `video-prompt` record on the ledger. A lock line nobody speaks
  is a warning.
- `--dry-run` checks and prints, and writes nothing.

Show your person the prompt. They paste it into their video model
themself. What comes back can be recorded as production:
`bungo production handoff` and `build` (procedure `production`).

## The craft references

Four references ship with bungo. Read them when you or your person want
the words for something:

```text
bungo --skill --ref camera-moves
bungo --skill --ref performance
bungo --skill --ref punchline
bungo --skill --ref negatives
```

They are vocabulary in bungo's own words, not taste: the project's
principle skills, the goal and your person's words decide where they
differ.

## The recorded process

`video-prompt` is a stage of `bungo workflow`. Once past pieces went
through it, `bungo next` recommends `bungo video-prompt --story <id>
--rewrite <its current rewrite>` after the rewrite (procedure
`workflow`).
