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
import {
  appendPiCapture,
  mirrorPiStderrToConsole,
} from "./pi-log-capture.js";
import { PiSession, type PiClientEvent } from "./pi-session.js";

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

const wsPiRpcSchema = z.object({
  type: z.literal("pi_rpc"),
  requestId: z.string().min(1).max(256),
  rpc: z.discriminatedUnion("type", [
    z.object({ type: z.literal("get_available_models") }),
    z.object({ type: z.literal("get_state") }),
    z.object({
      type: z.literal("set_model"),
      provider: z.string().min(1),
      modelId: z.string().min(1),
    }),
  ]),
});

const wsAbortSchema = z.object({
  type: z.literal("abort"),
});

const wsPiClientMessageSchema = z.discriminatedUnion("type", [
  wsPromptSchema,
  wsPiRpcSchema,
  wsAbortSchema,
]);

/** Pi stdout JSONL line that is an RPC response with correlatable `id`. */
function parsePiRpcResponseLine(
  line: string,
): { id: string; response: Record<string, unknown> } | null {
  try {
    const obj = JSON.parse(line) as Record<string, unknown>;
    if (obj.type !== "response" || typeof obj.id !== "string" || !obj.id) {
      return null;
    }
    return { id: obj.id, response: obj };
  } catch {
    return null;
  }
}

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
    const root = ctx.getProjectRoot();
    const expectedPath = objectivesPath(root);
    try {
      const content = readObjectivesMarkdown(root);
      res.json({ content });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const missing = msg.includes("Neither OBJECTIVES");
      res.status(missing ? 404 : 500).json({
        error: msg,
        code: missing ? "OBJECTIVES_FILE_MISSING" : "OBJECTIVES_READ_FAILED",
        details: { expectedPath, projectRoot: root },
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
    const root = ctx.getProjectRoot();
    const p = constraintsPath(root);
    try {
      const content = fs.readFileSync(p, "utf8");
      res.json({ content });
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      const missing = err.code === "ENOENT";
      res.status(missing ? 404 : 500).json({
        error: e instanceof Error ? e.message : String(e),
        code: missing ? "CONSTRAINTS_FILE_MISSING" : "CONSTRAINTS_READ_FAILED",
        details: { path: p, projectRoot: root },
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

    const pendingRpcRequestIds = new Set<string>();

    const relayFromPi = (ev: PiClientEvent) => {
      appendPiCapture(ctx.getProjectRoot(), ev);
      mirrorPiStderrToConsole(ev);
      if (ev.type === "pi_line") {
        const rpcParsed = parsePiRpcResponseLine(ev.line);
        if (rpcParsed && pendingRpcRequestIds.has(rpcParsed.id)) {
          pendingRpcRequestIds.delete(rpcParsed.id);
          send({
            type: "pi_rpc_result",
            requestId: rpcParsed.id,
            response: rpcParsed.response,
          });
          return;
        }
        try {
          const event: unknown = JSON.parse(ev.line);
          send({ type: "pi_event", event });
        } catch {
          send({ type: "pi_unparsed_line", line: ev.line });
        }
        return;
      }
      send(ev);
    };

    if (process.env.RIVEROFPAIN_WS_STUB === "1") {
      relayFromPi({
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
          relayFromPi({ type: "error", message: "Invalid JSON" });
          return;
        }
        const parsed = wsPiClientMessageSchema.safeParse(raw);
        if (!parsed.success) {
          relayFromPi({
            type: "error",
            message: "Expected prompt, abort, or pi_rpc message",
          });
          return;
        }
        if (parsed.data.type === "pi_rpc") {
          const { requestId, rpc } = parsed.data;
          pendingRpcRequestIds.add(requestId);
          if (rpc.type === "get_available_models") {
            send({
              type: "pi_rpc_result",
              requestId,
              response: {
                type: "response",
                id: requestId,
                command: "get_available_models",
                success: true,
                data: {
                  models: [
                    {
                      provider: "stub",
                      id: "stub-model",
                      name: "Stub model (test)",
                      api: "openai-completions",
                      baseUrl: "https://example.invalid",
                      reasoning: false,
                      input: ["text"],
                      cost: {
                        input: 0,
                        output: 0,
                        cacheRead: 0,
                        cacheWrite: 0,
                      },
                      contextWindow: 128000,
                      maxTokens: 8192,
                    },
                  ],
                },
              },
            });
            pendingRpcRequestIds.delete(requestId);
            return;
          }
          if (rpc.type === "get_state") {
            send({
              type: "pi_rpc_result",
              requestId,
              response: {
                type: "response",
                id: requestId,
                command: "get_state",
                success: true,
                data: {
                  model: {
                    provider: "stub",
                    id: "stub-model",
                    name: "Stub model (test)",
                    api: "openai-completions",
                    baseUrl: "https://example.invalid",
                    reasoning: false,
                    input: ["text"],
                    cost: {
                      input: 0,
                      output: 0,
                      cacheRead: 0,
                      cacheWrite: 0,
                    },
                    contextWindow: 128000,
                    maxTokens: 8192,
                  },
                  thinkingLevel: "off",
                  isStreaming: false,
                  isCompacting: false,
                  steeringMode: "all",
                  followUpMode: "all",
                  sessionFile: undefined,
                  sessionId: "stub-session",
                  sessionName: undefined,
                  autoCompactionEnabled: true,
                  messageCount: 0,
                  pendingMessageCount: 0,
                },
              },
            });
            pendingRpcRequestIds.delete(requestId);
            return;
          }
          if (rpc.type === "set_model") {
            send({
              type: "pi_rpc_result",
              requestId,
              response: {
                type: "response",
                id: requestId,
                command: "set_model",
                success: true,
                data: {
                  provider: rpc.provider,
                  id: rpc.modelId,
                  name: rpc.modelId,
                  api: "openai-completions",
                  baseUrl: "https://example.invalid",
                  reasoning: false,
                  input: ["text"],
                  cost: {
                    input: 0,
                    output: 0,
                    cacheRead: 0,
                    cacheWrite: 0,
                  },
                  contextWindow: 128000,
                  maxTokens: 8192,
                },
              },
            });
            pendingRpcRequestIds.delete(requestId);
            return;
          }
          pendingRpcRequestIds.delete(requestId);
          return;
        }
        if (parsed.data.type === "abort") {
          send({ type: "pi_event", event: { type: "agent_end" } });
          return;
        }
        send({ type: "stub_ack", orchestratorMode: parsed.data.orchestratorMode });
      });
      ws.on("close", () => {
        pendingRpcRequestIds.clear();
      });
      return;
    }

    let session: PiSession | null = null;

    session = new PiSession(ctx.getProjectRoot(), relayFromPi);
    session.start();

    ws.on("message", (data) => {
      let raw: unknown;
      try {
        raw = JSON.parse(String(data));
      } catch {
        send({ type: "error", message: "Invalid JSON" });
        return;
      }

      const parsed = wsPiClientMessageSchema.safeParse(raw);
      if (!parsed.success) {
        send({
          type: "error",
          message: "Expected prompt, abort, or pi_rpc message",
          detail: parsed.error.flatten(),
        });
        return;
      }

      if (parsed.data.type === "pi_rpc") {
        const { requestId, rpc } = parsed.data;
        pendingRpcRequestIds.add(requestId);
        session?.sendRpc({ id: requestId, ...rpc });
        return;
      }

      if (parsed.data.type === "abort") {
        session?.sendRpc({ type: "abort" });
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
      pendingRpcRequestIds.clear();
      session?.dispose();
      session = null;
    });
  });

  return httpServer;
}
