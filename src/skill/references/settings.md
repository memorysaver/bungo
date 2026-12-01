---
name: bungo-settings
description: The settings of a bungo project that a draft round needs, and where they live.
---

# Settings

They live in the project's rules layers, `story-rules/layers/`: `shared.json`
for the whole project, then `brand/`, `series/` and `story/` layers on top.
The more specific layer wins. They are your person's choices: change one
only when they tell you to, and tell them what you changed. After changing a
skill, run `bungo lock`.

bungo has no defaults for any of these. What is missing is reported by name,
and nothing is dispatched until it is set.

## Routes: which agent does what

```json
"routing": {
  "copy.writer":     { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "copy.reviewer":   { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "copy.researcher": { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "feel.extractor":  { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" }
}
```

- `kind` is the agent CLI: `claude`, `codex` or `agy`. A key may be written
  without the stage (`"writer"`).
- `copy.writer` writes the variants. `copy.reviewer` makes the brief, the
  re-check and the review. `copy.researcher` runs the fill step (and the
  `research` module). `feel.extractor` reads a reaction for entries; without
  it the words are recorded and nothing is taken from them.
- bungo never picks a model and never falls back to another agent.

## Caps

```json
"review_loop": { "max_rounds": 3 },
"fill": { "max_attempts": 2, "max_gaps": 8 }
```

- `max_rounds`: how many rounds are written. At the cap the person accepts
  one, or raises it.
- `fill.max_attempts`: how many times one round may send an agent to fetch,
  counting attempts whose result was rejected. `fill.max_gaps`: how many
  gaps one fetch is given; the rest stay gaps.

## Modules

```json
"modules": { "fill": true, "research": false, "outline": false, "fact_check": false }
```

Every module is off unless a layer switches it on, for the project, for a
genre (`"genres": {"<id>": {"modules": {...}}}`) or for one story.

- `fill`: after the brief, an agent with network access fetches the
  original sources for the gaps. It needs the `copy.researcher` route and
  the `fill` caps. Switch it off for a genre that has no sources.
- `research`, `outline`, `fact_check`: steps before and after the writer.

## Genres and skills

A project declares its genres under `"genres"` and names one with
`"genre"`. A genre can carry its own principle skills and switch modules.
Skills sit on four axes: `route` (what a step does), `style` (the voice),
`principles` (quality floors), `persona` (how an agent talks to the person).
bungo ships none; the project composes them by layer.

## See what a round would be assembled from

```text
bungo draft --story <id> --dry-run
bungo story show --story <id>
```
