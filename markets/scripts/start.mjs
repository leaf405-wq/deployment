import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import process from "node:process";
import { fileURLToPath } from "node:url";

const vitePath = fileURLToPath(new URL("../node_modules/vite/bin/vite.js", import.meta.url));
if (!existsSync(vitePath)) {
  console.error("先在 markets 目录运行 npm install，再 npm run build");
  process.exit(1);
}

const server = spawn(process.execPath, ["server/index.mjs"], {
  stdio: "inherit",
  env: { ...process.env, PORT: "45324" },
});

const preview = spawn(process.execPath, [vitePath, "preview", "--host", "127.0.0.1", "--port", "45323"], {
  stdio: "inherit",
});

let shuttingDown = false;
function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  server.kill("SIGTERM");
  preview.kill("SIGTERM");
  setTimeout(() => process.exit(code), 50);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
server.on("exit", (code) => {
  if (!shuttingDown) shutdown(code ?? 1);
});
preview.on("exit", (code) => {
  if (!shuttingDown) shutdown(code ?? 1);
});
