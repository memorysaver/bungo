---
schema_version: 1
kind: roadmap
id: RM-4
title: "Third-party skills: reuse the reference lock and add a reviewed lock update flow"
status: pending
description: ""
refs:
  - RM-1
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
created_at: 2026-12-03T06:50:54.383Z
updated_at: 2026-12-03T06:50:54.383Z
data:
  also_in:
    - 4. Status at 0.6.0
    - Pitfalls listed by the review
  design_status: fixed, with named parts not yet
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: 8. Lock lifecycle and ownership — fixed.
    path: project-designs/bungo-design.md
---

Not yet: reusing the reference repo's existing third-party lock and pins files as the single source for third-party skills, and a lock update flow through review. The review's pitfall "three digests for one third-party skill" is also still open.
