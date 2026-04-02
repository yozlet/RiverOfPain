/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Match `PORT` on @riverofpain/server when not using default 3847. */
  readonly VITE_API_PORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
