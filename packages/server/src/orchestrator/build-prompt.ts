import type { DesignNode, DesignTree, OrchestratorMode } from "@riverofpain/shared";
import { lineage } from "../design-store.js";

const POLICY = `You are operating inside RiverOfPain, an objective-driven coding agent UI.

Rules:
- Respect every HARD constraint verbatim; do not violate SOFT preferences without stating the trade-off in one line.
- Proposed work must trace to the listed objective IDs (O1, O2, … in the objectives document).
- **Tests (objective O6, constraint C-tdd):** favor **test-driven development** for any behavior change—tests encode acceptance; implementation proves them. If the project has a test command (e.g. \`npm test\`), run it before considering work complete.
- For "implement" mode: only change files in the sandbox cwd; prefer small, reviewable edits; follow **red → green → refactor** unless the user message explicitly waives TDD for this turn.
- For "decompose" / "refine": output structured suggestions; call out **test hooks** (what to assert) for each leaf; do not run destructive shell unless already agreed in the user message.
`;

export function buildOrchestratorMessage(params: {
  objectivesMarkdown: string;
  constraintsMarkdown: string;
  mode: OrchestratorMode;
  tree: DesignTree;
  designNodeId: string | null;
  userMessage: string;
}): string {
  const {
    objectivesMarkdown,
    constraintsMarkdown,
    mode,
    tree,
    designNodeId,
    userMessage,
  } = params;

  let subtreeSection = "";
  if (designNodeId) {
    const chain = lineage(tree, designNodeId);
    subtreeSection = formatSubtree(chain);
  } else {
    subtreeSection =
      "(No design node selected — use full tree summary.)\n\n" +
      summarizeTree(tree);
  }

  const modeInstruction = modeInstructionFor(mode);

  return [
    POLICY.trim(),
    "",
    "## Prioritized objectives (source of truth)",
    objectivesMarkdown.trim(),
    "",
    "## Constraints",
    constraintsMarkdown.trim(),
    "",
    "## Active design context (subtree only)",
    subtreeSection,
    "",
    "## Mode",
    modeInstruction,
    "",
    "## User message",
    userMessage.trim(),
  ].join("\n");
}

function modeInstructionFor(mode: OrchestratorMode): string {
  switch (mode) {
    case "decompose":
      return "Mode: **decompose** — Break the target into smaller design nodes (capabilities/components/interfaces/leaves). Reference objective IDs each part serves. For leaves, note **what tests** would prove each piece (align with O6).";
    case "refine":
      return "Mode: **refine** — Improve the selected subtree: clarify interfaces, risks, acceptance hints, and **test cases** (given/when/then or table). Do not expand scope beyond listed objectives.";
    case "implement":
      return "Mode: **implement** — The target is approved (`ready_for_impl`). Use **TDD**: write or fix a **failing test** first (or identify the existing test to extend), implement minimal code until tests pass, run the repo’s test command, then refactor. Stay within constraints and sandbox cwd.";
    case "raw":
      return "Mode: **raw** — User message is primary; still obey constraints and objectives above.";
    default:
      return String(mode);
  }
}

function formatSubtree(chain: DesignNode[]): string {
  return chain
    .map(
      (n, i) =>
        `${"  ".repeat(i)}- **${n.id}** [${n.type}] (${n.status}) serves ${n.servesObjectives.join(", ")}\n` +
        `${"  ".repeat(i)}  _${n.title}_\n` +
        n.bodyMarkdown
          .split("\n")
          .map((l) => `${"  ".repeat(i + 1)}${l}`)
          .join("\n"),
    )
    .join("\n");
}

function summarizeTree(tree: DesignTree): string {
  return tree.nodes
    .map(
      (n) =>
        `- **${n.id}** [${n.type}] (${n.status}) ${n.title} → ${n.servesObjectives.join(", ")}`,
    )
    .join("\n");
}
