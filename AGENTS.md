# AGENTS.md

bungo is a Node CLI that helps AI agents write copy. It decides what step comes next, which skills apply to it, and whether a result can be adopted. Read `README.md` for the goals and `DESIGN.md` for the decisions and what is still open.

## Build, test, check

The toolchain is Vite+ (`vite-plus`, installed as a dev dependency). There is no global `vp`; run it through npm.

```bash
npm install          # once
npx vp test          # run the tests (Vitest)
npx vp check         # format check, lint and type check
npx vp check --fix   # apply formatting and safe lint fixes
npx vp pack          # build the single-file CLI into dist/cli.mjs
node dist/cli.mjs --help
node dist/cli.mjs next --story demo-story --project tests/fixtures/sample-project
```

Before you hand work back: `npx vp test` passes, `npx vp check` is clean, `npx vp pack` builds. Configuration for all three lives in `vite.config.ts`; do not add separate config files for the formatter, the linter, the test runner or the bundler.

Node 24.11 or later. No runtime dependencies: keep it that way unless the owner agrees.

## Layout

```text
src/core/       pure logic over in-memory data
src/host/       file system, run state, ledger, lock and setup IO, the commands
src/hc/         HcClient: stdio JSON-RPC through `hc connect`, behind an interface
src/adapters/   agent adapters: {model, effort, permissions} -> argv
src/cli.ts      argument parsing and exit codes
tests/          tests, plus tests/fixtures/sample-project (a small project to try the CLI on)
decisions/      decision records, e.g. the skill inventory
DESIGN.md       decisions, the review-finding map, status and known limits
CHANGELOG.md    one entry per version
```

## Rules for this codebase

1. **Core is pure.** Nothing under `src/core/` touches the file system, starts a process, opens a connection or reads the environment. It may import `node:crypto` and `node:path` for hashing and path arithmetic, and other files in `src/core/`. A test enforces this. If core needs something from disk, the host reads it and passes it in.
2. **Only the host writes state.** The ledger, the skills lock, setup files and evidence are written by `src/host/commands.ts` and nowhere else. Workers write only inside their attempt's candidate dir, and the host checks that dir before reading anything from it.
3. **Gates only get stronger.** Independent review and the copy-stage goal are gates in core. Do not add a setting, flag or packet field that turns a gate off. Rule layers may add gates and hard rules; they cannot remove them.
4. **A person's words come from a person.** Goals, approvals and setup answers are recorded only by commands that need someone at a terminal. Never add a flag or file input that lets them be supplied non-interactively.
5. **No fixed copy or hook types.** No `hook_type`-style enum in any schema, no title or hook templates in code or default rules. Each piece is decided from the confirmed goal.
6. **bungo's rules dir is `story-rules/`.** Do not introduce another name for it, and do not name bungo concepts after another tool's directories.
7. **hc is never started by tests.** Tests use the fake client in `tests/helpers.ts` and the in-memory transport in `tests/hc/`.
8. **Do not guess Vite+ flags or config keys.** Read `npx vp help <command>` and the Vite+ docs first.
9. **bungo never picks a model.** Routes come from the `routing` block of a project's rules layers. Do not add a default route, a fallback model or a model name to the code; a role without a route is not dispatched.
10. **Agents never write `story-rules/`.** An agent's setup work is a candidate like any other. What a person said or chose is written by the host from a command that needs them at a terminal.
11. **The version has one value.** `package.json` and `VERSION` in `src/cli.ts` must agree, and `CHANGELOG.md` needs an entry for it; `tests/version.test.ts` checks.
12. **The fixture is byte-exact.** `tests/fixtures/sample-project` is excluded from formatting because its skills are locked by digest. After changing a fixture skill, regenerate its lock with `node dist/cli.mjs lock --project tests/fixtures/sample-project` and commit both.
13. **bungo has no scoring standard and no round cap.** The standard a draft is scored against comes from the project's `story-rules/setup/standard.json`, and the review-round cap from `review_loop` in its rules layers. Do not add a default bar, a threshold, an award or benchmark name, or a fallback number to the code; a scored stage without a standard, and a review without a cap, is not dispatched. A data-backed bar never passes without evidence the research recorded, and passing a review never stands in for a person's approval.

## Public repository rules

This repository is public.

- Do not write the owner's personal name anywhere. The copyright line in `LICENSE` and `README.md` is the only place it appears; leave those lines alone.
- Do not name other internal tools. Refer to the tool that owns the reference repo's development rules as "the existing project CLI".
- No absolute local paths in any tracked file, tests included. Tests use the system temp dir and relative fixtures.
- Do not create a `docs/` directory; it is reserved. Decision records go in `DESIGN.md` or `decisions/`.
- `docs-draft/` is local reference material and is ignored by git. Never stage it.
- Do not change the wording or positioning of `README.md` without the owner asking.
- Work on a branch. Do not push, merge to main or change remotes unless the owner asks.
- Reference repositories and shared skill folders outside this repo are read-only.
