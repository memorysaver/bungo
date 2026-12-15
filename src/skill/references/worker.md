---
name: bungo-worker
description: For an agent that bungo started inside a run. Not for the agent that drives bungo.
---

# Inside a run

You were started by bungo in a folder of your own, with a first message
that names `packet/prompt.md`. That file is your whole task and the only
authority for it: it says what to write, what the output looks like, which
skills to read and from which paths, and the rules that hold. Where
anything here differs from your packet, the packet is right.

What holds for every run:

- Read `packet/prompt.md` and do exactly what it says. Read the skills it
  lists from the paths it gives, and no others.
- Write only inside the output folder the packet names. No other files, no
  subfolders, no links.
- Write `result.json` last, exactly as the packet shows it. Never copy a run
  id, an attempt, a nonce, a digest, a goal id or a schema name into any
  file: the host knows which attempt this is and binds your files to it.
- Do not start other agents. Do not ask the person anything: record a
  question you could not settle where the packet says to.
- You cannot approve, adopt or publish anything, and you cannot record
  anything as the person's words. The host checks your files and decides.
- Do not run `bungo goal`, `bungo feel` or `bungo accept`. They refuse
  inside a run.

What each step of a draft round is for (the packet has the details):

- `brief`: the reader card and the material check. Write no copy, quote the
  material exactly, mark what it only names as a gap, look nothing up. The
  person's own stance in their own words is a `stance`, never a gap.
- `fill`: go to the original sources for the gaps you are given. Save the
  text of each source as you retrieved it, quote it exactly, give its
  address and where in it the words are. What you cannot retrieve is
  unfilled, with the reason. Never write a passage from memory.
- `recheck`: say for each gap whether what was fetched explains it, and
  quote the words.
- `write`: two or three variants. Explain a thing from what you were given
  or leave it out; never make an explanation up.
- `review`: notes, not a verdict. You did not write the drafts and you do
  not edit them.

bungo looks every quote up itself. A quote it cannot find is rejected.
