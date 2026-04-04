import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  projectHasOcFiles,
  resolveProjectRoot,
} from "./paths.js";

export interface ProjectContext {
  getProjectRoot(): string;
  /** Allowlisted absolute roots; empty means single-project mode (no switching). */
  listAllowlistedRoots(): readonly string[];
  projectSwitchingEnabled(): boolean;
  setActiveProjectRoot(absPath: string): { ok: true } | { ok: false; error: string };
}

function parseAllowlistFromEnv(): string[] {
  const raw = process.env.RIVEROFPAIN_PROJECT_ALLOWLIST?.trim();
  if (!raw) return [];
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    const abs = path.resolve(p);
    if (!fs.existsSync(abs)) continue;
    if (!projectHasOcFiles(abs)) continue;
    out.push(abs);
  }
  return [...new Set(out)];
}

function activeProjectStorePath(): string {
  const override = process.env.RIVEROFPAIN_ACTIVE_PROJECT_STORE?.trim();
  if (override) return path.resolve(override);
  return path.join(os.homedir(), ".riverofpain", "active-project.json");
}

function readPersistedActive(storePath: string): string | null {
  try {
    const raw = fs.readFileSync(storePath, "utf8");
    const j = JSON.parse(raw) as { projectRoot?: string };
    if (typeof j.projectRoot === "string" && j.projectRoot.length > 0) {
      return path.resolve(j.projectRoot);
    }
  } catch {
    /* missing or invalid */
  }
  return null;
}

function writePersistedActive(storePath: string, projectRoot: string): void {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(
    storePath,
    `${JSON.stringify({ projectRoot }, null, 2)}\n`,
    "utf8",
  );
}

function pickInitialFromAllowlist(allowlist: string[]): string {
  if (allowlist.length === 0) {
    throw new Error("allowlist must be non-empty");
  }
  const storePath = activeProjectStorePath();
  const persisted = readPersistedActive(storePath);
  if (persisted && allowlist.includes(persisted)) {
    return persisted;
  }
  const envRoot = process.env.RIVEROFPAIN_PROJECT_ROOT?.trim();
  if (envRoot) {
    const abs = path.resolve(envRoot);
    if (allowlist.includes(abs)) return abs;
  }
  return allowlist[0]!;
}

/**
 * Single fixed root (tests and default single-project installs).
 */
export function createSingleProjectContext(projectRoot: string): ProjectContext {
  const root = path.resolve(projectRoot);
  return {
    getProjectRoot: () => root,
    listAllowlistedRoots: () => [],
    projectSwitchingEnabled: () => false,
    setActiveProjectRoot: () => ({
      ok: false,
      error:
        "Project switching is disabled. Set RIVEROFPAIN_PROJECT_ALLOWLIST to a comma-separated list of absolute project roots.",
    }),
  };
}

/**
 * Reads `RIVEROFPAIN_PROJECT_ALLOWLIST`. When set to at least one valid root, the user can switch
 * active project in the UI; choice is persisted under `~/.riverofpain/active-project.json` unless
 * `RIVEROFPAIN_ACTIVE_PROJECT_STORE` points to another file.
 */
export function createProjectContext(): ProjectContext {
  const allowlist = parseAllowlistFromEnv();
  let currentRoot =
    allowlist.length > 0 ? pickInitialFromAllowlist(allowlist) : resolveProjectRoot();

  return {
    getProjectRoot: () => currentRoot,
    listAllowlistedRoots: () => allowlist,
    projectSwitchingEnabled: () => allowlist.length > 0,
    setActiveProjectRoot: (absPath: string) => {
      if (allowlist.length === 0) {
        return {
          ok: false,
          error:
            "Set RIVEROFPAIN_PROJECT_ALLOWLIST to enable switching between projects.",
        };
      }
      const resolved = path.resolve(absPath);
      if (!allowlist.includes(resolved)) {
        return { ok: false, error: "Project is not in the allowlist." };
      }
      if (!projectHasOcFiles(resolved)) {
        return { ok: false, error: "Directory is not a valid RiverOfPain project root." };
      }
      currentRoot = resolved;
      writePersistedActive(activeProjectStorePath(), currentRoot);
      return { ok: true };
    },
  };
}
