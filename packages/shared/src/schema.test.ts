import { describe, expect, it } from "vitest";
import { canTransitionTo, designTreeSchema, gateStatusSchema } from "./schema.js";

describe("canTransitionTo", () => {
  it("allows draft → agreed", () => {
    expect(canTransitionTo("draft", "agreed")).toBe(true);
  });

  it("disallows agreed → draft", () => {
    expect(canTransitionTo("agreed", "draft")).toBe(false);
  });

  it("allows agreed → ready_for_impl", () => {
    expect(canTransitionTo("agreed", "ready_for_impl")).toBe(true);
  });

  it("disallows draft → ready_for_impl", () => {
    expect(canTransitionTo("draft", "ready_for_impl")).toBe(false);
  });
});

describe("designTreeSchema", () => {
  it("accepts a minimal valid tree", () => {
    const parsed = designTreeSchema.safeParse({
      version: 1,
      nodes: [
        {
          id: "a",
          parentId: null,
          type: "capability",
          title: "Root",
          bodyMarkdown: "",
          status: "draft",
          servesObjectives: ["O1"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("migrates legacy servesOutcomes to servesObjectives", () => {
    const parsed = designTreeSchema.safeParse({
      version: 1,
      nodes: [
        {
          id: "a",
          parentId: null,
          type: "capability",
          title: "Root",
          bodyMarkdown: "",
          status: "draft",
          servesOutcomes: ["O2"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.nodes[0]?.servesObjectives).toEqual(["O2"]);
    }
  });

  it("rejects invalid gate status", () => {
    const parsed = gateStatusSchema.safeParse("pending");
    expect(parsed.success).toBe(false);
  });
});
