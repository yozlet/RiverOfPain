import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  diagnosticsWebSocketUrl,
  piWebSocketUrl,
  probeApiReachable,
  waitForApiReachable,
} from "./api";

describe("probeApiReachable", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("returns true when /api/health responds ok", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true, projectRoot: "/x" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(probeApiReachable()).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it("returns false on network failure", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(probeApiReachable()).resolves.toBe(false);
  });

  it("returns false when response is not ok", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("no", { status: 503 }));
    await expect(probeApiReachable()).resolves.toBe(false);
  });
});

describe("waitForApiReachable", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves true once health succeeds during polling", async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.mocked(fetch).mockImplementation(() => {
      n += 1;
      if (n < 3) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true, projectRoot: "/x" }), {
          status: 200,
        }),
      );
    });

    const p = waitForApiReachable({ maxWaitMs: 10_000, intervalMs: 100 });
    await vi.advanceTimersByTimeAsync(250);
    await expect(p).resolves.toBe(true);
    expect(n).toBeGreaterThanOrEqual(3);
  });
});

describe("piWebSocketUrl", () => {
  it("in dev/test uses loopback API port (bypasses Vite WS proxy)", () => {
    expect(piWebSocketUrl()).toMatch(/^ws:\/\/127\.0\.0\.1:\d+\/ws\/pi$/);
  });
});

describe("diagnosticsWebSocketUrl", () => {
  it("targets diagnostics path on API port in dev", () => {
    expect(diagnosticsWebSocketUrl()).toMatch(
      /^ws:\/\/127\.0\.0\.1:\d+\/ws\/diagnostics$/,
    );
  });
});
