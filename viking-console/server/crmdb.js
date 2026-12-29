import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export function resolveCrmDbPath() {
  const env = (process.env.VIKING_CRM_DB_PATH || "").trim();
  if (env) return env;
  return path.join(ROOT, "data", "crm_s3_demo.db");
}

let db;

export function closeCrmDb() {
  if (!db) return;
  try {
    db.close();
  } catch {
    // already closed
  }
  db = null;
}

function ensureCrmIndexes(handle) {
  handle.exec(`
    CREATE INDEX IF NOT EXISTS idx_crm_lead_ml_id ON Dim_Lead_ML(LeadId);
    CREATE INDEX IF NOT EXISTS idx_crm_pax_lead ON dim_passenger_ML(LeadId);
    CREATE INDEX IF NOT EXISTS idx_crm_lead_id ON Dim_Lead(LeadId);
    CREATE INDEX IF NOT EXISTS idx_crm_lead_ml_stage_id ON Dim_Lead_ML(stage_pred, LeadId);
    CREATE INDEX IF NOT EXISTS idx_crm_lead_created ON Dim_Lead(LeadCreatedDate);
    CREATE INDEX IF NOT EXISTS idx_crm_lead_converted ON Dim_Lead(IsConverted);
  `);
}

export function getCrmDb() {
  if (db) return db;
  const dbPath = resolveCrmDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`S3 Demo CRM cache not found: ${dbPath}`);
  }
  db = new Database(dbPath);
  try {
    ensureCrmIndexes(db);
  } catch {
    // Cache tables may still be rebuilding.
  }
  return db;
}

export function all(sql, params = []) {
  return getCrmDb().prepare(sql).all(...params);
}

export function get(sql, params = []) {
  return getCrmDb().prepare(sql).get(...params);
}

export function tableExists(name) {
  return Boolean(get("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name=?", [name]));
}

export function crmLeadHasConverted() {
  try {
    const cols = getCrmDb().prepare("PRAGMA table_info(Dim_Lead)").all();
    return cols.some((col) => col.name === "IsConverted");
  } catch {
    return false;
  }
}
