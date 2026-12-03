---
schema_version: 1
kind: lesson
id: LL-8
title: A source's extracted text can read complete while its tables and images are gone
status: pending
description: ''
refs:
- D-21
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
created_at: 2026-12-03T17:32:35.518Z
updated_at: 2026-12-03T17:32:35.518Z
data:
  source:
    design: docs/design/bungo-design.md
    heading: D-21 worked example
    observed_on: 2026-12-03
---

Taking the worked example of D-21 (Addy Osmani's X Article, fetched through the X API on 2026-12-03), the article's plain text read as a whole essay, yet the post listed 18 media items and none of them was in the text: the ladder's table (the text says 'The bottleneck column is really a plot…' with no column anywhere), a list of three kinds of answer announced with a colon and never given, the validation list, the list of prompts, and the words before a closing bracket in the mention of the linked essay. A reading made from that text would describe the table from memory or skip it without saying so. What to do: record what an extraction lost when a source is attached (`--source-note` in D-21), have the reading list visible losses with an anchor in the text (`source_quality`), and have its reviewer check for losses the reading missed. Signs to look for: a sentence ending in a colon followed by the next heading, a reference to a table, column, row or image that is not in the text, unbalanced brackets.
