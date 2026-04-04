# Pi, OpenAI-compatible gateways (e.g. z.ai), and RiverOfPain

## How RiverOfPain runs Pi (embedded vs subprocess)

**Default — embedded (in-process):** The RiverOfPain server loads **`@mariozechner/pi-coding-agent`** as an npm dependency and runs an `AgentSession` inside the **same Node.js process** as the HTTP/WebSocket API. You do **not** need a global `pi` install or `npx` for normal use.

- **Config and credentials:** Pi still reads the same agent layout as the CLI: prefer **`<active-project>/.pi/agent`** when the project has a `.pi` entry (e.g. a symlink to `~/.pi`), otherwise **`~/.pi/agent`** (`models.json`, `auth.json`, settings, etc.).
- **Environment:** Before each Pi WebSocket session starts, RiverOfPain merges the active project’s **`.env`** into `process.env` (see [Fix 1](#fix-1--project-env-wins-for-llm-keys-riverofpain)). The embedded agent uses that environment for API keys and `OPENAI_BASE_URL` the same way the subprocess would.
- **Protocol toward the web UI:** The server still forwards **JSON lines** (RPC-shaped events and `type: "response"` acks) over `/ws/pi`, matching what the subprocess RPC mode emitted, so the **Pi session** panel behavior stays the same.
- **Model selection in the app:** The **Pi session** tab includes a **model** dropdown (Refresh list / Use selected model). It calls Pi’s `get_available_models` and `set_model` RPC over the same WebSocket, so you can switch to a z.ai (or other) model defined in `models.json` without typing `/model` in the message box. Slash commands such as `/model` or `/models` in the text area are still sent as **normal prompts** unless Pi treats them as built-in commands; prefer the dropdown for reliable model changes in RiverOfPain.
- **Extensions / headless UI:** Embedded mode uses a **non-interactive** extension UI layer (dialogs resolve with safe defaults). If you rely on extension UI that expects an interactive host, use subprocess mode below.

**Optional — subprocess (legacy RPC):** Set **`RIVEROFPAIN_PI_SUBPROCESS=1`** to spawn Pi as a separate process speaking JSON-RPC on stdin/stdout (same protocol as `pi --mode rpc`). You can set **`PI_EXECUTABLE`** to a custom command; if unset, RiverOfPain uses `npx -y @mariozechner/pi-coding-agent --mode rpc`.

## What went wrong (symptoms)

- `pi-capture.log` or Pi JSON shows `"api":"openai-responses"`, `"provider":"openai"`, and errors mentioning `platform.openai.com` / OpenAI API keys.
- **401** from OpenAI usually means the key is **not** an OpenAI key (e.g. a gateway key was sent to OpenAI), or the request never used your gateway base URL.

Pi chooses **provider + API shape + model** from its own config (`models.json` under the resolved agent dir — often `~/.pi/agent` — and the active model). RiverOfPain ensures the server’s **`process.env`** (after project `.env` loading) is what Pi sees, whether Pi runs **embedded** or in a **subprocess**.

## Fix 1 — Project `.env` wins for LLM keys (RiverOfPain)

RiverOfPain loads the active project’s `.env`, then **re-applies** these variables from that file if they are set there (non-empty), **overriding** shell/IDE for the same names:

`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_ORG_ID`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`

So you can put **z.ai’s OpenAI-compatible base URL** and **key** in `<project>/.env` and they will reach Pi even when your shell already exported an old `OPENAI_API_KEY`.

To restore “shell wins for everything”, set `RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE=1`.

## Fix 2 — Pi `models.json` (required for many gateways)

OpenAI’s **`openai-responses`** API is **not** the same as generic “OpenAI-compatible” chat. Many gateways only implement **chat completions**.

Configure Pi per upstream docs: [`models.md`](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/models.md).

**Pattern:** add a provider with your gateway `baseUrl` (usually ending in `/v1`), `api: "openai-completions"`, and models your host actually exposes — then select that model in Pi (e.g. `/model` in the CLI) so RiverOfPain’s Pi session uses it.

Example shape (replace host, key env name, and model id with your provider’s values):

```json
{
  "providers": {
    "my-gateway": {
      "baseUrl": "https://YOUR-GATEWAY-HOST/v1",
      "api": "openai-completions",
      "apiKey": "OPENAI_API_KEY",
      "models": [{ "id": "your-model-id-from-provider" }]
    }
  }
}
```

If you stay on a built-in **OpenAI** model that uses **`openai-responses`**, traffic stays on OpenAI’s Responses API unless you override that provider’s `baseUrl` in `models.json` **and** the gateway implements that API.

## Verify

1. Restart `npm run dev` after changing `.env` or `models.json` (RiverOfPain also reloads `.env` when a Pi WebSocket connects).
2. Check **`pi-capture.log`** at the active project root for `errorMessage` / URLs.
3. In the server terminal, Pi stderr is mirrored unless `RIVEROFPAIN_PI_STDERR_TO_CONSOLE=0`.
