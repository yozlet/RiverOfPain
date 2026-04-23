import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { DesignTree } from "@riverofpain/shared";
import { DesignTreePanel } from "./DesignTreePanel";

const baseTree: DesignTree = {
  version: 1,
  nodes: [
    {
      id: "n-root",
      parentId: null,
      type: "capability",
      title: "Root",
      bodyMarkdown: "root body",
      status: "draft",
      servesObjectives: ["O1"],
    },
    {
      id: "n-child",
      parentId: "n-root",
      type: "component",
      title: "Child",
      bodyMarkdown: "child body",
      status: "draft",
      servesObjectives: ["O2"],
    },
  ],
};

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** Wrapper that manages selectedId state so clicks work. */
function PanelWrapper({
  initialTree,
  initialSelectedId = null,
}: {
  initialTree: DesignTree;
  initialSelectedId?: string | null;
}) {
  const [tree, setTree] = useState(initialTree);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  return (
    <div>
      {statusMsg && <p data-testid="status-msg">{statusMsg}</p>}
      <DesignTreePanel
        tree={tree}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onUpdateTree={setTree}
        onStatusMessage={setStatusMsg}
        onError={() => {}}
      />
    </div>
  );
}

describe("DesignTreePanel CRUD", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/design-tree") && init?.method === "PUT") {
          return Promise.resolve(json({ ok: true }));
        }
        if (url.includes("/api/design-tree")) {
          return Promise.resolve(json(baseTree));
        }
        if (url.includes("/api/design-nodes") && init?.method === "PATCH") {
          return Promise.resolve(json({ ok: true, node: {} }));
        }
        return Promise.resolve(new Response("not found", { status: 404 }));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows Add child node button when a node is selected", () => {
    render(<PanelWrapper initialTree={baseTree} initialSelectedId="n-root" />);
    expect(
      screen.getByRole("button", { name: /add child/i }),
    ).toBeInTheDocument();
  });

  it("adds a child node to the selected node", async () => {
    render(<PanelWrapper initialTree={baseTree} initialSelectedId="n-root" />);

    // Click "Add child"
    fireEvent.click(screen.getByRole("button", { name: /add child/i }));

    // Fill in the form
    await waitFor(() => {
      expect(screen.getByText("New node title")).toBeInTheDocument();
    });
    const inputs = screen.getAllByRole("textbox");
    // The new-title input is the last textbox (after title, body, objectives of selected node)
    const titleInput = inputs[inputs.length - 1]!;
    fireEvent.change(titleInput, {
      target: { value: "New child" },
    });
    // Change type via the select
    const selects = screen.getAllByRole("combobox");
    // Last select is the new-node type picker (earlier ones are project select in header)
    const typeSelect = selects[selects.length - 1]!;
    fireEvent.change(typeSelect, {
      target: { value: "implementation_leaf" },
    });

    // Submit
    fireEvent.click(screen.getByRole("button", { name: /create node/i }));

    // The tree list should now show "New child"
    await waitFor(() => {
      expect(screen.getByText("New child")).toBeInTheDocument();
    });
  });

  it("shows Delete node button when a non-root node is selected", () => {
    render(<PanelWrapper initialTree={baseTree} initialSelectedId="n-child" />);
    expect(
      screen.getByRole("button", { name: /delete node/i }),
    ).toBeInTheDocument();
  });

  it("does not show Delete button for root node (no parent)", () => {
    render(<PanelWrapper initialTree={baseTree} initialSelectedId="n-root" />);
    expect(
      screen.queryByRole("button", { name: /delete node/i }),
    ).not.toBeInTheDocument();
  });

  it("deletes the selected node and its descendants", async () => {
    // Tree with a deeper hierarchy
    const deepTree: DesignTree = {
      version: 1,
      nodes: [
        ...baseTree.nodes,
        {
          id: "n-grandchild",
          parentId: "n-child",
          type: "implementation_leaf",
          title: "Grandchild",
          bodyMarkdown: "",
          status: "draft",
          servesObjectives: [],
        },
      ],
    };
    render(<PanelWrapper initialTree={deepTree} initialSelectedId="n-child" />);

    // Click delete
    fireEvent.click(screen.getByRole("button", { name: /delete node/i }));

    // Confirm
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /confirm delete/i }),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /confirm delete/i }));

    // Child and Grandchild should be gone
    await waitFor(() => {
      expect(screen.queryByText("Child")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Grandchild")).not.toBeInTheDocument();
    // Root should remain
    expect(screen.getByText("Root")).toBeInTheDocument();
  });

  it("saves the tree after adding a node", async () => {
    render(<PanelWrapper initialTree={baseTree} initialSelectedId="n-root" />);
    fireEvent.click(screen.getByRole("button", { name: /add child/i }));

    await waitFor(() => {
      expect(screen.getByText("New node title")).toBeInTheDocument();
    });
    const inputs = screen.getAllByRole("textbox");
    const titleInput = inputs[inputs.length - 1]!;
    fireEvent.change(titleInput, {
      target: { value: "Quick child" },
    });
    fireEvent.click(screen.getByRole("button", { name: /create node/i }));

    await waitFor(() => {
      expect(screen.getByTestId("status-msg")).toHaveTextContent("Design tree saved");
    });
  });
});
