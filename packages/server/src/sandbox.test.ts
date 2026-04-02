import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupSandbox, copySandboxDir, prepareSandbox } from "./sandbox.js";

describe("prepareSandbox (copy mode)", () => {
  let tmpProject: string;

  beforeEach(() => {
    vi.unstubAllEnvs();
    tmpProject = fs.mkdtempSync(path.join(os.tmpdir(), "rop-sb-proj-"));
    fs.writeFileSync(
      path.join(tmpProject, "OBJECTIVES.md"),
      "# T\n\n| ID | x |\n|--|--|\n| **O1** | x |\n",
      "utf8",
    );
    fs.writeFileSync(path.join(tmpProject, "CONSTRAINTS.md"), "# C\n", "utf8");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    if (tmpProject && fs.existsSync(tmpProject)) {
      fs.rmSync(tmpProject, { recursive: true, force: true });
    }
  });

  it("places the copy outside projectRoot so cpSync is valid", () => {
    vi.stubEnv("SANDBOX_MODE", "copy");
    const { cwd, sessionId, mode } = prepareSandbox(tmpProject);
    expect(mode).toBe("copy");
    expect(cwd).toBe(copySandboxDir(tmpProject, sessionId));
    const resolvedCwd = path.resolve(cwd);
    const resolvedProj = path.resolve(tmpProject);
    expect(
      resolvedCwd === resolvedProj ||
        resolvedCwd.startsWith(resolvedProj + path.sep),
    ).toBe(false);
    expect(fs.existsSync(path.join(cwd, "OBJECTIVES.md"))).toBe(true);
    cleanupSandbox(tmpProject, sessionId);
    expect(fs.existsSync(cwd)).toBe(false);
  });
});
