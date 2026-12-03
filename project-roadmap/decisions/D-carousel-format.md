---
schema_version: 1
kind: decision
id: D-carousel-format
title: a copy format (carousel teaching cards) is a series layer with route skills, not a code path
status: accepted
description: ''
refs:
- RM-42
- RM-43
- RM-44
- RM-45
- RM-46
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
created_at: 2026-12-03T14:17:14.959Z
updated_at: 2026-12-03T14:17:35.075Z
data:
  acceptance_class: attributed_decision
  accepted_by: memorysaver
  decided_by: owner
  decided_on: 2026-12-03
  design_section: docs/design/bungo-design.md D-15
  owner_words_paraphrased: add the missing rules through aep; bungo writes the teaching copy page by page, images follow
  source:
    from: owner
    recorded_on: 2026-12-03
---

Context: a channel's producer wants bungo to write the copy for a social carousel of teaching cards, page by page, with the images made from it afterwards. The owner asked for the missing rules to be added through aep.
Decision: a format is rules, not code. The writer's variant text is free text, so the page contract is a route skill (ih/carousel-cards in examples/indiehack-in: a cover, 3 to 8 teaching pages and an ending; per page "Page n / role", Headline of 14 characters at most, Body of 40 at most, Image = what to draw or show; pages separated by one blank line so a reviewer names a page like a paragraph). The reviewer's bars are a second route skill (ih/carousel-review-axes). A series layer (social-carousel) removes the route skills the format does not use with a reason, adds its own on stages.copy.roles.writer and .reviewer, and names a genre (social-carousel) for kind, description and modules. A story picks it with the flag bungo already has: `bungo story add --series social-carousel`. The brand layer is not touched; other stories keep the shared layer's routes. No src change; rule 5 holds (nothing in src/ knows a page).
Also: the confirmed voice is project-wide (bungo setup voice), so the example composes ih/voice on the style axis in its shared layer, not only in its brand layer; a story added without --brand no longer warns voice_not_composed. The code was right; the example was not.
Rejected: a genre alone (a genre's skills apply to every role of every stage and it cannot remove a skill, so it cannot swap the copy stage's routes); a page schema checked by the host (a fixed copy type in code, against rule 5); a new `story add --genre` or `story series` flag now (the owner preferred no src change); a story layer per story (works for an existing story, but a person would hand-write a layer to try a format).
Limits: one series per story; --series only at story add; caps are advice to the writer and bars for the reviewer, not counted by the host; the example's voice check is out of date until it runs again with an agent.
