---
name: verify-bungo
description: "Run bungo's repository checks: unit tests and the Vite+ format, lint and type check. Use before handing work back, or when explaining how this project is verified."
---

# Verify bungo

Work from the repository root (the directory that contains `package.json`).

```bash
npm install          # once, when node_modules is missing
npm test             # Vitest via Vite+
npm run check        # format check, lint and type check
```

These match the `test` and `check` entries in `.aep/config.toml`. `aep verify run --story <id>` runs the same commands in the story's worktree.

Rebuild the shipped CLI only when `src/` or the bundler config changed:

```bash
npm run bundle       # vp pack, writes dist/cli.mjs
```

Do not add npm lifecycle scripts. Do not add separate formatter, linter, test or bundler config files; those settings live in `vite.config.ts`.

Do not create `docs/`. Leave `docs-draft/` untracked. Product decisions stay in `project-designs/bungo-design.md` and `decisions/`, with native decision records under `project-roadmap/decisions/`.
