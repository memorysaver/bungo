# Skill and principles fixes from the first cinematographed episode (D-48, D-49)

## Problem

The first episode written under the cinematography layer (0.15.0)
surfaced four gaps, three of them recurring across earlier rewrites:

1. The align step handed in `continuity.breaks` as a list of objects
   instead of a list of strings. The host rejected the whole alignment
   ("continuity breaks must be a list of text") and a full align re-run
   was spent on a formatting slip.
2. The camera check found three breaks the cinematographer had no
   stated principle against: a shot that showed the focal event
   arriving while its scale cue still read near, contradicting the
   distance the episode is built on; a page staged as an interior,
   leaving the bible's continuous space; and light behaviour written
   on a surface facing away from the stated camera position.
3. On-screen text that nobody speaks and nobody flags screen-only has
   recurred in every rewrite. The check existed as one secondary line;
   it was not a named check at each layer.
4. An episode mentioning another episode's owned detail so the piece
   stands alone worded the mention in a form the material contradicts.
   Nothing stated how such a mention may be worded.

## Design

### D-48 — alignment lists are normalised, not discarded

Every list of text in `alignment.json` (`facts.kept`, `facts.missing`,
`facts.invented`, `visuals.mismatches`, `left_out`,
`continuity.breaks`, `camera.breaks`) has one contract: a list of
plain strings. The align task and the rewrite procedure now state the
exact types with an example.

The host also normalises the common wrong shape: an entry that is an
object carrying its text in a `text`, `note`, `detail`, `description`,
`message`, `break` or `finding` field is read for that text
(`textListOf` in `src/core/rewrite.ts`), in validation, in the
continuity and camera readers, and in the record's visual mismatches.
Shapes with no text to read — a bare string, numbers, objects with no
text field — stay shape problems and are still rejected. Normalisation
never invents text; it only reads what the reviewer wrote.

### D-49 — the missing principles are stated where each role reads them

- **Scale honesty, continuous-space staging, camera geometry** join
  the cinematographer task and the rewrite procedure, and the align
  task checks all three by name. A shot must not visually contradict
  the scale the episode is built on; if a move cannot cover the scale,
  the shot ends before the event and a later shot owns it. Pages,
  graphics and diagrams are staged inside the continuous space unless
  the bible allows leaving it. Every surface called visible must face
  the stated camera position before light behaviour is written on it.
- **Screen-only flagging** is a named check at every layer: the writer
  flags unspoken on-screen text by ending it with ` (screen-only)`,
  the cinematographer names any unflagged unspoken text in its notes
  (it may not change the copy), and the reviewer names each one as a
  mismatch, every time, scene by scene. The flag is a text convention,
  not a schema field: the simpler shape, since `on_screen` is already
  text the production step reads. The alternative — an
  `on_screen_only` boolean per scene — was not taken; it changes the
  script schema and every reader of it for a distinction the text
  already carries.
- **Owned-detail mentions**: an episode may mention another episode's
  detail so the piece stands alone, accurately and minimally, never in
  a form the material contradicts and never expanded into the owning
  episode's explanation. The writer task, the align task, and the
  rewrite and series procedures state the rule where continuity is
  written and checked. An accurate minimal mention is not a break; a
  misstated one is, quoted exactly.

No schema changes, no new commands, no new settings: this is a patch
release (0.15.1).
