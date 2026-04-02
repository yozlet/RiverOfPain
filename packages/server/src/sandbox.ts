import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { stateDir } from "./paths.js";

export type SandboxMode = "copy" | "workspace";

const EXCLUDE_TOP = new Set([
  "node_modules",
  ".git",
  ".riverofpain",
  "dist",
  "build",
  ".DS_Store",
]);

export function getSandboxMode(): SandboxMode {
  const m = process.env.SANDBOX_MODE?.toLowerCase();
  if (m === "workspace") return "workspace";
  return "copy";
}

export function newSessionId(): string {
  return randomBytes(8).toString("hex");
}

/**
 * Prepare directory Pi should use as cwd.
 * - workspace: project root
 * - copy: fresh tree under .riverofpain/sandboxes/<id>/
 */
export function prepareSandbox(projectRoot: string): {
  cwd: string;
  sessionId: string;
  mode: SandboxMode;
} {
  const mode = getSandboxMode();
  if (mode === "workspace") {
    return { cwd: projectRoot, sessionId: "workspace", mode };
  }
  const sessionId = newSessionId();
  const base = path.join(stateDir(projectRoot), "sandboxes", sessionId);
  fs.mkdirSync(base, { recursive: true });

  const filter = (src: string): boolean => {
    const rel = path.relative(projectRoot, src);
    if (!rel || rel === ".") return true;
    const top = rel.split(path.sep)[0] ?? "";
    return !EXCLUDE_TOP.has(top);
  };

  fs.cpSync(projectRoot, base, {
    recursive: true,
    filter: (src) => filter(src),
  });

  return { cwd: base, sessionId, mode };
}

export function cleanupSandbox(projectRoot: string, sessionId: string): void {
  if (sessionId === "workspace") return;
  const dir = path.join(stateDir(projectRoot), "sandboxes", sessionId);
  fs.rmSync(dir, { recursive: true, force: true });
}
