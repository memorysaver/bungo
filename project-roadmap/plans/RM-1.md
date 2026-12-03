---
schema_version: 1
kind: roadmap
id: RM-1
title: 'Product direction: a CLI that walks AI agents through writing copy'
status: pending
description: ''
refs:
- D-1
- D-2
- D-3
- D-4
- D-5
- D-6
- D-7
- D-8
- D-9
- D-10
- D-11
- D-12
- D-13
- D-14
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
created_at: 2026-12-03T06:50:54.345Z
updated_at: 2026-12-03T07:01:31.620Z
data:
  design: project-designs/bungo-design.md
  source:
    commit: f6c4ae6
    heading: bungo; Why; The copy workflow
    path: README.md
  updated_from_commit: 753aa32
---

Purpose: bungo helps AI agents write copy, as a single-file Node CLI that walks an agent through producing copy step by step, from topic, title and hook to scripts and social posts, with a look back once the piece is live. The problem it answers: copywriting rules pile up and scatter across skills and repositories, the same rule often exists in two versions, and an agent may not read the right one. Readers: the agent that drives bungo, which reads `bungo --help` and the bundled skill (`bungo --skill`), and the person it talks to, who reads each round, says how it reads and is the only one who accepts a piece. Goals, as the README states them: a single source of state (where a piece stands is read only from the ledger), explicit rule composition (the CLI computes the skills applied at each stage, not the agent), and reproducible results (every run records and locks the skill versions and inputs it used). Outcome: copy is written in the loop draft, feel, draft, accept, where an agent writes two or three variants, an independent review gives notes, the person's own words (typed or relayed word for word) drive the next round, and nothing is final until the person accepts it; the agent writes, bungo decides the next step, the rules that apply and whether a result can be adopted, and hc runs the terminals. Decisions D-1 to D-14 and the long-form design in `project-designs/bungo-design.md` say how this is met so far.
