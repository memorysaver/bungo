---
schema_version: 1
kind: lesson
id: LL-7
title: An earlier round's left-out list is not an instruction for the next writer
status: pending
description: ''
refs:
- D-19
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
created_at: 2026-12-03T16:34:33.584Z
updated_at: 2026-12-03T16:34:33.584Z
data:
  source:
    from: a real run
    recorded_on: 2026-12-04
---

In a real run, round 1 left seven gaps out because the material named them and did not explain them, and the fill module was off. The person reacted, and three files were attached that cover several of them. Until round 2 was written, `bungo next` and `bungo story show` still printed round 1's LEFT OUT block, "The writer was told to leave them out of every variant", right above "For the next round: bungo draft". Round 2 itself was right (its own brief checked the new material, and it left out one gap), but the state commands spoke of round 1's list as if it held for round 2, and a test required it.

Lesson: what a round left out is a fact about that round and the material it had. Once the person has reacted and a new round is next, it is history: the next round's brief checks the material again, and the person may have attached what was missing. A status command that repeats an old instruction in the present tense, next to the command for the next step, reads as an order to whoever acts next, person or agent.

How to apply: when a state command (`next`, `story show`, `status`) shows something a past step was told, decide whether it still holds for the step that comes next. If it does not, say it as history with its round and what it was based on, and keep it out of the field an agent reads as current (here `draft.left_out` is null and the old list is `draft.previous_left_out`). Test the window between a reaction and the next round, not only the states right after a round is written.
