# Orchestrator policies

RiverOfPain does not rely on Pi’s built-in “plan mode.” Instead, the **local backend** builds each Pi `prompt` from:

1. **Fixed policy** — `build-prompt.ts` (`POLICY` constant): constraints-first, traceability to outcome IDs, sandbox cwd discipline.
2. **`OBJECTIVES.md` and `CONSTRAINTS.md`** — read from disk at prompt time so the UI and git remain the source of truth (**O5**). They include **O6** (test-led implementation) and **C-tdd** (TDD for `implement` mode and this repo). Legacy **`OUTCOMES.md`** is still read if `OBJECTIVES.md` is absent.
3. **Active design subtree only** — `lineage()` walks parent pointers from the selected node to the root; only that chain is embedded in the prompt (no whole-tree dump unless no node is selected, in which case a short summary is used).

## Triggering design evolution

Objectives and constraints alone do not change `.riverofpain/design-tree.json`. In the web UI:

1. **Persist** `OBJECTIVES.md` and `CONSTRAINTS.md` (saved files are read at prompt time).
2. **Select** a design node when using `decompose`, `refine`, or `implement` — the client sends `designNodeId`, and the prompt includes that node’s **lineage** to the root (or a short full-tree summary if nothing is selected).
3. Send a **Pi** prompt with orchestrator mode **`decompose`** or **`refine`**. The user message steers the model; the backend wraps it via `buildOrchestratorMessage` in `build-prompt.ts`.
4. **Apply** changes in the **Design tree** editor (**Save tree**) or by editing the JSON (e.g. Pi with `cwd` at project root). There is **no** automatic application of Pi output to the tree on the server.

## Modes

| Mode | Injected sections | Typical use |
|------|-------------------|-------------|
| `raw` | User message only (orchestrator skipped; **no** O&C or lineage in the prompt) | Quick tests |
| `decompose` | Full O&C + subtree + decompose instructions | Expand design |
| `refine` | Full O&C + subtree + refine instructions | Tighten design |
| `implement` | Full O&C + subtree + **TDD** implement instructions (**C-tdd**) | **Only if** node status is `ready_for_impl` (enforced in the `/ws/pi` handler in `create-http-server.ts` before RPC) |

## Gate enforcement

`implement` requests are rejected by the WebSocket handler unless:

- `designNodeId` is present, and  
- The node exists and `status === "ready_for_impl"`.

This mirrors **C-gates** in `CONSTRAINTS.md`.
