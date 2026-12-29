import { parentPort, workerData } from "node:worker_threads";
import { closeCrmDb } from "./crmdb.js";
import { getClusterModel } from "./cluster.js";

if (workerData?.crmDbPath) process.env.VIKING_CRM_DB_PATH = workerData.crmDbPath;
if (workerData?.assignPath) process.env.VIKING_CRM_ASSIGN_PATH = workerData.assignPath;
if (workerData?.modelPath) process.env.VIKING_CRM_MODEL_PATH = workerData.modelPath;

try {
  const model = getClusterModel({
    refresh: Boolean(workerData?.refresh),
    includeCohort: true,
    onClusterReady: (partial) => {
      parentPort.postMessage({ type: "cluster", model: partial });
    },
  });
  const { vocab, ...serializable } = model;
  parentPort.postMessage({ type: "done", model: serializable });
} catch (err) {
  parentPort.postMessage({ type: "error", error: err?.message || String(err) });
} finally {
  closeCrmDb();
}
