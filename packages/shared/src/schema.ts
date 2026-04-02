import { z } from "zod";

/** Gate lifecycle: implementation only allowed at `ready_for_impl`. */
export const gateStatusSchema = z.enum(["draft", "agreed", "ready_for_impl"]);
export type GateStatus = z.infer<typeof gateStatusSchema>;

export const designNodeTypeSchema = z.enum([
  "capability",
  "component",
  "interface",
  "implementation_leaf",
]);
export type DesignNodeType = z.infer<typeof designNodeTypeSchema>;

const designNodeFields = z.object({
  id: z.string().min(1),
  parentId: z.string().nullable(),
  type: designNodeTypeSchema,
  title: z.string().min(1),
  /** Rationale, alternatives, open questions — Markdown. */
  bodyMarkdown: z.string(),
  status: gateStatusSchema,
  /** Objective IDs this node serves (O1… — “O” = ordered objective). */
  servesObjectives: z.array(z.string()),
});

/** Accept legacy `servesOutcomes` from persisted design trees. */
export const designNodeSchema = z.preprocess((data) => {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const o = data as Record<string, unknown>;
    const next = { ...o };
    if (!Array.isArray(next.servesObjectives) && Array.isArray(next.servesOutcomes)) {
      next.servesObjectives = next.servesOutcomes;
    }
    delete next.servesOutcomes;
    return next;
  }
  return data;
}, designNodeFields);

export type DesignNode = z.infer<typeof designNodeSchema>;

export const designTreeSchema = z.object({
  version: z.literal(1),
  nodes: z.array(designNodeSchema),
});

export type DesignTree = z.infer<typeof designTreeSchema>;

export const patchNodeStatusSchema = z.object({
  status: gateStatusSchema,
});

export type PatchNodeStatus = z.infer<typeof patchNodeStatusSchema>;

/** Allowed one-way promotions (plus same-status no-op). */
export const GATE_TRANSITIONS: Record<GateStatus, GateStatus[]> = {
  draft: ["draft", "agreed"],
  agreed: ["agreed", "ready_for_impl"],
  ready_for_impl: ["ready_for_impl"],
};

export function canTransitionTo(from: GateStatus, to: GateStatus): boolean {
  return GATE_TRANSITIONS[from].includes(to);
}

export const orchestratorModeSchema = z.enum([
  "decompose",
  "refine",
  "implement",
  "raw",
]);
export type OrchestratorMode = z.infer<typeof orchestratorModeSchema>;
