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
  issuesFileSchema,
  orchestratorModeSchema,
  patchNodeStatusSchema,
} from "@riverofpain/shared";
import {
  installConsoleErrorForward,
  onServerDiagnosticLine,
} from "./diagnostic-bus.js";
import { loadProjectEnv } from "./load-env.js";
import {
  loadIssues,
  readTailUnderRoot,
  saveIssues,
} from "./issues-store.js";
import { objectivesPath, constraintsPath } from "./paths.js";
import type { ProjectContext } from "./project-context.js";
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
export function createRiverOfPainHttpServer(ctx: ProjectContext): http.Server {
  installConsoleErrorForward();

  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, projectRoot: ctx.getProjectRoot() });
  });

  app.get("/api/projects", (_req, res) => {
    const allowlistedProjects = [...ctx.listAllowlistedRoots()];
    res.json({
      activeProjectRoot: ctx.getProjectRoot(),
      allowlistedProjects,
      projectSwitchingEnabled: ctx.projectSwitchingEnabled(),
    });
  });

  app.post("/api/active-project", (req, res) => {
    const body = z.object({ projectRoot: z.string().min(1) }).safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ error: body.error.flatten() });
      return;
    }
    const result = ctx.setActiveProjectRoot(body.data.projectRoot);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    loadProjectEnv(ctx.getProjectRoot());
    res.json({ ok: true, projectRoot: ctx.getProjectRoot() });
  });

  app.get("/api/objectives", (_req, res) => {
    try {
      const content = readObjectivesMarkdown(ctx.getProjectRoot());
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
    fs.writeFileSync(objectivesPath(ctx.getProjectRoot()), body.data.content, "utf8");
    res.json({ ok: true });
  });

  app.get("/api/constraints", (_req, res) => {
    try {
      const content = fs.readFileSync(constraintsPath(ctx.getProjectRoot()), "utf8");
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
    fs.writeFileSync(constraintsPath(ctx.getProjectRoot()), body.data.content, "utf8");
    res.json({ ok: true });
  });

  app.get("/api/design-tree", (_req, res) => {
    try {
      const tree = loadDesignTree(ctx.getProjectRoot());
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
      saveDesignTree(ctx.getProjectRoot(), parsed.data);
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
    const tree = loadDesignTree(ctx.getProjectRoot());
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
    saveDesignTree(ctx.getProjectRoot(), tree);
    res.json({ ok: true, node });
  });

  app.get("/api/issues", (_req, res) => {
    try {
      res.json(loadIssues(ctx.getProjectRoot()));
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.put("/api/issues", (req, res) => {
    const parsed = issuesFileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.flatten() });
      return;
    }
    try {
      saveIssues(ctx.getProjectRoot(), parsed.data);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({
        error: e instanceof Error ? e.message : String(e),
      });
    }
  });

  app.get("/api/project-log-tail", (req, res) => {
    const rel = typeof req.query.path === "string" ? req.query.path : "";
    if (!rel || rel.includes("..")) {
      res.status(400).json({ error: "Missing or invalid path query" });
      return;
    }
    const maxRaw = req.query.maxBytes;
    const maxBytes =
      typeof maxRaw === "string" && /^\d+$/.test(maxRaw)
        ? Math.min(Number(maxRaw), 512 * 1024)
        : 16_384;
    const tail = readTailUnderRoot(ctx.getProjectRoot(), rel, maxBytes);
    if (!tail.ok) {
      res.status(400).json({ error: tail.error });
      return;
    }
    res.json({ path: rel, content: tail.content });
  });

  const httpServer = http.createServer(app);
  const wssPi = new WebSocketServer({ noServer: true });
  const wssDiag = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    if (url.startsWith("/ws/pi")) {
      wssPi.handleUpgrade(req, socket, head, (ws) => {
        wssPi.emit("connection", ws, req);
      });
    } else if (url.startsWith("/ws/diagnostics")) {
      wssDiag.handleUpgrade(req, socket, head, (ws) => {
        wssDiag.emit("connection", ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  wssDiag.on("connection", (ws: WebSocket) => {
    const sendLine = (line: string) => {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify({ type: "server_log", line }));
      }
    };
    sendLine(
      `[RiverOfPain] diagnostics connected (active project: ${ctx.getProjectRoot()})`,
    );
    const off = onServerDiagnosticLine(sendLine);
    ws.on("close", () => {
      off();
    });
  });

  wssPi.on("connection", (ws: WebSocket) => {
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
        cwd: ctx.getProjectRoot(),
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

    session = new PiRpcSession(ctx.getProjectRoot(), (ev) => {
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
      const tree = loadDesignTree(ctx.getProjectRoot());
      const objectivesMd = readObjectivesMarkdown(ctx.getProjectRoot());
      const constraintsMd = fs.readFileSync(
        constraintsPath(ctx.getProjectRoot()),
        "utf8",
      );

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
