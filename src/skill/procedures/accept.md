---
name: bungo-accept
description: Record that your person takes one variant of a round as the piece.
---

# Accept

Accepting is your person's decision. You record it only when they said which
variant they take.

```text
bungo accept --story <id> --variant <id> --relayed-from chat --verbatim "<their exact words>"
```

- `--variant` is the variant they named: its id (`v2`) or its number. If
  they did not say which, ask. Do not choose for them.
- `--verbatim` is what they said when they accepted it.
- bungo writes the accepted text to
  `story-roadmap/stories/<id>/accepted/copy.md` and records the acceptance.
  It publishes nothing: publishing is your person's to do.
- If the round was written from words nobody confirmed, the output starts
  with a note for your person. Read it to them.

It works at any round, and at the round cap it is one of the two things
your person can do (the other is to change the cap).

To reopen an accepted piece, your person says what should change, and you
relay it with `bungo feel`. See the procedure `feel`.
