import { createRiverOfPainHttpServer } from "./create-http-server.js";
import { loadProjectEnv } from "./load-env.js";
import { createProjectContext } from "./project-context.js";

// Load .env early so RIVEROFPAIN_PROJECT_ALLOWLIST and other env vars are
// available when createProjectContext() reads them. loadProjectEnv is safe to
// call with any root — it only sets LLM-related keys from the project .env.
import { resolveProjectRoot } from "./paths.js";
loadProjectEnv(resolveProjectRoot());

const projectContext = createProjectContext();
loadProjectEnv(projectContext.getProjectRoot());

const PORT = Number(process.env.PORT ?? 3847);

const server = createRiverOfPainHttpServer(projectContext);

server.listen(PORT, () => {
  console.error(
    `RiverOfPain server http://127.0.0.1:${PORT} (project ${projectContext.getProjectRoot()})`,
  );
});
