# A rejected rewrite, and running it again (D-103, D-104)

Status: accepted and implemented, not released. Decisions D-103 and D-104,
change C-64, stories S-33 and S-34; from issues 86 and 85, a day of rewrites
in the single-shot video prompt mode under 0.24.2.

## What was found

A rewrite is a brief, a script, a camera and a review (`align`). Four times
the host rejected the review, three of them for the same thing, and every
time the whole rewrite was made again: about fifteen minutes each.

| What happened                                                       | Why                                                                                                                                      |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| "no verdict for scene-6 -> ending", three times                     | The closing handover had to be `"to": null`. The shape showed the opening only, and the message called it "ending"                       |
| The message did not say what was wrong                              | `"to": "ending"`, no entry and an entry without `to` gave the same words                                                                 |
| "sound needs notes", "frames needs notes"                           | Two sections of a shot book, not asked for here, were checked because they were there. The task names them in its list of plain lists    |
| "steps that are already done are kept", and none was                | Every invocation minted a new rewrite id, and held steps are looked up by that id                                                        |
| The next reviewer made the same mistake                             | Earlier rejections are shown to a later attempt at the same step of the same rewrite. There never was one                                |
| The hint left out `--from-rewrite`, `--from`, `--series`            | It was put together from the style and the person alone                                                                                  |
| A step still at work after the wait cap was not waited for again    | The same id: the hint said it would be                                                                                                   |

One mended without the other keeps the loop: a review that resumes and is
told "-> ending" writes `"ending"` again, and a review that is told the right
thing still costs the whole rewrite when it slips.

## What is decided

**The reviewer is told every handover (D-103).** The host knows the scenes,
so it does not ask an agent to work the list out (LL-6). The output shape has
one line per transition of the script being reviewed, by its own ids, from
`"from": null` to `"to": null`, and under a shot book one per seam. The
opening and the ending are read from null, from the words the host itself
uses for them, or from a key left out, and are held as null; a scene that has
such a word as its id is that scene. Nothing is taken as a verdict that is
not one: every handover still needs its own `holds` and `note`.

**A verdict under another name is said to be one (D-103).** The message for
an entry that is there and names something else quotes what it names and says
what it must be. An entry that is not there keeps the message it had.

**What a style does not use is not checked (D-103).** `sound` and `frames`
are checked under a shot book, where they are required, and nowhere else. In
the video prompt mode a readable one is still kept and shown, as before.

**The same request goes on with the same rewrite (D-104).** A run carries
the digest of what was asked for: the style, the person to align to, the
base and its text, the reaction it answers, the episode and its bible. A
command whose digest is that of a rewrite with runs and no record takes that
rewrite's id. Everything else follows from the id, by rules that were there:
a held step is used again when its inputs have not changed, a run still at
work is picked up, and a rejected attempt's reasons reach the next one. Once
the rewrite is on record, the same command writes a new one, as before.

**What a step is given decides, not the request (D-104).** A changed topic,
material, skill or route is not another request: the rewrite keeps its id and
the steps that were given something else run again. So that this holds, a
step's digest now covers what its packet says of the rewrite. The brief of
two styles used to have one digest.

**`--fresh` starts another (D-104).** For a person who wants the script
written anew. It says which unfinished rewrite it leaves, what that one holds
and does not use any of it, and names a terminal of it that may still be
running. The latest one is what a later command goes on with.

**The bible draft is the same (D-104).** `bungo series draft` had the same
code and the same promise.

**A record is read by the runs it names (D-104).** A rewrite may now have a
rejected and a replaced run beside the ones it was filed from. The script, the
bible and the voice log's origin come from the runs in the record.

## What this costs

- Runs of an earlier bungo say nothing of their request, so a rewrite that
  was left unfinished before the upgrade starts anew once.
- A script the reviewer keeps failing on is kept too. The message names
  `--fresh` for that.
- Two commands for the same request at the same time now share one rewrite,
  as two `bungo draft` of one story do.
- `--fresh` does not end what the rewrite it leaves behind has running.

Out of scope: another attempt within one invocation, which would spend a
model call nobody asked for; a copy of rejected files in `.bungo/`. They stay
in the run's own folder, and the rejection now says where that is.

## Scenarios

In change C-64 (`project-ledger/changes/C-64/specs/rewrite-retries/spec.md`):
handovers-listed, ending-by-word, ending-under-another-name, unused-sections,
same-command-goes-on, step-inputs-decide, another-request, fresh,
whole-command, still-working, bible-goes-on, record-names-its-runs.
