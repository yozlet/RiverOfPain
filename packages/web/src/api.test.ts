import { beforeEach, describe, expect, it, vi } from "vitest";
import { probeApiReachable } from "./api";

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
