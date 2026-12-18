# Four gaps found in real use (D-58)

## Problem

A channel that ran 0.18.0 end to end (draft, feel, accept; then series,
rewrite, feel on the rewrite; then production) hit four gaps:

1. **Acceptance.** `bungo accept` takes only a draft variant. The person
   often settles the final text themself (two variants joined, a closing
   line of their own), and the piece that goes to production is usually a
   rewrite, iterated with `--from-rewrite`. Neither could be accepted, so
   `accepted/copy.md` stayed an old draft.
2. **Series binding.** Only the first rewrite of an episode
   (`--series --episode`) carried the bible and the previous episode.
   `--from-rewrite` iterations carried neither and recorded no binding, and
   `--series` with `--from-rewrite` was refused, so the produced episode was
   checked against no bible and `series show` never listed it.
3. **Feel.** Producer instructions, and decisions an agent made because the
   person said "you decide", were recorded with `bungo feel`, as if they
   were the person's reaction.
4. **Next and series checks.** `bungo next` recommended the staged path
   (`bungo run copy --role researcher`) for a story whose staged roles had
   no route, and asked for a story goal although a project goal was on
   record. `bungo story add --series <id>` accepted a series with no rules
   layer, and every later command on the story then failed.

## Decision (D-58)

### 1. Accept the person's own text, or a rewrite

```text
bungo accept --story <id> --text-file <path> --relayed-from <where> --verbatim "<their words>"
bungo accept --story <id> --rewrite <rewrite id> --relayed-from <where> --verbatim "<their words>"
```

- `--variant`, `--text-file` and `--rewrite` name the piece, one of them
  (`accept_one_piece`). The piece is named, never read out of the person's
  words. At a terminal the person is shown the text and confirms.
- The acceptance record gains `piece`: `{"kind": "own-text", "sha256",
  "bytes", "from", "copy"}` for the person's own text, `{"kind":
  "rewrite", "rewrite", "script_sha256", "tree_sha256"}` for a rewrite.
  Records without `piece` are variant acceptances, as before. `source`
  stays the source of the words (typed or relayed, with the digest).
- Own text: the host copies the file into the story's accepted folder,
  hashes it and writes it to `accepted/copy.md`. It closes the draft loop
  at the latest round, like a variant (draft, round; variant empty), and
  later rewrites and series drafts start from it, read from the host's copy
  and checked against its digest. Accepted before any round, it leaves the
  loop open for a first round: `bungo next` recommends nothing (the piece
  is accepted) and asks for no goal, but names `bungo draft` as the
  option, and a round drafted then is written from it. When the loop is reopened (`bungo feel`),
  the next round's brief, write and review steps are given the host's copy
  as the input `own-text`, so the person's words about it have the text
  they are about. Refused: a missing file (`text_file_missing`), empty
  text (`text_empty`), text that is not UTF-8 (`text_not_utf8`), a file
  over 5 MiB (`text_too_large`).
- New variant acceptances carry `piece: {"kind": "variant"}`; records
  before 0.19.0 have no `piece` and read as variant acceptances.
- Only the latest acceptance's `output` and `script_output` are current:
  a copy-stage acceptance after an accepted rewrite removes
  `accepted/script.json`.
- Rewrite: the script is read from the host's own evidence, checked against
  its digest, written as text to `accepted/copy.md` and as JSON to
  `accepted/script.json`. The record's stage is `script`; it does not move
  the draft loop and is not a base for a new rewrite (iterate a rewrite
  with `--from-rewrite`). Refused: an unknown rewrite (`rewrite_missing`).
- Unchanged: relayed words and their place are required; a shell in a run
  cannot relay; there is no replay path into accept.

### 2. Every rewrite of an episode keeps the bible and the binding

A rewrite `--from-rewrite R` of an episode is that episode again: the host
binds it to R's bible and episode, reads the bible and the latest rewrite of
the previous episode from its own evidence as it does for the first rewrite,
hands both to the writer and the align step, and records `series {id,
episode, bible_digest}`. `series show` lists it and judges it stale like any
episode. The binding is never moved to a newer bible by default: when a
bible was accepted after R's, the rewrite warns, naming the newer bible and
the exact rebind command (`--series <new id> --episode <n> --from-rewrite
R`), and the hint calls R's bible the latest accepted only when it is.
`--series --episode` with `--from-rewrite` is taken for the same episode
(to bind the iteration to a bible accepted since) and refused for another
episode or for a rewrite that is no episode (`series_with_from_rewrite`).
The previous episode is the latest rewrite of episode N-1 against the same
bible, else against any bible of the story, labelled with that bible's id
and digest; with none written, the align step is told that no script of
episode N-1 exists, never that the episode is the first. A plain rewrite in
a story with episodes stays plain and says how to bind it.

### 3. Feel is the person's words; direction has its own path

```text
bungo direction --story <id> --decided-by person --relayed-from <where> --verbatim "<their instruction>"
bungo direction --story <id> --decided-by <agent name> --text "<the direction>" [--relayed-from <where> --verbatim "<the person's words that left it to the agent>"]
```

- The direction store stays what it was: material of kind `direction`,
  copied and hashed into the story's evidence, given to the writer. The
  entry gains `decided_by`: `{"by": "person", "source"}` (the text is the
  person's words, relayed or typed) or `{"by": "agent", "agent",
  "delegation"?}`, where `delegation` holds the person's delegating words
  with their relayed source and digest. Direction attached with `story
  add-material --kind direction` has no `decided_by` and reads as before.
- `--decided-by person` is read in any case; a name that only spells the
  person ("the person") is refused as an agent's name
  (`invalid_decided_by`). The same text by the same decider is nothing
  new; the same text by another decider is recorded beside it, so the
  person can give an agent's wording as their own instruction. An agent's
  direction given with the person's delegating words is new beside the
  same text recorded without them, or with other words: the delegation is
  never dropped as nothing new.
- The writer is told who decided each direction. `bungo reframe --from
  direction` refuses a direction an agent decided (`direction_not_person`):
  the reframer reads the person's words only.
- `bungo feel --help`, the main skill and the feel procedure say it
  plainly: only the person's own words go in feel; an instruction, or what
  an agent decided for the person, goes in `bungo direction`.

### 4. Next and series checks

- `bungo next` recommends a step of the staged path only when every role of
  that stage has a route. Where one has none, a step that would dispatch
  or ask for the stage's goal is not offered: `next` says the staged path
  is not set up for that stage, names the missing routes, asks for nothing
  on it, and recommends what the draft loop allows next (`data.staged`,
  `data.recommended`); `next_action` keeps the derived step and is marked
  `runnable: false`. A run already dispatched to a routed role is still
  shown to collect, adopt or approve, as before, and the missing routes
  are a warning. `recommended` is null for a piece the person accepted (a
  variant or their own text, also before any round), and the production
  handoff when an accepted rewrite is the latest of the story's rounds,
  reactions, rewrites and acceptances, also when the draft loop was never
  accepted, unless a handoff of that rewrite is on record, made before or
  after the acceptance; then null, and `next` no longer names the handoff.
- The staged path's goal gate is unchanged: `goal-confirmed` still fires
  on the staged path for a story with no goal of its own, and a staged
  path that is set up still asks for it. Only what `next` says changes:
  when the draft loop has a goal (the project's) and the staged path is
  not set up, `next` neither prints the staged goal ask nor recommends
  `bungo goal`. (Owner decision, review 1.) From 0.24.2 this is corrected
  by D-102 (`onboarding.md`): the project's goal confirms the gate for a
  piece that has no goal of its own.
- `bungo story add --series <id>` refuses with `series_layer_missing` (exit 2) unless `story-rules/layers/series/<id>.json` exists, the way `story
  brand` requires its layer. `--series` there names a rules layer; the
  bibles of `bungo series` and `rewrite --series` are ledger records with
  ids like `series-s1-…`. The help says so.

Nothing here adds a threshold, a default route or a way for an agent to
accept for the person.

## Version

Released in 0.19.0 (minor: new flags, a new command, a new record field).
