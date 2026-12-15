---
name: bungo-videoprompt
description: Make one paste-ready prompt from a piece, for a video model that makes the whole piece from one generation request. The routed writer fills a rewrite's fields; bungo video-prompt assembles them into eight sections, checks them and records the prompt. bungo calls no video model.
---

# A single-shot video prompt

Use this when your person makes the piece with a video model that takes
one whole prompt for the whole piece, rather than building the video
from a designed script. "Single-shot" means one generation request, not
one camera take: the piece may have several shots joined by cuts, and
the prompt says so at its top (or that it is one continuous take, when
it has one shot). bungo gives them one paste-ready prompt with eight
sections, in this order:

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
    "video_prompt": {
      "label": "<optional: what your person pastes it into>",
      "max_chars": "<optional: a whole number of characters; a longer prompt is a warning, never a refusal>",
      "max_camera_chars": "<optional: a whole number of characters for each camera text; a longer one is a warning, never a refusal>",
      "camera_rounds": "<optional: 0 to 3 more passes for the cinematographer when the reviewer does not pass the camera; 0 when left out>"
    }
  }
}
```

The entry may also name `writer`, `cinematographer` and `reviewer` routes,
effects, reference images and a shot book, exactly as any script type.
Without routes in the entry, the story's script or copy routes write and
review.

Without `max_camera_chars`, the cinematographer is told to keep each
camera text to about 120 characters; bungo only reports the longest.
`camera_rounds` is off unless your person sets it. With it set and a
cinematographer in the style, a camera the reviewer did not pass goes
back to the cinematographer with the reviewer's breaks (the input
`camera-review`, and its previous script under `previous/cinematography/`),
then to the reviewer again, up to that many times. The rewrite records
each round (`camera_rounds`: the check that asked for it, the runs it
replaced). In a round the cinematographer changes only what is its own —
each scene's camera section and state, and under a shot book the
scene's sound, the seams and the frames — because the host refuses a
script whose beats changed, a beat's camera and `camera_through`
included; it mends a break about a beat's move in the scene's camera
section. A round that does not finish — its pass rejected, its agent
not started, its wait run out, or the connection to hc lost — ends what
it started (over a new connection when the old one dropped), records
why in plain words (`failed`), and leaves the rewrite as the reviewer
checked it before; the rewrite is still filed. A terminal bungo could
not end or find is named in the round's `still_running` and printed,
with how to end it: end it before you run anything else. One exception:
a camera pass that was held (its candidate verified) and whose terminal
could not be ended is not named when a later step of the same round
fails, so after a failed round, check hc for a terminal of this rewrite
that is still running. Every later
command — `bungo video-prompt`, `accept --rewrite`, `feel --rewrite`,
`--from-rewrite` — reads the script of the run the rewrite's record
names, the one the reviewer passed; when that run is no longer on
record, they refuse (`evidence_missing`) rather than read another. None of these three numbers changes
what the writer is paired with.

The look every piece of a brand shares goes in the brand layer
(`story-rules/layers/brand/<id>.json`); the characters and props a
series keeps go in the series layer
(`story-rules/layers/series/<id>.json`):

```json
"video_prompt": {
  "art_direction": "<the look, written once by your person>",
  "negatives": ["<a thing no piece of this brand or series ever shows>"],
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

All three are optional. bungo ships no anchor, no negative and no card.
Standing `negatives` of every layer come first in the prompt's
negatives, each once, with where it came from, then the piece's own
(with standing negatives, `piece.negatives` may be empty). A card takes only
these keys (and an expression only `name` and `text`); any other key
refuses the layer, so nothing is dropped silently. The anchor and the
cards are placed in the prompt word for word; the writer, the
cinematographer and the reviewer are handed the cards whole (kind, text,
expressions) in their packet and as the input `video-prompt/cards.json`,
and the writer cites cards by id and never retypes them.

## 2. The rewrite (the routed writer fills the fields)

When your person's words fix what is said, the writer fills
`piece.dialogue_lock`: words like "only these lines", "nothing else is
said", "no narration" or "no voiceover" mean a lock, with
`no_narration: true` for the last two. Record their words as their
direction before the rewrite, so the writer is given them as material:

```text
bungo direction --story <id> --decided-by person --relayed-from chat --verbatim "<their words, exactly>"
```

The writer's packet says such words need a lock. Check the script holds
the lock before you make the prompt; without it, bungo checks nothing
about what is said.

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
  optional `dialogue_lock`, an optional `continuity`, and the
  `punchline`.
- `piece.continuity` (optional): what stays the same across every cut —
  `space` (the layout and which way the action moves on screen),
  `light` (where it comes from, relative to the set) and `hands` (which
  hand holds what). The prompt prints it in the art direction.
- A negative is text, or `{ "text": "<what appears nowhere>", "except":
  "<when a beat needs it>" }`: a negative never forbids what a beat
  needs, so "no mouth movement" in a piece where a character laughs is
  written with its exception. The prompt prints it as "<text>, except
  <when>"; an exception that says nothing ("none", "n/a") is none.
- Each scene: its own `id` (used once), `timing_seconds` as a number, `beats` (each with `seconds`
  from the scene's start, or a `duration`, lasting at least 0.00001 s from where the beat
  before it ends, and an `action`, with
  optional `camera`, `performance` and `sound`; a `camera` move that
  runs on over later beats is written once, on the beat it starts, with
  `camera_through`: the index of the last beat it runs through,
  counting the scene's beats from 0, or
  `"end"`), and `dialogue` for the
  lines spoken in it (`speaker`, `line`, optionally `at_seconds` from
  the scene's start, before its end). `voiceover` is optional: null when
  nothing is narrated. A piece may have no narration, or no spoken words
  at all; in the mode, text spoken in a scene's dialogue counts as
  spoken, and only text spoken nowhere is flagged ` (screen-only)` (the
  marker is for the reviewer; the prompt leaves out every one).
- A scene's `state` (optional): `start` and `end`, what the objects,
  hands and props are as the shot starts and as it ends ("bag in the
  right hand" → "bag on the floor"), so the next shot starts as this one
  ended. The prompt prints them around the shot's beats. The
  cinematographer may make them more exact.
- A scene's `sound`, when the writer gives one: a `bed` and `cues`, each
  with `at` (seconds from the scene's start, inside the scene) or `on`
  (words the scene speaks, in its voiceover or dialogue, quoted
  exactly); in a scene where nothing is spoken, `at`. Under a shot book
  the cinematographer writes the sound, and there `on` quotes the
  voiceover only: a cue on a dialogue line is timed with `at`.
- `dialogue_lock`: the only lines spoken (`speaker`, `line`, optionally
  `at_seconds` from the piece's start) and `no_narration`.
- Null is the same as leaving a field out, in cards too (`kind`,
  `expressions`).
- What the writer, the cinematographer and the reviewer are told: write
  only what the camera can see (a face reads on the side turned to the
  lens, feet only in a framing that includes them, light from where it
  falls in frame); seconds live only in the beats' timing, never inside
  camera, performance or sound text; each beat's camera is a short
  phrase. The `camera-moves` reference has a section on what the camera
  can see. A spoken line fits the seconds it has, and a beat under about
  a second carries one thing, not an action, a move and a change of
  performance at once.

The host checks it before the rewrite goes on: beats run from 0 and add
up to their scene's seconds, scenes add up to `total_seconds`, every
spoken line (dialogue, and narration when the lock allows it) is one of
the lock's lines, spoken once, and a locked second falls inside the
scene that speaks it. A line with its own `at_seconds` speaks the lock
line at exactly that second, else the nearest one in the same second,
else one with no second, so a quick repeated line locked at 8 and 8.5
seconds is spoken at 8 and 8.5. A line with no second of its own that
fits lock lines at different seconds must give its own `at_seconds`.
Nothing is narrated under
`no_narration`, the punchline starts before the piece ends and ends inside it, a scene's sound and
colour have the shape the host reads, its cues sit inside the scene or
quote words it speaks, and the whole-piece fields, a
camera on every scene and a performance on at least one beat are there.
A script that misses is rejected: the command stops and names every
problem. Run the same `bungo rewrite` again for another attempt; it
starts a new rewrite from the copy in force. The reviewer adds a
`video_prompt` section to the alignment: a note, never a refusal. Its
checklist covers the seconds (a line that cannot be said in its time,
a crowded beat), the continuity across cuts (a prop back in a reset
state, a hand that changes what it holds with no beat that shows it)
and negatives that forbid what a beat needs.

A style outside the mode is never refused for these fields unless its
script carries a `piece` section: its cinematographer may leave out
beats and dialogue, and its reviewer's `video_prompt` key is ignored. A
script filed before them reads back as before: without `piece`, its old
`beats` and `dialogue`, its scene sound and its colour are kept exactly
as filed, and beats and dialogue are never read as copy; with `piece`,
what does not read is left out.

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
  at the top and never reads it. A label is one line, in the flag and in
  the settings.
- It checks the script in the mode and every card id against the layers.
  Any problem exits 1 (`video_prompt_invalid`), lists every problem, and
  records nothing. Fix it by rewriting, never by editing the evidence:
  the message gives the command, `bungo rewrite --story <id> --style
  <style word>` in a style that turns the mode on. To start from that
  rewrite instead, record your person's reaction to it first (`bungo
  feel --story <id> --rewrite <rewrite id>`), then add `--from-rewrite
  <rewrite id>`.
- A label that starts with two dashes is given with `=`
  (`--label="<text>"`). An option where a value should be, or an empty
  or blank `--story`, `--rewrite` or `--label` (an empty shell
  variable), is refused before anything runs (exit 2): leave an option
  out rather than give it empty.
- It reads the rewrite's alignment: when the reviewer did not pass the
  camera, video prompt, frames or sound check, it prints a warning with
  the reviewer's breaks, puts them in `review` (in `--json` and on the
  record), and says how to get a rewrite that mends them: your person's
  words on the breaks with `bungo feel`, then `bungo rewrite ...
  --from-rewrite <rewrite id>`, then `bungo video-prompt` for the new
  rewrite. The prompt is still assembled and recorded; nothing is
  blocked.
- Otherwise it prints the paste-ready prompt and writes
  `video-prompt.md` and `video-prompt.json` under
  `story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/`,
  with a `video-prompt` record on the ledger. Spoken lines are placed at
  the second the lock check resolved for them; a sound on a seam is
  placed in the sound section at its handover. A lock line nobody speaks
  is a warning, and so is a punchline that ends before the piece does.
- The prompt's title says it is one video in one generation request.
  Under it one fixed sentence gives the number of shots and the length,
  that the shots are generated together and joined by the camera
  section's cuts and transitions (not one continuous take; when a
  handover between shots names a continuous take, that some handovers
  carry the take on; with one shot, that it is one continuous take with
  no cut), and that every
  second counts from the start of the piece. The camera section reads as plain
  shot descriptions (framing, move, lens, focus, light, handovers), with
  no field names, no scene ids and nothing a field leaves empty; a beat's
  move runs over every second its `camera_through` gives.
- It prints the prompt's length in characters (`characters` in `--json`
  and on the record). With `max_chars` set, a longer prompt is a
  warning: ask your person what to cut.
- It prints the longest camera text (`camera_longest`: where it is and
  its length). With `max_camera_chars` set, each longer camera text is a
  warning.
- It warns of what may not fit in its seconds, as `feasibility` (in
  `--json` and on the record), at a quick pace (about 5 characters a
  second in a language written without spaces, about 3 words a second
  otherwise; natural speech is 4 to 5 characters, or 2.5 to 3 words):
  a line placed at a second that needs more time than it has before the
  scene's next later line or its end (lines that start at the same
  second share that time); a line with no second of its own that is
  longer than its whole scene; the lines of a scene that together need
  more than the scene; and a beat under a second that carries three of
  an action, a camera move (its own, or one that runs on through it
  with `camera_through`; a camera that only stays still, such as
  "locked off", is no move), a performance and the start of a spoken
  line.
  These are estimates: a warning, never a refusal.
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
