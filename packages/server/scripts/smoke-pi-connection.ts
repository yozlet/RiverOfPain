/**
 * Starts the RiverOfPain server briefly, opens /ws/pi, sends a tiny raw prompt,
 * and checks that Pi returns streamed lines (not an immediate bridge error).
 *
 * Run from repo: npm run smoke-pi -w @riverofpain/server
 *
 * Requires: built shared + server (or use tsx loading TS — we spawn tsx for the child server too).
 * Uses repo-root `.env` (same rules as the server, including LLM key override); does not print secrets.
 */

import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { loadProjectEnv } from "../src/load-env.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(__dirname, "../../..");
const envPath = path.join(repoRoot, ".env");

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForHealth(port: number, maxMs: number): Promise<void> {
  const url = `http://127.0.0.1:${port}/api/health`;
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await sleep(150);
  }
  throw new Error(`Health check timed out (${url})`);
}

function failPatterns(s: string): boolean {
  return /401|403|404|ENOTFOUND|ECONNREFUSED|invalid.*key|authentication|unauthorized/i.test(
    s,
  );
}

async function runSmoke(port: number, verbose: boolean): Promise<void> {
  await waitForHealth(port, 30_000);

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/pi`);
    let stderrBuf = "";
    let sawSandbox = false;
    let promptSent = false;
    let settled = false;

    const t = setTimeout(() => {
      if (settled) return;
      settled = true;
      ws.close();
      const hint = stderrBuf.trim()
        ? `\nPi stderr (tail):\n${stderrBuf.slice(-4000)}`
        : "";
      reject(
        new Error(
          `Timed out waiting for Pi stdout (180s). First run may be slow while npx fetches Pi.${hint}`,
        ),
      );
    }, 180_000);

    const doneOk = (reason: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      if (verbose) console.error(`Smoke: pass (${reason})`);
      ws.close();
      resolve();
    };

    const sendPrompt = () => {
      if (promptSent) return;
      promptSent = true;
      ws.send(
        JSON.stringify({
          type: "prompt",
          message:
            "Reply with a single short sentence confirming you received this. Do not use tools.",
          orchestratorMode: "raw",
        }),
      );
    };

    ws.on("message", (data) => {
      let j: Record<string, unknown>;
      try {
        j = JSON.parse(String(data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const typ = j.type as string;
      if (verbose) console.error(`Smoke: ws ← ${typ}`);
      if (typ === "error") {
        if (!settled) {
          settled = true;
          clearTimeout(t);
          ws.close();
          reject(new Error(String(j.message ?? JSON.stringify(j))));
        }
        return;
      }
      if (typ === "pi_stderr") {
        stderrBuf += String(j.data ?? "");
        if (failPatterns(stderrBuf) && !settled) {
          settled = true;
          clearTimeout(t);
          ws.close();
          reject(new Error(`Pi stderr suggests failure: ${stderrBuf.slice(0, 500)}`));
        }
        return;
      }
      if (typ === "sandbox") {
        sawSandbox = true;
        void Promise.resolve()
          .then(() => sleep(500))
          .then(() => sendPrompt());
        return;
      }
      if (typ === "pi_line") {
        const line = String(j.line ?? "");
        if (line.length > 0) {
          doneOk("first Pi JSONL line on stdout (RPC is alive)");
        }
      }
    });

    ws.on("open", () => {
      if (!sawSandbox) {
        void sleep(3000).then(() => {
          if (!promptSent) {
            if (!sawSandbox && verbose) {
              console.error(
                "Smoke: no sandbox event yet — sending prompt anyway (server should have opened Pi)",
              );
            }
            sendPrompt();
          }
        });
      }
    });

    ws.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      reject(err);
    });
  });
}

async function main(): Promise<void> {
  const verbose = process.argv.includes("--verbose");

  if (!fs.existsSync(envPath)) {
    console.error(`No ${envPath} — create it from .env.example if you use file-based env.`);
  }

  loadProjectEnv(repoRoot);

  if (process.env.RIVEROFPAIN_WS_STUB === "1") {
    console.error(
      "RIVEROFPAIN_WS_STUB=1 is set — unset it for a real Pi smoke test.",
    );
    process.exit(1);
  }

  const port = Number(process.env.SMOKE_PORT ?? 39_471);
  const childEnv = { ...process.env };
  delete childEnv.RIVEROFPAIN_WS_STUB;
  childEnv.PORT = String(port);
  childEnv.RIVEROFPAIN_PROJECT_ROOT = repoRoot;

  const childLog: string[] = [];
  const child: ChildProcess = spawn(
    process.platform === "win32" ? "npx.cmd" : "npx",
    ["tsx", "src/index.ts"],
    {
      cwd: serverDir,
      env: childEnv,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const appendLog = (chunk: Buffer, kind: "out" | "err") => {
    const s = chunk.toString("utf8");
    for (const line of s.split("\n")) {
      if (line.trim()) childLog.push(`[${kind}] ${line}`);
    }
  };
  child.stdout?.on("data", (c: Buffer) => appendLog(c, "out"));
  child.stderr?.on("data", (c: Buffer) => appendLog(c, "err"));

  try {
    console.error(`Smoke: server on port ${port}, project ${repoRoot}`);
    await runSmoke(port, verbose);
    console.error("Smoke: OK — Pi subprocess spoke JSONL on stdout (connection good).");
  } catch (e) {
    console.error("Smoke: FAILED —", e instanceof Error ? e.message : e);
    console.error("— Last server logs —");
    console.error(childLog.slice(-40).join("\n"));
    process.exitCode = 1;
  } finally {
    child.kill("SIGTERM");
    await sleep(400);
    if (!child.killed) child.kill("SIGKILL");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
