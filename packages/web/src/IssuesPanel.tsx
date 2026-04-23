import type { Issue, IssuesFile } from "@riverofpain/shared";
import { ErrorBanner } from "./ErrorBanner";
import type { UserFacingError } from "./user-facing-error";

export function IssuesPanel({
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
