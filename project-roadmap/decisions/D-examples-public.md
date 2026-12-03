---
schema_version: 1
kind: decision
id: D-examples-public
title: examples/ is public and de-identified
status: accepted
description: ''
refs:
- D-docs-store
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
created_at: 2026-12-03T11:38:50.487Z
updated_at: 2026-12-03T11:38:55.395Z
data:
  acceptance_class: attributed_decision
  accepted_by: memorysaver
  decided_by: owner
  decided_on: 2026-12-03
  open_questions:
  - Keep the brand name indiehack in / indiehack-in / ih/ in the example?
  - Keep the real model ids in the example's routes, or use placeholders?
  - Is it acceptable that the example ships generic rewrites of the voice and principle skills instead of the originals?
  source:
    base_commit: e6a4eae
    from: owner
    heading: Public repository rules
    path: AGENTS.md
    recorded_on: 2026-12-03
---

examples/ is tracked and public. An example may be built from a real project's bungo setup; the first one, examples/indiehack-in, is built from a real channel's setup (its current rules layers and brand kit, and an earlier run with all four layers, setup records and a story ledger). Everything in an example is de-identified according to the de-identification audit made for it (kept outside the repository, because it names what it removes): no owner's name, no host, channel or account ids or handles, no employer names, no voice ids, no email addresses, no absolute paths, no real quotes of a person, no unreleased real content, no run state (.bungo/) and no evidence of real runs. The words and answers a person gives in an example (goals, reactions, choices) are invented, and the example's README says so. Skills are written for the example: short generic versions that keep the structure of the real ones (the tension, the rule, examples both ways), not their text. The setup records and the ledger are produced by bungo's own commands, with a stand-in agent where a round needs one, so bungo accepts them. Every example runs: bungo status and bungo lock --check exit 0, and tests/examples.test.ts checks that and scans examples/ for identifying strings. AGENTS.md (Public repository rules) holds the binding rule.
Open questions, carried as such and not settled by this decision: (1) the brand name is kept (display name "indiehack in", id indiehack-in, skill prefix ih/); if the owner says no, the brand is renamed to a neutral id in one mechanical pass. (2) The model ids in the example's routes are kept as the real route example; the alternative is generic placeholders. (3) The example ships generic rewrites of the channel's voice and principle skills, not the originals, so the real voice file is not published; whether that is acceptable is the owner's to confirm.
Rejected: keeping examples/ local and untracked (the example could not be read or run from a GitHub install, and nothing would check it); publishing the real skills or the real run with names masked (the craft text and the quotes identify the channel and its owner even without names).
