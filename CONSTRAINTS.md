# RiverOfPain — constraints

## Hard (must not violate)

| ID | Constraint |
|----|------------|
| **C-local-first** | v1 targets **local hosting**: browser ↔ backend on the user’s machine. No multi-tenant remote product in v1. |
| **C-pi-executor** | The coding agent that mutates files and runs shell commands is **Pi** (`@mariozechner/pi-coding-agent`), driven via **RPC** or embedded session—not a parallel ad-hoc tool runner. |
| **C-isolation** | Pi **must** run with `cwd` inside a **sandbox root** managed by the backend (see `docs/SANDBOX.md`). Never spawn Pi with cwd = `$HOME` or unspecified “whole disk” context. |
| **C-oc-steering** | User-facing priorities are **objectives + constraints** (files + in-app mirror). **O&C** means that pair. Design artifacts are disposable and must trace to **objective IDs** (O1, O2, …). |
| **C-gates** | Code-changing Pi runs for a design node require status **`ready_for_impl`** after explicit promotion through **`draft` → `agreed`**. |
| **C-orchestrator-inject** | Every Pi prompt assembled by RiverOfPain must include the **current** O&C text and the **active subtree** (or explicit leaf) the action targets. |
| **C-tdd** | **Test-driven development** for implementation: (1) **RiverOfPain `implement` mode** — every orchestrated `implement` prompt must instruct Pi to follow **red → green → refactor** (add or adjust a **failing** test that encodes the intended behavior, implement the minimum to pass, run the project’s test command, then refactor). Do not treat work as complete without running tests. (2) **This monorepo** — substantive behavior changes ship with **tests first** (or in the smallest verifiable steps); see root `npm test`. Only **raw** Pi messages or explicit user waiver in the message may skip TDD for a given turn. |

## Soft (prefer; may trade off with justification)

| ID | Preference |
|----|------------|
| **S-stack** | TypeScript, Node.js backend, Vite + React web UI, npm workspaces. |
| **S-simplicity** | Prefer file-backed persistence for O&C (`OBJECTIVES.md`, `CONSTRAINTS.md`) with JSON for machine state (design tree) until a DB is justified. |
| **S-docker** | Optional later: Docker/Podman for stronger isolation; v1 documents path without requiring Docker installed. |
| **S-test-runner** | Prefer **Vitest** (or one runner per package) for TS; expand coverage as packages grow. |
| **S-in-product-diagnostics** | If the UI can **detect** a failure (e.g. `/api/health` or WebSocket proxy unreachable), show **actionable steps in the UI** (and optional **Retry**). Do not rely on README troubleshooting alone for that path (**O7**). |

## Up-front implementation choices (not competing with O&C)

These are **constraints** so they do not silently outrank **objectives**:

- **Pi** as the tool-executing agent (see **C-pi-executor**).
- **Monorepo** `packages/shared`, `packages/server`, `packages/web` (see **S-stack**).

## V1 delivery shape (implements O1–O7; not a second priority stack)

The following are **design decisions** for the first ship. They exist to satisfy the **objectives** above; they are **not** substitutes for them. If a better approach appears, change the implementation—keep **objectives** stable unless strategy changed.

| Topic | V1 choice |
|-------|-----------|
| **Steering surface in the product** | Web UI + local API to view/edit repo-root `OBJECTIVES.md` and `CONSTRAINTS.md` (supports **O1**, **O5**). |
| **Agent integration** | Headless **Pi** under backend control; output streamed to the UI (supports **O2**, **O4**; see **C-pi-executor**). |
| **Design decomposition in the product** | Persisted **hybrid tree** (structured fields + per-node Markdown) with gates **draft → agreed → ready_for_impl**; file-backed at `.riverofpain/design-tree.json` (supports **O2**; see **C-gates**). |
| **Prompt assembly** | Orchestrator injects current O&C and **active design subtree** into Pi prompts (supports **O1**; see **C-orchestrator-inject**). |
| **Execution boundary** | Sandbox policy in `docs/SANDBOX.md` (**C-isolation**; supports **O3**). |
| **Verification** | Root **`npm test`**: `@riverofpain/shared`, `@riverofpain/server` (integration), `@riverofpain/web` (API probe + offline callout). **`npm run build`** remains the compile gate. Supports **O6** / **C-tdd**. |
| **Offline detection** | Web app probes **`/api/health`** and shows a **global callout** when the backend is unreachable, with the exact fix command (`npm run dev` from repo root). Supports **O7** / **S-in-product-diagnostics**. |
