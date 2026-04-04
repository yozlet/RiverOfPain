import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PiStreamBlock } from "./piStreamModel";
import { PiStreamViewport } from "./PiStreamViewport";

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
});
