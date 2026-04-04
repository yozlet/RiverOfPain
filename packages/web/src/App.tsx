import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DesignNode,
  DesignTree,
  GateStatus,
  Issue,
  IssuesFile,
} from "@riverofpain/shared";
import {
  GATE_TRANSITIONS,
  type OrchestratorMode,
} from "@riverofpain/shared";
import {
  diagnosticsWebSocketUrl,
  getConstraints,
  getDesignTree,
  getHealth,
  getIssues,
  getObjectives,
  getProjects,
  getProjectLogTail,
  patchNodeStatus,
  piWebSocketUrl,
  postActiveProject,
  probeApiReachable,
  putConstraints,
  putDesignTree,
  putIssues,
  putObjectives,
  waitForApiReachable,
  parsePiModelOptionValue,
  piModelOptionValue,
  type PiModelWire,
  type PiRpcResultEnvelope,
  type WsPiRpc,
  type WsAbort,
  type WsPrompt,
} from "./api";
import { ErrorBanner } from "./ErrorBanner";
import { PiComposerTextarea } from "./PiComposerTextarea";
import { PiStreamViewport } from "./PiStreamViewport";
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

const DEV_START_COMMAND = "npm run dev";

type Tab =
  | "objectives"
  | "constraints"
  | "design"
  | "pi"
  | "diagnostics"
  | "issues";

function gateLabel(s: GateStatus): string {
  return s.replace(/_/g, " ");
}

function nextStatuses(from: GateStatus): GateStatus[] {
  return GATE_TRANSITIONS[from];
}

function BackendOfflineCallout({ onRetry }: { onRetry: () => void }) {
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

export function App() {
  const [tab, setTab] = useState<Tab>("objectives");
  const [projectRoot, setProjectRoot] = useState<string>("");
  const [projectSwitchingEnabled, setProjectSwitchingEnabled] = useState(false);
  const [allowlistedProjects, setAllowlistedProjects] = useState<string[]>([]);
  const [objectives, setObjectives] = useState("");
  const [constraints, setConstraints] = useState("");
  const [tree, setTree] = useState<DesignTree | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [err, setErr] = useState<UserFacingError | null>(null);
  const [apiReachable, setApiReachable] = useState<boolean | null>(null);
  const [piLogLines, setPiLogLines] = useState<string[]>([]);
  const [serverDiagLines, setServerDiagLines] = useState<string[]>([]);
  const [issues, setIssues] = useState<IssuesFile | null>(null);
  const [issuesErr, setIssuesErr] = useState<UserFacingError | null>(null);
  const [newIssueTitle, setNewIssueTitle] = useState("");
  const [newIssueBody, setNewIssueBody] = useState("");
  const [tailRelPath, setTailRelPath] = useState("");
  const [tailContent, setTailContent] = useState<string | null>(null);
  const [tailErr, setTailErr] = useState<UserFacingError | null>(null);

  const appendPiLine = useCallback((line: string) => {
    setPiLogLines((prev) => [...prev.slice(-400), line]);
  }, []);

  const loadAll = useCallback(async () => {
    setErr(null);
    setApiReachable(null);
    try {
      const [h, proj, o, c, t] = await Promise.all([
        getHealth(),
        getProjects(),
        getObjectives(),
        getConstraints(),
        getDesignTree(),
      ]);
      setApiReachable(true);
      setProjectRoot(h.projectRoot);
      setProjectSwitchingEnabled(proj.projectSwitchingEnabled);
      setAllowlistedProjects([...proj.allowlistedProjects]);
      setObjectives(o.content);
      setConstraints(c.content);
      setTree(t);
    } catch (e) {
      let reachable = await probeApiReachable();
      if (!reachable) {
        reachable = await waitForApiReachable();
      }
      setApiReachable(reachable);
      if (!reachable) {
        // BackendOfflineCallout already explains; avoid a second role="alert".
        setErr(null);
      } else {
        setErr(
          normalizeUnknownError(e, {
            operation:
              "Loading dashboard (health, projects, objectives, constraints, design tree)",
          }),
        );
      }
    }
  }, []);

  useEffect(() => {
    loadAll().catch((e) =>
      setErr(normalizeUnknownError(e, { operation: "Initial dashboard load" })),
    );
  }, [loadAll]);

  useEffect(() => {
    if (tab !== "issues" || apiReachable !== true) return;
    setIssuesErr(null);
    getIssues()
      .then(setIssues)
      .catch((e) =>
        setIssuesErr(
          normalizeUnknownError(e, { operation: "GET /api/issues" }),
        ),
      );
  }, [tab, apiReachable, projectRoot]);

  useEffect(() => {
    if (tab !== "diagnostics" || apiReachable !== true) return;
    const url = diagnosticsWebSocketUrl();
    setServerDiagLines((prev) => [...prev, `[connecting] ${url}`].slice(-400));
    const ws = new WebSocket(url);
    ws.onmessage = (ev) => {
      try {
        const j = JSON.parse(String(ev.data)) as { type?: string; line?: string };
        if (j.type === "server_log" && typeof j.line === "string") {
          setServerDiagLines((prev) => [...prev.slice(-400), j.line!]);
        }
      } catch {
        setServerDiagLines((prev) =>
          [...prev.slice(-400), String(ev.data)].slice(-400),
        );
      }
    };
    ws.onerror = () =>
      setServerDiagLines((prev) => [...prev.slice(-400), "[diagnostics ws error]"]);
    ws.onclose = () =>
      setServerDiagLines((prev) => [...prev.slice(-400), "[diagnostics closed]"]);
    return () => {
      ws.close();
    };
  }, [tab, apiReachable, projectRoot]);

  useEffect(() => {
    if (tree && !selectedId && tree.nodes[0]) {
      setSelectedId(tree.nodes[0].id);
    }
  }, [tree, selectedId]);

  const switchActiveProject = async (nextRoot: string) => {
    if (nextRoot === projectRoot) return;
    setSaveMsg(null);
    setErr(null);
    try {
      await postActiveProject(nextRoot);
      setSaveMsg("Switched active project");
      await loadAll();
    } catch (e) {
      setErr(
        normalizeUnknownError(e, {
          operation: "POST /api/active-project (switch project)",
        }),
      );
    }
  };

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
      setErr(
        normalizeUnknownError(e, { operation: "PUT /api/objectives" }),
      );
    }
  };

  const saveConstraints = async () => {
    setSaveMsg(null);
    setErr(null);
    try {
      await putConstraints(constraints);
      setSaveMsg("Constraints saved to CONSTRAINTS.md");
    } catch (e) {
      setErr(
        normalizeUnknownError(e, { operation: "PUT /api/constraints" }),
      );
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
      setErr(
        normalizeUnknownError(e, { operation: "PUT /api/design-tree" }),
      );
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
      setErr(
        normalizeUnknownError(e, {
          operation: `PATCH design node status → ${to}`,
        }),
      );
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
      <header className="app-header">
        <div className="app-header-top">
          <h1 className="app-header-title">RiverOfPain</h1>
          <span className="app-header-desc">
            This app steers Pi using <code>OBJECTIVES.md</code> /{" "}
            <code>CONSTRAINTS.md</code>
          </span>
        </div>
        {projectRoot ? (
          <p className="app-header-project-line">
            <span className="app-header-project-label">Active project</span>{" "}
            {projectSwitchingEnabled && allowlistedProjects.length > 0 ? (
              <select
                aria-label="Active project"
                value={projectRoot}
                onChange={(e) => void switchActiveProject(e.target.value)}
                className="project-select app-header-project-select"
              >
                {allowlistedProjects.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            ) : (
              <code className="app-header-path" title={projectRoot}>
                {projectRoot}
              </code>
            )}
          </p>
        ) : null}
      </header>

      <nav className="tabs">
        {(
          [
            ["objectives", "Objectives"],
            ["constraints", "Constraints"],
            ["design", "Design tree"],
            ["pi", "Pi session"],
            ["diagnostics", "Diagnostics"],
            ["issues", "Issues"],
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

      {apiReachable === false ? (
        <BackendOfflineCallout onRetry={loadAll} />
      ) : null}

      <ErrorBanner error={err} />
      {saveMsg ? <p className="status ok">{saveMsg}</p> : null}

      <main className="app-main">
      {tab === "objectives" ? (
        <div className="panel">
          <h2>Prioritized objectives</h2>
          <p className="meta">
            Desired outcomes for the product; edits persist to the repo root
            (Same practice on the tool). Reorder only when strategy changes.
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
            mode requires <code>ready_for_impl</code>. To evolve design with Pi,
            open <strong>Pi session</strong>, choose <strong>decompose</strong> or{" "}
            <strong>refine</strong> — the node selected here sets prompt context
            (lineage to root). Then merge Pi&apos;s output here and{" "}
            <strong>Save tree</strong> (see README).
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
        <div className="app-main-grow">
          <PiPanel
            selectedNodeId={selectedId}
            apiReachable={apiReachable}
            onRetryLoadAll={loadAll}
            onPiLine={appendPiLine}
          />
        </div>
      ) : null}

      {tab === "diagnostics" ? (
        <div className="panel">
          <h2>Diagnostics</h2>
          <p className="meta">
            <strong>Server</strong> lines come from the API process (
            <code>console.error</code> forwarding and the diagnostics WebSocket).
            <strong> Pi</strong> lines mirror the Pi session stream from this page
            load (open <strong>Pi session</strong> to generate output). The same Pi
            events are appended to <code>pi-capture.log</code> at the{" "}
            <strong>active project root</strong> (gitignored <code>*.log</code>) so
            you can share or @-mention that file in Cursor. Pi stderr is also
            written to the API server terminal. Scoped <strong>log tail</strong>{" "}
            reads a file path relative to the active project root (for example{" "}
            <code>packages/server/npm-debug.log</code>).
          </p>
          <div className="detail-grid">
            <div>
              <h3 style={{ fontSize: "0.9rem" }}>Server</h3>
              <div className="pi-log">{serverDiagLines.join("\n")}</div>
            </div>
            <div>
              <h3 style={{ fontSize: "0.9rem" }}>Pi (this session)</h3>
              <div className="pi-log">{piLogLines.join("\n")}</div>
            </div>
          </div>
          <div style={{ marginTop: "1rem" }}>
            <label className="meta">Tail file (relative to project root)</label>
            <div className="row" style={{ marginTop: "0.35rem" }}>
              <input
                type="text"
                style={{ flex: 1, minWidth: "12rem" }}
                value={tailRelPath}
                onChange={(e) => setTailRelPath(e.target.value)}
                placeholder="e.g. logs/build.txt"
              />
              <button
                type="button"
                className="secondary"
                disabled={apiReachable !== true || !tailRelPath.trim()}
                onClick={() => {
                  setTailErr(null);
                  setTailContent(null);
                  getProjectLogTail(tailRelPath.trim())
                    .then((r) => setTailContent(r.content))
                    .catch((e) =>
                      setTailErr(
                        normalizeUnknownError(e, {
                          operation: "GET /api/project-log-tail",
                        }),
                      ),
                    );
                }}
              >
                Fetch tail
              </button>
            </div>
            <ErrorBanner error={tailErr} variant="compact" />
            {tailContent != null ? (
              <pre className="pi-log" style={{ marginTop: "0.5rem" }}>
                {tailContent}
              </pre>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "issues" ? (
        <IssuesPanel
          apiReachable={apiReachable}
          issues={issues}
          issuesErr={issuesErr}
          newIssueTitle={newIssueTitle}
          newIssueBody={newIssueBody}
          onNewTitle={setNewIssueTitle}
          onNewBody={setNewIssueBody}
          onReload={() => {
            setIssuesErr(null);
            getIssues()
              .then(setIssues)
              .catch((e) =>
                setIssuesErr(
                  normalizeUnknownError(e, { operation: "GET /api/issues" }),
                ),
              );
          }}
          onSave={async (next: IssuesFile) => {
            setIssuesErr(null);
            try {
              await putIssues(next);
              setIssues(next);
              setSaveMsg("Issues saved to .riverofpain/issues.json");
            } catch (e) {
              const u = normalizeUnknownError(e, {
                operation: "PUT /api/issues",
              });
              setIssuesErr(u);
              throw u;
            }
          }}
        />
      ) : null}
      </main>
    </div>
  );
}

function IssuesPanel({
  apiReachable,
  issues,
  issuesErr,
  newIssueTitle,
  newIssueBody,
  onNewTitle,
  onNewBody,
  onReload,
  onSave,
}: {
  apiReachable: boolean | null;
  issues: IssuesFile | null;
  issuesErr: UserFacingError | null;
  newIssueTitle: string;
  newIssueBody: string;
  onNewTitle: (s: string) => void;
  onNewBody: (s: string) => void;
  onReload: () => void;
  onSave: (data: IssuesFile) => Promise<void>;
}) {
  const list = issues?.issues ?? [];

  const setStatus = async (id: string, status: Issue["status"]) => {
    if (!issues) return;
    const next: IssuesFile = {
      issues: issues.issues.map((i) =>
        i.id === id ? { ...i, status } : i,
      ),
    };
    try {
      await onSave(next);
    } catch {
      /* onSave sets issuesErr */
    }
  };

  const addIssue = async () => {
    const title = newIssueTitle.trim();
    if (!title) return;
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const next: IssuesFile = {
      issues: [
        ...list,
        {
          id,
          title,
          bodyMarkdown: newIssueBody,
          status: "open",
          createdAt,
        },
      ],
    };
    try {
      await onSave(next);
      onNewTitle("");
      onNewBody("");
    } catch {
      /* onSave sets issuesErr */
    }
  };

  const removeIssue = async (id: string) => {
    if (!issues) return;
    try {
      await onSave({ issues: issues.issues.filter((i) => i.id !== id) });
    } catch {
      /* onSave sets issuesErr */
    }
  };

  return (
    <div className="panel">
      <h2>Issues</h2>
      <p className="meta">
        Per-project backlog in <code>.riverofpain/issues.json</code> (separate
        from the design tree).
      </p>
      {apiReachable !== true ? (
        <p className="meta">Connect to the API to load issues.</p>
      ) : null}
      <ErrorBanner error={issuesErr} variant="compact" />
      {issues ? (
        <>
          <div className="toolbar">
            <button type="button" className="secondary" onClick={onReload}>
              Reload
            </button>
          </div>
          <ul className="issues-list">
            {list.map((i) => (
              <li key={i.id} className="issues-list-item">
                <div className="issues-list-head">
                  <strong>{i.title}</strong>
                  <span className={`issue-status issue-status-${i.status}`}>
                    {i.status}
                  </span>
                </div>
                {i.bodyMarkdown ? (
                  <pre className="issues-body">{i.bodyMarkdown}</pre>
                ) : null}
                <div className="toolbar" style={{ marginTop: "0.35rem" }}>
                  {i.status === "open" ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void setStatus(i.id, "done")}
                    >
                      Mark done
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => void setStatus(i.id, "open")}
                    >
                      Reopen
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => void removeIssue(i.id)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <h3 style={{ marginTop: "1rem", fontSize: "0.95rem" }}>New issue</h3>
          <label className="meta">Title</label>
          <input
            type="text"
            style={{ width: "100%", marginBottom: "0.35rem" }}
            value={newIssueTitle}
            onChange={(e) => onNewTitle(e.target.value)}
          />
          <label className="meta">Body (Markdown)</label>
          <textarea
            className="doc"
            style={{ minHeight: 80 }}
            value={newIssueBody}
            onChange={(e) => onNewBody(e.target.value)}
            spellCheck={false}
          />
          <div className="toolbar">
            <button
              type="button"
              className="primary"
              disabled={!newIssueTitle.trim()}
              onClick={() => void addIssue()}
            >
              Add issue
            </button>
          </div>
        </>
      ) : apiReachable === true && !issuesErr ? (
        <p className="meta">Loading…</p>
      ) : null}
    </div>
  );
}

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

function PiPanel({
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

  const canSend = connected && message.trim().length > 0 && !piWorking;
  const canStop = connected && piWorking && !piStopPending;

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
        <ErrorBanner error={modelActionsError} variant="compact" />
      ) : null}
      <details className="pi-session-setup">
        <summary className="pi-session-setup-summary">
          <span
            className={`pi-session-setup-conn${connected ? " pi-session-setup-conn--on" : ""}`}
          >
            {connected ? "Connected" : "Disconnected"}
          </span>
          <button
            type="button"
            className="secondary pi-session-setup-reconnect"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              connect();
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
          <span className="pi-session-setup-model meta" title={currentModelSummary}>
            {currentModelSummary || (connected ? "Model…" : "—")}
          </span>
          <span className="pi-session-setup-sep meta" aria-hidden>
            ·
          </span>
          <span className="pi-session-setup-mode meta">
            {piOrchestratorModeSummary(mode)}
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
            Current: {currentModelSummary || (connected ? "…" : "—")}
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
              value={modelSelectValue}
              onChange={(e) => setModelSelectValue(e.target.value)}
              disabled={!connected || modelsLoading || modelList.length === 0}
              style={{ minWidth: "12rem", flex: "1 1 10rem" }}
            >
              {modelList.length === 0 ? (
                <option value="">
                  {modelsLoading
                    ? "Loading…"
                    : "No models (check models.json / keys)"}
                </option>
              ) : (
                <>
                  <option value="">Select a model…</option>
                  {modelList.map((m) => (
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
              disabled={!connected || modelsLoading}
              onClick={() => void refreshPiModels()}
            >
              Refresh list
            </button>
            <button
              type="button"
              className="primary"
              disabled={
                !connected ||
                !modelSelectValue ||
                applyModelBusy ||
                modelsLoading
              }
              onClick={() => void applySelectedModel()}
            >
              Use selected model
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
        </div>
      </details>
      <div className="pi-session-chat-column">
        <PiStreamViewport blocks={piStream.blocks} sendSeq={sendSeq} />
        <div className="pi-session-composer">
          <div className="pi-session-composer-row">
            <div className="pi-session-composer-input">
              <PiComposerTextarea
                className="doc"
                style={{ minHeight: 100, maxHeight: 220, resize: "vertical" }}
                value={message}
                onChange={setMessage}
                onShiftEnterSend={sendPrompt}
                canSend={canSend}
                spellCheck={false}
              />
            </div>
            <div className="pi-session-composer-actions">
              {piWorking ? (
                <button
                  type="button"
                  className="pi-composer-action-btn pi-composer-action-btn--stop"
                  onClick={sendAbort}
                  disabled={!canStop}
                  aria-busy={piStopPending}
                  aria-label={piStopPending ? "Stopping Pi" : "Stop Pi"}
                  title={piStopPending ? "Stopping…" : "Stop"}
                >
                  {piStopPending ? (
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
                  onClick={sendPrompt}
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
          <ErrorBanner error={abortError} variant="compact" />
        </div>
      </div>
    </div>
  );
}
