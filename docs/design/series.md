# Series: one arc told across episodes, each written against a bible (D-38, D-39, D-40, D-41, D-42)

## Problem

`bungo rewrite` writes one piece. Ho's solar-lens Short started as one
piece and is now a series: four Shorts, one concept each, told in one
continuous space, each about a minute, each opening with why it was
impossible and then the trick that makes it possible:

1. the Sun as a telescope — why generations found it impossible;
2. how the sail gets there;
3. how the signal relays back;
4. the new technology that makes the whole thing real.

His words, 2026-12-11: "我想要把整個內容都串起來。我們的口白只有一分
鐘，但是影像應該可以呈現好一點。所以我在想是不是要重寫文案來拉長？
還是專注在某一個細節，每一個部分都一分鐘。" And: "我想這應該是很常
見的場景。會有一個大脈絡在逐漸發展文案的過程。bungo 應該要能夠支援
這些寫作場景" And: "如果可以我希望是這樣，我們基於 bungo 的架構來設計"
And: "先改 bungo 讓他可以支援" — change bungo first, then fill in the
content.

Without a layer above the single script, a series is four separate
rewrites that happen to share a topic. Nothing records the arc, nothing
says what each episode owns, and nothing checks that episode 2 starts
where episode 1 ended. The writer of each episode has to guess the arc,
and the reviewer has nothing to check continuity against. That is the
same gap the film and advertising process closes with a treatment: the
arc is settled first, then each piece is written against it.

## Design

### D-38 — a series bible is a first-class bungo object, same loop

```
bungo series draft --story <id>
bungo series feel --story <id> --series <series-id> [--relayed-from <where> --verbatim "<their words>"]
bungo series accept --story <id> --series <series-id>
bungo series show --story <id> [--series <series-id>]
```

- A series bible is a ledger record of type `series`, one per story:
  the story's arc, not a second story. The record holds the series
  logline, the episode breakdown (episode count; each episode's hook and
  the technical details it owns), the continuous-space setting, the
  cross-episode handoffs (what each episode ends on and the next one
  starts on), and the shared fact lock — by reference to the story's
  material, never a second copy of the facts.
- It is drafted, felt and accepted exactly like a draft round and like a
  rewrite: a writer step drafts it from the accepted copy and the
  person's words, a reviewer step in its own run checks it against the
  goal, the facts and the arc, and it is final only when a person
  accepts it. The person's words are relayed verbatim wherever they
  enter. The ledger is the single source of state; the host is the only
  writer of it.
- The bible's shape, as the agents are told it:

```json
{
  "schema": "bungo-series/v1",
  "goal_ref": "<the id of the goal the series is for>",
  "logline": "<the arc in one or two sentences>",
  "episodes": [
    {
      "n": 1,
      "hook": "<why it was impossible>",
      "owns": ["<the technical details this episode explains>"]
    }
  ],
  "space": "<the continuous space the episodes share, and how the camera moves through it>",
  "handoffs": ["<what episode 1 ends on and episode 2 starts on>", "..."],
  "facts": "<the shared fact lock, by reference to the story's material>"
}
```

- No fixed episode count, no fixed episode shape, no title or hook
  templates in code: the count and the hooks come from the person's
  words and the accepted copy, the way a draft's variants come from the
  goal. The bible never branches on a number in code.
- The word `series` for the bible does not rename the `series` layer
  kind in `src/core/compose.ts`: the layer kind composes rules, the
  bible is a ledger object, and the two live in different namespaces.
  The doc says so here so the next reader does not "fix" it.

### D-39 — an episode rewrite binds to the bible; continuity is a check

```
bungo rewrite --story <id> --style <word> --series <series-id> --episode <n> [--align-to <person>] [--from <variant>] [--dry-run]
```

- `--series` names the accepted bible the episode is written against;
  `--episode` names which episode of it. Both are required together:
  an episode without a bible is a plain rewrite, and a bible without an
  episode number names nothing to write.
- The writer receives the bible as an input, the way a rewrite receives
  its base: the bible text, the episode's hook and owned details, and
  the handoffs into and out of that episode. The writer writes only
  that episode's script — one minute, one concept — and starts it where
  the previous episode ended and ends it where the next one starts.
- The align step checks continuity the way it checks facts (D-34): it
  hands in `alignment.json` with one new section, `continuity`, and the
  host checks it against its own copies:

```json
{
  "continuity": {
    "fit": "<yes|partly|no>",
    "notes": "<short>",
    "breaks": [
      "<an opening that does not follow the previous episode's ending, an ending that does not hand off to the next, or a detail this episode explains that the bible gives to another>"
    ]
  }
}
```

- A continuity break is a review failure the same way a fact failure
  is: the align step lists it, the host reports it, and the person
  reads the script either way — the same rule as a rewrite, which is
  final only when a person says so. The align step still checks voice,
  goal, facts and visuals first, in the order D-34 gives them;
  continuity is checked after facts and before visuals, because a
  script that contradicts the arc is wrong before its pictures are.
- The previous episode's script, when one exists, is supplied to the
  align step as an input the way `--from-rewrite` supplies the previous
  script (D-37): read from the host's own evidence, never from a file
  handed in now. The first episode has no previous script; the align
  step says so and checks against the bible's handoffs alone.
- The writer never reviews its own episode: the align run is the
  reviewer's role, in its own run, with the episode's rewrite run as
  its review target — the same rule as rewrite (rule 3).
- `style` stays a free parameter word; a series is not a style, and
  bungo never branches on the word `series` in code.

### D-40 — bible versions lock the episodes; drift is reported, never fixed

- The bible has a version: its digest, recorded on the bible record
  when the person accepts it, the way the skills lock records digests.
  Every episode rewrite records the bible digest it was written against.
- When the bible is re-drafted and re-accepted, the digest changes.
  `bungo series show` lists every episode with the digest it was
  written against and marks the ones that no longer match as stale.
  The host never rewrites a stale episode on its own and never blocks a
  new rewrite on staleness: staleness is reported, and the person
  decides to rewrite. This reuses the existing lock pattern (record the
  digest, report the drift); no second version system is invented.
- A rewrite bound to a bible that is not accepted refuses, naming the
  command that accepts it — the same rule as a rewrite from a rewrite
  without a reaction (D-37): an episode written against an arc nobody
  settled would only guess at it.

### D-41 — the commands follow the existing naming

- `bungo series draft|feel|accept|show` take `--story <id>` and name
  the bible with `--series <id>` where one exists, the way `bungo feel
  --rewrite <id>` names a rewrite and `bungo rewrite --from-rewrite
  <id>` names its base.
- `bungo rewrite --series <id> --episode <n>` binds an episode; `--from`
  and `--from-rewrite` keep their existing meanings and stay refused
  together, and `--series` with `--from-rewrite` is refused too: an
  episode starts from the accepted base and the bible, not from another
  episode's script. Since 0.19.0 (D-58) the pair is accepted when the
  rewrite is already that episode and refused otherwise
  (`series_with_from_rewrite`).
- `bungo feel --story <id> --rewrite <rewrite-id>` keeps working for an
  episode rewrite: the reaction is about that episode's script, and the
  next rewrite of that episode answers it (D-36, D-37). A reaction to
  the bible is `bungo series feel`, never `bungo feel`: the draft loop
  and the rewrite loop are separate loops over the same story, and the
  bible is a third one.
- Help and the bundled skill change with the commands (rule 20):
  `bungo --help`, `bungo series --help`, `bungo rewrite --help`, the
  `series` procedure and the `rewrite` procedure.

### D-42 — the continuity rule the bible states

- Each episode opens with its impossibility and ends on its handoff:
  the bible states, per episode, what was impossible before and what
  the episode ends on for the next one to start from. The align step
  checks the episode's opening against its hook and the previous
  episode's ending, and its ending against the bible's handoff — and
  quotes the exact spans, the way voice markers quote spans (rule 16:
  a quote is checked, not believed). A handoff the host cannot find in
  the previous episode's script is reported as rejected.
- The continuous-space setting is a bible field, not a per-episode
  invention: an episode that moves the camera to a space the bible does
  not name lists it as a continuity break. The setting itself is words
  in the bible, never a coordinate system in code.

### What it must not do

- No hard-coded episode count, episode shape or handoff list; no
  branching on an episode number in code.
- No second copy of the facts: the bible's fact lock is a reference to
  the story's material, and the fact gate reads the same material the
  draft loop reads.
- No auto-rewrite of stale episodes, no blocking of a rewrite on
  staleness, no acceptance by a reviewer: the bible and every episode
  are final only when a person says so.
- No default route, no fallback model, no bypass of the review: the
  bible draft and every episode rewrite are reviewed by the reviewer
  role in their own runs.

## BDD scenarios

- `bungo series draft --story <id>` on a story with accepted copy
  drafts a bible with a logline, an episode breakdown, a space setting
  and handoffs, and records it on the ledger.
- `bungo series accept` on the bible, then `bungo rewrite --style
  screenplay --series <id> --episode 1` writes episode 1 against the
  bible and records the bible digest it used.
- A rewrite with `--series` but no `--episode`, or `--episode` but no
  `--series`, is refused before anything is read.
- A rewrite with `--series` naming a bible that is not accepted is
  refused, naming `bungo series accept`.
- An episode whose opening does not follow the previous episode's
  ending lists it under `continuity.breaks`; one whose ending does not
  hand off to the next lists that too.
- An episode that explains a detail the bible gives to another episode
  lists it under `continuity.breaks`.
- A bible re-accepted with a new digest marks episodes written against
  the old digest as stale in `bungo series show`; nothing is rewritten
  for them.
- `--series` with `--from-rewrite` together is refused before anything
  is read. Since 0.19.0 (D-58) it is accepted when the rewrite
  is already that episode and refused otherwise.
- The writer of an episode never reviews it: the align run is the
  reviewer's role, in its own run.

## Acceptance test (GlitchonautTV story 01)

Story `01-solar-gravitational-lens`, accepted round-5 v1, existing
rewrite r3 (10 scenes, 57s):

1. Draft the series bible for the story: logline "The Sun can work as
   a telescope, and NASA funded a study to use it to image alien
   worlds"; four episodes — (1) the Sun as a telescope, why
   generations found it impossible; (2) how the sail gets there; (3)
   how the signal relays back; (4) the new technology that makes the
   whole thing real — each opening with its impossibility, each ending
   on the handoff to the next; one continuous space, the Sun at one
   end and the 550 AU line running out from it; shared fact lock by
   reference to `sources.md`.
2. Accept the bible (Ho's words, relayed verbatim).
3. Rewrite episode 1 against it with `--style screenplay`: one minute,
   one concept, opening with why imaging an alien world was
   impossible for generations, ending on the handoff to the sail.
4. The continuity check must pass on the handoff and must list any
   detail episode 1 explains that the bible gives to episodes 2–4.
   Fact lock intact (550 AU, 10 km, $2M study, pearls; no $40B, no
   five pearls, Starship what-if only).
