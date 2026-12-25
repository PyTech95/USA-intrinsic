/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// The portal talks to the API on the same origin in production (nginx sends /api to the API).
// During development the dev server forwards /api to the local API on port 8100.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    proxy: {
      "/api": { target: process.env.API_PROXY ?? "http://127.0.0.1:8100", changeOrigin: false, ws: true },
    },
  },
  build: {
    target: "es2022",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Libraries change less often than the pages, so they get their own files and stay in
        // the browser's cache across releases.
        manualChunks(id: string) {
          const name = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(id)?.[1];
          if (!name) return undefined;
          if (name === "react" || name === "react-dom" || name === "scheduler" || name.startsWith("react-router")) return "react";
          if (name === "motion" || name === "framer-motion" || name.startsWith("motion-")) return "motion";
          if (name.startsWith("@tanstack")) return "query";
          return "vendor";
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
    restoreMocks: true,
  },
});
