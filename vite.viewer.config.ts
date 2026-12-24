import { defineConfig } from "vite";

// Builds the script and stylesheet that every exported page carries inside it.
export default defineConfig({
  publicDir: false,
  build: {
    target: "es2022",
    outDir: "public/export",
    emptyOutDir: true,
    assetsInlineLimit: 1_000_000,
    chunkSizeWarningLimit: 2500,
    lib: { entry: "src/viewer.ts", formats: ["iife"], name: "TrailbookViewer", fileName: () => "viewer.js", cssFileName: "viewer" },
  },
});
