## ADDED Requirements

### Requirement: A technique principle is a locked principles skill a layer offers
A technique principle SHALL be a skill on the `principles` axis whose entry file has a `technique:` block in its front matter with `title`, `effects`, `fits`, `not_for`, `evidence` and `source`, and optionally `requires` and `clashes`; a rules layer offers it with `"techniques": [<skill id>, ...]`. Being offered SHALL compose nothing into any step. bungo SHALL hold no effect list, no default technique and no weight in its code. A technique that is not registered, is registered on another axis, has no readable block, is not locked or changed since the lock SHALL be listed with the reason and not offered; nothing is refused for it.

#### Scenario: offered-technique-composes-nothing
- **GIVEN** a story whose layers offer technique principles and no technique choice is recorded
- **WHEN** a draft round is written
- **THEN** no step's packet names a technique and nothing in any packet changes

#### Scenario: wrong-axis-technique-listed-not-offered
- **GIVEN** a layer offers a skill that is not registered in `skill-sources.json`, or is registered on an axis other than `principles`
- **WHEN** `bungo technique list` is run
- **THEN** the skill is shown as not offered now, with the reason, its effects are not offered, and the command does not fail for it

#### Scenario: unlocked-technique-withheld
- **GIVEN** an offered technique that is not in the skills lock or changed since it
- **WHEN** `bungo technique suggest` is run for one of its effects
- **THEN** it is withheld with the code `unavailable` and a reason that says to run `bungo lock`

### Requirement: The goal records the effects the person wants
`bungo goal --effect <name>` (repeatable) SHALL record the named effects on the goal (`effects`) and print the suggestion. Each name SHALL match an effect of an offered technique exactly once whitespace is trimmed; an unknown name SHALL be refused with `effect_unknown` (exit 2) before anything is recorded. Effects not given SHALL keep the story's earlier ones (`kept_effects_from`), and an effect alone MAY be relayed. At a terminal the effect is given on the person's own command line; no question is added to the goal's questions.

#### Scenario: unknown-effect-refused
- **GIVEN** a story whose offered techniques do not carry the effect `foo`
- **WHEN** `bungo goal --story <id> --effect foo` is run
- **THEN** it exits 2 with `effect_unknown`, lists the effects offered, and records nothing

#### Scenario: terminal-goal-without-effect-unchanged
- **GIVEN** a person at a terminal
- **WHEN** they run `bungo goal --story <id>` without `--effect`
- **THEN** they are asked the goal's questions as before, with no question about an effect

### Requirement: Suggestions are read-only and explain themselves
`bungo technique list [--story <id>] [--effect <name>]` and `bungo technique suggest --story <id> [--effect <name>]` SHALL read only. The suggestion SHALL start with a summary, say that nothing is applied until the person picks, and give for each technique its effect, when it fits and when it does not, what it needs from the material, its evidence and source, why it stands where it stands, and its conflicts. A conflict (a `clashes` phrase found in the person's goal answers or confirmed feedback, quoted, or their own earlier set-aside) SHALL be shown while the technique stays offered. A technique whose `requires` a story with no material cannot meet SHALL be withheld with `no_material`.

#### Scenario: suggest-without-effect
- **GIVEN** a story whose goal names no effect
- **WHEN** `bungo technique suggest --story <id>` is run without `--effect`
- **THEN** it exits 3 with `no_effect` and records nothing

#### Scenario: clash-shown-technique-still-offered
- **GIVEN** a technique whose `clashes` phrase appears in the person's goal answers
- **WHEN** `bungo technique suggest` is run for its effect
- **THEN** the conflict is shown with the person's words quoted where they were found, and the technique is still offered

#### Scenario: requires-material-withheld
- **GIVEN** a technique with `requires` and a story with no material
- **WHEN** `bungo technique suggest` is run for its effect
- **THEN** the technique is withheld with `no_material` and the reason

### Requirement: The person picks, and only the latest pick changes a round
`bungo technique pick --story <id> --pick-text "<title>"... [--skip-text "<title>"]...` or `--pick-none`, typed at a terminal or relayed with `--relayed-from` and `--verbatim` or `--verbatim-file`, SHALL record a `technique-choice` with the person's words and source; titles SHALL be matched as in D-14, and what is not named is not chosen. Only the story's latest choice SHALL change a round, and only its write and review steps, which are given the picked skills and a section on using them only where the material holds what they need; `--pick-none` clears it. The brief, fill and re-check steps SHALL never see a technique. The `draft` record and `draft`/`round` output carry `techniques`.

#### Scenario: picked-technique-reaches-write-and-review-only
- **GIVEN** the latest `technique-choice` of a story picks one technique
- **WHEN** the next draft round is written
- **THEN** the write and review steps are given the picked skill and the section on using it, the brief, fill and re-check steps are not, and the `draft` record carries `techniques`

#### Scenario: pick-none-clears
- **GIVEN** a story with an earlier technique choice that picked a technique
- **WHEN** `bungo technique pick --story <id> --pick-none` is recorded with the person's words
- **THEN** later rounds are given no technique

#### Scenario: pick-needs-a-matching-title
- **GIVEN** a relayed pick whose `--pick-text` matches no title the person was shown
- **WHEN** `bungo technique pick` is run
- **THEN** it is refused and nothing is recorded

### Requirement: The order comes from the person's own decisions in the same brand
The order of suggestions SHALL come from the person's own picks, set-asides and acceptances in stories of the same brand, deterministic, and each suggestion SHALL say why it stands where it stands. With no such decision the order SHALL be the order the layers list the techniques in, and the output SHALL say so. What the person said in `feel` after a round that used a technique SHALL be shown beside it and not scored.

#### Scenario: no-history-keeps-layer-order
- **GIVEN** no story of the brand has a technique choice, a round that used a technique or an acceptance of one
- **WHEN** `bungo technique suggest` is run
- **THEN** the techniques are in the order the layers list them and the output says no earlier decision of the person about them exists yet

#### Scenario: set-aside-moves-down
- **GIVEN** the person set aside a technique in an earlier story of the same brand and picked another
- **WHEN** `bungo technique suggest` is run for an effect both serve
- **THEN** the set-aside technique stands below the other, and the output says why each stands where it stands
