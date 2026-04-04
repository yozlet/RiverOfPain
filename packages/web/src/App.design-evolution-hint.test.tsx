import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignTree } from "@riverofpain/shared";
import { App } from "./App";

const minimalTree: DesignTree = {
  version: 1,
  nodes: [
    {
      id: "n-root",
      parentId: null,
      type: "capability",
      title: "Root capability",
      bodyMarkdown: "x",
      status: "draft",
      servesObjectives: ["O1"],
    },
  ],
};

function json(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("App design evolution in-product hints (O5 / steering copy)", () => {
  beforeEach(() => {
    const OPEN = 1;
    vi.stubGlobal(
      "WebSocket",
      class MockWebSocket {
        static CONNECTING = 0;
        static OPEN = OPEN;
        static CLOSING = 2;
        static CLOSED = 3;
        readyState = OPEN;
        onopen: (() => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onmessage: ((ev: MessageEvent) => void) | null = null;
        constructor(_url: string) {
          queueMicrotask(() => {
            this.onopen?.();
          });
        }
        send() {}
        close() {
          this.onclose?.();
        }
      },
    );

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("/api/health")) {
          return Promise.resolve(json({ ok: true, projectRoot: "/proj" }));
        }
        if (url.includes("/api/projects")) {
          return Promise.resolve(
            json({
              activeProjectRoot: "/proj",
              allowlistedProjects: [],
              projectSwitchingEnabled: false,
            }),
          );
        }
        if (url.includes("/api/objectives")) {
          return Promise.resolve(json({ content: "# obj" }));
        }
        if (url.includes("/api/constraints")) {
          return Promise.resolve(json({ content: "# cons" }));
        }
        if (url.includes("/api/design-tree")) {
          return Promise.resolve(json(minimalTree));
        }
        return Promise.resolve(new Response("not found", { status: 404 }));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows design evolution guidance on Design tree and Pi session tabs when API is up", async () => {
    render(<App />);

    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: "Design tree" }));
    expect(screen.getByText(/To evolve design with Pi/)).toBeInTheDocument();
    expect(screen.getByText(/decompose/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pi session" }));
    fireEvent.click(screen.getByText("How Pi session works"));
    await waitFor(() => {
      expect(screen.getByText(/Design evolution:/)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/\.riverofpain\/design-tree\.json/),
    ).toBeInTheDocument();
  });
});
