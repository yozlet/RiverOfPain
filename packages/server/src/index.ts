import { createRiverOfPainHttpServer } from "./create-http-server.js";
import { loadProjectEnv } from "./load-env.js";
import { createProjectContext } from "./project-context.js";

const projectContext = createProjectContext();
loadProjectEnv(projectContext.getProjectRoot());

const PORT = Number(process.env.PORT ?? 3847);

const server = createRiverOfPainHttpServer(projectContext);

server.listen(PORT, () => {
  console.error(
    `RiverOfPain server http://127.0.0.1:${PORT} (project ${projectContext.getProjectRoot()})`,
  );
});
