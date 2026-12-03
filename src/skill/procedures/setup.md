---
name: bungo-setup
description: Start a bungo project or a new story, and get it ready for a first round.
---

# Setup

## A new project

```text
bungo init --story <id> [--brand <id>] --topic "<what the piece is about>" [--material <path>]... [--genre <id>] [--max-rounds <n>]
```

`init` lays out `story-rules/`, a first story and the host config, and
prints what is still to fill in. With `--brand`, the first story gets that
brand and a missing `story-rules/layers/brand/<id>.json` gets a minimal stub;
an existing layer is never overwritten. It names no model. Before
`bungo draft` can run, the project needs (see the reference `settings`):

- filled routes for `copy.writer` and `copy.reviewer`, not `init`'s empty placeholders;
  with `modules.outline` on, also `outline.writer` (and `outline.reviewer` on the
  staged path): `outline.*` and `script.*` routes do not inherit `copy.*`, and a
  bare `writer` or `reviewer` key applies to that role in every stage;
- a round cap, `"review_loop": {"max_rounds": <n>}`;
- a goal from `bungo setup goal` or `bungo goal --story <id>`;
- a topic or material, from `bungo story topic` or `bungo story add-material`;
- with the fill step on, a route for `copy.researcher` and the fill caps.

Voice and the scoring standard are not required for `draft`.

Ask your person for the routes and caps, and write their choices into
`story-rules/layers/shared.json`. Record the goal as below, then run `bungo lock` and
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

At a terminal, `init` may ask: "Record the project's default goal now? It is
five short answers." The person can skip it and run `bungo setup goal`
later at a terminal, or give this piece's goal through `bungo goal`.

A round is written for a goal: who the piece is for, what they should do,
and what they take away. It is your person's to say. Ask them the three
questions, and relay each answer word for word:

```text
bungo goal --story <id> --relayed-from chat --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"
```

An answer they do not give for this piece stays the project's default goal,
when the project has one. Without any goal `bungo draft` refuses
(`goal_missing`).

A goal takes no `--verbatim` (`goal_takes_answers`): put their exact words
for each question in its own flag, one per question. When they say more
about the piece than the three answers, save their exact words in a file and
attach it as material:

```text
bungo story add-material --story <id> <file> --kind direction
```

## Project setup that is the person's part

`bungo setup status` says where project setup stands. You may run
`bungo setup status`, `bungo setup lint` and `bungo setup assist <task>`
(then `bungo collect --run <id>`); what an assist run writes is a proposal.

`bungo setup goal`, `voice`, `keep`, `choose`, `log`, `decide`, `standard`
and `principles` record your person's own choices. None of them is needed
for a first round once the story has a goal.

`voice`, `keep` and `decide` are one answer each. Show your person what the
command is about (the voice, the flagged sentence from `bungo setup lint`,
the contradiction from `bungo setup status`), ask them, and relay their
exact words, never a summary, a tidied version or your own wording:

```text
bungo setup voice  --skill <id> --relayed-from chat --verbatim "<their words>"
bungo setup keep   --sentence <sha256 prefix> --relayed-from chat --verbatim "<their words>"
bungo setup decide --flag <id prefix> --relayed-from chat --verbatim "<their words>"
```

`setup goal`, `choose`, `log`, `standard` and `principles` take several
answers in a row and still need your person at a terminal. Tell them the
command and stop.

The staged path's gates work the same way:

```text
bungo approve --story <id> --gate <gate> --relayed-from chat --verbatim "<their words>"
```

## Check before the first round

```text
bungo next --story <id>
bungo draft --story <id> --dry-run
```

The dry run prints everything a round is assembled from and starts nothing.
