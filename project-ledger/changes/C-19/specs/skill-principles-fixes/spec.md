## ADDED Requirements

### Requirement: Alignment lists are plain strings, and the common wrong shape is read for its text
Every list of text in `alignment.json` (`facts.kept`, `facts.missing`, `facts.invented`, `visuals.mismatches`, `left_out`, `continuity.breaks`, `camera.breaks`) SHALL be a list of plain strings, and the align task and the rewrite procedure SHALL state this with an example. The host SHALL also read a list entry that is an object carrying its text in a `text`, `note`, `detail`, `description`, `message`, `break` or `finding` field for that text, in validation, in the continuity and camera readers and in the record's visual mismatches, instead of rejecting the whole alignment. A list whose entries have no text to read SHALL stay a shape problem and be rejected; normalisation SHALL NOT invent text.

#### Scenario: object-breaks-normalised
- **GIVEN** an alignment whose `continuity.breaks` is a list of objects each carrying its text in a `text` field
- **WHEN** the host validates it and reads its continuity
- **THEN** the alignment is accepted and the breaks are read as the plain strings those fields hold

#### Scenario: mixed-list-normalised
- **GIVEN** an alignment whose `visuals.mismatches` mixes plain strings and objects carrying a `note` or `detail` field
- **WHEN** the host files the rewrite
- **THEN** the record's visual mismatches are the plain strings, in order

#### Scenario: no-text-shape-rejected
- **GIVEN** an alignment whose `camera.breaks` holds an object with none of the text fields, or a number
- **WHEN** the host validates it
- **THEN** the alignment is rejected with `camera breaks must be a list of text`

#### Scenario: align-task-states-plain-strings
- **GIVEN** a rewrite's align step
- **WHEN** its task is built
- **THEN** it names every list of the alignment as a list of plain strings, never a list of objects, with an example of each form

### Requirement: Scale honesty, continuous-space staging and camera geometry are stated and checked by name
The cinematographer task and the rewrite procedure SHALL state three principles, and the align task SHALL check each by name: scale honesty (a shot must not visually contradict the distance or scale the episode is built on; if a move cannot cover it, the shot ends before the event and a later shot owns it), continuous-space staging (pages, graphics and diagrams are staged inside the continuous space unless the bible allows leaving it), and camera geometry (every surface called visible must face the stated camera position before light behaviour is written on it).

#### Scenario: cinematographer-told-three-principles
- **GIVEN** a rewrite whose script type configures a cinematographer
- **WHEN** the cinematography step's task is built
- **THEN** it states scale honesty, continuous-space staging and camera geometry

#### Scenario: align-checks-three-principles
- **GIVEN** a cinematographed rewrite
- **WHEN** the align step's task is built
- **THEN** it checks scale honesty, staging inside the continuous space and camera geometry by name, each as a break when it fails

### Requirement: Screen-only flagging at every layer
On-screen text that is not spoken in its scene SHALL be flagged by ending it with ` (screen-only)`. The writer task SHALL tell the writer to flag it, the cinematographer task SHALL tell the cinematographer to name any unflagged unspoken text in its notes without changing the copy, and the align task SHALL tell the reviewer to name each unflagged one as a mismatch, every time, scene by scene. The flag SHALL be a text convention, not a schema field: the script schema SHALL NOT change.

#### Scenario: screen-only-at-each-layer
- **GIVEN** a cinematographed rewrite
- **WHEN** the tasks of the rewrite, cinematography and align steps are built
- **THEN** the writer's task says to end unspoken on-screen text with ` (screen-only)`, the cinematographer's says to name unflagged text in `notes.md`, and the reviewer's says to name each unflagged one as a mismatch

### Requirement: Owned-detail mentions are accurate and minimal
An episode MAY mention a detail the series bible gives to another episode so the piece stands alone, accurately and minimally, never in a form the material contradicts and never expanded into the owning episode's explanation. The writer task, the align task, and the rewrite and series procedures SHALL state this rule; the align task SHALL treat an accurate minimal mention as no break and a misstated one as a break, quoted exactly.

#### Scenario: owned-detail-mention-rule-stated
- **GIVEN** an episode rewrite bound to a series bible
- **WHEN** the rewrite and align tasks are built
- **THEN** the writer's task says to mention another episode's detail accurately and minimally and not explain it, and the align task says such a mention is no break when accurate and minimal and a break, quoted exactly, when worded in a form the material contradicts
