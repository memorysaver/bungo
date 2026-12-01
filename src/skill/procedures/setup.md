---
name: bungo-setup
description: Start a bungo project or a new story, and get it ready for a first round.
---

# Setup

## A new project

```text
bungo init --story <id> --topic "<what the piece is about>" [--material <path>]... [--genre <id>] [--max-rounds <n>]
```

`init` lays out `story-rules/`, a first story and the host config, and
prints what is still to fill in. It names no model. Before a round can run,
the project's rules layers need (see the reference `settings`):

- a route for `copy.writer` and for `copy.reviewer`;
- a round cap, `"review_loop": {"max_rounds": <n>}`;
- with the fill step on, a route for `copy.researcher` and the fill caps.

These are your person's choices. Ask them, write what they tell you into
`story-rules/layers/shared.json`, then run `bungo lock` and
`bungo draft --story <id> --dry-run` to see what would be assembled.

## A new story in a project that exists

```text
bungo story add --story <id> --topic "<what it is about>" [--material <path>]... [--kind <word>] [--brand <id>] [--series <id>]
```

## The goal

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
