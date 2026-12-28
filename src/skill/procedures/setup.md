---
name: bungo-setup
description: Start a bungo project or a new story, and get it ready for a first round.
---

# Setup

## A new project

```text
bungo init --story <id> [--brand <id>] --topic "<what the piece is about>" [--material <path>]... [--genre <id>] [--max-rounds <n>]
```

`init` lays out `story-rules/` (with a `skills-lock.json` for the skills on
disk, none yet), a first story and the host config, and
prints what is still to fill in. With `--brand`, the first story gets that
brand and a missing `story-rules/layers/brand/<id>.json` gets a minimal stub;
an existing layer is never overwritten. It names no model. Before
`bungo draft` can run, the project needs, in the order `init` prints and
`bungo next` names what is still missing (see the reference `settings`):

- a goal from `bungo setup goal` (the project's, for every piece) or
  `bungo goal --story <id>` (one piece's own);
- filled routes for `copy.writer` and `copy.reviewer`, not `init`'s empty placeholders;
  with `modules.outline` on, also `outline.writer` (and `outline.reviewer` on the
  staged path): `outline.*` and `script.*` routes do not inherit `copy.*`, and a
  bare `writer` or `reviewer` key applies to that role in every stage;
- a round cap, `"review_loop": {"max_rounds": <n>}`;
- a topic or material, from `bungo story topic` or `bungo story add-material`;
- with the fill step on, a route for `copy.researcher` and the fill caps.

Nothing more is needed for principles. Each time your person accepts a
piece, `bungo accept` has the project's reviewer route propose some from
what they said, and review them in a run of its own. Do not ask them for a
route for it. Optional: `setup.writer` in the shared layer has another agent
or model propose; `setup.reviewer` has another one review, and propose too
when `setup.writer` is not set. For the other tasks of `bungo setup assist`
see the reference `settings`.

Voice and the scoring standard are not required for `draft`.

Record the goal as below. Ask your person for the routes and caps, and
write their choices into `story-rules/layers/shared.json`. `bungo next`
says what is left after each (`draft.blockers` in `--json`), and
recommends `bungo draft` only when nothing is. Run `bungo lock` once
skills are registered, and
`bungo draft --story <id> --dry-run` to see what would be assembled.

## A new story in a project that exists

```text
bungo story add --story <id> --topic "<what it is about>" [--material <path>]... [--kind <word>] [--brand <id>] [--series <id>]
bungo story brand --story <id> --brand <id>
```

`story add --brand` attaches a brand to a new story; `story brand` sets or
changes it on an existing story without a terminal. For `story brand`, the
layer `story-rules/layers/brand/<id>.json` must already exist.
`bungo init --story <id> --brand <id>` can also add a story to an existing
project, but needs that layer and creates no stub there.

## Existing skill folders

Register one small folder per skill in `story-rules/skill-sources.json`.
`root` names a configured root, `path` the skill folder within it, `entry`
its file (default `SKILL.md`), and `axis` is `route`, `style`, `principles`
or `persona`. The `settings` reference has the full JSON shape.

If a kit must stay where it is, link its needed files into a small folder:

```bash
mkdir -p skills/voice
ln -s ../../brand/kit/README.md skills/voice/README.md
ln -s ../../brand/kit/host.md skills/voice/host.md
```

With root `kit` at `skills`, the matching skill-sources entry is:

```json
"house/voice": { "root": "kit", "path": "voice", "entry": "host.md", "axis": "style" }
```

The entry must resolve to a regular file. Symlinks to regular files inside
the project are followed; links outside the project, to directories or
special files, dangling links and loops are refused. Packets freeze the
content as regular files at the links' paths. Keep data files (json,
keyword lists, About paste), dated logs and binaries (png, mp4) out:
`bungo lock` and the packet copy everything in the folder. Do not register
`path: "."` for a whole kit. Missing relative file links warn at lock time.

Put brand-specific skills in the brand layer: `house/principles` in
`skills.principles`, `house/voice` in `stages.copy.skills.style`,
`stages.script.skills.style` and `stages.social.skills.style`, and
`house/youtube-ops` in both `stages.copy.roles.writer.skills.route` and
`stages.copy.roles.reviewer.skills.route`. The reviewer judges titles,
descriptions and tags against that route skill too. Shared holds only
what applies to every brand. Run `bungo lock` and review the diff.

`bungo setup lint --skill <id>` checks a style (voice) skill. Other axes
warn and flag nothing: never, always and model names are normal in
principles and route skills. An id that is not registered in
`story-rules/skill-sources.json` is refused (`unknown_skill`), with the
closest registered ids. `bungo setup status` lints only a voice that is
confirmed or named with `--skill`, and says so when there is none.

## The goal

A round is written for a goal: who the piece is for, what they should do,
and what they take away. It is your person's to say. No step needs a
terminal: ask them the questions, and relay each answer word for word,
never a summary, a tidied version or your own wording.

For the whole project, once: the channel, the language and the three
answers. `bungo next` names this form first when neither the project nor
the story has a goal, and it confirms the goal of every piece that has
none of its own, in the draft loop and on the staged path.

```text
bungo setup goal --relayed-from chat --channel "<their words>" --language "<their words>" --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
```

The language is a locale code or the language's name (`en-US`, `zh-TW`,
`English`, `繁體中文`); their words are kept as given. If your person has
not answered everything yet, relay what you have: the goal is not recorded
(`goal_incomplete`), the answers given are kept word for word in
`story-rules/setup/goal-partial.json`, and the refusal names what is
missing and the form that relays only that. Ask them for the rest, relay
it, and the goal is complete; never fill an answer in yourself. Each relay
keeps its own source, digest, time and the answer keys it still supplies;
replacing one answer changes only that answer's attribution. The
command ends with what comes next: `bungo draft` for the project's only
story when nothing a round needs is missing, else what is missing. At the
effective round cap it points to `bungo next --story <id>`.

For one piece, when it is for someone else than the project's default:

```text
bungo goal --story <id> --relayed-from chat --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
```

An answer they do not give keeps what is already there: for a piece, its own
earlier answer, or the project's default goal when the piece has none; for
the project, its goal on record. So a goal given again with only a new
takeaway keeps the piece's audience and action. When there is none to keep,
it is refused (`goal_incomplete`). To go back to the project's default for
one answer, relay that answer in the person's words. Without any goal
`bungo draft` refuses (`goal_missing`).

Words that do not fit a flag (several lines, quotes) go in one JSON file
with `--verbatim-file <file>`, each answer under its flag's name. The file
must hold every answer: three for `bungo goal`, five for `bungo setup goal`.

```json
{ "audience": "<their words>", "desired-action": "<their words>", "takeaway": "<their words>" }
```

A goal takes no `--verbatim` (`goal_takes_answers`). When they say more
about the piece than the answers, save their exact words in a file and
attach it as material:

```text
bungo story add-material --story <id> <file> --kind direction
```

At a terminal, `init` may also ask: "Record the project's default goal now?
It is five short answers." That is a convenience for a person who is there;
the relayed `bungo setup goal` above does the same.

## Project setup that is the person's part

`bungo setup status` says where project setup stands. You may run
`bungo setup status`, `bungo setup lint` and `bungo setup assist <task>`
(then `bungo collect --run <id>`); what an assist run writes is a proposal.

`bungo setup goal`, `voice`, `keep`, `choose`, `log`, `decide`, `standard`
and `principles` record your person's own choices. None of them is needed
for a first round once the story has a goal, and none needs a terminal.

`voice`, `keep` and `decide` are one answer each. Show your person what the
command is about (the voice, the flagged sentence from `bungo setup lint`,
the contradiction from `bungo setup status`), ask them, and relay their
exact words:

```text
bungo setup voice  --skill <id> --relayed-from chat --verbatim "<their words>"
bungo setup keep   --sentence <sha256 prefix> --relayed-from chat --verbatim "<their words>"
bungo setup decide --flag <id prefix> --relayed-from chat --verbatim "<their words>"
```

A contradiction the person already decided is refused (`flag_decided`,
exit 2) with their earlier decision and its id. When they change their
mind, relay their new words with `--supersede`: the new decision is
current and the earlier one stays on record as superseded. A second
revision supersedes the current one. A flag whose sentence was reworded or
removed can still be decided or revised by the id `bungo setup status`
showed for it.

```text
bungo setup decide --flag <id prefix> --supersede --relayed-from chat --verbatim "<their words>"
```

`choose`, `log`, `standard` and `principles` decide several things at once,
from a proposal that passed its independent review. Two steps:

1. Run the command with no relay, for example `bungo setup choose`. With
   nobody at a terminal it records nothing and prints what your person
   decides on, each item numbered and with its full text (sample lines,
   entries, edits, standards and their bars), and the relayed form
   (`needs_person`; `--json` has the items in `error.details.items`, each
   with its `text`). Show all of it to your person, as printed.
2. Relay what they picked, each item named by its text, and their reply
   word for word in `--verbatim`. The text of an item is what follows its
   number, up to the first line marked with a dot; copy it as it was
   shown (from `items[].text` with `--json`). bungo matches it against the
   latest reviewed proposal and records the picks only if every one names
   exactly one item there. Never pick for them, and never relay a pick
   without their reply.

```text
bungo setup choose     --relayed-from chat --pick-text "<the line's text>"... --verbatim "<their reply>"
bungo setup log        --relayed-from chat [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<the direction in their words>"]... --verbatim "<their reply>"
bungo setup standard   --relayed-from chat --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their reply>"
bungo setup principles --relayed-from chat [--keep-text "<the edit's text>"]... [--edit-text "<the edit's text>=<their wording>"]... --verbatim "<their reply>"
```

The text is matched exactly, apart from spacing and line breaks: no
abbreviation, no part of it, no change of case. A number or an id is not
taken. When the text names no item (`pick_mismatch`) or two
(`pick_ambiguous`), nothing is recorded and bungo lists the items proposed
now: the proposal may have changed since your person saw it, so show them
the new items and ask again. Never re-pick for them from the new list.

What is not named is not chosen, as at a terminal: a pair not picked is set
aside, an entry not kept is not filed, an edit not kept is not made. When
they want none: `--pick-none` for `choose` and `standard`, `--no-entries`
for `log` and `principles`. For a standard, name every one of its bars
once: `--keep-text` when it stays as shown, `--drop-text` when it goes,
`--edit-text` with their own pass criterion (`bar_not_named` otherwise). A
relay that names no choice is refused (`decision_required`), and so is a
choice named without a relay (`relay_needs_source`).

The staged path's gates work the same way as `voice`:

```text
bungo approve --story <id> --gate <gate> --relayed-from chat --verbatim "<their words>"
```

## Principle convergence

When your person's words should change a principle, bungo says so after
`bungo feel` and after a direction of theirs, and in `next` and `bungo
setup status`: their words no principles update has answered yet. Those
words are their reactions, the points they confirmed from them, their
directions (`bungo direction --decided-by person`, never an agent's), what
they said on accepting a piece, and their decisions on audit findings.

When they accept a piece, bungo does steps 1 and 2 by itself and prints
what is left for them (see the procedure `accept`). `bungo setup converge`
does the same at any time, and goes on with one that stopped: it takes up a
run under way, has a proposal reviewed, or makes a new one. When something
it needs is missing it says all of it at once and starts no agent; in a
project with no principles file both lay out an empty one. It never makes a
second proposal while one waits for their answer, and never reads the same
words twice when they led to nothing.

1. The proposal (`bungo setup assist principles`, then `bungo collect --run
   <id>`, one step at a time). An
   agent proposes edits that rest on those words. Every edit declares the
   passages on record it contradicts, narrows, widens, rescopes or
   duplicates, and where it claims to hold (project, brand, genre, series
   or story). bungo looks every quoted passage up; one it cannot find
   rejects the proposal.
2. The review (`bungo setup assist principles-review`, then collect it). Another agent
   gives each edit a verdict. An edit that fails is not shown to your
   person; the next proposal is given it with the findings, and their
   words that only it rested on stay pending. Edits linked by a conflict
   pass or fail together; one held back only because its linked edit
   failed says so.
3. A declared conflict that changes a passage goes to your person first.
   `bungo setup status` shows each one: the passage on record, the new
   requirement, and their words behind each, in full. Show it as it is,
   ask what they decide, and relay their words. A declared duplicate
   needs no decision and `bungo setup decide` refuses it.

```text
bungo setup decide --flag <id prefix> --relayed-from chat --verbatim "<their words>"
```

4. Then the same proposal is offered with `bungo setup principles`, as
   above, each conflicted edit next to their decision. They keep or drop
   each edit; which of two requirements stands is their pick, never read
   out of their decision. `--edit-text` rewords an edit in their words;
   an edit with a conflict, a linked edit or a removal can only be kept
   or dropped (`edit_locked`), and linked edits are named together
   (`linked_edits_split`). For a third wording, their own words lead to a
   new proposal.

What they keep is written into the skill file and locked by bungo, so the
next round is written with it; when that skill differed from the lock
before, it says so and leaves the lock to `bungo lock`. What they drop goes
to every later proposal and its review as dropped: the same edit is not
shown again unless words of theirs, quoted and looked up, ask for it now.

Offer step 4 between pieces: on a story with no round yet, or after the
piece is accepted. Inside a piece, bungo only says a proposal is drafted, unless your
person asked for the rule itself to change: then relay that direction with
`--house-rule` and their words that ask for it. Only a proposal made from
that direction after the mark, for this story, is offered inside the
piece; bungo says when a new proposal is needed for it. Marking a
direction that an update already answered makes it pending again. Your
person can run `bungo setup principles` at any time.

A proposal whose principle skills changed since, or whose words of the
person's were removed or revised since (`principles_inputs_changed`), is
refused by the review and by `bungo setup principles`; bungo then offers a
new proposal.

`bungo setup assist principles-audit` has a reviewer give every section of
every principle skill one verdict: coherent, scope too wide or too narrow,
contradicts or duplicates another passage, rests on no words of the
person's, or stale. It is given all the person's words on record, and a
conflict, scope or stale verdict comes before "rests on no words". bungo
checks that every section has one and that every quote is where it says.
It changes nothing. Your person decides each finding in their words with
`bungo setup decide`; that decision is an input of the next principles
proposal. A principle that rests on no words of theirs stays. At the next
offer, ask whether they agree with it; if they do, relay their words with
`--agree`, and they become its basis:

```text
bungo setup decide --flag <id prefix> --agree --relayed-from chat --verbatim "<their words>"
```

A finding they decided is not raised again until the wording or, for a
scope finding, the layers that compose the skill change. `bungo setup
status` says when the last audit ran and whether the principles changed
since. Good moments for one: after a convergence that declared a
conflict, and when a new series or genre starts composing an old
principle. bungo schedules none.

## Check before the first round

```text
bungo next --story <id>
bungo draft --story <id> --dry-run
```

The dry run prints everything a round is assembled from and starts nothing.
