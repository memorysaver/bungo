# Rewrite: base copy into another genre, aligned to a named voice (D-33, D-34, D-35)

## Problem

`bungo draft` writes copy variants and stops at `bungo accept`. Ho wants
bungo to write like a playwright too: from the base copy already accepted
(or a draft variant), rewrite it into a complete script in another genre —
a screenplay, a storyboard script, a narration script — and keep going until
the piece reads in a named person's voice.

His words, 2026-12-10: "我希望 bungo 也能像劇作家一樣寫完整的本"
and "bungo 應該是可做一種功能叫做改寫 從我們的這個基本文案 然後基於
需求 組合原則跟 skill 來改寫 所以改寫的文體是參數 但是也應該要做個
對齊步驟？"

## Correction to the first design (Ho, 2026-12-10)

The first draft of this design read "對齊" as aligning the script against
its visuals (shots, picture, timing). Ho corrected it: 對齊 means aligning
the rewrite to a specific person's writing style / voice — e.g. Shakespeare
(莎士比亞) or Kudo Kankuro (宮藤官九郎). The rewrite takes a named style
model / person as a parameter and the alignment step checks the output
actually matches that person's voice — not just the genre. Visual
consistency (script words vs visual directions) is secondary: it is one
check inside alignment, not what alignment is.

## Design

### The command

```
bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]
```

- `--style` is a word for the target genre /文體 (e.g. `screenplay`,
  `storyboard-script`, `narration-script`). It is a parameter, never a
  hard-coded list, and bungo never branches on it in code: it is a word
  told to the agents, the way a genre's kind is a word.
- `--align-to` is a word for the person whose voice the rewrite aligns to
  (e.g. `shakespeare`, `kudo-kankuro`). Optional. When given, voice
  alignment is the core of the alignment step; when absent, alignment
  checks genre/style fit, the goal, the fact gate and visual consistency.
- `--from` names the base variant (e.g. `v1` of a draft round). When
  omitted, the base is the accepted variant of the story's accepted round;
  when nothing is accepted, the latest round's `v1`. The base is the
  piece's own starting text (the `base-draft` kind, D-24): the writer
  starts from it and keeps what the person did not ask to change.
- `--dry-run` prints the assembly, the packet and the argv without
  contacting hc, like `bungo draft --dry-run`.

### How it is composed (D-33)

Rewrite is a loop of its own, built on the draft machinery, not a new
architecture:

- Steps, in order: `brief` → `rewrite` → `align`. The brief is the same
  reader card + material check a draft round starts with: it is what keeps
  the fact gate in force, and it is never a gate.
- `rewrite` is a writer step on the `script` stage; `align` is a reviewer
  step on the `script` stage, in a run of its own, never the writer's
  role. The writer never reviews their own rewrite (rule 3).
- Routes and skills are composed from the project's rules layers the way
  draft composes them (D-35): the `script.writer` / `script.reviewer`
  routes when a layer declares them; otherwise the story's `copy.writer` /
  `copy.reviewer` routes. That fallback is not a model pick — the routes
  still come from the project's layers, and bungo still picks no model.
  Principles and style skills are composed for the `script` stage the same
  way, plus the technique principles the person picked, plus the terms
  they confirmed with `bungo reframe`.
- The voice to align to is composed as a skill, the way persona is a
  skill (rule 17): when the project's layers declare a style skill for
  that person (a skill whose name names them), it is composed for the
  rewrite and align steps; when no such skill exists, the person is named
  as a word and the alignment step says plainly which voice claims it
  could not check against any composed skill — those stay unconfirmed,
  never silently passed.
- The ledger is the single source of state: one `rewrite` record per
  invocation, with the style, the align-to person, the base (draft +
  variant), the runs, the script and the alignment, recorded by the host
  only. The person's words are relayed verbatim wherever they enter
  (their reaction, their acceptance); the rewrite is final only when a
  person accepts it, at a terminal or relayed.
- No round cap, scoring standard or threshold is added: the rewrite loop
  has no cap of its own (one rewrite per invocation; the person asks
  again to rewrite again), and the alignment step judges from the
  principles, the goal and the voice skill, saying so when there is no
  standard — the same rule as draft. The `rewrite` module is listed in
  the settings reference so a project can name it in its layers, but the
  command itself is the opt-in: it runs when a person asks for a rewrite,
  and the module switch does not gate it.

### The alignment step (D-34, corrected)

`align` is a reviewer run of its own. It hands in `alignment.json`:

```json
{
  "voice": {
    "fit": "yes|partly|no",
    "notes": "<short>",
    "markers": [
      {
        "marker": "<diction, rhythm, sentence shape or device>",
        "found": "<exact span in the script, or null>",
        "note": "<short>"
      }
    ]
  },
  "goal": { "fit": "yes|partly|no", "notes": "<short>" },
  "facts": {
    "kept": ["<locked number or claim, as written in the script>"],
    "missing": ["<locked number or claim the script dropped>"],
    "invented": ["<claim the script states that the material does not source>"]
  },
  "visuals": {
    "mismatches": [
      "<a visual direction the words contradict, or an on-screen text nobody says or shows>"
    ]
  },
  "left_out": ["<gap the script left out, by claim id>"]
}
```

It checks, in this order:

1. **Voice (the core).** Does the script read in the named person's
   voice? The reviewer names concrete markers — diction, rhythm,
   sentence shape, devices — and quotes the exact span in the script
   each marker rests on. The host looks every quoted span up in its own
   copy of the script; a span it cannot find is reported as rejected
   (rule 16: a quote is checked, not believed). A marker with no
   composed voice skill behind it is reported as unconfirmed, not as a
   pass.
2. **Goal.** Is the content right for the goal the person set?
3. **Facts.** Every fact-locked number and claim the material explains
   must be kept, as written; a claim the material marks failed must not
   reappear; a claim the material does not source must be left out or
   listed as invented. Gaps are listed by claim id, never filled by the
   writer, the reviewer or the host.
4. **Visuals (secondary).** Each scene's visual direction must agree
   with its words: an on-screen text is either spoken or flagged
   screen-only; a visual direction must show a picture, not only a
   number caption. A mismatch is a note, not a refusal — the person
   reads the script either way.

### What it must not do

- No hard-coded style list, no hard-coded person list, no branching on
  a style's or a person's name in code.
- No invented visuals or facts: anything the material does not source is
  left out or flagged, as the draft loop already does with gaps.
- No default route, no fallback model, no bypass of the review: the
  alignment step is a separate run by the reviewer role, and a rewrite
  is final only when a person accepts it.

## BDD scenarios

- `bungo rewrite --style screenplay` on a story with an accepted variant
  rewrites from that variant, records the style word, and hands in a
  script with scenes, picture, voiceover, timing and on-screen text.
- `--align-to shakespeare` composes the voice skill when the project
  declares one, and the alignment record names concrete voice markers
  with spans the host found in the script.
- `--align-to <person>` with no voice skill for them records the voice
  markers as unconfirmed, never as passed.
- A rewrite that drops a fact-locked number (550 AU, 100 billion×,
  10 km, $2M study, string of pearls) lists it under
  `facts.missing`; one that restates a failed claim ($40B as approved,
  five pearls as fixed, Starship as part of NASA's plan) lists it under
  `facts.invented`.
- A rewrite whose visual direction contradicts its words lists the
  mismatch under `visuals.mismatches`.
- The writer of a rewrite never reviews it: the align run is the
  reviewer's role, in its own run, with the rewrite run as its review
  target.
- `--dry-run` prints the assembly, packet and argv and contacts nothing.

## Acceptance test (GlitchonautTV story 01)

Take story `01-solar-gravitational-lens` in `~/workspace/GlitchonautTV`
(accepted copy when available, otherwise the round-4/round-5 `v1`
variant) and rewrite it with `--style screenplay` into a full script —
scenes/shots, picture, voiceover, timing, on-screen text — in the Night
Atlas visual style. The rewrite must keep every fact-locked number from
`sources.md` (550 AU, 100 billion×, 10 km, $2M study, string of pearls)
and must NOT reintroduce the failed claims ($40B as approved, five
pearls as fixed, Starship as part of NASA's plan). No `--align-to` is
given for this test: the channel has no named person voice yet, so the
alignment step checks genre/style fit, the goal, the fact gate and
visual consistency, and says so.
