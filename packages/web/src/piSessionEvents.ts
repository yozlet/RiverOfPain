/**
 * Pi session events after which the user prompt is no longer "in flight"
 * for UI purposes (re-enable send, hide working spinner).
 *
 * Uses `agent_end` (not `turn_end`): one agent response can include multiple
 * model turns, tool runs, and retries; `turn_end` fires between those while
 * the agent may still be working.
 */
export function piEventIndicatesTurnComplete(event: unknown): boolean {
  if (event === null || typeof event !== "object") return false;
  const t = (event as { type?: string }).type;
  if (t === "agent_end") return true;
  if (t === "auto_retry_end") return true;
  if (t === "extension_error") return true;
  return false;
}

/** Clear the Pi composer “working” / Stop state (normal end or abort ack). */
export function piEventClearsPiWorking(event: unknown): boolean {
  if (piEventIndicatesTurnComplete(event)) return true;
  if (event === null || typeof event !== "object") return false;
  const e = event as Record<string, unknown>;
  return e.type === "response" && e.command === "abort";
}

/** Abort RPC returned `success: false` (show ErrorBanner; still clears working state). */
export function piEventIsAbortFailure(event: unknown): boolean {
  if (event === null || typeof event !== "object") return false;
  const e = event as Record<string, unknown>;
  return (
    e.type === "response" &&
    e.command === "abort" &&
    e.success === false
  );
}
