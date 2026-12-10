# Changelog

## Unreleased

- Docs: the design status table and decision headings mark shipped work as released in 0.7.0, 0.8.0, 0.9.0 or 0.10.0. Roadmap items RM-52 to RM-61 and RM-67 to RM-74 record that in `data.design_status` (their official status stays pending: aep 5.0.1 has no delivered or closed state for roadmap items). RM-62 to RM-66 stay open as an accepted design that is not built (D-21).

## 0.12.0 (2026-12-10)

- Rewrite (改寫): `bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]` (docs/design/rewrite.md, accepted D-33, D-34, D-35, PR #41). From the accepted copy (or `--from` variant, or the latest round's v1), a writer step on the script stage rewrites it into a full script in the named style — scenes with a picture, a voiceover, timing and on-screen text — and a separate reviewer run performs the alignment step, so the writer never reviews its own rewrite. The style is a parameter word, never a fixed list; no code branches on it. Routes compose for the script stage, falling back to the story's copy routes, and bungo still picks no model.
- Alignment (D-34, corrected per the owner) means aligning the rewrite to a specific person's writing style / voice (e.g. Shakespeare, Kudo Kankuro) — not aligning script vs visuals. The align step checks voice first (concrete markers with exact spans the host looks up in its own copy of the script), then goal, facts, and visuals second. Voice is composed as a skill the way persona is: when the project's layers declare a style skill for that person it is composed; when none exists the person is named as a word and alignment markers stay unconfirmed, never passed. Facts are host-checked from the host's own copies: locked numbers kept, dropped and invented, by number token.
- The live acceptance test rewrote GlitchonautTV story 01-solar-gravitational-lens (accepted round-5 v1) into an 11-scene, 57-second screenplay with all 11 voiceover lines verbatim from the base. It kept 550 AU, 10 km, $2M study and the string of pearls, kept Starship as a labelled what-if, and left out the gaps and failed claims ($40B as approved, five pearls as fixed, 0.0001 W Wi-Fi). The test found two bugs, both fixed in this release: rewrite runs matched earlier runs by round number alone and collided with draft rounds of the same number (they are now matched by rewrite id), and a scene's timing was accepted only as text — a real writer handed in a number, so timing is now accepted as a number or text and held as text.
- New bundled procedure: `bungo --skill rewrite`; the settings reference lists the `rewrite` module, which a project may name in layers, but the command itself is the opt-in.

## 0.11.1 (2026-12-10)

- The agy adapter runs non-interactively with `--print` instead of `--prompt-interactive` (docs/design/agy-print-mode.md, accepted D-30, D-31, D-32, PR #39). `--prompt-interactive` showed a first-run onboarding picker (color scheme, Terms of Service / data-collection consent) in a terminal nobody can press, so a `bungo draft` write step timed out at 180s. `--print` takes the prompt as its value, so `--model` comes before it and the prompt is last. No consent is pre-accepted and no onboarding flag is set in agy's cache: `--print` is the fix, not bypassing consent.
- `--print` alone was not enough. It cannot prompt, so a tool that needs a permission is auto-denied and the run produces nothing ("jetski: no output produced"). The agent orients itself with a shell command first, so the adapter passes a per-session allow rule for commands (`command(*)`) in the `--settings` it already passes for the run dir: the same grant `--mode auto` gives interactively, for this one run only, never saved. Reads and writes in the run dir needed no further rule. And text output stays silent until the whole turn ends, so the host could not tell a working agent from a stuck one and ended it after its 180s start timeout; the adapter passes `--output-format stream-json`, which streams one event per step, and the result file is still what the host reads. Verified live as a non-root user on a real draft: the write step completed and the round finished.
- The agy permission-mode mapping from 0.11.0 was checked against agy's own `--help` and the official Antigravity CLI docs before this release and is right: agy takes `--mode` (`accept-edits`, `auto`, `plan`), not `--permission-mode`, and `--dangerously-skip-permissions` auto-approves all tool permission requests. Agy's `auto` is an execution mode, not claude's permission mode: the name is shared, the mechanism is not. It needs the terminal sandbox, so on a machine where the sandbox is unavailable it warns and falls back to default mode, which asks before every command; in a headless run those asks are auto-denied, which is why the per-session allow rule above exists. The settings reference documents the mapping and the fallback.

## 0.11.0 (2026-12-10)

- Configurable agent permission mode per route, default auto (docs/design/configurable-permission-mode.md, accepted D-28, PR #37). A route in a rules layer may name an optional `permission_mode`: `auto`, `acceptEdits` or `bypassPermissions`. When a route names none, the mode is `auto`, and bungo never silently turns on bypass: `bypassPermissions` is used only when a route names it explicitly. An unknown value is refused as a config error before any agent starts, and bungo substitutes no other mode. Mapping, from each CLI's own `--help`: claude `auto` is `--permission-mode auto`, `acceptEdits` is `--permission-mode acceptEdits`, `bypassPermissions` is `--dangerously-skip-permissions`; codex `auto` and `acceptEdits` run sandboxed to the workspace and never ask (`-s workspace-write -a never`), `bypassPermissions` is `--dangerously-bypass-approvals-and-sandbox` when no sandbox is asked for; agy `auto` is `--mode auto`, `acceptEdits` is `--mode accept-edits`, `bypassPermissions` is `--dangerously-skip-permissions`. `bungo draft --dry-run` names the mode in its route text and shows the argv it would start. The settings reference documents the mapping.
- The old default is gone: adapters no longer hard-code `--dangerously-skip-permissions` / `--dangerously-bypass-approvals-and-sandbox`. As root Claude Code refused the old flag, and as a non-root user the first run showed a Bypass Permissions warning bungo cannot answer, so `bungo draft` timed out at the brief step; auto mode writes inside the run dir the host creates without that warning, and the host checks the candidate dir before reading it.

## 0.10.0 (2026-12-04)

- Literary reframe (docs/design/bungo-design.md D-27). `bungo reframe --story <id> [--from feel|goal|direction] [--material <name>]` has a reframer read the person's words from the record (the reaction the next round answers, the goal's answers, or a note attached as material of kind `direction`; before the first round too; `no_open_reaction` once a later round is written or the piece is accepted; a replay once the person confirmed it, `replay_disowned` when they said it is not theirs) and propose 2 to 4 named terms for how the piece should feel, or say there is nothing to reframe with a reason (`already_specific`, `names_a_term`, `no_evaluative_span`). Each term is Traditional Chinese first with the English name in parentheses, a one-line plain meaning in the person's language, the exact span of their words it names, and its origin: `bank` with the bank id, or `new`.
- The host checks every proposal: each span is looked up in the words handed out and the person's own characters are kept; a bank term must match the bank's id and both names exactly (a mismatch is rejected, never read as `new`); a `new` term needs a known category and may not be a bank term; 2 to 4 terms, none twice. Whether the words are vague and which term fits is the reframer's judgement and the person's call.
- The person decides, typed at a terminal or relayed: `--relayed-from`, `--verbatim` and `--keep-text "<term as shown>"`, `--edit-text "<term as shown>=<their words>"`, `--add "<bank term>=<the span of their words>"` (only a bank term their reply names, its words a span of theirs, at most 4; alone, it records terms also when no term proposal waits, added to those already kept for the same words) or `--no-terms`. An edited meaning becomes one line of at most 200 characters; at a terminal a longer one is asked for again. Terms are matched by their text as in D-14; a term not named is dropped and nothing is kept by default. A `reframe` record is filed next to the words with the source, the digest of the words, each term (`term_zh`, `term_en`, `category`, meaning, span, origin, bank id, `worded` `proposed|edited|added`) and the person's words and source. The reaction, the goal and the direction file are never changed.
- After `bungo feel` records new words, the reframer reads them too when the project routes one of its own (`feel.reframer` or `reframer`; the extractor's route does not start it, so a project that routes only the extractor sees `feel` as before): at a terminal the person goes through the terms, relayed the terms are printed to read back and decided with `bungo reframe`. The words are recorded first; a placeholder route, or a reframer that fails, is said after them, and only to a project that names a reframer of its own. Terms after `feel` are decided before the next `bungo draft`; after it they are refused (`no_open_reaction`). `feel --run`, `--drop` and `--replay` start no reframer. "Nothing to reframe" is not reused: `bungo reframe` on the same words runs the reframer again.
- Later write and review packets list each confirmed term with the person's words under "How the person wants it to feel, in named terms", mark `new` terms, and tell the writer to apply a picture term only to what copy controls (cover or thumbnail text, on-screen text, layout and line breaks, the image the copy asks for). The reviewer notes `answered`, `partly` or `not` per term and variant in `reframe`; notes, not a gate. The `draft` record and `draft`/`round` output carry `reframe`. Terms for a reaction go with the round that answers it; a goal's while its answers are unchanged; a direction note's while its digest is.
- New role `reframer` in the feel scope: for `bungo reframe` routed by `feel.reframer`, then `reframer`, then the extractor's route; `--json` says which key (`route_key`). Without one, `bungo reframe` stops with `no_route` naming the keys. It runs without network and writes only its candidate.
- The term bank ships in the CLI: five categories (結構與節奏, 修辭手法, 視角與距離, 文字上的畫面感, 畫面美學), 37 terms with stable ids, plain meanings and hint phrases the reframer is shown (the host matches nothing against them). `bungo reframe terms` prints it. Reframe never sets a goal's effects and never changes a technique pick.
- New bundled procedure: `bungo --skill reframe`; `feel`, `settings` and `json` mention it.

## 0.9.0 (2026-12-04)

- bungo supports hc 0.1.23 or later (`MIN_HC_VERSION`; check with `hc --version`, update with `hc update`). On an older hc a run still starts: each `draft` step prints a warning, and the run's `warnings` keep it next to the version `hello` reported (`run.hc`); a version bungo cannot read never blocks. When `terminal.run` answers with an error, bungo looks for the attempt's terminal by label before it fails the run or starts anything again: found, the run goes on with it; the list failing too leaves it `delivery_uncertain`. `terminal.get`, `read`, `list` and `kill` answered with hc's `unavailable` are tried again up to three times, one poll apart. The claude adapter puts `--` before the first message (docs/design/bungo-design.md D-26).
- Docs: the README's Install section leads with the GitHub tag install (`npm i -g github:memorysaver/bungo#v0.8.0`), checks it with `bungo --version`, shows the one-off `npx` form, says the package is not on the npm registry and how to upgrade (install again with a newer tag). `AGENTS.md` carries the same pin, and now tells people to run `npm test` and `npm run check`.

## 0.8.0 (2026-12-04)

- `bungo setup decide --flag <id prefix> --supersede` revises the person's decision about a contradiction, typed at a terminal or relayed with `--relayed-from` and `--verbatim`: a new decision with `supersedes` (the id of the one it replaces) is appended, the earlier one stays in `voice-check-decisions.json` as written, and the latest is current; a second revision supersedes the current one. Without the option a decided flag is refused with `flag_decided` (exit 2), naming the decision on record and the command to revise it; `--supersede` on an undecided flag is `flag_not_decided`. A flag whose sentence was reworded or removed can still be decided or revised: it is looked up in the check and the decisions on record. `setup status` lists each decision as `current` or `superseded` and prints a line per revision. A first decision is recorded and printed as before (docs/design/bungo-design.md D-25).
- Material of the kind `base-draft` is the version of the piece the person wants rewritten (docs/design/bungo-design.md D-24). `bungo story add-material --story <id> <path> --kind base-draft` (or `story add --kind base-draft`, or a layer's `"kind": "base-draft"`) attaches it; `story show` and `add-material` label it. Every step's packet lists it under its own heading, "The base draft of this piece", apart from the material and from a prior draft: the writer starts from it, keeps every passage the person did not ask to change and changes what the goal, the person's words and the direction ask for; the reviewer compares each variant with it; the brief never cites it, and a claim whose passage is only in it is a gap with the reason `base_draft`.
- With a base draft, the writer gives every variant `changes_from_base` (each passage it removed or substantially rewrote, as written there, with `removed|rewritten` and why), and the review gives one `base_draft` note per variant on drops without a reason. Either missing rejects the step. The host looks every listed passage up in its copy of the base draft and tells the reviewer which are not there; it runs no diff. The round prints the list under each variant.
- A story takes one base draft (`base_draft_twice`) and never a base draft next to a prior draft, either way round (`draft_kinds_mixed`): both exit 2, attach nothing, say what each kind means and how to swap with `story remove-material`, and stop `draft` too when a layer names such files. The draft-name warning skips both kinds and asks which one the file is: `prior-draft` (do not copy) or `base-draft` (start from this).
- `bungo feel --story <id> --run <run id>` decides what one held run of the extractor proposed, with `--keep-text`, `--edit-text`, `--add` or `--no-entries`, typed at a terminal or relayed with `--relayed-from` and `--verbatim`, also after the piece is accepted. `bungo feel --story <id> --run <run id> --drop --relayed-from <where> --verbatim "<their words>"` sets it aside: a feedback record with status `dropped` and the person's words, and the run's state `dropped`. Neither records a reaction, so an accepted piece stays accepted; kept entries reach the voice log for later pieces (docs/design/bungo-design.md D-22).
- `no_entries_to_decide` names each held, undecided run of the story and the exact `--run` and `--drop` commands. An unknown run (`unknown_run`), a run that is not a held run of feel for the story (`run_not_held_feel`) and one already decided (`run_already_decided`) are refused with the held runs listed; `--drop` without `--run` (`drop_needs_run`), `--drop` with entry flags (`drop_with_entries`) and `--run` with `--direction` or a replay flag (`run_takes_no_reaction`) are refused before anything is read. `--drop` on any other command is still the retired pick flag.
- `bungo setup assist` routes the setup reviewer from the shared layer as `setup.reviewer`, then `reviewer`, then the project's `copy.reviewer`, and says when it used the fallback (`route_key` in `--dry-run --json`); an explicit `setup.reviewer` wins. `no_route` names the keys it looked up, `story-rules/layers/shared.json` and an example `setup.<role>` entry (docs/design/bungo-design.md D-23).
- Technique principles, suggested for an effect and used only when the person picks them (docs/design/bungo-design.md D-20). A technique is a skill on the `principles` axis whose front matter has a `technique:` block (`title`, `effects`, `fits`, `not_for`, `evidence`, `source`, optional `requires` and `clashes`); a rules layer offers it with `"techniques": [...]`. bungo has no effect list and no default technique.
- `bungo goal --effect <name>` (repeatable) records the effect the person wants on the goal (`effects`), refuses an unknown name before recording anything (`effect_unknown`, exit 2), and prints the suggestion at once. Effects left out keep the story's earlier ones (`kept_effects_from`). An effect alone can be relayed.
- `bungo technique list [--story <id>] [--effect <name>]` and `bungo technique suggest --story <id> [--effect <name>]` read only. The suggestion starts with a summary and says that nothing is applied until the person picks; then each technique gives its effect, when it fits and when it does not, what it needs from the material, its evidence and source, why it stands where it stands, and conflicts with the person's own words, quoted. A technique that needs material is withheld from a story with none (`no_material`); one not locked is withheld (`unavailable`). `suggest` without an effect exits 3 (`no_effect`).
- `bungo technique pick --story <id> --pick-text "<title>"... [--skip-text "<title>"]... | --pick-none`, typed at a terminal or relayed with `--relayed-from` and `--verbatim`/`--verbatim-file`, records a `technique-choice`. Titles are matched as in D-14.
- Only the latest pick changes a round: its write and review steps are given the picked skills and a section on using them only where the material holds what they need. The brief, fill and re-check steps are unchanged. The `draft` record and `draft`/`round` output carry `techniques`.
- The order of suggestions comes from the person's own picks, set-asides and acceptances in stories of the same brand, and says why; with none, it is the order the layers list them in, and says so. `feel` words after a round that used a technique are shown, not scored.
- The sample project offers eight example technique principles seeded from Tuan Le's article "A Masterclass On The Cognitive Biases Behind Creating Cult-like Fans" (2026-12-02), each with the article's words as its source text and the evidence caveats of a fact-checked reading, written the way the Claude Fable 5.2 prompting guide recommends. Setup's voice check and principles update now also list them.
- New bundled procedure: `bungo --skill technique`.
- Reading comprehension before writing is accepted as a design and not built (docs/design/bungo-design.md D-21; decision record D-21, roadmap RM-62 to RM-65 under RM-66, lessons LL-8 and LL-9). An optional `reading` module would have an agent read a story's sources before anything is written, another role check the reading, bungo list further reading and fact checks for a routed worker to fetch into the same reading, and the person say what they think, typed or relayed; from that viewpoint and their past feedback bungo would propose a goal, and from viewpoints across stories house voice and principles edits, each kept only when the person confirms it. No code, help, bundled skill, test or version changes with it; the rule changes it needs are listed in the design and go in with the code.

## 0.7.0 (2026-12-04)

- The repository adopts AEP 5.0.1 (`.aep/config.toml`, required checks `npm test` and `npm run check`). The project's knowledge is in AEP's native stores, written through the `aep` CLI: decisions D-1 to D-14 in `project-roadmap/decisions/`, open items and the product direction in `project-roadmap/plans/`, lessons in `lesson-learned/`, and `project-rules/README.md`, which indexes the rules of `AGENTS.md` by pointer; `AGENTS.md` stays the entry point and `CHANGELOG.md` the release history.
- `DESIGN.md` is now `docs/design/bungo-design.md`, unchanged, in AEP's default designs store, and every reference points there. `docs/` holds AEP-managed project docs, written through `aep`; `docs-draft/` stays local and ignored by git.
- `examples/indiehack-in` is a public, de-identified bungo project that runs: every layer (shared, brand, series, story), every skill axis (principles, style, persona, route), setup records, and one story with a draft round and a reaction. Every word in it attributed to a person is invented; the voice skill `ih/voice` is the channel's real voice file, which the channel releases itself (D-examples-public, D-examples-voice). `tests/examples.test.ts` runs each example on a temp copy and scans `examples/` for identifying strings.
- `examples/indiehack-in` has a second format, a carousel of teaching cards, made of rules and no code (D-carousel-format). A `social-carousel` series layer, picked with `bungo story add --series social-carousel`, swaps the copy stage's routes for a writer route skill `ih/carousel-cards` (a cover, 3 to 8 teaching pages and an ending; per page a headline of at most 14 characters, a body of at most 40 and what the image shows) and a reviewer route skill `ih/carousel-review-axes`. Other stories keep their routes. The example composes `ih/voice` in its shared layer, so a story added without `--brand` has the voice too.
- A claude step no longer stalls at Claude Code's folder-trust dialog. Claude Code (2.1.335) opens "Quick safety check … ❯ No, exit / Yes, I trust this folder" in every new run dir, even with `--dangerously-skip-permissions`, and its `--help` names no flag or setting that skips it in an interactive session. The claude adapter now declares that dialog, and the host answers it only in the terminal of the run dir it made: it moves the cursor down until "Yes, I trust this folder" is selected on screen, then presses enter. Plain enter would have chosen "No, exit"; the list wraps, so keys are never pressed blind. The agy dialog is answered the same way (its cursor starts on the trust option, and `--settings {"trustedWorkspaces": [<run dir>]}` still keeps it from opening). codex opened no dialog in a new folder and declares none.
- A known folder-trust or permission dialog that bungo has no safe answer for, or that stays open after it was answered, ends the run at once instead of after the 180-second start timeout, with the new code `agent_trust_prompt` (exit 1): the agent kind, the dialog's text and the screen are in the message and in `error.details` (`agent`, `prompt`, `screen`). `bungo run` and `bungo setup assist` report it as `failure: "agent_trust_prompt"`. The run record keeps the dialog's text as `start_prompt`.
- The example's routes are writer `agy gemini-4-hydrogen-high` and reviewer `claude claude-opus-5-5[1m]`.
- `bungo goal` given again with only some answers keeps this story's earlier answers for the others; only a question the story never answered takes the project's default goal. Before, the others were reset to the project's default. The goal record names what it kept: `kept_story_goal` (the earlier goal's id and the questions) and `kept_project_default`. At a terminal, Enter offers this piece's earlier answer the same way.
- Every hard limit a validator holds a draft step or the extractor of `feel` to is stated in that step's prompt, with its number, from the same constant the validator uses (`src/core/limits.ts`); a test fails when a constant is missing from a prompt. A rejection says the field, its measured length and the limit: `reader.basis is 543 characters long; the limit is 400 (the brief is short)`.
- Every step of a round, not only the fill steps, tells its next attempt for the same inputs what the host rejected before: the validator's own messages, labelled by attempt, at most 12, each at most 500 characters.
- The brief is told that the goal is the effect on the reader and never a claim; a claim whose `who` names the goal, or whose text holds a goal answer word for word, is rejected.
- Gaps the writer was told to leave out are said loudly: a `LEFT OUT` block at the end of the round, `left_out` in `draft --json`, `round --json` and on the `draft` record, and in `next` and `story show` for the latest round (`draft.left_out`).
- `next` and `story show` no longer present an earlier round's left-out gaps as orders for the next writer. Once the person has reacted and a new round is next, `draft.left_out` is null and the old list is `draft.previous_left_out` (with `material_added_since`), said in the text as history: "History: round N left out K gap(s), given the material it had then. Not an instruction for the next round", followed by the material attached since. While a round waits for the person, and after a later round is written, only the latest round's list is shown. The next round's brief is told that the previous material check is history and to look every claim up again (docs/design/bungo-design.md D-19).
- Material of the kind `prior-draft` is an earlier version of the piece: listed apart in every packet, the writer told not to copy it, the reviewer told what it is, and a passage cited from it is no evidence for the brief. `add-material` and `story add` warn when a file whose name or kind holds the word `draft` (any case, or `草稿`) is attached under another kind; a version mark alone, like `v2`, does not warn (docs/design/bungo-design.md D-16).
- `bungo story remove-material --story <id> <name|sha256>...` takes material out of a story with a new revision and a `material-removal` record; the host's copies stay in the evidence and past rounds keep their citations. Needs no terminal (D-17).
- `draft --dry-run --json` carries the first step's `prompt`.
- No agent copies an id the host knows any more (docs/design/bungo-design.md D-18). A real brief step was rejected with `package digest mismatch` because its agent wrote the 64-hex package digest with five digits missing. `result.json` is now `{"outcome":"done","blockers":[]}`: no `schema`, `run_id`, `round`, `attempt`, `nonce`, `package_sha256` or `artifacts` is asked for. The output shapes no longer ask for `schema`, `goal_ref`, the extractor's `reaction`, a reviewer's `reviewed[].attempt_id` and `reviewed[].tree_sha256`, or the voice check's `voice`; a reviewer names a role only to give it a verdict of its own. The prompt lists inputs, skills, the standard and what is reviewed without their digests, and says to write no id, attempt, nonce or digest.
- The host binds what a worker hands in to the attempt it dispatched: it makes the candidate dir itself, empty (a dir that already holds files is refused, `candidate_dir_not_empty`), records its device and inode in the run state (`candidate_bind`), and at collect refuses a dir that is not that one, and a packet in the run dir whose digest is not the one it dispatched.
- A value a worker still repeats is advisory. Absent or equal is fine. An id that differs (run id, round, attempt, attempt id, goal id, reaction id, voice skill, schema name) is refused as before, with a message that names what the host dispatched and says to leave the field out. A digest or a nonce within ⌊length/8⌋ edits of the host's, or one that is not a hex string half its length, is a slip: ignored, with a note in the run's `warnings`. Any other hex value names another package or tree and is refused.

## 0.6.6 (2026-12-03)

- A relayed pick names each item by its content, the text the person was shown, not by a number or an id (docs/design/bungo-design.md D-14). `bungo setup choose --pick-text "<the line's text>"`, `setup log --keep-text "<the entry's text>"` and `--edit-text "<the entry's text>=<their direction>"`, `setup standard --pick-text "<the standard's title>"` with `--keep-text`, `--drop-text` or `--edit-text "<bar text>=<their pass criterion>"` for each of its bars, `setup principles --keep-text "<the edit's text>"`, and `feel --keep-text "<the entry's text>"` and `--edit-text "<the entry's text>=<their words>"`. `--pick-none` is "none" for `choose` and `standard`; `--no-entries` stays.
- The text is matched against the latest proposal (for setup, the latest reviewed one): exactly, once whitespace is trimmed and every run of it read as one space. No case folding, no part of a text, nothing fuzzy. A pick is recorded only if every text names exactly one item. A text that names none (`pick_mismatch`) or two (`pick_ambiguous`) is refused (exit 2), nothing is recorded, and the items proposed now are listed in full, in the message and in `error.details.items`. A proposal that changed between showing and relaying is caught this way.
- Every bar of a standard chosen by relay is named once, kept, dropped or given the person's own pass criterion (`bar_not_named`), so the standard recorded holds only bars the person was shown. In 0.6.5 a bar not named stayed as proposed.
- The listings print each item numbered and in full, later lines indented under the first and what goes with it on lines marked with a dot: sample lines one by one, voice-log entries as `<proposed direction>: <the words>`, a standard's title and each bar's text, a principle edit as `add to <skill>: <text>`, `remove from <skill>: <passage>` or `replace in <skill>: <passage> -> <text>`, and the extractor's entries. `needs_person` carries them in `error.details.items`, `feel` in `proposal.items`.
- A record made from a relayed pick stores what was matched, byte for byte as shown, with `matched_by: "content"`: `picked` on a voice-log entry, on a confirmed principle edit and on the scoring standard (with its bars), and `picked` (with the entry id) on a feedback record.
- `--pick`, `--keep`, `--edit` and `--drop` are gone; given, they are refused before anything is read (`pick_needs_text`, exit 2) and the message names the flag that takes the text. So is an empty text.

## 0.6.5 (2026-12-03)

- No step needs a terminal (docs/design/bungo-design.md D-13). `bungo setup goal` takes the project's default goal relayed: `--relayed-from "<where>" --channel --language --audience --desired-action --takeaway`, each the person's words. An answer not given keeps what the project has; without a goal on record it is refused (`goal_incomplete`). The goal carries the `relayed` source, is shown as relayed in `setup status`, and `draft` uses it like a typed one.
- `bungo goal` and `bungo setup goal` take `--verbatim-file <file>`: a JSON object with every answer under its flag's name, each stored as it is. A file missing an answer, with another key, or not JSON is refused (`answers_file_invalid`). `--verbatim` is still refused, with the template and the file form.
- `bungo setup choose`, `log`, `standard` and `principles` take the relayed form: what the person picked, by id or number (`--pick <pair>=<a|b>`, `--keep <numbers|all>`, `--edit "<n>=<their direction>"`, `--pick <number|id|none>`, `--drop <bar>`, `--edit "<bar>=<their pass criterion>"`, `--no-entries`), and their reply in `--verbatim`. What is not named is not chosen, as at a terminal. A pick without a relay, a relay without a reply, and a relay without a pick are refused.
- Without a terminal and without a relay, those four commands print what the person decides on (numbered, with ids) and the relayed form, and record nothing (`needs_person`; the items are in `error.details` with `--json`).
- Voice-log entries, the scoring standard and principles updates record the `relayed` source when relayed; a relayed standard counts as chosen by a person.
- `bungo next` names the relayed goal commands when a story has no goal for its first round; `bungo init` names the relayed `setup goal` when nobody is at its terminal. Every refusal for want of a terminal names the relayed form.

## 0.6.4 (2026-12-03)

- `bungo approve` takes the person's words relayed: `--relayed-from "<where>" --verbatim "<their words>"` (or `--verbatim-file`). The approval is bound to the stage's seal as at a terminal and carries the `relayed` source. Without a terminal and without a relay, the refusal names the relayed form.
- `bungo setup keep`, `setup voice` and `setup decide` take the same relayed form. Waivers, the voice confirmation and contradiction decisions record the `relayed` source, count as the person's own, and are shown as relayed. `setup goal`, `choose`, `log`, `standard` and `principles` still need a terminal.
- Each command refuses a flag it does not take (exit 2, nothing read or recorded). `bungo feel --dry-run` recorded a reaction and wrote the voice log before.
- `bungo setup lint --skill <id>` (and `status`, `voice`, `keep`) refuses an id that is not in `skill-sources.json` and names the closest registered ids. `setup status` says axis lint was not run when no voice skill is confirmed or named.
- `bungo goal --verbatim` still refuses, and now shows the three answer flags as a template and where a longer note of the person's goes (`story add-material --kind direction`).
- `no_route`, `route_not_filled` and the setup `no_route` name the key to add and show its shape with placeholders. `outline.*` and `script.*` routes do not inherit `copy.*`; a bare role key applies to every stage. `bungo next` shows the relayed form next to the terminal command for a goal or an approval.

## 0.6.3 (2026-12-02)

- Skill folders follow symlinks to regular files inside the project. The lock hashes their content and run packets freeze regular copies; links outside the project, dangling links, loops and directory or special-file links are refused.
- Relative links to files missing from a skill's locked tree now warn and are recorded as unresolved references.
- `setup lint` checks style skills. Other axes warn and flag nothing.
- Setup guidance keeps brand skills in the brand layer and shows small skill folders linked to an existing kit.

## 0.6.2 (2026-12-02)

### Added

- `bungo init --brand <id>` attaches a brand to the first story and writes a stub brand layer for a fresh project. `bungo story brand --story <id> --brand <id>` attaches an existing brand layer without a terminal.
- The bundled skill and README explain existing skill roots, what the whole skill folder puts in a run packet, the split between skill axes, and what a first draft needs.

### Fixed

- A skill at path `"."` keeps sibling references inside its folder instead of recording them as external references. Links outside the root stay unresolved.

## 0.6.1 (2026-12-02)

Install from GitHub, without a publish to the npm registry. The tag includes the built `dist/cli.mjs`, so a git or GitHub tarball install has the binary.

### Changed

- The package name is `@memorysaver/bungo`. The command is still `bungo`.
- `npx github:memorysaver/bungo#v0.6.1 --help` runs it once; `npm i -g github:memorysaver/bungo#v0.6.1` puts `bungo` on the PATH.

## 0.6.0 (2026-12-01)

The third real round had a reader card and a list of six gaps, and then the work left bungo: the list was carried by hand to another researcher. The owner's goal is the opposite. They talk to one agent, their channel's own; that agent drives bungo, bungo starts the agents that fetch, write and check, and the person only reads and says how it reads. This version does three things for that: bungo fetches the sources for the gaps itself, the person's words can be passed on by the agent they talk to, and the CLI's help and guidance are written for agents. Nothing of it has run with real agents yet: it is tested with a fake hc and a fake agent.

### Added

- **The fill step.** A fourth optional module, `fill`, off unless a rules layer switches it on. With it on, when the brief finds gaps, `bungo draft` sends an agent to the original sources (the route of `copy.researcher`, with network access, started without permission prompts). For each gap it hands in the passages that explain it, each with the exact words, the address of the source, where in the source they are (for a recording, the time) and the day it was fetched, next to a saved copy of the source. A gap it cannot fill comes back as `unfilled` with a reason: `not_found`, `no_access`, `no_transcript`, `editorial` or `other`.
- **A fetched passage is looked up, not believed.** bungo looks every quote up in the saved copy of its source and keeps the saved copy's own characters. A quote that is not there is rejected and shown as rejected, and a gap left with no passage stays a gap. bungo does not open the sources itself and says so wherever a fetched passage is shown.
- **Fetched material, with provenance.** What held is written into one file, `fetched-r<round>.md`, and attached to the story as material of the kind `fetched`, with the round, the fill run, the gaps it fills and every source's address, day and saved-copy digest. A person's file cannot be given that kind.
- **The re-check.** The gaps that got passages are checked again by the reviewer's role, in a run of its own: explained, with the file and the words, or still a gap. bungo looks that quote up as it does for a brief. The writer and the reviewer get the check as it stands after the fetch.
- **Caps for the fill step, set by the project.** `"fill": {"max_attempts": n, "max_gaps": n}` in a rules layer: how many times one round may send an agent to fetch, and how many gaps one fetch is given. bungo has no number of its own; with the module on and no caps, no round is written (`no_fill_cap`). An attempt the host rejects is followed by another, which is told what was rejected; past the cap the round goes on with the gaps as gaps. Neither step is a gate.
- **Relayed words.** `bungo goal`, `bungo feel` and `bungo accept` take the person's words passed on by the agent they talk to: `--relayed-from "<where>"` with `--verbatim "<their exact words>"` or `--verbatim-file <path>`; for a goal, `--audience`, `--desired-action` and `--takeaway`. The record carries the source kind `relayed`, the stated place and the digest of the words, and counts the same as typed input: the loop moves on, the voice log has it, it counts towards a principles update.
- **Entries, read back and relayed.** After relayed words, the extractor's entries are printed with numbers. What the person decides is relayed with `--keep <numbers|all>`, `--edit "<n>=<their words>"`, `--add "<field>=<their words>"` or `--no-entries`, with the words in which they said so. An entry that is not named is dropped.
- **A replay can be confirmed without a terminal**: `--replayed-words mine` or `not-mine`, with the person's answer relayed.
- **`bungo --skill [NAME] [--ref NAME|PATH]`.** The guidance for agents, bundled in the executable: the main `SKILL.md`, a procedure for each part of the work (`setup`, `material`, `draft`, `feel`, `accept`) and references (`settings`, `json`, `worker`). `--skills` is read as `--skill`. The main skill is written for a channel agent that is itself the main agent: it talks to its own person and runs `draft`, `feel` and `accept` itself.
- **`bungo <command> --help`** gives the exact arguments of one command.
- **`bungo round --story <id>`** prints the latest round again from the record; `--json` carries the same keys as `draft`.
- `draft --dry-run` lists the fill and re-check steps and prints how the fill agent would be started. `draft --json` carries `fill`, and `assembly.fill` the caps. The `draft` record on the ledger holds `fill`.

### Changed

- **A person's words no longer need a terminal.** This reverses a rule that stood from the first owner decision on (D-1). What is kept: the words and where they were said are both required, a shell that belongs to a run cannot relay, the variant a person accepts is named and not read out of their words, and nothing an agent proposes is kept by default. What is given up: at a terminal the TTY showed that a person typed; a relayed quote cannot be told from a paraphrase. `docs/design/bungo-design.md` D-10 says so in full.
- **`bungo --help` is a command map for agents**: "Start here", the groups of the work with one line per command, options, examples, exit codes, and a closing "For coding agents" block. The tutorial prose is gone; what it said about routes, modules and caps is in `bungo --skill --ref settings`.
- **`bungo --skill` prints the bundled `SKILL.md`**, where it printed a flat operating manual.
- **A gap can be filled, by the fill step and only from its source.** In 0.5.0 a gap was listed and never filled. With the module off that is still so, and the gap list says how to switch it on.
- **What the person takes out of the piece stays out.** From the second round on, the brief does not list claims that only a part the person dropped would lean on, and the writer is told their words outrank the material as well as the reviewer's notes.
- `feel --replay` is unchanged and is now the legacy path, for words the running agent did not hear from the person itself.
- Messages about a replay no longer say that only a terminal can confirm one. What agents are told about a person's words no longer says "typed at a terminal".
- A cited passage that is not found is reported with the material's own file name, also when the brief named it with its `material/` prefix.
- **`AGENTS.md`**: rule 4 is rewritten (a person's words are typed or relayed word for word); rule 18 says who may fill a gap and from what; rule 20 is new (the CLI's guidance is for agents and is held to the code); rules 3, 10, 13, 15 and 16 follow.
- **`README.md`**: fill is the fourth optional module; goals, reactions and acceptances are typed or relayed; a pointer for agents to `bungo --help` and `bungo --skill`.

### Upgrading from 0.5.0

- A 0.5.0 project runs unchanged. The fill module is off until a layer switches it on.
- To switch it on: `"modules": {"fill": true}` and `"fill": {"max_attempts": <n>, "max_gaps": <n>}` in a rules layer, and a route for `copy.researcher` (or `researcher`). Switch it off for a genre that has no sources: `"genres": {"<id>": {"modules": {"fill": false}}}`.
- The agent the fill step starts needs to reach the web. For codex that is `--dangerously-bypass-approvals-and-sandbox --search`, for claude `--dangerously-skip-permissions`: the flags bungo already passes.
- Scripts that read the old `--help` text or the manual printed by `--skill` need to change: read `bungo <command> --help` and `bungo --skill <name>`.
- Records written before 0.6.0 are read as they are. A reaction typed at a terminal and a relayed one are both the person's.

## 0.5.0 (2026-12-01)

The second real round was read. Every rhetorical line in it traced to the material, and it still told its reader nothing: the material only named the stances it relayed, the writer strung the names together, and the review checked sources without asking what a reader gains. The owner's question about one of its lines was "what does that even mean?". This version puts a brief in front of every round, gives the writer a rule to explain a thing or leave it out, and has the review say what each paragraph gives the reader. `docs/design/bungo-design.md` has the decision (D-8). None of it has run with real agents yet: it is tested with a fake hc and a fake agent.

### Added

- **A brief before anything is written.** `bungo draft` starts every round with a step called `brief`: one agent run that writes no copy and hands in a reader card and a material check. It runs as the reviewer's role, on the route of `copy.reviewer`, in a run of its own; there is no new routing key, and it is never the writer's role.
- **The reader card.** Who reads the piece, what they already know, what they should walk away with as concrete takeaways, and what the card rests on. It starts from your goal; what the goal leaves open is the agent's reading of the material, and is marked as that. The card is printed as written by an agent, never as your words.
- **The material check, with its gap list.** Every stance, claim or term the piece is likely to lean on is either explained, with the file and the exact passage that says how it works or gives an example, or a gap, with what is missing, which files were looked in and what to go and get. bungo looks every cited passage up in its own copy of the material; one it cannot find turns the claim into a gap and you are told the passage is not there.
- **Shown, not gated.** The card and the gaps are printed as soon as the brief is in, while the writer works, and again at the top of the printed round. Nothing is asked and nothing waits for you. To correct the card, say so in `bungo feel`: the next round's brief is made from your words and the previous card.
- **bungo does not research to fill a gap.** The brief step looks nothing up. The gap list says what to get; attaching it (`bungo story add-material`) and writing another round is yours to decide.
- **The writer explains it or leaves it out.** The writer's packet carries the reader card, the checked claims and the gaps, and one hard rule, `explain-or-leave-out`: no stance, term or position is named unless the copy also says concretely how it works or gives the example, from what the writer was given; what is only named is left out; an explanation is never made up.
- **Reader value in the review.** A third question after principles and goal. For every variant the reviewer goes through the copy paragraph by paragraph and says whether the reader on the card gains something (`yes`, `partly`, `no`, with a note), and lists every term, name or stance the copy uses that this reader could not explain afterwards (`unexplained`, or `not_in_material`). bungo checks that each paragraph and term is in the variant as written. `draft` prints the rejected terms first, then every paragraph per variant. These are notes: nothing is passed or failed, and the round still goes to you.
- **An example principle skill, `house/reader-first`, in the sample project.** How to explain well is a principle, so it is a skill a project composes, not text in the code. Its guiding line is kept word for word: 「用講故事的形式講解一次，精彩深刻一點，要有記憶點。」 (explain each idea once, in the form of a story; make it vivid and make it go deep; give it something the reader will remember). It says what a reader card holds, that a view may be used only when the material holds its mechanism and an example or evidence, that the situation comes before the name, that each paragraph introduces a view, explains concretely what it means and ties it to what the reader gains, and how a reviewer judges each paragraph and flags a list-like run of name-drops. It names an exemplar, the video 「重新思考 Claude Code 的最佳實踐｜Anthropic 工程師 Lydia Hallie」 (ADAM LIL, <https://youtu.be/JEQmOjb80A8>), read from its description and chapter list only. The sample's genre `explainer` composes it, so the brief, the writer and the reviewer are all given it.
- The `draft` record on the ledger holds `reader` and `material_check`; `draft --json` adds `reader`, `material_check`, `gaps`, `reader_value` and `rejected_terms`.
- `tests/fixtures/feedback/round2-reaction.txt`: what was said about the second real round, kept byte for byte.

### Changed

- **A round is three agent runs with every module off**, where it was two: brief, write, review. The brief is bounded (at most 24 claims, short lines) and is expected to take two to four minutes on the reviewer's route; that is an estimate, not a measurement. The round cap is still the only cost control.
- The reviewer's task says "three things only", and its packet carries the reader card and the gaps.
- `bungo draft --dry-run` shows the brief's packet, since that is the first step now.
- A run that is picked up again keeps the brief like any finished step and shows the card again.
- **`AGENTS.md`**: rule 16 covers the passages a brief cites and the paragraphs and terms a reviewer names; rules 18 (the brief is shown, never a gate, and a gap is never filled) and 19 (how to write well is a skill, not a rule of the code) are new.
- **`README.md`**: the skill axes are four, not three; where it said a person's words come only from a terminal, it now names the labelled replay as the one exception.

### Upgrading from 0.4.0

- A 0.4.0 project runs unchanged and needs no new setting: the brief uses the route of `copy.reviewer`. Each round takes one more agent run.
- Rounds already on the ledger are read as they are: they have no reader card and no reader-value notes, and none are made up for them.
- To use the example principle: copy `tests/fixtures/sample-project/story-rules/skills/reader-first/` into your skills folder, declare it in `story-rules/skill-sources.json` with `"axis": "principles"`, name it under `skills.principles` of a layer or a genre, and run `bungo lock`. Without a principle skill of this kind the steps still run; the agents are then told only what the packet says.

## 0.4.0 (2026-12-01)

The first real round of drafts was read, and the feedback on it showed what one free-text reaction and one picked direction lose. This version keeps the words as they are and takes them apart into entries the next round has to answer. It also makes the tone agents use with you a skill a project composes. None of it has run with real agents yet: it is tested with a fake hc and a fake agent.

### Added

- **`bungo feel` takes your words apart, after it has recorded them.** Your words are kept exactly as typed, as before. With an extractor routed (`"feel.extractor"` or `"extractor"` under `routing`), an agent then proposes what they come down to in five fields: `material_reading` (how you read the material), `rationale` (why you decided), `rhetoric` (a preference and the condition it is tied to), `own_version` (your own title or line, word for word) and `blind_spots` (what you say you have not seen). The extractor runs in the foreground like a draft step. Without a route nothing is dispatched and `feel` works as in 0.3.0.
- **Every entry quotes the span of your words it comes from, and bungo looks the span up.** An entry whose quote is not in your words is rejected, and so is a "version you had in mind" that you did not write.
- **You go through the entries at the terminal.** Each is shown next to your own words: `[y] keep · [e] edit · [d] delete`. Nothing is kept by default. For each field that came back empty you are asked one short question and may skip it. You can add entries of your own. One confirmation records them. If you cancel, your words stay on record and the same command goes on from them, or takes a different reaction when you type `new`. An extractor that cannot run never keeps your words from being recorded.
- **The next round answers each entry.** The writer's packet lists every entry and what it asks for. The reviewer says, for every entry and every variant, `answered`, `partly` or `not`, with a short note, and `draft` prints that entry by entry. These are notes: nothing is passed or failed.
- **Rhetoric tied to the sources is checked against the sources.** A rhetoric entry carries its condition as data: a description and whether every rhetorical line needs a real quote from the material. When it does, the reviewer gives each such line with the file and the exact words it rests on, or marks it rejected. bungo then looks every cited quote up in its own copy of the material. A quote that is not there is reported as made up, and `draft` prints all rejected lines first.
- **`bungo feel --replay <file> --replay-source "<where it was said>"`.** Records feedback you already gave somewhere else, labelled as a replay. It is recorded with a replay source, never as typed. What the extractor takes from it is `unconfirmed (replay)`. Nothing of it reaches the voice log or a principles update. The next round may be written from it and says so everywhere. A second replay in a row is refused. `bungo feel` at a terminal lets you confirm the replayed words and entries, or say they are not yours; words you set aside are not replayed again, and a round that was written from them stays marked.
- **Rationale and rhetoric accumulate.** Confirmed entries of these two kinds go to the voice log with their kind. When one kind is on record from two or more reactions, bungo says so. `bungo setup assist principles` is then given those points; an edit may say one came back only when it names entries from two different reactions, a reviewer checks that they mean the same, and you confirm the edit.
- **Seeds.** A confirmed reading of one story's material is offered to the writer of another story in the same genre whose topic shares a term with it, until that story has a reading of its own. `draft` prints a `seed:` line with the reason.
- **A fourth skill axis, `persona`.** A persona skill says how an agent talks to you about the work: its notes, questions and read-backs. It is composed like any skill (project, brand, series, genre, story or one role), swapped by naming another, removed with a reason, and absent unless a layer composes one. bungo ships none. The sample project has an example, `house/persona-friend`: talk like a friend, loose in form and strict in facts, with good and bad examples in zh-TW and English.
- `draft` shows what a round is written from: the entries by field, whether they are confirmed, the rhetoric rule, any seed, and the persona.
- `accept` tells you when the round in front of you was written from a replay nobody confirmed.
- `status` and `collect` know the extractor's runs.

### Changed

- **`AGENTS.md` rule 4 has one narrow exception**, the labelled replay above. Rules 9 and 13 name the extractor and the recurrence. Rules 16 (a quote is checked, not believed) and 17 (a persona is a skill, not a rule of the code) are new.
- A persona is not compared with the voice in the voice check.
- The voice log has two more kinds of entry, `rationale` and `rhetoric`. They count towards a principles update and not towards a voice update.

### Upgrading from 0.3.0

- A 0.3.0 project runs unchanged. Nothing is extracted until you add a route for the extractor to a rules layer, for example `"feel.extractor": {"kind": "<agent CLI>", "model": "<your model>", "effort": "<effort>"}`.
- To use a persona: add the skill folder, declare it in `story-rules/skill-sources.json` with `"axis": "persona"`, name it under `skills.persona` in a layer or a genre, and run `bungo lock`.

## 0.3.0 (2026-12-01)

A redesign of how copy is written. A real piece taken through 0.2.0 needed more than two hours and never reached a line of copy. Copy is now written in a loop of three commands: `bungo draft` writes a round and has it reviewed, `bungo feel` records how it reads to you, `bungo accept` takes a variant. `docs/design/bungo-design.md` has the decision (D-5), what it changes in the earlier ones, the status table and the known limits.

### Added

- **`bungo draft --story <id>`: one command writes a round.** It assembles the genre's principles and the goal from the project's settings and prints them without asking (genre, skills by axis, goal, standard, round cap, modules, routes). The writer writes two or three variants in one packet, one independent review pass reads exactly those bytes, and the variants are printed with the reviewer's short notes. It runs in the foreground, shows progress with local time and its zone, and can be run again: finished steps are kept and a step still at work is picked up, never started twice.
- **A review that gives notes, not a verdict.** The reviewer judges two things only: whether the principles fit this genre and are well combined, and whether the content is right for its goal. It adds a note per variant and offers three or four directions for the next round that are about these drafts. Nothing in it passes or fails, and you always see the drafts.
- **`bungo feel --story <id>`** (at a terminal). It shows the round, asks how it reads in your own words, and lets you pick one of the reviewer's directions, type your own or pick none. Your words are recorded exactly as typed, and the next round is written from them, with the previous variants.
- **`bungo accept --story <id> [--variant <id>]`** (at a terminal). Your decision that one variant is the piece, at any round, including at the round cap. The text is written to `story-roadmap/stories/<id>/accepted/copy.md`. It publishes nothing.
- **Optional modules, off by default.** Topic research, outline and fact check run only when a rules layer switches them on with `"modules"`, for the project, for a genre or for one story. With a module on, `draft` runs its step in the same round.
- **Genres, declared by the project.** `"genres"` in a rules layer names each genre with a free word for its kind, the principle skills that belong to it and the modules it switches; `"genre"` chooses one. A genre whose kind is fiction skips the fact check because its own entry says so. bungo has no genre list.
- **Topic and material.** A story has a `topic` and can carry material: an existing script, an outline, notes. Attach it with `bungo story add-material`, `bungo story add --material` or `bungo init --material`, or name it in the story's layer. bungo copies and hashes every file into the story's evidence, and the writer works from it instead of starting again from the topic. Also `bungo story topic` and `bungo story show`.
- **`bungo init`.** Lays out the rules layers, the setup dir, a story, `.bungo/config.json` and `.gitignore`, and prints what to do next. The routes of a draft round are written as placeholders for you to fill in: bungo names no model. With a person at the terminal it offers to record the default goal right away.
- **Compounding.** Every reaction is appended as typed to the project's voice log. With `"compounding": {"reactions_before_update": n}` in a rules layer bungo says when a principles update is due; without it, it only reports the count. `bungo setup assist principles` proposes edits to the principle skills from the reactions, `bungo setup assist principles-review` reviews them independently, and `bungo setup principles` has you confirm each one; bungo writes the confirmed ones into skills kept in the project.
- **A first-output check after every launch.** bungo looks at a started terminal until the agent is at work. If nothing happens in time, it prints what is on the agent's screen, ends the terminal and fails the run instead of waiting. An agent that later says it stopped and left no result is ended the same way, so a story cannot get stuck behind it.
- `"hc": {"labels": {...}}` in `.bungo/config.json` adds your own labels to every terminal, and `start_timeout_seconds`, `wait_timeout_seconds`, `poll_seconds` and `keep_terminals` tune the waiting.

### Changed

- **Agents run without permission prompts.** Each adapter passes its CLI's own flag: `claude --dangerously-skip-permissions`, `codex --dangerously-bypass-approvals-and-sandbox`, `agy --dangerously-skip-permissions`. agy is also told to trust the run dir bungo created, for that session only, and if its folder-trust dialog still opens, bungo confirms that one dialog in that one terminal.
- **Terminal names fit hc's limit of 32 characters.** They are `b-<tag>-<8 hex>-r<round>a<attempt>`; the readable parts are in the labels.
- **Nothing forces topic and outline before copy.** With their modules off, the topic and outline stages of the staged path are passed over, and so is the script stage's fact-checker. `bungo run topic` then says which switch turns it on.
- **A missing scoring standard no longer stops a draft.** The reviewer judges from the principles and the goal, and `draft` prints a one-line hint. The staged copy stage still needs one.
- **The voice check no longer blocks a draft.** `draft` warns about a missing or stale check and about undecided contradictions. The staged copy stage is still held up by them.
- **The voice check asks the same question every time.** Its packet lays out every voice sentence with an id, the skills it is compared with and the pairs already on record. A pair raised again, even under a shorter quote, is the flag already on record and keeps your decision.
- **A standard proposal knows what it is for.** Its packet carries the genre, the principle skills and every earlier proposal that failed review with the reviewer's findings. The reviewer is given the same genre and principles.
- **One way of asking at the terminal.** Every command that records what you say shows what is about to be recorded and asks once, `[y] record · [n] cancel`; then it prints `Recorded:` and `Next:` lines. `bungo goal`, `setup goal`, `setup keep`, `setup choose`, `setup log` and `setup decide` now confirm too.
- **Times are shown in local time with the zone**, not as UTC stamps. Records on disk keep ISO UTC.
- **`bungo ... | head` ends quietly** when the reader closes the pipe. A round that is being written is not cut short when only its progress output loses its reader.
- hc has to offer `terminal.read`, `terminal.keys` and `terminal.kill` as well; a core without them is refused before anything starts.
- Words a command would drop are refused, for example `bungo init some-dir`.
- `bungo run` and `bungo setup assist` return once the agent is seen at work, not at once.
- `bungo next` leads with the draft loop and shows the modules; the staged step follows.
- A stage that researches a topic is not dispatched without one, and every story packet carries the topic and the genre.
- `AGENTS.md`: rule 3 now says what has no switch (independent review of every draft, a person's acceptance) and that modules are optional; rules 14 and 15 are new.

### Upgrading from 0.2.0

- Run `bungo draft --story <id>` instead of walking the copy stage. It needs routes for `copy.writer` and `copy.reviewer` (or `writer` and `reviewer`), `review_loop.max_rounds`, a goal on record, and a topic or material for the story.
- Give each story a topic (`bungo story topic`) or material (`bungo story add-material`).
- If you used the topic or outline stage, or the script stage's fact-checker, switch the module on: `"modules": {"research": true, "outline": true, "fact_check": true}`. They are off otherwise.
- A layer that worked in 0.2.0 still loads. `genres`, `genre`, `modules`, `compounding`, and `topic` and `material` in a story layer, are new keys.
- Terminal names changed; a run that was in flight under 0.2.0 is reconciled by its labels, as before.
- Answers piped into a command that now confirms need one more line, `y`.

### Known limits

- One real round has run: `bungo draft` against a live hc core with an agy writer and a claude reviewer took 8m18s (write 5m41s, review 2m37s). First output was seen after about 4 seconds for both agents, no folder-trust dialog opened, and three variants were printed with notes and four directions. That is one round of one piece: it does not say how often the ten-minute target is met, or how good the variants and directions are.
- Still tested with a fake hc and a fake agent only: `bungo feel` and `bungo accept`, a round written from a reaction, the principles update, the codex adapter, and the module steps (research, outline, fact check).
- bungo's own answer to agy's folder-trust dialog has not been needed in a real run, so it is unexercised. The first-output check is a heuristic.
- Only agy's folder-trust dialog is answered by bungo. Any other dialog fails the run with the screen shown.
- The accepted copy does not feed the staged script and social stages.
- bungo writes a confirmed principle edit only into a skill kept in the project, where the quoted passage is found exactly once.
- One genre per story, one standard per project. Steps of a round run one after another.
- The staged path is kept as it was and not polished: its copy stage still needs a standard and a current voice check.
- Everything listed under 0.2.0 that is not named above still holds.

## 0.2.0 (2026-12-01)

A swappable scoring standard with a review loop, and a voice check that is now required. `docs/design/bungo-design.md` describes both (D-4, and the 0.2.0 answer under D-3) and has the status table and the known limits in full.

### Added

- **A scoring standard per project.** What a draft is scored against is read from the project's `story-rules/setup/standard.json`, the way model routes are read from its layers. bungo has no standard of its own: no default bars, no benchmark names, no thresholds.
- **Bars.** A standard is a list of bars, each with an id, a kind (`craft`, `performance`, `other`), a description, a pass criterion and, for data-backed bars, where the real data comes from. A project can combine them, for example a craft bar next to a performance bar.
- **A recommend flow, so nobody has to know benchmark names.** `bungo setup assist standard` has a researcher propose one recommended standard and one or two alternatives, each with a one-line reason, from the project's default goal or (with `--story <id>`) one piece's confirmed goal. `bungo setup assist standard-review` has a reviewer check exactly that proposal in a separate run. Only then does `bungo setup standard` show it to a person at a terminal, who picks one, keeps, drops or rewords each bar, and confirms; the host writes the result.
- **Scored reviews.** The copy stage's reviewer scores every bar, pass or fail, with notes. The host reads the scores itself: a data-backed bar passes only with evidence that points at a source the reviewed research recorded, and fails without it whatever the reviewer wrote.
- **A self-iterating review loop.** A failed review sends the work back with the reviewer's notes, the failed bars and the previous attempt, and the next review covers the new draft. This repeats until every bar passes or the project's round cap is reached; then the draft goes to a person.
- **Per-target verdicts.** A review may fail one thing it reviewed and pass another, so a craft failure sends back the writer without redoing the research. In a scored review the draft fails when any bar fails, and the research fails when a data-backed bar has no evidence.
- `bungo next` and `bungo setup status` report the standard and the round cap, and say when a standard was written by hand instead of chosen at a terminal.
- The sample project has a round cap and a sample standard.

### Changed

- **The review-round cap is the project's.** `"review_loop": {"max_rounds": n}` in a rules layer replaces the cap of 3 that was fixed in the code, for every stage's review loop. There is no built-in number: without it no review is dispatched (`no_round_cap`, exit 2). The cap of 2 failed attempts per round is a different guard and stays fixed.
- **Copy work needs a standard.** Without one, no role of the copy stage is dispatched (`no_standard`, exit 2), and the error names the commands of the recommend flow. Changing the standard makes copy work scored against the old one stale.
- **A voice check that was never run, or is out of date, now blocks** copy, script and social work (`voice_check_missing`, `voice_check_stale`, exit 3) and says what to run. It only warned in 0.1.0. A project that never ran setup is still allowed with a warning.
- Setup work can be routed for the `researcher` role (`setup.researcher`, then `researcher`), and that role may look things up.
- `README.md`: the status line and the directory layout describe what is shipped.

### Upgrading from 0.1.0

- Add `"review_loop": {"max_rounds": <n>}` to a rules layer, and choose a scoring standard, before running a review or any copy work.
- Copy work that was in flight is stale, because the standard is now one of its inputs.
- Once a voice is confirmed, run `bungo setup assist voice-check` and collect it before the next copy run.

### Known limits

- Everything listed under 0.1.0 still holds, except the fixed review-round cap and the voice check that only warned.
- The scoring loop is tested with a fake agent. It has not been run with real agents, a live hc core or a real data tool.
- The host checks where evidence points, not whether it is true: it cannot tell that the research run really fetched the data.
- Only the copy stage is scored, and there is one standard per project.
- When the cap is reached the step is `blocked` and points at the reviewer's notes. No command takes the draft further; the person raises the cap, changes the goal or the standard, or works outside bungo. The count of failed rounds does not start over.
- A standard written into the rules dir by hand is used as it is; bungo reports that no person is on record as having chosen it.
- At the terminal a person can keep, drop or reword bars, not add one.

## 0.1.0 (2026-12-01)

First version. `docs/design/bungo-design.md` has the decisions behind it, a status table for every design-review finding, and the known limits in full.

### What is in

- **One model of the work**: stage → roles → work packets, for `topic`, `outline`, `copy`, `script`, `social` and `ready`. Roles are nouns from a closed list.
- **Commands**: `next` (preview only), `run` (returns at once with a run id), `status`, `collect` / `resume`, `adopt --expect <revision>`, `lock` / `lock --check`, `goal`, `approve`, `setup`. `--json` on every command, and five documented exit codes.
- **Three-axis skill composition** over layers (shared → brand → series → story, plus `--with` for one run). Lists are unions, removal needs a reason, hard rules and gates only grow, and a skill on two axes or at two digests is an error.
- **Skills lock**: `story-rules/skills-lock.json` pins each skill's files; references between skills are edges, not copies. `run` only verifies and stops on drift.
- **Host-verified write boundary**: a worker writes only inside its attempt's candidate dir; the host checks the listing (no links, no extra files, no path tricks), copies what it verified and re-hashes it. Only the host writes the ledger, the lock, setup files and evidence.
- **Result identity**: run id + round + attempt + nonce + packet digest. A result from another attempt is rejected, and a held run whose inputs changed cannot be adopted.
- **Independent review as a gate in core**: content is adopted only after a separate reviewer run passes exactly those bytes. No setting turns it off.
- **The goal comes from the person**: the copy stage starts with who the piece is for, what they should do and what they take away, typed at a terminal. There are no fixed copy or hook types.
- **Recommendations instead of questions**: the copy stage ends with one researched default per open writing question, with sources and alternatives, for the person to confirm or tweak.
- **Project setup, led by the person**: a default goal, a confirmed voice kept as a locked style skill, and a lint that flags rule-like sentences in the voice. With an agent assisting (`bungo setup assist <task>`): contrasting sample lines that the person sees only after an independent review passes; voice-log entries proposed by an agent and written only when the person confirms them; a voice update proposed only after three entries point the same way; and a check for contradictions between the voice and principles or route skills, whose undecided flags block composing the voice.
- **Model choice is the project's**: each role's agent, model and effort come from `routing` in the project's own rules layers. bungo has no default and does not dispatch a role without a route.
- **Agent adapters** for `claude`, `codex` and `agy`, and an hc client over stdio JSON-RPC.
- A sample project in `tests/fixtures/sample-project`.

### Known limits

- The hc client and the agent adapters are tested against fakes only. Nothing here has been run against a live hc core or the real agent CLIs.
- The write boundary is checked by the host, not enforced by the operating system.
- A TTY is the signal that a person typed something. It is not proof.
- Agents run in an isolated run dir; work that must run inside the channel repo is not supported.
- No Grok adapter. No `init` command: rules, layers and story files are written by hand.
- `published` and `learned` are not driven; bungo publishes nothing.
- Review rounds and attempts are capped at fixed values (3 and 2).
- A voice check that was never run, or is out of date, only warns. The new text of a voice is the person's to write.
- A tweak to a recommendation is recorded as the person's words; it is not turned into a new adopted text.
- Local only: no remote hosts, no hc events. Rule files are JSON only.
- Not published as a package; build `dist/cli.mjs` with `npx vp pack`.
