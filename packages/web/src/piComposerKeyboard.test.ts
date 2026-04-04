import { describe, expect, it } from "vitest";
import { shouldSendOnShiftEnter } from "./piComposerKeyboard";

describe("shouldSendOnShiftEnter", () => {
  it("returns true only for Shift+Enter", () => {
    expect(
      shouldSendOnShiftEnter({ key: "Enter", shiftKey: true, metaKey: false }),
    ).toBe(true);
    expect(
      shouldSendOnShiftEnter({ key: "Enter", shiftKey: false, metaKey: false }),
    ).toBe(false);
    expect(
      shouldSendOnShiftEnter({ key: "a", shiftKey: true, metaKey: false }),
    ).toBe(false);
  });

  it("returns false when Meta or Ctrl held (avoid clashing shortcuts)", () => {
    expect(
      shouldSendOnShiftEnter({
        key: "Enter",
        shiftKey: true,
        metaKey: true,
        ctrlKey: false,
      }),
    ).toBe(false);
    expect(
      shouldSendOnShiftEnter({
        key: "Enter",
        shiftKey: true,
        metaKey: false,
        ctrlKey: true,
      }),
    ).toBe(false);
  });
});
