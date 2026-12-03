---
schema_version: 1
kind: lesson
id: LL-2
title: Pitfalls listed by the design review
status: pending
description: ""
refs:
  - D-5
  - RM-4
  - RM-10
  - RM-12
  - RM-13
paths: []
depends_on: []
layer: null
wave: null
release: null
change: null
changes: []
owner: null
required_checks: []
required_gates: []
risk: standard
created_at: 2026-12-03T06:51:17.066Z
updated_at: 2026-12-03T06:51:17.066Z
data:
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: Pitfalls listed by the review
    part: section 3, review findings
    path: project-designs/bungo-design.md
---

The design review listed seven pitfalls, with their status in the design file: evidence growing with a copy of every skill per run (fixed: evidence holds the candidate and a manifest of digests, and skills are not copied); RPC logs capturing secrets from `env` (not applicable yet: no RPC log is written and the only `env` sent blanks variables); `--expect` protecting only one checkout (not yet); a second routing source for production work (not yet, production is out of scope); terminals staying after adoption (partial: `bungo draft` ends a step's terminal once its result is collected, the staged path does not); three digests for one third-party skill (not yet); and reading files while they are still written (handled locally: collect waits while the agent reports working, and re-hashes the frozen copy). The open ones are carried as draft roadmap items.
