# Orchestrator policies

RiverOfPain does not rely on Pi’s built-in “plan mode.” Instead, the **local backend** builds each Pi `prompt` from:

1. **Fixed policy** — `build-prompt.ts` (`POLICY` constant): constraints-first, traceability to outcome IDs, sandbox cwd discipline.
2. **`OBJECTIVES.md` and `CONSTRAINTS.md`** — read from disk at prompt time so the UI and git remain the source of truth (**O5**). They include **O6** (test-led implementation) and **C-tdd** (TDD for `implement` mode and this repo). Legacy **`OUTCOMES.md`** is still read if `OBJECTIVES.md` is absent.
3. **Active design subtree only** — `lineage()` walks parent pointers from the selected node to the root; only that chain is embedded in the prompt (no whole-tree dump unless no node is selected, in which case a short summary is used).

## Modes

| Mode | Injected sections | Typical use |
|------|-------------------|-------------|
| `raw` | User message only (orchestrator skipped) | Quick tests |
| `decompose` | Full O&C + subtree + decompose instructions | Expand design |
| `refine` | Full O&C + subtree + refine instructions | Tighten design |
| `implement` | Full O&C + subtree + **TDD** implement instructions (**C-tdd**) | **Only if** node status is `ready_for_impl` (enforced in `index.ts` before RPC) |

## Gate enforcement

`implement` requests are rejected by the WebSocket handler unless:

- `designNodeId` is present, and  
- The node exists and `status === "ready_for_impl"`.

This mirrors **C-gates** in `CONSTRAINTS.md`.
