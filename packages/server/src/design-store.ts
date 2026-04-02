import fs from "node:fs";
import {
  type DesignTree,
  designTreeSchema,
} from "@riverofpain/shared";
import { designTreePath, stateDir } from "./paths.js";

const DEFAULT_TREE: DesignTree = {
  version: 1,
  nodes: [
    {
      id: "n-root",
      parentId: null,
      type: "capability",
      title: "RiverOfPain platform",
      bodyMarkdown:
        "Web UI + local backend + Pi RPC; objectives/constraints drive all orchestrated prompts; TDD for implementation (O6).",
      status: "draft",
      servesObjectives: ["O1", "O2", "O3", "O4", "O5", "O6", "O7"],
    },
    {
      id: "n-ui",
      parentId: "n-root",
      type: "component",
      title: "Web UI — O&C and design tree",
      bodyMarkdown:
        "React app: edit `OBJECTIVES.md` / `CONSTRAINTS.md` via API; hybrid tree with gate controls.",
      status: "draft",
      servesObjectives: ["O1", "O4", "O5"],
    },
    {
      id: "n-server",
      parentId: "n-root",
      type: "component",
      title: "Local backend + Pi bridge",
      bodyMarkdown:
        "Express + WebSocket; sandbox cwd; JSONL RPC to Pi; stream events to browser.",
      status: "draft",
      servesObjectives: ["O2", "O3", "O4"],
    },
    {
      id: "n-orch",
      parentId: "n-root",
      type: "interface",
      title: "Orchestrator prompt builder",
      bodyMarkdown:
        "Builds prompts from files + active subtree only; implement mode requires `ready_for_impl` and encodes TDD (C-tdd).",
      status: "agreed",
      servesObjectives: ["O1", "O2", "O6"],
    },
    {
      id: "n-leaf-verify",
      parentId: "n-server",
      type: "implementation_leaf",
      title: "Tests and build gate",
      bodyMarkdown:
        "After features land: `npm test` then `npm run build` from repo root; fix failures (O6 / C-tdd).",
      status: "draft",
      servesObjectives: ["O6", "O5"],
    },
  ],
};

export function loadDesignTree(projectRoot: string): DesignTree {
  const p = designTreePath(projectRoot);
  if (!fs.existsSync(p)) {
    fs.mkdirSync(stateDir(projectRoot), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(DEFAULT_TREE, null, 2), "utf8");
    return DEFAULT_TREE;
  }
  const raw = JSON.parse(fs.readFileSync(p, "utf8"));
  return designTreeSchema.parse(raw);
}

export function saveDesignTree(projectRoot: string, tree: DesignTree): void {
  const parsed = designTreeSchema.parse(tree);
  fs.mkdirSync(stateDir(projectRoot), { recursive: true });
  fs.writeFileSync(
    designTreePath(projectRoot),
    JSON.stringify(parsed, null, 2),
    "utf8",
  );
}

export function getNodeById(tree: DesignTree, id: string) {
  return tree.nodes.find((n) => n.id === id) ?? null;
}

/** Collect node + ancestors first (root → … → node) for subtree context. */
export function lineage(tree: DesignTree, nodeId: string): DesignTree["nodes"] {
  const byId = new Map(tree.nodes.map((n) => [n.id, n]));
  const chain: DesignTree["nodes"] = [];
  let cur: string | null = nodeId;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = byId.get(cur);
    if (!n) break;
    chain.unshift(n);
    cur = n.parentId;
  }
  return chain;
}
