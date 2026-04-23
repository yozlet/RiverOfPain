# RiverOfPain — Implementation tasks

Ordered by priority. Complete each phase before starting the next unless tasks are explicitly independent. Update this file as work is planned, started, and completed.

## Legend

- `[ ]` Not started
- `[~]` In progress
- `[x]` Done

---

## Phase 0 — Get to dogfooding

These prepare the codebase so RiverOfPain can safely steer its own development.

### 0.1 Working-clone setup `[x]`

Set up a second clone for dogfooding (infrastructure, not a code change):

- [x] Clone repo to a working directory (`~/src/RiverOfPain-work`)
- [x] Add both repos to `RIVEROFPAIN_PROJECT_ALLOWLIST` in `.env`
- [x] Run `npm run dev` and verify the UI loads with both projects in the picker
- [x] Fix `.env` loading order so allowlist env var is read before `createProjectContext()`
- [ ] Open Pi session, send a prompt, confirm it connects and streams a response (manual verification)

### 0.2 Extract `App.tsx` into components `[ ]`

`App.tsx` is ~1,374 lines with ~30 `useState` hooks. Break it up before adding features.

- [ ] Extract `PiPanel` into `packages/web/src/PiPanel.tsx`
- [ ] Extract `IssuesPanel` into `packages/web/src/IssuesPanel.tsx`
- [ ] Extract design-tree panel into `packages/web/src/DesignTreePanel.tsx`
- [ ] Extract `BackendOfflineCallout` into `packages/web/src/BackendOfflineCallout.tsx`
- [ ] Extract Pi WebSocket/RPC logic into `packages/web/src/usePiWebSocket.ts` (custom hook: connection, `callPiRpc`, `refreshPiModels`, `sendPrompt`, `sendAbort`, `connected`, `piStream`, `piWorking`, `piStopPending`, model state)
- [ ] Add/update tests for extracted components — maintain the existing 85 passing tests, add structural tests where coverage gaps appear
- [ ] `npm test` green, `npm run build` clean

### 0.3 Design tree CRUD in the UI `[ ]`

Add node management so the design tree is fully editable from the web UI.

- [ ] "Add child node" button on selected node — opens inline form (type, title, body, serves objectives)
- [ ] "Delete node" button on selected node (with confirmation; removes descendants too)
- [ ] "Duplicate node" or "Move node" if useful (optional — defer if not needed for v1)
- [ ] Validate that gate promotion still works after structural edits
- [ ] Tests: add-node, delete-node, delete-with-children, gate-transitions unchanged
- [ ] `npm test` green, `npm run build` clean

### 0.4 Populate the real design tree `[ ]`

Replace the skeleton tree with nodes that reflect actual work items.

- [ ] Decompose the root node into real capabilities based on the codebase as it stands
- [ ] Promote nodes through gates as appropriate (at least the orchestrator should be `agreed` or beyond)
- [ ] Create implementation leaves for Phase 1 work (session persistence)
- [ ] Verify the tree loads, edits, and saves correctly from the UI

---

## Phase 1 — Session persistence (first feature built *using* RiverOfPain)

This is the right first feature because it's self-contained, high-impact for daily driving, and exercises the full O&C → design → implement loop.

### 1.1 Server: list Pi sessions `[ ]`

- [ ] `GET /api/pi-sessions` — list session files from `.riverofpain/pi-sessions/` with metadata (id, name, created, message count if available)
- [ ] Zod schema for response in `packages/shared`
- [ ] Tests: empty directory, populated directory, malformed session file gracefully handled

### 1.2 Server: resume a Pi session `[ ]`

- [ ] Extend Pi WebSocket connection to accept an optional `sessionId` — if provided, resume that session instead of creating a new one
- [ ] The embedded Pi bridge already supports `SessionManager`; wire session selection into `PiEmbeddedSession`
- [ ] Test: new session vs. resumed session produces correct `sessionId` in sandbox event

### 1.3 Web: session picker UI `[ ]`

- [ ] Session list/dropdown in `PiPanel` (or the setup details area)
- [ ] "New session" and "Resume session" actions
- [ ] Display current session ID/name in the session status line
- [ ] Auto-select the most recent session on connect (optional but nice)
- [ ] Tests: session list renders, switching sessions calls correct API

### 1.4 Session management polish `[ ]`

- [ ] Fork a session (start a new branch from an existing conversation)
- [ ] Delete old sessions
- [ ] Show message count or last-active timestamp in the session list
- [ ] `npm test` green, `npm run build` clean

---

## Phase 2 — Close the design loop

These make the O&C → design → Pi → design cycle feel fluid.

### 2.1 Pi output → design tree merge `[ ]`

- [ ] For `decompose` mode: parse Pi's structured suggestions and offer an "Add as nodes" action (review before committing)
- [ ] For `refine` mode: diff Pi's suggested changes against the selected node and offer "Apply edits"
- [ ] Always require user confirmation — never auto-merge
- [ ] Tests: parse well-formed and malformed Pi output, merge preview correctness

### 2.2 Keyboard navigation `[ ]`

- [ ] Keyboard shortcuts for tab switching (e.g. `1`–`6` with modifier, or `Ctrl+Shift+…`)
- [ ] Focus management in Pi session (auto-focus composer after stream completes)
- [ ] Quick save/reload shortcuts for O&C editors
- [ ] Visible shortcut hints in the UI
- [ ] Respect `prefers-reduced-motion` and keyboard accessibility (S-accessibility)

---

## Phase 3 — Polish and broadening

These improve daily-use quality and move toward broader readiness.

### 3.1 Light theme `[ ]`

- [ ] Add light-mode CSS custom properties behind `prefers-color-scheme: light`
- [ ] Add a manual theme toggle in the header or settings
- [ ] Persist the override (localStorage or settings file via API)
- [ ] Satisfies S-theme constraint

### 3.2 Better diagnostics and recovery `[ ]`

- [ ] Detect and surface common Pi failures in the UI (model not found, API key missing, rate limit)
- [ ] Actionable "what to do" for each failure mode (O7)
- [ ] Link relevant docs/sections from error banners

### 3.3 Joy in use (O8) `[ ]`

- [ ] Micro-animations on state transitions (gate promotion, save confirmations)
- [ ] Stream activity indicators (typing dots, progress hints)
- [ ] Polish spacing, visual rhythm, and color balance
- [ ] Any friction points discovered from daily driving

---

## Notes

- **Phase 0 must complete before any other phase.** It makes all subsequent work safer.
- **Phase 1 is the first feature built *while dogfooding*.** After Phase 0, point RiverOfPain at the working clone and use the full O&C → design → implement loop for Phase 1 tasks.
- **Update this file** as tasks are started and completed. Keep the design tree in sync — each implementation leaf should correspond to a node in `.riverofpain/design-tree.json` that is `ready_for_impl`.
- **Test-driven development (O6, C-tdd):** every substantive change above should have a failing test first, then implementation, then green. `npm test` and `npm run build` must pass before marking a task done.
