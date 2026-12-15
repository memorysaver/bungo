## ADDED Requirements

### Requirement: The process is derived from the ledger, deterministic and explained
`bungo workflow derive [--series <id>]` SHALL read the records of every non-cancelled story of the series (the series a story names; without `--series`, every story of the project) and write the stages they went through to `story-ledger/workflows/series/<id>.json` (`story-ledger/workflows/project.json` without `--series`), schema `bungo-workflow/v1`. A stage SHALL be one of bungo's own record kinds — `copy` (an acceptance of a variant or the person's own text by the person), `series-bible`, `rewrite:<style>` (a finished rewrite in that style), `cinematography`, `frame-sheet`, `rewrite-accepted`, `production-handoff`, `production-build` (a build in production mode; an exploration build is no stage), `production-release` — each listed with the stories it was seen in and, per story, the ledger record it was first seen at. Every stage seen in at least one story SHALL be in the process; there SHALL be no threshold. The same stories SHALL give the same stages in the same order; rewrite styles SHALL be ordered by how many stories had them first. A stage bungo observed SHALL never be refused for its name, whatever the style's length. A record that cannot be read SHALL be moved aside by `bungo workflow derive`, beside it, which SHALL say so and write a fresh record.

#### Scenario: derive-three-past-pieces
- **GIVEN** three stories of a series, each with accepted copy, a storyboard rewrite that filed a frame sheet, and a production handoff
- **WHEN** `bungo workflow derive --series <id>` runs
- **THEN** the series' workflow file lists copy, rewrite:storyboard, cinematography, frame-sheet and production-handoff, each seen in the three stories

### Requirement: The person edits the process in their own words, and edits survive every derive
`bungo workflow edit` SHALL take one change named by its flag (`--skip <stage>` with an optional `--story <id>`, `--restore <stage>`, or `--add <stage>` with `--after <stage>` or `--before <stage>`) and the person's exact words, typed at a terminal or relayed with `--relayed-from` and `--verbatim` or `--verbatim-file`, and SHALL keep the words unedited beside the change with their source. bungo SHALL NOT read a change out of the words. An edit without words SHALL be refused and record nothing, as SHALL an edit from a run's shell. A derive SHALL replace only what was derived and apply every edit again in the order it was made; an edit whose stage is not in the process SHALL be kept as dormant.

#### Scenario: skip-kept-across-derive
- **GIVEN** a workflow record and the person's relayed words asking to skip a stage for one piece
- **WHEN** `bungo workflow edit --skip <stage> --story <id>` records them and `bungo workflow derive` runs again
- **THEN** the edit is still on the record with the same words and change, and the skip still applies

#### Scenario: edit-without-words-refused
- **GIVEN** a workflow record and nobody at a terminal
- **WHEN** `bungo workflow edit --skip <stage>` runs without relayed words
- **THEN** it exits 3 with `needs_person` and records nothing

### Requirement: next recommends the next recorded stage and warns about a stage passed, without blocking
With a workflow record for the story's series (else the project), `bungo next` SHALL compare the piece's live chain with the process, starting from what the person accepted and did not reopen: the copy in force (the draft loop's acceptance) and the rewrite in force (the person's latest acceptance of a rewrite, unless a draft round, a reaction to the copy or a copy acceptance came after it); with neither, nothing. Then the rewrites of that copy (for the person's own text, only one written while the same text, by digest, was accepted), the rewrite in force and the rewrites it was written from, and for the current rewrite (the latest, or the one the person accepted or that was handed off, until another is accepted or handed off or a rewrite is written from it) its acceptance, its latest handoff, that handoff's latest production build and that build's release. Where its `recommended` would be null, `next` SHALL recommend, with the piece's own live ids: when the person reacted to the current rewrite and neither accepted it nor handed it off after, that rewrite again from its script (`--from-rewrite`); otherwise, of the stages after the one the piece is at that it has not reached and the person did not skip, the one most of the other pieces that reached the same stage went on to first, counted over every such stage, ties in process order, unless a stage the person added comes before it in process order: then the first such stage, whatever its count. A stage whose command names a rewrite (`rewrite-accepted`, `production-handoff`), a handoff (`production-build`) or a production build (`production-release`) that the piece's live chain does not have SHALL have no command: `next` SHALL NOT print or return a command with a placeholder id, `recommended` SHALL stay null, and `next.missing` SHALL name the record that is missing (`rewrite`, `production-handoff` or `production-build`, the earliest one) and the stages of its kind the person skipped, which the text SHALL say too. A cinematography or frame-sheet stage SHALL count, in its count, its styles, the votes and the style its command names, only the other pieces whose rewrite style (the `style` on its observed stage) the person did not skip for this piece; with no such piece left it SHALL count as skipped, and its command SHALL name only a style whose rewrite is not skipped. It SHALL warn for each stage earlier than the latest stage the piece reached that the piece lacks and the person did not skip, naming the stage and how many past pieces went through it; `copy` SHALL NOT be such a stage when the chain starts at a rewrite the person accepted without accepting the copy (D-58). Counts SHALL leave out the piece itself and SHALL rank, never filter. The text SHALL print `Run:` only where the workflow supplies `recommended`. A record that cannot be read SHALL be a warning in `next` that names `bungo workflow derive` once, with its scope, never a failure; a story that cannot be read SHALL make `stale` null in `next` and in `bungo workflow show`, and the text of both SHALL say that it is unknown. Without a record `next` SHALL recommend what it did before and only add a `workflow` key and, where it recommends nothing, a line naming `bungo workflow derive`. No command SHALL refuse anything because of the record; `bungo production handoff` SHALL still refuse a rewrite that is not on the story's ledger.

#### Scenario: next-after-accepted-variant
- **GIVEN** a workflow record whose past pieces went through rewrite:storyboard after copy
- **WHEN** `bungo next` runs for a fourth piece whose copy variant the person accepted
- **THEN** `recommended` is `bungo rewrite --story <id> --style storyboard`, not null

#### Scenario: warning-for-a-stage-passed
- **GIVEN** a fourth piece that reached the production handoff through a rewrite in another style
- **WHEN** `bungo next` runs for it
- **THEN** it warns that the piece went on past rewrite:storyboard without it, naming how many past pieces went through it, and blocks nothing

#### Scenario: skip-silences-the-warning
- **GIVEN** that warning
- **WHEN** the person's skip of rewrite:storyboard for that piece is recorded with their words
- **THEN** `bungo next` no longer warns about rewrite:storyboard and lists it as skipped by the person with their words

#### Scenario: handoff-requirement-unchanged
- **GIVEN** a story with no rewrite on its ledger
- **WHEN** `bungo production handoff` names a rewrite
- **THEN** it is refused with `unknown_rewrite` and records nothing

#### Scenario: copy-accepted-again
- **GIVEN** a piece whose earlier copy was rewritten and handed off, and whose copy the person accepted again from a later round
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the rewrite again, never the handoff of the earlier copy's rewrite, and warns about nothing

#### Scenario: reaction-to-the-current-rewrite
- **GIVEN** a piece whose current rewrite the person reacted to and did not accept
- **WHEN** `bungo next` runs for it
- **THEN** it recommends `bungo rewrite --story <id> --style <style> --from-rewrite <rewrite id>`, and after that rewrite is written, the handoff of the new one

#### Scenario: new-rewrite-after-a-build
- **GIVEN** a piece built from one rewrite's handoff, then a new rewrite accepted and handed off
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the build of the new handoff, never the release of the earlier build

#### Scenario: count-ranks-the-next-stage
- **GIVEN** three past pieces that went from copy to a storyboard rewrite, and one that had the only accepted series bible or a rewrite in a one-off style that sorts first
- **WHEN** `bungo next` runs for a fourth piece with accepted copy
- **THEN** it recommends the storyboard rewrite, and the series bible and the one-off style stay in the process with their count of 1

#### Scenario: run-only-when-the-workflow-recommends
- **GIVEN** a piece for which `next` recommends a command of its own
- **WHEN** `bungo next` prints its lines
- **THEN** the workflow line names the next stage and prints no `Run:` of its own

#### Scenario: derive-mends-an-unreadable-record
- **GIVEN** a workflow file that is not JSON or not a workflow record
- **WHEN** `bungo workflow derive` runs
- **THEN** it moves the file aside beside it, says so, and writes a fresh record; `bungo next` with such a file warns and recommends what it would without a record

#### Scenario: own-text-accepted-again
- **GIVEN** a piece whose own text was rewritten and handed off, and the person then accepted other text of their own
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the rewrite again, never the handoff of the earlier text's rewrite

#### Scenario: rewrite-accepted-without-copy
- **GIVEN** a piece whose copy was never accepted, with a rewrite the person accepted and handed off
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the build of that handoff

#### Scenario: reaction-then-handoff
- **GIVEN** a piece whose current rewrite the person reacted to, and that rewrite was then handed off
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the build, not the rewrite again

#### Scenario: added-stage-first
- **GIVEN** a stage the person added after copy that one past piece went through, while three went on to the storyboard rewrite
- **WHEN** `bungo next` runs for a piece with accepted copy
- **THEN** it recommends the stage the person added

#### Scenario: skipped-rewrite-skips-its-frame-sheet
- **GIVEN** a series whose frame sheet came only with the storyboard rewrite, and the person's skip of that rewrite for one piece
- **WHEN** `bungo next` runs for that piece with accepted copy
- **THEN** it recommends neither the storyboard rewrite nor its cinematography or frame sheet, and warns about none of them

#### Scenario: skipped-only-rewrite-no-command
- **GIVEN** a series whose past pieces went from copy through a storyboard rewrite to the production handoff, and the person's skip of that rewrite for a piece with accepted copy and no rewrite
- **WHEN** `bungo next` runs for that piece
- **THEN** the workflow's next stage is the handoff with no command, `recommended` is null, no `<rewrite id>` is printed, and `workflow.next.missing` names the rewrite and the skipped rewrite:storyboard; the same holds for an accepted rewrite and for a release whose production build the person skipped

#### Scenario: accepted-rewrite-no-copy-warning
- **GIVEN** a piece whose copy was never accepted, with a rewrite the person accepted and handed off
- **WHEN** `bungo next` runs for it
- **THEN** it warns about nothing, and `copy` is not in `passed_without`

#### Scenario: skipped-style-not-counted
- **GIVEN** three past pieces with a storyboard rewrite and a frame sheet, two with a plain voiceover rewrite and one with an animatic rewrite that ran a cinematographer, and the person's skip of the storyboard rewrite for a fourth piece with accepted copy
- **WHEN** `bungo next` runs for it
- **THEN** it recommends the voiceover rewrite, and the cinematography stage counts only the animatic piece

#### Scenario: show-stale-unknown
- **GIVEN** a workflow record and a story of the project that cannot be read
- **WHEN** `bungo workflow show` runs
- **THEN** it exits 0 and its text says that whether other pieces' records changed since the derive is unknown
