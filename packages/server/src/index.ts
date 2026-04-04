import { createRiverOfPainHttpServer } from "./create-http-server.js";
import { loadProjectEnv } from "./load-env.js";
import { resolveProjectRoot } from "./paths.js";

const projectRoot = resolveProjectRoot();
loadProjectEnv(projectRoot);

const PORT = Number(process.env.PORT ?? 3847);

const server = createRiverOfPainHttpServer(projectRoot);

server.listen(PORT, () => {
  console.error(`RiverOfPain server http://127.0.0.1:${PORT} (project ${projectRoot})`);
});
