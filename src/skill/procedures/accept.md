---
name: bungo-accept
description: Record that your person takes the piece as final - a variant of a round, their own text, or a rewrite.
---

# Accept

Accepting is your person's decision. You record it only when they said what
they take. It is one of three, each named by its own flag, one at a time:

```text
bungo accept --story <id> --variant <id> --relayed-from chat --verbatim "<their exact words>"
bungo accept --story <id> --text-file <path> --relayed-from chat --verbatim "<their exact words>"
bungo accept --story <id> --rewrite <rewrite id> --relayed-from chat --verbatim "<their exact words>"
```

- `--variant` is the variant they named: its id (`v2`) or its number. If
  they did not say which, ask. Do not choose for them.
- `--text-file` is for text your person wrote or settled themself: one
  variant's middle with another's opening, a closing line of their own.
  Save it in a file exactly as they settled it, nothing added or tidied,
  and name the file. bungo records it as their own text, not as a
  variant, with its digest, and keeps a copy; a later `bungo rewrite` or
  `bungo series draft` starts from that copy. When you put the file
  together from what they said ("round 6's narration with opening A"),
  show it to them in full and accept it only once they say it is theirs;
  those words go in `--verbatim`. Never change a word of it on your own.
  If your person then wants it changed, they say so with `bungo feel`:
  the next round is written from their text, which bungo hands to it. Text
  accepted before any round can be drafted from with `bungo draft`.
- `--rewrite` is for a script: the rewrite they take as the piece, by its
  id (`bungo rewrite` and `bungo feel --rewrite` print it). bungo reads the
  script from its own record and writes it to `accepted/copy.md` as text
  and to `accepted/script.json`. The draft loop does not move. To change
  an accepted rewrite, your person says how it reads (`bungo feel --story
  <id> --rewrite <rewrite id>`) and you rewrite it again with
  `--from-rewrite`.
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

## Principles, from what they said

Once the acceptance is on record, `bungo accept` goes on by itself: an
agent reads what your person said about the piece, what they said on
accepting it included, and proposes edits to the principles; another agent
reviews them. That takes minutes, like a round, so give the command the
time or run it in the background. The acceptance stands whatever comes of
it. If the command is cut off or this part fails, do not accept again: run
`bungo setup converge`, which goes on where it stopped.

It needs no setup. The project's reviewer route proposes, unless
`setup.writer` names another, and a project with no principles file gets an
empty one, laid out and locked. The first line says which agent and model
proposed and which reviewed.

What it prints under "Principles, from what the person said" is one of:

- **Edits to keep or drop.** Show your person each one in full, with the
  words of theirs it rests on, and ask: keep it or not? Relay their answer
  with the command it prints (`bungo setup principles`, `--keep-text` for
  each they keep, `--no-entries` for none). What they keep is written and
  locked at once; what they drop is not put to them again unless they ask
  for it in their own words.
- **A conflict with a principle on record.** Show both passages and relay
  what they decide with `bungo setup decide`; then the edits are offered.
- **Something that is missing**: a lock that does not hold, or a route in a
  project whose shared layer routes no reviewer. It names everything at
  once. A route is your person's to pick. Then run `bungo setup converge`.
- **A proposal from before still waits.** Offer that one; no new one is
  made until it is answered.
- **Nothing to decide.** Say nothing of it.

`"compounding": {"propose_on_accept": false}` in a rules layer switches
this off; `bungo setup converge` remains. See the procedure `setup`.

## What comes next for the piece

Run `bungo next --story <id>`. Run its `recommended` if it is
not null: the next recorded stage, from the workflow of the series or the
project (see the procedure `workflow`). Otherwise there is nothing for
the piece.
