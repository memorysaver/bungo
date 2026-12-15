## ADDED Requirements

### Requirement: The person's own stance is never a gap
The brief's material check SHALL have a third status, `stance`, for a view, opinion or reflection the person states in their own words, in a direction they gave (`bungo direction --decided-by person`) or in text of theirs attached with the material kind `verbatim`. The host SHALL look its quote up like any other, list it as theirs, and the writer SHALL keep it in every variant without a source; the reviewer and the fact check are told it is theirs. A fact, a number, an event or someone else's words SHALL still need a source, also when the person says it, and a stance cited from any other material, or from a direction an agent decided, SHALL be a gap (`why: not_own_words`).

#### Scenario: stance-from-verbatim-kept
- **GIVEN** material of kind `verbatim` holding the person's view
- **WHEN** the brief cites it as a stance
- **THEN** the claim's status is `stance` and it is not a gap

#### Scenario: stance-from-agent-direction-is-a-gap
- **GIVEN** a direction decided by an agent
- **WHEN** the brief cites it as a stance
- **THEN** the claim is a gap with `why: not_own_words`

#### Scenario: re-attach-under-another-kind-refused
- **GIVEN** material already attached as `verbatim` or `direction`
- **WHEN** the same bytes are attached under another kind
- **THEN** it is refused with `material_kind_differs`, naming the commands that re-mark it

### Requirement: An agent that does not start is started once more
When an agent shows no sign of work within the start timeout, or fails while booting, bungo SHALL end its terminal and start it once more, keeping both starts on the run (`start_failures`). It SHALL start it again only once the first terminal is ended (or gone) and its candidate dir is empty; otherwise the run fails at once (`start_not_retried`) naming the terminal to end. When the second start fails too, `agent_not_started` SHALL say what happened each time, how long was waited, what was on the screen and how to give it longer. A folder-trust or permission dialog SHALL never be retried.

#### Scenario: second-start
- **GIVEN** an agent whose first start times out and whose candidate dir is empty
- **WHEN** the host has ended its terminal
- **THEN** it is started once more and both starts are recorded on the run

#### Scenario: second-failure-explained
- **GIVEN** an agent whose second start fails too
- **WHEN** the run ends
- **THEN** `agent_not_started` says what happened each time and how to give it longer

### Requirement: Start and wait timeouts are layered and per run
A rules layer MAY set `"timeouts": {"start_seconds": <n>, "wait_seconds": <n>}`; for each, the latest layer wins, then `.bungo/config.json` (`hc.start_timeout_seconds`, `hc.wait_timeout_seconds`), then 180 seconds and 30 minutes. `bungo draft` and `bungo rewrite` SHALL take `--start-timeout <seconds>` and `--wait-timeout <seconds>` for one run. The assembly, also with `--dry-run`, SHALL print the timeouts in force and where each comes from, and the run records them (`limits`).

#### Scenario: layer-timeout-wins
- **GIVEN** a story layer with `timeouts.start_seconds`
- **WHEN** `bungo draft --dry-run` assembles the round
- **THEN** it prints that start timeout and names the layer it comes from

### Requirement: bungo story limits records who decided
`bungo story limits --story <id> [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by person|<agent name>` SHALL write the story's own rules layer, `story-rules/layers/story/<id>.json` (made when missing, every other key kept), and record a `limits` record with who decided and their words. An agent SHALL decide only with the person's relayed words that left it to the agent (`limits_need_delegation`). `round_cap_reached` and `next` SHALL name the exact command.

#### Scenario: person-sets-limits
- **GIVEN** the person's words relayed word for word
- **WHEN** `bungo story limits --max-rounds 3 --decided-by person` is run
- **THEN** the story layer holds `review_loop.max_rounds` 3, its other keys kept, and a `limits` record names the person

#### Scenario: agent-without-delegation-refused
- **GIVEN** no delegating words of the person
- **WHEN** an agent runs `bungo story limits --decided-by <agent name>`
- **THEN** it is refused with `limits_need_delegation` and nothing is written

### Requirement: Staged outline packets carry the story's goal and material
The staged outline writer and reviewer SHALL be given the copy goal (else the project's default goal) and every material file with its kind and who decided a direction; an earlier or base draft is listed in its own section, never as material to start from. `feel` before any round SHALL say there is no round yet and name `bungo direction`.

#### Scenario: outline-packet-has-goal-and-material
- **GIVEN** a story with a goal and attached material
- **WHEN** the staged outline step is dispatched
- **THEN** its packet carries the goal and each material file with its kind
