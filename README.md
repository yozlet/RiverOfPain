# RiverOfPain

Objective-driven **Pi** coding agent with a **local web UI**. Prioritized goals (desired outcomes) live in [`OBJECTIVES.md`](OBJECTIVES.md); rules in [`CONSTRAINTS.md`](CONSTRAINTS.md). Design is a disposable, gated hybrid tree (structured fields + Markdown) stored under `.riverofpain/design-tree.json`.

## Prerequisites

- Node.js 20+
- An LLM API key in the environment the **server** sees (e.g. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, depending on your Pi provider). For an **OpenAI-compatible** HTTP API with a custom host (e.g. z.ai), set **`OPENAI_BASE_URL`** (usually ending in `/v1`) and **`OPENAI_API_KEY`** in **`.env`** at the **active project root**; if `OPENAI_BASE_URL` is missing, clients default to OpenAI's host (`platform.openai.com` / `api.openai.com`). Copy [`.env.example`](.env.example) to **`.env`**; `.env` is gitignored. **Precedence:** normal vars use the usual dotenv rule (shell wins). **Exception:** `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_ORG_ID`, `ANTHROPIC_API_KEY`, and `GOOGLE_GENERATIVE_AI_API_KEY` are **re-read from the project `.env` when set there** and override shell/IDE for those keys only so gateway URLs and keys in the repo win. Set `RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE=1` to disable that behavior. Pi may still need **`~/.pi/agent/models.json`** so the **active model** uses an API your gateway supports (often `openai-completions`, not `openai-responses`) - see [`docs/PI_LLM.md`](docs/PI_LLM.md).
- **No global `pi` CLI required.** The server depends on [`@mariozechner/pi-coding-agent`](https://www.npmjs.com/package/@mariozechner/pi-coding-agent) as a library and runs Pi **in-process** by default (same Node.js process as the API). Optional: use a **subprocess** JSON-RPC bridge instead - see [`docs/PI_LLM.md`](docs/PI_LLM.md#how-riverofpain-runs-pi-embedded-vs-subprocess).

## Install & dev

```bash
npm install
npm run dev
```

- **Web UI:** http://127.0.0.1:5173 (proxies `/api` and `/ws/pi` to the server)
- **API:** http://127.0.0.1:3847 - if it is not running, the web UI shows an in-app notice with the command to start it.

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
| `copy` (default) | Copy project (excluding `node_modules`, `.git`, `.riverofpain`, ...) into a temp dir under `os.tmpdir()/riverofpain-sandboxes/<key>/<id>/` (not under the repo - `fs.cpSync` cannot copy into a descendant of the source). Pi `cwd` is the copy. |
| `workspace` | Pi `cwd` = project root - use for **dogfood** / **Same practice** on a real checkout (prefer a **working clone**, not the live server tree). See [`docs/SANDBOX.md`](docs/SANDBOX.md). |

**Pi transport (optional):** By default Pi runs **embedded** in the server. To use the legacy **subprocess** bridge instead, set `RIVEROFPAIN_PI_SUBPROCESS=1` (then the server spawns Pi with JSON-RPC on stdin/stdout). With subprocess mode, `PI_EXECUTABLE` can override the command (e.g. full path to `pi`); if unset, the server uses `npx -y @mariozechner/pi-coding-agent --mode rpc` (do not insert a bare `--` before `--mode`; Pi rejects it). Details: [`docs/PI_LLM.md`](docs/PI_LLM.md#how-riverofpain-runs-pi-embedded-vs-subprocess).

Optional: `RIVEROFPAIN_PROJECT_ROOT` - absolute path to repo root (must contain `OBJECTIVES.md` or legacy `OUTCOMES.md`).

Optional: `RIVEROFPAIN_PROJECT_ALLOWLIST` - comma-separated **absolute** paths to additional RiverOfPain project roots. When set, the web UI can **switch the active project** without restarting the server; the last choice is stored under `~/.riverofpain/active-project.json` (override with `RIVEROFPAIN_ACTIVE_PROJECT_STORE`). Paths must not contain commas. See **Multi-project** below.

## Dogfood (Same practice on the tool)

Use RiverOfPain to steer work on **RiverOfPain** (or any repo) with the same O&C + design-tree discipline as for other projects ([`OBJECTIVES.md`](OBJECTIVES.md) **Same practice — O5**).

The recommended setup keeps the checkout that runs the UI/API stable while Pi edits a **separate clone** with real `git` and tests.

### Setup

1. **Clone** the repository to a working directory:

   ```bash
   mkdir -p ~/src
   git clone <repo-url> ~/src/RiverOfPain-work
   cd ~/src/RiverOfPain-work && npm install
   ```

2. **Copy** `.env` from the main checkout (LLM keys, base URL). Then **change** `SANDBOX_MODE` to `workspace` in the working clone's `.env` so Pi's cwd is a real git checkout:

   ```bash
   cp .env ~/src/RiverOfPain-work/.env
   # Edit ~/src/RiverOfPain-work/.env: set SANDBOX_MODE=workspace
   ```

3. **Add both repos** to the allowlist in the main checkout's `.env`:

   ```
   RIVEROFPAIN_PROJECT_ALLOWLIST=/abs/path/to/RiverOfPain,/abs/path/to/RiverOfPain-work
   ```

4. **Start** the dev stack from the main checkout:

   ```bash
   npm run dev
   ```

5. In the browser, use the **project picker** in the header to switch to the working clone. Pi will now read and write files in that clone, with full `git` access.

### Workflow

The design tree in `.riverofpain/design-tree.json` tracks real work items with gate statuses (`draft → agreed → ready_for_impl`). Every Pi prompt includes your current O&C and the selected design context.

**To plan work:**

1. On **Design tree**, select a node. Click **Add child node** to break it into smaller pieces.
2. Promote nodes through gates when the design is agreed (**→ agreed**) and ready for implementation (**→ ready for impl**). Only `ready_for_impl` nodes can be sent to Pi in `implement` mode.
3. The tree persists to the active project root; switching projects loads that project's tree.

**To implement a node:**

1. Save **Objectives** and **Constraints** tabs (the server reads those files from disk when you send a prompt — unsaved editor text is not used).
2. Select the target node on **Design tree**.
3. Open **Pi session**, set **Orchestrator mode** to **`implement`**. The orchestrator enforces TDD: it instructs Pi to write a failing test first, implement minimally, then run `npm test`.
4. Send your message. Pi's output streams into the session — tool calls, file edits, test results.
5. **Verify** in a terminal at the working clone: `npm test && npm run build`.
6. Commit from that terminal (or have Pi commit if you trust the change).

**To explore or decompose:**

- **`decompose`** mode: Pi breaks the selected node into smaller design nodes. Review the output, then use **Add child node** to create them in the tree.
- **`refine`** mode: Pi clarifies interfaces, risks, and test cases for the selected subtree. Edit nodes to incorporate the feedback.
- **`raw`** mode: sends your message only — no O&C or design context injected. Use for freeform questions.

### Tips

- Keep a terminal open at the working clone for `git`, `npm test`, and `npm run build`.
- The **Diagnostics** tab shows server logs and Pi stream output. The same Pi events are written to `pi-capture.log` at the project root (gitignored).
- Use the **Issues** tab for a lightweight backlog separate from the design tree.
- **Do not** point `SANDBOX_MODE=workspace` at the same checkout running the live server — hot-edit/reload will cause confusion.
- For throwaway exploration, `SANDBOX_MODE=copy` (default) works without a separate clone, but the copy omits `.git`. See [`docs/SANDBOX.md`](docs/SANDBOX.md) for apply-back options.

## Multi-project

- **Without** `RIVEROFPAIN_PROJECT_ALLOWLIST`: single project per server process (switch by changing `RIVEROFPAIN_PROJECT_ROOT` and restarting), or run **multiple dev stacks** on different `PORT` / `VITE_API_PORT` values if you want several browsers open at once.
- **With** `RIVEROFPAIN_PROJECT_ALLOWLIST`: the header shows a **project picker**; switching reloads O&C, design tree, and issues from the newly active root. **Boundaries:** only listed paths are allowed (not arbitrary filesystem browse).

## Diagnostics and issues

- **Diagnostics** tab: server log lines (including forwarded `console.error` from the API process) over `/ws/diagnostics`, plus the latest **Pi session** stream lines when you have used **Pi session** in this page load. Every Pi **stdout/stderr** event the server forwards is also appended to **`pi-capture.log`** at the **active project root** (covered by `*.log` in `.gitignore`); open or @-mention that file in Cursor so an agent can read the same output. Pi stderr is mirrored to the **server terminal** as well (disable with `RIVEROFPAIN_PI_STDERR_TO_CONSOLE=0`). Optional **log tail** fetches the last bytes of a file **under the active project root** via `/api/project-log-tail` (for example build or test logs). Disable file capture with `RIVEROFPAIN_PI_CAPTURE=0`.
- **Issues** tab: file-backed list stored at `.riverofpain/issues.json` in the active project (separate from the design tree).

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

1. **Save** objectives and constraints so they are on disk - the server reads `OBJECTIVES.md` and `CONSTRAINTS.md` at **Send to Pi** time (unsaved editor text is not used).
2. On **Design tree**, **select** the node whose **lineage** (that node and its ancestors to the root) is the active design context in the prompt.
3. Open **Pi session**, set **Orchestrator mode** to **`decompose`** (break work into smaller nodes) or **`refine`** (tighten the subtree), enter your message, and **Send to Pi**.
4. **Integrate** the result: edit nodes on **Design tree** and click **Save tree**, or have Pi update `.riverofpain/design-tree.json` (for example with `SANDBOX_MODE=workspace`). The server does **not** merge Pi replies into the tree for you.

**Modes (summary):** `decompose` and `refine` inject full O&C plus the selected lineage. **`implement`** runs TDD-style coding only when the selected node is **ready_for_impl** (enforced in the WebSocket handler). **`raw`** sends your message only - no orchestrator bundle. See [`packages/server/src/orchestrator/ORCHESTRATOR.md`](packages/server/src/orchestrator/ORCHESTRATOR.md).

## Traceability

See [`TRACE.md`](TRACE.md) for which artifacts serve which objectives.
