import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createRiverOfPainHttpServer } from "./create-http-server.js";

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
    server = createRiverOfPainHttpServer(tmpDir);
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

    ws.close();
  });
});
