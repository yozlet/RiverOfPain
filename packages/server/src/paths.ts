import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function hasProjectMarker(dir: string): boolean {
  return (
    fs.existsSync(path.join(dir, "OBJECTIVES.md")) ||
    fs.existsSync(path.join(dir, "OUTCOMES.md"))
  );
}

/** Resolve monorepo / RiverOfPain project root (contains OBJECTIVES.md or legacy OUTCOMES.md). */
export function resolveProjectRoot(): string {
  const env = process.env.RIVEROFPAIN_PROJECT_ROOT;
  if (env && hasProjectMarker(path.resolve(env))) {
    return path.resolve(env);
  }
  let dir = path.resolve(__dirname, "../../..");
  for (let i = 0; i < 8; i++) {
    if (hasProjectMarker(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(process.cwd());
}

export function objectivesPath(root: string): string {
  return path.join(root, "OBJECTIVES.md");
}

export function constraintsPath(root: string): string {
  return path.join(root, "CONSTRAINTS.md");
}

export function stateDir(root: string): string {
  return path.join(root, ".riverofpain");
}

export function designTreePath(root: string): string {
  return path.join(stateDir(root), "design-tree.json");
}
