# Trace map — design ↔ objectives

Use this table so every significant design chunk **serves** explicit **objectives** (desired outcomes) and **respects** constraints.

| Artifact | Serves | Respects |
|----------|--------|----------|
| `docs/SANDBOX.md` | O3 | C-isolation, C-local-first |
| `packages/shared` schema | O2 | C-oc-steering, C-gates |
| `packages/shared` tests | O6 | C-tdd, S-test-runner |
| `packages/server` Pi RPC + sandbox | O2, O3, O4 | C-pi-executor, C-isolation |
| `packages/server` orchestrator | O1, O2, O6 | C-orchestrator-inject, C-gates, C-tdd |
| `packages/web` O&C + tree UI + API offline callout | O1, O2, O4, O5, O7 | C-gates, C-oc-steering, S-in-product-diagnostics |
| Root `OBJECTIVES.md` / `CONSTRAINTS.md` | O5 | C-oc-steering |
| **V1 delivery shape** (table in `CONSTRAINTS.md`) | O1–O9 | (implementation constraints above) |

When adding ADRs or plans, add a row here or prefix the doc with:

`Serves: O…; Respects: C…, S…`
