import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createProjectContext,
  createSingleProjectContext,
} from "./project-context.js";

function writeProject(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "OBJECTIVES.md"), "# O\n", "utf8");
  fs.writeFileSync(path.join(dir, "CONSTRAINTS.md"), "# C\n", "utf8");
}

describe("createSingleProjectContext", () => {
  it("rejects setActiveProjectRoot", () => {
    const ctx = createSingleProjectContext("/tmp/x");
    expect(ctx.projectSwitchingEnabled()).toBe(false);
    expect(ctx.setActiveProjectRoot("/other").ok).toBe(false);
  });
});

describe("createProjectContext with allowlist", () => {
  let tmpA = "";
  let tmpB = "";
  let storeFile = "";
  const prev = { ...process.env };

  afterEach(() => {
    process.env = { ...prev };
    for (const d of [tmpA, tmpB].filter(Boolean)) {
      try {
        fs.rmSync(d, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    tmpA = "";
    tmpB = "";
    if (storeFile) {
      try {
        fs.rmSync(storeFile, { force: true });
        fs.rmSync(path.dirname(storeFile), { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      storeFile = "";
    }
  });

  it("picks first allowlisted project when nothing persisted", () => {
    tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "rop-pa-"));
    tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "rop-pb-"));
    writeProject(tmpA);
    writeProject(tmpB);
    storeFile = path.join(tmpA, "active-store.json");
    process.env.RIVEROFPAIN_PROJECT_ALLOWLIST = `${tmpA},${tmpB}`;
    process.env.RIVEROFPAIN_ACTIVE_PROJECT_STORE = storeFile;
    delete process.env.RIVEROFPAIN_PROJECT_ROOT;

    const ctx = createProjectContext();
    expect(ctx.getProjectRoot()).toBe(tmpA);
    expect(ctx.listAllowlistedRoots()).toEqual([tmpA, tmpB]);
    expect(ctx.projectSwitchingEnabled()).toBe(true);
  });

  it("persists switch", () => {
    tmpA = fs.mkdtempSync(path.join(os.tmpdir(), "rop-pa2-"));
    tmpB = fs.mkdtempSync(path.join(os.tmpdir(), "rop-pb2-"));
    writeProject(tmpA);
    writeProject(tmpB);
    storeFile = path.join(tmpA, "active-store.json");
    process.env.RIVEROFPAIN_PROJECT_ALLOWLIST = `${tmpA},${tmpB}`;
    process.env.RIVEROFPAIN_ACTIVE_PROJECT_STORE = storeFile;
    delete process.env.RIVEROFPAIN_PROJECT_ROOT;

    const ctx = createProjectContext();
    expect(ctx.setActiveProjectRoot(tmpB).ok).toBe(true);
    expect(ctx.getProjectRoot()).toBe(tmpB);

    const ctx2 = createProjectContext();
    expect(ctx2.getProjectRoot()).toBe(tmpB);
  });
});
