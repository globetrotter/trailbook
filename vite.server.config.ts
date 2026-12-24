import { defineConfig } from "vite";

// Bundles the local server into one file that needs nothing but Node.
export default defineConfig({
  publicDir: false,
  build: { ssr: "server/local.ts", target: "node20", outDir: "dist", emptyOutDir: false, rollupOptions: { output: { entryFileNames: "trailbook.mjs" } } },
});
