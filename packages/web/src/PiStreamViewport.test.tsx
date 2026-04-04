import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PiStreamBlock } from "./piStreamModel";
import { PiStreamViewport } from "./PiStreamViewport";

function logBlocks(count: number): PiStreamBlock[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `b${i}`,
    kind: "log" as const,
    text: `Line ${i}: ${"x".repeat(120)}\n`,
  }));
}

describe("PiStreamViewport", () => {
  let scrollToSpy: ReturnType<typeof vi.fn>;
  const proto = HTMLElement.prototype as unknown as {
    scrollTo?: (options?: ScrollToOptions) => void;
  };
  let originalScrollTo: typeof proto.scrollTo;

  beforeEach(() => {
    originalScrollTo = proto.scrollTo;
    scrollToSpy = vi.fn();
    proto.scrollTo = scrollToSpy;
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("reduce") ? false : false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    if (originalScrollTo) proto.scrollTo = originalScrollTo;
    else delete proto.scrollTo;
    vi.unstubAllGlobals();
  });

  it("scrolls to bottom when sendSeq bumps (follow latest turn)", () => {
    const blocks: PiStreamBlock[] = [
      { id: "b1", kind: "log", text: "[open]" },
    ];
    const { rerender } = render(
      <PiStreamViewport blocks={blocks} sendSeq={0} />,
    );
    const callsAfterMount = scrollToSpy.mock.calls.length;
    rerender(<PiStreamViewport blocks={blocks} sendSeq={1} />);
    expect(scrollToSpy.mock.calls.length).toBeGreaterThan(callsAfterMount);
    const last = scrollToSpy.mock.calls.at(-1)?.[0] as ScrollToOptions | undefined;
    expect(last?.top).toBeDefined();
  });

  it("does not scroll to bottom when the user has scrolled up and new blocks arrive", () => {
    const initial = logBlocks(24);
    const { rerender } = render(
      <PiStreamViewport blocks={initial} sendSeq={0} />,
    );
    const el = screen.getByRole("region");
    Object.defineProperty(el, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: 800 });
    el.scrollTop = 0;
    fireEvent.scroll(el);
    scrollToSpy.mockClear();

    const next = [...initial, { id: "b-new", kind: "log" as const, text: "more" }];
    rerender(<PiStreamViewport blocks={next} sendSeq={0} />);

    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it("scrolls to bottom when new blocks arrive and the viewport was still near the bottom", () => {
    const initial = logBlocks(8);
    const { rerender } = render(
      <PiStreamViewport blocks={initial} sendSeq={0} />,
    );
    const el = screen.getByRole("region");
    Object.defineProperty(el, "clientHeight", { configurable: true, value: 100 });
    Object.defineProperty(el, "scrollHeight", { configurable: true, value: 500 });
    el.scrollTop = 400;
    fireEvent.scroll(el);
    scrollToSpy.mockClear();

    const next = [...initial, { id: "b-tail", kind: "log" as const, text: "tail" }];
    rerender(<PiStreamViewport blocks={next} sendSeq={0} />);

    expect(scrollToSpy).toHaveBeenCalled();
  });
});
