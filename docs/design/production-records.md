# Production records: the ledger after copy (D-56)

Status: built on `feat/production-records`, not released. No version
change comes with it; the changelog entry belongs to the release that
ships it.

## Where things stand

bungo's ledger ends at copy. A rewrite is recorded, a person reacts to
it, and then production — building the piece, watching the build,
putting it somewhere — happens outside bungo with whatever producer the
project uses. None of that is on the record. Months later the ledger
cannot answer the questions that matter about a released artifact:

- Which rewrite was it built from, and under which design tokens?
- Which build is the one that went out, and what source produced it?
- What did the person say about that build, as opposed to the copy?
- Where was it released, and how visible is it there?

The answers exist, scattered across the producer's own files and chat.
What is missing is not a build system. It is the binding between the
decisions bungo already records and the artifact that left.

## D-56 — bungo records production; it never does it

bungo provides a record interface for production and nothing more:

- **Decisions and bindings only.** Four record types on the story's
  ledger: a handoff, a build, a person's reaction to a build, and a
  release. Each names the record before it, so the chain
  `rewrite -> handoff -> build -> reaction / release` is checked by
  lookup, the way a quote is checked elsewhere in bungo.
- **Hashes and references only.** A handoff holds the digest of the
  design tokens, a build the digest of the artifact and a reference to
  its build source. bungo stores no artifact, no tokens and no source,
  and fetches none of them.
- **The producer is free.** A producer is a name in free text — a
  person, a tool, a pipeline. bungo starts no build, picks no producer,
  names no format and applies no visibility setting. Releasing stays
  the person's and the producer's work; bungo records that it happened.
- **An exploration build can never be released.** A build is recorded
  as `production` or `exploration` when it is made. Release refuses an
  exploration build outright. The mode is decided before anyone knows
  whether the build is good, which is when the decision is honest.

This is deliberately not the production stages the design has left open
since the beginning (a second routing source for production work,
published and learned driven by bungo). Those would have bungo dispatch
production steps. This design records production that somebody else
ran, which is the part the ledger is missing today, and it leaves the
larger question open.

## The records

All four live in the story's `records`, next to the rewrite they trace
back to. Nothing about the story file changes: the schema stays
`bungo-story/v1`, and a ledger with no production records reads exactly
as before.

```json
{ "type": "production-handoff", "id": "production-handoff-<hex>",
  "rewrite": "<rewrite id on this ledger>",
  "design_tokens_sha256": "<64 hex, stored lowercase>",
  "producer": "<who or what produces, free text>",
  "recorded_at": "<ISO time>" }

{ "type": "production-build", "id": "production-build-<hex>",
  "handoff": "<handoff id>",
  "artifact_sha256": "<64 hex, stored lowercase>",
  "source_ref": "<the producer's reference to the build source>",
  "producer": "<who or what built it, free text>",
  "mode": "production | exploration",
  "recorded_at": "<ISO time>" }

{ "type": "production-reaction", "id": "production-reaction-<hex>",
  "build": "<build id>",
  "words": "<the person's own words, unedited>",
  "source": "<human, or relayed with where they were said and their digest>",
  "recorded_at": "<ISO time>" }

{ "type": "production-release", "id": "production-release-<hex>",
  "build": "<build id>",
  "url": "<http or https address it was released at>",
  "visibility": "private | public | unlisted",
  "recorded_at": "<ISO time>" }
```

Notes on the shapes:

- The type names are prefixed (`production-…`) so a production reaction
  can never be read as a copy reaction. `bungo feel` and the draft loop
  ignore all four types; a reaction to a build moves no round, runs no
  extractor and enters no voice log.
- `source_ref` is opaque: a commit, a path, a job id, whatever the
  producer calls its source. bungo records it as given. Checking that
  it still resolves is the producer's business, the same way a frame
  sheet leaves joining prompt text downstream.
- A reaction's `source` is the existing person source: typed at a
  terminal, or relayed word for word with where the words were said
  (rule 4). There is no replay form: words about a build that nobody
  confirmed are not recorded as the person's.
- A release is a record of a fact, not an instruction. Changing the
  visibility where the build lives is done there, by whoever owns that
  place, and recorded as a new release record.

## The commands

One command with an action, like `series` and `technique`, because the
four records are one chain and `list` reads it back:

```text
bungo production handoff  --story <id> --rewrite <rewrite id> --design-tokens-sha256 <sha256> --producer "<who or what>"
bungo production build    --story <id> --handoff <handoff id> --artifact-sha256 <sha256> --source-ref "<ref>" --producer "<who or what>" --mode production|exploration
bungo production reaction --story <id> --build <build id> --relayed-from "<where>" --verbatim "<their words>"
bungo production reaction --story <id> --build <build id>   (the person, at a terminal)
bungo production release  --story <id> --build <build id> --url <url> --visibility private|public|unlisted
bungo production list     --story <id>
```

Each action takes only its own flags; another action's flag is refused
before anything is read or recorded, as everywhere else. A recording
command prints the record and the next step of the chain; `--json`
carries `production` (the record) and `revision`, and `list` carries
every record oldest first. The bundled skill gains a `production`
procedure, and the help map a group after the draft loop.

## Validation

Everything is checked before anything is written, and a refusal records
nothing:

- **Digests** are 64 hex characters, stored lowercase
  (`invalid_sha256`). A short or mistyped digest would bind a build to
  nothing, so it is refused rather than recorded as given.
- **References resolve on this story's ledger**: a handoff's rewrite
  (`unknown_rewrite`), a build's handoff (`unknown_handoff`), a
  reaction's and a release's build (`unknown_build`). A record from
  another story does not count; the chain belongs to one piece.
- **Mode and visibility** are the closed lists above
  (`invalid_mode`, `invalid_visibility`), and a release URL must be an
  http or https address (`invalid_url`).
- **Release** requires a production build: an exploration build is
  refused (`exploration_not_releasable`), and so is a build whose
  handoff, or that handoff's rewrite, is not on the ledger
  (`production_chain_broken`) — the second can only happen on a
  hand-edited ledger, and it is refused rather than traced halfway.
- **A reaction** needs the person's words and their source, typed or
  relayed (rule 4). The build is checked before anyone is asked for
  words, so a mistyped id costs no answer.
- Recording is the host's, outside a run (`requireHost`), like every
  other ledger write. `list` reads only.

What is not checked, on purpose:

- **Whether the rewrite was accepted.** A handoff names a rewrite that
  exists; it does not require a person's acceptance of that rewrite,
  and neither does a release. In this version the chain proves which
  script a build came from, not that the script was final. Requiring
  acceptance is a real candidate for a later version — a rewrite's
  standing today is a reaction and a next rewrite, not a recorded
  acceptance of its own — and it should be decided with that shape in
  view, not bolted on here. Until then, a handoff of an unaccepted
  rewrite is visible on the ledger as exactly that.
- Whether the digests match files anywhere, whether the source
  reference resolves, and whether the URL serves the artifact. bungo
  holds no copy of any of them and fetches nothing. The digest binds;
  whoever holds the artifact can check it.

## Compatibility

- **Old ledgers read as before.** The four types are additions to the
  record union; nothing existing changes shape, and no reader's answer
  changes for a story without production records. `bungo next` derives
  the same next step: production is recorded alongside the loop, never
  as a stage of it.
- **An older bungo** reading a ledger with production records does not
  know the types. Its readers filter by type, so the records are
  skipped rather than misread; that is the safe direction, and a
  project pins its bungo version anyway.
- **No settings.** No module switch, no rules-layer key, no route. The
  command is the opt-in, the way `series` is. A project that never
  records production sees one more line in the help map and nothing
  else.
- **No new numbers.** No cap, threshold or score comes with this
  (rule 13): how many builds a piece takes is the production's
  business.

## What it must not do

- Run, schedule or check a build; fetch an artifact, a source or a URL;
  publish, unpublish or change a visibility anywhere.
- Name a producer, a tool, a format or a platform. `producer`,
  `source_ref` and `url` are the project's words and references.
- Turn a reaction to a build into copy feedback, or let it move the
  draft loop. How a build reads and how the copy reads are different
  judgements, recorded apart.
- Make an exploration build releasable after the fact. There is no
  flag that re-modes a build; a build for release is built and
  recorded as one.

## BDD scenarios

- A handoff naming a rewrite on the ledger records the rewrite, the
  design-token digest (lowercase) and the producer; a handoff naming a
  rewrite that is not there is refused and records nothing.
- A build naming its handoff records the artifact digest, the source
  reference, the producer and the mode; an unknown handoff or an
  unknown mode is refused.
- A digest that is not 64 hex characters is refused, for design tokens
  and for the artifact alike.
- A reaction relayed word for word records the person's words against
  the build with a relayed source; typed at a terminal it records them
  with a human source; with neither, it records nothing and names the
  relayed form.
- A production build releases with a URL and a visibility; an
  exploration build's release is refused, naming the mode.
- `list` prints the chain oldest first and records nothing; a story
  with no production records says so and names the handoff command.
- Each action refuses another action's flags before recording.

## Open questions

1. **Accepted-rewrite enforcement.** Should a handoff (or a release)
   require the person's recorded acceptance of the rewrite? Proposed:
   not in this version, for the reason above; revisit when a rewrite
   has an acceptance of its own to check against.
2. **More than one artifact per build.** A build today is one digest.
   A production that hands back a video, a thumbnail and captions
   records three builds or one package digest. Proposed: one digest
   until a real production shows the shape it needs; the record can
   grow a list without breaking the chain.
3. **A check command.** `list` shows the chain; nothing yet reports a
   chain that no longer resolves (a hand-edited ledger) or a build
   with no reaction and no release. Proposed: add it when somebody
   asks the ledger that question, not before.
4. **Published and learned.** A release record is the first fact those
   stages would need. Whether bungo ever drives them stays the open
   question it was; this design only makes the fact available.
