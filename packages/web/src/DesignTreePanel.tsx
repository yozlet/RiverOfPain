import { useMemo, useState } from "react";
import { designNodeTypeSchema, type DesignNode, type DesignTree, type GateStatus } from "@riverofpain/shared";
import { GATE_TRANSITIONS } from "@riverofpain/shared";
import { getDesignTree, patchNodeStatus, putDesignTree } from "./api";
import { normalizeUnknownError, type UserFacingError } from "./user-facing-error";

function gateLabel(s: GateStatus): string {
  return s.replace(/_/g, " ");
}

function nextStatuses(from: GateStatus): GateStatus[] {
  return GATE_TRANSITIONS[from];
}

/** Collect all descendant IDs of `parentId` (not including `parentId`). */
function descendantIds(nodes: DesignNode[], parentId: string): Set<string> {
  const byParent = new Map<string, DesignNode[]>();
  for (const n of nodes) {
    const k = n.parentId ?? "";
    if (!byParent.has(k)) byParent.set(k, []);
    byParent.get(k)!.push(n);
  }
  const out = new Set<string>();
  const walk = (pid: string) => {
    for (const child of byParent.get(pid) ?? []) {
      out.add(child.id);
      walk(child.id);
    }
  };
  walk(parentId);
  return out;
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
  const [addingChild, setAddingChild] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<DesignNode["type"]>("component");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  const saveTree = async (treeToSave: DesignTree = tree) => {
    try {
      await putDesignTree(treeToSave);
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

  const addChild = async () => {
    if (!selectedId || !newTitle.trim()) return;
    const id = `n-${crypto.randomUUID().slice(0, 8)}`;
    const newNode: DesignNode = {
      id,
      parentId: selectedId,
      type: newType,
      title: newTitle.trim(),
      bodyMarkdown: "",
      status: "draft",
      servesObjectives: [],
    };
    const updated = { ...tree, nodes: [...tree.nodes, newNode] };
    onUpdateTree(updated);
    onSelect(newNode.id);
    setAddingChild(false);
    setNewTitle("");
    await saveTree(updated);
  };

  const deleteNode = async (nodeId: string) => {
    const desc = descendantIds(tree.nodes, nodeId);
    desc.add(nodeId);
    const updated = {
      ...tree,
      nodes: tree.nodes.filter((n) => !desc.has(n.id)),
    };
    onUpdateTree(updated);
    setConfirmDeleteId(null);
    // Select parent of deleted node, or first root
    const deleted = tree.nodes.find((n) => n.id === nodeId);
    if (deleted?.parentId) {
      onSelect(deleted.parentId);
    }
    await saveTree(updated);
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

  const nodeTypeOptions = designNodeTypeSchema.options;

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
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setAddingChild(true);
                    setNewTitle("");
                    setNewType("component");
                  }}
                >
                  Add child node
                </button>
                {selected.parentId !== null ? (
                  confirmDeleteId === selected.id ? (
                    <>
                      <button
                        type="button"
                        className="secondary"
                        style={{ color: "var(--accent)" }}
                        onClick={() => void deleteNode(selected.id)}
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setConfirmDeleteId(selected.id)}
                    >
                      Delete node
                    </button>
                  )
                ) : null}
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
                <button type="button" className="primary" onClick={() => void saveTree()}>
                  Save tree
                </button>
              </div>
              {addingChild ? (
                <div
                  style={{
                    marginTop: "0.75rem",
                    padding: "0.65rem 0.75rem",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    background: "var(--surface)",
                  }}
                >
                  <label className="meta">New node title</label>
                  <input
                    type="text"
                    style={{ width: "100%", marginBottom: "0.35rem" }}
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    autoFocus
                  />
                  <label className="meta">New node type</label>
                  <select
                    value={newType}
                    onChange={(e) =>
                      setNewType(e.target.value as DesignNode["type"])
                    }
                    style={{ marginBottom: "0.5rem" }}
                  >
                    {nodeTypeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <div className="toolbar" style={{ marginTop: "0.35rem" }}>
                    <button
                      type="button"
                      className="primary"
                      disabled={!newTitle.trim()}
                      onClick={() => void addChild()}
                    >
                      Create node
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setAddingChild(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="meta">Select a node</p>
          )}
        </div>
      </div>
    </div>
  );
}
