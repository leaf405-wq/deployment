import { parentPort, workerData } from "node:worker_threads";

if (workerData?.dbPath) process.env.VIKING_DB_PATH = workerData.dbPath;
process.env.VIKING_DB_READONLY = "1";

const { computeTowerPayload } = await import("./tower.js");

try {
  const payload = computeTowerPayload(workerData?.query || {});
  parentPort.postMessage({ type: "done", payload });
} catch (err) {
  parentPort.postMessage({ type: "error", error: err?.message || String(err) });
}
