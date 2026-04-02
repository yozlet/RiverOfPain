import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { prepareSandbox, cleanupSandbox, type SandboxMode } from "./sandbox.js";
import { stateDir } from "./paths.js";

export type PiClientEvent =
  | { type: "pi_line"; line: string }
  | { type: "pi_stderr"; data: string }
  | { type: "sandbox"; sessionId: string; mode: SandboxMode; cwd: string }
  | { type: "error"; message: string };

function piCommand(): { cmd: string; args: string[] } {
  const exe = process.env.PI_EXECUTABLE?.trim();
  if (exe) {
    const parts = exe.split(/\s+/);
    return { cmd: parts[0]!, args: [...parts.slice(1), "--mode", "rpc"] };
  }
  return {
    cmd: "npx",
    args: ["-y", "@mariozechner/pi-coding-agent", "--", "--mode", "rpc"],
  };
}

/**
 * One Pi RPC subprocess with JSONL framing on stdin/stdout.
 * @see https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/rpc.md
 */
export class PiRpcSession {
  private child: ChildProcessWithoutNullStreams | null = null;
  private stdoutBuf = "";
  private projectRoot: string;
  private cwd: string;
  private sessionId: string;
  private mode: SandboxMode;
  private onEvent: (ev: PiClientEvent) => void;

  constructor(
    projectRoot: string,
    onEvent: (ev: PiClientEvent) => void,
  ) {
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
    const sessionDir = path.join(stateDir(this.projectRoot), "pi-sessions");
    fs.mkdirSync(sessionDir, { recursive: true });
    const { cmd, args } = piCommand();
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
