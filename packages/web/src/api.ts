import type {
  DesignTree,
  GateStatus,
  IssuesFile,
  OrchestratorMode,
} from "@riverofpain/shared";
import {
  userFacingFromFailedResponse,
  userFacingFromInvalidJson,
  userFacingFromNetwork,
} from "./user-facing-error";

export type ProjectsResponse = {
  activeProjectRoot: string;
  allowlistedProjects: string[];
  projectSwitchingEnabled: boolean;
};

async function riverOfPainJson<T>(
  path: string,
  init: RequestInit | undefined,
  operation: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, cache: "no-store" });
  } catch (e) {
    throw userFacingFromNetwork(e, { operation, url: path });
  }
  const text = await res.text();
  if (!res.ok) {
    throw userFacingFromFailedResponse(res, text, { operation, url: path });
  }
  try {
    return JSON.parse(text) as T;
  } catch (e) {
    throw userFacingFromInvalidJson({ operation, url: path }, text, e);
  }
}

export async function getHealth(): Promise<{ ok: boolean; projectRoot: string }> {
  return riverOfPainJson("/api/health", undefined, "GET /api/health");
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

/**
 * Polls /api/health after a failed load (e.g. server still binding while Vite is up).
 */
export async function waitForApiReachable(opts?: {
  maxWaitMs?: number;
  intervalMs?: number;
}): Promise<boolean> {
  const maxWaitMs = opts?.maxWaitMs ?? 15_000;
  const intervalMs = opts?.intervalMs ?? 200;
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    if (await probeApiReachable()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

export async function getProjects(): Promise<ProjectsResponse> {
  return riverOfPainJson("/api/projects", undefined, "GET /api/projects");
}

export async function postActiveProject(
  projectRoot: string,
): Promise<{ ok: boolean; projectRoot: string }> {
  return riverOfPainJson("/api/active-project", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectRoot }),
  }, "POST /api/active-project (switch project)");
}

export async function getObjectives(): Promise<{ content: string }> {
  return riverOfPainJson("/api/objectives", undefined, "GET /api/objectives");
}

export async function putObjectives(content: string): Promise<void> {
  await riverOfPainJson("/api/objectives", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }, "PUT /api/objectives");
}

export async function getConstraints(): Promise<{ content: string }> {
  return riverOfPainJson("/api/constraints", undefined, "GET /api/constraints");
}

export async function putConstraints(content: string): Promise<void> {
  await riverOfPainJson("/api/constraints", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  }, "PUT /api/constraints");
}

export async function getDesignTree(): Promise<DesignTree> {
  return riverOfPainJson("/api/design-tree", undefined, "GET /api/design-tree");
}

export async function putDesignTree(tree: DesignTree): Promise<void> {
  await riverOfPainJson("/api/design-tree", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(tree),
  }, "PUT /api/design-tree");
}

export async function getIssues(): Promise<IssuesFile> {
  return riverOfPainJson("/api/issues", undefined, "GET /api/issues");
}

export async function putIssues(data: IssuesFile): Promise<void> {
  await riverOfPainJson("/api/issues", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  }, "PUT /api/issues");
}

export async function getProjectLogTail(
  relPath: string,
  maxBytes?: number,
): Promise<{ path: string; content: string }> {
  const q = new URLSearchParams({ path: relPath });
  if (maxBytes != null) q.set("maxBytes", String(maxBytes));
  return riverOfPainJson(
    `/api/project-log-tail?${q}`,
    undefined,
    "GET /api/project-log-tail",
  );
}

export async function patchNodeStatus(
  id: string,
  status: GateStatus,
): Promise<void> {
  await riverOfPainJson(
    `/api/design-nodes/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    },
    `PATCH /api/design-nodes/${id}/status`,
  );
}

const DEFAULT_API_PORT = "3847";

function apiWebSocketBase(): string {
  if (import.meta.env.DEV) {
    const port = import.meta.env.VITE_API_PORT ?? DEFAULT_API_PORT;
    return `ws://127.0.0.1:${port}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}`;
}

export function piWebSocketUrl(): string {
  // In dev, connect straight to the API port. Vite’s HTTP proxy works well for fetch;
  // WebSocket upgrades through the dev proxy are brittle (Host/Origin, timing).
  return `${apiWebSocketBase()}/ws/pi`;
}

export function diagnosticsWebSocketUrl(): string {
  return `${apiWebSocketBase()}/ws/diagnostics`;
}

export type WsPrompt = {
  type: "prompt";
  message: string;
  orchestratorMode: OrchestratorMode;
  designNodeId?: string | null;
};

/** Ask the server / embedded Pi to abort the current agent run (RPC `abort`). */
export type WsAbort = {
  type: "abort";
};

/** WebSocket → server → Pi RPC (correlated by `requestId`). */
export type WsPiRpc =
  | { type: "get_available_models" }
  | { type: "get_state" }
  | { type: "set_model"; provider: string; modelId: string };

/** Minimal Pi model fields used by the model selector UI. */
export type PiModelWire = {
  provider: string;
  id: string;
  name: string;
  api?: string;
  baseUrl?: string;
};

export type PiRpcResultEnvelope = {
  type: "pi_rpc_result";
  requestId: string;
  response: {
    type: "response";
    command: string;
    success: boolean;
    id?: string;
    data?: unknown;
    error?: string;
  };
};

export function piModelOptionValue(m: PiModelWire): string {
  return `${m.provider}\u0000${m.id}`;
}

export function parsePiModelOptionValue(
  v: string,
): { provider: string; modelId: string } | null {
  const i = v.indexOf("\u0000");
  if (i <= 0) return null;
  return { provider: v.slice(0, i), modelId: v.slice(i + 1) };
}
