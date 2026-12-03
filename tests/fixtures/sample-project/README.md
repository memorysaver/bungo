# sample-project

A small project used by the tests and for trying the CLI by hand:

```bash
node dist/cli.mjs next --story demo-story --project tests/fixtures/sample-project
node dist/cli.mjs story show --story quick-story --project tests/fixtures/sample-project
node dist/cli.mjs draft --story quick-story --dry-run --project tests/fixtures/sample-project
```

Everything in it is made up. The skills are a few lines each, just enough to
show composition, locking and references between skills.

There are two stories:

- `quick-story` is written with the draft loop only. Its own layer
  (`story-rules/layers/story/quick-story.json`) gives it a topic, attaches
  `notes/quick-story-notes.md` as material and switches every optional module
  off, so a round is a brief, a writer and a reviewer.
- `demo-story` has every optional module on, so the staged path
  (`next`, `run`, `collect`, `adopt`, `approve`) can be tried stage by stage.

These things in it are the project's own choices, which bungo never fills in:

- `story-rules/skills/persona-friend/` is an example persona: a skill on the
  `persona` axis that says how an agent talks to the person about the work
  (loose in form, strict in facts), never how the copy reads. The layer of
  `quick-story` composes it (`"skills": {"persona": [...]}`); `demo-story`
  has none. To swap it, name another persona skill there; to switch it off,
  take the line out. bungo ships no persona of its own.
- `story-rules/skills/reader-first/` is an example principle, for pieces that
  relay other people's views: who the reader is, when a view may be used
  (only with its mechanism and an example or evidence in the material), and
  what every paragraph has to give the reader. Its guiding line is
  「用講故事的形式講解一次，精彩深刻一點，要有記憶點。」 The genre `explainer`
  composes it (`genres.explainer.skills.principles`), so the brief, the
  writer and the reviewer of both stories are given it; `short-fiction` does
  not. To swap it, name another principle skill there; to switch it off, take
  it out of the list. bungo ships no writing principle of its own.
- `story-rules/skills/techniques/` holds eight example technique principles,
  one for each bias in Tuan Le's article "A Masterclass On The Cognitive
  Biases Behind Creating Cult-like Fans" (2026-12-02). Each one keeps the
  article's words for its tactic as its source text, and says how strong the
  evidence is. Their front matter tags them with the effects they help:
  `click`, `hold`, `trust`, `remember` and `join`. `shared.json` offers them
  (`techniques`). Offering one changes no round: a person names an effect
  (`bungo goal --effect click`), sees the suggestions, and picks
  (`bungo technique pick`). bungo ships no technique and no effect of its own.
- `story-rules/layers/shared.json` names the agent route of every role
  (`routing`), how many rounds are written before a person has to accept or
  raise the cap (`review_loop`), the genres the project writes in (`genres`,
  and `genre` for the one that applies) and which optional modules run
  (`modules`). The genre `explainer` switches the fact check on; the genre
  `short-fiction` switches it off.
- `story-rules/setup/standard.json` is a scoring standard: a craft bar and a
  performance bar. It was written by hand for this sample; in a real project a
  person chooses it with `bungo setup standard` from proposals an agent made
  and another reviewed. `bungo draft` works without one.

No goal is recorded in the sample, because a goal is a person's own words:
`bungo setup goal` asks for it at a terminal.
