/** In-repo doc with error-handling policy and common codes (open in your editor). */
export const UI_ERRORS_DOC_PATH = "docs/UI_ERRORS.md";

export class UserFacingError extends Error {
  override readonly name = "UserFacingError";

  constructor(
    message: string,
    public readonly summary: string,
    public readonly advice: string,
    public readonly debug: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function isUserFacingError(e: unknown): e is UserFacingError {
  return e instanceof UserFacingError;
}

function adviceForHttpFailure(
  status: number,
  code: string | undefined,
): string {
  if (code === "OBJECTIVES_FILE_MISSING") {
    return "Create OBJECTIVES.md at the active project root (see technical details for the expected path). If you use project switching, pick a project that contains this file, or add the file there.";
  }
  if (code === "CONSTRAINTS_FILE_MISSING") {
    return "Create CONSTRAINTS.md at the active project root (see technical details for the expected path).";
  }
  if (status === 404) {
    return "The API returned “not found”. Confirm the active project root and that required files exist. Use Diagnostics to inspect server logs.";
  }
  if (status >= 500) {
    return "The API reported a server error. Check the terminal where `npm run dev` runs, and the Diagnostics tab for forwarded stderr.";
  }
  if (status === 400 || status === 403) {
    return "The request was rejected. Check that inputs are valid; see technical details for the server message.";
  }
  return "Ensure `npm run dev` is running from the repository root (API on port 3847), then use Retry connection. If it still fails, copy technical details when asking for help.";
}

export function userFacingFromFailedResponse(
  res: Response,
  bodyText: string,
  ctx: { operation: string; url: string },
): UserFacingError {
  const trimmed = bodyText.trim();
  let apiMessage: string | undefined;
  let code: string | undefined;
  let details: unknown;
  if (trimmed.startsWith("{")) {
    try {
      const j = JSON.parse(trimmed) as {
        error?: unknown;
        code?: string;
        details?: unknown;
      };
      if (typeof j.error === "string" && j.error.trim()) {
        apiMessage = j.error.trim();
      } else if (j.error != null && typeof j.error === "object") {
        apiMessage = JSON.stringify(j.error);
      }
      if (typeof j.code === "string") code = j.code;
      details = j.details;
    } catch {
      /* use body snippet below */
    }
  }
  const statusLine = `${res.status} ${res.statusText || ""}`.trim();
  const fallbackSnippet =
    trimmed.length > 0 ? trimmed.slice(0, 500) : "(empty response body)";
  const primary =
    apiMessage ||
    (trimmed.length > 0 ? fallbackSnippet : `HTTP ${statusLine} (empty body)`);

  const summary = `${ctx.operation} failed (${statusLine})`;

  return new UserFacingError(
    `${summary}: ${primary}`,
    summary,
    adviceForHttpFailure(res.status, code),
    {
      operation: ctx.operation,
      url: ctx.url,
      httpStatus: res.status,
      httpStatusText: res.statusText,
      apiCode: code ?? null,
      apiDetails: details ?? null,
      responseBodyPreview:
        trimmed.length > 0 ? trimmed.slice(0, 4000) : "(empty response body)",
    },
  );
}

export function userFacingFromNetwork(
  err: unknown,
  ctx: { operation: string; url: string },
): UserFacingError {
  const causeName = err instanceof Error ? err.name : "Error";
  const causeMessage =
    err instanceof Error ? err.message : String(err);
  return new UserFacingError(
    `${ctx.operation}: ${causeName}: ${causeMessage}`,
    `${ctx.operation} could not reach the API`,
    "Run `npm run dev` from the repository root (the folder with the root package.json). That starts the API on 127.0.0.1:3847 and the web app. Do not run only Vite from packages/web unless you proxy /api correctly.",
    {
      operation: ctx.operation,
      url: ctx.url,
      causeName,
      causeMessage,
    },
  );
}

export function userFacingFromInvalidJson(
  ctx: { operation: string; url: string },
  bodyPreview: string,
  parseErr: unknown,
): UserFacingError {
  return new UserFacingError(
    `${ctx.operation}: invalid JSON response`,
    `${ctx.operation} received a non-JSON response`,
    "Often this means the browser hit the Vite dev server instead of the API (wrong port or proxy), or the API crashed and returned HTML. Confirm `npm run dev` and open /api/health in the browser.",
    {
      operation: ctx.operation,
      url: ctx.url,
      bodyPreview: bodyPreview.slice(0, 4000),
      parseError: String(parseErr),
    },
  );
}

export function normalizeUnknownError(
  err: unknown,
  ctx: { operation: string; url?: string },
): UserFacingError {
  if (isUserFacingError(err)) return err;
  if (err instanceof Error) {
    const msg = err.message.trim();
    if (!msg) {
      return new UserFacingError(
        `${ctx.operation}: unspecified Error`,
        `${ctx.operation} failed (no error message)`,
        "This usually means an empty Error was thrown (for example after a failed fetch with an empty body). Use technical details and server logs. Prefer reporting this as a bug if it reproduces.",
        {
          operation: ctx.operation,
          url: ctx.url ?? null,
          causeName: err.name,
          causeMessage: err.message,
          stack: err.stack ?? null,
        },
      );
    }
    if (msg === "Error") {
      return new UserFacingError(
        `${ctx.operation}: generic Error`,
        `${ctx.operation} failed (unhelpful message: “Error”)`,
        "Something threw `new Error()` without a message. Check technical details, Diagnostics, and API terminal output. Prefer fixing the throw site to use UserFacingError or a descriptive message.",
        {
          operation: ctx.operation,
          url: ctx.url ?? null,
          causeName: err.name,
          stack: err.stack ?? null,
        },
      );
    }
    return new UserFacingError(
      `${ctx.operation}: ${msg}`,
      `${ctx.operation} failed`,
      "See the technical details for the underlying message. Check the Diagnostics tab and the API terminal output.",
      {
        operation: ctx.operation,
        url: ctx.url ?? null,
        causeName: err.name,
        causeMessage: err.message,
      },
    );
  }
  const raw = String(err);
  return new UserFacingError(
    `${ctx.operation}: ${raw}`,
    `${ctx.operation} failed`,
    "See technical details. Copy them when reporting an issue.",
    { operation: ctx.operation, url: ctx.url ?? null, raw },
  );
}
