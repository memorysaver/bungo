---
schema_version: 1
kind: decision
id: D-docs-store
title: docs/ holds AEP-managed project docs at AEP default paths
status: accepted
description: ''
refs: []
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
created_at: 2026-12-03T07:15:40.616Z
updated_at: 2026-12-03T07:15:40.639Z
data:
  acceptance_class: attributed_decision
  accepted_by: memorysaver
---

The owner reserved docs/ so AEP can use its default store paths there. The designs store is therefore docs/design, AEP's default, not project-designs/. The long-form design now lives at docs/design/bungo-design.md. It was previously at project-designs/bungo-design.md, and before that at DESIGN.md in the repository root. docs-draft/ stays untracked and is never staged. Accepted decision records D-1 to D-14 keep their historical source paths, which were correct at the commits they name.
