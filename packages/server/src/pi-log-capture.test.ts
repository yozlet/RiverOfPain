import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { appendPiCapture, piCapturePath } from "./pi-log-capture.js";

describe("appendPiCapture", () => {
  let dir = "";
  const prev = process.env.RIVEROFPAIN_PI_CAPTURE;

  afterEach(() => {
    if (prev === undefined) delete process.env.RIVEROFPAIN_PI_CAPTURE;
    else process.env.RIVEROFPAIN_PI_CAPTURE = prev;
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
      dir = "";
    }
  });

  it("writes stdout and stderr lines to pi-capture.log", () => {
    delete process.env.RIVEROFPAIN_PI_CAPTURE;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-cap-"));
    appendPiCapture(dir, { type: "sandbox", sessionId: "s", mode: "workspace", cwd: "/x" });
    appendPiCapture(dir, { type: "pi_stderr", data: "err line\n" });
    appendPiCapture(dir, { type: "pi_line", line: "ok" });
    const p = piCapturePath(dir);
    const text = fs.readFileSync(p, "utf8");
    expect(text).toContain("[sandbox]");
    expect(text).toContain("[stderr]");
    expect(text).toContain("err line");
    expect(text).toContain("[stdout]");
    expect(text).toContain("ok");
  });

  it("no-op when RIVEROFPAIN_PI_CAPTURE=0", () => {
    process.env.RIVEROFPAIN_PI_CAPTURE = "0";
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "rop-cap2-"));
    appendPiCapture(dir, { type: "pi_line", line: "x" });
    expect(fs.existsSync(piCapturePath(dir))).toBe(false);
  });
});
