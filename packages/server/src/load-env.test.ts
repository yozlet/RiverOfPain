import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadProjectEnv } from "./load-env.js";

describe("loadProjectEnv", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-env-"));
    delete process.env.RIVEROFPAIN_TEST_DOTENV;
  });

  afterEach(() => {
    delete process.env.RIVEROFPAIN_TEST_DOTENV;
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
});
