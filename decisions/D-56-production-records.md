# D-56 — bungo records production; it never does it

Status: released in 0.17.0 (PR #55). Design:
`docs/design/production-records.md`. Native record:
`project-roadmap/decisions/D-56.md`.

## Decision

Production happens outside bungo, with whatever producer a project
uses. bungo provides the record interface for it and nothing more:
four ledger record types — `production-handoff`, `production-build`,
`production-reaction`, `production-release` — written by
`bungo production handoff|build|reaction|release|list`.

- Decisions and bindings only. Each record names the one before it
  (build -> handoff -> rewrite), and every reference is checked
  against the story's own ledger before anything is written.
- Hashes and references only: the design-token digest on a handoff,
  the artifact digest and an opaque build-source reference on a build,
  the release URL and visibility on a release. bungo stores and
  fetches none of the things themselves.
- The producer is free text. bungo runs no build, picks no producer,
  names no format or platform, and publishes nothing.
- A build is `production` or `exploration`, decided when it is
  recorded. An exploration build can never be released; release
  refuses it, and refuses a build whose chain back to a rewrite is
  not on the ledger.
- A reaction to a build is a person's own words, typed or relayed
  word for word, on its own record type: apart from `bungo feel`, it
  moves no draft loop and runs no extractor.

## Not decided here

- Whether a handoff or a release should require the person's recorded
  acceptance of the rewrite. This version enforces only that the
  rewrite exists on the ledger; acceptance enforcement is future
  work, to be decided when a rewrite has an acceptance of its own.
- Whether bungo ever drives production, published or learned stages.
  This records production somebody else ran; it does not dispatch it.
