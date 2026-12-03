---
schema_version: 1
kind: roadmap
id: RM-5
title: Apply the axis mapping to the reference skill set
status: pending
description: ""
refs:
  - RM-1
  - D-skill-inventory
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
created_at: 2026-12-03T06:50:54.399Z
updated_at: 2026-12-03T06:50:54.399Z
data:
  also_in:
    - 4. Status at 0.6.0
  design_status: partial
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: 10. Three axes vs the repo's five layers; style is mostly not a skill — partial.
    path: project-designs/bungo-design.md
---

The repo's five layers are mapped onto bungo's axes as a proposal in the skill inventory; it has not been applied to the reference skill set. A lock entry's `entry` field lets a style be a folder whose entry is not `SKILL.md`; templates, catalogs and research tools are dependencies reached through `skill_refs`.
