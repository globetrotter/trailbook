import { defineConfig, type Plugin } from "vite";
import { helpPlugin } from "./scripts/help.mjs";
import { handleApi } from "./server/api.ts";

// In development the lookups run inside Vite, using the same code as the deployed server.
const api: Plugin = {
  name: "trailbook-api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith("/api/")) return next();
      let asked = "";
      for await (const chunk of req) asked += chunk;
      const reply = await handleApi(new Request(`http://localhost${req.url}`, { method: req.method, body: req.method === "POST" ? asked : undefined }), process.env);
      res.statusCode = reply.status;
      reply.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await reply.text());
    });
  },
};

export default defineConfig({
  plugins: [api, helpPlugin()],
  worker: { format: "es" },
  build: { target: "es2022", outDir: "dist/app", emptyOutDir: true, chunkSizeWarningLimit: 2500 },
});
