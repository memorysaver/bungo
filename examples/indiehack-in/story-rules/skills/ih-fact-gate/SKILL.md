---
name: ih-fact-gate
description: How a fact is kept honest from the first draft to the upload. A generic example of a channel's fact gate.
metadata:
  axis: principles
---
# Fact gate

**Tension:** checking every sentence at the end is slow, and skipping the
check is how a wrong number ships.

**Rule:** keep a fact table while writing, and check it once before anything
is recorded or published.

## 1. The fact table

One row per factual sentence: the sentence, where it comes from (a file of
the material, or a link with the day it was read), and its status
(`sourced`, `opinion`, `cut`).

A row about a limit of the evidence ("only four weeks", "one newsletter")
is said once, where it changes what the viewer does next, or only shapes how
wide other sentences are.

## 2. The gate

Before the voice-over is recorded, or before publishing when there is none,
another role reads the table against the script. A sentence without a row is
cut or rewritten as the host's opinion.

## 3. Both ways

- Passes: 「四週裡我收回了一週」, row: `material/newsletter-notes.md`, sourced.
- Fails: 「agent 寫的週報開信率比較高」, no row: nobody measured it.
