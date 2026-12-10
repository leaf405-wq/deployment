import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Local: http://127.0.0.1:45323/
// GitHub Pages: https://leaf405-wq.github.io/deployment/market/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === "build" ? "./" : "/",
  build: {
    outDir: "../docs/market",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 45323,
    proxy: {
      "/api": "http://127.0.0.1:45324",
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 45323,
    proxy: {
      "/api": "http://127.0.0.1:45324",
    },
  },
}));
