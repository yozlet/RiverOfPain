import { useCallback, useEffect, useState } from "react";
import type { DesignTree, IssuesFile } from "@riverofpain/shared";
import {
  diagnosticsWebSocketUrl,
  getConstraints,
  getDesignTree,
  getHealth,
  getIssues,
  getObjectives,
  getProjects,
  getProjectLogTail,
  postActiveProject,
  probeApiReachable,
  putConstraints,
  putIssues,
  putObjectives,
  waitForApiReachable,
} from "./api";
import { BackendOfflineCallout } from "./BackendOfflineCallout";
import { DesignTreePanel } from "./DesignTreePanel";
import { ErrorBanner } from "./ErrorBanner";
import { IssuesPanel } from "./IssuesPanel";
import { PiPanel } from "./PiPanel";
import { normalizeUnknownError, type UserFacingError } from "./user-facing-error";

type Tab =
  | "objectives"
  | "constraints"
  | "design"
  | "pi"
  | "diagnostics"
  | "issues";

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

  const saveObjectives = async () => {
    setSaveMsg(null);
    setErr(null);
    try {
      await putObjectives(objectives);
      setSaveMsg("Objectives saved to OBJECTIVES.md");
    } catch (e) {
      setErr(normalizeUnknownError(e, { operation: "PUT /api/objectives" }));
    }
  };

  const saveConstraints = async () => {
    setSaveMsg(null);
    setErr(null);
    try {
      await putConstraints(constraints);
      setSaveMsg("Constraints saved to CONSTRAINTS.md");
    } catch (e) {
      setErr(normalizeUnknownError(e, { operation: "PUT /api/constraints" }));
    }
  };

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
        <DesignTreePanel
          tree={tree}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onUpdateTree={setTree}
          onStatusMessage={setSaveMsg}
          onError={setErr}
        />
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
