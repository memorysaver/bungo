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
five short answers." It can be skipped. Without a terminal, the project's
default goal is relayed word for word with `bungo setup goal --relayed-from`
and its five answer flags, and a piece's goal with `bungo goal --story <id>`;
the `setup` procedure has both.

bungo starts every agent through hc, and supports hc 0.1.23 or later. Check
with `hc --version`; update with `hc update`, which keeps running terminals.
On an older hc a run still starts, and each step prints a warning that is
also kept in the run's `warnings`; tell your person, and leave the update to
them when other work shares the same hc.

`bungo init --brand <id>` and `bungo story add --story <id> --brand <id>`
attach a brand to a new story. Fresh `init` writes a missing brand layer as
a stub. To set or change an existing story's brand without a terminal:
`bungo story brand --story <id> --brand <id>`. The layer at
`story-rules/layers/brand/<id>.json` must already exist, as it must when
`init` only adds a story to an existing project.

## Routes: which agent does what

```json
"routing": {
  "copy.writer":     { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>", "permission_mode": "auto" },
  "copy.reviewer":   { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "copy.researcher": { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "feel.extractor":  { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
  "feel.reframer":   { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" }
}
```

- `permission_mode` is optional on a route: `"auto"`, `"acceptEdits"` or
  `"bypassPermissions"`. When a route names none, the mode is `"auto"`.
  `auto` approves edits and safe commands in the run dir the host made;
  it never silently turns on bypass mode. `bypassPermissions` is explicit
  only: a project that names it has said so in its own rules layer, and
  bungo never invents it. An unknown value is refused as a config error
  before any agent starts. Mapping: claude `auto` is permission-mode auto,
  `acceptEdits` is permission-mode acceptEdits, `bypassPermissions` is
  dangerously-skip-permissions; codex `auto` and `acceptEdits` run
  sandboxed to the workspace and never ask, `bypassPermissions` is
  dangerously-bypass-approvals-and-sandbox; agy `auto` is mode auto,
  `acceptEdits` is mode accept-edits, `bypassPermissions` is
  dangerously-skip-permissions. Agy's mode is an execution mode, not
  claude's permission mode: the name is shared, the mechanism is not.
  Agy's auto needs the terminal sandbox, so on a machine where the sandbox
  is unavailable it warns and falls back to default mode, which asks before
  every command; in a headless run those asks are auto-denied, so the agy
  adapter also passes a per-session allow rule for commands in the run
  dir, for that run only and never saved.

- `kind` is the agent CLI: `claude`, `codex` or `agy`. A key may be written
  without the stage (`"writer"`): a bare key applies to that role in every
  stage. A stage key does not reach another stage: `outline.*` and
  `script.*` routes (`outline.writer`, `outline.reviewer`, `script.writer`)
  do not inherit `copy.*`.
- `copy.writer` writes the variants. `copy.reviewer` makes the brief, the
  re-check and the review. `copy.researcher` runs the fill step (and the
  `research` module). `feel.extractor` reads a reaction for entries; without
  it the words are recorded and nothing is taken from them.
- `feel.reframer` proposes named terms for how the person wants a piece to
  feel. For `bungo reframe` bungo looks up `feel.reframer`, then
  `reframer`, then the extractor's route (`feel.extractor`, `extractor`),
  and says which key it used; with none it stops with `no_route`. After
  `bungo feel` only `feel.reframer` or `reframer` starts it: a project that
  routes only the extractor sees `feel` as before.
- Setup work (`bungo setup assist`, and the principles `bungo accept`
  proposes) is routed from the shared layer,
  `story-rules/layers/shared.json`: `setup.<role>` first, then the bare
  `<role>`. The setup reviewer then falls back to `copy.reviewer`. The setup
  writer then falls back to what the reviewer would use: `setup.reviewer`,
  `reviewer`, `copy.reviewer`; never `copy.writer`. The output says so, and
  an explicit `setup.reviewer` or `setup.writer` always wins. Proposing and
  reviewing stay two runs, also on one model. No other setup role and no
  other stage falls back. With none of them set, `setup assist` stops with
  `no_route` and names `setup.<role>` and the file to add it to.
- bungo never picks a model. The one fallback is a key of the project's own
  routing, never another agent or model of bungo's.

## Script types: which model writes, shoots and reviews a style

```json
"script_types": {
  "screenplay": {
    "writer":          { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "cinematographer": { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "reviewer":        { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "vfx_techniques": ["<a technique the production pipeline can actually do>"],
    "reference_images": ["<image path relative to the project root>"],
    "shot_book": {
      "lock_cards": "<lock-cards file inside the project>",
      "transition_kinds": ["<a way one shot may hand over to the next>"]
    }
  }
}
```

Keyed by the exact style word a rewrite is asked for (`--style
screenplay` reads the `screenplay` entry). Layers merge outside-in: a
later layer's route for a role wins; the two lists are unions. When the
entry names a `cinematographer`, `bungo rewrite` designs the shot
language too — shot size, camera move and motivation, lens, focus,
transitions, effect, light — by that model, reading the
`reference_images` (png, jpg, jpeg, webp, gif or avif files inside the
project; a missing or unusable one refuses the rewrite before any agent
starts). Effects may only be the listed `vfx_techniques`. Writer,
cinematographer and reviewer must resolve to three different models.
An entry naming only a cinematographer keeps the writer and reviewer
routes the story already had; a style with no entry, or no
cinematographer in it, rewrites as before. The pairing is digested onto
the rewrite record with the routes that ran.

`shot_book` is optional and turns on the v2 shot design. `lock_cards`
names a person's file inside the project, in the shape
`bungo-lock-cards/v1`: an `anchor` (format, light, colour with dominant,
accents, saturation, contrast, blacks and highlights, texture, sound
text or null, negatives) and `cards` (id, names, text, reference_images
chosen from the entry's configured images). A later layer's path
replaces an earlier one; `transition_kinds` unions. A missing or
misshapen file refuses the rewrite before any agent starts. With a shot
book the cinematographer hands back a v2 script (per-scene colour,
sound, seams) and `frames.json`; the host files `frame-sheet.json` in
the evidence. A shot_book with no cinematographer runs nothing, and
`--dry-run` says so.

`video_prompt` is optional and turns on the single-shot video prompt
(D-67) for the style — a prompt for Kling 4.5 text to video (D-83), one generation request
for the whole piece, which may have several shots joined by cuts: `{}`, or `{ "label": "<free text, one line>" }`,
a name your person sees on the alignment sheet. Without one it is Kling 4.5.
Kling 4.5 is the only target: a label that names something else changes
nothing but a warning. A later layer's label
wins; an entry without one keeps the earlier one. In the mode the writer
fills the whole-piece section and the beats, and the writer, any
cinematographer and the reviewer are handed the craft references
`camera-moves`, `performance`, `punchline` and `negatives` as packet
inputs. `bungo video-prompt` assembles the prompt (procedure
`video-prompt`). The entry needs no routes: without them the story's own
routes write and review. An optional `max_chars` (a whole number of at
least 1) is a length your person wants the prompt kept under: a longer
prompt is a warning when it is assembled, never a refusal, and the
writer is told the number. It never silences the guide of 4,000 to
7,000 characters bungo aims for: a prompt under or over it is told whatever
`max_chars` is. It is not part of the pairing's digest. So are two more (D-73): `max_camera_chars`
(a whole number of at least 1), a length for each camera text, a warning
past it (without it the cinematographer is told about 120 characters);
and `camera_rounds` (0 to 3, 0 when left out), how many more passes the
cinematographer gets, with the reviewer's breaks, while the reviewer does
not pass the camera; it needs a cinematographer in the style, and the
rewrite records each round. Any other key in the entry refuses the layer.

## Video prompt slots: the brand's look, the series' cards

```json
"video_prompt": {
  "art_direction": "<the look every piece shares, in your person's words>",
  "negatives": ["<a thing no piece ever shows>"],
  "cards": [
    {
      "id": "<short id>",
      "kind": "<optional free word>",
      "names": "<who or what>",
      "text": "<how it looks and moves>",
      "expressions": [{ "name": "<free word>", "text": "<how the face reads>" }]
    }
  ]
}
```

A top-level key of any rules layer, used only by a single-shot video
prompt. It belongs to the brand layer for the art-direction anchor and
to the series layer for the characters, props and expressions a series
keeps; bungo ships none of either. The latest layer's `art_direction`
wins; `cards` are joined by id, and a later layer's card replaces an
earlier one with the same id. `negatives` (a list of text) are standing
negatives: joined over the layers in layer order, each text once, and
placed first in the prompt's negatives, before the piece's own, each
with the layer it came from; with them, a piece may add none of its own. The anchor is placed in the
prompt exactly as written, and a card with its own words (its lines joined,
its marks made full-width, its expressions left out), each on record with
the layer it came from; the script cites
cards by id in `piece.cards`, and a card id it names that no layer has is
refused. Any other key in the slot or in a card (a card has only the
five keys above, an expression only `name` and `text`; a null `kind` or
`expressions` is the same as leaving it out), an empty text or
a card id given twice in one layer refuses the layer (`invalid_layer`).
In the mode the writer, any cinematographer and the reviewer get the
cards whole, in their packet and as the input `video-prompt/cards.json`.

## Caps

```json
"review_loop": { "max_rounds": 3 },
"fill": { "max_attempts": 2, "max_gaps": 8 }
```

- `max_rounds`: how many rounds are written. At the cap the person accepts
  one, or raises it. For one story, `bungo story limits --story <id>
  --max-rounds <n>` writes it into the story's own layer, with who decided.
- `fill.max_attempts`: how many times one round may send an agent to fetch,
  counting attempts whose result was rejected. `fill.max_gaps`: how many
  gaps one fetch is given; the rest stay gaps.

## Compounding

```json
"compounding": { "reactions_before_update": 3, "offer_on_iterate": true, "propose_on_accept": true }
```

- `reactions_before_update`: after how many reactions since the last
  principles update bungo says one is due. Without it bungo only reports
  the count.
- `offer_on_iterate`: `false` switches off the offer of principle
  convergence after `bungo feel` and a direction of the person's, and in
  `next`. The count, `bungo setup status` and the commands remain. On
  unless a layer says so.
- `propose_on_accept`: `false` keeps `bungo accept` from proposing
  principle edits and having them reviewed (two agent runs for a piece with
  new words). On unless a layer says so, or unless `offer_on_iterate` is
  `false` and nothing is said of this one. `bungo setup converge` remains.
- Each key may stand alone; the latest layer that sets one wins. bungo
  fills none in.

## Timeouts

```json
"timeouts": { "start_seconds": 300, "wait_seconds": 3600 }
```

- `start_seconds`: how long an agent has to show that it started.
  `wait_seconds`: how long bungo waits for one step before it stops waiting
  (the agent keeps working; run the command again to keep waiting). Either
  or both, whole numbers of at least 1; for each, the latest layer that sets
  it wins. Without them: `hc.start_timeout_seconds` and
  `hc.wait_timeout_seconds` in `.bungo/config.json` (this machine), then 180
  seconds and 30 minutes.
- For one run, `--start-timeout` and `--wait-timeout` on `bungo draft` and
  `bungo rewrite` come first. For one story, `bungo story limits --story
  <id> --start-timeout <seconds> --wait-timeout <seconds>`. The assembly
  says which numbers are in force and where each comes from.
- An agent that does not start is started once more by itself; both starts
  are on the run (`start_failures`).

## Modules

```json
"modules": { "fill": true, "research": false, "outline": false, "fact_check": false, "rewrite": false, "series": false }
```

Every module is off unless a layer switches it on, for the project, for a
genre (`"genres": {"<id>": {"modules": {...}}}`) or for one story.

- `fill`: after the brief, an agent with network access fetches the
  original sources for the gaps. It needs the `copy.researcher` route and
  the `fill` caps. Switch it off for a genre that has no sources.
- `research`, `outline`, `fact_check`: steps before and after the writer.
  `outline` is written by the `outline.writer` route, not `copy.writer`; with
  no `outline.writer` and no bare `writer`, `draft` stops with `no_route` and
  names the key to add.
- `rewrite`: the steps of `bungo rewrite` (the rewrite writer and the
  align reviewer on the script stage). The command itself is the opt-in:
  it runs when a person asks for a rewrite, and the module switch does not
  gate it. It is listed here so a project can name it in its layers.
- `series`: the steps of `bungo series draft` (the bible writer and the
  bible reviewer on the script stage). The command itself is the opt-in:
  it runs when a person asks for a bible, and the module switch does not
  gate it. It is listed here so a project can name it in its layers.

## Genres and skills

A project declares its genres under `"genres"` and names one with
`"genre"`. A genre can carry its own principle skills and switch modules.
Skills sit on four axes: `route` (what a step does), `style` (the voice),
`principles` (quality floors), `persona` (how an agent talks to the person).
bungo ships none; the project composes them by layer.

## Technique principles

A technique principle is a `principles` skill whose entry file has a
`technique:` block in its front matter. A layer offers techniques by id:
`"techniques": ["house/stakes-title", "house/proof-first"]`. Lists are
unions over shared, brand, series and story, so a brand or a series can add
its own. Offering a technique composes it nowhere: only a person's pick
(`bungo technique pick`) gives it to the writer and the reviewer of a story's
later rounds. The block holds one `key: value` per indented line:

```text
---
name: stakes-title
description: Put what was at stake in the title, when the piece shows it.
metadata:
  axis: principles
technique:
  title: Put what was at stake in the title
  effects: click
  fits: The piece is about a cost, a near miss or a mistake that the material shows.
  not_for: The piece is a plain win, or the material does not show the problem.
  requires: The material shows the problem, the cost or the mistake the title names.
  evidence: verified (one study of headline tests); the examples are successes only
  source: The author, "The title of the article", 2026-12-02, https://example.com/article
  clashes: positive only | no negativity
---
```

`title`, `effects`, `fits`, `not_for`, `evidence` and `source` are required.
`effects` is a comma-separated list of effect names (lowercase letters,
digits and hyphens); bungo has no list of its own, and `bungo technique
list` shows the names the offered techniques use. `requires` says what the
material has to hold so the technique does not mislead the reader; while a
story has no material, such a technique is withheld. `clashes` holds
phrases, separated by `|`, that mark a stated preference the technique works
against; a phrase found in the person's goal or confirmed feedback is shown
as a conflict. Register and lock the skill like any other.

## Register an existing skill folder

Use small skill folders. If an existing kit must not move, link only the
needed files into them:

```bash
mkdir -p skills/voice skills/youtube-ops
ln -s ../../brand/kit/README.md skills/voice/README.md
ln -s ../../brand/kit/host.md skills/voice/host.md
ln -s ../../brand/kit/upload-defaults.md skills/youtube-ops/upload-defaults.md
```

Register them in `story-rules/skill-sources.json`, alongside `house`:

```json
{
  "schema": "bungo-skill-sources/v1",
  "roots": {
    "house": { "kind": "in-repo", "path": "story-rules/skills" },
    "kit": { "kind": "in-repo", "path": "skills" }
  },
  "skills": {
    "house/voice": { "root": "kit", "path": "voice", "entry": "host.md", "axis": "style" },
    "house/principles": { "root": "house", "path": "principles", "axis": "principles" },
    "house/youtube-ops": {
      "root": "kit",
      "path": "youtube-ops",
      "entry": "upload-defaults.md",
      "axis": "route"
    }
  }
}
```

`root` names a configured root relative to the project. `path` is the skill
folder inside it; `entry` is its file, defaulting to `SKILL.md`. `axis` is
`route`, `style`, `principles` or `persona`; the id's prefix does not choose
the root. The entry must resolve to a regular file. Symlinks to regular
files inside the project are followed; links outside the project, to
directories or special files, dangling links and loops are refused.
Packets freeze the target content as regular files at the links' paths.

Keep data files (json, keyword lists, About paste), dated logs and binaries
(png, mp4) out of skill folders. `bungo lock` and the packet copy everything
in the folder. Do not register `path: "."` for a whole kit. Relative links
to files missing from the locked tree warn.

Brand-specific principles, route and style skills belong in the brand
layer, `story-rules/layers/brand/<id>.json`. For example:

```json
"skills": { "principles": ["house/principles"] },
"stages": {
  "copy": {
    "skills": { "style": ["house/voice"] },
    "roles": {
      "writer": { "skills": { "route": ["house/youtube-ops"] } },
      "reviewer": { "skills": { "route": ["house/youtube-ops"] } }
    }
  },
  "script": { "skills": { "style": ["house/voice"] } },
  "social": { "skills": { "style": ["house/voice"] } }
}
```

The reviewer judges titles, descriptions and tags against the route skill
too. Shared holds only what applies to every brand. Run `bungo lock` and
review the diff.

`bungo setup lint --skill <id>` checks a style (voice) skill. Other axes
warn and flag nothing: never, always and model names are normal in
principles and route skills.

## See what a round would be assembled from

```text
bungo draft --story <id> --dry-run
bungo story show --story <id>
```
