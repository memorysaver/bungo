---
name: bungo-json
description: What bungo prints with --json, command by command.
---

# --json

Every command takes `--json` and then prints one JSON document on stdout:
`{"ok": true|false, "exit": <code>, ...}`. On an error it carries
`"error": {"code", "message", "details"}`. Progress stays on stderr.

| Command                  | Keys worth reading                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `next`                   | `draft.next` (`draft`, `feel`, `cap`, `accepted`), `draft.command`, `draft.rounds`, `draft.left_out`, `draft.previous_left_out`, `modules`, `warnings`                                                                                                                                                                                                                                                                                                       |
| `status`                 | the runs bungo knows about, with their state                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `story show`             | `topic`, `genre`, `modules`, `material`, `removed_material`, `draft` (with `left_out`, `previous_left_out`)                                                                                                                                                                                                                                                                                                                                                  |
| `story remove-material`  | `removed`, `already_removed`, `cited_by`, `record`, `revision`, `material` (what is left)                                                                                                                                                                                                                                                                                                                                                                    |
| `draft`                  | `round`, `variants` (id, approach, full text), `review`, `reader`, `material_check`, `gaps`, `left_out`, `fill`, `reader_value`, `rejected_terms`, `rhetoric_check`, `next`                                                                                                                                                                                                                                                                                  |
| `draft --dry-run`        | `assembly` (routes, modules, caps, steps), `packet` and `prompt` of the first step, `fill` (how the fetching agent would be started)                                                                                                                                                                                                                                                                                                                         |
| `rewrite`                | `rewrite` (the record), `script` (scenes, timing_seconds), `alignment`, `facts` (kept, missing, invented), `voice_markers_found`, `voice_markers_missing`, `voice_markers_unconfirmed`, `assembly`; with `--series`, `continuity` (fit, notes, breaks) and `continuity_breaks_host`; when the style configures a cinematographer, each scene carries `camera` and the record carries `cinematography` (pairing digest, routes, techniques, reference images) |
| `rewrite --dry-run`      | `assembly` (routes, modules, steps), `packet` and `prompt` of the first step                                                                                                                                                                                                                                                                                                                                                                                 |
| `series draft`           | `series` (the record), `bible` (logline, episodes, space, handoffs, facts), `review` (fit, notes, findings), `assembly`                                                                                                                                                                                                                                                                                                                                      |
| `series draft --dry-run` | `assembly` (routes, modules, steps), `packet` and `prompt` of the first step                                                                                                                                                                                                                                                                                                                                                                                 |
| `series feel`            | `reaction`, `voice_log_entry`, `revision`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `series accept`          | `series` (the id), `digest`, `revision`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `series show`            | `series` (each bible with its episodes and their rewrites, each with `bible_digest` and `stale`)                                                                                                                                                                                                                                                                                                                                                             |
| `round`                  | the same as `draft`, for a round that is already written                                                                                                                                                                                                                                                                                                                                                                                                     |
| `feel`                   | `reaction`, `proposal` (the entries to read back, in order), `feedback`, `draft.next`; with a reframer of its own, `reframe` (`proposal`, or the record) and `reframe_problem`                                                                                                                                                                                                                                                                               |
| `reframe`                | `from`, `words_sha256`, `route_key`, `proposal` (`kind` `terms` with `items`, or `none` with `reason`), `reframe` (the record, once decided)                                                                                                                                                                                                                                                                                                                 |
| `reframe terms`          | `categories`, `terms` (each `id`, `category`, `zh`, `en`, `meaning`, `meaning_en`, `hints`)                                                                                                                                                                                                                                                                                                                                                                  |
| `accept`                 | `acceptance`, `output` (where the accepted text is)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `goal`                   | `goal` (with `effects`), `suggestion` when the goal names an effect                                                                                                                                                                                                                                                                                                                                                                                          |
| `technique list`         | `effects` (each `name` and its `techniques`), `techniques` (each `skill`, `title`, `effects`, `fits`, `not_for`, `evidence`, `source`, `problem`)                                                                                                                                                                                                                                                                                                            |
| `technique suggest`      | `effects`, `suggestion` (`offered`, `withheld`, `ordered_by`), `choice` (the latest pick, or null)                                                                                                                                                                                                                                                                                                                                                           |
| `technique pick`         | `choice` (`offered`, `picked`, `set_aside`, `words`, `source`), `revision`                                                                                                                                                                                                                                                                                                                                                                                   |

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
`proposal.items`, and `bungo reframe` its terms, in `proposal.items`
(each with `text`, `origin`, `quote`, `meaning`). A pick that names no item of the latest proposal, or two,
is refused (`pick_mismatch`, `pick_ambiguous`), and `error.details.items`
holds the items proposed now.

A record made from a relayed pick holds what was matched, as the person was
shown it: `picked: {"text", "matched_by": "content"}` on a voice-log entry
and on a confirmed principle edit, `picked` with `bars` on the scoring
standard, and `picked: [{"entry", "text", "matched_by"}]` on a feedback
record.

In `technique suggest` (and `goal` with an effect), each item of
`suggestion.offered` has `rank`, `skill`, `title`, `serves` (the effects
asked for that it helps), `fits`, `not_for`, `requires`, `evidence`,
`source`, `score` and `why_here` (why it stands where it stands), `history`
(`kept`, `accepted`, `dropped`, `set_aside`, and `said`: what the person said
in `feel` after a round that used it, never scored) and `conflicts` (each
with `kind` `stated` or `set-aside`, `where`, `quote`). `ordered_by` is
`layers` when no earlier decision of the person's changed the order.
`withheld` lists what is not offered, with `code` (`no_material`,
`unavailable`) and `why`. `bungo technique pick` refused for want of a
terminal (`needs_person`) carries the techniques in `error.details.items`,
each with its `number` and its `text` (the title). A relayed pick names a
technique by that `text`.
