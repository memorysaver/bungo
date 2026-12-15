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
bungo story remove-material --story <id> <name|sha256>...
```

- bungo copies and hashes every file into the story's evidence. A later
  change to the original changes nothing: attach the new file.
- `--kind` is a free word that tells the agents what the file is: `script`,
  `outline`, `notes`. One kind is not yours to use: `fetched` is what bungo's
  own fill step attaches.
- `--kind verbatim` is your person's own text, word for word: a reflection,
  an opinion, a closing line they wrote themselves. Attach it exactly as
  they wrote it, never your summary. Their stance in it is theirs and stays
  in the piece (see below). A file attached again, byte for byte, under
  another kind is refused when either kind is `verbatim` or `direction`,
  also when `--kind` is left out (`material_kind_differs`, nothing
  attached): take it out with `bungo story remove-material`, then attach
  it again with the kind it should have (`--kind verbatim` for their own
  text).
- A file that is already attached, byte for byte, is not attached twice.

## An earlier draft of the piece

An earlier version of the same piece is not material about the subject.
Attach it with its own kind, so the writer is told not to copy its wording
or structure and to follow the goal and the direction instead, and so the
brief does not cite it as evidence:

```text
bungo story add-material --story <id> <path> --kind prior-draft
```

## The draft to rewrite

When your person says to take a version of the piece as the base and rewrite
it, attach that version as the base draft:

```text
bungo story add-material --story <id> <path> --kind base-draft
```

The writer starts from it and revises it. Every passage your person did not
ask to change stays; what to change comes from their goal, their words in
`bungo feel` and the direction they chose. Each variant lists what it removed
or substantially rewrote of the base draft and why, and the reviewer says
where a passage went without a reason. The base draft is the piece's own
text, not evidence: the brief does not cite it, and a claim it states still
needs a passage in the other material, or it is a gap.

A story has one base draft. A second is refused (`base_draft_twice`), and so
is a base draft next to a prior draft, either way round
(`draft_kinds_mixed`): they mean opposite things, start from this and keep
it, against do not copy it. Both exit 2 and attach nothing. Ask your person
which they mean, take the other out with `bungo story remove-material`, then
attach the file with the kind they chose.

## A file that looks like a draft

A file whose name or kind holds the word `draft` (any case: `drafts`,
`About-Draft`; or `草稿`) attached under another kind is attached with a
warning. Ask your person which it is: an earlier version not to copy
(`prior-draft`) or the version to rewrite (`base-draft`), and attach it
again as that. A file attached as either kind never warns. A version mark
alone, like `v2`, does not warn: a review of a draft can carry one too.

## Take material out

```text
bungo story remove-material --story <id> <name|sha256>...
```

Name each file as `story show` lists it, or give its sha256 or enough of
its start to name one file. bungo writes a new revision: the removed entry
is kept in a record on the ledger, the host's copy stays in the story's
evidence, and earlier rounds keep citing it as history; later rounds are not
given it. Removing it again changes nothing. Never edit the ledger by hand
to take material out. A file named by the story's rules layer is taken out
there, by your person.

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

A short instruction of theirs is recorded straight from their words, with
who decided it, by `bungo direction --decided-by person`. A direction you or
another agent decided for your person, also when they said "you decide", is
recorded the same way with `--decided-by <agent name>` and the agent's own
wording in `--text`: it is never written up as their note. See the
procedure `feel`.

## What the brief says about the material

Every round starts by checking the material: each claim or term the piece
leans on is either explained (with the passage) or a gap (named, not
explained). Your person's own stance is neither: a view, an opinion or a
reflection they state in their own words, in a direction they gave or in
text attached as `verbatim`, is listed as theirs, needs no source, is never
a gap and stays in every variant. Only a view counts: how something works,
a number, an event or what someone else said still needs a source, also
when your person says it. A stance taken from any other material, or from
a direction an agent decided, is a gap. With the fill step on, bungo sends an agent to the original
sources for the gaps and attaches what it brings back as material of the
kind `fetched`, each passage with its address. See the procedure `draft`.

A gap that stays a gap is left out of the piece. To have it in, attach
material that explains it and write another round.
