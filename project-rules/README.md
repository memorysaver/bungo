# Project rules

Index of project-specific maintenance rules. The binding source for product and public-repository rules remains `AGENTS.md`. Do not copy those rules here; link to them.

| Task or path | Purpose | File |
| --- | --- | --- |
| Product and codebase rules | Core purity, host writes state, review and acceptance, public repository constraints | `AGENTS.md` — "Rules for this codebase" and "Public repository rules" |
| Design decisions | Accepted decisions, status and limits | `DESIGN.md`, `decisions/` |
| Repository checks | `npm test` and `npm run check` | `.aep/config.toml` |
| How to verify a change | Commands, and when to rebuild the shipped CLI | `project-rules/skills/verify-bungo/SKILL.md` (`aep --skill verify-bungo`) |

`AGENTS.md` reserves `docs/` and says not to create it. Decision records stay in `DESIGN.md` or `decisions/`. The AEP designs store currently defaults to `docs/design`; do not create that directory. Relocating the store path needs an explicit AEP migration and the owner's word.
