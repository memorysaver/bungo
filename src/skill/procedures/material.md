---
name: bungo-material
description: Say what a piece is about and attach what it is written from.
---

# Material

A piece is written from its topic and its material: an existing script, an
outline, notes, a transcript. The writer works from the material and does not
start again from the topic. Never paste material into a prompt yourself.

```text
bungo story show --story <id>
bungo story topic --story <id> "<what the piece is about>"
bungo story add-material --story <id> <path>... [--kind <word>]
```

- bungo copies and hashes every file into the story's evidence. A later
  change to the original changes nothing: attach the new file.
- `--kind` is a free word that tells the agents what the file is: `script`,
  `outline`, `notes`. One kind is not yours to use: `fetched` is what bungo's
  own fill step attaches.
- A file that is already attached, byte for byte, is not attached twice.

## A note from your person about the piece

When your person tells you something about this piece that is not a
reaction to a round (a direction, a part to drop, a decision), write their
words into a file, say in its first lines who said it, where and when, and
attach it with its own kind:

```text
bungo story add-material --story <id> <path> --kind direction
```

The brief and the writer read it like any material. It is material, not
their goal and not their reaction: say so to your person.

## What the brief says about the material

Every round starts by checking the material: each stance, claim or term the
piece leans on is either explained (with the passage) or a gap (named, not
explained). With the fill step on, bungo sends an agent to the original
sources for the gaps and attaches what it brings back as material of the
kind `fetched`, each passage with its address. See the procedure `draft`.

A gap that stays a gap is left out of the piece. To have it in, attach
material that explains it and write another round.
