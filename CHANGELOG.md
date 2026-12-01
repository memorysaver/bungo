# Changelog

## 0.2.0 (2026-12-01)

A swappable scoring standard with a review loop, and a voice check that is now required. `DESIGN.md` describes both (D-4, and the 0.2.0 answer under D-3) and has the status table and the known limits in full.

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

First version. `DESIGN.md` has the decisions behind it, a status table for every design-review finding, and the known limits in full.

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
