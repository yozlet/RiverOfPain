import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { loadProjectEnv } from "./load-env.js";
import { prepareSandbox, cleanupSandbox, type SandboxMode } from "./sandbox.js";
import { stateDir } from "./paths.js";
import {
  resolveAgentDir,
  startEmbeddedPiBridge,
} from "./pi-embedded.js";
import type { AgentSessionRuntime } from "@mariozechner/pi-coding-agent";

export type PiClientEvent =
  | { type: "pi_line"; line: string }
  | { type: "pi_stderr"; data: string }
  | { type: "sandbox"; sessionId: string; mode: SandboxMode; cwd: string }
  | { type: "error"; message: string };

/** Opt in to the legacy subprocess bridge (`npx` / `PI_EXECUTABLE`). Default is in-process Pi. */
export function shouldUsePiSubprocess(): boolean {
  if (process.env.RIVEROFPAIN_PI_SUBPROCESS === "1") return true;
  const exe = process.env.PI_EXECUTABLE?.trim();
  return Boolean(exe);
}

function piSubprocessCommand(): { cmd: string; args: string[] } {
  const exe = process.env.PI_EXECUTABLE?.trim();
  if (exe) {
    const parts = exe.split(/\s+/);
    return { cmd: parts[0]!, args: [...parts.slice(1), "--mode", "rpc"] };
  }
  return {
    cmd: "npx",
    args: ["-y", "@mariozechner/pi-coding-agent", "--mode", "rpc"],
  };
}

/**
 * One Pi RPC subprocess with JSONL framing on stdin/stdout.
 * @see https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/rpc.md
 */
class PiSubprocessSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuf = "";
  private projectRoot: string;
  private cwd: string;
  private sessionId: string;
  private mode: SandboxMode;
  private onEvent: (ev: PiClientEvent) => void;

  constructor(projectRoot: string, onEvent: (ev: PiClientEvent) => void) {
    this.projectRoot = projectRoot;
    this.onEvent = onEvent;
    const prep = prepareSandbox(projectRoot);
    this.cwd = prep.cwd;
    this.sessionId = prep.sessionId;
    this.mode = prep.mode;
    this.onEvent({
      type: "sandbox",
      sessionId: prep.sessionId,
      mode: prep.mode,
      cwd: prep.cwd,
    });
  }

  start(): void {
    loadProjectEnv(this.projectRoot);
    const sessionDir = path.join(stateDir(this.projectRoot), "pi-sessions");
    fs.mkdirSync(sessionDir, { recursive: true });
    const { cmd, args } = piSubprocessCommand();
    const fullArgs = [...args, "--session-dir", sessionDir];

    try {
      this.child = spawn(cmd, fullArgs, {
        cwd: this.cwd,
        env: { ...process.env },
        stdio: ["pipe", "pipe", "pipe"],
      }) as ChildProcessWithoutNullStreams;
    } catch (e) {
      this.onEvent({
        type: "error",
        message: e instanceof Error ? e.message : String(e),
      });
      return;
    }

    this.child.on("error", (err) => {
      this.onEvent({ type: "error", message: err.message });
    });

    this.child.stderr.on("data", (chunk: Buffer) => {
      this.onEvent({ type: "pi_stderr", data: chunk.toString("utf8") });
    });

    this.child.stdout.on("data", (chunk: Buffer) => {
      this.stdoutBuf += chunk.toString("utf8");
      let idx: number;
      while ((idx = this.stdoutBuf.indexOf("\n")) >= 0) {
        let line = this.stdoutBuf.slice(0, idx);
        this.stdoutBuf = this.stdoutBuf.slice(idx + 1);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        if (line.length > 0) {
          this.onEvent({ type: "pi_line", line });
        }
      }
    });
  }

  sendRpc(obj: Record<string, unknown>): void {
    if (!this.child?.stdin) {
      this.onEvent({ type: "error", message: "Pi process not running" });
      return;
    }
    const line = JSON.stringify(obj) + "\n";
    this.child.stdin.write(line, "utf8");
  }

  dispose(): void {
    if (this.child && !this.child.killed) {
      try {
        this.child.kill("SIGTERM");
      } catch {
        /* ignore */
      }
    }
    this.child = null;
    cleanupSandbox(this.projectRoot, this.sessionId);
  }
}

class PiEmbeddedSession {
  private projectRoot: string;
  private cwd: string;
  private sessionId: string;
  private mode: SandboxMode;
  private onEvent: (ev: PiClientEvent) => void;
  private initPromise: Promise<void> | null = null;
  private runtime: AgentSessionRuntime | null = null;
  private disposeEmbeddedEvents: (() => void) | null = null;

  constructor(projectRoot: string, onEvent: (ev: PiClientEvent) => void) {
    this.projectRoot = projectRoot;
    this.onEvent = onEvent;
    const prep = prepareSandbox(projectRoot);
    this.cwd = prep.cwd;
    this.sessionId = prep.sessionId;
    this.mode = prep.mode;
    this.onEvent({
      type: "sandbox",
      sessionId: prep.sessionId,
      mode: prep.mode,
      cwd: prep.cwd,
    });
  }

  start(): void {
    this.initPromise = this.bootEmbedded();
  }

  private async bootEmbedded(): Promise<void> {
    loadProjectEnv(this.projectRoot);
    const sessionDir = path.join(stateDir(this.projectRoot), "pi-sessions");
    fs.mkdirSync(sessionDir, { recursive: true });
    const agentDir = resolveAgentDir(this.projectRoot);

    try {
      const { runtime, disposeEvents } = await startEmbeddedPiBridge({
        sandboxCwd: this.cwd,
        agentDir,
        sessionDir,
        emitLine: (line) => {
          const t = line.endsWith("\n") ? line.slice(0, -1) : line;
          if (t.length > 0) this.onEvent({ type: "pi_line", line: t });
        },
      });
      this.runtime = runtime;
      this.disposeEmbeddedEvents = disposeEvents;

      for (const d of runtime.diagnostics) {
        if (d.type === "error") {
          this.onEvent({ type: "error", message: d.message });
        }
      }
      const msg = runtime.modelFallbackMessage;
      if (msg) {
        this.onEvent({ type: "pi_stderr", data: `${msg}\n` });
      }
      if (!runtime.session.model) {
        this.onEvent({
          type: "error",
          message:
            "No Pi model available. Configure API keys or agent models.json — see docs/PI_LLM.md",
        });
      }
    } catch (e) {
      this.onEvent({
        type: "error",
        message:
          e instanceof Error ? e.message : String(e),
      });
    }
  }

  sendRpc(obj: Record<string, unknown>): void {
    void this.dispatchRpc(obj);
  }

  private async dispatchRpc(obj: Record<string, unknown>): Promise<void> {
    if (!this.initPromise) {
      this.onEvent({
        type: "error",
        message: "Pi session not started",
      });
      return;
    }
    await this.initPromise;
    const rt = this.runtime;
    if (!rt) {
      this.onEvent({ type: "error", message: "Pi embedded runtime failed to start" });
      return;
    }

    const id = obj.id as string | undefined;
    const type = obj.type as string | undefined;

    const emitLine = (payload: Record<string, unknown>) => {
      this.onEvent({ type: "pi_line", line: JSON.stringify(payload) });
    };

    if (type === "prompt" && typeof obj.message === "string") {
      const errLine = (message: string) =>
        emitLine({
          id,
          type: "response",
          command: "prompt",
          success: false,
          error: message,
        });
      rt.session
        .prompt(obj.message, { source: "rpc" })
        .catch((e) => errLine(e instanceof Error ? e.message : String(e)));
      emitLine({ id, type: "response", command: "prompt", success: true });
      return;
    }

    if (type === "get_state") {
      const s = rt.session;
      emitLine({
        id,
        type: "response",
        command: "get_state",
        success: true,
        data: {
          model: s.model,
          thinkingLevel: s.thinkingLevel,
          isStreaming: s.isStreaming,
          isCompacting: s.isCompacting,
          steeringMode: s.steeringMode,
          followUpMode: s.followUpMode,
          sessionFile: s.sessionFile,
          sessionId: s.sessionId,
          sessionName: s.sessionName,
          autoCompactionEnabled: s.autoCompactionEnabled,
          messageCount: s.messages.length,
          pendingMessageCount: s.pendingMessageCount,
        },
      });
      return;
    }

    if (type === "get_available_models") {
      try {
        const models = await rt.session.modelRegistry.getAvailable();
        emitLine({
          id,
          type: "response",
          command: "get_available_models",
          success: true,
          data: { models },
        });
      } catch (e) {
        emitLine({
          id,
          type: "response",
          command: "get_available_models",
          success: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
      return;
    }

    if (
      type === "set_model" &&
      typeof obj.provider === "string" &&
      typeof obj.modelId === "string"
    ) {
      try {
        const models = await rt.session.modelRegistry.getAvailable();
        const model = models.find(
          (m) => m.provider === obj.provider && m.id === obj.modelId,
        );
        if (!model) {
          emitLine({
            id,
            type: "response",
            command: "set_model",
            success: false,
            error: `Model not found: ${obj.provider}/${obj.modelId}`,
          });
          return;
        }
        await rt.session.setModel(model);
        emitLine({
          id,
          type: "response",
          command: "set_model",
          success: true,
          data: model,
        });
      } catch (e) {
        emitLine({
          id,
          type: "response",
          command: "set_model",
          success: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
      return;
    }

    if (type === "abort") {
      try {
        await rt.session.abort();
        emitLine({ id, type: "response", command: "abort", success: true });
      } catch (e) {
        emitLine({
          id,
          type: "response",
          command: "abort",
          success: false,
          error: e instanceof Error ? e.message : String(e),
        });
      }
      return;
    }

    emitLine({
      id,
      type: "response",
      command: typeof type === "string" ? type : "unknown",
      success: false,
      error: `Unsupported RPC command for embedded Pi: ${type ?? "(missing type)"}`,
    });
  }

  dispose(): void {
    try {
      this.disposeEmbeddedEvents?.();
      this.disposeEmbeddedEvents = null;
      void this.runtime?.dispose();
    } catch {
      /* ignore */
    }
    this.runtime = null;
    this.initPromise = null;
    cleanupSandbox(this.projectRoot, this.sessionId);
  }
}

/**
 * Pi bridge: default **embedded** `@mariozechner/pi-coding-agent` (no global `pi` CLI).
 * Set `RIVEROFPAIN_PI_SUBPROCESS=1` or `PI_EXECUTABLE` to use the JSON-RPC subprocess instead.
 */
export class PiSession {
  private inner: PiSubprocessSession | PiEmbeddedSession;

  constructor(projectRoot: string, onEvent: (ev: PiClientEvent) => void) {
    this.inner = shouldUsePiSubprocess()
      ? new PiSubprocessSession(projectRoot, onEvent)
      : new PiEmbeddedSession(projectRoot, onEvent);
  }

  start(): void {
    this.inner.start();
  }

  sendRpc(obj: Record<string, unknown>): void {
    this.inner.sendRpc(obj);
  }

  dispose(): void {
    this.inner.dispose();
  }
}

/** @deprecated Use {@link PiSession} */
export const PiRpcSession = PiSubprocessSession;

export { resolveAgentDir } from "./pi-embedded.js";
