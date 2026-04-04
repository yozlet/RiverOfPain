import fs from "node:fs";
import path from "node:path";
import { config, parse } from "dotenv";

/**
 * Keys Pi / common SDKs use for LLM routing. When present in the project `.env` file,
 * they override the same keys in `process.env` so the **project** wins over shell/IDE
 * (fixes custom `OPENAI_BASE_URL` for z.ai etc. being ignored when the shell already set `OPENAI_API_KEY`).
 *
 * Disable with `RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE=1`.
 */
export const LLM_ENV_KEYS = [
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_ORG_ID",
  "ANTHROPIC_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
] as const;

function applyLlmKeysFromFile(envPath: string): void {
  if (process.env.RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE === "1") return;
  if (!fs.existsSync(envPath)) return;
  let raw: string;
  try {
    raw = fs.readFileSync(envPath, "utf8");
  } catch {
    return;
  }
  const parsed = parse(raw);
  for (const key of LLM_ENV_KEYS) {
    const v = parsed[key];
    if (v !== undefined && String(v).trim() !== "") {
      process.env[key] = v;
    }
  }
}

/**
 * Load `.env` from the project root into `process.env`.
 * First pass: standard dotenv (does not override existing variables).
 * Second pass: LLM-related keys listed in `LLM_ENV_KEYS` are **always** taken from the
 * file when the file defines a non-empty value, overriding shell/IDE for those keys only.
 */
export function loadProjectEnv(projectRoot: string): void {
  const envPath = path.join(projectRoot, ".env");
  config({
    path: envPath,
    quiet: true,
  });
  applyLlmKeysFromFile(envPath);
}
