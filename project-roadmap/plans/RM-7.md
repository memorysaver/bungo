---
schema_version: 1
kind: roadmap
id: RM-7
title: hc templates and the first-message answer
status: pending
description: ""
refs:
  - RM-1
  - D-5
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
created_at: 2026-12-03T06:50:54.424Z
updated_at: 2026-12-03T06:50:54.424Z
data:
  also_in:
    - 4. Status at 0.6.0
  design_status: partial
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: 12. Template vs direct argv — partial.
    path: project-designs/bungo-design.md
---

Direct argv is the one path and hc templates are not used. hc's `first_message` answer is saved in the run state but nothing acts on `sent: false`; since 0.3.0 the first-output check catches a first message that never lands.
