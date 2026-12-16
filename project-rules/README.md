# Project rules

Index of project-specific maintenance rules. The binding text of every product and public-repository rule is in `AGENTS.md`; the rows below point at it and do not copy it.

| Task or path | Rule | Where |
| --- | --- | --- |
| `src/core/` | 1. Core is pure | `AGENTS.md`, rule 1 |
| Ledger, skills lock, setup files, evidence | 2. Only the host writes state | `AGENTS.md`, rule 2 |
| Review and acceptance of a draft | 3. Every draft is reviewed by someone else, and only a person makes it final | `AGENTS.md`, rule 3 |
| Goals, reactions, acceptances, approvals, setup decisions | 4. A person's words come from the person: typed, or relayed word for word | `AGENTS.md`, rule 4 |
| Schemas, prompts, default rules | 5. No fixed copy or hook types | `AGENTS.md`, rule 5 |
| Rules dir | 6. bungo's rules dir is `story-rules/` | `AGENTS.md`, rule 6 |
| `tests/` | 7. hc is never started by tests | `AGENTS.md`, rule 7 |
| `vite.config.ts`, Vite+ commands | 8. Do not guess Vite+ flags or config keys | `AGENTS.md`, rule 8 |
| Routing | 9. bungo never picks a model | `AGENTS.md`, rule 9 |
| `story-rules/` | 10. Agents never write `story-rules/` | `AGENTS.md`, rule 10 |
| `package.json`, `src/cli.ts`, `CHANGELOG.md` | 11. The version has one value | `AGENTS.md`, rule 11 |
| `tests/fixtures/sample-project` | 12. The fixture is byte-exact | `AGENTS.md`, rule 12 |
| Standard, round cap, thresholds, fill caps | 13. bungo has no scoring standard, no round cap and no threshold | `AGENTS.md`, rule 13 |
| Genres | 14. bungo knows no genre | `AGENTS.md`, rule 14 |
| `src/adapters/` | 15. Agent CLI flags are read, not guessed | `AGENTS.md`, rule 15 |
| Quotes, cited passages, fetched passages | 16. A quote is checked, not believed | `AGENTS.md`, rule 16 |
| Persona | 17. A persona is a skill, not a rule of the code | `AGENTS.md`, rule 17 |
| Brief and fill step | 18. The brief is shown, never a gate; a gap is filled only from its source, by the fill step | `AGENTS.md`, rule 18 |
| Writing principles | 19. How to write well is a skill, not a rule of the code | `AGENTS.md`, rule 19 |
| `src/help.ts`, `src/skill/` | 20. The CLI's guidance is for agents, and it is held to the code | `AGENTS.md`, rule 20 |
| Any tracked file, branches, remotes | Public repository rules | `AGENTS.md`, "Public repository rules" |
| `examples/` | Examples are public, de-identified, invented where a person speaks (two exceptions: the released voice file of `examples/indiehack-in`, and the three real-run scenarios of `examples/video-prompt`), and run | `AGENTS.md`, "Public repository rules"; `tests/examples.test.ts` |
| Design decisions | Long-form design, decisions, status and limits | `docs/design/bungo-design.md`, `decisions/`, native records in `project-roadmap/decisions/` (D-1 to D-14, D-carousel-format for D-15, D-docs-store, D-examples-public, D-examples-voice, D-examples-video-prompt, D-skill-inventory) |
| Open items and product direction | Draft roadmap records | `project-roadmap/` (`aep roadmap list`) |
| Lessons | Lessons the design file states | `lesson-learned/` (`aep lesson list`) |
| Repository checks | `npm test` and `npm run check` | `.aep/config.toml` |
| How to verify a change | Commands, and when to rebuild the shipped CLI | `project-rules/skills/verify-bungo/SKILL.md` (`aep --skill verify-bungo`) |

`docs/` holds AEP-managed project docs, written through `aep`, and uses AEP's default paths under it. The designs store is `docs/design/` (set in `.aep/config.toml`). `docs-draft/` stays untracked and must never be staged.

Release history lives in `CHANGELOG.md`; no ledger records exist for versions before this migration to AEP.
