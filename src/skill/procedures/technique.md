---
name: bungo-technique
description: Suggest technique principles for the effect your person wants a piece to have, show them with their reasons and conflicts, and record the ones your person picks.
---

# Technique principles

A technique principle is advice for one effect a piece should have, such as
a stranger clicking on it or a reader staying to the end. Your person names
the effect. bungo suggests the techniques that help it, says why each one
fits and where it conflicts with what your person said, and records the ones
your person picks. Your person owns the piece and the choice. A technique is
used in a round only after your person picks it.

## What you do without asking, and what needs your person

You can run these at any time. They read the record and change nothing:

- `bungo technique list [--story <id>] [--effect <name>]` lists the
  techniques the project offers and the effects they help.
- `bungo technique suggest --story <id> [--effect <name>]` ranks the
  techniques for one piece. Without `--effect` it uses the effects of the
  piece's goal.

These record your person's own words, so they need your person:

- `bungo goal --story <id> --relayed-from chat --effect <name>` records the
  effect they want. Use the effect name exactly as `list` shows it.
- `bungo technique pick` records which techniques they want to use.

## The flow

1. Your person says what the piece should do to people. Show them the
   effects that `bungo technique list` prints and ask which one they mean.
   Relay the name they choose with `bungo goal --effect`. Their other goal
   answers stay as they were.
2. `bungo goal` prints the suggestion at once. `bungo technique suggest`
   prints it again.
3. Read the suggestion to your person in the order it is printed. It starts
   with the recommendation. Then each technique has the effect it helps,
   when it fits, when it does not fit, what it needs from the material, the
   evidence and the source, its place in the order, and any conflict.
4. Ask which ones they want to use. Then relay their answer:

```text
bungo technique pick --story <id> --relayed-from chat --pick-text "<the title, as shown>" --verbatim "<their exact words>"
bungo technique pick --story <id> --relayed-from chat --pick-text "<title>" --skip-text "<title>" --verbatim "<their exact words>"
bungo technique pick --story <id> --relayed-from chat --pick-none --verbatim "<their exact words>"
```

- Name each technique by its title, word for word as it was shown. A title
  that matches no technique, or two, is refused and nothing is recorded.
- `--skip-text` records that your person set a technique aside. Use it only
  when they said so. What they did not mention is neither picked nor set
  aside.
- `--verbatim` holds your person's reply. Pass on exactly what they said, not
  a summary or your own wording.
- `--pick-none` clears an earlier pick. Later rounds then use no technique.

After a pick, run `bungo draft --story <id>`. The writer and the reviewer of
that round, and of later rounds, are given the picked techniques. Rounds that
were already written do not change.

## How the order is made

The order comes from your person's own decisions in earlier pieces of the
same brand. A technique they picked again after a round used it, or one whose
round they accepted, moves up. A technique they set aside moves down. When
there is no earlier decision, the order is the order the project's rules
layers list the techniques in, and the suggestion says so. Tell your person
that their picks and set-asides shape later suggestions.

What your person said in `bungo feel` after a round that used a technique is
printed next to it. It is not scored. bungo does not guess from their words
whether a technique worked; their pick, their set-aside and their acceptance
say that.

## Conflicts and withheld techniques

- A conflict means a technique works against something your person said: a
  phrase in their goal or in their confirmed feedback, or an earlier choice
  to set it aside. Read the conflict to them with the technique. The
  technique is still offered, and the other suggestions stay as they are.
  Your person decides.
- bungo finds a conflict only when the technique's own phrase is in your
  person's words. Read each "does not fit when" line against their goal too,
  and point out a conflict that bungo did not find.
- A technique that needs something from the material is withheld while the
  piece has no material. The suggestion says what it needs. Attaching the
  material (procedure `material`) brings it back.
- A technique that is not locked, or that changed since the lock, is
  withheld with the reason. The lock is your person's setting: tell them
  what the message says.

## When things are missing

- No effect on the goal: `suggest` exits 3 and lists the effects. Ask your
  person which one they want, or show them a preview with `--effect`.
- No technique offered: the project's rules layers offer none. Offering
  techniques is a project setting. Tell your person; see the reference
  `settings`.
- An effect name that is not listed is refused with the list. Use a listed
  name.
