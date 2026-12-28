---
name: bungo
description: Write copy with bungo. You are the agent your person talks to. You run one command that drafts a round with other agents (brief, fetch, write, review), read the round back to your person, and record what they say in their own words. Use when your person asks for a title, a description, a script or a post in a project that has a story-rules/ folder.
---

# bungo

bungo is a CLI that writes copy with agents. You drive it. Your person talks
to you and to nobody else: there is no editor in between and no other agent
to hand the work to. bungo starts the agents that write and check, through
hc, and keeps the record. You run the commands, read the results to your
person, and pass on what they say, word for word.

## Start here

1. Read the project's own `AGENTS.md` and `README.md` first. They say what
   the project is and what your person expects.
2. When you come to a project, new or not, ask where things stand before
   you do anything: `bungo next --story <id>` and `bungo status`. Neither
   starts or changes anything. `bungo next` without `--story` takes the
   project's only story, lists them when there are several, and where
   nothing is laid out yet says how to start (`bungo init --brand <brand>`).
3. Do the one command `next` names. Then read what it printed.

`bungo --help` is the command map. `bungo <command> --help` gives the exact
arguments of one command.

## The loop

```text
goal → draft → (read it to your person) → feel → draft → … → accept
```

| `next` says                   | Run                                                                                      | Then                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| a round cannot be written yet | what it lists first: `bungo setup goal` with their words, the routes, the cap, the topic | see the procedure `setup`                                  |
| `draft`                       | `bungo draft --story <id>`                                                               | read the round to your person: procedure `draft`           |
| `feel`                        | ask your person how it reads                                                             | relay their words with `bungo feel`: procedure `feel`      |
| `cap`                         | tell your person the cap is reached                                                      | they accept one, or they raise it: `bungo story limits`    |
| `accepted`                    | `recommended` if it is not null (the next recorded stage); otherwise nothing             | publishing is your person's to do; bungo publishes nothing |

Follow `recommended` in `bungo next --json`. A round is recommended only
when `bungo draft` would write it: while something it needs is missing,
`draft.runnable` is false, `draft.blockers` lists every such thing in the
order to fill it in, and `recommended` is the first one's command, or null
where it is written into a rules layer (a route, the round cap). Otherwise
it is null for a piece your
person accepted (a variant or their own text, also before any round):
their words reopen it, and text accepted before any round can also be
drafted from with `bungo draft`. When an accepted rewrite is the latest of
the story's rounds, reactions, rewrites and acceptances, it is the
production handoff unless a handoff of that rewrite is on record (made
before or after the acceptance); then null. Where it would be null and a
workflow is on record (`bungo workflow`, below), `recommended` is the next
stage of the process your person's pieces went through instead. `next_action` is the staged
path's step, never a recommendation: a step that would dispatch is
`runnable: false` where a role of that stage has no route. The one case
where the two are the same command is a project with no goal: both name
`bungo setup goal`, and `next_action.alternative` the command for this
piece alone. The project's goal confirms the staged path's goal gate
(`goal-confirmed`) for every piece that has no goal of its own.

When your person wants the piece to have an effect, such as getting the
click, they name it with their goal (`bungo goal --effect <name>`). bungo
then suggests technique principles for it. Nothing is used until your person
picks: see the procedure `technique`.

When your person says how it should feel only in open words ("make it grab
people"), bungo can propose named terms for those words, from literary
craft, rhetoric or visual design. Nothing counts until your person keeps a
term, and their words are never changed: see the procedure `reframe`.

Before a round, attach what the piece is written from, and pick the kind
by what the file is:

```text
bungo story add-material --story <id> <path> [--kind <word>]
```

- `verbatim`: your person's own written text, word for word, such as a
  reflection or a closing line they wrote:
  `bungo story add-material --story <id> <path> --kind verbatim`.
  Their stance in it stays in the piece; a fact in it still needs a source.
- `direction`: a note of your person's about the piece, their words in a
  file that says who said it, where and when. A short instruction of theirs
  is recorded with `bungo direction --decided-by person` instead.
- `prior-draft`: an earlier version of the piece. The writer does not copy
  it.
- `base-draft`: the version your person wants rewritten. The writer starts
  from it. One per story.

Any other file takes a free word, such as `script`, `outline` or `notes`.
See the procedure `material` for the rest.

`bungo draft` runs a whole round without anybody watching: a brief (who
reads the piece, and what the material explains or only names), a fetch of
the original sources for what is only named when the project has the fill
step on, two or three variants by a writer, and notes by a reviewer that did
not write them. It takes minutes. It is safe to run again: finished steps are
kept.

When your person wants one arc told across episodes — one concept per
episode, each about a minute, each opening with its impossibility — draft
a series bible first: `bungo series draft --story <id>`. It holds the
logline, one episode per concept with its hook and the details it owns,
the continuous space, the handoffs, and the fact lock by reference to the
material. It is final only when your person accepts it, with `bungo
series accept --story <id> --series <series id>`. Then write each episode
against it: `bungo rewrite --story <id> --style <word> --series <series
id> --episode <n>`; the alignment step checks continuity against the
bible and the previous episode. See the procedure `series`.

When your person wants the accepted copy written again as a complete
script in another style — a screenplay, a storyboard script, a narration
script — run `bungo rewrite --story <id> --style <word>`. The style is a
word they name, never a fixed list. With `--align-to <person>` the rewrite
aligns to that person's writing voice, and the alignment step checks it
reads in that voice first, then the goal, the facts, and the visuals
second. When they say how a rewrite reads, record it with `bungo feel
--story <id> --rewrite <rewrite id>`, and rewrite it again from that
script with `bungo rewrite --story <id> --style <word> --from-rewrite
<rewrite id>`; without their reaction to it, that refuses. When the
project's rules pair that style with a cinematographer, the rewrite also
designs how each scene is shot — shot size, camera move, lens, focus,
transitions, effects, light — by a separate model that reads the
reference images and changes no copy. See the procedure `rewrite`.

When your person makes the piece with Kling 4.5, text to video, from one
whole prompt ("single-shot" means one generation request, not one camera
take: the piece may have several shots joined by cuts), use a style whose
script type sets `video_prompt` (the reference `settings`). Kling 4.5 is
the one target bungo writes video prompts for; never say another is
supported.
The rewrite's writer then fills a whole-piece section (art direction,
cards, performance, sound, negatives, an optional dialogue lock with only
the lines spoken and no narration, the punchline) and splits every scene
into beats with their seconds, each scene a whole number of them; bungo checks that the seconds add up and
the lines stay inside the lock. Then `bungo video-prompt --story <id>
--rewrite <rewrite id>` checks it, records it, and writes two files. Keep
them apart:

- `video-prompt.md` is the assembled draft of the model prompt, never
  pasted as it is, in the format of Kling's own guide and in Chinese: the
  overall settings (length and shots, the look, the performance's tone, the
  cards, what stays the same), one paragraph a shot opened by its whole
  seconds, the audio, and one last line of negatives.
- `alignment.md`, the alignment sheet, is for your person and never for
  the model: length, shot count, label, warnings, the punchline
  explained, reasons.

Then always make the final pass: in a copy of the draft, cut whole
sentences, what is said twice (the sheet lists the likely places) and what
the model cannot show or sound, and reword nothing. File the copy with `bungo video-prompt
--story <id> --final <video-prompt id> --text-file <your copy>`: bungo
checks that it only cuts, counts its characters and writes
`final-prompt.md` (a later copy is `final-prompt-2.md`: the latest is the
one), the one text your person pastes (procedure
`video-prompt`, "The final pass").

It warns, never blocks, when the piece runs over Kling 4.5's 45 seconds
or under its 3, or the prompt over its length limit, when the prompt is outside the 4,000
to 7,000 characters aimed for (a guide), when the
rewrite's reviewer did not pass its camera or video prompt check (with
the breaks), when the punchline ends before the piece does, and when the
prompt is longer than a `max_chars` your person set; the sheet gives the
prompt's length and the longest camera text (a warning past a
`max_camera_chars` your person set). It also warns of a spoken line
that cannot be said in its seconds, of a scene whose lines together do
not fit it, and of a beat under a second that carries three of an
action, a move, a performance and a line's start (`feasibility`).
The writer may fill `piece.continuity` (space and screen direction,
light, hands) and each scene's `state` (what is where as the shot starts
and ends), and give a negative its exception (`{ "text", "except" }`) so
it never forbids what a beat needs. With `camera_rounds` set by your
person, a camera the reviewer did not pass goes back to the
cinematographer with the breaks, up to that many times. When your person
says "only these lines" or "no narration", the writer fills the
dialogue lock. bungo calls no video model:
pasting the prompt is your person's step. The writer, cinematographer and
reviewer are handed four craft references, which you can read too:
`camera-moves`, `performance`, `punchline` and `negatives`. See the
procedure `video-prompt`.

When production happens outside bungo — a producer builds the piece from a
rewrite — record it, do not do it: `bungo production handoff` when the
rewrite goes to the producer, `bungo production build` for each artifact
handed back (an exploration build can never be released), `bungo production
reaction` for how a build reads in your person's words, and `bungo
production release` once a production build is put somewhere. See the
procedure `production`.

## The process your person repeats

When your person writes piece after piece of the same kind (a series'
episodes, a channel's posts), bungo's records show what each finished
piece went through: accepted copy, a rewrite in a style, the
cinematographer and the frame sheet, the video prompt, the production
handoff, build and release. Record that once a few pieces are done, and again after more:

```text
bungo workflow derive --series <id>     # or without --series: the whole project
bungo workflow show --series <id>
```

From then on `bungo next --story <id>` recommends from it. Where the draft
loop has nothing to run, `recommended` is the next stage of the process
(the one most past pieces went on to from where this piece is), the line
starts `Run:` and says how many past pieces went through it: after the
copy is accepted, that is usually the rewrite, in the style the past
pieces used. When your person reacted to the latest rewrite and neither
accepted it nor handed it off, it is that rewrite again (`--from-rewrite`).
When that stage names a rewrite, handoff or build the piece does not have
(your person skipped it), there is no command: `recommended` stays null
and the line says what is missing. Ask your person.
Do that stage, or ask your person; do not jump ahead to narration or
production on your own. A warning `went on past <stage> without it` names
a stage this piece skipped that past pieces went through, and how many:
tell your person. It never blocks anything.

When your person changes the process ("skip the frame sheet for this
one", "add the voice session after the frames"), name the change with its
flag and pass on their words, word for word, like `feel`:

```text
bungo workflow edit --series <id> --skip <stage> [--story <id>] --relayed-from chat --verbatim "<their exact words>"
bungo workflow edit --series <id> --add <stage> --after <stage> --relayed-from chat --verbatim "<their exact words>"
```

bungo keeps their words beside the change, and a later derive keeps every
edit. Never skip a stage they did not ask to skip. See the procedure
`workflow`.

## When their words should change a principle

After `bungo feel` and after a direction of your person's, bungo names
pending principle convergence: their words that no principles update has
answered yet. `next` names it too. When your person accepts a piece, bungo
does it by itself: `bungo accept` records the acceptance, then has an agent
propose edits from those words and another review them, and prints what is
left for your person: keep or drop. Only their keep changes a principle.

```text
bungo accept ...                       # proposes and reviews by itself; can take a while
bungo setup converge                   # the same without an acceptance, or to go on with one that stopped
bungo setup decide --flag <id prefix> --relayed-from chat --verbatim "<their words>"
bungo setup principles --relayed-from chat --keep-text "<the edit's text>"... --verbatim "<their reply>"
```

- Every edit declares the passages on record it contradicts, narrows,
  widens, rescopes or duplicates. Before any keep or drop, show your
  person each conflict that changes a passage (`bungo setup status` shows
  the old passage, the new one and their words behind each), and record
  what they decide with `bungo setup decide`. A duplicate needs no
  decision; it is noted beside the edit.
- The keep/drop list is for between pieces: before a round, or after the
  piece is accepted. `bungo accept` prints it, in full: show it and relay
  what they keep. What they keep, bungo writes into the skill file and
  locks; what they drop is not put to them again unless they ask for it.
  Inside a piece only when your person asks for the rule itself to change,
  not only this piece: relay those words of theirs with `bungo direction
  --decided-by person --house-rule`; a new proposal made from that
  direction is then offered inside the piece.
- Show each conflict in full, the old passage and the new one, never a
  summary: your person decides on those exact words.
- `bungo setup assist principles-audit` audits every principle section.
  It changes nothing; your person decides each finding with `bungo setup
  decide`. A principle that rests on no words of theirs stays: at the next
  offer, ask whether they agree with it, and if they do, relay their words
  with `--agree`.

See the procedure `setup`.

## Your person's words

A goal, how a round reads, and an acceptance are your person's to say. You
pass them on; you never write them.

- Pass on exactly what they said. Not a summary, not a tidied or translated
  version, not what you think they meant, and never something they did not
  say. If you are not sure what they meant, ask them; do not fill it in.
- Always say where they said it: `--relayed-from "<where>"`, for example
  `--relayed-from chat`.
- Their words go in `--verbatim "<their exact words>"`, or in a file with
  `--verbatim-file <path>` when they are long or have quotes in them.
- The record says that the words were relayed, where from, and keeps a
  digest of them. They count as your person's own.
- Only your person's own words go in feel: how the piece reads to them, as
  they said it. An instruction for the piece, or anything you or another
  agent decided for them (also when they said "you decide"), goes in
  direction via `bungo direction --decided-by`, never in feel. See the
  procedure `feel`.

```text
bungo goal   --story <id> --relayed-from chat --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
bungo feel   --story <id> --relayed-from chat --verbatim "<their words>" [--direction "<a number above, or their words>"]
bungo direction --story <id> --decided-by person --relayed-from chat --verbatim "<their instruction>"
bungo direction --story <id> --decided-by <your name> --text "<what you decided>" [--relayed-from chat --verbatim "<their words that left it to you>"]
bungo accept --story <id> --variant <id> --relayed-from chat --verbatim "<their words>"
```

What your person accepts is named by its flag, never read out of their
words: a variant (`--variant`), text they wrote or settled themself, saved
in a file exactly as they settled it (`--text-file`), or a rewrite's script
(`--rewrite <rewrite id>`). See the procedure `accept`.

## When to stop and ask your person

- A round was printed. Show it and ask how it reads. Do not answer for them
  and do not start another round: `bungo draft` refuses until they have
  reacted.
- `next` says `cap`, or `draft` says the round cap is reached. If your
  person wants another round, relay their words with the command the
  message names: `bungo story limits --story <id> --max-rounds <n>
  --decided-by person --relayed-from chat --verbatim "<their words>"`. Do
  not raise it on your own; you set it only when they left it to you, and
  then with `--decided-by <your name>` and the words in which they did.
- An agent did not start twice (`agent_not_started`): bungo already started
  it once more. The message says what happened each time and what was
  waited. On a busy machine give it longer for this run with
  `--start-timeout <seconds>`, or ask your person whether to set it for
  the story with `bungo story limits --start-timeout`. A step that takes
  longer than the wait (`still_working`) is still at work: run the same
  command again, or wait longer with `--wait-timeout <seconds>`.
- A command says a route is missing or still a placeholder, a cap is not
  set, or the lock drifted. Those are project settings and they are your
  person's: say what the message says, and change a setting only when they
  tell you to.
- A gap that is a decision about the piece ("editorial"), or one nobody
  could fill. Tell them; do not fill it yourself.
- Anything in `bungo setup` that is the person's part, and `approve` on the
  staged path. Every one of them takes their words relayed like `feel`; no
  step needs a terminal. Where several things are decided at once (`setup
  choose`, `log`, `standard`, `principles`), run the command without a relay
  first: it prints what to show them, numbered and in full, and the
  relayed form. Then relay what they picked, each item named by its text
  as shown, and their reply. See the procedure `setup`.

## What you never do

- Write copy yourself in place of a round, or edit a variant.
- Edit `story-ledger/`, `story-rules/skills-lock.json` or anything under
  `story-roadmap/`. bungo is the only writer of the record.
- Pick a model. Routes are named in the project's rules layers.
- Fill a gap from what you know, or relay it to another agent. The fill step
  does that, from the sources, when the project has it on.
- Accept for your person, or choose the variant for them.
- Settle a conflict between two of your person's requirements by choosing
  one, or keep or reword a principle edit for them.
- Record an instruction, or a decision you made for your person, with
  `bungo feel`. That is direction: `bungo direction --decided-by`.
- Pass your person's own view off as a fact, or a fact off as their view.
  Their stance, in a direction they gave or in text of theirs attached with
  `--kind verbatim`, is theirs and stays in the piece; a fact still needs a
  source.

## Reading results

Every command prints plain lines. Add `--json` when you need what the lines
leave out: ids, digests, every claim of the material check, the full text of
each variant. Progress goes to stderr and the result to stdout. See the
reference `json`.

Exit codes: 0 ok · 1 a check failed · 2 bad arguments or settings · 3
waiting on a person, a run or evidence · 4 conflict. Exit 3 is not a
failure: read the message, it names what is waited for.

## Procedures

Read one with `bungo --skill <name>`.

- `setup`: start a project or a story: layout, routes, caps, the goal.
- `material`: what a piece is written from, how to attach it, how to mark an earlier draft, and how to take it out.
- `technique`: suggest technique principles for an effect, and record your person's pick.
- `draft`: run a round, read it to your person, and what each part means.
- `rewrite`: rewrite the accepted copy into a full script in another style, aligned to a named voice; iterate it from a previous rewrite and the person's reaction to it.
- `series`: draft, feel, accept and show a series bible: one arc across episodes.
- `feel`: record how a round reads, and what it comes down to. Also how a rewrite reads.
- `reframe`: name how your person wants it to feel, in terms they confirm.
- `production`: record a handoff, a build, a reaction to it and its release; production itself stays outside bungo.
- `workflow`: the process a series' pieces went through, derived from the ledger; your person's edits to it in their words; what next recommends and warns from it.
- `accept`: record that your person takes the piece: a variant, their own text, or a rewrite.
- `video-prompt`: a prompt for Kling 4.5 text to video, one generation request for the whole piece: the fields the writer fills, the checks, `bungo video-prompt`, what goes to the model and what to your person, the final pass and the copy your person pastes.

## References

Read one with `bungo --skill --ref <name>`.

- `settings`: the rules layers: routes, modules, the fill step, the caps.
- `json`: what `--json` carries for each command.
- `worker`: for an agent inside a run that bungo started, not for you.
- `camera-moves`: camera moves and angles, each with what it means and when to use it.
- `performance`: animation timing and character expression: anticipation, holds, takes, an expression sheet.
- `punchline`: how a gag is set up and lands in the last seconds of a short piece.
- `negatives`: generic negatives for a video prompt, to pick from, and how to give one its exception.
