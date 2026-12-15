# Fluency and transitions in alignment (D-57)

## Problem

A script can pass voice, goal, facts, continuity and camera and still
not flow as speech. The first real episode proved it: a fragment
negation whose target was unclear ("Not the Sun."), a lone adverb beat
("Yet."), and a sudden-resolution claim ("Suddenly, a pale dot
resolves") that contradicted the sourced pixel-by-pixel process. Each
scene read fine alone; read aloud in order, the listener had to invent
bridges the narration never gave. No alignment section owned that.

## Decision (D-57)

Every rewrite alignment gains a `fluency` section, checked after the
facts and before continuity, camera and visuals:

```json
"fluency": {
  "fit": "yes|partly|no",
  "notes": "<read aloud in order; does it flow?>",
  "breaks": ["<quoted exactly>"],
  "transitions": [{ "from": null, "to": "scene-1", "holds": "yes|no", "note": "<short>" }]
}
```

- Breaks name, quoted exactly: fragment sentences, missing logic
  bridges, unclear pronouns or negations, tense or modality that
  overstates what exists or will happen, verbs that exaggerate the
  sourced process, repetitions that do no work.
- One transition verdict per narration handover: opening into scene
  one, each adjacent pair, last scene into the ending. Holds only when
  a listener hearing it once can carry subject, place, time and logic
  across without inventing a bridge. A `no` is also a break, quoted.
- The host knows the scene ids from its own copy of the script and
  refuses an alignment that skips a transition — the same coverage
  check camera seam pairs get under a shot book (D-53). Narration
  transitions exist whether or not a cinematographer is configured,
  so fluency is not opt-in.
- The writer task asks for the same thing up front: complete sentences
  or deliberate beats, bridges between scenes, no unclear negation, no
  present tense for what only could happen.
- The rewrite record carries the section. Records filed before D-57
  have none and read as before; validation requires fluency only when
  the host passes the scenes, which is every real align run.

Fluency is a review note like every alignment section: it never blocks
the person, never stands in for acceptance, and adds no threshold.

## Version

Released in 0.18.0 (minor: new required alignment section).
