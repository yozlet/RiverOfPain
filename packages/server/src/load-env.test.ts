import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LLM_ENV_KEYS, loadProjectEnv } from "./load-env.js";

describe("loadProjectEnv", () => {
  let dir: string;
  const savedLlm: Partial<Record<(typeof LLM_ENV_KEYS)[number], string | undefined>> =
    {};

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-env-"));
    delete process.env.RIVEROFPAIN_TEST_DOTENV;
    delete process.env.RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE;
    for (const k of LLM_ENV_KEYS) {
      savedLlm[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    delete process.env.RIVEROFPAIN_TEST_DOTENV;
    delete process.env.RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE;
    for (const k of LLM_ENV_KEYS) {
      const v = savedLlm[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("loads variables from project .env into process.env", () => {
    fs.writeFileSync(
      path.join(dir, ".env"),
      "RIVEROFPAIN_TEST_DOTENV=from-file\n",
      "utf8",
    );
    loadProjectEnv(dir);
    expect(process.env.RIVEROFPAIN_TEST_DOTENV).toBe("from-file");
  });

  it("does not override an existing process.env value", () => {
    process.env.RIVEROFPAIN_TEST_DOTENV = "preset";
    fs.writeFileSync(
      path.join(dir, ".env"),
      "RIVEROFPAIN_TEST_DOTENV=from-file\n",
      "utf8",
    );
    loadProjectEnv(dir);
    expect(process.env.RIVEROFPAIN_TEST_DOTENV).toBe("preset");
  });

  it("overrides OPENAI_BASE_URL from file even when preset in shell", () => {
    process.env.OPENAI_API_KEY = "sk-shell";
    process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
    fs.writeFileSync(
      path.join(dir, ".env"),
      "OPENAI_BASE_URL=https://gateway.example/v1\n",
      "utf8",
    );
    loadProjectEnv(dir);
    expect(process.env.OPENAI_API_KEY).toBe("sk-shell");
    expect(process.env.OPENAI_BASE_URL).toBe("https://gateway.example/v1");
  });

  it("overrides OPENAI_API_KEY from file when file defines it", () => {
    process.env.OPENAI_API_KEY = "sk-shell";
    fs.writeFileSync(
      path.join(dir, ".env"),
      "OPENAI_API_KEY=sk-from-file\nOPENAI_BASE_URL=https://z.example/v1\n",
      "utf8",
    );
    loadProjectEnv(dir);
    expect(process.env.OPENAI_API_KEY).toBe("sk-from-file");
    expect(process.env.OPENAI_BASE_URL).toBe("https://z.example/v1");
  });

  it("skips LLM override when RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE=1", () => {
    process.env.RIVEROFPAIN_SKIP_LLM_ENV_OVERRIDE = "1";
    process.env.OPENAI_BASE_URL = "https://api.openai.com/v1";
    fs.writeFileSync(
      path.join(dir, ".env"),
      "OPENAI_BASE_URL=https://gateway.example/v1\n",
      "utf8",
    );
    loadProjectEnv(dir);
    expect(process.env.OPENAI_BASE_URL).toBe("https://api.openai.com/v1");
  });
});
