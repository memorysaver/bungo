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

Before `bungo draft`, fill the `copy.writer` and `copy.reviewer` routes
(`init` writes empty placeholders), set `"review_loop": {"max_rounds": <n>}`
in a rules layer, record a goal with `bungo setup goal` or
`bungo goal --story <id>`, and give a topic or material with `bungo story topic` or
`bungo story add-material`. Voice and the scoring standard are optional for
`draft`. With fill on, also set the `copy.researcher` route and fill caps.

At a terminal, `init` may ask: "Record the project's default goal now? It is
five short answers." It can be skipped; `bungo setup goal` records it later
at a terminal. A piece's goal can be relayed word for word with
`bungo goal --story <id>` and the flags in the `setup` procedure.

`bungo init --brand <id>` and `bungo story add --story <id> --brand <id>`
attach a brand to a new story. Fresh `init` writes a missing brand layer as
a stub. To set or change an existing story's brand without a terminal:
`bungo story brand --story <id> --brand <id>`. The layer at
`story-rules/layers/brand/<id>.json` must already exist, as it must when
`init` only adds a story to an existing project.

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

## Register an existing skill folder

Add a root alongside `house` in `story-rules/skill-sources.json`. Here
`brand-kit` is an existing folder in the project:

```json
{
  "schema": "bungo-skill-sources/v1",
  "roots": {
    "house": { "kind": "in-repo", "path": "story-rules/skills" },
    "kit": { "kind": "in-repo", "path": "brand-kit" }
  },
  "skills": {
    "house/voice": { "root": "kit", "path": "voice", "entry": "README.md", "axis": "style" },
    "house/principles": { "root": "house", "path": "principles", "axis": "principles" },
    "house/youtube-ops": { "root": "kit", "path": "youtube-ops", "axis": "route" }
  }
}
```

`root` names a configured root; its location is relative to the project.
`path` is the skill's folder inside that root. `entry` is a file inside the
skill folder, defaulting to `SKILL.md`. `axis` is one of `route`, `style`,
`principles`, `persona`; the skill id's prefix does not choose its root.

One skill is one small subfolder with its entry. Do not register `path: "."`
for a whole brand kit that also holds images and video. `bungo lock` records
the whole skill folder, and the run packet copies it, including assets.
Keep binaries (png, mp4, and so on) outside the skill folder unless the
skill actually needs them in the packet.

Put voice and channel visuals/format on `style`, quality floors on
`principles`, and title / YouTube operations (what a step does) on `route`.
For the skills above, a brand layer can compose voice like this:

```json
"stages": {
  "copy": { "skills": { "style": ["house/voice"] } },
  "script": { "skills": { "style": ["house/voice"] } },
  "social": { "skills": { "style": ["house/voice"] } }
}
```

In the shared layer, use `"skills": {"principles": ["house/principles"]}`;
compose `house/youtube-ops` under `stages.copy.roles.writer.skills.route`
and other roles that need it. Run `bungo lock` and review the diff.

## See what a round would be assembled from

```text
bungo draft --story <id> --dry-run
bungo story show --story <id>
```
