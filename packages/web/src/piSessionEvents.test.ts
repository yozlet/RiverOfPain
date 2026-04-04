import { describe, expect, it } from "vitest";
import { piEventIndicatesTurnComplete } from "./piSessionEvents";

describe("piEventIndicatesTurnComplete", () => {
  it("is true for turn_end and agent_end", () => {
    expect(piEventIndicatesTurnComplete({ type: "turn_end" })).toBe(true);
    expect(piEventIndicatesTurnComplete({ type: "agent_end" })).toBe(true);
  });

  it("is true when auto_retry finishes (so the UI does not stay stuck)", () => {
    expect(
      piEventIndicatesTurnComplete({
        type: "auto_retry_end",
        success: false,
      }),
    ).toBe(true);
    expect(
      piEventIndicatesTurnComplete({ type: "auto_retry_end", success: true }),
    ).toBe(true);
  });

  it("is true for extension_error so the composer is not stuck", () => {
    expect(
      piEventIndicatesTurnComplete({
        type: "extension_error",
        extensionPath: "/x",
      }),
    ).toBe(true);
  });

  it("is false for streaming and tool events", () => {
    expect(piEventIndicatesTurnComplete({ type: "turn_start" })).toBe(false);
    expect(
      piEventIndicatesTurnComplete({
        type: "tool_execution_start",
        toolName: "read",
      }),
    ).toBe(false);
    expect(piEventIndicatesTurnComplete(null)).toBe(false);
  });
});
