import { describe, expect, it } from "vitest";
import { issuesFileSchema } from "./issues.js";

describe("issuesFileSchema", () => {
  it("accepts empty issues list", () => {
    const r = issuesFileSchema.safeParse({ issues: [] });
    expect(r.success).toBe(true);
  });

  it("rejects missing fields", () => {
    const r = issuesFileSchema.safeParse({
      issues: [{ id: "x", title: "t" }],
    });
    expect(r.success).toBe(false);
  });
});
