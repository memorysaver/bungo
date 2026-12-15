## ADDED Requirements

### Requirement: Every rewrite alignment has a fluency section
Every rewrite alignment SHALL carry a `fluency` section (`fit` yes, partly or no; `notes`; `breaks`; `transitions`), checked after the facts and before continuity, camera and visuals. The reviewer reads the whole voiceover aloud in scene order and names, quoted exactly, fragment sentences, missing logic bridges, unclear pronouns or negations, tense or modality that overstates, verbs that exaggerate the sourced process and repetitions that do no work. Fluency is a review note: it never blocks the person, never stands in for acceptance and adds no threshold.

#### Scenario: fragment-narration-is-a-break
- **GIVEN** a script whose voiceover has fragment sentences
- **WHEN** the align step reviews it
- **THEN** the alignment's `fluency.breaks` quote them

#### Scenario: alignment-without-fluency-refused
- **GIVEN** an align run for which the host passes the scenes
- **WHEN** the alignment it hands in has no `fluency` section
- **THEN** the host rejects it, saying narration flow and transitions are checked every rewrite

### Requirement: One verdict per narration transition, coverage checked by the host
The fluency section SHALL hold one transition verdict per narration handover: opening into the first scene, each adjacent pair, and the last scene into the ending. The host SHALL know the scene ids from its own copy of the script and refuse an alignment that skips a transition. This holds whether or not a cinematographer is configured.

#### Scenario: skipped-transition-refused
- **GIVEN** a script with scenes and an alignment whose `fluency.transitions` lack the verdict for the last scene into the ending
- **WHEN** the host validates the alignment
- **THEN** it is refused, naming the missing transition

### Requirement: The writer is asked for narration that flows aloud, and old records still read
The writer task SHALL ask for complete sentences or deliberate beats, bridges between scenes, no unclear negation and no present tense for what only could happen. The rewrite record SHALL carry the fluency section; records filed before it have none and read as before.

#### Scenario: old-record-reads
- **GIVEN** an alignment filed before the fluency section existed
- **WHEN** it is read
- **THEN** it reads as before, with no fluency section and no error
