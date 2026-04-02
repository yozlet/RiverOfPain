import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import cors from "cors";
import type { WebSocket } from "ws";
import { WebSocketServer } from "ws";
import { z } from "zod";
import {
  canTransitionTo,
  designTreeSchema,
  orchestratorModeSchema,
  patchNodeStatusSchema,
} from "@riverofpain/shared";
import { objectivesPath, constraintsPath } from "./paths.js";
import {
  loadDesignTree,
  saveDesignTree,
  getNodeById,
} from "./design-store.js";
import { buildOrchestratorMessage } from "./orchestrator/build-prompt.js";
import { PiRpcSession } from "./pi-session.js";

function readObjectivesMarkdown(root: string): string {
  const primary = objectivesPath(root);
  if (fs.existsSync(primary)) {
    return fs.readFileSync(primary, "utf8");
  }
  const legacy = path.join(root, "OUTCOMES.md");
  if (fs.existsSync(legacy)) {
    return fs.readFileSync(legacy, "utf8");
  }
  throw new Error("Neither OBJECTIVES.md nor legacy OUTCOMES.md found");
}

const wsPromptSchema = z.object({
  type: z.literal("prompt"),
  message: z.string().min(1),
  orchestratorMode: orchestratorModeSchema.default("raw"),
  designNodeId: z.string().nullable().optional(),
});

/**
 * Build HTTP + WebSocket server for RiverOfPain (does not call listen).
 * Set `RIVEROFPAIN_WS_STUB=1` in tests to skip spawning Pi.
 */
export function createRiverOfPainHttpServer(projectRoot: string): http.Server {
  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, projectRoot });
  });

  app.get("/api/objectives", (_req, res) => {
    try {
      const content = readObjectivesMarkdown(projectRoot);
      res.json({ content });
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.put("/api/objectives", (req, res) => {
    const body = z.object({ content: z.string() }).safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.flatten() });
      return;
    }
    fs.writeFileSync(objectivesPath(projectRoot), body.data.content, "utf8");
    res.json({ ok: true });
  });

  app.get("/api/constraints", (_req, res) => {
    try {
      const content = fs.readFileSync(constraintsPath(projectRoot), "utf8");
      res.json({ content });
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.put("/api/constraints", (req, res) => {
    const body = z.object({ content: z.string() }).safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.flatten() });
      return;
    }
    fs.writeFileSync(constraintsPath(projectRoot), body.data.content, "utf8");
    res.json({ ok: true });
  });

  app.get("/api/design-tree", (_req, res) => {
    try {
      const tree = loadDesignTree(projectRoot);
      res.json(tree);
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.put("/api/design-tree", (req, res) => {
    const parsed = designTreeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      saveDesignTree(projectRoot, parsed.data);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.patch("/api/design-nodes/:id/status", (req, res) => {
    const id = req.params.id;
    const body = patchNodeStatusSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.flatten() });
      return;
    }
    const tree = loadDesignTree(projectRoot);
    const node = getNodeById(tree, id);
    if (!node) {
      res.status(404).json({ error: "Node not found" });
      return;
    }
    if (!canTransitionTo(node.status, body.data.status)) {
      res.status(400).json({
        error: `Invalid gate transition ${node.status} → ${body.data.status}`,
      });
      return;
    }
    node.status = body.data.status;
    saveDesignTree(projectRoot, tree);
    res.json({ ok: true, node });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    if (url.startsWith("/ws/pi")) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on("connection", (ws: WebSocket) => {
    const send = (obj: unknown) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(obj));
      }
    };

    if (process.env.RIVEROFPAIN_WS_STUB === "1") {
      send({
        type: "sandbox",
        sessionId: "stub",
        mode: "workspace",
        cwd: projectRoot,
      });
      ws.on("message", (data) => {
        let raw: unknown;
        try {
          raw = JSON.parse(String(data));
        } catch {
          send({ type: "error", message: "Invalid JSON" });
          return;
        }
        const parsed = wsPromptSchema.safeParse(raw);
        if (!parsed.success) {
          send({
            type: "error",
            message: "Expected prompt message",
            detail: parsed.error.flatten(),
          });
          return;
        }
        send({ type: "stub_ack", orchestratorMode: parsed.data.orchestratorMode });
      });
      return;
    }

    let session: PiRpcSession | null = null;

    session = new PiRpcSession(projectRoot, (ev) => {
      send(ev);
    });
    session.start();

    ws.on("message", (data) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        send({ type: "error", message: "Invalid JSON" });
        return;
      }

      const parsed = wsPromptSchema.safeParse(raw);
      if (!parsed.success) {
        send({
          type: "error",
          message: "Expected prompt message",
          detail: parsed.error.flatten(),
        });
        return;
      }

      const { message, orchestratorMode, designNodeId } = parsed.data;
      const tree = loadDesignTree(projectRoot);
      const objectivesMd = readObjectivesMarkdown(projectRoot);
      const constraintsMd = fs.readFileSync(constraintsPath(projectRoot), "utf8");

      if (orchestratorMode === "implement") {
        const nid = designNodeId ?? null;
        if (!nid) {
          send({
            type: "error",
            message: "implement mode requires designNodeId",
          });
          return;
        }
        const node = getNodeById(tree, nid);
        if (!node) {
          send({ type: "error", message: "designNodeId not found" });
          return;
        }
        if (node.status !== "ready_for_impl") {
          send({
            type: "error",
            message: `Node must be ready_for_impl (currently ${node.status})`,
          });
          return;
        }
      }

      const finalMessage =
        orchestratorMode === "raw"
          ? message
          : buildOrchestratorMessage({
              objectivesMarkdown: objectivesMd,
              constraintsMarkdown: constraintsMd,
              mode: orchestratorMode,
              tree,
              designNodeId: designNodeId ?? null,
              userMessage: message,
            });

      const id = `rp-${Date.now()}`;
      session?.sendRpc({
        id,
        type: "prompt",
        message: finalMessage,
      });
    });

    ws.on("close", () => {
      session?.dispose();
      session = null;
    });
  });

  return httpServer;
}
