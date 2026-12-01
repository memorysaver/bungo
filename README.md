<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/cover-ink-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/cover-paper-light.png">
    <img src="assets/brand/cover-ink-dark.png" alt="bungo, written 文豪 in brush calligraphy" width="1280">
  </picture>
</p>

# bungo

bungo is a system that helps AI agents write copy, implemented as a single-file Node CLI. It walks an AI agent through producing copy step by step and adapts to a wide range of copywriting needs: from topic, title and hook to scripts and social posts, with a look back once the piece is live.

The AI agent writes the drafts. bungo decides what step comes next, which rules apply to that step, and whether the result can be adopted. Running terminals and agents is handled by hc (herdr-core).

> Status: version 0.2.0. `DESIGN.md` records the decisions behind it, the status of each item and the known limits; `CHANGELOG.md` lists what each version added.

## Why

Copywriting rules keep piling up: how to write a title, how many words go on a cover, how conversational the narration should be, how facts are checked, who is not allowed to review their own draft. These rules end up scattered across skills and repositories, the same rule often exists in two versions, and an agent may not read the right one.

bungo sets out to solve three problems:

1. **A single source of state**: where each piece of copy stands is read only from the ledger, not from memory or chat history.
2. **Explicit rule composition**: the skills applied at each stage are computed by the CLI, not picked by the agent.
3. **Reproducible results**: every run records and locks which skill versions and which inputs it used.

## The copy workflow

```text
topic → outline → copy → script → social → ready → published → learned
```

- A topic must pass a trend check and receive a GO before any final title, cover text or hook is written.
- Every stage must pass its checks before moving on; jumping straight to a later stage does not bypass earlier gates.
- Reviews always happen in a separate context; a writer never reviews their own draft.
- Publishing requires human approval; an agent relaying "it's been approved" does not count.
- After release, bungo records observations and rule proposals only; it never edits active rules directly.

## Main commands

```text
bungo next --story <id>            # Show what to do next (preview only, starts nothing)
bungo run <stage> --story <id>     # Build this stage's work package and hand it to hc
```

`next` reads the ledger, finds the earliest unmet condition, and reports the next step and the skills it will apply. `run` is what actually dispatches work: it freezes inputs and skills, hands them to an agent, collects candidate outputs, validates them, and writes back to the ledger only if they pass.

## Three-axis skill composition

The skills used at each stage are split into three axes:

| Axis | Responsibility | Examples |
|---|---|---|
| `route` | What this step does, who does it, and what it delivers | copy first draft, fact check, independent review |
| `style` | The voice, visuals and format of a brand or channel | indiehack in Chinese voice, Kinetic Light |
| `principles` | Quality floors that apply across stages | unslop, question-title principle, spoken on-screen text |

Composition layers from the outside in: **shared → brand/channel → series → story**, with each layer's stage-specific settings applied on top.

- Lists are unions; a skill missing from an upper layer does not remove a lower layer's requirement.
- Removing a skill requires an explicit, stated reason.
- Hard rules and required gates can only be strengthened, never removed.
- If the same skill appears in two different versions, bungo reports a conflict instead of choosing one.

The composed result is written into the work package, so the agent receives exact skill paths and digests rather than discovering skills on its own.

## Version locking

`story-rules/skills-lock.json` records each skill's source commit, the sha256 of its `SKILL.md`, and a digest of the whole folder (references, scripts, assets).

- Before each run, skills are frozen from the lock file and saved into that run's record.
- A past run always remembers the versions it used; later skill updates never alter old records.
- If a source is missing or a hash does not match, bungo stops rather than proceeding with the wrong rules.

## Division of work with hc

| bungo | hc |
|---|---|
| Workflow state, rule composition, version locking | Opening terminals, sending input, collecting output |
| Building work packages, validating outputs, writing to the ledger | Cross-machine connections, reporting terminal state |

bungo talks to hc over stdio through `hc connect`. When hc reports "done", it only means the agent finished its turn; whether the output is usable is decided by bungo's validation.

## Architecture

- **core**: parses rules, composes skills, runs checks and gates. It does not touch the file system or connect to hc directly.
- **CLI host**: reads and writes files, spawns processes, and acts as the hc client.
- **agent adapters**: translate model, reasoning effort and permissions into each agent CLI's actual invocation.
- Distributed as a single JS file, `dist/cli.mjs`, built with Vite+ (`vp pack`); requires Node at runtime.

## Directory layout

In a project that uses bungo:

```text
story-rules/     Rule layers, skill sources, skills lock file, project setup
story-ledger/    Single source of state: goals, approvals, reviews, adoptions
story-roadmap/   Per-run evidence: each adopted result and its manifest
.bungo/          Host config and run states (runtime, not a record)
```

## License

MIT License

Copyright (c) 2026 Ming-Cheng Ho

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
