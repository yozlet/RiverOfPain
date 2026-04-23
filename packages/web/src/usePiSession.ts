import { useCallback, useEffect, useRef, useState } from "react";
import type { OrchestratorMode } from "@riverofpain/shared";
import {
  piWebSocketUrl,
  parsePiModelOptionValue,
  piModelOptionValue,
  type PiModelWire,
  type PiRpcResultEnvelope,
  type WsPiRpc,
  type WsAbort,
  type WsPrompt,
} from "./api";
import {
  piEventClearsPiWorking,
  piEventIsAbortFailure,
} from "./piSessionEvents";
import {
  appendLogLine,
  initialPiStreamState,
  piEventToDiagnosticLine,
  reducePiEvent,
  type PiStreamState,
} from "./piStreamModel";
import {
  normalizeUnknownError,
  UserFacingError,
} from "./user-facing-error";

export interface PiSessionState {
  piStream: PiStreamState;
  connected: boolean;
  piWorking: boolean;
  piStopPending: boolean;
  abortError: UserFacingError | null;
  mode: OrchestratorMode;
  message: string;
  modelList: PiModelWire[];
  modelSelectValue: string;
  currentModelSummary: string;
  modelsLoading: boolean;
  applyModelBusy: boolean;
  modelActionsError: UserFacingError | null;
  sendSeq: number;
}

export interface PiSessionActions {
  setMode: (mode: OrchestratorMode) => void;
  setMessage: (msg: string) => void;
  setModelSelectValue: (v: string) => void;
  connect: () => void;
  sendPrompt: (selectedNodeId: string | null) => void;
  sendAbort: () => void;
  refreshPiModels: () => Promise<void>;
  applySelectedModel: () => Promise<void>;
}

export function usePiSession(
  apiReachable: boolean | null,
  onPiLine?: (line: string) => void,
): PiSessionState & PiSessionActions {
  const [piStream, setPiStream] = useState<PiStreamState>(initialPiStreamState);
  const [connected, setConnected] = useState(false);
  const [mode, setMode] = useState<OrchestratorMode>("raw");
  const [message, setMessage] = useState(
    "Summarize the repository structure in three bullets.",
  );
  const [modelList, setModelList] = useState<PiModelWire[]>([]);
  const [modelSelectValue, setModelSelectValue] = useState("");
  const [currentModelSummary, setCurrentModelSummary] = useState("");
  const [modelsLoading, setModelsLoading] = useState(false);
  const [applyModelBusy, setApplyModelBusy] = useState(false);
  const [modelActionsError, setModelActionsError] =
    useState<UserFacingError | null>(null);
  const [sendSeq, setSendSeq] = useState(0);
  const [piWorking, setPiWorking] = useState(false);
  const [piStopPending, setPiStopPending] = useState(false);
  const [abortError, setAbortError] = useState<UserFacingError | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const rpcPendingRef = useRef(
    new Map<
      string,
      {
        resolve: (data: unknown) => void;
        reject: (e: Error) => void;
      }
    >(),
  );

  const appendLog = useCallback(
    (line: string) => {
      setPiStream((prev) => appendLogLine(prev, line));
      onPiLine?.(line);
    },
    [onPiLine],
  );

  const callPiRpc = useCallback((rpc: WsPiRpc): Promise<unknown> => {
    return new Promise((resolve, reject) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error("WebSocket not connected"));
        return;
      }
      const requestId =
        typeof globalThis.crypto?.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `r${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const timeoutId = window.setTimeout(() => {
        const pending = rpcPendingRef.current.get(requestId);
        if (pending) {
          rpcPendingRef.current.delete(requestId);
          pending.reject(new Error("Pi RPC timed out"));
        }
      }, 60_000);
      rpcPendingRef.current.set(requestId, {
        resolve: (data) => {
          window.clearTimeout(timeoutId);
          resolve(data);
        },
        reject: (e) => {
          window.clearTimeout(timeoutId);
          reject(e);
        },
      });
      ws.send(JSON.stringify({ type: "pi_rpc", requestId, rpc }));
    });
  }, []);

  const refreshPiModels = useCallback(async () => {
    setModelsLoading(true);
    setModelActionsError(null);
    try {
      const [modelsData, stateData] = await Promise.all([
        callPiRpc({ type: "get_available_models" }) as Promise<{
          models?: PiModelWire[];
        }>,
        callPiRpc({ type: "get_state" }) as Promise<{ model?: PiModelWire }>,
      ]);
      const models = modelsData?.models ?? [];
      setModelList(models);
      const m = stateData?.model;
      if (m) {
        setModelSelectValue(piModelOptionValue(m));
        setCurrentModelSummary(
          `${m.name} (${String(m.provider)}/${m.id})`,
        );
      } else {
        setModelSelectValue("");
        setCurrentModelSummary("No model selected");
      }
    } catch (e) {
      setModelActionsError(
        normalizeUnknownError(e, {
          operation: "Pi RPC (list models / get_state)",
        }),
      );
    } finally {
      setModelsLoading(false);
    }
  }, [callPiRpc]);

  const applySelectedModel = useCallback(async () => {
    const parsed = parsePiModelOptionValue(modelSelectValue);
    if (!parsed) return;
    setApplyModelBusy(true);
    setModelActionsError(null);
    try {
      await callPiRpc({
        type: "set_model",
        provider: parsed.provider,
        modelId: parsed.modelId,
      });
      await refreshPiModels();
    } catch (e) {
      setModelActionsError(
        normalizeUnknownError(e, { operation: "Pi RPC (set_model)" }),
      );
    } finally {
      setApplyModelBusy(false);
    }
  }, [callPiRpc, modelSelectValue, refreshPiModels]);

  const connect = useCallback(() => {
    wsRef.current?.close();
    const url = piWebSocketUrl();
    appendLog(`[connecting] ${url}`);
    const ws = new WebSocket(url);
    wsRef.current = ws;
    ws.onopen = () => {
      setConnected(true);
      appendLog("[open]");
    };
    ws.onclose = () => {
      for (const [, pending] of rpcPendingRef.current) {
        pending.reject(new Error("WebSocket closed"));
      }
      rpcPendingRef.current.clear();
      setConnected(false);
      setPiWorking(false);
      setPiStopPending(false);
      appendLog("[closed]");
    };
    ws.onerror = () => appendLog("[ws error]");
    ws.onmessage = (ev) => {
      try {
        const j = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (j.type === "pi_rpc_result") {
          const env = j as unknown as PiRpcResultEnvelope;
          const pending = rpcPendingRef.current.get(env.requestId);
          if (pending) {
            rpcPendingRef.current.delete(env.requestId);
            const r = env.response;
            if (r.success === false) {
              pending.reject(new Error(r.error ?? "Pi RPC failed"));
            } else {
              pending.resolve(r.data);
            }
          }
          return;
        }
        if (j.type === "pi_event") {
          const ev = (j as { event?: unknown }).event;
          if (piEventIsAbortFailure(ev)) {
            const e = ev as { error?: unknown };
            const cause =
              typeof e.error === "string" && e.error.trim()
                ? e.error.trim()
                : "Pi reported stop failed";
            setAbortError(
              new UserFacingError(
                `Stop (abort) failed: ${cause}`,
                "Could not stop Pi",
                "Try Stop again, click Reconnect if the session is stuck, or wait for the run to finish on its own.",
                { operation: "Pi abort", cause },
              ),
            );
          }
          setPiStream((prev) => reducePiEvent(prev, ev));
          if (piEventClearsPiWorking(ev)) {
            setPiWorking(false);
            setPiStopPending(false);
          }
          const diag = piEventToDiagnosticLine(ev);
          if (diag) onPiLine?.(diag);
        } else if (j.type === "pi_unparsed_line") {
          appendLog(
            `[unparsed stdout] ${String((j as { line?: string }).line ?? "")}`,
          );
        } else if (j.type === "pi_stderr") {
          appendLog(`[stderr] ${j.data}`);
        } else if (j.type === "sandbox") {
          appendLog(
            `[sandbox] mode=${String(j.mode)} cwd=${String(j.cwd)} session=${String(j.sessionId)}`,
          );
        } else if (j.type === "error") {
          appendLog(`[error] ${String(j.message)}`);
          setPiWorking(false);
          setPiStopPending(false);
        } else if (j.type === "stub_ack") {
          appendLog(`[stub] prompt accepted (test mode only)`);
          setPiWorking(false);
          setPiStopPending(false);
        } else {
          appendLog(JSON.stringify(j));
        }
      } catch {
        appendLog(String(ev.data));
      }
    };
  }, [appendLog, onPiLine]);

  useEffect(() => {
    if (apiReachable !== true) return;
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect, apiReachable]);

  useEffect(() => {
    if (!connected || apiReachable !== true) return;
    void refreshPiModels();
  }, [connected, apiReachable, refreshPiModels]);

  const sendPrompt = (selectedNodeId: string | null) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const payload: WsPrompt = {
      type: "prompt",
      message,
      orchestratorMode: mode,
      designNodeId:
        mode === "implement" || mode === "decompose" || mode === "refine"
          ? selectedNodeId
          : null,
    };
    ws.send(JSON.stringify(payload));
    setAbortError(null);
    setPiStopPending(false);
    setPiWorking(true);
    setSendSeq((n) => n + 1);
  };

  const sendAbort = () => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setAbortError(null);
    setPiStopPending(true);
    const payload: WsAbort = { type: "abort" };
    ws.send(JSON.stringify(payload));
  };

  return {
    // State
    piStream,
    connected,
    piWorking,
    piStopPending,
    abortError,
    mode,
    message,
    modelList,
    modelSelectValue,
    currentModelSummary,
    modelsLoading,
    applyModelBusy,
    modelActionsError,
    sendSeq,
    // Actions
    setMode,
    setMessage,
    setModelSelectValue,
    connect,
    sendPrompt,
    sendAbort,
    refreshPiModels,
    applySelectedModel,
  };
}
