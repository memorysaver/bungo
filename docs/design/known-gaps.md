# Known gaps from running drafts (D-60)

## Problem

Agents that ran 0.19.0 drafts for a channel hit four gaps:

1. **The person's own stance became a gap.** The brief's material check
   treated every stance as a claim that needs a passage saying how it
   works. A view the person gave in a direction, or a closing reflection
   they wrote themselves, has no such passage: it was marked a gap, and the
   writer's rule (explain it or leave it out) cut it from every variant.
   The goal already had this protection (D-8, the goal is never a claim);
   the person's own stance did not.
2. **Agents that do not start, and waits that are too short.** On a busy
   machine a coding agent sometimes sits on its boot screen past the 180
   second start check, or fails while booting (for example a workspace
   routing discovery that times out). One failed start stopped the whole
   round. The 30 minute wait for one step is too short for a fact check of
   three variants of about 1,700 words (about 55 minutes), and neither
   limit could be set for one story.
3. **No command for the round cap.** At `round_cap_reached` the only way to
   allow one more round for one story was to write
   `story-rules/layers/story/<id>.json` by hand, and nothing said who
   decided it.
4. **Staged outline packets.** The staged `outline` stage was given the
   topic and adopted research only: not the goal and not the material the
   story is written from (open PR #34, 0.11.0 era, not merged).

## Decision (D-60)

### 1. The person's own stance is theirs, never a gap

- A claim of the material check has a third status, `stance`: the person's
  own stance, view or opinion, stated in their own words. It names the
  file (`material`) and their words (`quote`), like an explained claim.
- The host keeps a stance only when the passage is the person's: found
  word for word (the same lookup as any cited passage) in material that
  is their own words. Their own words are material of the new kind
  `verbatim` (text they wrote, attached with `story add-material --kind
  verbatim`), a direction they gave (`bungo direction --decided-by
  person`), and a direction note attached as a file (`--kind direction`,
  which names no decider and reads as the person's note, D-58). A
  direction an agent decided is the agent's, not the person's.
- A stance cited from any other material becomes a gap
  (`not_own_words`); a stance whose words are not in the file is a gap
  like any passage the host cannot find.
- A stance is never fetched, never re-checked, never in `gaps` or
  `left_out`. The person sees it as "Your own stance, kept"; the writer is
  told to keep it as theirs, in their sense, and not to dress it up as a
  fact; the reviewer is told never to reject it for having no source; the
  fact checker, which is not handed the brief, is handed the person's
  stance from it (`draft.stances`) and told it is not a factual claim.
- Text attached before 0.20 under another kind (`notes`, say) is not
  silently kept under it: attaching the same bytes again as `verbatim` or
  `direction` is refused (`material_kind_differs`) with the commands that
  re-mark it (`story remove-material`, then `story add-material --kind
  verbatim`); the `not_own_words` reason names them too.
- Only a view is a stance. How something works, a number, an event and
  what someone else said or did still need a source, also when the person
  says them: each brief prompt, the writer's rule and the packets say so.
  The host cannot tell an opinion from a fact by reading it; it checks
  only where the words are. That is a limit, stated here and in the
  prompt.

### 2. A start that fails is tried once more; the limits can be set

- When an agent does not start, the host ends its terminal and starts it
  once more, in the same run dir, with the same packet: one run, two
  starts. A failed start is either a **start timeout** (nothing happened
  within the start timeout) or a **boot error** (the program ended, or hc
  lost the terminal, before the agent produced anything). A boot screen
  that changes is taken as a start; when that program then ends within
  the start timeout and its candidate dir is empty, it is a boot error
  too, seen while waiting, and is started once more the same way.
- It is started again only when nothing of the first start is left: hc
  ended its terminal (or no longer knows it) and its candidate dir is
  empty. A program that was seen to exit counts as gone, whatever hc
  answers to the kill. Otherwise the run fails at once
  (`start_not_retried`), naming the terminal that may still be running
  (`hc kill <terminal>`, `left_running`) or the files, so two agents never
  work in one run dir. A run that never started, also one seen to exit
  after its screen changed, spends no attempt of the fill module's cap. Each failed
  start is kept on the run (`start_failures`: when, which terminal,
  which kind, what was waited, the screen) and in its history; progress
  says that the start is tried again.
- A folder-trust or permission dialog is not tried again: it waits for a
  person and would come back.
- When the second start fails too, the step stops with
  `agent_not_started` and says, for each start, what happened (start
  timeout or boot error), how long was waited, the screen, and how to
  raise the limits.
- The limits are layered like `review_loop` (not in a genre). A rules layer may set
  `"timeouts": {"start_seconds": <n>, "wait_seconds": <n>}` (either or
  both, whole numbers of at least 1); for each key the latest layer that
  sets it wins (shared, brand, series, story). For one run, `bungo draft`
  and `bungo rewrite` take `--start-timeout <seconds>` and
  `--wait-timeout <seconds>`. The order is: the run's flag, the rules
  layers, `.bungo/config.json` (`hc.start_timeout_seconds`,
  `hc.wait_timeout_seconds`, machine-local, as before), then the built-in
  180 seconds to start and 30 minutes to wait. Work of no story (project
  setup) reads the shared layer; what a failed start or a run-out wait
  suggests is only what applies to that run.
- The defaults are not scaled with the length of the material or the
  number of variants. A number the project sets is predictable and is
  shown; a formula over lengths would be a hidden threshold, and still
  wrong for a slow machine. The draft, rewrite and series assemblies
  (also `--dry-run`) print the limits in force and where each comes from.
- A wait that runs out still leaves the agent working (as before); the
  message now names the limit and how to raise it.

### 3. `bungo story limits`

```text
bungo story limits --story <id> [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by person --relayed-from <where> --verbatim "<their words>"
bungo story limits --story <id> --max-rounds <n> --decided-by <agent name> --relayed-from <where> --verbatim "<the person's words that left it to the agent>"
bungo story limits --story <id> --max-rounds <n> --decided-by person   (the person, at a terminal)
```

- Writes `story-rules/layers/story/<id>.json`: creates it with its
  schema, layer and id when it is missing, sets `review_loop.max_rounds`
  and the `timeouts` keys given, and keeps every other key as it was. The
  result is checked as a layer before it is written; an existing layer
  that is not valid is refused and left alone.
- Records who decided, the way `bungo direction` does (D-58): the person
  (their words, typed or relayed with `--relayed-from` and `--verbatim`),
  or a named agent. An agent may set a story's limits only with the
  person's words that left it to the agent, relayed: the command writes
  the rules dir and spends rounds, and rule 10 keeps agents' own say-so
  out of it (owner question, see the record). A `limits` record on the
  story's ledger keeps what was set, what it was before, the layer's
  digest and the decider; `story show` lists it.
- What is written is read again after the person confirms, and the
  record goes on the ledger before the layer is written: a cap is never
  in force without the record of who set it.
- At least one limit is required (`limits_required`). Nothing is written
  when a value is not a whole number of at least 1.
- `round_cap_reached`, the last round's closing line and `bungo next`
  name the exact command with the next number.

### 4. Staged outline packets carry the goal and the material (PR #34)

The staged `outline` writer and reviewer are given the story's goal (the
copy goal, else the project's default goal) and the story's material,
each file with its kind and, for a direction, who decided it, the way a
draft round's packet lists them. An earlier draft (`prior-draft`) and a
base draft are not listed as material to start from: they get the
sections a draft round gives them, and the reviewer is told what the
writer was told rather than the writer's own instruction. The outline is not bound to them: an
outline adopted before keeps counting (the staleness binding of PR #34
is left out).

The person's words before any round (the need of PR #36) are met by
`bungo direction --decided-by person` since 0.19.0 (D-58). `bungo feel`
before any round says so: there is no round to react to yet, and it
names `bungo direction` for what the person said about the piece. PR #35
(hold `bungo draft` after the outline) is not ported: it would make a
module a precondition of the draft (AGENTS.md rule 3), and the staged
`outline-approved` gate already holds an outline for approval.

Nothing here adds a gate, a default route, a scoring bar or a way for an
agent to speak for the person. The round cap still has no built-in
number.

## Version

Released in 0.20.0 (minor: a new claim status, a material kind, a command,
a layer key and flags).
