import { describe, expect, it } from "vitest";
import {
  piEventClearsPiWorking,
  piEventIndicatesTurnComplete,
  piEventIsAbortFailure,
} from "./piSessionEvents";

describe("piEventIndicatesTurnComplete", () => {
  it("is true for agent_end only (not turn_end — turns can continue after turn_end)", () => {
    expect(piEventIndicatesTurnComplete({ type: "agent_end" })).toBe(true);
    expect(piEventIndicatesTurnComplete({ type: "turn_end" })).toBe(false);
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

describe("piEventClearsPiWorking", () => {
  it("is true for agent_end and for abort RPC ack (success or failure)", () => {
    expect(piEventClearsPiWorking({ type: "agent_end" })).toBe(true);
    expect(
      piEventClearsPiWorking({
        type: "response",
        command: "abort",
        success: true,
      }),
    ).toBe(true);
    expect(
      piEventClearsPiWorking({
        type: "response",
        command: "abort",
        success: false,
        error: "x",
      }),
    ).toBe(true);
  });

  it("is false for unrelated response commands", () => {
    expect(
      piEventClearsPiWorking({
        type: "response",
        command: "prompt",
        success: true,
      }),
    ).toBe(false);
  });
});

describe("piEventIsAbortFailure", () => {
  it("is true only for abort response with success false", () => {
    expect(
      piEventIsAbortFailure({
        type: "response",
        command: "abort",
        success: false,
        error: "nope",
      }),
    ).toBe(true);
    expect(
      piEventIsAbortFailure({
        type: "response",
        command: "abort",
        success: true,
      }),
    ).toBe(false);
    expect(
      piEventIsAbortFailure({
        type: "response",
        command: "prompt",
        success: false,
      }),
    ).toBe(false);
  });
});
