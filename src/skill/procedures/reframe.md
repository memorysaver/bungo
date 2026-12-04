---
name: bungo-reframe
description: Name how your person wants a piece to feel, in terms of literary craft, rhetoric or visual design, from their own words; they confirm each term.
---

# Reframe

Your person often says how a piece should feel in open words: "make it grab
people", "warmer", "not so flat". bungo can have an agent propose named terms
for those words, the words a writer, a rhetorician or a designer would use,
each with a plain line of what it would mean here. Your person keeps, rewords
or drops each. Their words are never changed: a term is filed next to them,
as a name for a part of what they said.

## 1. When it runs

- After `bungo feel` records new words, bungo has the reframer read them,
  when the project routes a reframer of its own (`feel.reframer` or
  `reframer`). It runs after the words are on record and never holds them
  up. Deciding a held run (`--run`, `--drop`) and a replay start none.
- On demand, from words already on record:

```text
bungo reframe --story <id>                       (the reaction the next round answers, else words said before the first round while there is no round or their proposal waits, else the goal)
bungo reframe --story <id> --from goal           (the goal's answers; works before the first round)
bungo reframe --story <id> --from direction [--material <name>]
```

`--from direction` reads a note of your person's attached as material of
kind `direction` (`bungo story add-material --story <id> <file> --kind
direction`). bungo reads the words from the record only. Do not pass words
of your own; there is no flag for that.

`--from feel` reads the reaction the next round answers. Once a later round
is written, or the piece is accepted, there is none (`no_open_reaction`):
reframe the goal or a direction note instead. A replayed reaction counts
once your person confirmed it is theirs.

Words your person said before the first round (`bungo feel` works then
too) are given to every round of the piece. So when no reaction waits,
`--from feel` reads those: the ones whose term proposal still waits for
your person, else the latest. A proposal for them can still be decided
after round 1. Without `--from`, bungo reads them before the first round,
and after it while such a proposal waits; otherwise the goal. Once the
piece is accepted it reads none of them (`no_open_reaction`): no round
follows that could be given the terms.

On demand the route is `feel.reframer`, else `reframer`, else the
extractor's. With none, `bungo reframe` stops with `no_route`. After `feel`
only the reframer's own route starts it, so a project that routes only the
extractor sees `feel` as before. bungo picks no model: that is your
person's setting.

## 2. What it prints

Either nothing to reframe, with the reason (`already_specific`,
`names_a_term`, `no_evaluative_span`): show nothing and go on; run it again
when your person asks, and the reframer reads the words again. Or 2 to 4
numbered terms, each with:

- the term: Traditional Chinese first, the English name in parentheses;
- where it comes from: bungo's term bank, or `NEW`, an agent's term that is
  not in the bank; say so when you read it;
- your person's words it names, exactly as they said them;
- what it would mean here, in one plain line;
- for two or three candidates of one span, what tells them apart.

Read the terms back to your person, each with their own words next to it,
and ask which fit. Do not choose for them.

## 3. What they decide

```text
bungo reframe --story <id> [--from ...] --relayed-from chat --verbatim "<the words in which they answered>" --keep-text "<a term, as shown>" --edit-text "<another term, as shown>=<their words for what it means>"
bungo reframe --story <id> [--from ...] --relayed-from chat --verbatim "<the words in which they answered>" --add "<a bank term>=<the words of theirs it names>"
bungo reframe --story <id> [--from ...] --relayed-from chat --verbatim "<the words in which they answered>" --no-terms
```

- `--verbatim` is their reply, exactly. Never a summary.
- `--keep-text`: a term they keep, named by its text as shown (the line after
  its number, for example `懸念 (suspense)`; with `--json`,
  `proposal.items[].text`). Once per term.
- `--edit-text "<term>=<their words>"`: a term they keep with the meaning in
  their own words. The term and their words it names stay as they are.
- `--add "<bank term>=<their words>"`: a term of the bank they named
  themselves, and the span of their words it names. Only a bank term, as
  `bungo reframe terms` lists it, only when their reply names it, and at
  most 4. When no term proposal waits (none was made, or the reframer found
  nothing to reframe), `--add` alone adds the terms they named to those
  already kept for the same words; the earlier ones stay.
- `--edit-text` words become one line of at most 200 characters. At a
  terminal a longer meaning is refused with the limit and asked for again.
- `--no-terms`: they keep none.
- A term you do not name is dropped. Nothing is kept by default.
- The text is matched exactly, apart from spacing. One that names no term
  of the latest proposal, or two, is refused (`pick_mismatch`,
  `pick_ambiguous`) and the terms are listed again.

## 4. What it changes

- The writer and the reviewer of later rounds are given each kept term,
  next to the words of your person's it names. The reviewer notes, for each
  term and variant, `answered`, `partly` or `not`. These are notes; nothing
  is passed or failed.
- A term about a picture (色調, 構圖, 景深 and the like) is applied to what
  copy controls: cover or thumbnail text, on-screen text, its layout and
  line breaks, and the image the copy asks for. The rest is a note for
  whoever makes the picture.
- A term is not an effect of the goal and not a technique pick. It changes
  neither; for those see the procedure `technique`.
- Terms for words that changed (a new reaction, a new goal, an edited note)
  no longer count. Rounds already written do not change.
- Terms for words said before the first round travel with those words, to
  the next outline and every later round, in the same input. A step already
  held or at work keeps the packet it was given and is not redone for them.
  They are shown to the writer and the reviewer with the words, and are not
  checked term by term: the reviewer gives no `answered`, `partly` or `not`
  for them.

## The bank

```text
bungo reframe terms
```

prints bungo's term bank: five categories (結構與節奏, 修辭手法, 視角與距離,
文字上的畫面感, 畫面美學), each term with its id and plain meaning. It
needs no project and records nothing.
