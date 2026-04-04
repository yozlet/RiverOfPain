import fs from "node:fs";
import path from "node:path";
import type { IssuesFile } from "@riverofpain/shared";
import { issuesFileSchema } from "@riverofpain/shared";
import { issuesPath, stateDir } from "./paths.js";

const emptyFile: IssuesFile = { issues: [] };

export function loadIssues(projectRoot: string): IssuesFile {
  const p = issuesPath(projectRoot);
  if (!fs.existsSync(p)) {
    return { ...emptyFile };
  }
  try {
    const raw = fs.readFileSync(p, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    const r = issuesFileSchema.safeParse(parsed);
    if (!r.success) return { ...emptyFile };
    return r.data;
  } catch {
    return { ...emptyFile };
  }
}

export function saveIssues(projectRoot: string, data: IssuesFile): void {
  const dir = stateDir(projectRoot);
  fs.mkdirSync(dir, { recursive: true });
  const p = issuesPath(projectRoot);
  const parsed = issuesFileSchema.parse(data);
  fs.writeFileSync(p, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
}

/** Read last `maxBytes` of a file under project root (for scoped log tail). */
export function readTailUnderRoot(
  projectRoot: string,
  relPath: string,
  maxBytes: number,
): { ok: true; content: string } | { ok: false; error: string } {
  const root = path.resolve(projectRoot);
  const joined = path.resolve(root, relPath);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (joined !== root && !joined.startsWith(rootWithSep)) {
    return { ok: false, error: "Path escapes project root" };
  }
  if (!fs.existsSync(joined) || !fs.statSync(joined).isFile()) {
    return { ok: false, error: "Not a file or does not exist" };
  }
  const stat = fs.statSync(joined);
  const size = stat.size;
  const start = size > maxBytes ? size - maxBytes : 0;
  const fd = fs.openSync(joined, "r");
  try {
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    return { ok: true, content: buf.toString("utf8") };
  } finally {
    fs.closeSync(fd);
  }
}
