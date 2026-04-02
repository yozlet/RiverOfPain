import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DesignNode, DesignTree, GateStatus } from "@riverofpain/shared";
import {
  GATE_TRANSITIONS,
  type OrchestratorMode,
} from "@riverofpain/shared";
import {
  getConstraints,
  getDesignTree,
  getHealth,
  getObjectives,
  patchNodeStatus,
  piWebSocketUrl,
  putConstraints,
  putDesignTree,
  putObjectives,
  type WsPrompt,
} from "./api";

const API_PORT_HINT = "3847";

type Tab = "objectives" | "constraints" | "design" | "pi";

function gateLabel(s: GateStatus): string {
  return s.replace(/_/g, " ");
}

function nextStatuses(from: GateStatus): GateStatus[] {
  return GATE_TRANSITIONS[from];
}

export function App() {
  const [tab, setTab] = useState<Tab>("objectives");
  const [projectRoot, setProjectRoot] = useState<string>("");
  const [objectives, setObjectives] = useState("");
  const [constraints, setConstraints] = useState("");
  const [tree, setTree] = useState<DesignTree | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setErr(null);
    const [h, o, c, t] = await Promise.all([
      getHealth(),
      getObjectives(),
      getConstraints(),
      getDesignTree(),
    ]);
    setProjectRoot(h.projectRoot);
    setObjectives(o.content);
    setConstraints(c.content);
    setTree(t);
  }, []);

  useEffect(() => {
    loadAll().catch((e) => setErr(String(e)));
  }, [loadAll]);

  useEffect(() => {
    if (tree && !selectedId && tree.nodes[0]) {
      setSelectedId(tree.nodes[0].id);
    }
  }, [tree, selectedId]);

  const selected = useMemo(() => {
    if (!tree || !selectedId) return null;
    return tree.nodes.find((n) => n.id === selectedId) ?? null;
  }, [tree, selectedId]);

  const updateSelectedField = (
    field: keyof Pick<DesignNode, "title" | "bodyMarkdown" | "servesObjectives">,
    value: string | string[],
  ) => {
    if (!tree || !selectedId) return;
    const nodes = tree.nodes.map((n) =>
      n.id === selectedId ? { ...n, [field]: value } : n,
    );
    setTree({ ...tree, nodes });
  };

  const saveObjectives = async () => {
    setSaveMsg(null);
    setErr(null);
    try {
      await putObjectives(objectives);
      setSaveMsg("Objectives saved to OBJECTIVES.md");
    } catch (e) {
      setErr(String(e));
    }
  };

  const saveConstraints = async () => {
    setSaveMsg(null);
    setErr(null);
    try {
      await putConstraints(constraints);
      setSaveMsg("Constraints saved to CONSTRAINTS.md");
    } catch (e) {
      setErr(String(e));
    }
  };

  const saveTree = async () => {
    if (!tree) return;
    setSaveMsg(null);
    setErr(null);
    try {
      await putDesignTree(tree);
      setSaveMsg("Design tree saved");
    } catch (e) {
      setErr(String(e));
    }
  };

  const promote = async (to: GateStatus) => {
    if (!selectedId) return;
    setErr(null);
    try {
      await patchNodeStatus(selectedId, to);
      const t = await getDesignTree();
      setTree(t);
      setSaveMsg(`Status → ${to}`);
    } catch (e) {
      setErr(String(e));
    }
  };

  const sortedNodes = useMemo(() => {
    if (!tree) return [] as { node: DesignNode; depth: number }[];
    const byParent = new Map<string | null, DesignNode[]>();
    for (const n of tree.nodes) {
      const k = n.parentId;
      if (!byParent.has(k)) byParent.set(k, []);
      byParent.get(k)!.push(n);
    }
    const out: { node: DesignNode; depth: number }[] = [];
    const walk = (pid: string | null, depth: number) => {
      const kids = byParent.get(pid) ?? [];
      kids.sort((a, b) => a.title.localeCompare(b.title));
      for (const k of kids) {
        out.push({ node: k, depth });
        walk(k.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [tree]);

  return (
    <div className="app">
      <header>
        <h1>RiverOfPain</h1>
        <p>
          Objective-driven Pi agent — steering: <code>OBJECTIVES.md</code> /{" "}
          <code>CONSTRAINTS.md</code>
          {projectRoot ? (
            <>
              {" "}
              · project <code>{projectRoot}</code>
            </>
          ) : null}
        </p>
      </header>

      <nav className="tabs">
        {(
          [
            ["objectives", "Objectives"],
            ["constraints", "Constraints"],
            ["design", "Design tree"],
            ["pi", "Pi session"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {err ? <p className="status err">{err}</p> : null}
      {saveMsg ? <p className="status ok">{saveMsg}</p> : null}

      {tab === "objectives" ? (
        <div className="panel">
          <h2>Prioritized objectives</h2>
          <p className="meta">
            Desired outcomes for the product; edits persist to the repo root
            (dogfood: O5). Reorder only when strategy changes.
          </p>
          <textarea
            className="doc"
            value={objectives}
            onChange={(e) => setObjectives(e.target.value)}
            spellCheck={false}
          />
          <div className="toolbar">
            <button type="button" className="primary" onClick={saveObjectives}>
              Save OBJECTIVES.md
            </button>
            <button type="button" className="secondary" onClick={loadAll}>
              Reload
            </button>
          </div>
        </div>
      ) : null}

      {tab === "constraints" ? (
        <div className="panel">
          <h2>Constraints</h2>
          <p className="meta">
            Hard rules and soft preferences — Pi runs must respect these via the
            orchestrator.
          </p>
          <textarea
            className="doc"
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            spellCheck={false}
          />
          <div className="toolbar">
            <button type="button" className="primary" onClick={saveConstraints}>
              Save CONSTRAINTS.md
            </button>
            <button type="button" className="secondary" onClick={loadAll}>
              Reload
            </button>
          </div>
        </div>
      ) : null}

      {tab === "design" && tree ? (
        <div className="panel">
          <h2>Hybrid design tree</h2>
          <p className="meta">
            Gates: draft → agreed → ready_for_impl. Pi <strong>implement</strong>{" "}
            mode requires <code>ready_for_impl</code>.
          </p>
          <div className="detail-grid">
            <div>
              <ul className="tree-list">
                {sortedNodes.map(({ node: n, depth }) => (
                  <li
                    key={n.id}
                    className={selectedId === n.id ? "selected" : ""}
                    style={{ paddingLeft: `${0.5 + depth * 0.75}rem` }}
                    onClick={() => setSelectedId(n.id)}
                  >
                    {n.title}
                    <span className={`gate-badge ${n.status}`}>
                      {gateLabel(n.status)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              {selected ? (
                <>
                  <p className="meta">
                    <strong>{selected.id}</strong> · {selected.type} · serves{" "}
                    {selected.servesObjectives.join(", ")}
                  </p>
                  <label className="meta">Title</label>
                  <input
                    type="text"
                    style={{ width: "100%", marginBottom: "0.5rem" }}
                    value={selected.title}
                    onChange={(e) => updateSelectedField("title", e.target.value)}
                  />
                  <label className="meta">Body (Markdown)</label>
                  <textarea
                    className="doc"
                    style={{ minHeight: 140 }}
                    value={selected.bodyMarkdown}
                    onChange={(e) =>
                      updateSelectedField("bodyMarkdown", e.target.value)
                    }
                    spellCheck={false}
                  />
                  <label className="meta">Serves objectives (comma-separated)</label>
                  <input
                    type="text"
                    style={{ width: "100%", margin: "0.35rem 0" }}
                    value={selected.servesObjectives.join(", ")}
                    onChange={(e) =>
                      updateSelectedField(
                        "servesObjectives",
                        e.target.value
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      )
                    }
                  />
                  <div className="toolbar">
                    {nextStatuses(selected.status)
                      .filter((s) => s !== selected.status)
                      .map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="secondary"
                          onClick={() => promote(s)}
                        >
                          → {gateLabel(s)}
                        </button>
                      ))}
                    <button type="button" className="primary" onClick={saveTree}>
                      Save tree
                    </button>
                  </div>
                </>
              ) : (
                <p className="meta">Select a node</p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {tab === "pi" ? (
        <PiPanel selectedNodeId={selectedId} />
      ) : null}
    </div>
  );
}

function PiPanel({ selectedNodeId }: { selectedNodeId: string | null }) {
  const [log, setLog] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [backendReachable, setBackendReachable] = useState<boolean | null>(null);
  const [mode, setMode] = useState<OrchestratorMode>("raw");
  const [message, setMessage] = useState(
    "Summarize the repository structure in three bullets.",
  );
  const wsRef = useRef<WebSocket | null>(null);

  const append = useCallback((line: string) => {
    setLog((prev) => [...prev.slice(-400), line]);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/health")
      .then((r) => {
        if (!cancelled) setBackendReachable(r.ok);
      })
      .catch(() => {
        if (!cancelled) setBackendReachable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const connect = useCallback(() => {
    wsRef.current?.close();
    const url = piWebSocketUrl();
    append(`[connecting] ${url}`);
    const ws = new WebSocket(url);
    wsRef.current = ws;
    ws.onopen = () => {
      setConnected(true);
      append("[open]");
    };
    ws.onclose = () => {
      setConnected(false);
      append("[closed]");
    };
    ws.onerror = () => append("[ws error]");
    ws.onmessage = (ev) => {
      try {
        const j = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (j.type === "pi_line") {
          append(j.line as string);
        } else if (j.type === "pi_stderr") {
          append(`[stderr] ${j.data}`);
        } else if (j.type === "sandbox") {
          append(
            `[sandbox] mode=${String(j.mode)} cwd=${String(j.cwd)} session=${String(j.sessionId)}`,
          );
        } else if (j.type === "error") {
          append(`[error] ${String(j.message)}`);
        } else if (j.type === "stub_ack") {
          append(`[stub] prompt accepted (test mode only)`);
        } else {
          append(JSON.stringify(j));
        }
      } catch {
        append(String(ev.data));
      }
    };
  }, [append]);

  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect]);

  const sendPrompt = () => {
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
    append(`[sent] mode=${mode} node=${selectedNodeId ?? "—"}`);
  };

  return (
    <div className="panel">
      <h2>Pi session</h2>
      {backendReachable === false ? (
        <p className="status err" style={{ marginBottom: "0.75rem" }}>
          <strong>API server not reachable</strong> (expected on{" "}
          <code>127.0.0.1:{API_PORT_HINT}</code>). The Pi WebSocket is proxied
          from Vite to that port. From the <strong>repository root</strong> run{" "}
          <code>npm run dev</code> so both the server and the web app start.
          Running only <code>vite</code> / the web workspace alone will show{" "}
          <code>ECONNREFUSED</code> in the terminal.
        </p>
      ) : null}
      {backendReachable === true ? (
        <p className="meta">
          API OK — WebSocket opens a Pi RPC subprocess with sandbox cwd (see{" "}
          <code>SANDBOX_MODE</code>). Requires API keys in the server environment
          (e.g. <code>ANTHROPIC_API_KEY</code>).
        </p>
      ) : null}
      <div className="row">
        <span className="meta">
          {connected ? "connected" : "disconnected"}
        </span>
        <button type="button" className="secondary" onClick={connect}>
          Reconnect
        </button>
      </div>
      <div className="row">
        <label className="meta">Orchestrator mode</label>
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as OrchestratorMode)}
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
      <textarea
        className="doc"
        style={{ minHeight: 100 }}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        spellCheck={false}
      />
      <div className="toolbar">
        <button
          type="button"
          className="primary"
          onClick={sendPrompt}
          disabled={!connected}
        >
          Send to Pi
        </button>
      </div>
      <h3 style={{ marginTop: "1rem", fontSize: "0.9rem" }}>Stream</h3>
      <div className="pi-log">{log.join("\n")}</div>
    </div>
  );
}
