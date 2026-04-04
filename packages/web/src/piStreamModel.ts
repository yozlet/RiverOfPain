import { formatPiEventLine } from "./formatPiEventLine";

export const PI_STREAM_MAX_BLOCKS = 400;

export type PiStreamBlock =
  | { id: string; kind: "log"; text: string }
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "assistant"; text: string }
  | { id: string; kind: "thinking"; text: string }
  | {
      id: string;
      kind: "tool";
      toolCallId: string;
      toolName: string;
      phase: "running" | "done";
      args: unknown;
      outputText: string;
      isError: boolean;
    };

type PiStreamBlockNew =
  | Omit<Extract<PiStreamBlock, { kind: "log" }>, "id">
  | Omit<Extract<PiStreamBlock, { kind: "user" }>, "id">
  | Omit<Extract<PiStreamBlock, { kind: "assistant" }>, "id">
  | Omit<Extract<PiStreamBlock, { kind: "thinking" }>, "id">
  | Omit<Extract<PiStreamBlock, { kind: "tool" }>, "id">;

export type PiStreamState = {
  blocks: PiStreamBlock[];
  seq: number;
};

export const initialPiStreamState: PiStreamState = { blocks: [], seq: 0 };

function trimBlocks(blocks: PiStreamBlock[]): PiStreamBlock[] {
  if (blocks.length <= PI_STREAM_MAX_BLOCKS) return blocks;
  return blocks.slice(blocks.length - PI_STREAM_MAX_BLOCKS);
}

function withSeq(state: PiStreamState, blocks: PiStreamBlock[]): PiStreamState {
  return { ...state, blocks: trimBlocks(blocks) };
}

function pushBlock(state: PiStreamState, block: PiStreamBlockNew): PiStreamState {
  const seq = state.seq + 1;
  const id = `b-${seq}`;
  const full = { ...block, id } as PiStreamBlock;
  return { seq, blocks: trimBlocks([...state.blocks, full]) };
}

/** Concatenate text parts from Pi / Vercel-style message `content` arrays. */
export function messageContentToPlain(message: unknown): string {
  if (!message || typeof message !== "object") return "";
  const m = message as Record<string, unknown>;
  const content = m.content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const part of content) {
    if (!part || typeof part !== "object") continue;
    const p = part as Record<string, unknown>;
    if (p.type === "text" && typeof p.text === "string") parts.push(p.text);
  }
  return parts.join("");
}

function toolResultToPlain(result: unknown): string {
  if (result == null) return "";
  if (typeof result === "object") {
    const plain = messageContentToPlain({ content: (result as { content?: unknown }).content });
    if (plain) return plain;
    try {
      return JSON.stringify(result, null, 2);
    } catch {
      return String(result);
    }
  }
  return String(result);
}

function appendAssistantDelta(state: PiStreamState, delta: string): PiStreamState {
  if (!delta) return state;
  const blocks = [...state.blocks];
  const lastIdx = blocks.length - 1;
  if (lastIdx >= 0 && blocks[lastIdx].kind === "assistant") {
    const last = blocks[lastIdx] as Extract<PiStreamBlock, { kind: "assistant" }>;
    blocks[lastIdx] = { ...last, text: last.text + delta };
    return withSeq(state, blocks);
  }
  return pushBlock(state, { kind: "assistant", text: delta });
}

function appendThinkingDelta(state: PiStreamState, delta: string): PiStreamState {
  if (!delta) return state;
  const blocks = [...state.blocks];
  const lastIdx = blocks.length - 1;
  if (lastIdx >= 0 && blocks[lastIdx].kind === "thinking") {
    const last = blocks[lastIdx] as Extract<PiStreamBlock, { kind: "thinking" }>;
    blocks[lastIdx] = { ...last, text: last.text + delta };
    return withSeq(state, blocks);
  }
  return pushBlock(state, { kind: "thinking", text: delta });
}

function updateToolBlock(
  state: PiStreamState,
  toolCallId: string,
  fn: (b: Extract<PiStreamBlock, { kind: "tool" }>) => Extract<PiStreamBlock, { kind: "tool" }>,
): PiStreamState {
  const blocks = [...state.blocks];
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.kind === "tool" && b.toolCallId === toolCallId) {
      blocks[i] = fn(b);
      return withSeq(state, blocks);
    }
  }
  return state;
}

/** Append a connection / stderr line (monospace log). */
export function appendLogLine(state: PiStreamState, text: string): PiStreamState {
  return pushBlock(state, { kind: "log", text });
}

/**
 * Fold one parsed Pi session event into stream blocks.
 * High-frequency streaming deltas update the latest assistant/thinking block in place.
 */
export function reducePiEvent(state: PiStreamState, event: unknown): PiStreamState {
  if (event === null || typeof event !== "object") {
    return pushBlock(state, { kind: "log", text: String(event) });
  }
  const e = event as Record<string, unknown>;
  const t = e.type;
  if (typeof t !== "string") {
    return pushBlock(state, { kind: "log", text: JSON.stringify(event) });
  }

  switch (t) {
    case "message_start": {
      const msg = e.message;
      if (msg && typeof msg === "object") {
        const role = (msg as { role?: string }).role;
        if (role === "user") {
          return pushBlock(state, {
            kind: "user",
            text: messageContentToPlain(msg),
          });
        }
        if (role === "assistant") {
          return pushBlock(state, { kind: "assistant", text: "" });
        }
      }
      return pushBlock(state, { kind: "log", text: formatPiEventLine(event) });
    }
    case "message_update": {
      const ame = e.assistantMessageEvent;
      if (!ame || typeof ame !== "object") return state;
      const sub = (ame as { type?: string }).type;
      if (sub === "text_delta" && typeof (ame as { delta?: string }).delta === "string") {
        return appendAssistantDelta(state, (ame as { delta: string }).delta);
      }
      if (sub === "thinking_delta" && typeof (ame as { delta?: string }).delta === "string") {
        return appendThinkingDelta(state, (ame as { delta: string }).delta);
      }
      return state;
    }
    case "tool_execution_start":
      return pushBlock(state, {
        kind: "tool",
        toolCallId: String(e.toolCallId ?? ""),
        toolName: String(e.toolName ?? "?"),
        phase: "running",
        args: e.args,
        outputText: "",
        isError: false,
      });
    case "tool_execution_update":
      return updateToolBlock(state, String(e.toolCallId ?? ""), (b) => ({
        ...b,
        outputText: toolResultToPlain(e.partialResult) || b.outputText,
      }));
    case "tool_execution_end":
      return updateToolBlock(state, String(e.toolCallId ?? ""), (b) => ({
        ...b,
        phase: "done",
        outputText: toolResultToPlain(e.result) || b.outputText,
        isError: Boolean(e.isError),
      }));
    case "queue_update":
      return pushBlock(state, {
        kind: "log",
        text: `[queue] steering=${JSON.stringify(e.steering ?? [])} followUp=${JSON.stringify(e.followUp ?? [])}`,
      });
    case "compaction_start":
      return pushBlock(state, {
        kind: "log",
        text: `[compaction_start] ${String(e.reason ?? "")}`,
      });
    case "compaction_end":
      return pushBlock(state, {
        kind: "log",
        text: `[compaction_end] aborted=${String(e.aborted)} willRetry=${String(e.willRetry)}`,
      });
    case "auto_retry_start":
      return pushBlock(state, {
        kind: "log",
        text: `[auto_retry_start] ${String(e.attempt)}/${String(e.maxAttempts)} ${String(e.errorMessage ?? "")}`,
      });
    case "auto_retry_end":
      return pushBlock(state, {
        kind: "log",
        text: `[auto_retry_end] success=${String(e.success)}`,
      });
    case "extension_error":
      return pushBlock(state, {
        kind: "log",
        text: `[extension_error] ${String(e.extensionPath ?? "")}: ${formatExtensionError(e.error)}`,
      });
    case "agent_end":
      return pushBlock(state, { kind: "log", text: "[agent_end]" });
    case "agent_start":
    case "turn_start":
    case "turn_end":
    case "message_end":
      return state;
    default:
      return pushBlock(state, { kind: "log", text: formatPiEventLine(event) });
  }
}

function formatExtensionError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message?: unknown }).message ?? err);
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/** One-line mirror for the diagnostics panel; skips noisy streaming frames. */
export function piEventToDiagnosticLine(event: unknown): string | null {
  if (event === null || typeof event !== "object") return String(event);
  const e = event as Record<string, unknown>;
  if (e.type === "message_update") {
    const ame = e.assistantMessageEvent;
    if (ame && typeof ame === "object") {
      const sub = (ame as { type?: string }).type;
      if (
        sub === "text_delta" ||
        sub === "thinking_delta" ||
        sub === "toolcall_delta" ||
        sub === "text_start" ||
        sub === "thinking_start" ||
        sub === "toolcall_start"
      ) {
        return null;
      }
    }
  }
  if (e.type === "tool_execution_update") return null;
  return formatPiEventLine(event);
}
