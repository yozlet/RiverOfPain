import path from "node:path";
import { config } from "dotenv";

/**
 * Load `.env` from the project root into `process.env`.
 * Does not override variables already set in the environment (shell, CI, etc.).
 * Missing file is a no-op.
 */
export function loadProjectEnv(projectRoot: string): void {
  config({
    path: path.join(projectRoot, ".env"),
    quiet: true,
  });
}
