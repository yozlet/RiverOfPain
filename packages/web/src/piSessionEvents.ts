/**
 * Pi session events after which the user prompt is no longer "in flight"
 * for UI purposes (re-enable send, hide working spinner).
 */
export function piEventIndicatesTurnComplete(event: unknown): boolean {
  if (event === null || typeof event !== "object") return false;
  const t = (event as { type?: string }).type;
  if (t === "turn_end" || t === "agent_end") return true;
  if (t === "auto_retry_end") return true;
  if (t === "extension_error") return true;
  return false;
}
