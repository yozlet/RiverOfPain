import type { DesignTree, GateStatus, OrchestratorMode } from "@riverofpain/shared";

export async function getHealth(): Promise<{ ok: boolean; projectRoot: string }> {
  const r = await fetch("/api/health");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

/** True if the RiverOfPain API responds (browser → Vite proxy → server :3847). */
export async function probeApiReachable(): Promise<boolean> {
  try {
    const r = await fetch("/api/health", { cache: "no-store" });
    return r.ok;
  } catch {
    return false;
  }
}

export async function getObjectives(): Promise<{ content: string }> {
  const r = await fetch("/api/objectives");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function putObjectives(content: string): Promise<void> {
  const r = await fetch("/api/objectives", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!r.ok) throw new Error(await r.text());
}

export async function getConstraints(): Promise<{ content: string }> {
  const r = await fetch("/api/constraints");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function putConstraints(content: string): Promise<void> {
  const r = await fetch("/api/constraints", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!r.ok) throw new Error(await r.text());
}

export async function getDesignTree(): Promise<DesignTree> {
  const r = await fetch("/api/design-tree");
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function putDesignTree(tree: DesignTree): Promise<void> {
  const r = await fetch("/api/design-tree", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tree),
  });
  if (!r.ok) throw new Error(await r.text());
}

export async function patchNodeStatus(
  id: string,
  status: GateStatus,
): Promise<void> {
  const r = await fetch(`/api/design-nodes/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status }),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error((j as { error?: string }).error ?? (await r.text()));
  }
}

export function piWebSocketUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/ws/pi`;
}

export type WsPrompt = {
  type: "prompt";
  message: string;
  orchestratorMode: OrchestratorMode;
  designNodeId?: string | null;
};
