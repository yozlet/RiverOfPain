import path from "node:path";
import fs from "node:fs";
import type { ExtensionUIContext } from "@mariozechner/pi-coding-agent";
import {
  type AgentSessionRuntime,
  createAgentSessionRuntime,
  createAgentSessionFromServices,
  createAgentSessionServices,
  getAgentDir,
  SessionManager,
  AuthStorage,
} from "@mariozechner/pi-coding-agent";
// Subpath not in package "exports"; use repo-root resolution (valid from dist/ too).
import { theme } from "../../../node_modules/@mariozechner/pi-coding-agent/dist/modes/interactive/theme/theme.js";

/** Pi config next to the RiverOfPain project (e.g. `.pi` → `~/.pi`). */
export function resolveAgentDir(projectRoot: string): string {
  const localAgent = path.join(projectRoot, ".pi", "agent");
  try {
    if (fs.existsSync(path.join(projectRoot, ".pi"))) {
      const rp = fs.realpathSync(localAgent);
      if (fs.existsSync(rp)) return rp;
    }
  } catch {
    /* missing or broken symlink */
  }
  return getAgentDir();
}

function emitJsonLine(emit: (line: string) => void, obj: unknown): void {
  emit(JSON.stringify(obj) + "\n");
}

/**
 * Headless UI: extensions never block on dialogs (RiverOfPain does not send extension_ui_response).
 */
function createHeadlessExtensionUIContext(): ExtensionUIContext {
  return {
    select: async () => undefined,
    confirm: async () => false,
    input: async () => undefined,
    notify: () => {},
    onTerminalInput: () => () => {},
    setStatus: () => {},
    setWorkingMessage: () => {},
    setHiddenThinkingLabel: () => {},
    setWidget: () => {},
    setFooter: () => {},
    setHeader: () => {},
    setTitle: () => {},
    custom: async () => undefined as never,
    pasteToEditor: () => {},
    setEditorText: () => {},
    getEditorText: () => "",
    editor: async () => undefined,
    setEditorComponent: () => {},
    get theme() {
      return theme;
    },
    getAllThemes: () => [],
    getTheme: () => undefined,
    setTheme: () => ({ success: false, error: "Theme switching not supported in embedded mode" }),
    getToolsExpanded: () => false,
    setToolsExpanded: () => {},
  };
}

/**
 * Same extension wiring as Pi RPC mode, but events go to `emitLine` and UI is non-blocking.
 */
export async function bindEmbeddedPiSession(
  runtimeHost: AgentSessionRuntime,
  emitLine: (line: string) => void,
): Promise<() => void> {
  let session = runtimeHost.session;
  let unsubscribe: (() => void) | undefined;

  const output = (obj: unknown) => emitJsonLine(emitLine, obj);

  const rebindSession = async (): Promise<void> => {
    session = runtimeHost.session;
    await session.bindExtensions({
      uiContext: createHeadlessExtensionUIContext(),
      commandContextActions: {
        waitForIdle: () => session.agent.waitForIdle(),
        newSession: async (options) => {
          const result = await runtimeHost.newSession(options);
          if (!result.cancelled) await rebindSession();
          return result;
        },
        fork: async (entryId) => {
          const result = await runtimeHost.fork(entryId);
          if (!result.cancelled) await rebindSession();
          return { cancelled: result.cancelled };
        },
        navigateTree: async (targetId, options) => {
          const result = await session.navigateTree(targetId, {
            summarize: options?.summarize,
            customInstructions: options?.customInstructions,
            replaceInstructions: options?.replaceInstructions,
            label: options?.label,
          });
          return { cancelled: result.cancelled };
        },
        switchSession: async (sessionPath) => {
          const result = await runtimeHost.switchSession(sessionPath);
          if (!result.cancelled) await rebindSession();
          return result;
        },
        reload: async () => {
          await session.reload();
        },
      },
      onError: (err) => {
        output({
          type: "extension_error",
          extensionPath: err.extensionPath,
          event: err.event,
          error: err.error,
        });
      },
    });
    unsubscribe?.();
    unsubscribe = session.subscribe((event) => {
      output(event);
    });
  };

  await rebindSession();
  return () => {
    unsubscribe?.();
    unsubscribe = undefined;
  };
}

export async function startEmbeddedPiBridge(options: {
  sandboxCwd: string;
  agentDir: string;
  sessionDir: string;
  emitLine: (line: string) => void;
}): Promise<{ runtime: AgentSessionRuntime; disposeEvents: () => void }> {
  const { sandboxCwd, agentDir, sessionDir, emitLine } = options;
  const sessionManager = SessionManager.create(sandboxCwd, sessionDir);
  const authStorage = AuthStorage.create(path.join(agentDir, "auth.json"));

  const createRuntime = async (opts: {
    cwd: string;
    agentDir: string;
    sessionManager: SessionManager;
  }) => {
    const services = await createAgentSessionServices({
      cwd: opts.cwd,
      agentDir: opts.agentDir,
      authStorage,
      resourceLoaderOptions: {},
    });
    const created = await createAgentSessionFromServices({
      services,
      sessionManager: opts.sessionManager,
    });
    return {
      ...created,
      services,
      diagnostics: services.diagnostics,
    };
  };

  const savedCwd = process.cwd();
  let runtime: AgentSessionRuntime;
  try {
    runtime = await createAgentSessionRuntime(createRuntime, {
      cwd: sessionManager.getCwd(),
      agentDir,
      sessionManager,
    });
  } finally {
    try {
      if (process.cwd() !== savedCwd) process.chdir(savedCwd);
    } catch {
      /* ignore */
    }
  }

  const disposeEvents = await bindEmbeddedPiSession(runtime, emitLine);
  return { runtime, disposeEvents };
}
