# RiverOfPain

Objective-driven **Pi** coding agent with a **local web UI**. Prioritized goals (desired outcomes) live in [`OBJECTIVES.md`](OBJECTIVES.md); rules in [`CONSTRAINTS.md`](CONSTRAINTS.md). Design is a disposable, gated hybrid tree (structured fields + Markdown) stored under `.riverofpain/design-tree.json`.

## Prerequisites

- Node.js 20+
- An LLM API key in the environment the **server** sees (e.g. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, depending on your Pi provider).
- Pi CLI available — either install [`@mariozechner/pi-coding-agent`](https://www.npmjs.com/package/@mariozechner/pi-coding-agent) globally (`pi` on `PATH`) or rely on `npx` (default).

## Install & dev

```bash
npm install
npm run dev
```

- **Web UI:** http://127.0.0.1:5173 (proxies `/api` and `/ws/pi` to the server)
- **API:** http://127.0.0.1:3847 — if it is not running, the web UI shows an in-app notice with the command to start it.

## Tests

RiverOfPain uses **test-driven development** as a steering principle ([`OBJECTIVES.md`](OBJECTIVES.md) **O6**, [`CONSTRAINTS.md`](CONSTRAINTS.md) **C-tdd**).

```bash
npm test
```

Runs Vitest in `packages/shared`, `packages/server` (HTTP + `/ws/pi` stub), and `packages/web` (`probeApiReachable` + offline callout UI).

## Production-ish run

```bash
npm run build
npm run start
```

Serve the web `packages/web/dist` with any static host, or open via `vite preview` after build; configure the same API/WebSocket proxy to port `3847`.

## Sandbox

| `SANDBOX_MODE` | Behavior |
|----------------|----------|
| `copy` (default) | Copy project (excluding `node_modules`, `.git`, `.riverofpain`, …) into a temp dir under `os.tmpdir()/riverofpain-sandboxes/<key>/<id>/` (not under the repo — `fs.cpSync` cannot copy into a descendant of the source). Pi `cwd` is the copy. |
| `workspace` | Pi `cwd` = project root — use for **dogfood** on this repo (O5). See [`docs/SANDBOX.md`](docs/SANDBOX.md). |

Optional: `PI_EXECUTABLE` — custom command (e.g. full path to `pi`). Default: `npx -y @mariozechner/pi-coding-agent -- --mode rpc`.

Optional: `RIVEROFPAIN_PROJECT_ROOT` — absolute path to repo root (must contain `OBJECTIVES.md` or legacy `OUTCOMES.md`).

## Dogfood (self-hosting O&C)

1. Set `SANDBOX_MODE=workspace` so Pi edits this checkout.
2. Use the **Objectives** and **Constraints** tabs; saves write `OBJECTIVES.md` / `CONSTRAINTS.md` in the project root.
3. Use **Design tree** gates, then **Pi session** with orchestrator modes.

## Traceability

See [`TRACE.md`](TRACE.md) for which artifacts serve which objectives.
