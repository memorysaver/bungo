---
name: bungo-draft
description: Run one draft round with bungo, read it to your person, and know what each part of it means.
---

# Draft

```text
bungo draft --story <id> --dry-run
bungo draft --story <id>
```

It runs in the foreground until the round is written and reviewed. Progress
is on stderr; the round is on stdout. Let it run: a round takes ten to
forty minutes, and longer with the fill step. Nobody is asked anything.

## What runs

| Step      | What it does                                                                                   |
| --------- | ---------------------------------------------------------------------------------------------- |
| `brief`   | a reader card, and a check of what the material explains and what it only names (the gaps)     |
| `fill`    | only with the fill step on and a gap found: an agent fetches the original sources for the gaps |
| `recheck` | only when something was fetched: another agent says whether each gap is now explained          |
| `write`   | a writer writes two or three variants                                                          |
| `review`  | a reviewer that did not write them gives notes and three or four directions                    |

With the modules `research`, `outline` and `fact_check` on, their steps run
in the same round.

## If it stops

Run the same command again. Finished steps are kept, a step still at work
is picked up, and nothing is started twice.

- exit 3, `still_working`: an agent is still at work after the wait (30
  minutes unless set). Run it again to keep waiting, or wait longer with
  `--wait-timeout <seconds>`; a long fact check of several variants may
  need an hour. For every run of the story: `bungo story limits --story
  <id> --wait-timeout <seconds>`, with your person's words.
- exit 1, `draft_step_rejected`: bungo rejected what an agent handed in; the
  reasons are listed, each with the limit and what was handed in. Run it
  again for another attempt of that step only: the next attempt is told
  these reasons, word for word. Every limit is already in each step's
  prompt; `bungo draft --story <id> --dry-run --json` shows the first
  step's prompt (`prompt`).
- exit 1, `agent_not_started`: an agent never got to work, twice. bungo
  starts an agent that does not start once more by itself (a start timeout:
  nothing happened within the start timeout; a boot error: it failed while
  booting), and keeps both starts on the run. The message says what
  happened each time, how long was waited, what was on the screen and how
  to give it longer: `--start-timeout <seconds>` for this run, `bungo story
  limits --story <id> --start-timeout <seconds>` for the story (your
  person's decision), `"timeouts": {"start_seconds": <n>}` in a rules
  layer. A boot error is the agent's own: fix what its screen shows, then
  run it again. When the first terminal could not be ended, bungo does not
  start a second agent next to it: the message names the terminal; end it
  (`hc kill <terminal>`), then run the command again.
- exit 1, `agent_trust_prompt`: an agent sat at a folder-trust or permission
  dialog that bungo has no safe answer for, or that stayed open after bungo
  answered it, so bungo ended it at once. bungo answers only the folder-trust
  dialog it knows for claude and agy, in the run dir it made, and only once
  the trust option is selected on screen. Tell your person which agent and
  which screen. Do not change the agent's own settings to get past it.
- exit 3, `waiting_for_reaction`: the last round has no reaction yet. Ask
  your person how it reads. See the procedure `feel`.
- exit 3, `round_cap_reached`: tell your person. They accept one, or they
  raise the cap for this story: the message names the command, `bungo
  story limits --story <id> --max-rounds <n> --decided-by person
  --relayed-from chat --verbatim "<their words>"`. It writes the story's
  own rules layer and records who decided.
- exit 2: a setting is missing. The message says which. See the reference `settings`.

## Read the round to your person

`bungo round --story <id>` prints the latest round again at any time.
Show your person these parts, in this order, and say what each is:

1. **Reader card.** Who the piece is written for. An agent wrote it from
   their goal and the material; it is not their words. Ask whether that is
   the reader they mean.
2. **Fetched for the gaps** (when the fill step ran). For each gap: the
   source, its address, where in it, and the passage. bungo found each
   passage in the copy of the source the fetching agent saved; it did not
   open the source itself. Give your person the addresses.
3. **Material check.** What is explained, your person's own stance (kept
   as theirs: never a gap), and the gaps that are left, each with why. Gaps are left out of the piece, and the round ends with a
   `LEFT OUT` block that says so: how many, which, and why nothing filled
   them. Say it to your person plainly: these are in no variant. They can
   attach material that explains one, switch the fill step on, or say the
   piece does not need it. Once they have reacted, that list is history:
   `next` says so and names the material attached since. Do not tell
   anyone to leave those gaps out of the next round; its own brief decides
   what is still a gap.
4. **The variants**, in full, each with its one line on what it tries. Do
   not shorten or rewrite them.
5. **What the writer was not sure about**, when it named anything. Read the
   questions out as they are. Nothing waits for an answer; when your person
   answers one, it is part of how the round reads: relay it with
   `bungo feel`.
6. **The reviewer's notes**, and what it rejected: terms used and never
   explained, rhetorical lines with no real quote behind them.
7. **The directions** the next round could take, with their numbers. One of
   them may be about something every variant does and nobody asked for; the
   words that show it are printed under it. Say it plainly: this is the
   writer's habit, not your person's choice, and they may like it. That
   nobody asked for it is the reviewer's reading; bungo only looked the
   words up.

Then ask: how does it read? Do not suggest an answer.

What your person said about earlier rounds of this piece, and which variant
they took and passed over, is given to the next round's brief, writer and
reviewer, each with the text it was about. You do not repeat it for them, and
you do not add a reason your person did not give.

## What you do not do with a round

- Do not pick the variant, fix a line or merge two variants.
- Do not start the next round. `bungo draft` refuses until your person has
  said how this one reads.
- Do not treat the reviewer's notes as a verdict. Nothing passed or failed;
  your person decides by how it reads.
