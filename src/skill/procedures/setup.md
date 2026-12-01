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

Register an existing in-repo folder as a second root in
`story-rules/skill-sources.json`, alongside `house` at `story-rules/skills`.
The `settings` reference has the JSON shape: `root` names a configured root,
`path` is a small skill folder within it, `entry` is its file (default
`SKILL.md`), and `axis` is `route`, `style`, `principles` or `persona`.

One skill is one small subfolder with its entry. Do not use `path: "."` for
a whole brand kit with images and video: `bungo lock` records the whole
skill folder and the run packet copies it, assets included. Keep png, mp4
and other binaries outside it unless the skill needs them in the packet.

For example, put `house/voice` (voice and channel visuals/format) on `style`,
`house/principles` (quality floors) on `principles`, and `house/youtube-ops`
(title and YouTube step procedures) on `route`. Compose voice in the brand
layer's `stages.copy.skills.style`, `stages.script.skills.style` and
`stages.social.skills.style`; put shared principles and role-specific
procedures where they apply. Then run `bungo lock` and review the diff.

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

## Project setup that is the person's part

`bungo setup status` says where project setup stands. You may run
`bungo setup status`, `bungo setup lint` and `bungo setup assist <task>`
(then `bungo collect --run <id>`); what an assist run writes is a proposal.

`bungo setup goal`, `voice`, `keep`, `choose`, `log`, `decide`, `standard`
and `principles` record your person's own choices and still need them at a
terminal. Tell them the command and stop. None of them is needed for a
first round once the story has a goal.

## Check before the first round

```text
bungo next --story <id>
bungo draft --story <id> --dry-run
```

The dry run prints everything a round is assembled from and starts nothing.
