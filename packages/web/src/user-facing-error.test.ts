import { describe, expect, it } from "vitest";
import {
  normalizeUnknownError,
  userFacingFromFailedResponse,
  UserFacingError,
} from "./user-facing-error";

describe("userFacingFromFailedResponse", () => {
  it("parses JSON body with error string and code", () => {
    const res = new Response(
      JSON.stringify({
        error: "OBJECTIVES.md is missing",
        code: "OBJECTIVES_FILE_MISSING",
        details: { expectedPath: "/proj/OBJECTIVES.md" },
      }),
      { status: 404, statusText: "Not Found" },
    );
    const err = userFacingFromFailedResponse(
      res,
      '{"error":"OBJECTIVES.md is missing","code":"OBJECTIVES_FILE_MISSING","details":{"expectedPath":"/proj/OBJECTIVES.md"}}',
      { operation: "GET /api/objectives", url: "/api/objectives" },
    );
    expect(err).toBeInstanceOf(UserFacingError);
    expect(err.summary).toContain("GET /api/objectives");
    expect(err.summary).toContain("404");
    expect(err.advice).toContain("OBJECTIVES.md");
    expect(err.debug.apiCode).toBe("OBJECTIVES_FILE_MISSING");
    expect(err.message.length).toBeGreaterThan(10);
  });

  it("never produces an empty user message for empty body", () => {
    const res = new Response("", { status: 502, statusText: "Bad Gateway" });
    const err = userFacingFromFailedResponse(res, "", {
      operation: "GET /api/x",
      url: "/api/x",
    });
    expect(err.message).not.toBe("Error");
    expect(err.message).toContain("502");
    expect(err.debug.responseBodyPreview).toBe("(empty response body)");
  });
});

describe("normalizeUnknownError", () => {
  it("passes through UserFacingError", () => {
    const u = new UserFacingError("x", "s", "a", {});
    expect(normalizeUnknownError(u, { operation: "op" })).toBe(u);
  });

  it("replaces empty Error with explicit summary", () => {
    const err = normalizeUnknownError(new Error(""), {
      operation: "Something",
    });
    expect(err.summary).toContain("no error message");
    expect(err.advice.length).toBeGreaterThan(20);
  });

  it("replaces bare Error message with explicit summary", () => {
    const err = normalizeUnknownError(new Error("Error"), {
      operation: "Something",
    });
    expect(err.summary).toContain("unhelpful");
  });
});
