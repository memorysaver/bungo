---
name: bungo-json
description: What bungo prints with --json, command by command.
---

# --json

Every command takes `--json` and then prints one JSON document on stdout:
`{"ok": true|false, "exit": <code>, ...}`. On an error it carries
`"error": {"code", "message", "details"}`. Progress stays on stderr.

| Command                 | Keys worth reading                                                                                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `next`                  | `draft.next` (`draft`, `feel`, `cap`, `accepted`), `draft.command`, `draft.rounds`, `draft.left_out`, `draft.previous_left_out`, `modules`, `warnings`                      |
| `status`                | the runs bungo knows about, with their state                                                                                                                                |
| `story show`            | `topic`, `genre`, `modules`, `material`, `removed_material`, `draft` (with `left_out`, `previous_left_out`)                                                                 |
| `story remove-material` | `removed`, `already_removed`, `cited_by`, `record`, `revision`, `material` (what is left)                                                                                   |
| `draft`                 | `round`, `variants` (id, approach, full text), `review`, `reader`, `material_check`, `gaps`, `left_out`, `fill`, `reader_value`, `rejected_terms`, `rhetoric_check`, `next` |
| `draft --dry-run`       | `assembly` (routes, modules, caps, steps), `packet` and `prompt` of the first step, `fill` (how the fetching agent would be started)                                        |
| `round`                 | the same as `draft`, for a round that is already written                                                                                                                    |
| `feel`                  | `reaction`, `proposal` (the entries to read back, in order), `feedback`, `draft.next`                                                                                       |
| `accept`                | `acceptance`, `output` (where the accepted text is)                                                                                                                         |
| `goal`                  | `goal`                                                                                                                                                                      |

In `draft` and `round`:

- `reader`: the reader card. `material_check`: every claim with `status`
  `explained` (with `material` and `quote`) or `gap` (with `missing`, `get`).
  `gaps` is the gaps alone.
- `left_out`: the gaps the writer was told to leave out because nothing
  explains them, with `because` `fill_off` (nothing was fetched) or
  `not_filled` (a fetch ran and did not fill them). Null when none was left
  out. Tell your person: these are not in any variant. `next` and
  `story show` carry the same for the latest round under `draft.left_out`
  while that round waits for your person (or is at the cap, or accepted).
  Once they have reacted and a new round is next, `draft.left_out` is null
  and the old list is `draft.previous_left_out`, with
  `material_added_since`: history, given the material that round had. It
  is not an instruction: the next round's brief checks the material again,
  and its writer leaves out only what that brief still finds unexplained.
- `fill`: `state`, `attempts`, and `gaps`, each with `status` `filled` (and
  `passages`: `source.url`, `source.title`, `where`, `quote`,
  `source.retrieved_at`) or `unfilled` (and `why`, `note`), and what bungo
  `rejected`. Null when nothing was fetched.
- `review.directions`: the directions, in the order their numbers follow.

A source of a person's words is `{"kind": "human"}` when typed at a
terminal, `{"kind": "relayed", "said_at", "words_sha256"}` when you relayed
them, and `{"kind": "replay", ...}` for unconfirmed words read from a file.
The same source is on the project's default goal, the scoring standard, the
voice-log entries and the principles updates that `bungo setup` records.
For a goal, `words_sha256` is the digest of the answers that were given, as
a JSON list of `[key, words]` pairs.

`bungo setup choose`, `log`, `standard` and `principles` refused for want of
a terminal (`needs_person`) carry in `error.details` what the person decides
on: `pairs`, `entries`, `candidates` or `edits`, and `items`, each with its
`number` and its full `text` (a standard's items hold its `bars`, each with
its own `number` and `text`). A relayed pick names an item by that `text`.
`bungo feel` prints the extractor's entries the same way, in
`proposal.items`. A pick that names no item of the latest proposal, or two,
is refused (`pick_mismatch`, `pick_ambiguous`), and `error.details.items`
holds the items proposed now.

A record made from a relayed pick holds what was matched, as the person was
shown it: `picked: {"text", "matched_by": "content"}` on a voice-log entry
and on a confirmed principle edit, `picked` with `bars` on the scoring
standard, and `picked: [{"entry", "text", "matched_by"}]` on a feedback
record.
