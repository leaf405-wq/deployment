import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export function resolveDbPath() {
  const env = (process.env.VIKING_DB_PATH || "").trim();
  if (env) return env;
  return path.join(ROOT, "data", "viking.db");
}

let db;

export function getDb() {
  if (db) return db;
  const dbPath = resolveDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database not found: ${dbPath}. Run python3 python/run_pipeline.py`);
  }
  let writable = String(process.env.VIKING_DB_READONLY || "") !== "1";
  if (writable) {
    try {
      fs.accessSync(dbPath, fs.constants.W_OK);
      fs.accessSync(path.dirname(dbPath), fs.constants.W_OK);
    } catch {
      writable = false;
    }
  }
  db = new Database(dbPath, { readonly: !writable });
  if (writable) {
    db.pragma("journal_mode = WAL");
    db.pragma("query_only = OFF");
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_lead_ml_stage_prob_real
        ON Dim_Lead_ML(stage_pred, CAST(ml_propensity_prob AS REAL));
      CREATE INDEX IF NOT EXISTS idx_lead_ml_risk_prob_real
        ON Dim_Lead_ML(CAST(ncr_risk_score AS REAL), CAST(ml_propensity_prob AS REAL));
      CREATE INDEX IF NOT EXISTS idx_lead_ml_leadid
        ON Dim_Lead_ML(LeadId);
      CREATE INDEX IF NOT EXISTS idx_lead_created
        ON Dim_Lead(LeadCreatedDate);
    `);
  }
  return db;
}

export function all(sql, params = []) {
  return getDb().prepare(sql).all(...params);
}

export function get(sql, params = []) {
  return getDb().prepare(sql).get(...params);
}

export function run(sql, params = []) {
  return getDb().prepare(sql).run(...params);
}

export function tableExists(name) {
  return Boolean(get("SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name=?", [name]));
}
