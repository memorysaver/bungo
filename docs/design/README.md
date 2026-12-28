# Designs

The AEP designs store for this project (the `designs` path in `.aep/config.toml`, AEP's default `docs/design/`).

| File | What it is |
| --- | --- |
| `bungo-design.md` | The long-form design: the model, the owner decisions D-1 to D-27 (D-21, reading comprehension, is accepted as a design and not built; D-16 to D-19 are released in 0.7.0, D-20 and D-22 to D-25 in 0.8.0, D-26 in 0.9.0, D-27 in 0.10.0), the review findings, the status table, the known limits and the toolchain. First moved from `DESIGN.md` at the repository root to `project-designs/bungo-design.md`, then here so the store uses AEP's default path. |
| `../../decisions/skill-inventory.md` | The skill inventory (review item 5). |
| `configurable-permission-mode.md` | Agent permission mode per route, default auto (D-28; change C-1, story S-1; released in 0.11.0). |
| `agy-print-mode.md` | The agy adapter runs with `--print` (D-30 to D-32; change C-2, story S-3; released in 0.11.1). |
| `rewrite.md` | `bungo rewrite` (D-33 to D-35; change C-3, story S-4; 0.12.0) and rewrite iteration (D-36, D-37; change C-4, story S-17; 0.13.0). |
| `series.md` | Series bible, episode rewrites and the continuity check (D-38 to D-42; change C-5, story S-18; 0.14.0). |
| `cinematography.md` | Shot language inside `bungo rewrite` by a separate role (D-43 to D-47; change C-6, story S-19; 0.15.0). |
| `skill-principles-fixes.md` | Alignment list normalisation and the missing principles (D-48, D-49; change C-19, story S-20; 0.15.1). |
| `cinematography-v2.md` | The shot book (D-50 to D-55; change C-7, story S-5; 0.16.0). |
| `production-records.md` | Production records: handoff, build, reaction, release (D-56; change C-20, story S-21; 0.17.0). |
| `fluency-transitions.md` | Fluency and transitions in every rewrite alignment (D-57; change C-21, story S-22; 0.18.0). |
| `glitch-fixes.md` | Four gaps found in real use: accept own text or a rewrite, episode binding, direction apart from feel, next and series checks (D-58; change C-22, story S-23; 0.19.0). |
| `known-gaps.md` | Known gaps from running drafts: own stance, agent start retry and timeouts, story limits, staged outline packets (D-60; change C-23, story S-24; 0.20.0). |
| `principle-convergence.md` | Principle convergence after the person's words (D-59; change C-24, story S-25; 0.21.0). |
| `workflow.md` | The recorded process: `bungo workflow` derives what a series' pieces went through, the person edits it in their words, `bungo next` recommends and warns from it (D-63, corrected by D-64, D-65 and D-66 after reviews 1, 2 and 3; change C-27, which replaced C-26 and C-25, released in 0.22.0 with story S-26; change C-28, which replaces C-27 from 0.22.1, story S-27; RM-82). |
| `video-prompt.md` | The single-shot video prompt: a script type switch, whole-piece fields, beats and a dialogue lock the host checks, the brand anchor and series cards as layer slots, bundled craft references, and `bungo video-prompt` writing a model prompt for Kling 4.5 text to video and an alignment sheet for the person (the split, the target and the final pass: D-82 to D-94; change C-55, story S-29, RM-84; 0.24.0; the prompt in the target's own template: D-95 to D-98; change C-59, which replaces C-55, story S-30, RM-85; 0.24.1; faces for bare expression names, every negative once and the seconds of every beat, move and line, a move after the action that starts it: D-99 to D-101; change C-62, which replaces C-59, story S-31; 0.24.2, not released), recorded on the ledger and a workflow stage (D-67, corrected by D-68, D-69, D-70, D-71, D-72, D-73, D-74, D-75, D-76, D-77, D-78, D-79, D-80 and D-81 after reviews 1 to 14, a blind test and video-model readings; change C-43, which replaces C-42, C-41, C-40, C-39, C-38, C-37, C-36, C-35, C-34, C-33, C-32, C-31, C-30 and C-29, story S-28; RM-83; 0.23.0, not released). |
| `onboarding.md` | A new project, from nothing to a first round: `next` without a story, one order of setup in `init` and `next` with the project's goal first, a round recommended only when it can be written, the project's goal as the goal gate, a goal whose given answers are kept, and a lock from the start (D-102; change C-63, story S-32; issue 83; 0.24.2, not released). |
| `rewrite-retries.md` | A rejected rewrite, and running it again: the reviewer told every handover of its script, the ending read however it is named, sections a style does not use left unchecked, the same command going on with an unfinished rewrite or bible under the same id, and `--fresh` for another (D-103, D-104; change C-64, stories S-33 and S-34; issues 86 and 85; not released). |
| `earlier-words.md` | What the person said earlier about a piece is read back into its later rounds and its rewrites; the reviewer names what every variant does and nobody asked for; the writer's open questions are printed (D-105, D-106; change C-65, story S-35; issue 84, step one; not released). |
| `converge-on-accept.md` | Accepting a piece takes the person's words to a reviewed principles proposal by itself, `bungo setup converge`, what they dropped not asked again, a kept edit locked by the host, and a rewrite that waits for the person's words (D-107, D-108; change C-66, story S-36; 0.25.0), and with no setup, on the reviewer's route (D-109; change C-67, story S-37; 0.25.1). |

New design drafts go in this folder. Native decision records live in `project-roadmap/decisions/`, open items in `project-roadmap/`, and lessons in `lesson-learned/`.
