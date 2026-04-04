import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PiComposerTextarea } from "./PiComposerTextarea";

describe("PiComposerTextarea", () => {
  it("calls onShiftEnterSend on Shift+Enter when canSend", () => {
    const onShiftEnterSend = vi.fn();
    render(
      <PiComposerTextarea
        value="hi"
        onChange={vi.fn()}
        onShiftEnterSend={onShiftEnterSend}
        canSend
      />,
    );
    const el = screen.getByRole("textbox");
    fireEvent.keyDown(el, { key: "Enter", shiftKey: true });
    expect(onShiftEnterSend).toHaveBeenCalledTimes(1);
  });

  it("does not send on plain Enter", () => {
    const onShiftEnterSend = vi.fn();
    render(
      <PiComposerTextarea
        value=""
        onChange={vi.fn()}
        onShiftEnterSend={onShiftEnterSend}
        canSend
      />,
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", shiftKey: false });
    expect(onShiftEnterSend).not.toHaveBeenCalled();
  });

  it("does not send when canSend is false", () => {
    const onShiftEnterSend = vi.fn();
    render(
      <PiComposerTextarea
        value="x"
        onChange={vi.fn()}
        onShiftEnterSend={onShiftEnterSend}
        canSend={false}
      />,
    );
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter", shiftKey: true });
    expect(onShiftEnterSend).not.toHaveBeenCalled();
  });
});
