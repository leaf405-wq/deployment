import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Local: http://127.0.0.1:45321/
// 21 点: http://127.0.0.1:45321/blackjack.html
// GitHub Pages: https://leaf405-wq.github.io/deployment/
export default defineConfig(({ command }) => ({
  base: command === "build" ? "/deployment/" : "/",
  build: {
    outDir: "docs",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        blackjack: fileURLToPath(new URL("./blackjack.html", import.meta.url)),
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 45321,
  },
  preview: {
    host: "127.0.0.1",
    port: 45321,
  },
}));
