---
schema_version: 1
kind: lesson
id: LL-6
title: Agents cannot transcribe host-known ids; the host binds what it dispatched
status: pending
description: ''
refs:
- D-18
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
created_at: 2026-12-03T16:09:24.499Z
updated_at: 2026-12-03T16:09:24.499Z
data:
  source:
    from: a real run
    recorded_on: 2026-12-04
---

A real draft round was rejected at its brief step (round 2, attempt 4) with "package digest mismatch": the agent copied the 64-hex package digest from its prompt into result.json and dropped five hex digits. Nothing was wrong with the brief it wrote. The prompt had asked it to copy the run id, round, attempt, a 32-hex nonce and the package digest exactly, and other steps asked reviewers for the attempt id and 64-hex tree digest of what they reviewed. All of these are values the host already held.

Lesson: do not make an agent transcribe a value the host knows, least of all long random hex. An LLM copies such strings unreliably, and a check on the copy fails good work for a slip. Bind on the host instead: the host knows which packet it put into which dir for which attempt, so it checks the dir and the packet itself. A value an agent repeats anyway is at most advisory: a different id or a far digest still refuses the file, a near copy of a digest is a slip and is ignored with a note.

How to apply: when a prompt, an output shape or a validator asks an agent to repeat an id, a digest, a nonce or a schema name, remove the request and derive the value on the host. Keep asking for choices among items the agent was shown (variant ids, claim ids, file names) and for facts only the agent has; check those against the host's own lists.
