---
name: bungo-videoprompt
description: Make a prompt from a piece for Kling 4.5, text to video, which makes the whole piece from one generation request. The routed writer fills a rewrite's fields; bungo video-prompt writes the draft of the model prompt and the alignment sheet for your person; you make the final pass, and the copy bungo files is the text to paste. bungo calls no video model.
---

# A single-shot video prompt

Use this when your person makes the piece with Kling 4.5, text to video,
from one whole prompt, rather than building the video from a designed
script. "Single-shot" means one generation request, not one camera take:
the piece may have several shots joined by cuts.

Kling 4.5 is the one target bungo writes video prompts for. The format
follows Kling's official prompt guide (the one for 4.0, since 4.5 has
none of its own), and the limits are those of Kling 4.5 text to video: at
least 3 and at most 45 seconds, and a prompt limit counted over English and other
characters together. Text only: no reference images, no Elements. Never
tell your person that another model is supported.

## What goes to the model, and what goes to your person

bungo writes two texts, and files a third that you make from the first.
Never mix them:

- `video-prompt.md`: the model prompt as assembled, the draft. Nobody
  pastes it.
- `alignment.md`: the alignment sheet, for your person, never pasted.
- `final-prompt.md`: your final-pass copy of the draft, with cuts only.
  This is the one text your person pastes. When you make the pass again
  for the same prompt, the new copy is `final-prompt-2.md`, and so on: the
  latest one filed is the one to paste.

| Content                                                                        | The model prompt (`video-prompt.md`, then `final-prompt.md`) | `alignment.md`: the alignment sheet, for your person                     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Length and shots                                                               | The first sentence                                           | The opening lines in full, each shot with its scene, the duration to set |
| `For: <label>`                                                                 | Never                                                        | Yes                                                                      |
| The look, the performance's tone, the cards, what stays the same               | Yes, under [Overall Settings]                                | No                                                                       |
| What happens, camera, performance, sound, lines                                | Yes, one paragraph a shot, under [Sequence of Events]        | No                                                                       |
| Sound of the whole piece, the rule on what is spoken                           | Yes, under [Audio]                                           | No                                                                       |
| Negatives                                                                      | Yes, the last line                                           | No                                                                       |
| The punchline explained (setup, escalation, silence, beat, reaction, callback) | Never: the shots show it                                     | Yes                                                                      |
| Why something is there, why this order                                         | Never                                                        | Yes                                                                      |
| Warnings: the reviewer's breaks, feasibility, length                           | Never                                                        | Yes                                                                      |
| Warnings about Kling's format, which a new rewrite mends                       | Never                                                        | No: for you alone, in `warnings` and above the sheet                     |

The model prompt is Kling's own template, written as Chinese prose:

```text
[Overall Settings]
<total> 秒，16:9，<N> 個鏡頭，鏡頭之間硬切。<the look>。<colour and light>。<the camera's tone>。<the performance's tone>。
角色：<name>，<how they look and sound>。<name>，…。道具：<name>，<how it looks>。
全片一致：<direction>。<light>。<hands>。

[Sequence of Events]
0–5 s：<one paragraph>
5–10 s：<one paragraph>

[Audio]
<the sound of the whole piece>。<how the narrator sounds>。沒有旁白，只說上面引號裡的台詞。

不要字幕。<不要背景音樂。>不要<a thing of this piece's own>。不要<the next one>。
```

- A shot is one line, opened by its whole seconds. Its paragraph runs in
  one order: the cut into it, the framing and the move, what is in the
  frame, how it starts, each beat's action with its performance, its sound
  and its lines (`小女孩說："…"`, word for word), and how it ends. A line is
  told after the action of the beat it starts in, so a reaction to a line
  is the next beat.
- Each beat of a shot with more than one says its own seconds inside the
  line, whole or not (`12–14 s，`, `9–10.5 s，`); one beat that runs its
  whole shot says none, because the line has just said them. A spoken line
  says the second it is said at (`4 s，婆婆說："慢慢來。"`), and so does a cue
  at a second of its own inside its beat. The seconds that open the line
  stay whole. The beat a scene marks as its `keyframe` is told as
  「第 N 秒」 in place of its seconds.
- A move on a beat says the seconds it runs, from its beat to the end of
  the last beat it runs through (`14–17 s，鏡頭升高：…`); one that runs the
  whole shot, and a camera held still (`起幅不動`, `畫面不動`,
  `鏡頭停住不動`), say none. The first beat's move
  opens the shot, with the framing. A later beat's move stands right after
  that beat's action, which starts it (`14–15 s，他拍下按鈕…。14–17 s，鏡頭
  升高：…`); only where the action tells the time by the move
  (`推近後，他轉身`) does that same move come first; a reference to an earlier
  pan does not put a new rise ahead of the action. Deduplication keeps the
  first beat's interval with the retained wording. A stationary subject
  does not make a moving camera lose its seconds.
- [Audio] ends with what is spoken. With no narration that is the sentence
  above; with narration and lines it is
  「只說上面引號裡的旁白和台詞，沒有其他說話聲。」, and with narration alone
  「只說上面引號裡的旁白，沒有其他說話聲。」. How the narrator sounds
  (`旁白是低沉的男聲，語速慢。`) belongs in `piece.sound`; bungo moves such a
  sentence there from the look, the performance or a card. A character's
  voice stands on their card. Who speaks and has none is a warning for you.
- A shot opens with its own way in only, written as it cuts in (`硬切`,
  `以動作接續剪進來`). What the shot before says of its way out is sent only
  where this one gives none, or no more than the kind of cut.
- `piece.performance` stands in [Overall Settings], once. A camera's
  `motivation` is not sent. A card's expressions are not sent as a list:
  where a field names one, bungo writes what its text says the face does.
  A name in quotes is read where its clause speaks of a face, or anywhere
  in a performance or a state; a bare name is read in a performance or a
  state where it ends its clause (`阿傑當機，捧著肉包的手停在胸口。`,
  `側臉對著鏡頭，是決意。`) and nothing stands before it there but whose face
  it is: a card that has expressions, a pronoun, a word for the face, 是,
  還是 or 也. After any other word it is a word (`語氣理所當然。`). A field that already says the face in the card's
  words keeps its name and gets nothing added. Any other name stays as
  written, and is a warning for you. A face joins the words around it: a
  word for the whole face before a face told part by part goes
  (`眉眼是決意` is written `眉頭壓低，…`, with no `眉眼是` before it), and where
  the field's own clause right before or after the name opens with a part
  of the face, the face's clause on that part goes
  (`是決意，下巴朝車尾抬起` keeps the field's 下巴 and drops the card's).
- There are no headings, no bullets and no labels, and no [Asset Roles]: a
  text-to-video request has no asset to declare.
- The frame is 16:9 unless the look names 9:16 or 1:1.

bungo translates no field. It puts the few camera and cut terms it knows
("hard cut", "locked off", "wide") into Chinese where they open a field,
and tells you of every other word that is not Chinese.

A scene the script
names as `scene <id>` (or by an id such as `scene-2`) is given as its shot
number only when the name can mean nothing else. A field stays as written,
with a warning that says why, when a name in it is listed with a number
("scene 3 and 4"), stands inside another name or a longer phrase, is in
quotes, has the same words as text the piece shows or says (a slate that
reads "Scene 1"), or fits more than one scene. Tell your person of those
warnings: the model does not know the ids, so the next rewrite has to say
`scene <id>` once for each scene, or the shot's number.

The routed writer fills the fields of a rewrite; bungo assembles them,
checks them, and records the prompt on the ledger. bungo never calls a
video model or any generation API; pasting the prompt is your person's
step.

## 1. The settings (your person's)

These live in the rules layers, like every setting: change them only when
your person tells you to, and say what you changed.

Turn the mode on for a style word in a rules layer:

```json
"script_types": {
  "<style word>": {
    "video_prompt": {
      "label": "<optional: a name your person sees on the sheet; Kling 4.5 when left out>",
      "max_chars": "<optional: a whole number of characters for the model prompt; a longer one is a warning, never a refusal>",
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
negatives, each once, then the piece's own
(with standing negatives, `piece.negatives` may be empty). The model
prompt takes every one of them, each a sentence of its last line, so a
layer keeps the few that hold for every piece. A card takes only
these keys (and an expression only `name` and `text`); any other key
refuses the layer, so nothing is dropped silently. The anchor is placed in
the prompt exactly as written, its line breaks apart. A card keeps its
words, not every mark: its lines are joined into one sentence and a
half-width mark between Chinese words becomes full-width (`,` to `，`). Its
expressions are not sent (they tell the writer what a face does), so a
card that names one of its own ("平常都是「決意」的臉") has it written as what
that expression's text says. The writer, the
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
  hand holds what). The model prompt has it once, after 全片一致：.
- For comedy or satire, `piece.performance` states how it is played for the
  whole piece: the characters act with total seriousness, nobody reacts with
  surprise to the spectacle, and after the turn the actions become small
  (全片用認真的態度來演，沒有人對奇觀表示驚訝；反轉以後，所有人的動作又少又小。).
- A camera move is named once in a shot, whatever words name it: 下降 and
  "crane down", 推近 and "push in" are one move, and of two tellings the
  longer stays, at the beat that says when. What comes with it (what comes into
  view, where the focus goes) is told on the beat that makes the move, not as
  「右搖後…」 or 「拉遠時…」 in the lens, the focus or the framing. Where it is
  safe bungo writes such words without the move (「之後」, 「這時」).
- A negative is text, or `{ "text": "<what appears nowhere>", "except":
  "<when a beat needs it>" }`: a negative never forbids what a beat
  needs, so "no mouth movement" in a piece where a character laughs is
  written with its exception. The prompt gives it as
  `不要<text>（<except>除外）`, the exception as you wrote it (write
  `說台詞時` where it is a time, `最後一個鏡頭` where it is a shot); an
  exception that says nothing ("none",
  "n/a") is none.
- Each scene: its own `id` (used once), `timing_seconds` as a whole number
  (the model prompt gives a shot as whole seconds, and the host refuses any
  other), `beats` (each with `seconds` from the scene's start, or a
  `duration`, with no gap between them, and an `action`, with optional
  `camera`, `performance` and `sound`; the model is told each beat's
  seconds, and a beat may end on a decimal; a
  `camera` move that
  runs on over later beats is written once, on the beat it starts, with
  `camera_through`: the index of the last beat it runs through,
  counting the scene's beats from 0, or
  `"end"`; and `keyframe: true` on at most one beat of a scene, the moment
  that has to fall on its second, which then starts on a whole one), and
  `dialogue` for the
  lines spoken in it (`speaker`, `line`, optionally `at_seconds` from
  the scene's start, before its end). `voiceover` is optional: null when
  nothing is narrated. A piece may have no narration, or no spoken words
  at all; in the mode, text spoken in a scene's dialogue counts as
  spoken, and only text spoken nowhere is flagged ` (screen-only)` (the
  marker is for the reviewer; the prompt leaves out every one).
- A scene's `state` (optional): `start` and `end`, what the objects,
  hands and props are as the shot starts and as it ends ("bag in the
  right hand" → "bag on the floor"), so the next shot starts as this one
  ended. The prompt puts them before and after the shot's beats. The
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
- What the writer, the cinematographer and the reviewer are told: say
  each thing once, in the field it belongs to; a scene never restates, in
  any words, a rule of the whole piece (the look, a card, the continuity,
  the performance, the sound); the picture never sums up its beats; a
  negative never says the opposite of a card or a rule; the length to aim
  for; the punchline section is
  not sent, so the beats show all of it; name light, material, action and
  framing, never "cinematic"; write every field the model reads in
  Chinese, as whole sentences that can stand in one paragraph; a
  performance is what the face and the body visibly do (「眼睛睜圓，嘴巴微微張開」),
  never a card's expression by its name; a camera move is said once in a
  shot, in the scene's camera section or on the beat that makes it;
  negatives that are concrete and each given once, with "no background
  music" where the piece has none;
  write only what the camera can see (a face reads on the side turned to the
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

## 3. The two texts (bungo assembles, checks and records)

```text
bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label "<text>"] [--dry-run]
```

- Without `--rewrite`, the story's latest finished rewrite.
- `--label` overrides the style's label for this prompt; with neither it
  is Kling 4.5. It is shown on the sheet only. A label that names
  something else is a warning: the format and the limits stay Kling
  4.5's. A label is one line, in the flag and in the settings.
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
- Otherwise it prints both texts, each under a line that says who it is
  for, and writes `video-prompt.md` (the draft), `alignment.md`
  (the sheet) and `video-prompt.json` (every field with where it came
  from, and the model prompt's structure) under
  `story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/`,
  with a `video-prompt` record on the ledger. A prompt filed before
  0.24.0 has no `alignment.md`: its `video-prompt.md` holds both, so run
  the command again for that rewrite. Spoken lines are placed in the beat
  the lock check resolved for them; a sound on a seam is placed at its
  cut. A lock line nobody speaks is a warning, and so is a punchline that
  ends before the piece does.
- What goes against Kling's format because a field says it so is a warning
  for you alone, in `warnings` and above the sheet, under "For you, the
  agent": words that are not Chinese, a decimal second in a field, a
  camera move told twice (one telling is left out: a move the shot's camera
  and a later beat both name is told at that beat, in the longer words, and
  the note says when a beat's moment was lost; a text that also names a
  move told nowhere else stays, and the note says that too), music that the
  piece bans and also describes, a "no" near music that may not hold for the
  whole piece, a camera move still named twice in a finished shot, a way out
  of a shot that was left out, a speaker with no voice, a punchline with no
  word in `piece.performance` on how straight it is played, a line of
  negatives past 400 characters (every one is sent; the final pass may cut
  one of the piece's own), a drawn look with no negative against a
  realistic texture, an expression's name bungo could not read as its face
  (one a clause goes on after, one that may be denied, one outside a
  performance or a state). Each is mended in a new rewrite; what was left
  out is in `video-prompt.json` (`model.not_sent`).
- It leaves out a field only when the same words already stand in the
  same role over the same time: a cut given by both its shots, a state a
  shot takes over from the one before, a camera setting or a sound bed
  every shot gives (said once for all shots), a ban that is the whole of
  the piece's sound or art direction. A ban beside other words ("From shot 4
  on: no music"), or under the hands or the space, stays in the negatives
  too, and the sheet lists both places: cut one only when the other holds
  for the whole piece. It always leaves out the whole field, never
  part of one, and the sheet lists it. Two fields that differ in so much as
  a capital both stay ("Mochi" may be the cat and "mochi" the food), but
  for a lens, focus, light, effect or colour that prints the same in every
  shot. The sheet lists the pair when a capital is all that the two whole
  texts differ in, so cut one when they mean the same; a part of a longer
  line it may not list. The same words in another role or
  at another time (a beat's performance a card also describes, a shot that
  ends as it started) are never touched. `video-prompt.json` keeps every
  field as filed.
- It points to likely repeats and cuts none of them: the sheet's "Said
  more than once?" lists texts that share most of their telling words, with
  every place they stand (`model.near_repeats`). It finds shared words, not
  shared meaning: some of what it lists is no repeat, and a repeat in
  quite other words is not listed.
- The camera reads as plain shot descriptions (framing, move, lens,
  focus, light), with no field names, no reasons, no scene ids and nothing
  a field leaves empty; a beat's move that runs on says how far.
- It warns, on the sheet and in `warnings`, when the piece runs over 45
  seconds or under 3 and when the model prompt is over Kling 4.5's limit: English
  (ASCII) characters divided by 52,000 plus all others divided by 22,000
  is at most 1. The sheet gives the share it takes, and `target` on the
  record does too.
- It gives the draft's length in characters, not bytes (`characters` in
  `--json` and on the record), and warns when it is outside the 4,000 to
  7,000 aimed for, whatever `max_chars` is. That is a guide, never a
  limit: a short piece may need less. The warning past it, or past a
  `max_chars` your person set, names the steps: the final pass first; and
  when its copy is still over, your person's words with `bungo feel`, then
  `bungo rewrite ... --from-rewrite <rewrite id>`, whose writer is told the
  length to aim for.
- A warning on the sheet speaks to your person. The same warning with the
  commands is printed for you above it, and stands in `warnings`.
- It gives the longest camera text (`camera_longest`: where it is and
  its length, as the script gives it). With `max_camera_chars` set, each
  longer camera text is a warning.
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

## 4. The final pass (you): required, every time

The draft repeats itself wherever the script does. The final pass is the
step that mends it, and its filed copy is the only text your person may
paste. Make it for every prompt, also when you find nothing to cut: then
file the draft unchanged.

1. Copy `video-prompt.md` to a file of your own. Never edit the evidence.
2. Read the sheet's "Said more than once?" and go through every line of it:
   do the places mean the same? Then read the copy once from top to bottom
   for the repeats bungo cannot find. Cut:
   - what is said twice in other words. Keep it where it is most exact: a
     look in the art direction or the card, not in each shot; a rule of the
     light, the space or the hands after 全片一致：, not in each shot; an
     action in the beat, not in the picture that sums the beats up; a prop's
     rule on its card, not in a negative;
   - what the model cannot use: an explanation, a reason, a label for
     people, praise or mood with nothing to see ("cinematic"), a setting
     such as the resolution.
3. Only cut, and only whole sentences. The prompt is prose, so a sentence
   goes whole or stays as it is: never take a word or a half of one out, and
   never reword, add, merge or reorder. Each line stays a line.
   - Every header stays, and so does every shot's line: after its "5–10 s："
     at least one sentence is left, and better all that its moment needs.
   - Never cut: the opening sentence, your person's anchor, a card, a spoken
     line, text on screen, the sentence on what is spoken, "不要字幕。" and
     "不要背景音樂。".
   - A negative of the piece's own is a sentence of the last line, and may go.

   What is at one moment is no repeat of what holds all along: a face that
   goes still again after a fright is an event, so leave it. A silence, a
   pause and the reaction after a line are where a gag lands: leave them.
   The sheet may list a place the draft no longer has (a camera's reason, a
   card's expression): there is nothing to cut there. When you are not sure
   a sentence adds nothing, keep it.

4. File the copy:

   ```text
   bungo video-prompt --story <id> --final <video-prompt id> --text-file <your copy>
   ```

   bungo checks that it is the draft with cuts only and that what is never
   cut is there, and refuses it otherwise (exit 1, `final_pass_invalid`,
   every problem named, nothing written). It prints the copy's length in
   characters beside the draft's, and every cut. Then it writes
   `final-prompt.md` beside the draft, in
   `story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/`,
   with a `video-prompt-final` record. A later copy for the same prompt is
   `final-prompt-2.md`, and so on; the output and the record (`evidence`)
   name the file. `--dry-run` checks and counts, and writes nothing. Until
   a copy is filed, `bungo next` says so.

   The check is of the structure and the words, not of the meaning. It
   cannot tell that a sentence you cut was the gag, that the next one leaned
   on it ("他" with nobody named before), or that two places you took for one
   were two. That judgment is yours: read the filed copy once as the model
   will. A prompt filed before 0.24.1 is in another format: run the command
   again for its rewrite first.

5. Tell your person the copy's length and what you cut.

When the copy is still over the length, or something is missing (a
punchline part no shot shows), cuts cannot mend it: show your person, record
their words with `bungo feel`, write it again with `--from-rewrite`, and
come back here with the new prompt.

Then show your person the alignment sheet, talk through its warnings and
its punchline, and give them the latest filed copy, by the path bungo printed,
as the one text to paste.
When the output says the copy is not to be pasted yet (the piece or the
prompt is outside what Kling 4.5 takes), do not hand it over: say why.
They paste it into Kling 4.5 themself and set the duration there: the
setting decides the length, not the text. A piece over 45 seconds or
under 3 has no such setting: it has to be shortened or split, or made
longer, first. What comes back can be
recorded as production: `bungo production handoff` and `build` (procedure
`production`).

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
