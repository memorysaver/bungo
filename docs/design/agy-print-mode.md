# Agy runs non-interactively with --print (D-30)

## Problem

`bungo draft` round 2 failed at the write step (2026-12-10, GlitchonautTV
solar-lens story, writer agy gemini-4-neon-high). The agy adapter started
agy with `--prompt-interactive`, which on a first run shows an onboarding
picker (color scheme, then Terms of Service / data-collection consent) in
a terminal the owner cannot see or press on Muse's VM, so the run stalls.
The host only answers a folder-trust dialog, never an onboarding picker.

## Design

- The agy adapter starts agy with `--print` instead of
  `--prompt-interactive`: `agy --print` runs a single prompt
  non-interactively and prints the response, then exits (agy's own
  `--help`). Tested manually as the `muse` user on 2026-12-10:
  `agy --mode auto ... --model gemini-4-neon-high --print "Say hi"`
  returned "Hi" with no picker.
- Flag order matters: `--print` takes the prompt as its value, so the
  model flag must come before it and the prompt must be last. The adapter
  already puts `--model <model>` before the prompt flag, so only the flag
  name changes: `--print` followed by the first message.
- No consent is pre-accepted and no onboarding flag is set in agy's
  cache. `--print` is the fix, not bypassing consent.
- `--print` alone is not enough. It cannot prompt, so a tool that needs
  a permission is auto-denied and the run produces nothing ("jetski: no
  output produced"). Verified 2026-12-10 as the `muse` user on the real
  write packet: `--print` without an allow-rule failed at once, and with
  `permissions.allow: ["command(*)"]` in the per-session `--settings`
  the agent wrote `variants.json` and `result.json` and exited 0. The
  agent orients itself with a shell command first. The rule is the same
  grant `--mode auto` gives interactively, for this one run only, never
  saved; narrower per-command rules were not verified to lift the deny.
  Reads and writes in the run dir needed no further rule in that run.
- The host still collects the result the same way: the worker writes its
  result file in the candidate dir and the host checks that dir. `--print`
  changes how the agent runs, not what it is asked to write.
- The adapter's `unattendedFlag` stays `--mode`, and the folder-trust
  dialog declaration stays: if the folder is not trusted, the host may
  still answer that one dialog.
- Version: 0.11.1 (patch: the agy adapter works non-interactively as it
  was meant to; no new behaviour, no contract change).

## BDD scenarios

- An agy route drafts with argv containing `--print` followed by the
  first message, and no `--prompt-interactive`.
- An agy route drafts with `--model <model>` before `--print`, so the
  prompt is the prompt and not the model flag.
- A live `bungo draft` write step with agy completes non-interactively
  as the `muse` user and writes its result file.
- An agy route drafts with `--settings` carrying
  `permissions.allow: ["command(*)"]` alongside `trustedWorkspaces`.
- An agy route drafts with `--output-format stream-json`, so the host
  sees the agent working instead of silence until the turn ends.
