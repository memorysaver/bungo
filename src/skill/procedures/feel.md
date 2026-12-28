---
name: bungo-feel
description: Record how your person says a draft round reads, in their own words, and what those words come down to.
---

# Feel

Your person read the round and told you how it reads. Record it.

Only the person's own words go in feel: how the piece reads to them, as they
said it. An instruction for the piece ("make it a minute", "use the bakery
photo first"), or anything you or another agent decided for them, also when
they said "you decide", is not a reaction. It goes in direction via
`bungo direction`, never in feel:

```text
bungo direction --story <id> --decided-by person --relayed-from chat --verbatim "<their instruction, exactly>"
bungo direction --story <id> --decided-by <your name> --text "<what you decided>" --relayed-from chat --verbatim "<the words in which they left it to you>"
```

- `--decided-by person` when the instruction is theirs: their exact words go
  in `--verbatim`, nothing else.
- `--decided-by <your name>` when you decided it: your wording goes in
  `--text` (or `--text-file`). When they left it to you, relay the words in
  which they did; leave the relay out when they did not.
- bungo records it as material of kind `direction` with who decided it.
  Later rounds and rewrites are given it, labelled that way. It moves no
  draft loop and is never read as the person's words.
- A direction of the person's is also an input of the next principles
  proposal. When they ask for the rule itself to change, not only this
  piece, add `--house-rule` to their direction, and only with their own
  words that ask for it. You never add the mark for an agent's direction.

## 1. Their words

```text
bungo feel --story <id> --relayed-from chat --verbatim "<their exact words>" [--direction "<number or id of a direction, or their own words>"]
bungo feel --story <id> --relayed-from chat --verbatim-file <path> [--direction ...]
```

- `--verbatim` is what they said about the round, exactly: every sentence,
  in their language, with their typos. Use `--verbatim-file` for long words
  or words with quotes in them.
- `--direction` only when they chose one: the number or id of one the
  reviewer offered, or a direction in their own words. Leave it out when
  they chose none; their words are then the direction.
- `--relayed-from` says where they said it.

This counts exactly as if they had typed it at a terminal: the next round is
written from it, and it goes into the project's voice log.

## 2. What the words come down to

When the project routes an extractor (`feel.extractor`), bungo then has an
agent read the words and propose entries in five fields: how they read the
material, why they decided, rhetoric they want and what it is tied to, a
version of their own, and what they say they have not seen. The entries are
printed with numbers and their full text, each next to the words it was
taken from, and a `?` line is a question for a field that came back empty.

Read the entries back to your person and ask which are right. Nothing
counts until they say so. Then relay what they decided, each entry named
by its text as you read it back (what follows its number, up to the first
line marked with a dot; with `--json`, `proposal.items[].text`), with the
words in which they answered:

```text
bungo feel --story <id> --relayed-from chat --verbatim "<the words in which they answered>" --keep-text "<an entry's text>" --edit-text "<another entry's text>=<their wording>" --add "rationale=<their words>"
bungo feel --story <id> --relayed-from chat --verbatim "<the words in which they answered>" --no-entries
```

- `--keep-text "<the entry's text>"`: an entry they said is right, once per entry.
- `--edit-text "<the entry's text>=<their words>"`: an entry they reworded.
- `--add "<field>=<their words>"`: something they added, or their answer to
  a `?` line. Fields: `material_reading`, `rationale`, `rhetoric`,
  `own_version`, `blind_spots`. With `--needs-source-quote`, an added
  `rhetoric` entry asks that every rhetorical line rest on a real quote.
- `--no-entries`: they keep none.
- An entry you do not name is dropped. Do not keep one for them.
- The text is matched exactly, apart from spacing. One that names no entry
  of the latest proposal, or two, is refused and the entries are listed
  again: read those back to your person and ask again.

You may skip this step: `bungo draft` then writes the next round from their
words alone.

## Named terms for how it should feel

When the project routes a reframer of its own (`feel.reframer` or
`reframer`; the extractor's route does not start it), bungo then has it read
the same words. It prints either nothing to
reframe, with the reason, or 2 to 4 numbered terms, each next to the words
it names. Read those back too, and relay what your person decides with
`bungo reframe`: see the procedure `reframe`. Decide the terms before
`bungo draft`: once the next round is written they are refused
(`no_open_reaction`), and the proposal is lost for that reaction.

## 3. The next round

```text
bungo draft --story <id>
```

The next round answers these words. It is also given what your person said
before them about this piece, so do not add their earlier words to
`--verbatim` to keep them alive.

After their words are recorded, feel may also name pending principle
convergence and one command for it (`bungo setup assist principles`, its
review, a conflict to decide, or `bungo setup principles`). Tell your
person; run it only with them. Inside a piece the keep/drop list waits
until the piece is accepted, unless a direction of theirs carries
`--house-rule`. See the procedure `setup`.

## How a rewrite reads

When your person read a rewrite — a full script, not a draft round — their
reaction goes on that rewrite, not on the round:

```text
bungo feel --story <id> --rewrite <rewrite id> --relayed-from chat --verbatim "<their exact words>" [--direction "<their words>"]
```

- The words are recorded exactly as they said them, and go into the
  project's voice log, the same as a reaction to a round. They do not move
  the draft loop: the draft loop's next step does not change.
- The alignment step offers no directions, so `--direction` is only their
  own words when they gave a direction; leave it out when they chose none,
  and their words are the direction.
- No extractor runs for a rewrite reaction, and there are no entries to
  decide: `--keep-text`, `--edit-text`, `--add`, `--no-entries`,
  `--needs-source-quote`, `--run`, `--drop` and `--replay` are refused with
  `--rewrite`. The words are the direction, carried verbatim into the next
  rewrite.
- The next rewrite from that rewrite:

```text
bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id>
```

It starts from the previous script and changes only what the person asked
to change. Without a reaction to that rewrite on record it refuses; record
one first.

## A proposal that was never decided

The entries an agent proposed are held in a run until the person decides
them. If the piece was accepted first, or the person moved on, plain
`--keep-text` / `--no-entries` is refused with `no_entries_to_decide`, and
the refusal names each held run. Decide one by naming it:

```text
bungo feel --story <id> --run <run id> --relayed-from chat --verbatim "<the words in which they answered>" --keep-text "<an entry's text>"
bungo feel --story <id> --run <run id> --relayed-from chat --verbatim "<the words in which they answered>" --no-entries
bungo feel --story <id> --run <run id> --drop --relayed-from chat --verbatim "<the words in which they said to set it aside>"
```

- `--run` takes the same entry flags as above. `--drop` takes none of them:
  it sets the proposal aside, keeps no entry, and records the person's
  words and where they said them.
- Neither records a reaction. An accepted piece stays accepted, and no
  round is written from it. What the person keeps goes into the voice log,
  for later pieces.
- Do not record a new reaction to get rid of a held proposal: a reaction
  after an acceptance reopens the piece.
- A run that is unknown (`unknown_run`), not a held run of feel for this
  story (`run_not_held_feel`) or already decided (`run_already_decided`) is
  refused, and nothing is recorded.

## Words that were replayed earlier

If `next` or `feel` says a replay is unconfirmed (words read from a file
with `--replay`, which nobody confirmed), settle that first. Show your
person the words and ask whether they are theirs:

```text
bungo feel --story <id> --relayed-from chat --verbatim "<their answer>" --replayed-words mine --keep-text "<an entry's text>"
bungo feel --story <id> --relayed-from chat --verbatim "<their answer>" --replayed-words not-mine
```

`--replay <file> --replay-source "<where>"` itself is for words you did not
hear from your person yourself, such as an old log. It records them as
unconfirmed. For what your person tells you, use `--relayed-from`.
