/**
 * Turn a parsed Pi session event (from WebSocket `pi_event`) into a log line for the Stream panel.
 */
export function formatPiEventLine(event: unknown): string {
  if (event === null || typeof event !== "object") {
    return String(event);
  }
  const e = event as Record<string, unknown>;
  const t = e.type;
  if (typeof t !== "string") {
    return JSON.stringify(event, null, 2);
  }
  switch (t) {
    case "agent_start":
      return "[agent_start]";
    case "agent_end":
      return "[agent_end]";
    case "turn_start":
      return "[turn_start]";
    case "turn_end":
      return "[turn_end]";
    case "message_start":
      return `[message_start] role=${String((e.message as { role?: string } | undefined)?.role ?? "?")}`;
    case "message_update":
      return `[message_update] role=${String((e.message as { role?: string } | undefined)?.role ?? "?")}`;
    case "message_end":
      return `[message_end] role=${String((e.message as { role?: string } | undefined)?.role ?? "?")}`;
    case "tool_execution_start":
      return `[tool_execution_start] ${String(e.toolName ?? "?")} id=${String(e.toolCallId ?? "")}`;
    case "tool_execution_update":
      return `[tool_execution_update] id=${String(e.toolCallId ?? "")}`;
    case "tool_execution_end":
      return `[tool_execution_end] ${String(e.toolName ?? "?")} id=${String(e.toolCallId ?? "")}`;
    case "queue_update":
      return "[queue_update]";
    case "compaction_start":
      return `[compaction_start] ${String(e.reason ?? "")}`;
    case "compaction_end":
      return "[compaction_end]";
    case "auto_retry_start":
      return `[auto_retry_start] ${String(e.attempt ?? "")}/${String(e.maxAttempts ?? "")}`;
    case "auto_retry_end":
      return `[auto_retry_end] success=${String(e.success)}`;
    case "extension_error":
      return `[extension_error] ${String(e.extensionPath ?? "")}`;
    default:
      return JSON.stringify(event, null, 2);
  }
}
