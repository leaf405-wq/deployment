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

export function getCrmDb() {
  if (db) return db;
  const dbPath = resolveCrmDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`S3 Demo CRM cache not found: ${dbPath}`);
  }
  db = new Database(dbPath);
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
