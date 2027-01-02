import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import swaggerUi from "swagger-ui-express";

const specPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "openapi.json");

function loadSpec() {
  return JSON.parse(fs.readFileSync(specPath, "utf8"));
}

export function mountSwagger(app) {
  const spec = loadSpec();
  app.get("/api-docs.json", (_req, res) => {
    res.json(spec);
  });
  app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      customSiteTitle: "Viking Call Center+ API",
      swaggerOptions: {
        persistAuthorization: false,
        docExpansion: "list",
        defaultModelsExpandDepth: -1,
        displayRequestDuration: true,
        tryItOutEnabled: true,
        filter: true,
      },
    }),
  );
}
