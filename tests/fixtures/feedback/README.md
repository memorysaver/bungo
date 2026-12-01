# feedback fixtures

Used by `tests/host/feedback.test.ts` and `tests/core/feedback.test.ts`.

- `round1-reaction.txt` is what a person said, in chat, after reading the
  first real round of drafts: three variants for an explainer video titled
  「Claude Code vs 軟體工廠 !!?  AI 時代真的能用工廠的方式製造軟體嗎？」. Their pick
  had a main title close to v1, but not v1's subtitle. The text is theirs,
  lightly normalised, and is kept byte for byte: the tests record it both as
  typed at a terminal and as a replay (`bungo feel --replay`), and check that
  every entry an extractor proposes quotes a span of exactly these characters.
- `round1-extract.json` is what a well-behaved extractor hands in for it: the
  five fields, each entry with the span it comes from. The test fills in the
  reaction id.
- `testimony.md` is made-up source material with two camps speaking, so the
  check of rhetorical lines against real quotes has something to find, and
  something not to find.
