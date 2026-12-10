# Configurable agent permission mode (D-28)

## Problem

bungo adapters hard-coded unattended flags. Claude `--dangerously-skip-permissions`
is refused as root and shows a first-run Bypass Permissions warning as a
non-root user that bungo cannot answer, so `bungo draft` timed out after 180s
at the brief step (2026-12-10, GlitchonautTV solar-lens story).

## Design

- Route entries in rules layers may name optional `permission_mode`:
  `auto` | `acceptEdits` | `bypassPermissions`.
- Omitted -> `auto`. Auto is the documented safe default; bypass is explicit
  only, never invented by bungo.
- Invalid value -> config error, never a silent substitution.
- Mapping (from each CLI's own `--help`):
  - claude: auto `--permission-mode auto`; acceptEdits
    `--permission-mode acceptEdits`; bypassPermissions
    `--dangerously-skip-permissions`.
  - codex: auto/acceptEdits `-s workspace-write -a never`;
    bypassPermissions `--dangerously-bypass-approvals-and-sandbox`
    (when no sandbox is asked for).
  - agy: auto `--mode auto`; acceptEdits `--mode accept-edits`;
    bypassPermissions `--dangerously-skip-permissions`.
- Plumbing: `RouteSpec.permission_mode?` -> `Composition.route` ->
  `AgentLaunch.permissionMode` (resolved, default auto) -> adapter argv.
  `bungo draft --dry-run` prints the mode in the route text.
- Version: 0.11.0 (minor: new configurable behaviour, default changes the
  argv for existing projects from bypass to auto; explicit
  `bypassPermissions` restores the old argv).

## BDD scenarios

- A route with no `permission_mode` drafts with claude argv containing
  `--permission-mode auto` and no `--dangerously-skip-permissions`.
- A route with `permission_mode: bypassPermissions` drafts with the old
  claude argv containing `--dangerously-skip-permissions`.
- A route with `permission_mode: bogus` is refused with a config error
  before any agent starts.
- Codex auto drafts with `-s workspace-write -a never`; agy auto drafts
  with `--mode auto`.
