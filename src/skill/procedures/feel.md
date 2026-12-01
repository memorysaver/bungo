---
name: bungo-feel
description: Record how your person says a draft round reads, in their own words, and what those words come down to.
---

# Feel

Your person read the round and told you how it reads. Record it.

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
printed with numbers, each next to the words it was taken from, and a `?`
line is a question for a field that came back empty.

Read the entries back to your person and ask which are right. Nothing
counts until they say so. Then relay what they decided, with the words in
which they answered:

```text
bungo feel --story <id> --relayed-from chat --verbatim "<the words in which they answered>" --keep 1,3 --edit "2=<their wording>" --add "rationale=<their words>"
bungo feel --story <id> --relayed-from chat --verbatim "<the words in which they answered>" --no-entries
```

- `--keep <numbers>` or `--keep all`: entries they said are right.
- `--edit "<number>=<their words>"`: an entry they reworded.
- `--add "<field>=<their words>"`: something they added, or their answer to
  a `?` line. Fields: `material_reading`, `rationale`, `rhetoric`,
  `own_version`, `blind_spots`. With `--needs-source-quote`, an added
  `rhetoric` entry asks that every rhetorical line rest on a real quote.
- `--no-entries`: they keep none.
- An entry you do not name is dropped. Do not keep one for them.

You may skip this step: `bungo draft` then writes the next round from their
words alone.

## 3. The next round

```text
bungo draft --story <id>
```

## Words that were replayed earlier

If `next` or `feel` says a replay is unconfirmed (words read from a file
with `--replay`, which nobody confirmed), settle that first. Show your
person the words and ask whether they are theirs:

```text
bungo feel --story <id> --relayed-from chat --verbatim "<their answer>" --replayed-words mine --keep all
bungo feel --story <id> --relayed-from chat --verbatim "<their answer>" --replayed-words not-mine
```

`--replay <file> --replay-source "<where>"` itself is for words you did not
hear from your person yourself, such as an old log. It records them as
unconfirmed. For what your person tells you, use `--relayed-from`.
