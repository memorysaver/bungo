# What the person said earlier, and what nobody asked for

Issue 84, step one. Decisions D-105 and D-106, change C-65, story S-35. Not
released.

## What was asked, and what was found

Issue 84 asks for less writing that reads like a machine's, by having the
writer log each choice nobody made for it. Before building that, the owner
asked for a look at what bungo already records, since the ledger is thorough
and `feel` already carries the person's words.

The records are complete. They were not read back:

- A round was given one reaction, the one it answers. What the person said
  about the round before that was on the ledger and reached nobody.
- With two reactions to one round, the first was lost the same way.
- A rewrite of the copy the person took was given none of what they had said
  about it, nor which variant they took over which.
- The writer has handed in `open_questions` since the first version of its
  output shape. They were kept in the evidence and never shown.

A log written by the writer would not have closed any of these. It is also a
report on oneself: it cannot list a habit the writer does not notice, and
nobody can check it.

## What changes

**Earlier words are read back (D-105).** The brief, the writer and the
reviewer of a round, and every step of a rewrite, get one more section and
one more input, `earlier-words`: every reaction and acceptance on the ledger
for this piece, oldest first, in the person's words, each with what it was
said about. The text they were reading is an input too (`earlier/round-1`,
`earlier/<rewrite id>`), or is named where the step has it already.

- The words the step answers stay in their own section, above, and outrank
  the rest. They are not said twice.
- It is history and is put that way (LL-7). A fault named in round one may be
  gone by round three. Each step is told what to do with it: the writer keeps
  what they liked and leaves out what they took out; the reviewer says where a
  variant loses something they liked; a rewrite does not take it as a reason
  to change the copy.
- Which variant they took says that they took it, not why. The prompt says
  not to make up a reason.
- Words a person said are not theirs are left out. A replay nobody confirmed
  is marked.
- Nothing new is stored, and nothing is read into the words.
- History never stops a step. When the host can no longer vouch for an old
  text, the words are given without it and the prompt says so.

**What every variant does and nobody asked for (D-106).** The variants of a
round are asked to differ. What they all do alike, with nothing asking for it,
is the writer's habit and nobody's choice. The reviewer, which wrote none of
them, may make one of its directions about such a habit and give the words of
each variant that show it (`in_every_variant`). The host looks the words up.
Found in every variant, they are printed under the direction. Not found, the
round says which are missing, and the direction stays an ordinary one: no
round is rejected for it, and none waits for it.

The person picks it as they pick any direction, or says they like it. There
is no list of phrases to avoid, and no score.

**Open questions are printed (D-106).** After the variants, before the
reviewer's notes, under a heading that says nothing waits for an answer. An
answer is part of how the round reads and goes through `feel`.

## What this costs

- The prompts of later rounds and of rewrites are longer, by the words said
  so far and the texts they were about.
- A rewrite left unfinished before the upgrade runs its held steps once more
  when there are earlier words: their inputs changed.
- That nobody asked for a habit is the reviewer's reading. The host can check
  the words, not that. A reviewer on the same model as the writer may share
  the habit and not see it.

## What it does not do

- The series bible is drafted as before, without the earlier words. An
  episode's rewrite gets them.
- Nothing crosses from one piece to the next. That is the principles' work,
  and is step two of issue 84: giving the principles proposal what the person
  took and passed over, not only what they said. It is built only if a
  comparison on finished pieces shows that the proposal catches something the
  person otherwise had to say again.
- No log of the writer's own choices, no log for the rewrite or the video
  prompt, and no switch per project: there is nothing left to switch off.

## Scenarios

In change C-65 (`project-ledger/changes/C-65/specs/earlier-words/spec.md`):
third-round, two-reactions, first-round, reopened, lost-text,
rewrite-of-the-copy, rewrite-of-a-rewrite, habit-found, habit-not-found,
no-habit, open-questions.
