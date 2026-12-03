---
schema_version: 1
kind: roadmap
id: RM-2
title: Prevent writes outside the candidate dir at OS level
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
created_at: 2026-12-03T06:50:54.359Z
updated_at: 2026-12-03T06:50:54.359Z
data:
  also_in:
    - 5. Known limits
  design_status: fixed (host-verified only); nothing at OS level
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: 1. Write boundary relies on agent flags the reference repo forbids — fixed (host-verified); prevention at OS level not yet.
    path: project-designs/bungo-design.md
---

The write boundary is checked, not enforced: the host refuses to read or adopt anything outside an attempt's candidate dir, but nothing stops a worker process from writing elsewhere on disk or calling hc itself. Agents now run with their permission prompts off, so only the isolated run dir and the host's check stand between a worker and the rest of the disk; hc variables are only blanked in its environment. The "worker cannot list terminals" probe the review asked for is not implemented.
