import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createRiverOfPainHttpServer } from "./create-http-server.js";
import {
  createProjectContext,
  createSingleProjectContext,
} from "./project-context.js";

function writeFixtureProject(dir: string): void {
  fs.writeFileSync(
    path.join(dir, "OBJECTIVES.md"),
    "# Test objectives\n\n| ID | x |\n|--|--|\n| **O1** | test |\n",
    "utf8",
  );
  fs.writeFileSync(
    path.join(dir, "CONSTRAINTS.md"),
    "# Test constraints\n\nHard rules here.\n",
    "utf8",
  );
}

describe("RiverOfPain HTTP + WebSocket", () => {
  let tmpDir: string;
  let server: ReturnType<typeof createRiverOfPainHttpServer>;
  let port: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-test-"));
    writeFixtureProject(tmpDir);
    process.env.RIVEROFPAIN_WS_STUB = "1";
    process.env.RIVEROFPAIN_PI_CAPTURE = "0";
    server = createRiverOfPainHttpServer(createSingleProjectContext(tmpDir));
    await new Promise<void>((resolve) => {
      server.listen(0, () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("expected numeric port");
    }
    port = addr.port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.RIVEROFPAIN_WS_STUB;
    delete process.env.RIVEROFPAIN_PI_CAPTURE;
  });

  it("GET /api/health returns project root", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as { ok: boolean; projectRoot: string };
    expect(body.ok).toBe(true);
    expect(body.projectRoot).toBe(tmpDir);
  });

  it("WebSocket /ws/pi upgrades and accepts prompt messages (stub Pi)", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/pi`);

    const first = await new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      const t = setTimeout(() => reject(new Error("ws timeout")), 5000);
      ws.once("close", () => clearTimeout(t));
    });

    const ev = JSON.parse(first) as { type: string; sessionId?: string };
    expect(ev.type).toBe("sandbox");
    expect(ev.sessionId).toBe("stub");

    const sendPrompt = new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      ws.send(
        JSON.stringify({
          type: "prompt",
          message: "hello",
          orchestratorMode: "raw",
        }),
      );
    });

    const second = JSON.parse(await sendPrompt) as { type: string };
    expect(second.type).toBe("stub_ack");

    const rpcReqId = "test-rpc-models-1";
    const rpcModels = new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      ws.send(
        JSON.stringify({
          type: "pi_rpc",
          requestId: rpcReqId,
          rpc: { type: "get_available_models" },
        }),
      );
    });
    const third = JSON.parse(await rpcModels) as {
      type: string;
      requestId: string;
      response: { success: boolean; command: string; data?: { models?: unknown[] } };
    };
    expect(third.type).toBe("pi_rpc_result");
    expect(third.requestId).toBe(rpcReqId);
    expect(third.response.success).toBe(true);
    expect(third.response.command).toBe("get_available_models");
    expect(third.response.data?.models?.length).toBeGreaterThan(0);

    ws.close();
  });

  it("WebSocket /ws/pi accepts abort (stub emits agent_end)", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/pi`);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("ws timeout")), 5000);
      ws.once("message", () => {
        clearTimeout(t);
        resolve();
      });
      ws.once("error", reject);
    });
    const reply = new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
    });
    ws.send(JSON.stringify({ type: "abort" }));
    const msg = JSON.parse(await reply) as {
      type: string;
      event?: { type: string };
    };
    expect(msg.type).toBe("pi_event");
    expect(msg.event?.type).toBe("agent_end");
    ws.close();
  });

  it("GET /api/projects describes single-project mode", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/projects`);
    expect(res.ok).toBe(true);
    const body = (await res.json()) as {
      activeProjectRoot: string;
      allowlistedProjects: string[];
      projectSwitchingEnabled: boolean;
    };
    expect(body.activeProjectRoot).toBe(tmpDir);
    expect(body.projectSwitchingEnabled).toBe(false);
    expect(body.allowlistedProjects).toEqual([]);
  });

  it("GET /api/issues returns empty when file missing", async () => {
    const res = await fetch(`http://127.0.0.1:${port}/api/issues`);
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({ issues: [] });
  });

  it("PUT /api/issues persists", async () => {
    const payload = {
      issues: [
        {
          id: "1",
          title: "t",
          bodyMarkdown: "",
          status: "open" as const,
          createdAt: "2020-01-01T00:00:00.000Z",
        },
      ],
    };
    const put = await fetch(`http://127.0.0.1:${port}/api/issues`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    expect(put.ok).toBe(true);
    const get = await fetch(`http://127.0.0.1:${port}/api/issues`);
    expect(await get.json()).toEqual(payload);
  });

  it("WebSocket /ws/diagnostics sends server_log", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/diagnostics`);
    const first = await new Promise<string>((resolve, reject) => {
      ws.once("message", (d) => resolve(String(d)));
      ws.once("error", reject);
      const t = setTimeout(() => reject(new Error("ws timeout")), 5000);
      ws.once("close", () => clearTimeout(t));
    });
    const ev = JSON.parse(first) as { type: string; line?: string };
    expect(ev.type).toBe("server_log");
    expect(ev.line).toContain("diagnostics connected");
    ws.close();
  });
});

describe.sequential("allowlisted project switching", () => {
  let tmpA: string;
  let tmpB: string;
  let server: ReturnType<typeof createRiverOfPainHttpServer>;
  let port: number;
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "rop-mp-a-"));
    tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "rop-mp-b-"));
    writeFixtureProject(tmpA);
    writeFixtureProject(tmpB);
    process.env = { ...savedEnv };
    process.env.RIVEROFPAIN_WS_STUB = "1";
    process.env.RIVEROFPAIN_PI_CAPTURE = "0";
    process.env.RIVEROFPAIN_PROJECT_ALLOWLIST = `${tmpA},${tmpB}`;
    process.env.RIVEROFPAIN_ACTIVE_PROJECT_STORE = path.join(tmpA, "store.json");
    delete process.env.RIVEROFPAIN_PROJECT_ROOT;

    server = createRiverOfPainHttpServer(createProjectContext());
    await new Promise<void>((resolve) => {
      server.listen(0, () => resolve());
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      throw new Error("expected numeric port");
    }
    port = addr.port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    process.env = { ...savedEnv };
    fs.rmSync(tmpA, { recursive: true, force: true });
    fs.rmSync(tmpB, { recursive: true, force: true });
  });

  it("lists allowlisted projects and switches active root", async () => {
    const list = await fetch(`http://127.0.0.1:${port}/api/projects`);
    const body = (await list.json()) as {
      activeProjectRoot: string;
      allowlistedProjects: string[];
      projectSwitchingEnabled: boolean;
    };
    expect(body.projectSwitchingEnabled).toBe(true);
    expect(body.allowlistedProjects).toEqual([tmpA, tmpB]);
    expect(body.activeProjectRoot).toBe(tmpA);

    const post = await fetch(`http://127.0.0.1:${port}/api/active-project`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectRoot: tmpB }),
    });
    expect(post.ok).toBe(true);

    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    const h = (await health.json()) as { projectRoot: string };
    expect(h.projectRoot).toBe(tmpB);
  });
});
