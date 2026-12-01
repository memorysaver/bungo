# sample-project

A small project used by the tests and for trying the CLI by hand:

```bash
node dist/cli.mjs next --story demo-story --project tests/fixtures/sample-project
```

Everything in it is made up. The skills are a few lines each, just enough to
show composition, locking and references between skills.

Two things in it are the project's own choices, which bungo never fills in:

- `story-rules/layers/shared.json` names the agent route of every role
  (`routing`) and how many failed review rounds send a draft back before it
  goes to a person (`review_loop`).
- `story-rules/setup/standard.json` is the scoring standard the copy stage is
  scored against: a craft bar and a performance bar. It was written by hand
  for this sample; in a real project a person chooses it with
  `bungo setup standard` from proposals an agent made and another reviewed.
