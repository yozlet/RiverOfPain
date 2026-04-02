import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";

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

/** Stable id so each project’s copy sandboxes live under os.tmpdir(), not inside the repo. */
function copySandboxRoot(projectRoot: string): string {
  const key = createHash("sha256")
    .update(path.resolve(projectRoot))
    .digest("hex")
    .slice(0, 16);
  return path.join(os.tmpdir(), "riverofpain-sandboxes", key);
}

export function copySandboxDir(projectRoot: string, sessionId: string): string {
  return path.join(copySandboxRoot(projectRoot), sessionId);
}

/**
 * Prepare directory Pi should use as cwd.
 * - workspace: project root
 * - copy: fresh tree under os.tmpdir()/riverofpain-sandboxes/<projectKey>/<id>/
 *   (must not live under projectRoot — Node forbids cpSync into a descendant of the source.)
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
  const base = copySandboxDir(projectRoot, sessionId);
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
  const dir = copySandboxDir(projectRoot, sessionId);
  fs.rmSync(dir, { recursive: true, force: true });
}
