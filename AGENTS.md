# Agent instructions (Pi / Cursor)

This repository is **RiverOfPain**: a local-first web UI that steers **Pi** with prioritized **objectives** and **constraints** (**O&C**).

## Before changing behavior

1. Read [`OBJECTIVES.md`](OBJECTIVES.md) (high-level goals — desired outcomes) and [`CONSTRAINTS.md`](CONSTRAINTS.md) (rules + v1 delivery shape). **O7** / **S-in-product-diagnostics**: prefer detecting common failures in the UI over README-only troubleshooting. **S-principle-conflicts**: when **objectives and constraints conflict** on a change, **ask the maintainer** instead of resolving silently; update O&C or design if the resolution should stick.
2. Prefer updating **design** (`.riverofpain/design-tree.json` via the app, or documented plans) over changing **objectives** unless strategy changed.
3. Respect **C-gates**: file-changing Pi runs tied to a design node should use **implement** mode only when that node is **`ready_for_impl`** (the server enforces this).
4. **Test-driven development** (**O6**, **C-tdd**): for substantive behavior changes, add or extend a **failing test** first, implement until green, run **`npm test`** (and **`npm run build`** where types matter). Do not skip tests without an explicit, narrow reason stated in the change.

## Layout

- `packages/shared` — Zod schemas, gate transitions, shared types.
- `packages/server` — Express API, WebSocket → Pi (embedded `AgentSession` by default; optional subprocess RPC), sandbox cwd, orchestrator (`src/orchestrator/`).
- `packages/web` — React UI for O&C, design tree, Pi stream.

## User-visible errors (web + API)

Do not show a bare **“Error”** or raw `throw` with an empty message. Use **`UserFacingError`** (`packages/web/src/user-facing-error.ts`) with **summary**, **advice**, and a **debug** object; render via **`ErrorBanner`**. API failures go through **`riverOfPainJson`** in `packages/web/src/api.ts`. New HTTP errors should return JSON `{ error, code?, details? }` with a **non-empty** `error` string. See [`docs/UI_ERRORS.md`](docs/UI_ERRORS.md).

## Run locally

See root [`README.md`](README.md).

## Implementation plan

[`TASKS.md`](TASKS.md) — prioritized task list for getting to dogfooding and beyond. Consult it before starting implementation work.
