import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { PiStreamBlock } from "./piStreamModel";
import { PiStreamView } from "./PiStreamView";

describe("PiStreamView tool blocks", () => {
  it("renders tools as closed details accordions by default", () => {
    const blocks: PiStreamBlock[] = [
      {
        id: "t1",
        kind: "tool",
        toolCallId: "c1",
        toolName: "bash",
        phase: "done",
        args: { command: "ls" },
        outputText: "out",
        isError: false,
      },
    ];
    const { container } = render(<PiStreamView blocks={blocks} />);
    const details = container.querySelector("details.pi-stream-tool");
    expect(details).toBeTruthy();
    expect(details).not.toHaveAttribute("open");
  });
});
