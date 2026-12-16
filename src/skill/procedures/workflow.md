---
name: bungo-workflow
description: Record the process a series' pieces went through, derived from bungo's own records, let your person change it in their own words, and read what next recommends from it.
---

# The recorded process

When your person writes the same kind of piece again and again — the
episodes of a series, the posts of a channel — bungo's ledger already
shows what each finished piece went through: its accepted copy, the
rewrites in each style, the cinematographer and the frame sheet, the
accepted rewrite, the production handoff, build and release. `bungo
workflow` writes that down as one structured JSON record, so you can read
it, and so `bungo next` can say which stage comes next for the piece in
hand and warn when a piece went on past a stage the others went through.

It recommends and warns. It never blocks a command, and it never runs a
stage for you.

```text
bungo workflow derive [--series <id>]
bungo workflow show [--series <id>] [--story <id>]
bungo workflow edit [--series <id>] --skip <stage> [--story <id>] --relayed-from chat --verbatim "<their exact words>"
bungo workflow edit [--series <id>] --restore <stage> [--story <id>] --relayed-from chat --verbatim "<their exact words>"
bungo workflow edit [--series <id>] --add <stage> --after <stage> --relayed-from chat --verbatim "<their exact words>"
```

## When to run it

- Run `bungo workflow derive --series <id>` once a series has pieces
  behind it, and again after more pieces are done; `--series` is the
  series a story names (`series` in its story file, a layer under
  `story-rules/layers/series/`), not a series bible. Without `--series`
  it derives the project's process from every story. It reads the
  ledger only, writes `story-ledger/workflows/series/<id>.json` (or
  `story-ledger/workflows/project.json`) and keeps every edit.
- Run `bungo workflow show` to read the process to your person: each
  stage, how many pieces went through it and which ones, and their edits
  with their words. `--story <id>` adds where that piece stands. It says
  when the pieces' records changed since the derive; derive again then.
- Always read `bungo next --story <id>` when you come back to a piece. It
  reads the series' record (else the project's).

## The stages

A stage is named by what bungo records, never by a label you give it:

- `copy`: the piece's copy accepted by your person.
- `series-bible`: a series bible your person accepted.
- `rewrite:<style>`: a finished rewrite in that style (the style is your
  person's word, compared as written).
- `cinematography`: a rewrite whose style ran a cinematographer;
  `frame-sheet`: one that filed a frame sheet (a shot book).
- `video-prompt`: a single-shot video prompt for Kling 4.5 assembled from the current
  rewrite (`bungo video-prompt`).
- `rewrite-accepted`: a rewrite your person accepted as the piece.
- `production-handoff`, `production-build`, `production-release`: the
  production records.

Every stage seen in at least one piece is in the process, with its count.
bungo sets no threshold: a stage one piece of ten went through is listed
as 1 of 10, and your person decides what it means.

## Reading next

- Where the draft loop has nothing to run (the piece is accepted, or its
  rewrite was handed off), `recommended` is the next stage of the process,
  with the piece's own ids filled in, and `workflow.recommends` is true;
  the line starts `Run:`. The next stage is the one most past pieces went
  on to from where this piece is (`went_next`), and the line says how
  many went through it. A rewrite stage names the style the past pieces
  used. `rewrite-accepted` is your person's decision: ask them, and relay
  their words to `bungo accept`.
- When the next stage acts on a rewrite, handoff or production build the
  piece does not have (your person skipped the only rewrite, or the
  build), it has no command: `recommended` stays null, and
  `workflow.next.missing` names the record and the stages your person
  skipped; the line says the same. Ask your person what they want; never
  make up an id.
- Where the draft loop has a command, that is `recommended`; the
  workflow line names its stage without a command of its own. Run what
  `recommended` says.
- When your person reacted to the latest rewrite and neither accepted it
  nor handed it off, the next stage is that rewrite again from its script
  (`--from-rewrite`, `workflow.next.answers_reaction`).
- Only what the piece has now counts: what your person accepted and did
  not reopen, the copy or a rewrite. A copy accepted again (also other
  text of their own) starts the chain over, and an earlier rewrite's
  handoff or build is not this piece's once another rewrite is accepted
  or handed off.
- A stage your person added comes in its place, before the stage most
  pieces went on to. When they skipped a rewrite, its cinematography and
  frame sheet are skipped with it: their counts leave out the pieces in
  that style.
- A rewrite your person accepted without accepting the copy is where the
  piece stands; it is no warning about copy.
- A warning that the record could not be read names the derive for its
  scope: `bungo workflow derive [--series <id>]` moves the file aside,
  beside it, and writes a fresh record. The edits in it are not carried
  over: show your person the moved file and relay their edits again if
  they still want them. Never edit `story-ledger/` by hand.
- A step your person added that bungo has no record of (narration, a
  voice session) is named before the next stage. Do it outside bungo or
  ask them; bungo will not see it done.
- A warning `went on past <stage> without it` means the piece reached a
  later stage of the process without that one, and your person did not
  skip it. It names how many past pieces went through it. Tell your
  person. Run the stage if they want it; if they say to leave it out,
  relay their words with a skip. Never skip a stage on your own.
- With no workflow on record, `next` is as before, and where it
  recommends nothing it names `bungo workflow derive`.

## Your person's edits

Your person changes the process in their own words ("skip the frame sheet
for this one", "add the voice session after the frames"). bungo does not
read a change out of their words: you name the change with its flags, and
pass on what they said, word for word, never a summary, with where they
said it. Both are kept together on the edit.

- `--skip <stage>` leaves a stage out for every piece; with
  `--story <id>`, for that piece only. `next` then neither recommends nor
  warns about it, and shows it as skipped with their words.
- `--restore <stage>` takes a skip back (with the same `--story`).
- `--add <stage> --after <stage>` or `--before <stage>` puts a stage in.
  A stage bungo records (such as `frame-sheet`) becomes one `next` checks;
  any other word is a step outside bungo.
- `--verbatim-file <path>` takes their words when they do not fit a flag.
  At a terminal, without a relay, bungo asks them to type their words.

A derive keeps every edit and applies them again in the order they were
made: an added stage goes where it was put (to the end, marked, when the
stage it was put beside is gone), and a skip of a stage that is not in the
process waits, dormant, until that stage is back. A later edit wins over
an earlier one.

A step your person added as `video-prompt` before 0.23.0, when that was
no stage of bungo's, stays theirs: it shows as `video-prompt (outside
bungo)`, beside bungo's own `video-prompt` stage when the pieces have
one, and edits name it by that id, before and after the next derive.

With `--json`, `derive` and `edit` carry `workflow` (the record) and
`file`; `show` carries `workflow`, `file` and `stale`; see the reference
`json`.
