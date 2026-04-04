import { describe, expect, it } from "vitest";
import {
  appendLogLine,
  initialPiStreamState,
  messageContentToPlain,
  piEventToDiagnosticLine,
  reducePiEvent,
} from "./piStreamModel";

describe("piStreamModel", () => {
  it("accumulates text_delta onto the assistant block", () => {
    let s = initialPiStreamState;
    s = reducePiEvent(s, {
      type: "message_start",
      message: { role: "assistant", content: [] },
    });
    s = reducePiEvent(s, {
      type: "message_update",
      message: {},
      assistantMessageEvent: { type: "text_delta", delta: "Hello" },
    });
    s = reducePiEvent(s, {
      type: "message_update",
      message: {},
      assistantMessageEvent: { type: "text_delta", delta: " world" },
    });
    const assistant = s.blocks.filter((b) => b.kind === "assistant");
    expect(assistant).toHaveLength(1);
    expect(assistant[0].kind === "assistant" && assistant[0].text).toBe(
      "Hello world",
    );
  });

  it("renders user message_start as a user block", () => {
    const s = reducePiEvent(initialPiStreamState, {
      type: "message_start",
      message: {
        role: "user",
        content: [{ type: "text", text: "Do the thing" }],
      },
    });
    const user = s.blocks.find((b) => b.kind === "user");
    expect(user && user.kind === "user" && user.text).toBe("Do the thing");
  });

  it("tracks tool execution start → update → end", () => {
    let s = initialPiStreamState;
    s = reducePiEvent(s, {
      type: "tool_execution_start",
      toolCallId: "c1",
      toolName: "bash",
      args: { command: "ls" },
    });
    s = reducePiEvent(s, {
      type: "tool_execution_update",
      toolCallId: "c1",
      toolName: "bash",
      partialResult: { content: [{ type: "text", text: "partial" }] },
    });
    s = reducePiEvent(s, {
      type: "tool_execution_end",
      toolCallId: "c1",
      toolName: "bash",
      result: { content: [{ type: "text", text: "final out" }] },
      isError: false,
    });
    const tool = s.blocks.find((b) => b.kind === "tool");
    expect(tool && tool.kind === "tool").toBeTruthy();
    if (tool && tool.kind === "tool") {
      expect(tool.phase).toBe("done");
      expect(tool.outputText).toBe("final out");
      expect(tool.isError).toBe(false);
    }
  });

  it("messageContentToPlain reads text parts only", () => {
    expect(
      messageContentToPlain({
        role: "user",
        content: [{ type: "text", text: "a" }, { type: "text", text: "b" }],
      }),
    ).toBe("ab");
  });

  it("appendLogLine adds a log block", () => {
    const s = appendLogLine(initialPiStreamState, "[open]");
    expect(s.blocks).toHaveLength(1);
    expect(s.blocks[0].kind === "log" && s.blocks[0].text).toBe("[open]");
  });

  it("piEventToDiagnosticLine skips high-frequency deltas", () => {
    expect(
      piEventToDiagnosticLine({
        type: "message_update",
        assistantMessageEvent: { type: "text_delta", delta: "x" },
      }),
    ).toBeNull();
    expect(
      piEventToDiagnosticLine({
        type: "tool_execution_update",
        toolCallId: "c1",
        partialResult: {},
      }),
    ).toBeNull();
    expect(
      piEventToDiagnosticLine({
        type: "tool_execution_start",
        toolName: "read",
        toolCallId: "c1",
      }),
    ).toBe("[tool_execution_start] read id=c1");
  });
});
