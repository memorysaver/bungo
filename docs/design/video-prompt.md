# The single-shot video prompt: a model prompt and an alignment sheet from a rewrite (D-67 to D-101)

Status: the split is accepted and released in 0.24.0; the format of the
model prompt (D-95) is accepted and implemented for 0.24.1, not released.
D-95 makes the model prompt Kling's own template: three blocks of Chinese
prose, one line a shot, whole seconds, the negatives last, and a final pass
that cuts whole sentences. D-96, after its first review, reads music, camera
moves and expression names where a field says more than the bare term, and
D-97, after the second, keeps a text and tells the agent wherever those rules
do not fit. D-98, after a reading of a whole prompt made by this version,
takes the moves that only tell the time out of the other fields, opens a shot
with its own way in, and gives narration its sentence. Change C-59 carries the
contract of 0.24.1 and replaces C-55 (and C-56 to C-58, never released); story S-30, roadmap item RM-85.
D-99, implemented for 0.24.2 and not released, gives back three things the
template dropped from a script that 0.23 had printed whole: the face behind
an expression's bare name, every negative past the third, and a beat's second
where it has a decimal. D-100, after a review of that, reads a bare name as a
face only where the words before it say whose face it is, and takes the word
that joined a list to its subtitles off with them. D-101, after the owner
read a prompt of that version against the one 0.23 had printed, says the
seconds of every beat, move and line where D-99 said only those with a
decimal, tells a beat's move after the action that starts it, reads one move
under its Chinese and its English name, joins a face to the words around it,
and says an exception as it was written. Change C-62 carries the contract
from 0.24.2 on and replaces C-59 (and C-60 and C-61, never released); story
S-31. Where an older part below differs from "The format of the model
prompt", that section holds, and "What 0.24.2 gives back" says what D-99,
D-100 and D-101 changed in it.

D-82 gives the output two parts, the model prompt and the alignment sheet
(`alignment.md`, for the person), and says each thing once. D-84, after
the first review of both, narrows what bungo leaves out to what is
certain, points to the likely repeats it leaves, and makes the final pass
a required step with a filed copy: `video-prompt.md` is the assembled
draft, `final-prompt.md` the text to paste. D-85, after the second review,
makes the check of that copy one of structure. D-86, after the third,
closes what was left in it. D-87, after the fourth, gives scene names one
rule, applied to the fields as they were written. D-88, after the fifth,
makes that rule safe by default, and the dropping of bans too. D-89, after
the sixth, closes gaps in both and lets the camera lines be cut. D-90,
after the seventh, sets no capital aside and keeps quoted text whole over
its lines. D-91, after the eighth, keeps an inch mark from ending a quote,
and D-92, after the ninth, a quote in the quote, in any script. D-93,
after the tenth, does the same for brackets, and keeps each line's indent, and D-94,
after the eleventh, lets a copy change no space at all.
D-83 makes Kling 4.5, text to video,
the one target, and supersedes the model-agnostic stance of D-67. All
thirteen are in "The two parts and the target (D-82 to D-98)" below; where an older
section describes the Markdown as eight sections, it describes the full
record that `video-prompt.json` still keeps. Change C-55 carries the
contract, replaces C-54 and C-44 to C-53 before it, and stands for C-43 from 0.24.0; story S-29, roadmap item RM-84.

Status: accepted; implemented for 0.23.0, not released. D-68 records
review 1's corrections (the new field checks only in the mode or on a
script that carries `piece`, null as absent, a lenient read-back; one
resolution of the dialogue lock for checking and placing; the cards
whole in the packets; seam sounds, the screen-only marker and the lock
lines in the prompt; a missing option value refused; a person's
`video-prompt` step from before 0.23.0 kept outside bungo). D-69 records
review 2's (beats and dialogue compared, and the alignment's
`video_prompt` read, only in the mode or with `piece`; a line with its
own second matched exactly first; a locked second always inside the
scene; every screen-only marker left out; null as absent in cards; the
person's pre-0.23.0 step apart from bungo's stage under its own id; mode
cues checked like a shot book's; blank option values refused; a
one-line label; the recovery command quoted). D-70 records review 3's
(a workflow record from before 0.23.0 read as this release reads it
before it is shown or edited; untimed dialogue resolved before
narration; a scene id used once in the mode; numeric seconds where a
script with `piece` places a line or a punchline in time; a recovery
command a shell reads back word for word; shot-book cues quote the
voiceover only). D-71 records review 4's (lock ties broken by the
lines' seconds, speakers and words, never their order; outside a script
with `piece`, beats and dialogue held as filed and never read as copy;
numeric seconds for a scene with a timed line; a malformed old workflow
edit refused as a record; every printed rewrite command quoting its
style) and the gaps a blind end-to-end test found (the reviewer's
breaks reported by `bungo video-prompt`; a camera section without field
names, ids or empty values; `camera_through`; what the camera can see in
the `camera-moves` reference and in the roles' instructions; the
prompt's length and an optional `max_chars`; standing negatives in the
layer slot; a warning for a punchline that ends early; a header line;
the lock from the person's words). D-72 records review 5's (a mode
script's dialogue checked as copy by the rewrite; every valid check the
reviewer hands in kept on a mode rewrite's record; a placeholder camera
left out and never counted as a camera; a naming word only for a known
bare term; an ordinary script's scene sound and null colour kept as
filed; the nearest lock second found before ties; references without
seconds in prose; a visible motivation; the lock from a person's
direction; `camera_through` counted from 0; no own negatives needed
under standing ones; a warning for two moves over the same seconds; the
style quoted in the last next-step lines). D-73 records review 6's
(camera clauses joined with one stop and the entry before the exit; a
placeholder performance or sound left out and never counted; an
ordinary script's sound and colour kept as filed in `--json` while the
renderers read typed values; a beat or line never printed outside its
scene; a person's old workflow steps given names that never collide) and
what three video-model readings of assembled prompts and one end-to-end
test asked for: a title and header that say one generation request of N
shots (or one continuous take), feasibility warnings, continuity and
shot state, negatives with an exception, camera-text lengths and
optional camera rounds. D-74 records review 7's (a rewrite's script
and digest read from the run its record names, so a camera round's
mended camera is what later commands use; round instructions limited to
what the host takes; a round that times out or loses hc ends its run
and files the rewrite; feasibility measured per window and per scene,
with running moves and line starts counted in a short beat; seconds
printed finely enough that no beat has no length; an ordinary sound
given as text or a list read back as 0.22.1 read it; an exception that
says nothing is none; a header that never denies a continuous handover;
the shot count always set). D-75 records review 8's (a rewrite reads
only the runs its record names, and refuses when one is gone; a round
that does not finish ends what it started, found by label when its start
was uncertain and over a new connection when the old one dropped, and
records what may still be running; a cue whose quote is not text never
crashes the check; lines at one second grouped with the checks'
tolerance; a still camera is no move in a crowded beat; a handover that
denies a continuous take is not read as one, and a seam kind is read as
words; a beat lasts at least 0.00001 s). D-76 records review 9's (a
denying word counts only right before a take's name; a still camera
that then trucks, rises, sinks or leads is a move; a beat runs from
where the one before it ends, in the check and in the prompt, and one
of the minimum allowing for floating-point subtraction is not refused;
a punchline starts before the piece's end and prints inside it; a
terminal a run could not end is kept on the run, so a failed round
names it). D-77 records review 10's (a denial with "in" or a word
that sizes the take between still denies it; "truck", "leading",
"rises" and "sinks" count only as a move, never as a noun or another
subject's verb; a rewrite read from the host's frozen copy hands on that
copy's files too; the writer is told at least one beat needs a
performance; a cue timed by its quote prints the quote). D-78 records
review 11's (a push that "ends in one continuous take" names one;
"truck", "rises" and "sinks" count only where a move is said, at a
clause's start or after "then" or the camera; a lone carriage return
stays inside its bullet; cue seconds print apart; a scene's narration
and lines are shown in the order they are spoken, in the rewrite's
output, `feel --rewrite` and the accepted copy). D-79 records review
12's (no line of a field's text makes a heading, however it is indented
or nested: its heading marker is escaped; the title and the header give
the length with the sections' precision; a voiceover of only spaces
narrates nothing; a rewrite not yet aligned shows its lines in the
order they are spoken too). D-80 records review 13's (an HTML heading
tag's `<` is written as `&lt;`, in every field and in the label, so a
tag inside a raw HTML block or split across lines makes no heading
either; the script text the rewrite's quote checks read, and the next
rewrite's base text, has a scene's narration and lines in the order they
are spoken). D-81 records review 14's (one order of spoken things for
the prompt, every display and the quoted text: by scene, then by the
second within the scene, so an earlier scene's timing in words never
loses it; seconds that print as one, 0.3 + 0.6 and 0.9, are one second,
and the narration comes first at one second). Change C-43 carries the
corrected contract and replaces C-42, which replaced C-41, C-40, C-39,
C-38, C-37, C-36, C-35, C-34, C-33, C-32, C-31, C-30 and C-29. Story S-28, roadmap item RM-83.

"Single-shot" names the mode: one generation request for the whole
piece. It never means one camera take; a piece may have several shots
joined by cuts, and the prompt says which (D-73).

## Where things stand

bungo's script stages assume one production line: the script is
designed, the video is built in code from that design, and an image tool
makes only the plates (`cinematography-v2.md`). Its last files are
`script.json` and, under a shot book, `frames.json` and
`frame-sheet.json`, which is prompt text for stills.

Single-shot video models take something else: one whole prompt for the
whole piece, with global sections first and the shots inside them. An
internal audit of 0.22.1 (2026-12-16) checked bungo against the eight
layers of a strong single-shot prompt and found:

| Layer                        | 0.22.1                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1. Art direction             | Only under a shot book (the lock-cards anchor). Without one, the writer put the whole piece's look into scene 1.   |
| 2. Character and prop cards  | Only under a shot book (lock cards), cited by frames.                                                              |
| 3. Per-second beats          | One `timing_seconds` per scene; nothing inside a scene, and no check that the scenes add up to the piece.          |
| 4. Camera-move vocabulary    | Free-text camera fields with a few examples; no vocabulary.                                                        |
| 5. Animation performance     | Nothing.                                                                                                           |
| 6. Sound and dialogue limits | Sound only under a shot book. `voiceover` required on every scene; no way to say "only these lines, no narration". |
| 7. Negatives                 | Only on the anchor and on frames (stills).                                                                         |
| 8. Punchline structure       | Nothing structural.                                                                                                |

## The request

The owner approved this scope for 0.23.0, as the job brief states it:
a new output mode that assembles a whole piece into one paste-ready
prompt, model-agnostic, with eight sections in a fixed order; shared
craft knowledge shipped with bungo (camera moves, performance and
expression, punchline technique, generic negatives) that reaches the
writer, the cinematographer and the reviewer of the mode; per-shot beats
with a seconds check; `voiceover` optional; a dialogue lock; a
whole-piece section on the v1 script; and two settings slots, a
brand-layer art-direction anchor and series-layer character, prop and
expression cards. Out of scope: channel repositories, any call to a
video-generation API, and any third-party prompt text.

Restated: an agent driving bungo asks for a rewrite in a style whose
script type turns the mode on; the routed writer (and cinematographer,
when the style has one) fill the fields; the reviewer checks them; then
`bungo video-prompt` assembles the eight sections from those fields and
the layers, checks them deterministically, writes a Markdown prompt and
its JSON, and records it on the story's ledger. bungo writes no prompt
text of its own and calls no video model.

## D-67 — the mode, its fields, its knowledge and its record

### The mode is a script type switch, like the shot book

```json
"script_types": {
  "<style word>": {
    "writer": { "...": "as before" },
    "reviewer": { "...": "as before" },
    "video_prompt": { "label": "<free text: what the person pastes it into; optional>" }
  }
}
```

- `video_prompt` turns the mode on for that style. `{}` is enough;
  `label` is optional free text, shown to the person (from 0.24.0 on the
  alignment sheet only, never in the prompt) and kept on the record. bungo never acts on it: it calls no model and picks none
  (rules 5, 9 and 14). From 0.24.0 a label that names something else than
  Kling 4.5 is a warning, and changes neither the target, nor the format,
  nor the limits (D-83). A later layer's label
  replaces an earlier one. A label is one line, in a layer and in
  `--label` (D-69), and the alignment sheet prints it on one line whatever it is.
- The entry may name no routes at all: the story's script or copy routes
  write and review, as for any rewrite. A cinematographer, a shot book,
  effects and reference images work as before and combine with the mode.
- The pairing digest includes `video_prompt` only when it is configured,
  so a pairing without it digests exactly as before.
- In the mode, the writer is handed the video script shape, the
  art-direction anchor and the cards in force, and the four craft
  references; the cinematographer and the reviewer get the references,
  the anchor and the cards too. The cards come whole — id, kind, names,
  text and expressions — listed in the packet and as the hashed input
  `video-prompt/cards.json`, with where each came from (D-68).
- The mode's packet section says where it reads the general rewrite
  task differently (D-68): a voiceover is null where nothing is
  narrated, and a piece may be silent or have dialogue only; on-screen
  text spoken in dialogue counts as spoken; the rule for narration that
  flows applies to every spoken line. The cinematographer times the
  cues of a scene without narration with `at`. The reviewer reads
  fluency over what is spoken, in time order, and in a piece with no
  spoken words gives each transition its verdict on picture and sound.
  Under a shot book, the writer still writes `piece` once
  (`art_direction` only adds to the anchors, `sound` is the piece's
  plan); each scene's look, colour and sound section, the seams and the
  frames stay the cinematographer's. The host checks the writer's script in
  the mode (below); the cinematographer must hand back `piece`, every
  scene's `beats` and `dialogue` unchanged, as it does the copy; the
  reviewer adds a `video_prompt` section to the alignment. Outside the
  mode, and on a script without `piece`, neither applies (D-69): a
  cinematographer may leave beats and dialogue out, and an alignment's
  `video_prompt` key is ignored, null or not, as before 0.23.0.

### The layer slots: an anchor in the brand layer, cards in the series layer

```json
"video_prompt": {
  "art_direction": "<the look every piece of this brand shares, written once by a person>",
  "negatives": ["<a thing no piece ever shows>"],
  "cards": [
    {
      "id": "<short id, never reused>",
      "kind": "<a free word: character, prop, place>",
      "names": "<who or what it locks>",
      "text": "<how it looks and moves, written once>",
      "expressions": [{ "name": "<a free word: deadpan, wide-eyed>", "text": "<how the face reads>" }]
    }
  ]
}
```

- A top-level key of any rules layer. The anchor belongs in
  `story-rules/layers/brand/<id>.json`, the cards in
  `story-rules/layers/series/<id>.json`; bungo resolves both over every
  layer of the story like any setting: the latest layer's
  `art_direction` wins, cards are a union by id in layer order, and a
  later layer's card with the same id replaces the earlier one.
- They are a person's settings (rules 10 and 19): bungo ships no anchor,
  no card and no example look. `kind` and an expression's `name` are
  free words; bungo has no card kinds and no expression list.
- `negatives` are standing negatives (D-71): joined over the layers in
  layer order, each text once, and placed first in the prompt's
  negatives section, before the piece's own, each with the layer it
  came from. The writer is told them and never repeats them; with them,
  `piece.negatives` may be empty (D-72).
- They are slots only. Nothing outside the mode reads them; the shot
  book's lock cards stay as they are.
- The mode's script type may set `max_chars` (D-71), a whole number: a
  prompt longer than it is a warning, never a refusal. It is not part of
  the pairing's digest: it is a length to stay under, told to the writer
  from 0.24.0 on (D-84), and changes no field a script has.

### The script: a whole-piece section, beats, dialogue and a lock

Both script versions (`bungo-script/v1` and `v2`) may carry:

```json
{
  "piece": {
    "total_seconds": 15,
    "art_direction": "<what this piece adds to the anchor, once for the whole piece>",
    "cards": ["<id of a card from the layers that appears>"],
    "extra_cards": [
      { "id": "...", "kind": "...", "names": "...", "text": "...", "expressions": [] }
    ],
    "performance": "<the acting register and timing of the whole piece>",
    "sound": "<the sound of the whole piece: ambience, music, what is never heard>",
    "negatives": ["<a concrete thing that appears nowhere in the piece>"],
    "dialogue_lock": {
      "no_narration": true,
      "lines": [{ "speaker": "<who>", "line": "<the exact words>", "at_seconds": 11 }]
    },
    "punchline": {
      "seconds": [12, 15],
      "setup": "...",
      "escalation": "... or null",
      "silence": "... or null",
      "beat": "...",
      "reaction": "...",
      "callback": "... or null"
    }
  },
  "scenes": [
    {
      "id": "scene-1",
      "picture": "...",
      "voiceover": "<optional: absent, null or empty when nothing is narrated>",
      "timing_seconds": 6,
      "on_screen": null,
      "beats": [
        {
          "seconds": [0, 2],
          "action": "...",
          "camera": "...",
          "performance": "...",
          "sound": "..."
        },
        { "duration": 4, "action": "..." }
      ],
      "dialogue": [{ "speaker": "<who>", "line": "<exactly as locked>", "at_seconds": 5 }]
    }
  ]
}
```

- `voiceover` is optional on every scene, in every script, in and out of
  the mode. A script that has one reads exactly as before.
- A beat has `seconds` (a range from the scene's start) or `duration`,
  never both, lasting at least 0.00001 s (`MIN_BEAT_SECONDS`, ten times
  the tolerance of the beats' sum, so the tolerance never leaves a beat
  with no length, D-75; a beat a billionth of a second short of it, as
  `7 - 6.99999` computes, is not refused, D-76), and `action`; `camera`, `performance` and `sound` are
  optional text. A beat with a `camera` may say how long its move runs
  with `camera_through` (D-71): the index of a later beat of the scene,
  counting the scene's beats from 0 (D-72),
  or `"end"`; anything else is a named problem in the mode, and is left
  out when read back. Beat and dialogue seconds count from the scene's start;
  lock and punchline seconds from the piece's start.
- `piece` is optional outside the mode. It is where global settings go,
  so a writer never puts them into scene 1. Only a script with a
  readable `piece` takes part in the new fields (D-71): without it, a
  scene's `beats` and `dialogue` are held exactly as filed, as 0.22.1
  passed them through, and never read — not in the script's text, the
  fact check, the printed script or the accepted copy — so a line a
  cinematographer adds to an ordinary script never becomes copy. A
  scene sound or a camera colour such a script carries is kept as filed
  when 0.22.1 kept it (a sound with an empty `music`, a null colour),
  apart from the stricter values rendering reads (D-72).
- With a readable `piece`, a scene's dialogue is copy (D-72): the
  rewrite's fact, voice-marker and continuity checks read the script as
  the host holds it, so a number or a marker spoken only in dialogue is
  seen. There a scene reads as its picture, its narration and lines in
  the order they are spoken, then its on-screen text (D-80), so a quote
  follows the lock, as the prompt does; the next rewrite's base text is
  read the same way. A script without `piece` reads as before.
- Null is absent, for `piece` and every field in it, for `beats` and
  `dialogue`, for a line's `at_seconds` (D-68), and for a card's `kind`
  and `expressions`, in a script and in a layer (D-69).
- A card has only `id`, `kind`, `names`, `text` and `expressions`, and an
  expression only `name` and `text`; any other key is refused, in a
  layer and in `extra_cards`, so nothing is dropped silently (D-68).

### What the host checks

In the mode, and outside it only on a script that carries `piece`, for
the fields present (D-68; so a script of a style outside the mode, with
no `piece`, is never refused for them):

- A scene with beats has a numeric `timing_seconds` (a number, or a
  number written as text, optionally followed by `s`). Its beats run
  from 0 without gap or overlap — a `seconds` beat starts where the beat
  before it ends — and end at the scene's seconds. A miss names both
  numbers.
- With `piece.total_seconds`, every scene's seconds are numeric and the
  scenes add up to it. With a punchline, or a lock line with
  `at_seconds`, every scene's seconds are numeric too (D-70): the
  window they are checked in is counted from them. So are the seconds
  of a scene with a dialogue line that gives its own `at_seconds` (D-71).
- In the mode a scene id is used once (D-70): every part of the prompt
  names its scene, and a seam's sound is placed at its scene's start.
  Outside the mode scene ids are not checked for this, as before.
- A dialogue entry has a speaker and a line; its `at_seconds` lies
  inside its scene: from 0, before the scene's seconds (a line at the
  last second is the next scene's).
- A scene's `sound`, when present, has a bed and cues each with a sound,
  what it serves and `at` or `on`; a camera's `colour`, when present,
  has `dominant`, `accent`, `rest` and departures (D-68). A shape the
  host cannot read is a named problem, never a crash.
- In the mode, without a shot book, a scene's cues are checked as a shot
  book's are (D-52, D-69): `at` lies inside the scene, and `on` quotes
  words the scene speaks, in its voiceover or a dialogue line; in a
  scene where nothing is spoken a cue is timed with `at`. Under a shot
  book the cinematography check does it, as D-52 has it: there `on`
  quotes the scene's voiceover only, so a cue on a dialogue line, or in
  a scene without narration, is timed with `at` (D-70).
- With `piece.dialogue_lock`, one resolution places every spoken thing
  and checks it (D-68): a dialogue entry speaks a lock line with the
  same speaker and the same words (whitespace normalised, and nothing
  else); with `no_narration: false`, a scene's voiceover speaks a lock
  line with the same words. A lock line's `at_seconds` always lies in
  the span of the scene that speaks it — for narration too — and, when
  the entry gives its own second, in that same second (D-69). An entry
  with its own second speaks the lock line at exactly that second, else
  the nearest in that second (the least distance found first, then the
  lines within the tolerance of it told apart as below, D-72), else one
  with no second; entries with a
  second are resolved before those without, so a quick repeated line
  locked at 8 and 8.5 seconds is spoken at 8 and 8.5, and of those
  without, dialogue, which names its speaker, before narration, which
  fits any speaker's line, so the result never depends on the order of
  the lock's lines (D-70). Lock lines that fit equally well — two at the
  same distance from a line's own second, or several with no second —
  are told apart by their second (the earlier first), then the speaker,
  then the words, never by their place in the lock (D-71). Each lock line is
  spoken once. A spoken thing with no second of its own that fits lock
  lines at different seconds is ambiguous and refused, naming the
  seconds: it gives its own `at_seconds`. With `no_narration: true` no
  scene narrates. A lock
  line nobody speaks is a warning of the assembly, not a refusal. The
  prompt places each line where this resolution put it: its own
  second, else its lock line's, else its scene.
- `piece.punchline.seconds` lies inside the piece.
- Cards have an id, names and text, and ids are used once.

In the mode, also: `piece` with `total_seconds`, `art_direction`,
`sound`, at least one negative and a punchline; every scene with
numeric seconds and at least one beat; at least one beat with
`performance` (the writer's packet says so, D-77); and, where no cinematographer designs the camera, a
camera on each scene (its `camera` section or a beat's `camera`). The
writer's candidate is rejected with these problems like any shape
problem, and running `bungo rewrite` again asks for another attempt.
Every id in `piece.cards` must be a card of the layers, and an
`extra_cards` id must not be one.

A cinematographer's file that is not a JSON object is rejected with its
problems, like any shape problem (D-68).

Read back — a filed script, for a reaction, a later rewrite, an
acceptance or the prompt — the fields are checked only in the mode
(`bungo video-prompt`). Otherwise, on a script with a readable `piece`,
beats, dialogue, a scene sound or a colour that do not read are left out
of the script as the host holds it, as a camera that does not read always
was (D-68); a `piece` that does not read is left out. On a script without
`piece`, beats and dialogue are held as filed and never read (D-71), and
a scene sound or a null colour 0.22.1 kept is kept (D-72). A script
filed before these fields never becomes `evidence_changed`.

In the mode, a camera that says only "none", "n/a" or the like, on a
beat or in a camera section's shot size and move, is no camera (D-72):
it never meets the need for one, so a scene must name a shot or a move.

None of this is a threshold of bungo's own (rule 13): seconds that add
up and lines that match are lookups, the way a quoted span is.

### The shared knowledge ships as references

Four references ship inside bungo and print with
`bungo --skill --ref <name>`: `camera-moves` (a vocabulary of camera
moves and angles, each with its meaning and when to use it),
`performance` (animation timing and character expression),
`punchline` (how a gag is built and lands in the last seconds) and
`negatives` (generic negatives for single-shot video models). They are
craft vocabulary the field shares, written for bungo, in its own words.
In the mode, the host copies all four into the packets of the writer,
the cinematographer and the reviewer as inputs (`craft/<name>.md`), and
the packet says to use the words by name.

Why references and not a project skill: bungo ships no skills on the
axes (rule 19), and the vocabulary is not a project's taste. What a
project wants of a gag, a face or a move — its taste — stays in its
principle skills, composed by layer, and the packet says those decide
where the two differ. The alternative, a skill root bundled with bungo
that projects register and lock like their own, was not taken: it would
change the lock's digests on every bungo upgrade.

### `bungo video-prompt` assembles, checks and records

```text
bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label "<text>"] [--dry-run]
```

- It reads the rewrite's script from the host's own evidence (the
  latest finished rewrite when `--rewrite` is not given), the anchor and
  cards in force for the story, and the label (`--label`, else the
  style's `video_prompt.label`).
- It checks the script in the mode and the card ids. Any problem exits 1
  (`video_prompt_invalid`), lists every problem, and records nothing.
  The message gives a command that runs (D-68): `bungo rewrite --story
  <id> --style <style>` from the copy in force, in the rewrite's style
  when that turns the mode on, else after setting
  `script_types.<style>.video_prompt`; and, to start from the rewrite
  instead, the reaction `--from-rewrite` needs first
  (`bungo feel --story <id> --rewrite <id>`).
- A value option given no value is refused before anything is read
  (D-68): `--label --dry-run` never takes `--dry-run` as the label. A
  value that starts with `--` is given with `=`. An empty or blank
  `--story`, `--rewrite` or `--label` (`--rewrite=`, an empty shell
  variable) is refused the same way, exit 2, and so is a value of
  several lines (D-69): an empty `--rewrite` never picks the latest
  rewrite in silence.
- The recovery command quotes a style or story of several words
  (D-69), so it runs as printed: a shell reads each word back as it is
  (in double quotes, or in single quotes when it holds `$`, a backquote,
  a backslash, `!` or `"`), and a value that starts with a dash is
  given as `--style=<value>` (D-70). The workflow's commands quote the
  same way.
- It reads the rewrite's alignment (D-71): when the reviewer's camera,
  video prompt, frames or sound check is not "yes", it prints a warning
  with that check's breaks and says how to get a rewrite that mends
  them (the person's words with `bungo feel`, then `bungo rewrite ...
  --from-rewrite`, then `bungo video-prompt` again). In the mode the
  rewrite's record keeps every valid check the reviewer hands in, also
  a camera check without a cinematographer and a sound or frames check
  without a shot book (D-72), so none is lost before this. `review` (`fit`,
  the worst of those checks, and `checks`, each that did not pass) is in
  `--json` and on the record. The prompt is still assembled and
  recorded: nothing is blocked.
- Otherwise it builds eight sections, in exactly this order: art
  direction, character and prop cards, beats second by second, camera,
  performance timing, sound and dialogue, negatives, punchline. Every
  part is text from a field, with where it came from (a layer, the
  script's `piece`, a scene, a beat), the way the frame sheet's parts
  are. Seconds are counted from the piece's start. bungo writes no
  sentence of the prompt's content; its own words are the section
  titles, the field labels of the punchline, "No narration." under
  `no_narration` (first), the sentence a dialogue lock implies ("Only
  these lines are spoken, word for word") with the spoken lines nested
  under it, "No spoken words." when nothing is spoken, a handover's
  scenes and second for a seam's sound, and "None." for a section the
  piece leaves empty, so the eight stay in place. The title says one
  video in one generation request; under it one fixed sentence gives the
  number of shots and the length, says the shots are generated together
  and joined by the camera section's cuts and transitions, not one
  continuous take (with one shot: one continuous take, with no cut; when
  a handover between two shots names a continuous take or a oner, that
  some handovers carry the take on, D-74; a name the handover's own
  clause denies or ends, "not a continuous take", "the cut that ends the
  oner", does not count, and a kind is read with `-` and `_` as spaces,
  D-75; the denying word, "not", "never", "no", "no longer", "instead
  of" or "rather than", or the ending word, "ends" or "breaks", counts
  only right before the name, with only "a", "an", "the" or "one"
  between, and an ending word never denies "no cut" or "without a cut":
  "not a cut but one continuous take" and "the push ends on her hand
  with no cut" name one, "no continuous take" does not, D-76; a word
  that sizes the take, "single", "long", "true" or "real", may stand
  between too, and after a denying word also "in": "not in one take",
  "never a long continuous take" and "ends the long oner" deny it, D-77,
  while "the push ends in one continuous take" names one, D-78), and
  that every second counts from the start of the piece (D-71, D-73).
- The camera section reads as a video model reads a shot (D-71): each
  scene's camera section over the scene's seconds as plain sentences —
  framing and move with what it follows, the lens, the focus, the
  light, the effect, the colour, and the handovers — leaving out every
  field that says nothing (empty, "none", "n/a"); then each beat's move
  over the seconds it runs, through a later beat or to the scene's end
  with `camera_through`; then each seam as its kind, at its second, with
  the state and what it carries. No field name, no scene id, no "vfx
  none". A beat's camera or a seam's clause that says nothing is left
  out the same way, and a seam with nothing left is not shown (D-72).
- Every word but the joining words is the field's own (D-72): "shot",
  "lens" or "focus" is added only after a known bare term (a shot size
  such as `wide` or `medium`; a focal length such as `35mm`, or a lens
  such as `telephoto`; a focus such as `deep` or `shallow`), and "starts
  with a" or "ends with a" only before a known handover (`hard cut`,
  `whip pan`, `dissolve`, ...). Any other text — a clause such as "cuts
  on the click", a phrase such as "on the cup", words in another
  language — is printed as written. A text that ends in a stop in any
  script (`.`, `!`, `?`, `。`, `！`, `？`), also before a closing quote
  or bracket, gets no second stop.
- Two moves over the same seconds — a beat's move starting while an
  earlier beat's `camera_through` still runs — are a warning (D-72),
  never a refusal.
- The motivation is printed with the move, so the writer and the
  cinematographer are told it names a visible thing the move follows or
  reveals, never a feeling (D-72).
- A punchline that ends before the piece does is a warning (D-71), as a
  lock line nobody speaks is.
- It prints the prompt's length in characters (D-71), `characters` in
  `--json` and on the record, and a warning past the style's
  `max_chars`.
- The sound section holds the piece's sound, a v2 script's bed and
  music, each scene's sound and beat sounds, and every seam's non-null
  `sound` at its handover's second (D-52 puts a sound that crosses a
  handover on the seam), from `seams[<n>].sound` (D-68).
- Every ` (screen-only)` marker in a scene's on-screen text is left
  out, however many texts the field has (D-68, D-69): it is the
  writer's mark for the reviewer, never text to draw.
- A text of several lines (an anchor, a card) stays inside its bullet:
  every continuation line is indented, so a line starting `## ` stays
  inside the list item and never starts a section of its own (D-68). A
  line ends at a line feed, a carriage return and line feed, or a lone
  carriage return (D-78). Indented inside a list item, `## ` is still a
  heading in Markdown, so no line of a field's text is left able to make
  one (D-79): a heading marker at the line's start, also after the
  markers of a quote or a list, and a setext underline (`===`, `---`)
  are escaped with a backslash. An HTML heading tag's `<` is written as
  `&lt;` (D-80), in every field and in the label: a backslash is no
  escape inside a raw HTML block (`<div><h2>…</h2></div>`), and a bare
  `<h2` at a line's end, its attributes on the next line, is a tag too.
  Other text, "Shot #2" or "C# and F#", is left as written. A test parses the prompt with the
  formatter's bundled Markdown parser and finds the title and the eight
  section headings only.
- It writes `video-prompt.md` (the prompt; from D-84 its draft) and
  `video-prompt.json` (`bungo-video-prompt/v1`: the sections and their
  parts, the label, the total, and digests of the script, the anchor and
  each card) under
  `story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/`,
  and appends a `video-prompt` record: the rewrite, the style, the label,
  the total, the cards, the digests of both files and of the script.
  The prompt is printed, then the record lines; `--json` carries the
  record, the prompt object, the Markdown and the warnings.
- `--dry-run` checks and prints and writes nothing.
- A run's shell cannot record (as for production records). It calls no
  model and no video API.

### What a video model needs, beyond the eight sections (D-73)

Three readings of assembled prompts by video models, and one end-to-end
test, found the same gaps. Each is a field, a warning or an
instruction; none is a new refusal outside the mode's shape checks.

- Feasibility. `bungo video-prompt` warns, at a quick pace
  (`SPEECH_PACE`: 5 characters a second for a language written without
  spaces, 3 words a second otherwise; natural speech is 4 to 5
  characters, or 2.5 to 3 words), of: a line placed at a second (its
  own or its lock line's) that needs more than the time to the scene's
  next later start or its end, lines that start at the same second
  sharing that time (D-74; seconds within the checks' tolerance of each
  other are one start, D-75); a line with no second that is longer than
  its whole scene (D-74); the lines of a scene that together need more
  than the scene, when no line alone was warned of (D-74); and a beat
  under a second (`CROWDED_BEAT_SECONDS`) that carries three of an
  action, a camera move (its own, or one an earlier beat's
  `camera_through` runs on through it; a camera that only says it stays
  still, "locked off", "static", is no move, D-75, unless it also names
  a move, "truck", "rises", "sinks" and "leading" among them, D-76;
  those count only as a move: "truck" with a direction ("truck left")
  or as "trucks" and "trucking", "rises", "rising", "sinks" and
  "sinking", each only where a move is said, at the start of a clause
  (an "-ly" word allowed: "slowly rising over the counter") or after
  "then", "camera", "it", "we" or "lens", never "the delivery truck in
  the rain", "two delivery trucks" or "steam rises", D-77, D-78;
  "leading", never "leading lines", D-77), a
  performance and
  the start of a spoken line (D-74). These are estimates; they are warnings, in
  `feasibility` (text, `--json`, the record). The reviewer's checklist
  has the same.
- Continuity. `piece.continuity` (optional: `space`, the layout and
  screen direction; `light`, where it falls from on the set; `hands`,
  which hand holds what) is printed in the art direction as kept across
  every cut. A scene's `state` (optional: `start`, `end`) is printed
  around its beats. Only their shape is checked (text, or null as
  absent; no other key). The writer fills them; the cinematographer may
  make a state more exact; the reviewer checks that a prop never comes
  back reset and a hand never changes what it holds without a beat.
- Negatives with an exception. A `piece.negatives` entry is text or
  `{ text, except }`, printed as "<text>, except <when>". The writer is
  told a negative never forbids what a beat needs; the reviewer checks
  it. Standing negatives in the layers stay plain text. An exception
  that says nothing ("none", "n/a", "except none") is none, and the
  negative is printed plain (D-74).
- Printed seconds (D-74). Seconds print with six decimals at most,
  unless that would make two different seconds of the piece one (a line
  placed a ten-millionth of a second after a beat's edge, or two sound
  cues, D-78): then with as
  many more as keep them apart, the same for the whole prompt, the
  title and the header sentence included (D-79), so no line prints
  outside its scene. A beat is never shorter than
  0.00001 s (D-75), so a beat always prints with a length. A beat runs
  from where the beat before it ends to its own end — a range's declared
  end, or a duration after the beat before — in the check and in the
  prompt alike, so range edges the check takes as equal never add up to
  a beat with no length; its length is the shorter of its own range and
  that span (D-76). The punchline starts before the piece's end, beyond
  the checks' tolerance; its end, when it passes the piece's within the
  tolerance, prints as the piece's end, and its seconds are among those
  printed apart (D-76).
- One spoken order (D-81). The prompt's spoken lines, the rewrite's
  printed script, its not-yet-aligned printout, `feel --rewrite`, the
  accepted copy and the text the quote checks read all take a scene's
  narration and lines in one order, from one helper (`spokenOrder`): by
  scene, then by the second within the scene (a line's own
  `at_seconds`, else its lock line's second less the scene's start;
  where an earlier scene's timing is words, so the start is unknown, the
  lock's second; else the scene's start), and at one second as written,
  the narration first. Two seconds within 1e-12 of each other are one,
  as the printed precision takes them (`asOneSecond`), a run of such
  seconds one second, so seconds that differ only by arithmetic never
  order as two. The lock's lines are told apart by second the same way.
  The checks' own tolerance (1e-6) still decides whether a line fits
  its lock line or its scene, and which lines start together.
- Camera-text length. bungo reports the longest camera text — any line
  of the camera section: a scene's camera, a beat's camera or a seam's
  handover, without the seconds printed before it — with where it is
  (`camera_longest`). An optional `max_camera_chars` in the style's
  `video_prompt` is a warning past it; without it the cinematographer is
  told about 120 characters (`CAMERA_TEXT_GUIDE`), never checked.
- Camera rounds. An optional `camera_rounds` (0 to 3, 0 when left out)
  in the style's `video_prompt`: in the mode with a cinematographer,
  when the reviewer's camera check is not "yes", the cinematographer
  runs again with the check (input `camera-review`) and its previous
  script (`previous/cinematography/`), then the reviewer checks again,
  up to that many times. The rewrite's record has `camera_rounds`: each
  round's check, and the runs it replaced with their evidence; the
  rewrite's own runs are the last round's. A round that does not finish
  leaves the rewrite as the reviewer checked it before, with the round's
  `failed` reason. With 0, the flow is as before.
- What a round may change (D-74). The round's packet asks the
  cinematographer for what the host takes from it — each scene's camera
  section and state, and under a shot book the scene's sound, the seams
  and the frames — and says the beats are the writer's, their camera
  and `camera_through` included: a break about a beat's move is mended
  in the scene's camera section. The ownership rule is unchanged.
- Which script a rewrite holds (D-74). A rewrite with camera rounds has
  several cinematography runs. Every reader — `bungo video-prompt`,
  `accept --rewrite` and its digest, `feel --rewrite`, `--from-rewrite`,
  a series' previous episode — takes the cinematography run named in the
  record's `runs`, else its rewrite run; never the first or the last by
  time, since the last may be a pass whose review failed. When the
  record names runs, only those are read, and one that is no longer on
  record makes the script unreadable (`evidence_missing`, D-75), never
  replaced by the writer's script or a replaced camera. A record that
  names none of its runs reads as before. Rewrites filed with rounds
  before this fix already name the kept run in `runs`. The script and
  every file handed on from it (a `--from-rewrite`'s previous rewrite, a
  series' previous episode) come from the one copy that matched the
  run's digest: the filed evidence, else the host's frozen copy (D-77).
- A round that does not finish (D-74): a rejected pass, a wait that runs
  out (`still_working`), a start whose delivery is uncertain and a lost
  connection to hc all end the round. bungo ends every cinematography or
  align run of the rewrite the round left in flight (its terminal ended,
  the run marked failed with the reason), records a plain reason in
  `failed` (never the step's advice to run the command again, which
  would start a new rewrite), keeps the last reviewed pair and files the
  rewrite.
- Ending what a round started (D-75). Every run the round started that
  is still in flight is ended: by its terminal, or, when its start was
  uncertain and no terminal is on record, by the terminal hc lists for
  its start labels. When the connection dropped (a lost connection or
  an uncertain start), bungo opens a new one for this, since a closed
  client answers nothing. A start that failed gives its own reason in
  `failed`. A terminal that could not be ended or looked up, or that a
  failed start left running, is named in the round's `still_running`
  (and printed) with how to end it. So is one bungo could not end after
  its run was rejected, stopped without a result or refused by hc after
  its terminal started: the run keeps it as `left_running` (D-76). A held
  run is left as it was, so the default flow is unchanged.
- `max_chars`, `max_camera_chars` and `camera_rounds` are never part of
  the pairing's digest.

### The workflow stage

`video-prompt` is a stage bungo observes (D-63): a `video-prompt` record
of a piece. It comes after `frame-sheet` and before `rewrite-accepted`,
since it depends only on a rewrite. For the piece in hand it counts only
when it names the current rewrite; its command is
`bungo video-prompt --story <id> --rewrite <current rewrite>`, and with
no rewrite on the live chain it has none (`missing: rewrite`), as for a
handoff. Additive: a record derived before 0.23.0 reads as it did.

A person may have added a step of their own named `video-prompt` before
0.23.0, when it was no kind of bungo's. From 0.23.0 every edit records
its stage's kind (D-68 for an add, D-69 for every edit), so an edit
without one was recorded before. In such an edit, a stage or anchor
named `video-prompt` names the person's step, which reads as
`video-prompt (outside bungo)`: a step outside bungo, with their edit
and words, on every derive (D-68, D-69). When the pieces also have
bungo's own `video-prompt` records, both are in the process: bungo's
derived stage, with its command and no edit of the person's, and their
step beside it. next names their step in their words and never gives it
bungo's command; a new edit names it by its id. A record stored before
0.23.0 is read that way as soon as it is loaded, before `show`, `next`
or `edit` use it (D-70): an edit made before the next derive names the
person's step by the same id, and is never checked against the stored
`video-prompt` and then applied to bungo's stage.

## The two parts and the target (D-82 to D-99)

### The request

The owner found the prompt of 0.23.0 good and too repetitive, with text
for people in what the model is given, and asked for two parts. Research
into the official prompt guides of current video models (2026-12-16)
found that every guide asks for what is seen and heard, that a piece of
several shots is written as one list of shots in playing order with
everything about a shot in its block, and that none asks for the same
timetable once each for beats, camera, performance and sound. In a
0.23.0 sample those four sections held 138 time ranges. The owner then
named Kling 4.5 as the target.

### What goes where

| Content                                  | Model prompt                  | Alignment sheet                                                                                   |
| ---------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- |
| Length and shots                         | The first sentence            | The title and the sentence of D-73 in full, each shot's seconds and scene id, the duration to set |
| `For: <label>`                           | Never                         | Yes                                                                                               |
| Art direction, cards, continuity         | Yes, in [Overall Settings]    | No                                                                                                |
| The piece's performance                  | Yes, in [Overall Settings]    | No                                                                                                |
| Beats, camera, performance, sound, lines | Yes, one paragraph a shot     | No                                                                                                |
| The piece's sound, the lock's sentence   | Yes, in [Audio]               | No                                                                                                |
| Negatives                                | Yes, the last line, each once | No                                                                                                |
| Punchline                                | Never                         | Yes                                                                                               |
| Reasons (`serves`, a colour's `why`)     | Never                         | Yes                                                                                               |
| A camera's `motivation`                  | Never, from 0.24.1 (D-95)     | Where a camera text is quoted, as before                                                          |
| Warnings                                 | Never                         | Yes                                                                                               |
| What goes against the target's format    | As the field has it           | Never: for the agent alone (D-95)                                                                 |

### The format of the model prompt, from 0.24.1 (D-95)

0.24.0 wrote the draft as a Markdown form: English headings, a bullet a
field, English labels ("Camera:", "Performance:"), a second on every beat.
Kling's own prompt guide, and the examples its maker publishes, are written
as three plain blocks of running prose. D-95 makes the model prompt that
template. The alignment sheet, the record's eight sections and every check
on the script's meaning stay as they were.

```text
[Overall Settings]
42 秒，16:9，8 個鏡頭，鏡頭之間硬切。<look>。<colour and light>。<camera's tone>。<performance's tone>。
角色：<name>，<card>。<name>，<card>。道具：<name>，<card>。
全片一致：<direction>。<light>。<hands>。

[Sequence of Events]
0–5 s：<cut>，<framing>。<how it starts>。<one action, with its performance, sounds and lines>。4 s，<who>說："<a line>"<how it ends>。
5–10 s：…5–7 s，<an action>。7–8.5 s，<the next>。7–10 s，鏡頭<a move that this action starts>。8.5–10 s，<the last>。…

[Audio]
<music, ambience and effects of the whole piece>。沒有旁白，只說上面引號裡的台詞。

不要字幕。<不要背景音樂。>不要<a risk of this piece>。不要<the next>。
```

**[Overall Settings].** The first sentence is the length, the frame (16:9
unless the look names 9:16 or 1:1), the number of shots and how they are
joined: the one kind of cut when all are alike, "鏡頭之間怎麼接寫在每一段開頭"
when they are not, "1 個鏡頭，一鏡到底，中間不剪接" for one shot. Then the
person's anchor word for word, what the piece adds, the lens, focus, light
and colour every shot shares, and `piece.performance`: a tone that holds
from the first second to the last is a setting, and no shot repeats it. The
cards are a sentence each, by kind. A card's expressions are not sent as a
list; a name of one in a field is written as what its text says the face does
("Expressions", below). The space, the light and the hands follow 全片一致：.

**[Sequence of Events].** One line a shot, opened by its whole seconds,
from 0 to the end with no gap. A scene's `timing_seconds` is therefore a
whole number in the mode, and the host refuses any other with the numbers to
use. Inside a line everything has one order: the cut, the framing with the
move, the lens and the focus, what the frame holds and how it starts, then
each beat's action, performance, sounds and lines, then how it ends. A cut is
said once, by the shot it opens, as that shot and the seam say it, seen from
the side it cuts to: "剪到下一鏡" at the head of a shot points the wrong way.
What the shot before says of its way out is used only where this one gives
none, or only the same kind of cut; otherwise it is in `model.not_sent`, with
a note (D-98).
Every beat of a shot that has more than one opens with its own seconds, from
the piece's start, whole or not (`12–14 s，`, `9–10.5 s，`; D-99 for those
with a decimal, D-101 for all). One beat that runs its whole shot opens with
none: the line has just said them. A spoken line opens with the second it is
said at (`4 s，婆婆說："慢慢來。"`), once for all that is heard at that second
in its beat; a cue opens with its second where that is not the start of its
beat, and a beat's own sound has none. The seconds that open the line stay
whole. The beat a scene marks `keyframe: true`, at most one, on a whole
second and not the shot's first, is printed as 「第 N 秒」 in place of its
seconds. A line is `說話者說："…"`, word for word, after the action of
the beat it starts in; a cue on quoted words follows the line that says
them, found as the check finds it (under a shot book only narration is
quoted; words said at two seconds name neither, and the cue stays with the
shot). What has no second of its own says 這一段裡.

A camera move is named once in a shot. When the scene's camera and a later
beat name the same one, it is told at that beat, which knows when, in the
longer of the two tellings (D-96); one that the first beat names too starts
with the shot. Of two beats the longer one stays at its own place. A clause
goes only when every move it names is told by another: one that also names a
move told nowhere else ("推近再上搖") stays whole, the move is then named
twice, and the agent is told (D-97). A move that is denied ("不推近") is none.
What goes is in `model.not_sent`, with a note to the agent that
says where the move is told now, whether a moment was lost, and that a second
move of the same kind needs a shot or a word of its own. A camera held still
has no moment and stays the shot's. The camera's motivation is not
sent: it is a reason, and reasons are the person's.

A beat's move says the seconds it runs, from the start of its beat to the
end of the last beat it runs through (`camera_through`): `14–17 s，鏡頭升高：
…` for a move that starts on the beat of 14–15 s and runs to the end of the
shot (D-101). A move that runs its whole shot says none, and neither does a
camera held still. Where it stands follows from when it starts. The first
beat's move opens the shot, with the framing. A later beat's move stands
right after that beat's action and before its performance and sound: the
action starts it (a hand presses the button, then the camera rises), and a
move told ahead of it is read as coming first. Only where the action tells
the time by the move ("推近後，他轉身") does the move stand before it, and
the action then has no seconds of its own. A move never stands before a beat
that starts earlier than it.

One move has one name, whatever the field calls it: 推近, "push in" and
"dolly in"; 拉遠, "pull back" and "zoom out"; 升高, 上升 and "crane up"; 下降
and "crane down"; the pans, the tilts, the truck, the tracking shot and the
orbit likewise, also inside a longer text ("拍鈕起 crane up 隨吊籃上升").
Before D-101 only the Chinese names were read and the rise and the descent
were no moves at all, so a shot whose camera said "crane down" and whose
beat said "下降" told the descent twice.

A move that only tells the time in another field ("右搖後巷子往深處收", "焦點隨
上搖移到臉") is written without it (D-98). After the move it is 之後 or 這時; a
camera field that says it ahead of the move goes right behind the move, with
all its words. Only the last move told can be meant so, and 這時 needs it to be
the only one; anything else stays as written. The finished shot is then
counted, and a move still named twice is told to the agent.

**[Audio].** The sound that holds for the whole piece, and one sentence on
what is spoken: 沒有旁白，只說上面引號裡的台詞。 without narration,
只說上面引號裡的旁白和台詞，沒有其他說話聲。 with it. How the narrator sounds
stands before it, also when the script says it in the look, the performance or
a card; the person's anchor stays whole. A speaker with no voice is told to the
agent (D-98). Music that enters at a beat is that beat's sound.

**The tone.** The writer is told that comedy and satire state in
`piece.performance` how straight the piece is played. A punchline without such
a word there makes a note; a word in the look does not count (D-98).

**The last line.** No heading and no lead: 不要字幕。 always, 不要背景音樂。
when the piece says it has none, and then every negative of the layers and
the piece, the layers' first, each a sentence and each once (D-99; D-95 sent
three and told the agent of the rest). Two in the same words are one, a 不要
of their own aside: the first, or the one with an exception, and the other is
in `model.left_out`; two with different exceptions both stay. What a quote
holds counts as written (D-94). A list that opens with subtitles
("字幕、片名、浮水印") goes on without them, because the line has just said so,
unless the ban on subtitles has an exception of its own. A word that joins
the rest to them after a mark goes with them ("字幕，或任何文字" is sent as
不要任何文字。, D-100). Nothing is left out
for its number. A line over 400 characters (`NEGATIVES_GUIDE`, a guide and no
limit) is a note to the agent with its length; the final pass may cut any of
the piece's own, never a standing one. With a drawn or animated look the agent
is told when no negative is against a realistic texture, because the guide
asks for that one by name; a look that denies the word ("不是動畫") is not
drawn, and one that calls itself filmed or lifelike is asked for no such
negative (D-96). A ban on narration and nothing else is the audio's sentence
already; one that says more ("旁白，或台詞以外的說話聲") is sent.

That the piece has no music is read clause by clause (D-96): "全片沒有配樂，
只有環境音。" says it. Beside a clause that sets a time, or after a colon
("切斷以後：沒有配樂"), it may hold for a part, so the line stays without the
ban and the agent is asked. So does every clause with a word for music and
any word that may deny it, and a piece where only one shot says it has none:
what is not a plain "no music" is asked about, never passed over (D-97). A
music field that is a "no" and nothing else ("無") is no music, and is written
沒有配樂. A ban beside music described in any sound field
stays, because no word tells a radio in the scene from a score; the agent is
given the fields. Only a music field (`sound.music`) that gives music sets a
ban aside.

**Expressions.** A card's own text is read for its names too. A name in
quotes is the card's where its clause speaks of a face, or in a performance
or a state; where the clause speaks of writing (a poster, a sign) it stays as
what is seen, and where it speaks of both ("臉上寫著「決意」") it stays and the
agent is told (D-97). Unquoted names are looked for in a performance, a state and a
card only, and one of a single character only where it stands alone, so "好笑"
is never the expression "笑" (D-96). In a performance or a state, an unquoted
name of two or more characters that ends its clause is the card's (D-99)
where the words before it in that clause say whose face it is (D-100):
"阿傑當機，捧著肉包的手停在胸口。" and "婆婆理所當然，只有手腕在動。" say what the
card says the face does. Those words are none; only 是, 還是, 也 or another
such word (都, 又, 仍然); or words that end in the name of a card that has
expressions, in a pronoun for a person (他, 她, 兩人) or in a word for the
face (眉眼, 臉), with or without such a word after it ("婆婆還是理所當然，").
是 at the head of such a clause goes with the name ("側臉對著鏡頭，是決意。").
A face joins the words around it (D-101). A word for the whole face (眉眼, 表情,
臉上, 臉) that would stand right before a face told part by part goes, with
its 是 and a 的 before it: "眉眼是決意" is written "眉頭壓低，眼睛盯著前方不眨，
下巴往前收緊", never "眉眼是眉頭壓低…"; a word between them that says more
stays ("婆婆的臉上還是…" is "婆婆還是…"). And where the field's own clause
right before or right after the name opens with a part of the face, the
clause of the face that opens with the same part goes: "是決意，下巴朝肉包抬
起" keeps the field's 下巴 and is not given the card's as well. The field's
words win because they say what this beat does; at least one clause of the
face always stays. An expression's name is a word
too, so after any other word it is one: "語氣理所當然。" and
"收銀機當機，阿傑愣住。" stay as written, and the agent is told. So do a name
the clause goes on after ("理所當然地開口"), one in a list ("當機、發呆",
"發呆、當機，") and one whose clause before it may deny it ("沒有當機"). So does one in an action or a sound, with no note: what happens is
no face. A field that already says the face in the card's words, whatever
marks join them, keeps its name and gets nothing added, and one face is
written once in a field; each field that names it in another shot or beat is
given it again, because a shot's line has to stand by itself.

**What bungo writes and what it does not.** It writes the connecting words
above, puts marks between Chinese words in Chinese, joins a field's lines,
and gives the few camera and cut terms it knows in Chinese where they open a
field ("hard cut", "locked off", "wide"). It translates nothing else and
rewrites no field. What a field says against the format (words that are not
Chinese, a second with a decimal that a field writes itself, a move told
twice, an expression's name bungo could not place) is a note: in `warnings` and
above the sheet, under "For you, the agent", and never on the sheet, because
only a new rewrite mends it and the person has nothing to decide there.

There is no [Asset Roles] block: a text-to-video request has no asset.
Scene ids never appear in the prompt.

### What 0.24.2 gives back (D-99, D-100)

The owner compared two prompts made from one script, a 45-second piece of ten
shots: the one 0.23 printed, section by section, and the one 0.24.1 assembled
in Kling's template. The template held, and three kinds of information were
gone.

| What 0.23 printed                                 | In the prompt of 0.24.1         | Why                                                                                     | From 0.24.2                                           |
| ------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Five expressions under their cards, name and face | Six names in the shots, no face | Cards' expressions are not sent, and a bare name was read only beside a word for a face | The face, where the name ends its clause              |
| Sixteen negatives                                 | Three, and 不要字幕。           | D-95 sent three of the piece's own                                                      | All, each once                                        |
| Ten beats and one line on a half second           | No second inside a line         | D-95 printed no beat's second                                                           | The seconds of a beat, a line or a cue with a decimal |
| Every beat, move and line with its seconds        | Only those with a decimal       | D-99 gave back the decimals alone                                                       | The seconds of every beat, move and line (D-101)      |

The names were not lost to a label or a lookup: the script holds each card's
`expressions` as `name` and `text`, 0.23 only printed them as `Expression
"<name>": <text>`, and 0.24.1 found all five names and told the agent of
each. What it did not do is read them. The script names them as "<who><name>，" and
"，是<name>。": a name with no quotes and no word for a
face beside it, which D-96 left as written. D-99 reads the one place where
such a name can only be the face, the end of a clause in a field that tells
how someone acts, and leaves every other as it was. D-100, after a review,
adds what that place needs: the words before the name in its clause have to
say whose face it is. Without that, "語氣理所當然。" gave a voice a face and
"收銀機當機，" gave one to a machine, with no note. A card's kind is a free
word, so "whose" is a card that has expressions, a pronoun for a person or a
word for the face; a character whose card gives no expression does not make
a name a face, and the agent is told of the name.

Out of scope, and unchanged: the punchline section, headings and lists stay
out of the model prompt; the alignment sheet; every check of the script.

What this costs. One more kind of clause is reworded by bungo, on where a
name stands and not on a list of words. The last line is as long as the
script makes it, against the guide's advice of few negatives: the writer is
told to give none twice and none a card already rules out, and the final pass
may cut. A segment of Chinese prose holds "9–10.5 s" where a beat has a
decimal.

#### After a second reading: seconds, order and joins (D-101)

The owner then read the prompt 0.24.2 assembled from the same script beside
the one 0.23 had printed, and generated from both. Three things had changed
what the video model did.

| In the prompt of 0.24.2 as it stood                                                   | What it did                                                          | From D-101                                                                      |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Seconds only where a beat, a line or a cue had a decimal                              | Beats on whole seconds, every move and five of six lines had no time | Every beat of a shot with more than one, every move and every line says its own |
| A beat's move told ahead of that beat's action ("鏡頭升高…" before the button is hit) | Read as "rise, then press": the hand and the lift were timed wrongly | The move follows the action that starts it, with the seconds it runs            |
| One move told twice where a field named it in English ("下降…。鏡頭下降：…")          | The model was told a descent twice                                   | One move under either name; the rise and the descent are moves                  |
| "眉眼是" before a face told part by part; the card's 下巴 beside the field's own      | A sentence that names the brows twice, a chin told to do two things  | The face joins: the word for the whole face goes, and the field's part wins     |
| 時 added to every exception ("最後一個鏡頭時除外")                                    | A shot or a thing read as a time                                     | The exception as it was written: 時 only where the script wrote one             |

D-99 held that a beat on whole seconds is told by its order. That is true of
the order and not of the length: three beats in a shot of five seconds are
not read as 2, 1 and 2 seconds unless the prompt says so, and a move that
runs from the second beat to the end has no order to be read from at all.
D-101 therefore says every beat's seconds where a shot has more than one,
and leaves the single case where they would only repeat: one beat that is
its whole shot. The seconds that open a line still stay whole and still run
from 0 to the end with no gap; what is new stands inside the line.

What this costs. A shot of four beats now holds four ranges and, with a move
and a line, six stamps: about 8 characters each, some 200 to 300 in a piece
of ten shots, inside the length the guide aims for only if the script is not
already over. The final pass still cuts whole sentences, and a sentence it
keeps keeps its seconds. The words that tell a beat's own sound are still
unstamped, so a reader takes them with the beat before them. An exception
that used to read well only because 時 was added ("說台詞" as "說台詞時除外")
is now sent as written, "說台詞除外": the writer is told to write the 時
where a time is meant.

### Scene names

A field may name a scene by its id (the shot book's packet asks for music
that way). The model sees shot numbers only, so an id is given as its
shot, when it is certain that the id is meant. Four reviews in a row found
a name read as the wrong shot. D-87 gave names one rule, applied once, to
each field as it was written and before anything else is done with it;
D-88 makes that rule safe by default (`src/core/scenenames.ts`). **A name
becomes a number only when nothing about it can be read another way; in
every other case the field stays exactly as written, with a warning.** Each
condition is a list of what is let through, so what nobody thought of
leaves the text alone.

A name is the word "scene" and an id, or an id that itself says "scene" or
"shot" ("scene-2"). It is resolved when all of this holds:

1. **One scene alone fits.** Every id that stands there or across it
   counts, in any spelling. Ids that read alike ("scene-1" and "scene_1",
   "A1" and "a1", "1" and "scene-1") are never told apart, and neither are
   two ids of which one holds the other ("bridge" in "scene bridge two",
   "scene-1" in "scene alternate scene-1"). "scene-1" in the one word
   "scene-1.red", itself an id, is no name.
2. **It is the whole name.** A mark that joins it to more ("scene-1.red"
   where no scene has that id, "pre-scene-1", "scene-1/2") is a doubt, and
   so is a spelling other than the id's own, its case, or the mark before
   its number ("scene 2" for "scene-2").
3. **The words around it are ones a reference stands between.** Before it:
   the start, a mark, or a word such as "at", "from", "until"; "crime scene
   1" is none. After a name with a space in it: the end, a mark, or a word
   such as "and", "starts"; "scene kitchen noises" and "scene 1 cup falls"
   are none.
4. **No number and no other id is listed with it:** "scene 3 and 4", "scene
   3 to the 4th", "scene kitchen and hall". A number later in the sentence is a
   doubt too when a mark, "and", "to" or the sentence's end follows it;
   "2 ducks" and "at 5 s" are not.
5. **It is not text to be read or said.** Nothing in quotes is a name, and
   a name whose words the piece shows on screen, has spoken, or quotes
   anywhere is left in every field: the hand that points at a slate reading
   "Scene 1" points at no shot. Only "scene scene-1" is still a reference
   then.

An id such as "shot-2" on the third scene is left unless it is "scene
shot-2": the model would read it as its own second shot. When one name of
a field is in doubt all of them stay, because "shot 2 and scene 4" counts
in two ways at once. A name that stays keeps its first letter as written,
and two fields that hold such names are the same only letter by letter.

What this costs: more names stay, each with a warning that says why and
what to write instead. The writer is asked for `scene <its id>`, once for
each scene, with a comma, a stop or the end of the field after it.

What it cannot tell: a plain word that is an id ("bridge") is told only
where it can be a place in the piece: after "scene", in the music, after
"at" or "until" in the sound. "Tile A1" and "kitchen hum" stay as content.
A slate described without quotes, whose words stand on no screen and in no
line ("a board with scene-1 on it"), still reads as a reference. Nor can it
tell a scene meant by a number alone, away from the name and with a word
after it, or in another sentence: "in scene-4 while 5 stays quiet" and "in
scene-4. None in 5." give scene-4 its shot and leave the 5, with no
warning (D-89). It is wrong only where ids are out of step with the shots,
and the writer is told to name each scene with its own `scene <its id>`.

Seconds that differ only by arithmetic are one second where the prompt
orders things (D-81), the narration first.

### What bungo leaves out, what it points to, and who cuts (D-84)

The first build left out any sentence that stood elsewhere in the piece,
the shot or the beat. Two reviews showed that this drops content: an
expression on a card removed the beat where the face makes it, a state
the shot starts in removed the same state at its end after it had
changed, text on screen removed a sound, and "-2 EV" matched "+2 EV". The
same words are one instruction only in the same role over the same time.

**Left out** is a whole field, never a sentence of one, because the
sentences around it may lean on it, and only in these cases:

- two fields of the whole piece in the same role (the person's anchor and
  the piece's art direction; the sound and the bed). The space, the light
  and the hands are three roles: "Screen left" under two of them is two
  rules (D-85);
- a cut both its shots give: the same words, or a known kind of cut beside
  that kind "on" a moment ("hard cut", "hard cut on the click");
- a state a shot starts in that is the state the shot before ended in;
- a shot's move on a beat, when the beat's runs the whole shot (the beat's
  goes) or every other second has a camera of its own (the shot's goes);
  otherwise the rule of one telling a shot decides (D-95);
- the picture of a one-beat shot that is its action;
- lens, focus, light, effect, colour, bed or music that every shot gives:
  once, in the settings or the audio;
- a negative given twice, and a ban on music, narration, subtitles,
  captions, a watermark or a logo when the field that holds for the whole
  piece is that ban and nothing else ("No background music."): the piece's
  sound or the rule on narration for what is heard, its art direction for
  what is seen. The space, the light, the hands, the performance, a bed and
  the music are each a part of the piece, so a ban there is none of the
  whole (D-89). Beside any other words
  ("From shot 4 to the end: / No music.", "A hum. No music.") the ban may
  hold for less than the piece, so it stays in the negatives too. Both
  places are listed for the final pass, also when the ban stands inside a
  longer sentence ("No music until shot 4.") (D-88, D-89). Any other ban stays: "no
  bells" under the sound is about what is heard, and in the negatives about
  what is seen too (D-85).

Two texts are the same when every word, number and symbol is, capitals
too; only one closing stop and the spacing outside quotes are set aside.
Spaces and lines inside a quote are what is seen: “NO ENTRY” on one line
and on two are two displays (D-93). The sheet says of such a pair that
only the spaces or lines in the quotes differ (D-94). A first word's capital was set aside
at first. D-89 kept it for a list of words and the piece's names, and the
next review found a name that the rule missed ("Mochi" the cat, "mochi" on
a plate). No rule can tell every such pair, so D-90 sets none aside. What
this costs: a state, a move, a light, a sound bed or a negative written
once with a capital and once without stays in both places. Where all of
two texts differ in a capital alone, the sheet lists the pair, and the
final pass cuts one. Two closed lists are the exception, because there all
of the text is one known phrase: the bans above ("No music", "no music")
and the kinds of cut ("Hard cut", "hard cut").

The lens, focus, light, effect and colour every shot gives are compared as
the prompt prints them (D-91). bungo opens each with a capital there, so
"Morning light" and "morning light" are one text, and a copy of it in
every shot would protect nothing. The final pass could not mend that: it
only cuts, so it could leave the setting in one shot, never in all.

**Pointed to**, and never touched, is what reads alike: texts that share
most of their telling words (word stems, or pairs of characters in a
script without spaces, each weighed by how rare it is in the piece)
between the whole piece, the cards, the shots, their beats and the
negatives, and a shot's camera move beside its beats'. Two beats are never
compared, nor one shot's events with another's, nor two things of one shot
at different seconds (D-85): the same words there are two events, a click
at 1 s and a click at 2 s. That holds across shots too: the same shutter
at two cuts is two sounds (D-86). A place in the list gives its second. The sheet lists them under "Said more than once?" with every
place, and `model.near_repeats` holds them. Shared words are not shared
meaning, so the list has false ones and misses a repeat in quite other
words; that is why it cuts nothing.

**Cut** by the agent, in the final pass. It is required, with one defined
output: the agent cuts in a copy of the draft and gives it to `bungo
video-prompt --final <video-prompt id> --text-file <path>`. It refuses
what is not the draft with cuts only (`final_pass_invalid`), with every
problem. Otherwise it counts the copy's characters, lists every cut, writes
`final-prompt.md` beside the draft and records `video-prompt-final`.

The first check let words out of a clause unless they were on a list of
words that decide, and two reviews took "cannot", "two" and "兩" out. D-85
to D-94 then made it one of structure, on the draft's bullets: a whole line
with what is under it, a whole sentence, or a whole part of one between its
marks. From 0.24.1 the draft is prose, with nothing under anything, and the
check is simpler and stricter (D-95):

- The copy has the draft's lines in the draft's order: the three headers,
  each shot's line with the seconds that open it, and the last line.
- What goes out of a line is whole sentences. A sentence is as the draft has
  it or is gone; no part of one is ever cut, so no "no", limit, number or
  direction can leave a sentence that stays, in any language, and no list of
  such words is needed.
- The sentences are bungo's own: they come from the structure in
  `video-prompt.json`, not from reading the copy. One that holds stops in a
  quote or a bracket is one sentence (`src/core/quotes.ts`, D-86 to D-94),
  and a stop after a short form ("No. 5", "approx. 3 steps") ends none.
- No header and no shot's seconds are left with nothing after them. The line
  全片一致： may go whole.
- Never cut: the first sentence, the person's anchor, the cards, every
  spoken line, text on screen, the sentence on what is spoken, 不要字幕。 and
  不要背景音樂。 They are compared character by character.
- A copy changes no space inside a line. Blank lines, and the spaces a line
  ends in, are the page's.

A prompt filed by 0.24.0 has no sentences to check against: `--final`
refuses it (`video_prompt_old`) and gives the command that makes it again.

**What the check cannot tell.** It reads sentences, not meaning. A sentence
may be cut whatever it says, also one the next leans on ("他" with nobody
named before it), the one that sets a gag up, or the silence before it.
Every cut is listed with the line it stood in for this reason, and whether
one lost meaning stays the agent's and the person's to judge.

The copy stands in the prompt's own evidence folder so that one folder
holds the draft, the sheet and the text that was pasted. bungo writes it,
not the agent, because only the host writes evidence (rule 2), and it can
count and check what it writes. A copy with nothing cut is filed too, so
"the text to paste" is always the same file. A later copy gets its own
number and overwrites nothing; the latest filed is the one to paste, and
the output names it. The sheet is filed before any copy is, so it says how
to tell the latest. `bungo next` names the pass until a copy of the latest
prompt is filed (`video_prompt_final`); it changes no stage and no
recommendation (D-85).

**Prevented** by the writer: its packet says that a scene never restates a
rule of the whole piece in any words, that a picture never sums up its
beats, that a negative never says the opposite of a card, and the length
to aim for, with the person's `max_chars` when set. The reviewer checks
the same. A script written before this keeps its repeats, so its draft
shrinks little until the final pass, or a new rewrite.

The punchline section is not sent, so the packets say that its silence,
turn, reaction and callback must be in the beats, and the reviewer checks
that they are. bungo cannot check that itself; the sheet reminds the
person beside the punchline.

### Files, and what stays compatible

`video-prompt.md` becomes the model prompt, as assembled: text for the
model only, never the full text with the person's part in it. `markdown`,
`characters`, `max_chars` and `prompt_sha256` follow it. The text to paste
is the final-pass copy, `final-prompt.md` (D-84). The person's part is the new
`alignment.md`. `video-prompt.json` stays `bungo-video-prompt/v1` with
its eight `sections` unchanged, every field as filed, and gains `target`,
`model` (opening, sections, shots, `left_out`, `near_repeats`, and from
0.24.1 `not_sent`; its sections then hold `lines`, not `parts`) and `reasons`. `--json`
gains `alignment`; the record gains `alignment_sha256` and `target`. No
key is dropped. The label is now `Kling 4.5` where it was null. A prompt
filed by an earlier build has no `alignment.md`; running the command
again for the same rewrite files a new one in two parts.

Every check of 0.23.0 stands: the seconds, the dialogue lock, the
punchline's window, the escaping of headings (on the sheet; the model prompt
has no line a field could make a heading of, D-95), the
reviewer's breaks and the feasibility warnings. The warnings moved to the
sheet with the rest of what is for the person.

### The target (D-83)

`VIDEO_TARGET` in `src/core/videoparts.ts` holds Kling 4.5's name and
limits, from its text-to-video API reference: 3 to 45 seconds in one request,
and a prompt whose English characters over 52,000 plus other characters
over 22,000 come to at most 1. bungo counts ASCII characters as English
and all others as the rest, which can only overstate the length. Kling
publishes no prompt guide for 4.5; the format follows the one for 4.0:
overall settings, then events by time, then audio; what is seen rather
than praise; few negatives, with "no subtitles" and "no background
music" said outright because the model adds both by itself; resolution
and duration as settings. 4.5 takes no reference image and no Element, so
the cards and the art direction carry the look in words.

Warnings, never refusals: a piece over 45 seconds or under 3 (and then the sheet
gives no duration to set); a prompt over the limit; a prompt outside 4,000
to 7,000 characters, a guide drawn from what current models take, told
whatever `max_chars` the person set, on both sides of it (D-85); and a label that names something else, which
changes neither the target, nor the format, nor the limits. The warning
past the length is one, for the guide and the person's number together,
and names the steps: the final pass, then `bungo feel` and `bungo rewrite
--from-rewrite`. Each warning is worded for the person on their sheet, and
for the agent, with the commands, in the output and in `--json`.

A copy past either of Kling 4.5's limits, the seconds or the prompt's
length, is filed all the same and never called ready to paste: the banner,
the next step and `ready_to_paste` say so (it is false with `--dry-run` too,
where `within_target` says whether the copy would fit, D-93), and the sheet of a piece over
45 seconds, or under 3, says that no cut mends it (D-86, D-88).

Negatives are the last line of the prompt (above, D-95). 0.24.0 put all of
them behind an English lead that said how to read an entry with its own
"no". Now each is a short sentence that opens with 不要 unless it says its
own ("禁止…", "no …"). One that opens with 沒有, 無 or 不會 may say no or name a
thing that lacks something ("無臉的路人"), and no rule can tell: it stands as
written, and the agent is told. An exception follows in brackets:
不要嘴巴在動（說台詞時除外）。

This is the one model name in the code. It is no route (rule 9): bungo
never calls it.

## Compatibility

- Every field is new and optional outside the mode; existing scripts,
  shot books, frames, frame sheets, alignments, rewrite records,
  production records, workflow records and `next` read as before. JSON
  outputs only gain keys (`rewrite.video_prompt`,
  `alignment.video_prompt`, `assembly.video_prompt`, `script.piece`, the
  `video-prompt` record).
- The one relaxed check is `voiceover`: a scene without one was refused
  and is now read, as an empty voiceover. No existing test expected the
  refusal.
- A script filed before 0.23.0 whose scenes had fields of these names in
  another shape (a `dialogue` string, `beats` as plain text) reads back
  as before, with them held exactly as filed and never read as copy
  (D-71): they pass through `--json` unchanged. A scene sound with an
  empty `music` and a camera's null colour are kept the same way (D-72),
  and so are null cues (as none), text cues and an empty `why` (D-73).
  A sound given as text or as a list is spread into an object with no
  cues, and an empty one is left out, exactly as 0.22.1 read them
  (D-74); the renderers find no sound in any of these.
- The writer's shape now says `voiceover` may be null; the shape of the
  mode is used only in the mode.

## What it must not do

- Call a video-generation API, or any model outside the routed steps.
- Claim another video model than its target, Kling 4.5 (D-83; until
  0.24.0 it was to ship no model-specific format at all).
- Translate or reword a field so that it fits the target's format: the
  agent is told, and the writer writes it again (D-95).
- Put a warning, a reason or the punchline's explanation in the text the
  model is given (D-82).
- Write prompt content itself, or fill a missing section with its own
  words.
- Ship an anchor, a card, an example look, a channel's settings or a
  third party's prompt text.
- Add a gate outside the mode's own checks.

## BDD scenarios

The contract is change C-43 (`project-ledger/changes/C-43/specs/video-prompt/spec.md`), which replaces C-42, which replaced C-41, C-40, which replaced C-39, C-38, C-37, C-36, C-35, C-34, C-33, C-32, C-31, C-30 and C-29.

- full-prompt-in-order: a mode script with an anchor and cards gives
  eight sections in order, with the anchor and the cards word for word.
- beats-sum / beats-miss / scenes-miss-total: seconds that add up pass;
  beats or scenes that do not are refused, naming both numbers.
- voiceover-optional: a v1 script with no voiceover reads; an existing
  one reads as before.
- dialogue-lock-holds / dialogue-lock-violated / no-narration: a locked
  line spoken passes; another line, or narration under
  `no_narration`, is refused.
- global-section: art direction and negatives come from `piece`, never
  from scene 1.
- knowledge-discoverable: the four references print with `--skill --ref`
  and are in the packets of the mode.
- workflow-stage: a past piece's video prompt makes `next` recommend
  `bungo video-prompt` with the piece's current rewrite.
- legacy-read-back (D-68, D-72): a script outside the mode with
  old-shaped `dialogue`, `beats`, sound or colour validates and reads
  back; without `piece`, `dialogue` and `beats` are held as filed, and a
  sound or colour 0.22.1 kept is kept; with `piece`, what does not read
  is left out.
- lock-resolution (D-68): narration outside its locked second and an
  ambiguous line are refused; an untimed line is placed at its locked
  second.
- cards-in-packets (D-68): the writer, cinematographer and reviewer get
  each card's text and expressions in a hashed input.
- seam-sound (D-68): a v2 script's seam sound is in the sound section.
- missing-option-value (D-68): `--label --dry-run` is refused and
  nothing is written.
- legacy-external-stage (D-68, D-69): a person's `video-prompt` step
  from before 0.23.0 stays outside bungo on re-derive, apart from
  bungo's own stage when both are there.
- non-mode-cinematography (D-69): outside the mode a cinematographer
  may drop beats and dialogue, and `video_prompt: null` in an alignment
  is ignored.
- lock-exact-seconds / lock-scene-window (D-69): a repeated line at
  exact seconds matches each lock line; a locked second outside the
  scene is refused.
- mode-cues (D-69): a cue outside its scene, or quoting words the scene
  does not speak, is refused.
- blank-option-value (D-69): `--rewrite=`, a blank `--rewrite` and
  `--label=` exit 2 and nothing is written.
- lock-order-independent (D-70): the same words locked for a speaker and
  for the narrator pass in either order.
- duplicate-scene-id (D-70): two scenes with one id are refused in the
  mode and at assembly; an ordinary script passes.
- numeric-seconds-with-piece (D-70): a script with `piece` that locks a
  line at a second needs numeric scene seconds; one without `piece`
  does not.
- recovery-shell-safe (D-70): the recovery command for a style named
  `short gag`, `under $5` or `--label`, split as a shell splits it,
  rewrites in that style.
- legacy-edit-before-derive (D-70): skip, add after and restore on a
  record stored in the 0.22.1 form name the person's step, before and
  after the next derive.
- lock-tie-order-independent (D-71): a line spoken at 7.5 s with lock
  lines at 7.25 and 7.75 s takes 7.25 s whatever their order.
- ordinary-script-opaque (D-71): outside a script with `piece`, a
  cinematographer's added line never enters the printed script, and
  string `dialogue` and `beats` pass through `--json` as filed.
- timed-line-needs-numeric-seconds (D-71).
- malformed-workflow-edit (D-71): an old add edit with `after: null` is
  `invalid_workflow`, a warning in next, mended by a derive.
- review-breaks-reported (D-71): a reviewer's "partly" with breaks is a
  warning, in `--json` and on the record; the prompt is filed.
- readable-camera-section (D-71): no field names, ids or empty values.
- camera-through (D-71): a move shown over the beats it runs through.
- standing-negatives (D-71): layer negatives first, with provenance.
- prompt-length (D-71): characters printed and recorded; a warning past
  `max_chars`.
- punchline-ends-early (D-71): a warning, never a refusal.
- dialogue-is-copy (D-72): a number spoken only in dialogue is invented
  or kept, and a voice marker quoted from dialogue is found.
- review-kept-without-role (D-72): a reviewer's camera "no" without a
  cinematographer, beside a video prompt "yes", is on the record, a
  warning, and in `review`.
- placeholder-camera (D-72): "none" or "n/a" on a beat or a seam is left
  out of the prompt and never counts as a scene's camera.
- known-terms-only (D-72): a clause, a phrase or another language is
  printed as written; a known bare term gets its naming word.
- ordinary-sound-colour-kept (D-72): an ordinary rewrite's `--json`
  keeps a sound with an empty `music` and a null colour.
- nearest-then-content (D-72): closely spaced lock seconds place a line
  the same in either order.
- lock-from-direction (D-72): the writer's packet says the person's "no
  narration" or "only these lines" needs a lock.
- empty-negatives-with-standing (D-72): a piece with no negatives of its
  own is assembled when the layers set standing ones.
- overlapping-moves (D-72): two moves over the same seconds are a
  warning.
- camera-joins (D-73): joined camera text ends with one stop, in any
  script; the entry handover comes before the exit; known and clause
  handovers keep their order.
- placeholder-performance (D-73): a "none" performance or sound is left
  out and never counts as the piece's performance.
- ordinary-sound-colour-as-filed (D-73): `cues: null` and an empty
  colour `why` pass through an ordinary rewrite's `--json` as filed.
- inside-its-scene (D-73): a beat ending a millionth of a second before
  its scene's end is never printed past it.
- legacy-names-collision-free (D-73): a person's old steps named
  `video-prompt` and `video-prompt (outside bungo)` stay two steps.
- one-request-header (D-73): several shots are one request joined by
  cuts; one shot is one continuous take.
- feasibility (D-73): a line too long for its seconds and a crowded beat
  are warnings, in `--json` and on the record.
- continuity-and-state (D-73): printed in the art direction and around
  the beats; a misshapen one is a named problem.
- scoped-negative (D-73): "<text>, except <when>"; plain text still
  holds.
- camera-length (D-73): the longest camera text reported; a warning past
  `max_camera_chars`.
- camera-rounds (D-73): off by default; with a number, the
  cinematographer runs again with the breaks until the camera passes or
  the rounds run out, each round on the record.
- round-camera-is-read (D-74): a round that mends the camera is what
  `bungo video-prompt`, `accept --rewrite` (its digest too) and
  `--from-rewrite` read.
- review-fails-after-good-pass (D-74): the round's pass is not kept, and
  the prompt holds the camera the reviewer checked.
- round-beat-edit-refused (D-74): a round that changes a beat's camera
  is rejected by the host, recorded as `failed`, and the first pass kept.
- round-timeout-and-lost-hc (D-74): the round's terminal is ended, the
  reason is plain, and the rewrite is filed.
- feasibility-windows (D-74): an untimed line after a short timed one
  and a narration beside a timed line are no warning; four untimed
  lines that together overrun their scene, two lines at the same second
  and two untimed lines in a short scene are.
- running-move-crowds (D-74): a half-second beat under a move that runs
  through it, with an action and a performance, is crowded; a line that
  starts there is named too.
- no-zero-length-beat (D-74, D-75, D-76): a beat shorter than
  0.00001 s is a named problem, measured from where the beat before it
  ends; the shortest allowed, `[6.99999, 7]` included, prints with a
  length; sixteen ranges that each start just before the last one ended
  never push the last beat to no length; and a line a ten-millionth of
  a second after an edge prints apart from it.
- punchline-inside-piece (D-76): a punchline that starts at the piece's
  end is refused; a short one whose end passes the piece's within the
  tolerance prints inside it, apart from a beat's edge.
- legacy-sound-shapes (D-74): text cues, a sound as text or a list, and
  an empty sound read back as 0.22.1 read them.
- empty-exception (D-74): "none" as an exception prints the negative
  plain.
- header-takes-on (D-74): a continuous-take handover between two shots
  is never contradicted by the header.
- named-runs-only (D-75): a rewrite whose named camera run is gone is
  refused with `evidence_missing`, never read from the writer's run or
  a replaced camera.
- verified-copy-handed-on (D-77): a rewrite whose filed script was
  altered after it was filed hands the next `--from-rewrite` the frozen
  copy, as the previous script and as the previous rewrite's files.
- cue-by-quote-printed (D-77): a cue with `at: null` and a quote prints
  as `on "<quote>"` in the rewrite's output, never as `nulls`.
- spoken-order (D-78): with the lock placing a scene's line at 4 s and
  its narration at 8 s, the rewrite's output, `feel --rewrite` and the
  accepted copy show the line first, as the prompt does; an ordinary
  script shows its voiceover as before.
- lone-carriage-return (D-78): an anchor with lone carriage returns, one
  starting `## `, gives a prompt of eight headings.
- cue-seconds-apart (D-78): cues at 1 s and 1.0000004 s print apart.
- no-field-heading (D-79): an anchor or a beat's action with `## ` at a
  line's start, indented, in a nested list, in a quote, as a setext
  underline or as an HTML heading tag leaves the prompt with its title
  and eight section headings only, as the bundled Markdown parser reads
  it.
- header-precision (D-79): a 5.0000004-second piece prints
  "5.0000004 seconds" in its title and header, as its sections do.
- blank-voiceover-order (D-79): under `no_narration`, a voiceover of only
  spaces adds no narration, and the lines show in the lock's order.
- not-yet-aligned-lines (D-79): a dialogue-only rewrite whose alignment
  fails prints its lines in the order they are spoken.
- html-heading-entity (D-80): a bare `<h2` split across lines, tags
  inside a raw HTML block (`<div><h2>Extra</h2></div>`) and a label
  `<h2>Extra</h2>` leave the prompt with its title and eight section
  headings only.
- one-spoken-order (D-81): with an earlier scene's timing "about 7 s"
  and a scene's lines written at 3 s then 1 s, the quoted text and the
  display have the 1 s line first; with a scene starting at 0.3 s, a
  line 0.6 s into it and the narration locked at 0.9 s, the prompt, the
  display and the quoted text put the narration first, and at 0.9000004 s
  the line.
- quote-in-spoken-order (D-80): with two lines written in reverse and
  the lock speaking "Fine." first, a voice marker quoting "Fine. Not
  today, toaster." is found and one quoting them as written is not; an
  ordinary script's text is as before.
- round-ends-what-it-started (D-75, D-76): an uncertain start's terminal
  is found by label and ended; a connection lost while the agent works
  is ended over a new connection; a terminal that cannot be ended or
  found is in `still_running`, also after a rejected pass, a pass that
  stopped without a result and an error from hc after the start.
- malformed-cue-in-round (D-75): a cue with `on: null` in a round's pass
  never crashes the check, and the rewrite is filed.
- one-start (D-75): two lines at one second, one reached by arithmetic,
  share their time and give no "0 s" warning.
- still-camera (D-75, D-76, D-77, D-78): a locked-off camera running
  through a short beat is no move there, nor is "static wide on the
  delivery truck" (also "in the rain"), "locked off wide, two delivery
  trucks parked outside", "locked off wide, leading lines to the
  counter" or "static, steam rises from the cup"; "locked off, then
  truck left fast", "static, then trucking right with Pip", "static,
  then the camera rises" and "locked off, slowly rising over the
  counter" are.
- denied-take-and-seam-kind (D-75, D-76): "not a continuous take" and
  "no continuous take" keep the header's "not one continuous take";
  "the push ends on her hand with no cut" and "not a cut but one
  continuous take" carry the take on; "not a single continuous take",
  "not in one take", "never a long continuous take", "ends the long
  oner" and "instead of one long continuous take" do not (D-77); "the
  push ends in one continuous take into the next shot" does (D-78); a
  `continuous-take` or
  `continuous_take` seam kind is read as a continuous take.

The scenarios from 0.24.2 on are in change C-62
(`project-ledger/changes/C-62/specs/video-prompt/spec.md`), which replaces
C-59, gives `whole-seconds` its beats' seconds, takes `negatives-limit` out
and adds: negatives-all, negatives-once, subtitles-in-a-list, negatives-long,
bare-name-ends-clause, bare-name-stays, face-already-said, decimal-beats,
decimal-and-keyframe, final-pass-beat-seconds, details-golden, with
D-100 subtitles-joined-by-a-word and bare-name-of-no-face, and with D-101
beat-seconds, one-beat-no-seconds, line-seconds, move-after-its-action,
move-seconds, move-by-either-name, face-joins, exception-as-written and
timed-golden. C-60 and C-61, never released, held the same without the later
ones.

The scenarios of 0.24.1 are in change C-59
(`project-ledger/changes/C-59/specs/video-prompt/spec.md`), which replaces
C-55 and adds: no-music-said, music-and-ban, move-at-its-beat, card-names,
names-where-faces-act, look-denied, move-from-the-start,
move-denied, move-told-nowhere-else, no-music-field, music-unclear,
writing-on-a-face, move-as-a-time, move-as-a-time-unclear, way-in-only,
narrated-audio, voice-missing, tone-missing, kling-template, whole-seconds, keyframe, performance-tone,
faces-not-names, move-once, cut-once, line-after-action, last-line,
negatives-limit, agent-notes, sheet-unchanged, final-pass-sentences,
final-pass-headers, final-pass-old-format.

The scenarios D-82 to D-94 add are in change C-55
(`project-ledger/changes/C-55/specs/video-prompt/spec.md`): two-parts,
one-shot-list, seconds-once, heard-in-order, quoted-cue, shot-names,
left-out, never-left-out, near-repeats, negatives-line, target-limits,
length-guide, other-label, final-pass, final-pass-refused, final-pass-tree, final-pass-parts,
final-pass-latest, final-pass-pending, final-pass-protected,
final-pass-quotes, final-pass-moves, final-pass-sections, not-ready,
exact-scene, whole-scene-name, names-before-words, never-another-shot,
listed-names, name-inside-a-name, names-as-text, ban-with-a-time,
final-pass-case, too-short, capitals-that-count, ban-of-a-part,
ids-of-any-characters, camera-line-cuts, capitals-are-words, final-pass-cue,
final-pass-quoted-lines, final-pass-number, printed-alike, inch-marks,
final-pass-equal-lines, final-pass-unrecorded, quotes-in-quotes,
final-pass-quoted-signs, final-pass-dry-run,
final-pass-indent, quotes-in-brackets, quoted-spaces,
final-pass-tab, prefixed-quotes, negatives-quoted, quoted-spaces-told,
skill-rule.

## Open questions

0. Answered in part by D-95: the model prompt is Kling's bare time
   segments, in Chinese, because that is the format its maker publishes and
   shows examples of. No paid generation has compared it with the list of
   shots of 0.24.0. Still open, and only generations can tell: how much of a
   repeated rule a model needs to hold it over many shots (D-84), whether
   one 「第 N 秒」 a shot is kept to, and whether an English description does
   as well for a piece that is spoken in English.
1. Whether the reviewer's `video_prompt` section should carry one
   verdict per section of the prompt, as seams do.
2. Whether a person should edit the cards through a setup command
   instead of the layer file.
3. Whether a project should be able to replace a bundled reference with
   its own skill by name.
