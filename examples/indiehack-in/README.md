# indiehack-in: an example bungo project

A bungo project you can run, with every layer and every skill axis in use. It
is derived from the bungo setup of a real YouTube channel that writes
long-form explainers in Taiwan Mandarin about building with AI agents. It is
**de-identified and simplified**:

- The skills are short, generic rewrites written for this repository. They
  keep the structure of the channel's skills (what tension each one settles,
  the rule, an example both ways) and none of their text. The channel's own
  voice file and craft notes are not published.
- **Every answer and every word attributed to a person here is invented**: the
  project goal, the piece's goal, the voice confirmation, the standard choice,
  the reaction to the round and the read-back answers. So are the topic and
  the material (handing a weekly newsletter to an agent for four weeks).
  Nothing in it is a real quote.
- The brand id `indiehack-in`, the skill-id prefix `ih/` and the model ids in
  the routes are kept on purpose; they are what the example is about. Nothing
  else that identifies the channel or a person is in it.
- The round was written by a stand-in agent, the same kind of fake the test
  suite uses: the evidence manifests say `"hc": {"version": "fake"}`. bungo
  itself checked and recorded every step, through its own commands, so the
  ledger, the digests and the skills lock are the ones bungo writes.

## Layers

| Layer | File | What it adds |
| --- | --- | --- |
| shared | `story-rules/layers/shared.json` | routes per role (`routing`, incl. `feel.extractor`), round cap (`review_loop`), `compounding`, `fill` caps, the genre `tech-explainer` (persona `ih/persona-friend`), modules, hard rules, route skills per stage and role |
| brand | `story-rules/layers/brand/indiehack-in.json` | principles `ih/principles`; style `ih/voice` on copy, script and social |
| series | `story-rules/layers/series/teaching-longform.json` | principles `ih/outline-first` on the outline stage |
| story | `story-rules/layers/story/newsletter-handoff.json` | switches the outline module off, so the story is written with the draft loop |

## Skills, by axis

| Axis | Skills |
| --- | --- |
| principles | `ih/principles`, `ih/readability`, `ih/fact-gate`, `ih/outline-first` |
| style | `ih/voice` |
| persona | `ih/persona-friend` |
| route | `ih/question-title`, `ih/youtube-ops`, `ih/copy-review-axes`, `ih/topic-review-scope` |

All live in `story-rules/skills/` and are registered in
`story-rules/skill-sources.json`; `story-rules/skills-lock.json` pins them.

## What is on record

- `story-rules/setup/`: the project's default goal, the confirmed voice, a
  clean voice check, a scoring standard chosen from a reviewed proposal, and
  the voice log. All relayed from `chat`, with invented words.
- `story-ledger/stories/newsletter-handoff.json`: one story with its own goal,
  draft round 1 (brief, two variants, an independent review), the person's
  reaction with a direction, and the two entries they kept from the
  extractor's read-back.
- `story-roadmap/stories/newsletter-handoff/evidence/`: the material bungo
  copied and the checked candidates of each run.

There is no `.bungo/` directory: no run state, no hc configuration.

## Try it

From the repository root:

```bash
node dist/cli.mjs status --project examples/indiehack-in
node dist/cli.mjs next --story newsletter-handoff --project examples/indiehack-in
node dist/cli.mjs story show --story newsletter-handoff --project examples/indiehack-in
node dist/cli.mjs round --story newsletter-handoff --project examples/indiehack-in
node dist/cli.mjs lock --check --project examples/indiehack-in
node dist/cli.mjs setup status --project examples/indiehack-in
node dist/cli.mjs setup lint --skill ih/voice --project examples/indiehack-in
node dist/cli.mjs draft --story newsletter-handoff --dry-run --project examples/indiehack-in
```

None of these writes anything. A real `bungo draft` would start agents
through hc with the routes in `shared.json`; copy the project somewhere else
first if you want to try that.
