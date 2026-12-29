import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import Database from "better-sqlite3";
import { all, get, getCrmDb, resolveCrmDbPath, tableExists } from "./crmdb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");
function assignPath() {
  return process.env.VIKING_CRM_ASSIGN_PATH || path.join(DATA_DIR, "crm_cluster_assign.db");
}

function modelPath() {
  return process.env.VIKING_CRM_MODEL_PATH || path.join(DATA_DIR, "crm_cluster_model.json");
}

const COHORT_NOTE = "格子是该组线索的转化率/存续率。第一个百分数是成交人数比例（源表 Dim_Lead.IsConverted 为 true 的线索占比），第二个百分数是平均存续率（tenure_mNN）。分母是这一组、并且创建已满 N 个月的线索；未满 N 个月的线索不进入该列分母。历史分组没有按月落库，所以按当前聚类回看，不是编造的组间迁移率。";
const COHORT_CONVERSION_KIND = "is_converted_share";
const MIN_GROUPS = 8;
const MAX_GROUPS = 15;
const TARGET_CONFIDENCE = 0.99;
const POSTERIOR_CUTOFF = 0.99;
const SOFTMAX_T = 0.1;
const KMEANS_SEED = 20261229;
const FEATURE_WEIGHTS = { stage: 2.2, segment: 1.6, status: 0.9, numeric: 1 };

const STAGE_LABEL = {
  S1: "获客",
  S2: "互动",
  S3: "资格",
  S4: "报价",
  S5: "预订",
  S6: "履约",
  S7: "挽回",
};

let cache = null;

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function dist2(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return sum;
}

function oneHot(value, vocab, weight) {
  return vocab.map((item) => (item === value ? weight : 0));
}

function featureVector(row, vocab) {
  return [
    ...oneHot(row.stage_pred || "", vocab.stages, FEATURE_WEIGHTS.stage),
    ...oneHot(row.segment_tag || "", vocab.segments, FEATURE_WEIGHTS.segment),
    ...oneHot(row.status_text || "", vocab.statuses, FEATURE_WEIGHTS.status),
    FEATURE_WEIGHTS.numeric * (Number(row.prop) || 0),
    FEATURE_WEIGHTS.numeric * (Number(row.ncr) || 0),
    FEATURE_WEIGHTS.numeric * (Number(row.tenure) || 0),
    FEATURE_WEIGHTS.numeric * (Number(row.conv) || 0),
  ];
}

function nearest(vec, centroids) {
  let best = 0;
  let bestD = Infinity;
  const distances = new Array(centroids.length);
  for (let i = 0; i < centroids.length; i += 1) {
    const d = Math.sqrt(dist2(vec, centroids[i]));
    distances[i] = d;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, distances };
}

function posterior(distances) {
  const min = Math.min(...distances);
  const exps = distances.map((d) => Math.exp(-(d - min) / SOFTMAX_T));
  const z = exps.reduce((s, v) => s + v, 0) || 1;
  let best = 0;
  for (let i = 1; i < exps.length; i += 1) {
    if (exps[i] > exps[best]) best = i;
  }
  return { index: best, p: exps[best] / z };
}

function kmeans(cells, k, seed) {
  const rng = mulberry32(seed);
  const dim = cells[0].vec.length;
  const centroids = [cells[Math.floor(rng() * cells.length)].vec.slice()];
  while (centroids.length < k) {
    const weights = cells.map((cell) => {
      let best = Infinity;
      for (const c of centroids) best = Math.min(best, dist2(cell.vec, c));
      return best * cell.n;
    });
    const total = weights.reduce((s, v) => s + v, 0) || 1;
    let pick = rng() * total;
    let chosen = cells.length - 1;
    for (let i = 0; i < weights.length; i += 1) {
      pick -= weights[i];
      if (pick <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push(cells[chosen].vec.slice());
  }

  const assign = new Array(cells.length).fill(0);
  for (let iter = 0; iter < 40; iter += 1) {
    let changed = false;
    for (let i = 0; i < cells.length; i += 1) {
      const next = nearest(cells[i].vec, centroids).index;
      if (assign[i] !== next) {
        assign[i] = next;
        changed = true;
      }
    }
    const sums = Array.from({ length: k }, () => new Array(dim).fill(0));
    const counts = new Array(k).fill(0);
    for (let i = 0; i < cells.length; i += 1) {
      const g = assign[i];
      counts[g] += cells[i].n;
      for (let d = 0; d < dim; d += 1) sums[g][d] += cells[i].vec[d] * cells[i].n;
    }
    for (let g = 0; g < k; g += 1) {
      if (!counts[g]) {
        centroids[g] = cells[Math.floor(rng() * cells.length)].vec.slice();
        continue;
      }
      centroids[g] = sums[g].map((v) => v / counts[g]);
    }
    if (!changed) break;
  }
  return centroids;
}

function scoreConfidence(rows, centroids, vocab) {
  let high = 0;
  for (const row of rows) {
    const { distances } = nearest(featureVector(row, vocab), centroids);
    if (posterior(distances).p >= POSTERIOR_CUTOFF) high += row.n;
  }
  const total = rows.reduce((s, r) => s + r.n, 0) || 1;
  return high / total;
}

function dominant(map) {
  let best = "";
  let n = -1;
  for (const [key, value] of map.entries()) {
    if (value > n) {
      best = key;
      n = value;
    }
  }
  return { key: best, n, share: n };
}

function nameCluster(stats, used) {
  const stage = dominant(stats.stages).key;
  const segment = dominant(stats.segments).key;
  const status = dominant(stats.statuses).key;
  const avgProp = stats.n ? stats.prop / stats.n : 0;
  const avgNcr = stats.n ? stats.ncr / stats.n : 0;
  const pastShare = stats.n ? ((stats.segments.get("Past Pax") || 0) + (stats.segments.get("Previous Buyer") || 0)) / stats.n : 0;
  let base = "综合客群";
  if (stage === "S7") base = "取消挽回";
  else if (stage === "S6") base = "履约在途";
  else if (stage === "S5" && avgNcr >= 0.12) base = "付款风险";
  else if (stage === "S5") base = "预订跟进";
  else if (status === "Unqualified") base = "服务问题";
  else if (stage === "S2") base = "沉默互动";
  else if (pastShare >= 0.45) base = "复购家庭";
  else if (avgProp >= 0.75 || stage === "S4" || segment === "Quoted not Book") base = "高意向";
  else if (stage === "S1") base = "首航获客";
  else if (stage === "S3") base = "资格推进";
  else if (segment === "WeCom") base = "企微线索";
  else if (segment === "New to Brand") base = "首航客人";

  const detail = [STAGE_LABEL[stage] || stage, segment].filter(Boolean).join(" · ");
  let name = detail ? `${base} · ${detail}` : base;
  if (used.has(name)) name = `${name} · ${status || "分组"}`;
  let suffix = 2;
  const root = name;
  while (used.has(name)) {
    name = `${root} ${suffix}`;
    suffix += 1;
  }
  used.add(name);
  return name;
}

function emptyStats() {
  return {
    n: 0,
    prop: 0,
    ncr: 0,
    tenure: 0,
    stages: new Map(),
    segments: new Map(),
    statuses: new Map(),
  };
}

function bump(map, key, n = 1) {
  map.set(key, (map.get(key) || 0) + n);
}

export function featureKeySql(alias = "m") {
  return [
    `COALESCE(${alias}.stage_pred, '')`,
    `COALESCE(${alias}.segment_tag, '')`,
    `COALESCE(${alias}.status_text, '')`,
    `ROUND(CAST(${alias}.ml_propensity_prob AS REAL), 3)`,
    `ROUND(CAST(${alias}.ncr_risk_score AS REAL), 3)`,
    `ROUND(CAST(${alias}.tenure_m01 AS REAL), 3)`,
    `ROUND(CAST(${alias}.conv_90d_prob AS REAL), 3)`,
  ].join(` || '|' || `);
}

function cellKey(row) {
  return [
    row.stage_pred || "",
    row.segment_tag || "",
    row.status_text || "",
    row.prop,
    row.ncr,
    row.tenure,
    row.conv,
  ].join("|");
}

export function readCrmFingerprint() {
  const stampPath = `${resolveCrmDbPath()}.stamp`;
  try {
    return fs.readFileSync(stampPath, "utf8");
  } catch {
    return "";
  }
}

export function detachAssignDb() {
  try {
    getCrmDb().exec("DETACH DATABASE clus");
  } catch {
    // not attached yet
  }
}

function attachAssignDb() {
  const db = getCrmDb();
  try {
    db.exec("DETACH DATABASE clus");
  } catch {
    // not attached yet
  }
  db.exec(`ATTACH DATABASE '${assignPath().replace(/'/g, "''")}' AS clus`);
}

function assignReady() {
  if (!fs.existsSync(assignPath())) return false;
  try {
    attachAssignDb();
    return Boolean(get("SELECT name FROM clus.sqlite_master WHERE type = 'table' AND name = 'lead_cluster'"));
  } catch {
    return false;
  }
}

function writeAssignDb(cells, cellAssign) {
  const currentAssignPath = assignPath();
  fs.mkdirSync(path.dirname(currentAssignPath), { recursive: true });
  const tmpPath = `${currentAssignPath}.tmp`;
  if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
  const out = new Database(tmpPath);
  out.exec(`
    CREATE TABLE cell_cluster (
      stage_pred TEXT NOT NULL,
      segment_tag TEXT NOT NULL,
      status_text TEXT NOT NULL,
      prop REAL NOT NULL,
      ncr REAL NOT NULL,
      tenure REAL NOT NULL,
      conv REAL NOT NULL,
      cluster_id INTEGER NOT NULL,
      PRIMARY KEY (stage_pred, segment_tag, status_text, prop, ncr, tenure, conv)
    );
    CREATE TABLE lead_cluster (
      LeadId TEXT PRIMARY KEY,
      cluster_id INTEGER NOT NULL
    );
  `);
  const insert = out.prepare(`
    INSERT INTO cell_cluster (stage_pred, segment_tag, status_text, prop, ncr, tenure, conv, cluster_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const writeAll = out.transaction(() => {
    for (const row of cells) {
      insert.run(
        row.stage_pred || "",
        row.segment_tag || "",
        row.status_text || "",
        Number(row.prop) || 0,
        Number(row.ncr) || 0,
        Number(row.tenure) || 0,
        Number(row.conv) || 0,
        cellAssign.get(cellKey(row)) || 0,
      );
    }
  });
  writeAll();
  out.exec("CREATE INDEX idx_cell_cluster_id ON cell_cluster(cluster_id)");
  out.close();
  detachAssignDb();
  fs.renameSync(tmpPath, currentAssignPath);
  attachAssignDb();
  getCrmDb().exec(`
    INSERT INTO clus.lead_cluster (LeadId, cluster_id)
    SELECT m.LeadId, c.cluster_id
    FROM Dim_Lead_ML m
    JOIN clus.cell_cluster c
      ON c.stage_pred = COALESCE(m.stage_pred, '')
     AND c.segment_tag = COALESCE(m.segment_tag, '')
     AND c.status_text = COALESCE(m.status_text, '')
     AND c.prop = ROUND(CAST(m.ml_propensity_prob AS REAL), 3)
     AND c.ncr = ROUND(CAST(m.ncr_risk_score AS REAL), 3)
     AND c.tenure = ROUND(CAST(m.tenure_m01 AS REAL), 3)
     AND c.conv = ROUND(CAST(m.conv_90d_prob AS REAL), 3)
  `);
  getCrmDb().exec("CREATE INDEX IF NOT EXISTS clus.idx_lead_cluster_id ON lead_cluster(cluster_id)");
}

export function clusterJoinSql(alias = "m", clusterAlias = "c") {
  return `
    JOIN clus.lead_cluster ${clusterAlias}
      ON ${clusterAlias}.LeadId = ${alias}.LeadId
  `;
}

function loadCells() {
  return all(`
    SELECT COALESCE(stage_pred, '') AS stage_pred,
           COALESCE(segment_tag, '') AS segment_tag,
           COALESCE(status_text, '') AS status_text,
           ROUND(CAST(ml_propensity_prob AS REAL), 3) AS prop,
           ROUND(CAST(ncr_risk_score AS REAL), 3) AS ncr,
           ROUND(CAST(tenure_m01 AS REAL), 3) AS tenure,
           ROUND(CAST(conv_90d_prob AS REAL), 3) AS conv,
           COUNT(*) AS n
    FROM Dim_Lead_ML
    GROUP BY 1, 2, 3, 4, 5, 6, 7
  `).map((row) => ({ ...row, n: Number(row.n) || 0 }));
}

function chooseModel(cells, vocab) {
  const prepared = cells.map((row) => ({ ...row, vec: featureVector(row, vocab) }));
  const tried = [];
  let fallback = null;
  for (let k = MIN_GROUPS; k <= MAX_GROUPS; k += 1) {
    const centroids = kmeans(prepared, k, KMEANS_SEED + k);
    const confidence = scoreConfidence(prepared, centroids, vocab);
    tried.push({ k, confidence });
    const candidate = { k, centroids, confidence };
    if (!fallback || confidence > fallback.confidence) fallback = candidate;
    if (confidence >= TARGET_CONFIDENCE) return { ...candidate, tried, reached_target: true };
  }
  return { ...fallback, tried, reached_target: false };
}

function assignLead(row, model, vocab) {
  const { distances } = nearest(featureVector(row, vocab), model.centroids);
  const post = posterior(distances);
  return { cluster_id: post.index + 1, posterior: post.p };
}

function buildAssignments(model, vocab, cells) {
  const stats = Array.from({ length: model.k }, emptyStats);
  const cellAssign = new Map();
  let high = 0;
  let total = 0;
  for (const row of cells) {
    const assigned = assignLead(row, model, vocab);
    cellAssign.set(cellKey(row), assigned.cluster_id);
    const bucket = stats[assigned.cluster_id - 1];
    bucket.n += row.n;
    bucket.prop += (Number(row.prop) || 0) * row.n;
    bucket.ncr += (Number(row.ncr) || 0) * row.n;
    bucket.tenure += (Number(row.tenure) || 0) * row.n;
    bump(bucket.stages, row.stage_pred || "", row.n);
    bump(bucket.segments, row.segment_tag || "", row.n);
    bump(bucket.statuses, row.status_text || "", row.n);
    if (assigned.posterior >= POSTERIOR_CUTOFF) high += row.n;
    total += row.n;
  }
  const used = new Set();
  const groups = stats.map((item, index) => ({
    category_id: index + 1,
    name: nameCluster(item, used),
    count: item.n,
    avg_propensity: item.n ? item.prop / item.n : 0,
    avg_ncr: item.n ? item.ncr / item.n : 0,
    avg_tenure_m01: item.n ? item.tenure / item.n : 0,
    top_stage: dominant(item.stages).key,
    top_segment: dominant(item.segments).key,
  })).filter((g) => g.count > 0);

  return {
    cellAssign,
    groups,
    confidence: total ? high / total : 0,
    leads: total,
  };
}

function asOfDate() {
  const today = get("SELECT date('now') AS d")?.d;
  const latest = get(`
    SELECT MAX(substr(LeadCreatedDate, 1, 10)) AS d
    FROM Dim_Lead
    WHERE LeadCreatedDate IS NOT NULL AND LeadCreatedDate NOT IN ('', 'null')
  `)?.d;
  if (today && latest) return today > latest ? today : latest;
  return today || latest || "2026-12-29";
}

function buildCohort(groups) {
  const asOf = asOfDate();
  const monthSql = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    const col = `tenure_m${String(n).padStart(2, "0")}`;
    return `
      AVG(CASE WHEN l.LeadCreatedDate <= date(?, '-${n} months') THEN CAST(m.${col} AS REAL) END) AS m${n},
      AVG(CASE WHEN l.LeadCreatedDate <= date(?, '-${n} months') THEN CASE WHEN lower(CAST(l.IsConverted AS TEXT)) = 'true' THEN 1.0 ELSE 0.0 END END) AS c${n},
      SUM(CASE WHEN l.LeadCreatedDate <= date(?, '-${n} months') THEN 1 ELSE 0 END) AS n${n}
    `;
  }).join(",\n");
  const params = [];
  for (let n = 1; n <= 12; n += 1) params.push(asOf, asOf, asOf);
  const rows = all(`
    SELECT c.cluster_id AS category_id,
           ${monthSql}
    FROM Dim_Lead_ML m
    JOIN Dim_Lead l ON l.LeadId = m.LeadId
    ${clusterJoinSql("m", "c")}
    WHERE l.LeadCreatedDate IS NOT NULL
      AND l.LeadCreatedDate NOT IN ('', 'null')
    GROUP BY 1
    ORDER BY 1
  `, params);

  const byId = new Map(rows.map((row) => [Number(row.category_id), row]));
  return {
    as_of: asOf,
    months: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
    metric: "conversion_and_stay_rate",
    conversion_kind: COHORT_CONVERSION_KIND,
    note: COHORT_NOTE,
    groups: groups.map((group) => {
      const row = byId.get(group.category_id) || {};
      return {
        category_id: group.category_id,
        name: group.name,
        rates: Array.from({ length: 12 }, (_, i) => {
          const rate = row[`m${i + 1}`];
          const conversion = row[`c${i + 1}`];
          const sample = Number(row[`n${i + 1}`] || 0);
          return {
            month: i + 1,
            rate: rate == null || sample === 0 ? null : Number(rate),
            conversion: conversion == null || sample === 0 ? null : Number(conversion),
            sample,
          };
        }),
      };
    }),
  };
}

function cohortHasConversion(cohort) {
  const groups = cohort?.groups;
  if (!Array.isArray(groups) || !groups.length) return false;
  if (cohort?.conversion_kind !== COHORT_CONVERSION_KIND) return false;
  return groups.every((group) => Array.isArray(group?.rates) && group.rates.length === 12 && group.rates.every((cell) => {
    if (!cell || !cell.sample || cell.rate == null) return true;
    return cell.conversion != null && Number.isFinite(Number(cell.conversion));
  }));
}

export function confidenceDefinition() {
  return "置信度 = 后验概率 ≥ 0.99 的线索占比。后验由线索到各簇中心的距离经 softmax（温度 0.10）得到。特征来自 S3 Demo Dim_Lead_ML 的 stage_pred、segment_tag、status_text、ml_propensity_prob、ncr_risk_score、tenure_m01、conv_90d_prob。";
}

function serializableModel(model) {
  if (!model) return null;
  const { vocab, ...rest } = model;
  return rest;
}

function persistModel(model) {
  const currentModelPath = modelPath();
  fs.mkdirSync(path.dirname(currentModelPath), { recursive: true });
  const tmpPath = `${currentModelPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(serializableModel(model)));
  fs.renameSync(tmpPath, currentModelPath);
}

function loadDiskModel(fingerprint) {
  const currentModelPath = modelPath();
  if (!fingerprint || !fs.existsSync(currentModelPath) || !assignReady()) return null;
  try {
    const model = JSON.parse(fs.readFileSync(currentModelPath, "utf8"));
    if (!model || model.fingerprint !== fingerprint || !Array.isArray(model.groups)) return null;
    attachAssignDb();
    return model;
  } catch {
    return null;
  }
}

function applyCohortNote(model) {
  if (model?.cohort) model.cohort.note = COHORT_NOTE;
  return model;
}

function ensureCohortConversion(model) {
  if (!model?.groups?.length) return applyCohortNote(model);
  if (cohortHasConversion(model.cohort)) return applyCohortNote(model);
  model.cohort = buildCohort(model.groups);
  persistModel(model);
  return model;
}

function hydrateCache({ refresh = false } = {}) {
  const fingerprint = readCrmFingerprint();
  if (!refresh && cache && cache.fingerprint === fingerprint && assignReady()) {
    attachAssignDb();
    return ensureCohortConversion(cache);
  }
  if (!refresh) {
    const disk = loadDiskModel(fingerprint);
    if (disk) {
      cache = ensureCohortConversion(disk);
      return cache;
    }
  }
  return null;
}

export function resetClusterCache() {
  cache = null;
}

export function getClusterModel({ refresh = false, includeCohort = true, onClusterReady = null } = {}) {
  if (!tableExists("Dim_Lead_ML") || !tableExists("Dim_Lead")) {
    throw new Error("S3 Demo Dim_Lead_ML is unavailable");
  }
  const hydrated = hydrateCache({ refresh });
  if (hydrated) {
    if (typeof onClusterReady === "function") onClusterReady(serializableModel(hydrated));
    if (includeCohort && !cohortHasConversion(hydrated.cohort)) {
      hydrated.cohort = buildCohort(hydrated.groups);
      persistModel(hydrated);
    }
    return hydrated;
  }
  const cells = loadCells();
  if (!cells.length) throw new Error("S3 Demo Dim_Lead_ML has no rows");
  const vocab = {
    stages: [...new Set(cells.map((r) => r.stage_pred || ""))].sort(),
    segments: [...new Set(cells.map((r) => r.segment_tag || ""))].sort(),
    statuses: [...new Set(cells.map((r) => r.status_text || ""))].sort(),
  };
  let chosen = chooseModel(cells, vocab);
  let assigned = buildAssignments(chosen, vocab, cells);
  if (assigned.confidence < TARGET_CONFIDENCE && chosen.k < MAX_GROUPS) {
    const prepared = cells.map((row) => ({ ...row, vec: featureVector(row, vocab) }));
    for (let k = chosen.k + 1; k <= MAX_GROUPS; k += 1) {
      const centroids = kmeans(prepared, k, KMEANS_SEED + k);
      const trial = { k, centroids, confidence: scoreConfidence(prepared, centroids, vocab) };
      const trialAssigned = buildAssignments(trial, vocab, cells);
      if (trialAssigned.confidence > assigned.confidence) {
        chosen = { ...trial, tried: chosen.tried, reached_target: trialAssigned.confidence >= TARGET_CONFIDENCE };
        assigned = trialAssigned;
      }
      if (trialAssigned.confidence >= TARGET_CONFIDENCE) break;
    }
  }
  writeAssignDb(cells, assigned.cellAssign);
  const confidence = assigned.confidence;
  const listCounts = new Map(
    all(`
      SELECT c.cluster_id AS category_id, COUNT(*) AS n
      FROM Dim_Lead_ML m
      ${clusterJoinSql("m", "c")}
      WHERE COALESCE(m.mobile_phone, '') <> ''
      GROUP BY 1
    `).map((row) => [Number(row.category_id), Number(row.n) || 0]),
  );
  const groups = assigned.groups.map((group) => ({
    ...group,
    list_count: listCounts.get(group.category_id) || 0,
  }));
  const listTotal = groups.reduce((sum, group) => sum + (group.list_count || 0), 0);
  cache = {
    k: groups.length,
    requested_k: chosen.k,
    confidence,
    confidence_pct: Math.round(confidence * 1000) / 10,
    confidence_definition: confidenceDefinition(),
    target: TARGET_CONFIDENCE,
    reached_target: confidence >= TARGET_CONFIDENCE,
    max_groups: MAX_GROUPS,
    leads: assigned.leads,
    list_total: listTotal,
    groups,
    tried: chosen.tried,
    vocab,
    cohort: null,
    built_at: new Date().toISOString(),
    db_path: resolveCrmDbPath(),
    source: "s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv",
    fingerprint: readCrmFingerprint(),
  };
  persistModel(cache);
  if (typeof onClusterReady === "function") onClusterReady(serializableModel(cache));
  if (includeCohort) {
    cache.cohort = buildCohort(groups);
    persistModel(cache);
  }
  return cache;
}

let buildPending = null;
let clusterWaiters = [];

function notifyClusterReady() {
  const waiters = clusterWaiters;
  clusterWaiters = [];
  waiters.forEach((waiter) => waiter.resolve(cache));
}

function startClusterWorker({ refresh = false } = {}) {
  if (buildPending) return buildPending;
  detachAssignDb();
  cache = refresh ? null : cache;
  buildPending = new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./cluster-worker.js", import.meta.url), {
      workerData: {
        refresh: Boolean(refresh),
        crmDbPath: resolveCrmDbPath(),
        assignPath: assignPath(),
        modelPath: modelPath(),
      },
    });
    worker.on("message", (msg) => {
      if (msg?.type === "cluster" && msg.model) {
        cache = msg.model;
        try {
          attachAssignDb();
        } catch {
          // assign db is attached on the next query if needed
        }
        notifyClusterReady();
        return;
      }
      if (msg?.type === "done" && msg.model) {
        cache = msg.model;
        try {
          attachAssignDb();
        } catch {
          // assign db is attached on the next query if needed
        }
        notifyClusterReady();
        resolve(cache);
        return;
      }
      if (msg?.type === "error") {
        const err = new Error(msg.error || "cluster worker failed");
        clusterWaiters.splice(0).forEach((waiter) => waiter.reject(err));
        reject(err);
      }
    });
    worker.on("error", (err) => {
      clusterWaiters.splice(0).forEach((waiter) => waiter.reject(err));
      reject(err);
    });
    worker.on("exit", (code) => {
      if (code !== 0 && buildPending) {
        const err = new Error(`cluster worker exited ${code}`);
        clusterWaiters.splice(0).forEach((waiter) => waiter.reject(err));
        reject(err);
      }
    });
  }).finally(() => {
    buildPending = null;
  });
  return buildPending;
}

export async function ensureClusterModel({ refresh = false, withCohort = false } = {}) {
  if (!refresh) {
    const hydrated = hydrateCache({ refresh: false });
    if (hydrated && (!withCohort || cohortHasConversion(hydrated.cohort))) return hydrated;
  }
  const pending = startClusterWorker({ refresh });
  if (!withCohort) {
    if (cache?.groups?.length && cache.fingerprint === readCrmFingerprint()) {
      attachAssignDb();
      return cache;
    }
    await new Promise((resolve, reject) => {
      clusterWaiters.push({ resolve, reject });
    });
    if (!cache) await pending;
    attachAssignDb();
    return cache;
  }
  const model = await pending;
  attachAssignDb();
  return model;
}

export function clusterLabel(categoryId, model = cache) {
  const group = model?.groups?.find((g) => g.category_id === Number(categoryId));
  if (!group) return "";
  return `${group.category_id} ${group.name}`;
}
