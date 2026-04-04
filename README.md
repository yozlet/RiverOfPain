# RiverOfPain

Objective-driven **Pi** coding agent with a **local web UI**. Prioritized goals (desired outcomes) live in [`OBJECTIVES.md`](OBJECTIVES.md); rules in [`CONSTRAINTS.md`](CONSTRAINTS.md). Design is a disposable, gated hybrid tree (structured fields + Markdown) stored under `.riverofpain/design-tree.json`.

## Prerequisites

- Node.js 20+
- An LLM API key in the environment the **server** sees (e.g. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, depending on your Pi provider). For an **OpenAI-compatible** HTTP API with a custom host, set **`OPENAI_BASE_URL`** (and your key in `OPENAI_API_KEY`); Pi’s OpenAI client picks this up from the environment. Optional: copy [`.env.example`](.env.example) to **`.env`** in the repo root — the server loads `.env` at startup (before binding the port) and Pi inherits those variables; `.env` is gitignored.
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

Optional: `PI_EXECUTABLE` — custom command (e.g. full path to `pi`). Default: `npx -y @mariozechner/pi-coding-agent --mode rpc` (do not insert a bare `--` before `--mode`; Pi rejects it).

Optional: `RIVEROFPAIN_PROJECT_ROOT` — absolute path to repo root (must contain `OBJECTIVES.md` or legacy `OUTCOMES.md`).

## Dogfood (self-hosting O&C)

1. Set `SANDBOX_MODE=workspace` so Pi edits this checkout.
2. Use the **Objectives** and **Constraints** tabs; saves write `OBJECTIVES.md` / `CONSTRAINTS.md` in the project root.
3. **Evolve the design tree** with Pi (see **Design tree evolution** below), advance **Design tree** gates, then use **Pi session** **implement** on **ready_for_impl** nodes when you want TDD coding.

## Design tree evolution

The design tree does **not** auto-update when you only edit objectives and constraints. To evolve design with Pi:

```mermaid
flowchart LR
  saveOC[Save O and C to disk]
  pickNode[Select node on Design tree]
  mode["Pi: decompose or refine"]
  send[Send prompt]
  apply[Edit tree plus Save tree or file edit]
  saveOC --> pickNode --> mode --> send --> apply
```

1. **Save** objectives and constraints so they are on disk — the server reads `OBJECTIVES.md` and `CONSTRAINTS.md` at **Send to Pi** time (unsaved editor text is not used).
2. On **Design tree**, **select** the node whose **lineage** (that node and its ancestors to the root) is the active design context in the prompt.
3. Open **Pi session**, set **Orchestrator mode** to **`decompose`** (break work into smaller nodes) or **`refine`** (tighten the subtree), enter your message, and **Send to Pi**.
4. **Integrate** the result: edit nodes on **Design tree** and click **Save tree**, or have Pi update `.riverofpain/design-tree.json` (for example with `SANDBOX_MODE=workspace`). The server does **not** merge Pi replies into the tree for you.

**Modes (summary):** `decompose` and `refine` inject full O&C plus the selected lineage. **`implement`** runs TDD-style coding only when the selected node is **ready_for_impl** (enforced in the WebSocket handler). **`raw`** sends your message only — no orchestrator bundle. See [`packages/server/src/orchestrator/ORCHESTRATOR.md`](packages/server/src/orchestrator/ORCHESTRATOR.md).

## Traceability

See [`TRACE.md`](TRACE.md) for which artifacts serve which objectives.
