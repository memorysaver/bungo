# Skill inventory (review item 5)

Taken on 2026-12-01 against two read-only sources:

- **R**, the reference channel repo: its skills folder at `.agents/skills/`, main branch at commit `0f3e9d3` (2026-11-30), working tree clean.
- **G**, the global workflows folder shared by agents on the same machine. It is not a git repository, so it has no commit to cite; only its content on that day.

This replaces the inventory in the design draft, which was written against an older checkout where the skills still had `indiehack-*` names. Nothing in either source was changed.

How to read it: names, file counts and link counts were measured. The axis column is a proposal made from each skill's own description line and the layer the repo assigns it; not every skill body was read. Counterparts between R and G are matched by name and file count; their bytes were not compared.

## Totals

|                                         | R (repo)                                                | G (global) |
| --------------------------------------- | ------------------------------------------------------- | ---------- |
| Skills with a `SKILL.md`                | 40 house skills                                         | 61         |
| Named `ih-*`                            | 40                                                      | 7          |
| Named `indiehack-*`                     | 0                                                       | 28         |
| Same name in both                       | 0                                                       | 0          |
| Third-party, installed by a skills tool | 4 (folders ignored by git, not present in the checkout) | n/a        |
| Not a skill                             | `_archive/` (4 old folders, no top-level `SKILL.md`)    | n/a        |

No skill has the same name in both places. A rule that exists in both (about two dozen do, under an old and a new name) would therefore be loaded twice under two ids, and the "same id, same digest" de-duplication would never apply. The registry has to name one source per rule.

## R: the 40 house skills

The repo defines five layers of its own: Flow, Principle, Template, Tool catalog and Research, plus one router (`ih-start`). bungo has three axes. The mapping:

| Repo layer                       | Count | bungo treatment                                                                  |
| -------------------------------- | ----- | -------------------------------------------------------------------------------- |
| Flow (`ih-flow-*`)               | 9     | `route` axis                                                                     |
| Principle (`ih-principle-*`)     | 26    | mostly `principles`; a few are `style`, one is routing configuration (see below) |
| Template (`ih-template-*`)       | 2     | not an axis: a dependency a route skill links to                                 |
| Tool catalog (`ih-tool-catalog`) | 1     | not an axis: a dependency a route skill links to                                 |
| Research (`ih-research-*`)       | 1     | not an axis: a dependency of research routes                                     |
| Router (`ih-start`)              | 1     | not composed: it does what `bungo next` does                                     |

"Files" is the number of files in the skill folder. "Links to skills" is how many other `ih-*` skills it links to. "Links out" is how many links in its `SKILL.md` leave the skills folder for other repo files. "Copy" marks skills that matter between topic and social, which is bungo's scope; the rest are video production.

| Skill                                     | Files | Links to skills | Links out | Proposed axis                                     | Copy |
| ----------------------------------------- | ----- | --------------- | --------- | ------------------------------------------------- | ---- |
| `ih-start`                                | 6     | 39              | 5         | router (not composed)                             | yes  |
| `ih-flow-plan`                            | 3     | 19              | 3         | route                                             | yes  |
| `ih-flow-news-short`                      | 36    | 13              | 0         | route                                             | yes  |
| `ih-flow-youtube`                         | 1     | 7               | 3         | route                                             | yes  |
| `ih-flow-publish`                         | 1     | 15              | 5         | route                                             | yes  |
| `ih-flow-channel-ops`                     | 1     | 3               | 1         | route                                             | yes  |
| `ih-flow-episode`                         | 2     | 13              | 1         | route                                             |      |
| `ih-flow-video`                           | 4     | 32              | 0         | route                                             |      |
| `ih-flow-visual-explainer`                | 8     | 23              | 0         | route                                             |      |
| `ih-flow-pov-skit`                        | 1     | 2               | 0         | route                                             |      |
| `ih-principle-one-claim`                  | 1     | 1               | 0         | principles                                        | yes  |
| `ih-principle-outline-first`              | 1     | 2               | 0         | principles (a gate: outline before script)        | yes  |
| `ih-principle-question-title`             | 1     | 4               | 1         | principles; name is stale, see D-1                | yes  |
| `ih-principle-situation-first`            | 1     | 2               | 0         | principles                                        | yes  |
| `ih-principle-spoken-vo`                  | 1     | 4               | 1         | principles, with voice parts that belong in style | yes  |
| `ih-principle-subscribe-reminder`         | 1     | 4               | 1         | style; the wording is a D-2 recommendation        | yes  |
| `ih-principle-credit-everything`          | 1     | 3               | 0         | principles                                        | yes  |
| `ih-principle-no-internal-labels`         | 1     | 2               | 1         | principles                                        | yes  |
| `ih-principle-private-first`              | 1     | 1               | 0         | principles (a gate: publish needs a person)       | yes  |
| `ih-principle-three-lang-subs`            | 1     | 2               | 0         | principles                                        | yes  |
| `ih-principle-route-models`               | 1     | 1               | 3         | **not a skill axis: routing configuration**       | yes  |
| `ih-principle-align-sample-first`         | 1     | 4               | 0         | principles (a gate)                               |      |
| `ih-principle-review-key-stills`          | 1     | 5               | 0         | principles (a gate)                               |      |
| `ih-principle-jev-per-block-and-sweep`    | 1     | 2               | 2         | route (a procedure step)                          |      |
| `ih-principle-params-not-prose`           | 1     | 1               | 0         | route (how feedback is processed)                 |      |
| `ih-principle-kinetic-light`              | 1     | 12              | 0         | style (visual look)                               |      |
| `ih-principle-tts-dictionary`             | 1     | 1               | 0         | style (per channel) with a tool part              |      |
| `ih-principle-first-frame`                | 1     | 7               | 0         | principles                                        |      |
| `ih-principle-feed-crop-4x5`              | 1     | 3               | 0         | principles                                        |      |
| `ih-principle-short-safe-area`            | 1     | 4               | 0         | principles                                        |      |
| `ih-principle-type-legibility`            | 1     | 1               | 0         | principles                                        |      |
| `ih-principle-deterministic-frames`       | 1     | 2               | 0         | principles                                        |      |
| `ih-principle-one-object-many-states`     | 1     | 2               | 0         | principles                                        |      |
| `ih-principle-pick-tool-per-scene`        | 1     | 3               | 0         | principles                                        |      |
| `ih-principle-portable-render`            | 1     | 1               | 0         | principles                                        |      |
| `ih-principle-segmented-resumable-render` | 1     | 1               | 0         | principles                                        |      |
| `ih-template-motion-graphics`             | 2     | 13              | 2         | dependency (template)                             |      |
| `ih-template-long-layered-explainer`      | 9     | 5               | 1         | dependency (template)                             |      |
| `ih-tool-catalog`                         | 12    | 14              | 0         | dependency (catalog)                              |      |
| `ih-research-x-via-grok`                  | 1     | 0               | 0         | dependency (research tool)                        | yes  |

What the link counts mean for locking:

- 39 of the 40 skills link to at least one other skill; `ih-start` links to all 39 others and `ih-flow-video` to 32. Inlining linked skills into a tree digest would make almost every lock entry cover the whole folder. bungo records these as edges (`skill_refs`) to each skill's own entry.
- 14 skills link out of the skills folder to other repo files (voice, social contract, runbooks, brand defaults, scripts, the overrides file). With the repo root declared as the source root these become `external_refs` with one digest each. With the skills folder as the root they leave the root and follow the `out_of_root_ref` policy.
- Several skills name shared skills in prose, without a path (for example "shared `ih-principles`" with a section number). A link scanner cannot see those; they resolve only through the `name_aliases` table in `story-rules/skill-sources.json`.

Third-party skills in R: four are listed in the repo's own version-1 lock file with a content hash. One of them also has a commit and tree pin in a second file. Their folders are ignored by git and were not installed in the checkout that was read, so nothing about their content is stated here.

## G: the global folder

Seven `ih-*` skills, used by R as "shared" skills and absent from R:

| Skill                   | Files | Proposed axis                                           |
| ----------------------- | ----- | ------------------------------------------------------- |
| `ih-pipeline`           | 2     | route                                                   |
| `ih-fact-gate`          | 1     | route                                                   |
| `ih-independent-review` | 2     | route                                                   |
| `ih-social-summary`     | 9     | route                                                   |
| `ih-social-publish`     | 1     | route                                                   |
| `ih-style-studio`       | 16    | route (on request only; its approved output is a style) |
| `ih-principles`         | 2     | principles                                              |

Twenty-eight `indiehack-*` skills. These carry the names R used before it renamed everything to `ih-*`:

| G skill                                          | Files | Likely counterpart in R                       |
| ------------------------------------------------ | ----- | --------------------------------------------- |
| `indiehack-channel-ops`                          | 1     | `ih-flow-channel-ops`                         |
| `indiehack-content-types`                        | 4     | `ih-flow-plan` (show lines; not confirmed)    |
| `indiehack-episode-producer`                     | 2     | `ih-flow-episode`                             |
| `indiehack-essay-e2e`                            | 1     | archived in R                                 |
| `indiehack-news-commentary`                      | 36    | `ih-flow-news-short` (same file count)        |
| `indiehack-publish-checklist`                    | 1     | `ih-flow-publish`                             |
| `indiehack-tool-catalog`                         | 12    | `ih-tool-catalog` (same file count)           |
| `indiehack-video-workflow`                       | 4     | `ih-flow-video` (same file count)             |
| `indiehack-visual-explainer`                     | 8     | `ih-flow-visual-explainer` (same file count)  |
| `indiehack-youtube-ops`                          | 1     | `ih-flow-youtube`                             |
| `indiehack-principle-deterministic-frames`       | 1     | `ih-principle-deterministic-frames`           |
| `indiehack-principle-feed-crop-4x5`              | 1     | `ih-principle-feed-crop-4x5`                  |
| `indiehack-principle-first-frame`                | 1     | `ih-principle-first-frame`                    |
| `indiehack-principle-jev-per-block-and-sweep`    | 1     | `ih-principle-jev-per-block-and-sweep`        |
| `indiehack-principle-kinetic-light`              | 1     | `ih-principle-kinetic-light`                  |
| `indiehack-principle-no-internal-labels`         | 1     | `ih-principle-no-internal-labels`             |
| `indiehack-principle-pick-tool-per-scene`        | 1     | `ih-principle-pick-tool-per-scene`            |
| `indiehack-principle-portable-render`            | 1     | `ih-principle-portable-render`                |
| `indiehack-principle-question-title`             | 1     | `ih-principle-question-title`                 |
| `indiehack-principle-segmented-resumable-render` | 1     | `ih-principle-segmented-resumable-render`     |
| `indiehack-principle-short-safe-area`            | 1     | `ih-principle-short-safe-area`                |
| `indiehack-principle-subscribe-then-outro`       | 1     | `ih-principle-subscribe-reminder` (renamed)   |
| `indiehack-principle-three-lang-subs`            | 1     | `ih-principle-three-lang-subs`                |
| `indiehack-principle-tts-dictionary`             | 1     | `ih-principle-tts-dictionary`                 |
| `indiehack-principle-type-legibility`            | 1     | `ih-principle-type-legibility`                |
| `indiehack-principle-en-short-voice`             | 1     | none (G only)                                 |
| `indiehack-principle-spoken-on-screen`           | 1     | none (G only)                                 |
| `indiehack-principle-fb-post-copy`               | 1     | none (G only; a pointer to the social skills) |

R has ten principles with no counterpart in G: `align-sample-first`, `credit-everything`, `one-claim`, `one-object-many-states`, `outline-first`, `params-not-prose`, `private-first`, `review-key-stills`, `situation-first`, `spoken-vo`, plus `route-models`, which is routing. The design draft mapped most of them to numbered sections of the shared `ih-principles`; that mapping was not re-checked here.

The other 26 skills in G are general tools and other channels' skills. The ones a copy workflow touches: `effort-by-task` (the routing table), `find-evidence`, `source-audit`, `research-cli-subagents`, `research-voice`, `x-com-via-grok-cli`, `coding-agent-via-herdr`.

## Conflicts that exist today

1. **Two sources name a different model for the first draft of copy.** G's `effort-by-task` says first drafts of copy (titles, cover text, on-screen hook text, descriptions, social copy) are written by an `agy` terminal started by the copy editor, with a fallback when that quota is exhausted. R's `ih-principle-route-models` names a different model for all copy, and `ih-start`, `ih-flow-plan`, `ih-flow-publish`, the social contract and the repo's agent instructions repeat it. Both call themselves the rule to follow. This is a configuration matter for that project, not a decision bungo makes: model choice lives in the `routing` block of each project's own rules layers, bungo only reads it, and it has no default. Routing is a value, not a skill and not a principle, so exactly one value reaches a run, and a role with no route is not dispatched. When that project adopts bungo it writes the one route it wants into its layers; the two documents can then be brought in line with it there. The sample project shows a brand layer setting `copy.writer`.
2. **Self-review.** `ih-flow-plan` has a line saying self-review replaces the editor's review stops for episodes assigned to be done autonomously. Shared `ih-independent-review` and R's `route-models` both say the writer never reviews. In bungo independent review is a gate in core that no layer can turn off, so this line cannot take effect.
3. **Sandbox flags.** R's agent instructions say not to add sandbox or approval flags to Codex launches. The design draft relied on exactly those flags for its write boundary. bungo's adapters pass no sandbox flag by default; the boundary is the host checking the candidate dir.
4. **Fixed title rules.** G's and R's `question-title` principles both prescribe how a title is built. Decision D-1 abolishes fixed copy and hook types; both skills need a rewrite and a new name before they are composed.
5. **Rules dir name.** The existing project CLI in R already owns a rules dir for development rules, as a protected path. bungo uses `story-rules/` so the two never share a folder.
6. **Two routers.** R's agent instructions and `ih-start` tell an agent which skills to load when its cwd is the repo. bungo composes skills itself. Running agents in an isolated run dir keeps the repo's router out of copy runs; production work that must run inside the repo is not handled yet.
7. **A voice file that holds rules.** R's voice file ends its first section with a sentence about what titles and cover text put first. That is a pass/fail rule living on the style axis. bungo's axis lint flags sentences like it (decision D-3).

## Resolved since the design draft

The draft listed four conflicts that R's main branch no longer has: the Sonnet/medium writing route, fixed dual formats, the old default news look, and "titles are always questions". They were fixed in R before this inventory.
