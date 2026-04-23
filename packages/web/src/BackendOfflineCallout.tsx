import { useState } from "react";

const DEV_START_COMMAND = "npm run dev";

export { DEV_START_COMMAND };

export function BackendOfflineCallout({ onRetry }: { onRetry: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(DEV_START_COMMAND).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <div className="callout-backend-offline" role="alert">
      <h2>Backend not reachable</h2>
      <p>
        This page talks to the RiverOfPain API on <code>127.0.0.1:3847</code>.
        Vite proxies <code>/api</code> and <code>/ws/pi</code> to that port. If
        only the web dev server is running, the terminal may show{" "}
        <code>ECONNREFUSED</code> or a WebSocket proxy error — that is expected
        until the API server is running.
      </p>
      <p>
        <strong>Fix:</strong> in a terminal at the <strong>repository root</strong>{" "}
        (the directory that contains the root <code>package.json</code>), run:
      </p>
      <code className="fix-command">{DEV_START_COMMAND}</code>
      <p className="meta" style={{ marginTop: "0.35rem" }}>
        That starts <code>@riverofpain/server</code> and{" "}
        <code>@riverofpain/web</code> together. Do not rely on running only{" "}
        <code>vite</code> from <code>packages/web</code> alone. If you already
        use that command, the API can still be a few seconds behind the browser —
        use <strong>Retry connection</strong> once the terminal shows the server
        listening on <code>3847</code>.
      </p>
      <div className="callout-actions">
        <button type="button" className="secondary" onClick={copy}>
          {copied ? "Copied" : "Copy command"}
        </button>
        <button type="button" className="primary" onClick={() => void onRetry()}>
          Retry connection
        </button>
      </div>
    </div>
  );
}
