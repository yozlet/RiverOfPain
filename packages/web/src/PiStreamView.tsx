import { PiAssistantMarkdown } from "./PiAssistantMarkdown";
import type { PiStreamBlock } from "./piStreamModel";

function safeJsonPreview(value: unknown, maxLen = 2000): string {
  try {
    const s = JSON.stringify(value, null, 2);
    if (s.length <= maxLen) return s;
    return `${s.slice(0, maxLen)}…`;
  } catch {
    return String(value);
  }
}

export type PiStreamLayout = "standalone" | "embedded";

export function PiStreamView({
  blocks,
  layout = "standalone",
}: {
  blocks: PiStreamBlock[];
  /** `embedded`: parent provides scroll + chrome (Pi session viewport). */
  layout?: PiStreamLayout;
}) {
  const rootClass =
    layout === "embedded" ? "pi-stream pi-stream--embedded" : "pi-stream";

  if (blocks.length === 0) {
    return (
      <div className={`${rootClass} pi-stream--empty meta`}>
        Stream output appears here when Pi responds.
      </div>
    );
  }

  return (
    <div className={rootClass}>
      {blocks.map((b) => {
        switch (b.kind) {
          case "log":
            return (
              <pre key={b.id} className="pi-stream-block pi-stream-log">
                {b.text}
              </pre>
            );
          case "user":
            return (
              <div key={b.id} className="pi-stream-block pi-stream-user">
                <span className="pi-stream-label">You</span>
                <div className="pi-stream-user-body">{b.text || "—"}</div>
              </div>
            );
          case "assistant":
            if (!b.text) return null;
            return (
              <div key={b.id} className="pi-stream-block pi-stream-assistant">
                <span className="pi-stream-label">Pi</span>
                <div className="pi-stream-assistant-body">
                  <PiAssistantMarkdown text={b.text} />
                </div>
              </div>
            );
          case "thinking":
            if (!b.text) return null;
            return (
              <details
                key={b.id}
                className="pi-stream-block pi-stream-thinking"
                open
              >
                <summary>Thinking</summary>
                <pre className="pi-stream-thinking-body">{b.text}</pre>
              </details>
            );
          case "tool": {
            const argsStr = safeJsonPreview(b.args);
            const out =
              b.outputText ||
              (b.phase === "running" ? "…" : "(no output)");
            return (
              <details
                key={b.id}
                className={`pi-stream-block pi-stream-tool${b.isError ? " pi-stream-tool--error" : ""}`}
              >
                <summary className="pi-stream-tool-summary">
                  <span className="pi-stream-tool-name">{b.toolName}</span>
                  <span className="pi-stream-tool-phase">
                    {b.phase === "running" ? "running" : "done"}
                  </span>
                  <code className="pi-stream-tool-id">{b.toolCallId}</code>
                </summary>
                <div className="pi-stream-tool-body">
                  <pre className="pi-stream-tool-args">{argsStr}</pre>
                  <pre className="pi-stream-tool-out">{out}</pre>
                </div>
              </details>
            );
          }
          default:
            return null;
        }
      })}
    </div>
  );
}
