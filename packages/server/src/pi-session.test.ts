import { afterEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shouldUsePiSubprocess, resolveAgentDir } from "./pi-session.js";

describe("shouldUsePiSubprocess", () => {
  const keys = ["RIVEROFPAIN_PI_SUBPROCESS", "PI_EXECUTABLE"] as const;

  afterEach(() => {
    for (const k of keys) delete process.env[k];
  });

  it("is false by default", () => {
    for (const k of keys) delete process.env[k];
    expect(shouldUsePiSubprocess()).toBe(false);
  });

  it("is true when RIVEROFPAIN_PI_SUBPROCESS=1", () => {
    process.env.RIVEROFPAIN_PI_SUBPROCESS = "1";
    expect(shouldUsePiSubprocess()).toBe(true);
  });

  it("is true when PI_EXECUTABLE is set", () => {
    process.env.PI_EXECUTABLE = "/opt/pi";
    expect(shouldUsePiSubprocess()).toBe(true);
  });
});

describe("resolveAgentDir", () => {
  it("falls back to global agent dir when project has no .pi", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-pi-"));
    try {
      const resolved = resolveAgentDir(dir);
      expect(resolved).toMatch(/\.pi[/\\]agent$/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
