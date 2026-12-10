## ADDED Requirements

### Requirement: Agy runs non-interactively
The agy adapter SHALL start agy with `--print` instead of
`--prompt-interactive`. `--print` SHALL take the first message as its
value, with `--model <model>` before it.

#### Scenario: agy-argv-uses-print
- **GIVEN** a route names kind `agy`
- **WHEN** bungo starts an agent for that route
- **THEN** the argv contains `--print` followed by the first message, and contains no `--prompt-interactive`

#### Scenario: model-before-print
- **GIVEN** a route names kind `agy` with a model
- **WHEN** bungo starts an agent for that route
- **THEN** `--model` and the model id appear before `--print` in the argv, so the prompt is the prompt and not the model flag

#### Scenario: print-run-allows-command
- **GIVEN** a route names kind `agy`
- **WHEN** bungo starts an agent for that route
- **THEN** the `--settings` it passes carry `permissions.allow` with `command(*)`, alongside `trustedWorkspaces` for the run dir, for that session only

#### Scenario: print-run-streams-events
- **GIVEN** a route names kind `agy`
- **WHEN** bungo starts an agent for that route
- **THEN** the agent runs with `--output-format stream-json`, so its steps stream while it works and the host can tell a working agent from a stuck one

#### Scenario: live-write-step-completes
- **GIVEN** a draft round whose write step uses agy, run as the `muse` user
- **WHEN** the write step runs
- **THEN** it completes non-interactively and writes its result file, with no onboarding picker shown
