---
name: bungo-feel
description: Record how your person says a draft round reads, or what they say about the story before its first round, in their own words, and what those words come down to.
---

# Feel

Your person read the round and told you how it reads. Record it.

`bungo feel` also works before the first round, at the outline stage say:
see "Before the first round" below.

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

## Before the first round

When your person says something about the piece before any round is
written (while the outline is being written, say), record it the same way:

```text
bungo feel --story <id> --relayed-from chat --verbatim "<their exact words>"
```

- The words are recorded about the story, not about a round: tied to the
  stage it is at and to the outline run they were said next to. Nothing
  claims a round that does not exist.
- The entries are proposed, read back and decided exactly as in step 2,
  with the same flags. Named terms work the same way too, and a term
  proposal for these words can still be decided after round 1.
- The words, every entry and every term your person keeps go to the
  story's next outline (when the story has the outline module on) and next
  draft round, and stay with every later round. A run already at work or
  held keeps the packet it was given: nothing is restarted for the words,
  and a reading of the material kept for them does not take away what a
  held write was given. Its reviewer is told the work was started before
  them, and notes where it does not follow them without failing it for
  that; a reviewer of work written with them holds it to them as to any
  other note.
- Terms kept for these words are shown to the writer and the reviewer with
  the words, and are not checked term by term. Once the piece is accepted,
  `bungo reframe` no longer reads them.
- Kept rationale and rhetoric entries go to the project's voice log, for
  later pieces, as after a round.
- There are no directions yet: leave `--direction` out. `--replay` does not
  work before a round; relay what your person tells you instead.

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
