# The recorded process: a workflow derived from the ledger (D-63, D-64, D-65, D-66)

Status: released in 0.22.0; review 3's corrections (D-66) are for 0.22.1.
D-64 records review 1's corrections (the piece's live chain, the next
stage ranked by count, an open reaction to the current rewrite first,
derive mending an unreadable record); D-65 records review 2's (the
chain starts at the copy or rewrite in force, the person's added stage
comes first, a handoff answers a reaction, a skipped rewrite skips its
frame sheet); D-66 records review 3's (no command with an id the piece
does not have, no warning about copy after an accepted rewrite, counts
without the styles the person skipped). Change C-28 carries the
corrected contract and replaces C-27, which replaced C-26 and C-25.

## Where things stand

bungo walks an agent through one piece: a round, the person's reaction,
an acceptance, a rewrite in a style (with a cinematographer and a shot
book when the style pairs one), and the production records after it. A
person who writes the same kind of piece again and again — the episodes
of a series, the posts of a channel — goes through the same stages every
time. Nothing in bungo knew that. After the copy of a piece was accepted,
`bungo next` recommended nothing (`recommended` was null), so the agent
that drives bungo decided the rest from its own memory.

Issue #70 records where that went wrong. On one channel, after the copy
of an episode was accepted, the agent went on to narration and
production without bungo's rewrite, cinematography, shot book and frame
sheet stages, reused an earlier episode's visuals, and the episodes came
out alike. Every earlier episode had gone through those stages, and the
ledger showed it. Nothing read the ledger that way.

The owner's direction (2026-12-15, translated): as the person uses bungo
in their own repeated writing work, bungo records the process; when an
agent runs the work, it can use that record to suggest what the person
should do next — a workflow command, with the process stored as
structured JSON for agents to read. The record lives in the bungo
project, nowhere else.

## D-63 — the process is derived from the ledger, edited in the person's words, and recommended by next

- **Derived, never declared.** `bungo workflow derive` reads the records
  of every piece (story) of a series — the series a story names, whose
  rules layer is `story-rules/layers/series/<id>.json` — or, without
  `--series`, of every story of the project, and writes the stages they
  went through, in order, with the pieces each stage was seen in and the
  ledger record it was first seen at. Nobody types a process in; a
  stage is in it because a piece went through it.
- **Stages are bungo's own records.** A stage is named by what bungo
  records, never by a label: `copy` (an acceptance of a variant or the
  person's own text, by the person), `series-bible` (an accepted bible),
  `rewrite:<style>` (a finished rewrite in that style), `cinematography`
  (a rewrite whose style ran a cinematographer), `frame-sheet` (a
  rewrite that filed a frame sheet), `rewrite-accepted` (a rewrite the
  person accepted as the piece), `production-handoff`,
  `production-build` and `production-release`. The style is the
  person's free word: bungo compares it as written and never branches on
  it (rules 5 and 14). A cancelled story is no piece; a story with no
  stage yet is none either.
- **No threshold.** Every stage seen in at least one piece is in the
  process, with its count and its pieces (rule 13). The count is shown
  wherever the stage is named; the person decides what one piece of ten
  means.
- **Deterministic and explained.** The same stories give the same
  record. Stages are ordered by the order bungo's own records depend on
  each other (copy, series bible, rewrite, cinematography, frame sheet,
  accepted rewrite, handoff, build, release); rewrites in different
  styles by how many pieces had them, then by where they came, on
  average, in those pieces, then by style. `derived.pieces` lists, per piece, each stage with the
  record id it was first seen at; `derived.digest` is the digest of that
  list.
- **Edited in the person's words, never read out of them.** The person
  changes the process in their own words ("skip the frame sheet for this
  one", "add the voice session after the frames"). bungo calls no model
  to read a change out of words: the agent names the change with a flag
  (`--skip <stage>`, `--restore <stage>`, `--add <stage> --after|--before
  <stage>`, and `--story <id>` for a skip or restore of one piece) and
  relays the person's exact words with `--relayed-from` and `--verbatim`
  (or `--verbatim-file`), or the person types them at a terminal. The
  edit keeps both: the structured change and the words, unedited, with
  their source (typed, or relayed with where and the digest), exactly as
  `feel` keeps a reaction (rule 4). A shell that belongs to a run cannot
  edit. A stage bungo has no record of (narration) is a step outside
  bungo: it can be added, it is named when a piece comes to it, and it is
  never checked or warned about.
- **Edits survive every derive.** The merge rule: a derive replaces
  `derived` and nothing else; `edits` are append-only and applied again
  to the new derivation in the order they were made, a later edit
  winning over an earlier one. An added stage goes right after (or
  before) the stage it names; a derived stage added this way is moved
  there; when the stage it names is gone, the added stage goes to the
  end, marked `anchor_missing`. A skip or restore of a stage that is not
  in the process changes nothing and is listed in `dormant_edits`; it
  applies again once the stage is back.
- **next recommends from it, and warns; nothing is blocked.** `bungo
  next` reads the story's series record, else the project's. Where the
  draft loop recommends nothing (the piece is accepted, or its accepted
  rewrite was handed off), `recommended` becomes the next stage of the
  process for the piece, with the piece's own ids filled in (`bungo
  rewrite --story <id> --style <the style the past pieces used>`, a
  handoff naming the piece's current rewrite), and the line says how many
  past pieces went through it. A stage whose command names a rewrite, a
  handoff or a build the piece's live chain does not have (the person
  skipped the only rewrite, or the build) has no command: `next.command`
  is null, so `recommended` stays null, and `next.missing` names the
  record (`rewrite`, `production-handoff` or `production-build`, the
  earliest one lacking) and the stages of its kind the person skipped;
  the line says so. A placeholder id is never printed. Of the stages after the one the piece is
  at, not reached and not skipped by the person, the next is the one most
  of the other pieces that reached the same stage went on to first
  (`went_next`), counted over every stage left, ties in process order;
  a stage the person added that comes before that one in the process is
  taken first, whatever its count, also once pieces went through it.
  Counts rank and never filter: a stage one piece went through is still
  listed and still warned about. A cinematography or frame-sheet stage
  is skipped with the rewrites it came in: it counts only the other
  pieces whose rewrite style (the `style` on its observed stage) the
  person did not skip (for the scope or the piece), in its count, its
  styles, the votes and the style its command names; with no such piece
  left it is neither recommended nor warned about. A stage the piece
  went on past without — earlier in the process than the latest stage it
  reached, not skipped by the person — is a warning that names the stage
  and how many past pieces went through it, with the relayed skip
  command. Copy is not such a stage when the chain starts at a rewrite
  the person accepted without accepting the copy (D-58). `Run:` is printed only where
  the workflow supplies `recommended`; otherwise the line names the stage
  and `next`'s own recommendation. No command refuses anything because of
  the record; `production handoff` still needs a rewrite on the story's
  ledger, as it did (D-56, D-62).
- **The piece in hand counts its live chain.** Past pieces count every
  stage their ledger ever showed. The piece `next` is about counts only
  what it has now, starting from what the person accepted and did not
  reopen: the copy in force (the draft loop's acceptance), and the
  rewrite in force (the person's latest acceptance of a rewrite, unless
  a draft round, a reaction to the copy or a copy acceptance came after
  it). With neither, it counts nothing. Then the rewrites of that copy
  (based on it, or on a rewrite of it; for the person's own text, only
  one written while the same text, by digest, was accepted), the rewrite
  in force and the rewrites it was written from, and for the current
  rewrite — the latest, or the one
  the person accepted or that was handed off, until another is accepted
  or handed off or a rewrite is written from it — its acceptance, its
  latest handoff, that handoff's latest production build and that
  build's release. A rewrite of an earlier copy, a superseded rewrite's
  handoff or an old build is never recommended. An exploration build is
  not the production-build stage for any piece. When the person reacted
  to the current rewrite and neither accepted it nor handed it off after,
  the next stage is that rewrite again from its script (`bungo rewrite …
  --from-rewrite <id>`, `next.answers_reaction`).
- **A piece never counts for itself.** The counts `next` shows are of
  the other pieces in the record, also when the record was derived with
  this piece in it, and a stage only this piece went through is not part
  of the process it is compared to (`not_in_process`).

## The record

One file per scope, written by the host only (`src/host/commands.ts`),
beside the stories on the ledger: `story-ledger/workflows/series/<id>.json`
for a series (one file per series, as the rules keep one layer per
series), `story-ledger/workflows/project.json` for the project.

```json
{
  "schema": "bungo-workflow/v1",
  "scope": { "kind": "series", "id": "<series id>" },
  "revision": 2,
  "derived": {
    "derived_at": "<time>",
    "pieces": [
      {
        "story": "<id>",
        "stages": [
          { "stage": "copy", "record": "<acceptance id>" },
          { "stage": "frame-sheet", "record": "<rewrite id>", "style": "<style>" }
        ]
      }
    ],
    "stages": [
      {
        "id": "rewrite:<style>",
        "kind": "rewrite",
        "style": "<style>",
        "observed_in": ["<id>", "..."],
        "pieces": 3
      },
      {
        "id": "frame-sheet",
        "kind": "frame-sheet",
        "observed_in": ["<id>", "..."],
        "pieces": 3,
        "styles": { "<style>": 3 }
      }
    ],
    "digest": "<sha256 of pieces>"
  },
  "edits": [
    {
      "id": "workflow-edit-<hex>",
      "change": { "op": "skip", "stage": "frame-sheet", "story": "<id>" },
      "words": "<the person's words, unedited>",
      "source": { "kind": "relayed", "said_at": "chat", "words_sha256": "<sha256>" },
      "recorded_at": "<time>"
    }
  ],
  "process": [
    {
      "id": "frame-sheet",
      "kind": "frame-sheet",
      "observed_in": ["..."],
      "pieces": 3,
      "skipped_for": [{ "story": "<id>", "edit": "workflow-edit-<hex>", "words": "..." }]
    },
    {
      "id": "narration",
      "kind": "outside-bungo",
      "observed_in": [],
      "pieces": 0,
      "added": { "edit": "workflow-edit-<hex>", "words": "...", "after": "frame-sheet" }
    }
  ],
  "dormant_edits": []
}
```

`process` is `derived.stages` with `edits` applied, rebuilt by the host
on every write, so an agent can read the process as it stands without
applying the edits itself. A skip of the whole scope is `skipped`; one
for a piece is in `skipped_for`.

## The commands

```text
bungo workflow derive [--series <id>]
bungo workflow show [--series <id>] [--story <id>]
bungo workflow edit [--series <id>] --skip <stage> [--story <id>] --relayed-from <where> --verbatim "<their words>"
bungo workflow edit [--series <id>] --restore <stage> [--story <id>] --relayed-from <where> --verbatim "<their words>"
bungo workflow edit [--series <id>] --add <stage> --after <stage> | --before <stage> --relayed-from <where> --verbatim "<their words>"
```

- `derive` writes the record and nothing else; it reads only the
  ledger. Without `--series` it is the project's.
- `show` prints the process, the edits with their words, and whether the
  pieces' records changed since the derive (`stale`; when a story could
  not be read to tell, it prints the line `next` prints); with `--story`,
  where that piece stands. Without `--series`, `--story` selects the
  record `next` reads for that story.
- `edit` takes one change per call and the person's words; each action
  takes only its own flags, as every bungo command does.
- `next` carries `workflow` in `--json`: without a record
  `{recorded: false, derive}`; with one, `scope`, `file`, `revision`,
  `stale`, `recommends`, `of`, `at`, `reached`, `not_in_process`, `next`,
  `outside_before_next`, `passed_without` and `skipped_by_person`. Its
  other keys are unchanged. `next.missing` is there only when the stage
  has no command because the piece lacks the record it names.

## Compatibility

- **No record, no change.** Without a workflow record, `next` recommends
  exactly what it did; where it recommends nothing it adds one line that
  names `bungo workflow derive`, and `workflow.recorded` is false in
  `--json`. No existing key was renamed or removed.
- **No settings.** No module switch, no rules-layer key, no route, no
  model. The command is the opt-in, as `series` and `production` are.
- **Never a failure of next.** A record that cannot be read — not
  JSON, or any part a reader uses of the wrong shape — is a warning in
  `next`, with `workflow.error`, and `next` recommends what it would
  without a record. Other stories are read only for `stale`: one that
  cannot be read makes `stale` null (unknown) and changes nothing else.
- **A broken record is mended by derive.** `bungo workflow derive` moves
  a record it cannot read aside, beside it
  (`<file>.unreadable-<time>`), says so (`moved_aside`) and writes a
  fresh one; the edits in it are not carried over, and the file it was
  moved to keeps them for the person to look at.
- **No gate.** No command reads the record to refuse anything. The
  production handoff's requirement of a rewrite on the ledger is
  unchanged.
- **Stories unchanged.** The story schema stays `bungo-story/v1`; the
  record is read from the stories and written beside them.

## What it must not do

- Block, refuse or delay a command because a stage was skipped.
- Run a stage, dispatch an agent for one, or pick a style or a model.
- Read a change out of the person's words, or record a change without
  them; record an agent's decision as the person's skip.
- Drop or rewrite an edit on a derive.
- Treat a stage label, a style word or a series name as a type: stages
  come from record types, styles are compared as written.

## BDD scenarios

- Three past pieces of a series that went copy → rewrite (style
  storyboard, with a frame sheet) → production: `bungo workflow derive
  --series <id>` writes `story-ledger/workflows/series/<id>.json` with
  copy, rewrite:storyboard, cinematography, frame-sheet and the
  production stages, each seen in the three pieces.
- A fourth piece whose copy variant the person accepted: `bungo next`
  recommends `bungo rewrite --story <id> --style storyboard`, not null,
  and says 3 past pieces went through it.
- A fourth piece that reached the production handoff through another
  rewrite (a plain voiceover rewrite, so without the series' storyboard
  rewrite and its frame sheet): `next` warns, naming rewrite:storyboard,
  cinematography and frame-sheet and the count of past pieces that went
  through each.
- The person's skip of rewrite:storyboard for that piece, relayed with
  their words, silences that warning; the words and the change are on
  the edit; a re-derive keeps the edit and the warning stays silenced.
- `production handoff` for a rewrite that is not on the story's ledger is
  refused as before (`unknown_rewrite`) and records nothing.
- An edit with no words is refused (`needs_person` without a terminal,
  `relay_needs_verbatim` with a relay and no words) and from a run's
  shell (`host_only`); typed at a terminal it records a human source.
- An added step outside bungo is named before the next stage and never
  warned about.
- A piece the draft loop still has work for keeps the draft loop's
  recommendation, and the workflow line prints no `Run:` of its own.
- A copy accepted again: the rewrite of the earlier copy and its
  handoff are not the piece's; next is the rewrite again. A reaction to
  the current rewrite: next is that rewrite `--from-rewrite`. A rewrite
  accepted and handed off after an earlier build: next is the build of
  the new handoff, never the release of the old build.
- One past piece in an animatic style that sorts first, or with the only
  accepted series bible: next after accepted copy is still the storyboard
  rewrite the other three went on to.
- An unreadable record: derive moves it aside and writes a fresh one; a
  record with a null part, or an optional part of the wrong shape, is a
  warning in next that names the derive with its scope; an unreadable
  story elsewhere makes `stale` null in next and in show.
- Review 2: own text accepted again with other text drops the rewrite of
  the earlier text; a rewrite the person accepted without an accepted
  copy is where the piece stands, through handoff and build; a reaction
  then a handoff of that rewrite: next is the build; a stage the person
  added is taken before the stage most pieces went on to, also once one
  piece went through it; a storyboard rewrite skipped for a piece is
  never recommended through its cinematography or frame sheet.
- Review 3: the only rewrite skipped for a piece with accepted copy:
  next's stage is the handoff, with no command (never `<rewrite id>`),
  `missing` naming the rewrite and the skip; the same for an accepted
  rewrite, and for a release with the production build skipped. A
  rewrite accepted without accepted copy, then handed off: no warning
  about copy. With storyboard skipped and a one-off style that ran a
  cinematographer, the storyboard pieces' camera no longer counts or
  votes: next is the plain style most pieces left used; the piece's own
  earlier style is not counted either. `workflow show` prints the
  stale-unknown line; the warning for a file that is not a workflow
  record ends with one full stop and names the derive once.

Tests: tests/core/workflow.test.ts, tests/host/workflow.test.ts.

## Open questions

1. **Staged-path stages.** Adoptions of the staged path's stages
   (outline, script, social) are not observed yet. Proposed: add them
   when a project that uses the staged path asks for its process.
2. **What a past piece is.** Every non-cancelled story of the scope
   with a stage counts, also one still in progress; the counts say how
   many of all pieces went through a stage. Proposed: keep it until a
   real series shows that in-progress pieces mislead; a story's status
   could then mark which pieces are finished.
3. **Moving a stage.** An edit can add a stage at a place, which moves a
   derived one there only when it is added before it was derived. A
   `--move` edit is not offered. Proposed: add it when the person asks
   for one.
