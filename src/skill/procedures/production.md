---
name: bungo-production
description: Record production done outside bungo — a handoff, a build, your person's reaction to it, and its release — as hashes and references on the ledger.
---

# Production records

Production happens outside bungo: another tool, pipeline or person builds
the piece from a rewrite. bungo never runs that build and never publishes
anything. What it keeps is the record, so a released artifact can always
be traced back to the rewrite and the design tokens it was made from.

```text
bungo production handoff --story <id> --rewrite <rewrite id> --design-tokens-sha256 <sha256> --producer "<who or what>"
bungo production build --story <id> --handoff <handoff id> --artifact-sha256 <sha256> --source-ref "<ref>" --producer "<who or what>" --mode production|exploration
bungo production reaction --story <id> --build <build id> --relayed-from chat --verbatim "<their exact words>"
bungo production release --story <id> --build <build id> --url <url> --visibility private|public|unlisted
bungo production list --story <id>
```

- Record the handoff when a rewrite goes to the producer. The digest is
  of the design tokens as handed over; the tokens themselves stay with
  the producer. `--producer` names who or what produces, in your own
  words for it: a person, a tool, a pipeline.
- Record each build the producer hands back. `--artifact-sha256` is the
  digest of the built artifact, `--source-ref` is the producer's own
  reference to the build source (a commit, a path, a job id). bungo
  records both as given and fetches neither.
- `--mode exploration` is for a build made to try something. It is
  recorded like any build and can never be released: `release` refuses
  it. When a build is meant to go out, it is `--mode production`.
- `reaction` is how a build reads, in your person's exact words, never a
  summary. It is not `bungo feel`: it answers the build, not a round of
  copy, and it starts nothing. Show them the build first; do not answer
  for them.
- `release` records where a production build was put and how visible it
  is there, after it was put there. Putting it there is your person's
  and the producer's work. A later change of visibility is a new release
  record.
- The chain is checked every time: a handoff names a rewrite on the
  ledger, a build names its handoff, a reaction and a release name their
  build. A digest that is not 64 hex characters, or a reference that is
  not on the ledger, is refused and nothing is recorded.
- `list` prints the story's production records oldest first, and records
  nothing. With `--json`, one recording command carries `production`
  (the record) and `revision`; `list` carries `production` (every
  record).
