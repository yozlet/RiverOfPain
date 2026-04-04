import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readTailUnderRoot } from "./issues-store.js";

describe("readTailUnderRoot", () => {
  let dir = "";

  afterEach(() => {
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
      dir = "";
    }
  });

  it("rejects path escape", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-tail-"));
    fs.writeFileSync(path.join(dir, "OBJECTIVES.md"), "x", "utf8");
    fs.writeFileSync(path.join(dir, "CONSTRAINTS.md"), "x", "utf8");
    const r = readTailUnderRoot(dir, "../outside.txt", 100);
    expect(r.ok).toBe(false);
  });

  it("returns tail of file", () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-tail2-"));
    const sub = path.join(dir, "logs");
    fs.mkdirSync(sub, { recursive: true });
    const content = "0123456789".repeat(20);
    fs.writeFileSync(path.join(sub, "app.log"), content, "utf8");
    const r = readTailUnderRoot(dir, "logs/app.log", 50);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.content.length).toBe(50);
      expect(r.content).toBe(content.slice(-50));
    }
  });
});
