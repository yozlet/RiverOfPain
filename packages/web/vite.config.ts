import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const dir = path.dirname(fileURLToPath(import.meta.url));

/** Used by packages/server dev-stack e2e tests only; normal dev keeps default 3847. */
const e2eApiPort = process.env.RIVEROFPAIN_E2E_API_PORT;
const apiOrigin = `http://127.0.0.1:${e2eApiPort ?? "3847"}`;
const apiWs = `ws://127.0.0.1:${e2eApiPort ?? "3847"}`;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@riverofpain/shared": path.resolve(dir, "../shared/src/index.ts"),
    },
  },
  server: {
    /**
     * Bind IPv4 explicitly. Default Vite often listens on `localhost` (::1 only on some
     * OSes), while the API and docs use 127.0.0.1 — then `http://127.0.0.1:5173` fails
     * with ECONNREFUSED and the Vite proxy never runs.
     */
    host: "127.0.0.1",
    port: Number(process.env.VITE_DEV_PORT ?? 5173),
    /** When port is overridden (e.g. e2e), fail fast instead of picking another port. */
    strictPort: Boolean(process.env.VITE_DEV_PORT),
    proxy: {
      "/api": {
        target: apiOrigin,
        changeOrigin: true,
      },
      // Kept for tooling / alternate clients; the web app uses a direct WS URL in dev
      // (see piWebSocketUrl) because Vite’s WS proxy is easy to misconfigure.
      "/ws/pi": {
        target: apiWs,
        ws: true,
        changeOrigin: true,
      },
      "/ws/diagnostics": {
        target: apiWs,
        ws: true,
        changeOrigin: true,
      },
    },
  },
});
