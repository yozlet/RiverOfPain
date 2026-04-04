import { EventEmitter } from "node:events";
import util from "node:util";

const emitter = new EventEmitter();
emitter.setMaxListeners(200);

let installed = false;

function formatArgs(args: unknown[]): string {
  return args
    .map((a) => (typeof a === "string" ? a : util.inspect(a, { depth: 3 })))
    .join(" ");
}

/**
 * Forward `console.error` (once) so diagnostics WebSocket clients can see server-side problems.
 */
export function installConsoleErrorForward(): void {
  if (installed) return;
  installed = true;
  const orig = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    orig(...args);
    try {
      emitter.emit("line", formatArgs(args));
    } catch {
      /* ignore */
    }
  };
}

export function emitServerDiagnosticLine(line: string): void {
  try {
    emitter.emit("line", line);
  } catch {
    /* ignore */
  }
}

export function onServerDiagnosticLine(cb: (line: string) => void): () => void {
  emitter.on("line", cb);
  return () => emitter.off("line", cb);
}
