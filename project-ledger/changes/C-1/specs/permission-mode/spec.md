## ADDED Requirements

### Requirement: Configurable permission mode
A route in a rules layer MAY name an optional `permission_mode` of `auto`, `acceptEdits` or `bypassPermissions`. When a route names none, the mode SHALL be `auto`. The mode SHALL never silently turn on bypass: `bypassPermissions` is used only when a route names it explicitly.

#### Scenario: default-is-auto
- **GIVEN** a route names no `permission_mode`
- **WHEN** bungo starts an agent for that route
- **THEN** the agent is started with the auto mode flags of its CLI, and no dangerously flag is passed

#### Scenario: explicit-bypass-restores-old-argv
- **GIVEN** a route names `permission_mode` `bypassPermissions`
- **WHEN** bungo starts an agent for that route
- **THEN** the agent is started with that CLI's bypass flag (`--dangerously-skip-permissions` for claude and agy, `--dangerously-bypass-approvals-and-sandbox` for codex when no sandbox is asked for)

#### Scenario: invalid-mode-refused
- **GIVEN** a route names a `permission_mode` other than `auto`, `acceptEdits` or `bypassPermissions`
- **WHEN** bungo loads the rules layer
- **THEN** bungo refuses with a config error before any agent starts, and substitutes no other mode

#### Scenario: dry-run-shows-the-mode
- **GIVEN** a project with routes that name no `permission_mode`
- **WHEN** `bungo draft --dry-run` is run
- **THEN** the route text names `auto` and the brief argv shows `--permission-mode auto` for claude
