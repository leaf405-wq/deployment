import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

function keepPagesFolders(): Plugin {
  const root = path.resolve("docs");
  const hold = path.join(os.tmpdir(), "deployment-pages-keep");
  const names = ["market", "paradise", "cruise", "viking-ml"];
  return {
    name: "keep-pages-folders",
    apply: "build",
    config() {
      fs.rmSync(hold, { recursive: true, force: true });
      fs.mkdirSync(hold, { recursive: true });
      for (const name of names) {
        const from = path.join(root, name);
        if (fs.existsSync(from)) fs.cpSync(from, path.join(hold, name), { recursive: true });
      }
    },
    closeBundle() {
      for (const name of names) {
        const from = path.join(hold, name);
        if (fs.existsSync(from)) fs.cpSync(from, path.join(root, name), { recursive: true });
      }
    },
  };
}

// Local: http://127.0.0.1:45321/
// GitHub Pages: https://leaf405-wq.github.io/deployment/
// Hosted publish: DEPLOY_TARGET=host writes dist/ and serves it from /.
export default defineConfig(({ command }) => {
  const hostBuild = process.env.DEPLOY_TARGET === "host";
  return {
  plugins: [keepPagesFolders()],
  base: command === "build" && !hostBuild ? "/deployment/" : "/",
  build: {
    outDir: hostBuild ? "dist" : "docs",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    port: 45321,
  },
  preview: {
    host: "127.0.0.1",
    port: 45321,
  },
  };
});
