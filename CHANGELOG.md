# Changelog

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
