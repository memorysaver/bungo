# indiehack-in: an example bungo project

A bungo project you can run, with every layer and every skill axis in use. It
is derived from the bungo setup of a real YouTube channel that writes
long-form explainers in Taiwan Mandarin about building with AI agents. It is
**de-identified and simplified**:

- **The voice skill `ih/voice` is the channel's real voice file**
  (`story-rules/skills/ih-voice/voice.md`), published because the channel
  will release that voice itself. Section 1, the voice, is word for word.
  Section 2 keeps the supporting quotes of the person the voice belongs to,
  with their dates and whether each is their own message or a paraphrase;
  message ids, internal file names and the name of an internal episode are
  taken out, and so are the internal file names in sections 3 to 5. The file
  calls the speaker 「頻道主持人」 (the channel's host); no name is given.
  Its frontmatter was added for bungo.
- **Every other skill is a short, generic rewrite** written for this
  repository. They keep the structure of the channel's skills (what tension
  each one settles, the rule, an example both ways) and none of their text.
  The channel's craft notes are not published.
- **Every answer and every word attributed to a person outside the voice file
  is invented**: the project goal, the piece's goal, the voice confirmation,
  the sentence kept in the voice, the standard choice, the reaction to the
  round and the read-back answers. So are the topics and the material (handing
  a weekly newsletter to an agent for four weeks; keeping a password out of a
  team chat). The only real quotes are
  the ones inside the voice file.
- The brand name indiehack in, the brand id `indiehack-in`, the skill-id
  prefix `ih/` and the model ids in the routes are kept on purpose; they are
  what the example is about. Nothing else that identifies the channel or a
  person is in it.
- The round and the voice check were done by a stand-in agent, the same kind
  of fake the test suite uses: the evidence manifests say
  `"hc": {"version": "fake"}`. bungo itself checked and recorded every step,
  through its own commands, so the ledger, the setup records, the digests and
  the skills lock are the ones bungo writes. The round was written before the
  real voice replaced a generic one, so its drafts do not follow the voice
  file; a new round would.
- The voice check on record predates the carousel route skills, so it is out
  of date: `bungo draft --dry-run` warns about it, and the staged copy stage
  waits until `bungo setup assist voice-check` has run again with an agent.

## Layers

| Layer | File | What it adds |
| --- | --- | --- |
| shared | `story-rules/layers/shared.json` | routes per role (`routing`, incl. `feel.extractor`), round cap (`review_loop`), `compounding`, `fill` caps, the genres `tech-explainer` and `social-carousel` (persona `ih/persona-friend`), modules, hard rules, route skills per stage and role, style `ih/voice` on copy, script and social for every story |
| brand | `story-rules/layers/brand/indiehack-in.json` | principles `ih/principles`; style `ih/voice` on copy, script and social |
| series | `story-rules/layers/series/teaching-longform.json` | principles `ih/outline-first` on the outline stage |
| series | `story-rules/layers/series/social-carousel.json` | the carousel format: genre `social-carousel`; on the copy stage, `ih/carousel-cards` for the writer and `ih/carousel-cards` with `ih/carousel-review-axes` for the reviewer, in place of `ih/question-title` and `ih/youtube-ops` (removed with a reason) |
| story | `story-rules/layers/story/newsletter-handoff.json` | switches the outline module off, so the story is written with the draft loop |

## Skills, by axis

| Axis | Skills |
| --- | --- |
| principles | `ih/principles`, `ih/readability`, `ih/fact-gate`, `ih/outline-first` |
| style | `ih/voice` |
| persona | `ih/persona-friend` |
| route | `ih/question-title`, `ih/youtube-ops`, `ih/copy-review-axes`, `ih/topic-review-scope`, `ih/carousel-cards`, `ih/carousel-review-axes` |

All live in `story-rules/skills/` and are registered in
`story-rules/skill-sources.json`; `story-rules/skills-lock.json` pins them.
`ih/voice` names its entry file, `voice.md` (`"entry": "voice.md"`); the
others use the default `SKILL.md`.

## What is on record

- `story-rules/setup/`: the project's default goal, the confirmed voice, the
  one voice sentence the axis lint flagged and the person kept
  (`axis-waivers.json`), a voice check (clean, and out of date since the
  carousel skills were added), a scoring standard chosen from a
  reviewed proposal, and the voice log. All relayed from `chat`, with invented
  words.
- `story-ledger/stories/newsletter-handoff.json`: one story with its own goal,
  draft round 1 (brief, two variants, an independent review), the person's
  reaction with a direction, and the two entries they kept from the
  extractor's read-back.
- `story-ledger/stories/password-out-of-chat.json`: a carousel story with its
  material and no round yet. It uses the project's default goal.
- `story-roadmap/stories/<story>/evidence/`: the material bungo copied and the
  checked candidates of each run.

## A format per story: the carousel

The voice and the brand do not change with the format; the route skills do.
A story picks the carousel format when it is added, by naming the series
layer. Nothing else is written for it:

```bash
bungo story add --story <id> --brand indiehack-in --series social-carousel --topic "<what it is about>"
```

The series layer names the genre `social-carousel`, which switches the
outline module off, so the story goes straight to the draft loop. On the copy
stage it removes `ih/question-title` and `ih/youtube-ops` and adds
`ih/carousel-cards` (the page contract: a cover, 3 to 8 teaching pages and an
ending, each page `Page n / role`, `Headline:` of 14 characters at most,
`Body:` of 40 at most and `Image:`) and, for the reviewer,
`ih/carousel-review-axes`. A story added without `--series` keeps the
YouTube route skills. `--series` is taken only when the story is added; to
move an existing story to this format, give it a story layer
(`story-rules/layers/story/<id>.json`) with the same `stages.copy` block.

```bash
node dist/cli.mjs draft --story password-out-of-chat --dry-run --project examples/indiehack-in
```

prints `route: ih/carousel-cards` and `reviewer +: ih/copy-review-axes [route], ih/carousel-review-axes [route]`.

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
node dist/cli.mjs next --story password-out-of-chat --project examples/indiehack-in
node dist/cli.mjs draft --story password-out-of-chat --dry-run --project examples/indiehack-in
```

None of these writes anything. A real `bungo draft` would start agents
through hc with the routes in `shared.json`; copy the project somewhere else
first if you want to try that.
