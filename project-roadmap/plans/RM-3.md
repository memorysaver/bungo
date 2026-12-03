---
schema_version: 1
kind: roadmap
id: RM-3
title: Repo mode for work that must run inside the channel repo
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
created_at: 2026-12-03T06:50:54.371Z
updated_at: 2026-12-03T06:50:54.371Z
data:
  also_in:
    - 4. Status at 0.6.0
    - 5. Known limits
  design_status: partial
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: 7. What the agent loads is more than what bungo records — partial.
    path: project-designs/bungo-design.md
---

Agents run in an isolated run dir; work that has to run inside the channel repo is refused or warned about, not supported. Missing: a "repo mode" for production work that must run inside the channel repo, and a choice between bungo's composition and the repo's own trigger-based router for that mode.
