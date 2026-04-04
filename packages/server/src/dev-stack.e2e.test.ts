import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";

/**
 * End-to-end checks for the same shape as `npm run dev`:
 * real `src/index.ts` process, optional Vite in front of `/api`.
 *
 * Written to fail when the integration-style tests pass but the shipped entrypoints
 * or dev proxy path do not (systematic debugging: evidence before fixes).
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverPkgRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(serverPkgRoot, "..", "..");
const webPkgRoot = path.join(repoRoot, "packages", "web");

function writeFixtureProject(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "OBJECTIVES.md"),
    "# E2E objectives\n\n| ID | x |\n|--|--|\n| **O1** | e2e |\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "CONSTRAINTS.md"),
    "# E2E constraints\n\nRules.\n",
    "utf8",
  );
}

function resolveHoistedTool(relativeToNodeModules: string): string {
  const local = path.join(serverPkgRoot, "node_modules", relativeToNodeModules);
  if (fs.existsSync(local)) return local;
  const root = path.join(repoRoot, "node_modules", relativeToNodeModules);
  if (fs.existsSync(root)) return root;
  throw new Error(
    `Missing ${relativeToNodeModules} (tried server and repo node_modules)`,
  );
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => {
        if (a && typeof a === "object") resolve(a.port);
        else reject(new Error("no port"));
      });
    });
    s.on("error", reject);
  });
}

async function waitForHttpOk(
  url: string,
  opts: { timeoutMs: number },
): Promise<void> {
  const deadline = Date.now() + opts.timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return;
      last = new Error(`HTTP ${r.status}`);
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw last instanceof Error ? last : new Error(String(last));
}

async function drainClose(child: ChildProcess, ms: number): Promise<void> {
  const t = setTimeout(() => {
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
  }, ms);
  try {
    await once(child, "exit");
  } catch {
    /* ignore */
  } finally {
    clearTimeout(t);
  }
}

describe.sequential("e2e dev stack (subprocess)", () => {
  let tmpDir: string | null = null;
  let children: ChildProcess[] = [];

  afterEach(async () => {
    for (const c of children.splice(0)) {
      c.kill("SIGTERM");
      await drainClose(c, 5000);
    }
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
    delete process.env.RIVEROFPAIN_WS_STUB;
    delete process.env.RIVEROFPAIN_PROJECT_ROOT;
    delete process.env.RIVEROFPAIN_E2E_API_PORT;
  });

  it("real server entry (tsx src/index.ts) serves /api/health and /ws/pi (stub)", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-e2e-"));
    writeFixtureProject(tmpDir);

    const apiPort = await getFreePort();
    const tsxCli = resolveHoistedTool(path.join("tsx", "dist", "cli.mjs"));

    const child = spawn(process.execPath, [tsxCli, "src/index.ts"], {
      cwd: serverPkgRoot,
      env: {
        ...process.env,
        PORT: String(apiPort),
        RIVEROFPAIN_PROJECT_ROOT: tmpDir,
        RIVEROFPAIN_WS_STUB: "1",
        RIVEROFPAIN_PI_CAPTURE: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(child);

    let stderr = "";
    child.stderr?.on("data", (c: Buffer) => {
      stderr += c.toString("utf8");
    });

    await waitForHttpOk(`http://127.0.0.1:${apiPort}/api/health`, {
      timeoutMs: 20_000,
    });

    const health = await fetch(`http://127.0.0.1:${apiPort}/api/health`);
    const body = (await health.json()) as { ok: boolean; projectRoot: string };
    expect(body.ok).toBe(true);
    expect(body.projectRoot).toBe(tmpDir);

    const ws = new WebSocket(`ws://127.0.0.1:${apiPort}/ws/pi`);
    const first = await new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      const t = setTimeout(() => reject(new Error("ws timeout")), 10_000);
      ws.once("close", () => clearTimeout(t));
    });
    const ev = JSON.parse(first) as { type: string };
    expect(ev.type).toBe("sandbox");
    ws.close();

    if (stderr.toLowerCase().includes("error") && !stderr.includes("RiverOfPain server")) {
      // Surface subprocess problems without hiding assertion failures
      console.error("server stderr:\n", stderr);
    }
  }, 60_000);

  it("Vite dev + backend: /api/health via proxy and WebSocket on API port (browser-shaped)", async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-e2e-vite-"));
    writeFixtureProject(tmpDir);

    const apiPort = await getFreePort();
    const vitePort = await getFreePort();

    const tsxCli = resolveHoistedTool(path.join("tsx", "dist", "cli.mjs"));
    const viteBin = resolveHoistedTool(path.join("vite", "bin", "vite.js"));

    const serverChild = spawn(process.execPath, [tsxCli, "src/index.ts"], {
      cwd: serverPkgRoot,
      env: {
        ...process.env,
        PORT: String(apiPort),
        RIVEROFPAIN_PROJECT_ROOT: tmpDir,
        RIVEROFPAIN_WS_STUB: "1",
        RIVEROFPAIN_PI_CAPTURE: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(serverChild);

    await waitForHttpOk(`http://127.0.0.1:${apiPort}/api/health`, {
      timeoutMs: 20_000,
    });

    const viteChild = spawn(
      process.execPath,
      [
        viteBin,
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(vitePort),
        "--strictPort",
      ],
      {
        cwd: webPkgRoot,
        env: {
          ...process.env,
          /** Must match vite.config.ts proxy target for this subprocess. */
          RIVEROFPAIN_E2E_API_PORT: String(apiPort),
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    children.push(viteChild);

    let viteErr = "";
    viteChild.stderr?.on("data", (c: Buffer) => {
      viteErr += c.toString("utf8");
    });

    await waitForHttpOk(`http://127.0.0.1:${vitePort}/api/health`, {
      timeoutMs: 45_000,
    });

    const proxied = await fetch(`http://127.0.0.1:${vitePort}/api/health`);
    expect(proxied.ok).toBe(true);
    const proxiedBody = (await proxied.json()) as { projectRoot: string };
    expect(proxiedBody.projectRoot).toBe(tmpDir);

    // Same URL shape the web client uses in dev (direct to API port, not via Vite WS proxy)
    const ws = new WebSocket(`ws://127.0.0.1:${apiPort}/ws/pi`);
    const first = await new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      const t = setTimeout(() => reject(new Error("ws timeout")), 10_000);
      ws.once("close", () => clearTimeout(t));
    });
    expect(JSON.parse(first).type).toBe("sandbox");
    ws.close();

    if (viteErr && viteErr.includes("error")) {
      console.error("vite stderr:\n", viteErr);
    }
  }, 120_000);

  it("root `npm run dev` exposes /api/health through Vite (same as human workflow)", async () => {
    const apiPort = await getFreePort();
    const vitePort = await getFreePort();

    const npmChild = spawn("npm", ["run", "dev"], {
      cwd: repoRoot,
      env: {
        ...process.env,
        PORT: String(apiPort),
        /** Align Vite proxy in packages/web with this API port (default is 3847). */
        RIVEROFPAIN_E2E_API_PORT: String(apiPort),
        VITE_API_PORT: String(apiPort),
        /** Random Vite port so e2e does not fight default 5173. */
        VITE_DEV_PORT: String(vitePort),
        /** Avoid spawning Pi during WS open in this smoke test. */
        RIVEROFPAIN_WS_STUB: "1",
        RIVEROFPAIN_PI_CAPTURE: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    children.push(npmChild);

    let combined = "";
    const log = (c: Buffer) => {
      combined += c.toString("utf8");
      if (combined.length > 20_000) combined = combined.slice(-20_000);
    };
    npmChild.stdout?.on("data", log);
    npmChild.stderr?.on("data", log);

    try {
      await waitForHttpOk(`http://127.0.0.1:${vitePort}/api/health`, {
        timeoutMs: 120_000,
      });
    } catch (e) {
      console.error("--- npm run dev log tail ---\n", combined.slice(-8000));
      throw e;
    }

    const proxied = await fetch(`http://127.0.0.1:${vitePort}/api/health`);
    expect(proxied.ok).toBe(true);

    const ws = new WebSocket(`ws://127.0.0.1:${apiPort}/ws/pi`);
    const open = await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("ws open timeout")), 15_000);
      ws.once("open", () => {
        clearTimeout(t);
        resolve();
      });
      ws.once("error", (err) => {
        clearTimeout(t);
        reject(err);
      });
    });
    await open;
    ws.close();
  }, 180_000);
});
