---
schema_version: 1
kind: decision
id: D-examples-voice
title: The indiehack-in example keeps its brand and model ids and ships the real voice file
status: accepted
description: ''
refs:
- D-examples-public
- RM-41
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
created_at: 2026-12-03T13:54:30.034Z
updated_at: 2026-12-03T13:54:32.321Z
data:
  acceptance_class: attributed_decision
  accepted_by: memorysaver
  answers_open_questions_of: D-examples-public
  decided_by: owner
  decided_on: 2026-12-03
  source:
    from: owner
    heading: Public repository rules
    path: AGENTS.md
    recorded_on: 2026-12-03
---

The owner answered the three open questions of D-examples-public on 2026-12-03. This decision records the answers; D-examples-public stays as accepted and every other rule of it still applies.
(1) The brand name is kept: display name "indiehack in", id indiehack-in, skill prefix ih/.
(2) The real model ids are kept in the example's routes.
(3) The example's style skill ih/voice is the channel's real voice file, not a generic rewrite, because the owner will release that voice through the channel. It is story-rules/skills/ih-voice/voice.md, registered with "entry": "voice.md" and given only the frontmatter bungo reads (name, description, metadata.axis: style). Section 1, the voice, is word for word. The supporting quotes in section 2 keep their text, their date and whether each is the person's own message or a paraphrase; message ids, internal file names and paths, and the name of an internal episode are taken out, and so are the internal file names in sections 3 to 5. The file calls the speaker the channel's host and gives no name; no host name is invented. These quotes are the only real quotes allowed in examples/.
Unchanged: every other skill of the example stays a generic rewrite written for it; every goal, reaction, choice and other word a person gives in the example stays invented, including the voice confirmation and the sentence kept in the voice; no owner's name, ids, handles, employer names, voice or TTS details, email addresses or absolute paths; tests/examples.test.ts still scans examples/ with the same terms. The lock, the voice confirmation, the kept sentence and the voice check were refreshed through bungo's own commands, with a stand-in reviewer for the voice check.
Rejected: keeping the generic voice (the owner is releasing the real one, and the example is meant to show it); publishing the voice file unedited (its message ids and internal file names identify internal systems and are not part of the voice).
