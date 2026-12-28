---
name: bungo-series
description: Draft, feel, accept and show a series bible: one arc told across episodes, each written against it.
---

# Series

One arc told across episodes, each written against a bible. A series is
four (or two, or six) Shorts, one concept each, told in one continuous
space, each opening with why it was impossible and then the trick that
makes it possible. Without a layer above the single script, a series is
separate rewrites that happen to share a topic. The bible is the layer:
the arc is settled first, then each episode is written against it.

Two things are called a series. The bible here is a record on the story's
ledger, with an id like `series-s1-<hex>`, named by `bungo series` and
`bungo rewrite --series`. `bungo story add --series <id>` names something
else: a rules layer, `story-rules/layers/series/<id>.json`, that must exist
first (`series_layer_missing`). Do not pass a bible id to `story add`.

```text
bungo series draft --story <id> [--fresh] [--dry-run]
bungo series feel --story <id> --series <series id> --relayed-from chat --verbatim "<their exact words>"
bungo series accept --story <id> --series <series id> --relayed-from chat --verbatim "<their exact words>"
bungo series show --story <id> [--series <series id>]
bungo rewrite --story <id> --style <word> --series <series id> --episode <n>
```

## What a bible is

A bible is a ledger record of type `series`, one per story: the story's
arc, not a second story. It holds the logline, the episode breakdown (each
episode's hook and the technical details it owns), the continuous-space
setting, the cross-episode handoffs (what each episode ends on and the
next one starts on), and the shared fact lock — by reference to the
story's material, never a second copy of the facts.

There is no fixed episode count, no fixed episode shape, no title or hook
templates: the count and the hooks come from your person's words and the
accepted copy, the way a draft's variants come from the goal. The bible
never branches on a number.

## The loop

A bible is drafted, felt and accepted exactly like a draft round and like
a rewrite: a writer step drafts it from the accepted copy and your
person's words, a reviewer step in its own run checks it against the
goal, the facts and the arc, and it is final only when your person
accepts it. The writer never reviews its own bible. The ledger is the
single source of state; bungo is the only writer of it.

- `bungo series draft` writes a new bible. It does not take `--series`:
  to re-draft, run it again; when your person has said how the previous
  bible reads, the new draft answers their words. A story with no draft
  round has nothing to draft from: write one first.
- `bungo series feel --series <id>` records how the bible reads, in your
  person's words, relayed verbatim. Their words are the direction for the
  next draft. No extractor runs for a bible reaction, and there are no
  entries to decide. The reaction does not move the draft loop: the draft
  loop and the rewrite loop and the bible loop are separate loops over the
  same story.
- `bungo series accept --series <id>` is your person's decision that the
  bible is the arc. Accepting records its digest on the record. The
  reviewer never accepts.
- `bungo series show` lists the bibles and, for each, the episodes
  written against it with the digest each used. An episode whose digest no
  longer matches the accepted bible's is marked stale. Nothing is
  rewritten for it, and staleness never blocks a rewrite: staleness is
  reported, and your person decides to rewrite.

## Writing an episode against the bible

```text
bungo rewrite --story <id> --style <word> --series <series id> --episode <n>
```

- `--series` names the accepted bible; `--episode` names which episode of
  it. Both are required together: an episode without a bible is a plain
  rewrite, and a bible without an episode number names nothing to write.
- To rewrite an episode again, use `--from-rewrite <its rewrite id>`
  alone. It stays that episode of the bible it was written against: that
  bible and the previous episode go with every iteration, and each
  iteration records the bible digest it used. It is never moved to a newer
  bible on its own: when one has been accepted since, the rewrite warns,
  naming it and the command that rebinds. `--series` and `--episode` with
  `--from-rewrite` are taken only for the same episode (to move it to a
  bible accepted since); another episode is refused: an episode starts
  from the accepted base and the bible, not from another episode's script.
- The previous episode is the latest rewrite of episode N-1 against the
  same bible, else the latest one against any bible of the story, labelled
  with that bible's id and digest. With none written, the align step is
  told so, never that the episode is the first.
- A rewrite bound to a bible that is not accepted is refused, naming
  `bungo series accept`: an episode written against an arc nobody settled
  would only guess at it.
- The writer receives the bible as an input: the bible text, the
  episode's hook and owned details, and the handoffs into and out of that
  episode. It writes only that episode's script — one minute, one
  concept — and starts it where the previous episode ended and ends it
  where the next one starts.
- The align step checks continuity the way it checks facts, after the
  facts and before the visuals: does the opening follow the previous
  episode's ending and its hook, does the ending hand off to the next, and
  does it explain only the details the bible gives this episode? The host
  supplies the previous episode's script as an input when one exists, read
  from its own evidence; the first episode has no previous script, and the
  align step says so and checks against the bible's handoffs alone. A
  continuity break is reported like a fact failure: the person reads the
  script either way. The host also checks, in its own copy of the script,
  whether the episode explains a detail the bible gives to another episode,
  and reports those breaks too.
- Each episode records the bible digest it was written against. When the
  bible is re-drafted and re-accepted, the digest changes, and `bungo
  series show` marks the episodes written against the old digest as stale.
- Owning a detail means explaining it in that episode. Another episode
  may mention it so its piece stands alone, accurately and minimally —
  never in a form the material contradicts, and never expanded into the
  owning episode's explanation. The align step treats an accurate
  minimal mention as no break, and a misstated one as a continuity
  break, quoted exactly.

## The continuous space

The continuous-space setting is a bible field, not a per-episode
invention: an episode that moves the camera to a space the bible does not
name lists it as a continuity break. The setting itself is words in the
bible, never a coordinate system in code.

## Routes

The series and series-review steps compose for the script stage
(`script.writer`, `script.reviewer`) when a layer declares them; otherwise
they use the story's copy routes. That is not a model pick and not a
default route: the routes still come from the project's layers, and bungo
still picks no model. A role with no route at all is not dispatched.

## Reading the result

`bungo series draft` prints the bible — logline, each episode with its
hook and what it owns, the space, the handoffs, the fact lock — then the
review: its fit, notes and findings. `--json` carries the same, plus the
series record, the bible and the review in full.

A bible whose review did not finish is not on record: the bible is
printed as not yet reviewed, and running the same command again finishes
it, under the same series id. Finished steps are kept; `--fresh` starts a
new bible instead and uses none of them.

## What you never do

- Draft a bible from a file the person hands you in chat. The bible is
  drafted from the accepted copy; a new base is a new draft round, or an
  acceptance.
- Present the review's fit as an acceptance. Only your person accepts.
- Accept a bible for your person, or choose the episodes, the hooks or
  the handoffs for them. Those are theirs to name.
- Rewrite a stale episode on your own, or refuse a rewrite because an
  episode is stale. Report it; your person decides.
