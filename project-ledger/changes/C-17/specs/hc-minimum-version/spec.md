## ADDED Requirements

### Requirement: An hc older than 0.1.23 is warned about, not refused
`MIN_HC_VERSION` SHALL be `0.1.23`, compared as `major.minor.patch` numbers, with a leading `v` allowed and a suffix ignored. At launch, after `hello`, a core older than the minimum SHALL NOT be refused: the run starts, `run.hc` keeps the version `hello` reported, and the run's `warnings` gain one line that names both versions and says to run `hc update` and check `hc --version`. `draft` SHALL print it once per step; `run` and `setup assist` print it with their result. A version that cannot be read SHALL never block and SHALL give no warning. Commands that only preview SHALL still not contact hc, and a core without a method bungo needs is still refused with `hc_capability`.

#### Scenario: older-core-warned
- **GIVEN** an hc whose `hello` reports `0.1.21`
- **WHEN** `bungo draft` runs a round
- **THEN** the run starts, `run.hc` records `0.1.21`, the run's `warnings` name `0.1.21` and `0.1.23` and say to run `hc update`, and each step prints the warning

#### Scenario: numeric-compare
- **GIVEN** the versions `0.1.9` and `0.1.23-rc.1`
- **WHEN** they are compared with `MIN_HC_VERSION`
- **THEN** `0.1.9` is older, and `0.1.23-rc.1` counts as `0.1.23`

#### Scenario: unreadable-version-never-blocks
- **GIVEN** an hc whose `hello` reports a version bungo cannot read
- **WHEN** a run starts
- **THEN** it is not refused, no warning is given, and the version is recorded as hc said it

### Requirement: A start hc reported as failed is looked up before anything else
When `terminal.run` answers with an hc error, the host SHALL list the attempt's terminals by its `bungo_attempt` label (`terminal.list` with `all: true`) before it fails the run or starts anything again. A terminal found SHALL be taken as this run's, and nothing is started again; none found SHALL fail the run with a note that hc listed none; a list that fails too SHALL leave the run `delivery_uncertain`. `terminal.run` SHALL never be repeated.

#### Scenario: refused-start-found-by-label
- **GIVEN** `terminal.run` answers with an error although the terminal started
- **WHEN** the host lists terminals by the attempt's label and finds it
- **THEN** the run goes on with that terminal and nothing is started again

#### Scenario: list-fails-too
- **GIVEN** `terminal.run` answers with an error and `terminal.list` fails as well
- **WHEN** the host reconciles the start
- **THEN** the run is left `delivery_uncertain`

### Requirement: unavailable is retried for calls safe to repeat
`terminal.get`, `terminal.read`, `terminal.list` and `terminal.kill` of a terminal the host started SHALL be tried again when hc answers `unavailable`, up to three more times, one poll apart (`hc.poll_seconds`). After that the error SHALL stand as before: a `get` that still fails ends `draft` with `hc_lost` and the run left in place; a kill that still fails is ignored.

#### Scenario: get-recovers-after-unavailable
- **GIVEN** hc answers `terminal.get` with `unavailable` once and then succeeds
- **WHEN** `bungo draft` polls the terminal
- **THEN** the call is tried again after one poll and the round goes on

#### Scenario: get-still-unavailable
- **GIVEN** hc answers `terminal.get` with `unavailable` on every try
- **WHEN** the retries are used up
- **THEN** `draft` ends with `hc_lost` and the run is left in place

### Requirement: The claude adapter ends its flags before the first message
The claude adapter SHALL put `--` before the first message, so the prompt is never read as the value of a flag that takes several values.

#### Scenario: claude-argv-separator
- **GIVEN** a route of kind `claude`
- **WHEN** bungo builds the argv for an agent on that route
- **THEN** `--` comes directly before the first message
