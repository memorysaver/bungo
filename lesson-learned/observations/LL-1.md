---
schema_version: 1
kind: lesson
id: LL-1
title: A real run of the staged path cost two hours and produced no copy
status: pending
description: ""
refs:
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
created_at: 2026-12-03T06:51:17.049Z
updated_at: 2026-12-03T06:51:17.049Z
data:
  moved_from: DESIGN.md
  source:
    commit: f6c4ae6
    heading: Design decisions
    part: intro, the 0.3.0 paragraph
    path: project-designs/bungo-design.md
---

A real piece taken through 0.2.0 took over two hours and never reached a line of copy: topic research went through three review rounds, the scoring-standard proposal failed review twice, an outline that already existed had to be written again, a review loop had no way to say "accept this as it is", and an agent's folder-trust dialog stalled runs. The owner's conclusion: bungo is not deterministic code generation; what matters most is how the copy feels to a person and whether it is aligned with them, and two hours per version without knowing its quality costs too much. It led to D-5: one command writes a round, one independent review pass gives notes, and the person's own words about how it reads drive the next round.
