import { useMemo } from "react";
import type { DesignNode, DesignTree, GateStatus } from "@riverofpain/shared";
import { GATE_TRANSITIONS } from "@riverofpain/shared";
import { getDesignTree, patchNodeStatus, putDesignTree } from "./api";
import { normalizeUnknownError, type UserFacingError } from "./user-facing-error";

function gateLabel(s: GateStatus): string {
  return s.replace(/_/g, " ");
}

function nextStatuses(from: GateStatus): GateStatus[] {
  return GATE_TRANSITIONS[from];
}

export function DesignTreePanel({
  tree,
  selectedId,
  onSelect,
  onUpdateTree,
  onStatusMessage,
  onError,
}: {
  tree: DesignTree;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpdateTree: (tree: DesignTree) => void;
  onStatusMessage: (msg: string) => void;
  onError: (err: UserFacingError | null) => void;
}) {
  const selected = useMemo(() => {
    if (!selectedId) return null;
    return tree.nodes.find((n) => n.id === selectedId) ?? null;
  }, [tree, selectedId]);

  const updateSelectedField = (
    field: keyof Pick<DesignNode, "title" | "bodyMarkdown" | "servesObjectives">,
    value: string | string[],
  ) => {
    if (!selectedId) return;
    const nodes = tree.nodes.map((n) =>
      n.id === selectedId ? { ...n, [field]: value } : n,
    );
    onUpdateTree({ ...tree, nodes });
  };

  const saveTree = async () => {
    try {
      await putDesignTree(tree);
      onStatusMessage("Design tree saved");
    } catch (e) {
      onError(normalizeUnknownError(e, { operation: "PUT /api/design-tree" }));
    }
  };

  const promote = async (to: GateStatus) => {
    if (!selectedId) return;
    try {
      await patchNodeStatus(selectedId, to);
      const t = await getDesignTree();
      onUpdateTree(t);
      onStatusMessage(`Status → ${to}`);
    } catch (e) {
      onError(normalizeUnknownError(e, { operation: `PATCH design node status → ${to}` }));
    }
  };

  const sortedNodes = useMemo(() => {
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
                onClick={() => onSelect(n.id)}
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
  );
}
