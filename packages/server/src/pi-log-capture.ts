import fs from "node:fs";
import path from "node:path";
import type { PiClientEvent } from "./pi-session.js";

function captureDisabled(): boolean {
  return process.env.RIVEROFPAIN_PI_CAPTURE === "0";
}

function maxCaptureBytes(): number {
  const n = Number(process.env.RIVEROFPAIN_PI_CAPTURE_MAX_BYTES ?? 2_097_152);
  return Number.isFinite(n) && n >= 65_536 ? n : 2_097_152;
}

/** Project-root log file; `*.log` is gitignored in this repo. */
export function piCapturePath(projectRoot: string): string {
  return path.join(projectRoot, "pi-capture.log");
}

function formatEvent(ev: PiClientEvent): string {
  const ts = new Date().toISOString();
  switch (ev.type) {
    case "pi_line":
      return `[${ts}] [stdout] ${ev.line}\n`;
    case "pi_stderr":
      return `[${ts}] [stderr] ${ev.data.replace(/\r?\n/g, "\\n ")}\n`;
    case "sandbox":
      return `[${ts}] [sandbox] mode=${ev.mode} cwd=${ev.cwd} session=${ev.sessionId}\n`;
    case "error":
      return `[${ts}] [session-error] ${ev.message}\n`;
    default:
      return `[${ts}] [unknown] ${JSON.stringify(ev)}\n`;
  }
}

function trimFileHead(logPath: string, maxBytes: number): void {
  try {
    const st = fs.statSync(logPath);
    if (st.size <= maxBytes) return;
    const buf = fs.readFileSync(logPath);
    const keep = Math.floor(maxBytes / 2);
    const slice = buf.subarray(buf.length - keep);
    const note = Buffer.from(
      `…[RiverOfPain truncated log to last ${keep} bytes]\n`,
      "utf8",
    );
    fs.writeFileSync(logPath, Buffer.concat([note, slice]));
  } catch {
    /* ignore */
  }
}

/**
 * Append a Pi RPC event to `pi-capture.log` under the project root for offline diagnosis
 * (e.g. share or @-mention the file in Cursor). Disable with `RIVEROFPAIN_PI_CAPTURE=0`.
 */
export function appendPiCapture(projectRoot: string, ev: PiClientEvent): void {
  if (captureDisabled()) return;
  const p = piCapturePath(projectRoot);
  try {
    fs.appendFileSync(p, formatEvent(ev), "utf8");
    trimFileHead(p, maxCaptureBytes());
  } catch {
    /* ignore disk / permission errors */
  }
}

/** Echo Pi stderr to the server process stderr (visible in `npm run dev`). Off if `RIVEROFPAIN_PI_STDERR_TO_CONSOLE=0`. */
export function mirrorPiStderrToConsole(ev: PiClientEvent): void {
  if (process.env.RIVEROFPAIN_PI_STDERR_TO_CONSOLE === "0") return;
  if (ev.type !== "pi_stderr" || !ev.data) return;
  process.stderr.write(ev.data);
}
