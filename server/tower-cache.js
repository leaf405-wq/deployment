import { Worker } from "node:worker_threads";
import { resolveDbPath } from "./db.js";
import {
  readTowerDiskCache,
  towerFingerprint,
  towerPageKey,
  writeTowerDiskCache,
} from "./tower.js";

const memory = new Map();
const inflight = new Map();
let loadedFingerprint = "";

function remember(key, payload) {
  memory.set(key, payload);
  const pages = Object.fromEntries(memory.entries());
  try {
    writeTowerDiskCache(pages);
  } catch {
    // disk cache is optional; memory still serves warm calls
  }
}

function loadDisk() {
  const fingerprint = towerFingerprint();
  if (loadedFingerprint === fingerprint && memory.size) return;
  loadedFingerprint = fingerprint;
  memory.clear();
  const disk = readTowerDiskCache();
  if (!disk) return;
  for (const [key, payload] of Object.entries(disk.pages || {})) {
    if (payload) memory.set(key, payload);
  }
}

function runTowerWorker(query) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const worker = new Worker(new URL("./tower-worker.js", import.meta.url), {
      workerData: {
        dbPath: resolveDbPath(),
        query,
      },
    });
    worker.on("message", (msg) => {
      if (msg?.type === "done" && msg.payload) finish(resolve, msg.payload);
      else finish(reject, new Error(msg?.error || "tower worker failed"));
    });
    worker.on("error", (err) => finish(reject, err));
    worker.on("exit", (code) => {
      if (code !== 0) finish(reject, new Error(`tower worker exited ${code}`));
      else finish(reject, new Error("tower worker exited without a result"));
    });
  });
}

export function peekTowerCache(query = {}) {
  loadDisk();
  return memory.get(towerPageKey(query)) || null;
}

export async function getTowerPayload(query = {}) {
  loadDisk();
  const key = towerPageKey(query);
  const hit = memory.get(key);
  if (hit) return hit;
  if (inflight.has(key)) return inflight.get(key);
  const pending = runTowerWorker(query)
    .then((payload) => {
      remember(key, payload);
      return payload;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, pending);
  return pending;
}

export function warmTowerCache() {
  getTowerPayload({}).catch((err) => {
    console.error("tower warm failed", err);
  });
}
