---
name: bungo-draft
description: Run one draft round with bungo, read it to your person, and know what each part of it means.
---

# Draft

```text
bungo draft --story <id> --dry-run
bungo draft --story <id>
```

It runs in the foreground, stopping after an enabled outline for the person's
approval before writing and review. Progress
is on stderr; the round is on stdout. Let it run: a round takes ten to
forty minutes, and longer with the fill step. The brief never waits for an answer.

## What runs

| Step      | What it does                                                                                   |
| --------- | ---------------------------------------------------------------------------------------------- |
| `brief`   | a reader card, and a check of what the material explains and what it only names (the gaps)     |
| `fill`    | only with the fill step on and a gap found: an agent fetches the original sources for the gaps |
| `recheck` | only when something was fetched: another agent says whether each gap is now explained          |
| `write`   | a writer writes two or three variants                                                          |
| `review`  | a reviewer that did not write them gives notes and three or four directions                    |

With the modules `research`, `outline` and `fact_check` on, their steps run
in the same round. The outline always holds the round before writing.

## Decide the outline

Show the complete held outline from `draft`, `next` or `status` to your person.
Use the exact run ID printed beside it. Ask whether to write from it or what
they want changed; never approve it yourself. Relay the person's exact words,
never a summary, a tidied version or your own wording:

```text
bungo approve --story <id> --gate draft-outline-approved --run <run-id> --relayed-from "<where>" --verbatim "<their exact approval>"
bungo approve --story <id> --gate draft-outline-approved --run <run-id> --revise --relayed-from "<where>" --verbatim "<their exact changes>"
bungo draft --story <id>
```

`--verbatim-file <path>` can replace `--verbatim`. A person at a terminal
can omit the relay flags and type their words and confirmation. Approval is
bound to this run and its checked bytes. Changed inputs or another outline
need another decision. This binding covers the whole round setup: the goal,
topic, material, modules and fill limits, standard, all step routes and skills,
reactions and feedback, technique picks, reframe terms and readings from
similar stories. Even a technique pick or reviewer route the outline does
not read requires a new outline and approval. Approval resumes writing and independent review;
`--revise` makes a new outline from their words and stops again. Neither is
acceptance of the final copy. Revision words are given explicitly to the
outline writer, with the previous checked outline when available; if its
bytes or state are gone, the prompt says so and still carries the words.
A decision on a newer outline ends the old revision request.
No project setting bypasses this stop.

While waiting, rerunning `draft` starts nothing. `next` and `status` print the
outline and both exact decision commands. `draft --dry-run --json` includes
`outline_stop`, including the held state when one exists.

## If it stops

Run the same command again. Finished steps are kept, a step still at work
is picked up, and nothing is started twice.

- exit 3, `waiting_for_outline` (the `state` in JSON): show the outline and
  record the person's decision as above. This is an intentional hold.
- exit 2, `outline_needs_run`: supply the current outline's `--run` ID.
- exit 4, `outline_changed`: the named outline is stale or wrong. Read the
  current outline; if inputs changed, run `draft` to make a new one.
- exit 3, `still_working`: an agent is still at work. Run it again to keep waiting.
- exit 1, `draft_step_rejected`: bungo rejected what an agent handed in; the
  reasons are listed, each with the limit and what was handed in. Run it
  again for another attempt of that step only: the next attempt is told
  these reasons, word for word. Every limit is already in each step's
  prompt; `bungo draft --story <id> --dry-run --json` shows the first
  step's prompt (`prompt`).
- exit 1, `agent_not_started`: an agent never got to work. Its screen is
  printed. Fix what it shows, then run it again.
- exit 1, `agent_trust_prompt`: an agent sat at a folder-trust or permission
  dialog that bungo has no safe answer for, or that stayed open after bungo
  answered it, so bungo ended it at once. bungo answers only the folder-trust
  dialog it knows for claude and agy, in the run dir it made, and only once
  the trust option is selected on screen. Tell your person which agent and
  which screen. Do not change the agent's own settings to get past it.
- exit 3, `waiting_for_reaction`: the last round has no reaction yet. Ask
  your person how it reads. See the procedure `feel`.
- exit 3, `round_cap_reached`: tell your person. They accept one, or they
  raise the cap.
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
3. **Material check.** What is explained, and the gaps that are left, each
   with why. Gaps are left out of the piece, and the round ends with a
   `LEFT OUT` block that says so: how many, which, and why nothing filled
   them. Say it to your person plainly: these are in no variant. They can
   attach material that explains one, switch the fill step on, or say the
   piece does not need it. Once they have reacted, that list is history:
   `next` says so and names the material attached since. Do not tell
   anyone to leave those gaps out of the next round; its own brief decides
   what is still a gap.
4. **The variants**, in full, each with its one line on what it tries. Do
   not shorten or rewrite them.
5. **The reviewer's notes**, and what it rejected: terms used and never
   explained, rhetorical lines with no real quote behind them.
6. **The directions** the next round could take, with their numbers.

Then ask: how does it read? Do not suggest an answer.

## What you do not do with a round

- Do not pick the variant, fix a line or merge two variants.
- Do not start the next round. `bungo draft` refuses until your person has
  said how this one reads.
- Do not treat the reviewer's notes as a verdict. Nothing passed or failed;
  your person decides by how it reads.
