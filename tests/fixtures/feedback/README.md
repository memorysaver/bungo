# feedback fixtures

Used by `tests/host/feedback.test.ts`, `tests/core/feedback.test.ts` and
`tests/host/brief.test.ts`.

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
- `round2-reaction.txt` is what the same person said after the second real
  round, about the variant they liked best: first about its title, then
  about its description. Their words, byte for byte, one remark per line,
  with nothing added to say which part each is about. The second remark is
  why every round now starts with a brief (`project-designs/bungo-design.md`, D-8): the draft was
  sourced line by line and still told the reader nothing.
- `testimony.md` is made-up source material with two camps speaking, so the
  check of rhetorical lines against real quotes has something to find, and
  something not to find.
