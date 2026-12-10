# Rewrite spec (C-3)

- `bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--dry-run]`
- Style is a parameter word; no hard-coded style or person list; no code branches on either.
- Base: accepted variant, else --from variant, else latest round v1.
- Steps: brief, rewrite (writer, script stage), align (reviewer, script stage, own run).
- Routes: script.writer/script.reviewer when declared, else copy.writer/copy.reviewer.
- Alignment: voice markers with spans (host-checked), goal, facts (kept/missing/invented), visuals (mismatches, secondary), left_out gaps.
- Ledger: one rewrite record per invocation.
- Acceptance test: GlitchonautTV story 01, --style screenplay, Night Atlas; keeps 550 AU, 100 billion×, 10 km, $2M study, string of pearls; never $40B as approved, five pearls as fixed, Starship as part of NASA's plan.
