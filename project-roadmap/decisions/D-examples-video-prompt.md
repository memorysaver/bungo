---
schema_version: 1
kind: decision
id: D-examples-video-prompt
title: Three video-prompt scenarios in examples/ are published outputs of real 0.24.0 runs
status: accepted
description: ''
refs:
- D-examples-public
- D-examples-voice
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
created_at: 2026-12-16T14:46:31.643Z
updated_at: 2026-12-16T14:46:31.811Z
data:
  acceptance_class: attributed_decision
  accepted_by: owner
  decided_by: owner
  decided_on: 2026-12-16
  source:
    from: owner
    heading: Public repository rules
    path: AGENTS.md
    recorded_on: 2026-12-16
---

On 2026-12-16 the owner asked for the outputs of three real bungo 0.24.0 runs to be published as examples, so that a reader sees what bungo writes for Kling 4.5, text to video. This is a narrow exception to two rules of D-examples-public, "no real quotes of a person" and "no evidence of real runs", and to the line of D-examples-voice that makes the quotes in the voice file the only real quotes allowed in examples/. D-examples-public and D-examples-voice stay as accepted, and every other rule of theirs still applies.
The exception covers three scenarios under examples/video-prompt and nothing else: life-busy-dad, life-typhoon-knock and life-grandma-video-call. For these it allows exactly:
(1) The theme sentence of each scenario, quoted as it was given.
(2) The three output files of each scenario, as bungo filed them and not edited, known defects included: MODEL_PROMPT.md (the final-pass copy), MODEL_PROMPT-draft.md (the assembled draft) and ALIGNMENT.md (the sheet for the person). What is wrong in them is said in examples/README.md.
(3) In examples/README.md, the list of bungo commands of each run, with its story, variant, rewrite and video-prompt ids.
Unchanged: no ledger, evidence tree, run state, log, task text, agent note or direction text of these runs is published; no person's, agent's or host's name, no ids or handles of accounts, no email addresses, no absolute paths; examples/README.md says which words are a person's and what an agent filled in; examples/video-prompt still runs as a bungo project, and tests/examples.test.ts scans it with the same terms. The settings in examples/video-prompt/story-rules need no exception: D-examples-public already lets an example be built from a real project's setup.
Another scenario, or any other file of these runs, needs a decision of its own.
The owner also asked for the short Examples section in the root README.md.
Rejected: inventing the theme sentences or rewriting the outputs (they would no longer show what bungo produced); leaving out the run ids (the commands would no longer be the ones that were run).
