# Principles from an accepted piece, without being asked

Decisions D-107 and D-108, change C-66, story S-36. Not released.

## What was found

The owner saw that what they say in `feel` never turned into principles by
itself (2026-12-28). It was built that way: D-59 made the trigger a printed
offer. Run on a test project, it stopped in five places.

1. Nothing ran by itself. `feel` printed a command and told the agent to ask
   first; `next` always recommended the next round.
2. The printed command was refused in a new project, once for a missing route
   and, when that was mended, again for a missing principles file.
3. From the words to a principle in force took six commands and two waits for
   an agent. The last one, `bungo lock`, was easy to miss, and the next round
   was then refused.
4. Accepting said nothing about it, and what the person said on accepting
   was not among the words that count.
5. A rewrite could be written again and again with nothing recorded of what
   the person said about it, so their words were lost.

## What changes

**Accept goes on by itself (D-107).** The owner chose this moment over every
round: in the middle of a piece the next round often overturns a reaction.
After the acceptance is on record, `bungo accept` has an agent propose edits
from every word of the person's no update answered, has another review them,
and prints what is left to decide. What they said on accepting is among the
words (`person-acceptances`, ref `acceptance/<story>/<record>`). The task is
told that taking a piece is not a reason in itself.

**The acceptance never depends on it.** It is on the ledger first, and the
command says so before the wait. Whatever fails after that is told as such,
with `bungo setup converge` to go on, and the command still exits 0.

**`bungo setup converge` is the one command.** It does the same without an
acceptance, and goes on where an earlier one stopped: it waits for a run under
way, has a proposal reviewed, or makes a new one; at most one proposal and one
review each time. Every line that used to name an `assist` step for this names
it. The steps are still there for an agent that wants them one at a time.

**What is missing is said at once.** The routes, the principles file and the
lock are looked at together before any agent starts. A route is still never
guessed (rule 9), and `copy.writer` is still no setup writer (D-23); `bungo
init` now names `setup.writer` among its optional steps. In a project with no
skill on the principles axis, `setup converge` lays out an empty file,
registers it, adds it to the shared layer and locks it. `accept` does not: it
writes nothing into `story-rules/` that nobody asked for, and names the
command.

**A kept edit is locked by the host.** The person kept that very text, so
there is no other change to look at, provided the skill was as locked before.
Only that skill's entry changes. Otherwise bungo says so and leaves it to
`bungo lock`.

**Nobody is asked twice.**

- While a proposal waits for the person's answer, no new one is made.
- An edit they dropped is given to later proposals and reviews as dropped,
  with their reply. The host does not show the same edit again, unless it
  quotes, in `asked_again`, words of the person's that ask for it now, and
  those words are in what it rests on. The same thing in other words is the
  review's to catch.
- Words that a proposal read and found nothing in are not read again until
  the person says more, and `next` does not bring them up. An empty proposal
  is not sent to a reviewer.

**A conflict still goes first.** When an edit contradicts or changes a
principle on record, the person decides on that before the keep or drop, as
D-59 has it. It is the one case with a second question.

**A rewrite waits for the person's words (D-108).** Once a rewrite is on
record, the very same request is refused until something of the person's, or
new material, is on record since, as a round already is. The refusal gives the
commands to relay the words and answer them. `--fresh` writes it again
without. The check goes by the ledger, so it cannot know what was said and
never relayed; it only stops the next script from burying it.

A project switches the proposal off with `"compounding":
{"propose_on_accept": false}`. One that had switched the offer off
(`offer_on_iterate: false`) and says nothing of this has it off too.

## What this costs

- Two agent runs for each accepted piece with new words, and `accept` takes
  as long as they do.
- Words said on accepting in the past were never answered, so the first
  proposal after the upgrade is given all of them.
- `feel` still depends on the agent that relays. bungo refuses the next
  round, and now the next rewrite, without words; it cannot hear them.

## Not part of this

What the person took and passed over is not given to the proposal. That waits
for a comparison on finished pieces (issue 84, step two).

## Scenarios

In change C-66 (`project-ledger/changes/C-66/specs/converge-on-accept/spec.md`):
accept-proposes, accept-stands, one-command, missing-at-once,
first-principles-file, kept-and-locked, other-drift, waiting, dropped-once,
asked-again, nothing-found, switched-off, rewrite-unheard.
