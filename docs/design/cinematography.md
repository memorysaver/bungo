# Cinematography: shot language inside rewrite, by a separate role (D-43, D-44, D-45, D-46, D-47)

## Problem

A rewrite script says what the viewer sees, what is spoken, how long a
scene lasts and what text is on screen. It does not say how the scene is
shot: the shot size, how the camera moves and why, the lens, where focus
sits, how one shot hands over to the next, which effect carries a
technical detail, or how the scene is lit. A production step handed only
the picture line has to invent all of that, and the result reads as
imagery rather than as a designed explanation.

The owner's words, 2026-12-11: "很不精緻，重做我們的標準必須更高。動畫太
普通了。我現在的想法是這樣，腳本下來，我們應該還少了的是鏡頭語言的設計。"
And: "關於這個畫面，要怎麼拍攝，要用什麼特殊的鏡頭或者是特效。都仔細設
計過，這應該是整個流程之中 rewrite 的一部分？" And: "寫手我們指定的是
模型？我同意應該要分開，因為攝影牽扯到視覺能力。我們應該要能夠指定腳
本類型跟模型的 pair 關係。"

## Design

### D-43 — shot design is part of rewrite, not a separate command

`bungo rewrite` gains one step between the writer and the alignment
reviewer when the script type configures a cinematographer (D-45):

```
brief -> rewrite (writer) -> cinematography (cinematographer) -> align (reviewer)
```

- The writer still writes copy and picture intent: scenes, picture,
  voiceover, timing, on-screen text.
- The cinematographer reads the writer's script and hands back the same
  script with a `camera` section on every scene (D-46). It does not
  rewrite the copy: scene ids, picture, voiceover, timing and on-screen
  text must come back unchanged, and the host checks that mechanically
  against its own copy of the writer's script. A changed line is a
  rejected candidate, not a note.
- The align reviewer then checks all three layers in its own run.
- There is no `bungo shoot` command and no second ledger object: the
  shooting script is the rewrite's script, the way a film shooting script
  carries its camera directions in the same document. One rewrite record
  per invocation, as before.

### D-44 — three roles, three models, nobody reviews their own layer

- `cinematographer` is a role of the script stage, beside `writer` and
  `reviewer`. In the staged path it belongs to the `rewrite` module:
  with that module off the staged script stage is unchanged.
- When a script type configures a cinematographer, the writer,
  cinematographer and reviewer routes must be three different models
  (adapter kind + model). The host refuses the assembly otherwise,
  naming the two roles that collide. The writer never designs the shots
  for their own script unreviewed, the cinematographer never reviews
  their own shot design, and the reviewer is neither of them.
- The cinematographer step must be able to read reference images. The
  script type may name reference image files (D-45); the host copies
  them into the cinematography and align packets as named inputs, hashes
  them, and the prompt tells the agent to open and read each image
  before designing or judging composition. A reference image that is
  missing, not a regular file, or not an image file refuses the
  assembly before any agent starts.

### D-45 — script type to model pairing lives in the rules layers

A rules layer may declare `script_types`, keyed by the exact style word
a rewrite is asked for:

```json
"script_types": {
  "screenplay": {
    "writer":          { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "cinematographer": { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "reviewer":        { "kind": "<agent cli>", "model": "<model>", "effort": "<effort>" },
    "vfx_techniques": ["<a technique the production pipeline can actually do>"],
    "reference_images": ["<path relative to the project root>"]
  }
}
```

- The style word stays a free parameter (D-33): bungo matches it against
  the project's own keys and never branches on its meaning. There is no
  built-in script type and no built-in model.
- Layers merge outside-in the way routing does: a later layer's route
  for a role replaces an earlier one; `vfx_techniques` and
  `reference_images` are unions in layer order. A placeholder route
  (kind, model and effort all empty) routes nothing.
- The resolved pairing is digested and recorded on the rewrite record
  with the three routes, the technique list and each reference image's
  path and digest. Changing a model in a layer is therefore a recorded
  change: the next rewrite carries a different pairing digest, and the
  record says which models actually ran.
- Fallback, for backward compatibility: a style with no `script_types`
  entry, or an entry with no cinematographer route, rewrites exactly as
  before — brief, writer, align; routes from `script.*` then `copy.*`
  (D-35); no camera section required. An entry that names only a
  cinematographer keeps the writer and reviewer routes it already had.
  An entry that names a writer or reviewer route overrides that role's
  route for this style only.

### D-46 — the camera section, and effects only from the achievable set

Every scene of a cinematographed script carries:

```json
"camera": {
  "shot_size": "<extreme close-up, close-up, medium, wide, extreme wide, ...>",
  "camera_move": "<dolly in, truck left, crane up, orbit, locked off, ...>",
  "motivation": "<what the move follows or reveals>",
  "lens": "<focal length / field of view and what it does to the space>",
  "focus": "<where focus sits and how it moves, depth behaviour>",
  "transition_in": "<how this shot is entered from the previous one>",
  "transition_out": "<how it hands over to the next>",
  "vfx": { "technique": "<one of the configured techniques>", "serves": "<the technical detail it explains>" },
  "light": "<light source, direction and colour behaviour>"
}
```

- `vfx` may be null when a shot needs no effect. When it is present,
  `technique` must be one of the script type's configured
  `vfx_techniques` — the achievable set the project declares (for
  example its image-generation and animation pipeline techniques) — and
  `serves` must name the technical detail the effect explains. An
  effect outside the configured set is rejected by the host, the way a
  quote the host cannot find is rejected. When no technique list is
  configured, any named technique is the reviewer's to judge; bungo
  ships no list of its own.
- Shot size, move and lens are words the project and the agents use;
  bungo checks they are present and specific, never against a fixed
  enum of its own.
- The fact gate does not move: numbers on screen once, failed claims
  stay out, gaps stay gaps. Camera text is not copy and does not enter
  the host's number-token fact check; a camera direction that states a
  fact the material does not source is the reviewer's to list.

### D-47 — the reviewer checks the camera, mechanically where it can

The alignment gains a `camera` section when the rewrite was
cinematographed:

```json
"camera": {
  "fit": "<yes|partly|no>",
  "notes": "<short>",
  "breaks": ["<a shot that teleports out of the continuous space, an effect that contradicts the physics, a shot that does not serve the hook>"]
}
```

Checked after continuity and before visuals:

1. The camera stays inside the series bible's continuous space when the
   rewrite is an episode: no teleporting between shots, transitions
   carry the viewer through the one space. The 0.14.0 continuity check
   still applies unchanged.
2. No effect contradicts the physics being explained, and every effect
   serves the technical detail it claims to serve.
3. Each shot serves the hook and the scene's job; a move with no
   motivation is a break, not decoration.

The host checks mechanically what it can: every scene has a complete
camera section, every named technique is in the configured set, and the
cinematographer changed no copy. The rest is the reviewer's judgement,
reported like a continuity break: the person reads the script either
way, and it is final only when they say so.

## What it must not do

- No hard-coded script type, model, shot size, lens or technique list.
- No default cinematographer route and no fallback model: a style
  without a configured cinematographer rewrites as before.
- No copy changes by the cinematographer, checked by the host.
- No bypass of the review: the align step is a separate run by a third
  model, and a rewrite is final only when a person accepts it.

## BDD scenarios

- A style whose `script_types` entry names a cinematographer runs
  brief, writer, cinematography, align; every scene of the filed script
  carries a complete `camera` section; the record carries the pairing
  digest and the three routes.
- A style with no entry, or no cinematographer in its entry, runs the
  old three steps and files a script with no camera requirement.
- Writer, cinematographer and reviewer resolving to fewer than three
  distinct models refuses before any agent starts.
- A cinematographer candidate that changes a voiceover, a picture, a
  timing or an on-screen text is rejected.
- A `vfx.technique` outside the configured set is rejected; a null
  `vfx` is fine.
- Reference images named by the script type are copied into the
  cinematography and align packets, named in the prompt, and recorded
  with their digests; a missing one refuses the assembly.
- An episode rewrite with a cinematographer still gets the continuity
  check, and its alignment carries both `continuity` and `camera`.
- `--dry-run` shows the pairing and the steps it would run.

## Acceptance test (GlitchonautTV story 01, throwaway copy)

On a throwaway copy of the GlitchonautTV project (never the real
ledger), configure `screenplay` with writer agy Gemini Neon
(`gemini-4-neon-high`), cinematographer Fable via the claude CLI, and
reviewer Claude Opus 5.5 (`claude-opus-5-5`), a declared technique set,
and the locked reference plates as reference images. Rewrite episode 1
against the accepted bible. The filed script's scenes each carry shot
size, move and motivation, lens, focus, transitions, an effect only
from the declared set serving a named detail, and light; the alignment
carries `camera` and `continuity`; the fact lock is intact.
