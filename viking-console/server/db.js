import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export function resolveDbPath() {
  const home = os.homedir();
  const candidates = [
    (process.env.VIKING_DB_PATH || "").trim(),
    "/Users/a1234/Downloads/sample.db",
    "/mnt/a1234/Downloads/sample.db",
    path.join(home, "Downloads", "sample.db"),
    "/mnt/a1234/Documents/Viking/sample.db",
    "/home/a1234/Documents/Viking/sample.db",
    "C:/Users/a1234/Documents/Viking/sample.db",
    path.join(home, "Documents", "Viking", "sample.db"),
    "/Users/a1234/Documents/Viking/sample.db",
    "/Users/a1234/Viking/sample.db",
    path.join(ROOT, "data", "sample.db"),
  ].filter(Boolean);
  for (const item of candidates) {
    if (fs.existsSync(item)) return item;
  }
  return candidates[0] || path.join(ROOT, "data", "sample.db");
}

let db;

export function getDb() {
  if (db) return db;
  const dbPath = resolveDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SQLite database not found: ${dbPath}`);
  }
  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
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
  return Boolean(get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [name]));
}
