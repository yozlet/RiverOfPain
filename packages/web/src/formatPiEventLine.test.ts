import { describe, expect, it } from "vitest";
import { formatPiEventLine } from "./formatPiEventLine";

describe("formatPiEventLine", () => {
  it("summarizes known event types", () => {
    expect(formatPiEventLine({ type: "agent_start" })).toBe("[agent_start]");
    expect(
      formatPiEventLine({
        type: "message_update",
        message: { role: "assistant" },
      }),
    ).toBe("[message_update] role=assistant");
    expect(
      formatPiEventLine({
        type: "tool_execution_start",
        toolName: "read",
        toolCallId: "c1",
      }),
    ).toBe("[tool_execution_start] read id=c1");
  });

  it("pretty-prints unknown event shapes", () => {
    expect(formatPiEventLine({ type: "custom_extension_event", foo: 1 })).toBe(
      JSON.stringify({ type: "custom_extension_event", foo: 1 }, null, 2),
    );
  });
});
