/**
 * Real Pi RPC via RiverOfPain /ws/pi (server must NOT use RIVEROFPAIN_WS_STUB=1).
 * Usage from packages/server: SMOKE_PORT=3847 node scripts/pi-ws-smoke.mjs
 */
import WebSocket from "ws";

const port = Number(process.env.SMOKE_PORT ?? "3847");
const url = `ws://127.0.0.1:${port}/ws/pi`;

const ws = new WebSocket(url);

await new Promise((resolve, reject) => {
  ws.once("open", resolve);
  ws.once("error", reject);
});

await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("no sandbox event within 60s")), 60_000);
  ws.on("message", function onMsg(d) {
    let j;
    try {
      j = JSON.parse(String(d));
    } catch {
      return;
    }
    if (j.type === "sandbox") {
      clearTimeout(t);
      ws.off("message", onMsg);
      console.log(
        "sandbox:",
        j.mode,
        "session:",
        j.sessionId,
        "cwd:",
        typeof j.cwd === "string"
          ? j.cwd.slice(0, 80) + (j.cwd.length > 80 ? "…" : "")
          : j.cwd,
      );
      resolve();
    }
  });
});

ws.send(
  JSON.stringify({
    type: "prompt",
    message:
      "Reply with a single word: pong. No tools, no code, no explanation.",
    orchestratorMode: "raw",
  }),
);

let buf = "";

function looksLikeModelFailure(text) {
  if (!text) return false;
  if (text.includes('"stopReason":"error"')) return true;
  if (text.includes('"success":false')) return true;
  if (/40[13]\b/.test(text) && text.toLowerCase().includes("api")) return true;
  return false;
}

await new Promise((resolve, reject) => {
  const hard = setTimeout(() => {
    ws.off("message", onMsg);
    if (looksLikeModelFailure(buf)) {
      reject(new Error("Model or upstream API error (see streamed JSON above)"));
    } else if (buf.length > 0) {
      resolve();
    } else {
      reject(new Error("No pi_event output in 45s — check keys, OPENAI_BASE_URL, Pi default model"));
    }
  }, 45_000);

  function onMsg(d) {
    let j;
    try {
      j = JSON.parse(String(d));
    } catch {
      return;
    }
    if (j.type === "error") {
      clearTimeout(hard);
      ws.off("message", onMsg);
      reject(new Error(j.message ?? JSON.stringify(j)));
    }
    if (j.type === "pi_stderr" && j.data) {
      const s = String(j.data).trim().slice(0, 500);
      if (s) console.error("pi_stderr:", s);
    }
    if (j.type === "pi_event" && j.event !== undefined) {
      const chunk = `${JSON.stringify(j.event)}\n`;
      buf += chunk;
      process.stdout.write(chunk);
    }
    if (j.type === "pi_unparsed_line" && j.line != null) {
      const chunk = `${String(j.line)}\n`;
      buf += chunk;
      process.stdout.write(chunk);
    }
  }
  ws.on("message", onMsg);
});

ws.close();

if (looksLikeModelFailure(buf)) {
  console.error("\n[smoke] FAIL — upstream/model error in stream.");
  process.exit(1);
}

if (buf.length === 0) {
  console.error("\n[smoke] FAIL — no streamed output.");
  process.exit(1);
}

console.log("\n[smoke] OK — Pi streamed output with no obvious error payload.");
process.exit(0);
