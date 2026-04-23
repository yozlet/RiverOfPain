import type { OrchestratorMode } from "@riverofpain/shared";
import { piModelOptionValue } from "./api";
import { ErrorBanner } from "./ErrorBanner";
import { PiComposerTextarea } from "./PiComposerTextarea";
import { PiStreamViewport } from "./PiStreamViewport";
import {
  usePiSession,
  type PiSessionState,
  type PiSessionActions,
} from "./usePiSession";

function piOrchestratorModeSummary(mode: OrchestratorMode): string {
  switch (mode) {
    case "raw":
      return "Raw";
    case "decompose":
      return "Decompose";
    case "refine":
      return "Refine";
    case "implement":
      return "Implement";
    default:
      return mode;
  }
}

function PiComposerSendIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M22 2 11 13" />
      <path d="M22 2 15 22 11 13 2 9 22 2z" />
    </svg>
  );
}

function PiComposerStopIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" aria-hidden>
      <rect
        x={7}
        y={7}
        width={10}
        height={10}
        rx={1.5}
        fill="currentColor"
      />
    </svg>
  );
}

export function PiPanel({
  selectedNodeId,
  apiReachable,
  onRetryLoadAll,
  onPiLine,
}: {
  selectedNodeId: string | null;
  apiReachable: boolean | null;
  onRetryLoadAll: () => void | Promise<void>;
  onPiLine?: (line: string) => void;
}) {
  const session: PiSessionState & PiSessionActions = usePiSession(
    apiReachable,
    onPiLine,
  );

  const canSend =
    session.connected && session.message.trim().length > 0 && !session.piWorking;
  const canStop = session.connected && session.piWorking && !session.piStopPending;

  return (
    <div className="panel pi-session-panel">
      <h2>Pi session</h2>
      {apiReachable === false ? (
        <p className="meta" style={{ marginBottom: "0.75rem" }}>
          Follow the <strong>Backend not reachable</strong> notice above, then
          click <strong>Retry connection</strong> there. You can also{" "}
          <button
            type="button"
            className="secondary"
            style={{ display: "inline", padding: "0.15rem 0.4rem" }}
            onClick={() => void onRetryLoadAll()}
          >
            refresh API status
          </button>
          .
        </p>
      ) : null}
      {apiReachable === true ? (
        <details className="pi-session-help">
          <summary>How Pi session works</summary>
          <p className="meta">
            WebSocket connects to Pi in the API process (embedded library by default;
            see <code>docs/PI_LLM.md</code>) with sandbox cwd (see{" "}
            <code>SANDBOX_MODE</code>). API keys and{" "}
            <code>OPENAI_BASE_URL</code> come from the server environment / project{" "}
            <code>.env</code>; Pi&apos;s active model and provider list come from{" "}
            <code>models.json</code> next to your agent dir (often{" "}
            <code>~/.pi/agent</code> or <code>&lt;project&gt;/.pi/agent</code>).
          </p>
          <p className="meta">
            <strong>Design evolution:</strong> use <strong>decompose</strong> or{" "}
            <strong>refine</strong>. Save <strong>Objectives</strong> and{" "}
            <strong>Constraints</strong> first — the server reads those files from
            disk when you send. The design node selected on the{" "}
            <strong>Design tree</strong> tab supplies lineage to the prompt. Pi
            output is not applied to the tree automatically; use{" "}
            <strong>Save tree</strong> there or edit{" "}
            <code>.riverofpain/design-tree.json</code>.
          </p>
        </details>
      ) : null}
      {apiReachable === true ? (
        <ErrorBanner error={session.modelActionsError} variant="compact" />
      ) : null}
      <details className="pi-session-setup">
        <summary className="pi-session-setup-summary">
          <span
            className={`pi-session-setup-conn${session.connected ? " pi-session-setup-conn--on" : ""}`}
          >
            {session.connected ? "Connected" : "Disconnected"}
          </span>
          <button
            type="button"
            className="secondary pi-session-setup-reconnect"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              session.connect();
            }}
            disabled={apiReachable !== true}
            title={
              apiReachable !== true
                ? "Start the API server first (see notice above)"
                : undefined
            }
          >
            Reconnect
          </button>
          <span className="pi-session-setup-sep meta" aria-hidden>
            ·
          </span>
          <span className="pi-session-setup-model meta" title={session.currentModelSummary}>
            {session.currentModelSummary || (session.connected ? "Model…" : "—")}
          </span>
          <span className="pi-session-setup-sep meta" aria-hidden>
            ·
          </span>
          <span className="pi-session-setup-mode meta">
            {piOrchestratorModeSummary(session.mode)}
          </span>
          <span className="pi-session-setup-sep meta" aria-hidden>
            ·
          </span>
          <code className="pi-session-setup-node">{selectedNodeId ?? "—"}</code>
          <span className="pi-session-setup-expand-hint meta">
            Session & model — click to change
          </span>
        </summary>
        <div className="pi-session-setup-body">
          <h3 style={{ marginTop: 0, fontSize: "0.9rem" }}>Model</h3>
          <p className="meta" style={{ marginBottom: "0.35rem" }}>
            Current: {session.currentModelSummary || (session.connected ? "…" : "—")}
          </p>
          <div
            className="row"
            style={{ alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}
          >
            <label className="meta" htmlFor="rop-pi-model-select">
              Pi model
            </label>
            <select
              id="rop-pi-model-select"
              value={session.modelSelectValue}
              onChange={(e) => session.setModelSelectValue(e.target.value)}
              disabled={!session.connected || session.modelsLoading || session.modelList.length === 0}
              style={{ minWidth: "12rem", flex: "1 1 10rem" }}
            >
              {session.modelList.length === 0 ? (
                <option value="">
                  {session.modelsLoading
                    ? "Loading…"
                    : "No models (check models.json / keys)"}
                </option>
              ) : (
                <>
                  <option value="">Select a model…</option>
                  {session.modelList.map((m) => (
                    <option
                      key={piModelOptionValue(m)}
                      value={piModelOptionValue(m)}
                    >
                      {m.name} ({String(m.provider)}/{m.id})
                    </option>
                  ))}
                </>
              )}
            </select>
            <button
              type="button"
              className="secondary"
              disabled={!session.connected || session.modelsLoading}
              onClick={() => void session.refreshPiModels()}
            >
              Refresh list
            </button>
            <button
              type="button"
              className="primary"
              disabled={
                !session.connected ||
                !session.modelSelectValue ||
                session.applyModelBusy ||
                session.modelsLoading
              }
              onClick={() => void session.applySelectedModel()}
            >
              Use selected model
            </button>
          </div>
          <div className="row">
            <label className="meta">Orchestrator mode</label>
            <select
              value={session.mode}
              onChange={(e) => session.setMode(e.target.value as OrchestratorMode)}
            >
              <option value="raw">raw (message only)</option>
              <option value="decompose">decompose</option>
              <option value="refine">refine</option>
              <option value="implement">implement (needs ready_for_impl)</option>
            </select>
          </div>
          <div className="row">
            <label className="meta">Uses selected design node from Design tab</label>
            <code>{selectedNodeId ?? "none"}</code>
          </div>
        </div>
      </details>
      <div className="pi-session-chat-column">
        <PiStreamViewport blocks={session.piStream.blocks} sendSeq={session.sendSeq} />
        <div className="pi-session-composer">
          <div className="pi-session-composer-row">
            <div className="pi-session-composer-input">
              <PiComposerTextarea
                className="doc"
                style={{ minHeight: 100, maxHeight: 220, resize: "vertical" }}
                value={session.message}
                onChange={session.setMessage}
                onShiftEnterSend={() => session.sendPrompt(selectedNodeId)}
                canSend={canSend}
                spellCheck={false}
              />
            </div>
            <div className="pi-session-composer-actions">
              {session.piWorking ? (
                <button
                  type="button"
                  className="pi-composer-action-btn pi-composer-action-btn--stop"
                  onClick={session.sendAbort}
                  disabled={!canStop}
                  aria-busy={session.piStopPending}
                  aria-label={session.piStopPending ? "Stopping Pi" : "Stop Pi"}
                  title={session.piStopPending ? "Stopping…" : "Stop"}
                >
                  {session.piStopPending ? (
                    <span
                      className="pi-composer-action-spinner"
                      aria-hidden
                    />
                  ) : (
                    <PiComposerStopIcon />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  className="pi-composer-action-btn pi-composer-action-btn--send"
                  onClick={() => session.sendPrompt(selectedNodeId)}
                  disabled={!canSend}
                  aria-label="Send to Pi"
                  title="Send to Pi"
                >
                  <PiComposerSendIcon />
                </button>
              )}
            </div>
          </div>
          <p className="meta pi-session-composer-hint">
            <kbd>Shift</kbd>+<kbd>Enter</kbd> to send · <kbd>Enter</kbd> for a new
            line · <strong>Stop</strong> aborts the current Pi run
          </p>
          <ErrorBanner error={session.abortError} variant="compact" />
        </div>
      </div>
    </div>
  );
}
