---
schema_version: 1
kind: decision
id: D-skill-inventory
title: Skill inventory (review item 5)
status: pending
description: ""
refs:
  - D-1
  - D-3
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
created_at: 2026-12-03T06:49:22.152Z
updated_at: 2026-12-03T06:49:22.152Z
data:
  source:
    commit: f6c4ae6
    heading: Skill inventory (review item 5)
    path: decisions/skill-inventory.md
  status_note: proposal; mapping not applied (review item 10)
  taken_on: 2026-12-01
---

Taken on 2026-12-01 against two read-only sources, the reference channel repo's skills folder at a cited commit and a global workflows folder, it replaces the inventory in the design draft, which was written against an older checkout. It counts the skills in both sources, proposes a bungo axis for each from its description line and the layer the repo assigns it (flows to `route`, principles mostly to `principles`, templates, the tool catalog and research as dependencies rather than axes, the router not composed), and says what the link counts mean for locking. It lists seven conflicts that exist today, among them two sources that name different models for first drafts (a project routing value, not a bungo decision), a self-review line that cannot take effect, fixed title rules that D-1 abolishes, and a voice file holding a rule that the D-3 axis lint flags. The axis column is a proposal, and the design file records that the mapping has not been applied to the reference skill set (review item 10, partial), so this record stays a draft.
