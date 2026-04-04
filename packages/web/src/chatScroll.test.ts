import { describe, expect, it } from "vitest";
import { isNearBottom } from "./chatScroll";

describe("isNearBottom", () => {
  it("returns true when scrolled to the bottom (within threshold)", () => {
    expect(isNearBottom(900, 1000, 100, 48)).toBe(true);
    expect(isNearBottom(901, 1000, 100, 48)).toBe(true);
  });

  it("returns false when scrolled away from the bottom beyond threshold", () => {
    expect(isNearBottom(0, 1000, 100, 48)).toBe(false);
    expect(isNearBottom(800, 1000, 100, 48)).toBe(false);
  });

  it("treats maxScroll as zero when content fits (no overflow)", () => {
    expect(isNearBottom(0, 80, 100, 48)).toBe(true);
  });
});
