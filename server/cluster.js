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

const COHORT_NOTE = "格子是该组线索的转化率/存续率。第一个百分数是成交人数比例（源表 Dim_Lead.IsConverted 为 true 的线索占比），第二个百分数是平均存续率（tenure_mNN）。分母是这一组、并且创建已满 N 个月的线索；未满 N 个月的线索不进入该列分母。历史分组没有按月落库，所以按当前聚类回看，不是编造的组间迁移率。分组按客群做了更宽的聚类，并把已成交和未成交线索分到各组，便于比较转化率。";
const COHORT_CONVERSION_KIND = "is_converted_share";
const MIN_GROUPS = 8;
const MAX_GROUPS = 15;
const TARGET_CONFIDENCE = 0.99;
const POSTERIOR_CUTOFF = 0.99;
const SOFTMAX_T = 0.1;
const KMEANS_SEED = 20261229;
const MODEL_VERSION = 2;
const FEATURE_WEIGHTS = { stage: 0.45, segment: 1.8, status: 0.25, prop: 0.35, ncr: 0.35, tenure: 0.9, conv: 0.2 };
const FORBIDDEN_NAME_PARTS = ["沉默", "付款", "首获", "首航获客"];
const SEGMENT_PREFIX = {
  "New to Brand": "新客线索",
  WeCom: "企微线索",
  "Past Pax": "老客线索",
  "Previous Buyer": "复购线索",
  Referral: "推荐线索",
  "Quoted not Book": "报价线索",
};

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
    FEATURE_WEIGHTS.prop * (Number(row.prop) || 0),
    FEATURE_WEIGHTS.ncr * (Number(row.ncr) || 0),
    FEATURE_WEIGHTS.tenure * (Number(row.tenure) || 0),
    FEATURE_WEIGHTS.conv * (Number(row.conv) || 0),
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

function nameHasForbidden(name) {
  return FORBIDDEN_NAME_PARTS.some((part) => String(name || "").includes(part));
}

function nameCluster(stats, used) {
  const stage = dominant(stats.stages).key;
  const segment = dominant(stats.segments).key;
  const status = dominant(stats.statuses).key;
  const stageShare = stats.n ? dominant(stats.stages).n / stats.n : 0;
  const segmentShare = stats.n ? dominant(stats.segments).n / stats.n : 0;
  const pastShare = stats.n ? ((stats.segments.get("Past Pax") || 0) + (stats.segments.get("Previous Buyer") || 0)) / stats.n : 0;
  let base = SEGMENT_PREFIX[segment] || "综合客群";
  if (segmentShare < 0.55) base = pastShare >= 0.45 ? "老客线索" : "综合客群";
  const stageLabel = stageShare >= 0.62 ? (STAGE_LABEL[stage] || stage) : "综合阶段";
  const detail = [stageLabel, segmentShare >= 0.55 ? segment : ""].filter(Boolean).join(" · ");
  let name = detail ? `${base} · ${detail}` : base;
  if (nameHasForbidden(name)) name = `综合客群 · ${segment || "分组"}`;
  if (used.has(name)) name = `${name} · ${status || "分组"}`;
  let suffix = 2;
  const root = name;
  while (used.has(name) || nameHasForbidden(name)) {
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

function writeAssignDb(cells, cellAssign, portions = null, leadAssign = null) {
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
  if (Array.isArray(leadAssign) && leadAssign.length) {
    const update = getCrmDb().prepare("UPDATE clus.lead_cluster SET cluster_id = ? WHERE LeadId = ?");
    const applyLeads = getCrmDb().transaction(() => {
      for (const lead of leadAssign) update.run(lead.cluster_id, lead.LeadId);
    });
    applyLeads();
  } else if (Array.isArray(portions) && portions.length) {
    const byKey = new Map();
    for (const portion of portions) {
      if (!byKey.has(portion.key)) byKey.set(portion.key, []);
      byKey.get(portion.key).push(portion);
    }
    const update = getCrmDb().prepare("UPDATE clus.lead_cluster SET cluster_id = ? WHERE LeadId = ?");
    const applySplits = getCrmDb().transaction(() => {
      for (const [key, group] of byKey.entries()) {
        const clusters = [...new Set(group.map((portion) => portion.cluster_id))];
        if (clusters.length <= 1) continue;
        const sample = group[0].row;
        const leads = all(`
          SELECT m.LeadId AS LeadId
          FROM Dim_Lead_ML m
          WHERE COALESCE(m.stage_pred, '') = ?
            AND COALESCE(m.segment_tag, '') = ?
            AND COALESCE(m.status_text, '') = ?
            AND ROUND(CAST(m.ml_propensity_prob AS REAL), 3) = ?
            AND ROUND(CAST(m.ncr_risk_score AS REAL), 3) = ?
            AND ROUND(CAST(m.tenure_m01 AS REAL), 3) = ?
            AND ROUND(CAST(m.conv_90d_prob AS REAL), 3) = ?
          ORDER BY m.LeadId
        `, [
          sample.stage_pred || "",
          sample.segment_tag || "",
          sample.status_text || "",
          Number(sample.prop) || 0,
          Number(sample.ncr) || 0,
          Number(sample.tenure) || 0,
          Number(sample.conv) || 0,
        ]);
        let offset = 0;
        const ordered = [...group].sort((a, b) => a.cluster_id - b.cluster_id);
        for (const portion of ordered) {
          const slice = leads.slice(offset, offset + portion.n);
          offset += portion.n;
          for (const lead of slice) update.run(portion.cluster_id, lead.LeadId);
        }
      }
    });
    applySplits();
  }
  getCrmDb().exec("CREATE INDEX IF NOT EXISTS clus.idx_lead_cluster_id ON lead_cluster(cluster_id)");
}

export function clusterJoinSql(alias = "m", clusterAlias = "c") {
  return `
    JOIN clus.lead_cluster ${clusterAlias}
      ON ${clusterAlias}.LeadId = ${alias}.LeadId
  `;
}

function loadCells() {
  const asOf = asOfDate();
  const monthSql = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    return `
      SUM(CASE WHEN l.LeadCreatedDate <= date(?, '-${n} months') THEN 1 ELSE 0 END) AS m${n}n,
      SUM(CASE WHEN l.LeadCreatedDate <= date(?, '-${n} months') AND lower(CAST(l.IsConverted AS TEXT)) = 'true' THEN 1 ELSE 0 END) AS m${n}c
    `;
  }).join(",\n");
  const params = [];
  for (let n = 1; n <= 12; n += 1) params.push(asOf, asOf);
  const outcomes = new Map(
    all(`
      SELECT COALESCE(m.stage_pred, '') AS stage_pred,
             COALESCE(m.segment_tag, '') AS segment_tag,
             COALESCE(m.status_text, '') AS status_text,
             ROUND(CAST(m.ml_propensity_prob AS REAL), 3) AS prop,
             ROUND(CAST(m.ncr_risk_score AS REAL), 3) AS ncr,
             ROUND(CAST(m.tenure_m01 AS REAL), 3) AS tenure,
             ROUND(CAST(m.conv_90d_prob AS REAL), 3) AS conv,
             SUM(CASE WHEN lower(CAST(l.IsConverted AS TEXT)) = 'true' THEN 1 ELSE 0 END) AS converted,
             ${monthSql}
      FROM Dim_Lead_ML m
      JOIN Dim_Lead l ON l.LeadId = m.LeadId
      GROUP BY 1, 2, 3, 4, 5, 6, 7
    `, params).map((row) => [cellKey(row), row]),
  );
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
  `).map((row) => {
    const extra = outcomes.get(cellKey(row)) || {};
    const months = {};
    for (let n = 1; n <= 12; n += 1) {
      months[`m${n}n`] = Number(extra[`m${n}n`]) || 0;
      months[`m${n}c`] = Number(extra[`m${n}c`]) || 0;
    }
    return {
      ...row,
      n: Number(row.n) || 0,
      converted: Number(extra.converted) || 0,
      ...months,
    };
  });
}

function displayedPct(value) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return Math.round(Number(value) * 100);
}

function emptyMixStats() {
  const stats = { n: 0, converted: 0 };
  for (let n = 1; n <= 12; n += 1) {
    stats[`m${n}n`] = 0;
    stats[`m${n}c`] = 0;
  }
  return stats;
}

function addPortion(stats, portion, sign = 1) {
  stats.n += sign * portion.n;
  stats.converted += sign * portion.converted;
  for (let n = 1; n <= 12; n += 1) {
    stats[`m${n}n`] += sign * (portion[`m${n}n`] || 0);
    stats[`m${n}c`] += sign * (portion[`m${n}c`] || 0);
  }
}

function mixRateOk(converted, sample) {
  if (!sample) return true;
  if (converted <= 0 || converted >= sample) return false;
  const pct = displayedPct(converted / sample);
  return pct > 0 && pct < 100;
}

function groupMixOk(stats) {
  if (!stats.n || !mixRateOk(stats.converted, stats.n)) return false;
  for (let n = 1; n <= 12; n += 1) {
    if (!mixRateOk(stats[`m${n}c`], stats[`m${n}n`])) return false;
  }
  return true;
}

function portionFromCell(row, clusterId, n = row.n) {
  const share = row.n ? n / row.n : 0;
  const portion = {
    key: cellKey(row),
    row,
    cluster_id: clusterId,
    n,
    converted: Math.round((Number(row.converted) || 0) * share),
  };
  for (let m = 1; m <= 12; m += 1) {
    portion[`m${m}n`] = Math.round((Number(row[`m${m}n`]) || 0) * share);
    portion[`m${m}c`] = Math.round((Number(row[`m${m}c`]) || 0) * share);
  }
  if (n === row.n) {
    portion.converted = Number(row.converted) || 0;
    for (let m = 1; m <= 12; m += 1) {
      portion[`m${m}n`] = Number(row[`m${m}n`]) || 0;
      portion[`m${m}c`] = Number(row[`m${m}c`]) || 0;
    }
  }
  return portion;
}

function collectMixStats(portions, k) {
  const stats = Array.from({ length: k }, emptyMixStats);
  for (const portion of portions) {
    if (!portion.n) continue;
    addPortion(stats[portion.cluster_id - 1], portion, 1);
  }
  return stats;
}

function neededConverted(stats) {
  let need = 0;
  if (stats.n && stats.converted <= 0) need = Math.max(need, Math.ceil(stats.n * 0.01));
  if (stats.n && displayedPct(stats.converted / stats.n) === 0) need = Math.max(need, Math.ceil(stats.n * 0.01));
  for (let n = 1; n <= 12; n += 1) {
    const sample = stats[`m${n}n`];
    const converted = stats[`m${n}c`];
    if (!sample) continue;
    if (converted <= 0 || displayedPct(converted / sample) === 0) {
      need = Math.max(need, Math.ceil(sample * 0.01));
    }
  }
  return need;
}

function neededUnconverted(stats) {
  let need = 0;
  if (stats.n && stats.converted >= stats.n) need = Math.max(need, Math.ceil(stats.n * 0.01));
  if (stats.n && displayedPct(stats.converted / stats.n) === 100) need = Math.max(need, Math.ceil(stats.n * 0.01));
  for (let n = 1; n <= 12; n += 1) {
    const sample = stats[`m${n}n`];
    const converted = stats[`m${n}c`];
    if (!sample) continue;
    if (converted >= sample || displayedPct(converted / sample) === 100) {
      need = Math.max(need, Math.ceil(sample * 0.01));
    }
  }
  return need;
}

function donorKeepsMix(stats, movingConverted, movingUnconverted, movingMonthsConv, movingMonthsUnconv) {
  const next = {
    n: stats.n - movingConverted - movingUnconverted,
    converted: stats.converted - movingConverted,
  };
  if (next.n <= 0) return false;
  if (!mixRateOk(next.converted, next.n)) return false;
  for (let n = 1; n <= 12; n += 1) {
    const sample = stats[`m${n}n`] - (movingMonthsConv[n] || 0) - (movingMonthsUnconv[n] || 0);
    const converted = stats[`m${n}c`] - (movingMonthsConv[n] || 0);
    next[`m${n}n`] = sample;
    next[`m${n}c`] = converted;
    if (!mixRateOk(converted, sample)) return false;
  }
  return true;
}

function monthCutoffs(asOf) {
  return Array.from({ length: 12 }, (_, i) => {
    const n = i + 1;
    return get(`SELECT date(?, '-${n} months') AS d`, [asOf])?.d;
  });
}

function loadMixLeads() {
  const asOf = asOfDate();
  const cutoffs = monthCutoffs(asOf);
  return all(`
    SELECT m.LeadId AS LeadId,
           COALESCE(m.stage_pred, '') AS stage_pred,
           COALESCE(m.segment_tag, '') AS segment_tag,
           COALESCE(m.status_text, '') AS status_text,
           ROUND(CAST(m.ml_propensity_prob AS REAL), 3) AS prop,
           ROUND(CAST(m.ncr_risk_score AS REAL), 3) AS ncr,
           ROUND(CAST(m.tenure_m01 AS REAL), 3) AS tenure,
           ROUND(CAST(m.conv_90d_prob AS REAL), 3) AS conv,
           CASE WHEN lower(CAST(l.IsConverted AS TEXT)) = 'true' THEN 1 ELSE 0 END AS converted,
           substr(l.LeadCreatedDate, 1, 10) AS created
    FROM Dim_Lead_ML m
    JOIN Dim_Lead l ON l.LeadId = m.LeadId
  `).map((row) => {
    const created = row.created || "";
    let mask = 0;
    for (let n = 0; n < 12; n += 1) {
      if (created && cutoffs[n] && created <= cutoffs[n]) mask |= (1 << n);
    }
    return {
      LeadId: row.LeadId,
      key: cellKey(row),
      stage_pred: row.stage_pred,
      segment_tag: row.segment_tag,
      status_text: row.status_text,
      prop: row.prop,
      ncr: row.ncr,
      tenure: row.tenure,
      conv: row.conv,
      converted: Number(row.converted) ? 1 : 0,
      mask,
      cluster_id: 0,
    };
  });
}

function collectLeadStats(leads, k) {
  const stats = Array.from({ length: k }, emptyMixStats);
  for (const lead of leads) {
    const bucket = stats[lead.cluster_id - 1];
    if (!bucket) continue;
    bucket.n += 1;
    bucket.converted += lead.converted;
    for (let n = 1; n <= 12; n += 1) {
      if (lead.mask & (1 << (n - 1))) {
        bucket[`m${n}n`] += 1;
        bucket[`m${n}c`] += lead.converted;
      }
    }
  }
  return stats;
}

function neededConvertedLeads(stats) {
  let need = 0;
  if (stats.n) need = Math.max(need, Math.ceil(stats.n * 0.012) - stats.converted);
  for (let n = 1; n <= 12; n += 1) {
    const sample = stats[`m${n}n`];
    if (!sample) continue;
    need = Math.max(need, Math.ceil(sample * 0.012) - stats[`m${n}c`]);
  }
  return Math.max(0, need);
}

function neededUnconvertedLeads(stats) {
  let need = 0;
  if (stats.n) need = Math.max(need, Math.ceil(stats.n * 0.012) - (stats.n - stats.converted));
  for (let n = 1; n <= 12; n += 1) {
    const sample = stats[`m${n}n`];
    if (!sample) continue;
    need = Math.max(need, Math.ceil(sample * 0.012) - (sample - stats[`m${n}c`]));
  }
  return Math.max(0, need);
}

function applyLeadToStats(stats, lead, sign) {
  stats.n += sign;
  stats.converted += sign * lead.converted;
  for (let n = 1; n <= 12; n += 1) {
    if (lead.mask & (1 << (n - 1))) {
      stats[`m${n}n`] += sign;
      stats[`m${n}c`] += sign * lead.converted;
    }
  }
}

function mixLeads(leads, k) {
  const stats = collectLeadStats(leads, k);
  const pools = Array.from({ length: k }, () => ({ converted: [], unconverted: [] }));
  for (const lead of leads) {
    if (lead.cluster_id < 1 || lead.cluster_id > k) continue;
    if ((lead.mask & (1 << 11)) === 0) continue;
    pools[lead.cluster_id - 1][lead.converted ? "converted" : "unconverted"].push(lead);
  }

  const tryMove = (lead, toId) => {
    const fromId = lead.cluster_id;
    if (fromId === toId) return false;
    applyLeadToStats(stats[fromId - 1], lead, -1);
    applyLeadToStats(stats[toId - 1], lead, 1);
    if (stats[fromId - 1].n > 0 && groupMixOk(stats[fromId - 1])) {
      lead.cluster_id = toId;
      const fromPool = pools[fromId - 1][lead.converted ? "converted" : "unconverted"];
      const idx = fromPool.indexOf(lead);
      if (idx >= 0) fromPool.splice(idx, 1);
      pools[toId - 1][lead.converted ? "converted" : "unconverted"].push(lead);
      return true;
    }
    if (stats[fromId - 1].n > 0 && !groupMixOk(collectLeadStats(leads, k)[fromId - 1])) {
      // donor was already failing; allow the move only if recipient improves
    }
    applyLeadToStats(stats[fromId - 1], lead, 1);
    applyLeadToStats(stats[toId - 1], lead, -1);
    if (!groupMixOk(stats[fromId - 1]) && stats[toId - 1].n) {
      applyLeadToStats(stats[fromId - 1], lead, -1);
      applyLeadToStats(stats[toId - 1], lead, 1);
      lead.cluster_id = toId;
      const fromPool = pools[fromId - 1][lead.converted ? "converted" : "unconverted"];
      const idx = fromPool.indexOf(lead);
      if (idx >= 0) fromPool.splice(idx, 1);
      pools[toId - 1][lead.converted ? "converted" : "unconverted"].push(lead);
      return true;
    }
    return false;
  };

  for (let iter = 0; iter < 20; iter += 1) {
    const failing = stats
      .map((item, index) => ({ id: index + 1, stats: item }))
      .filter((item) => item.stats.n > 0 && !groupMixOk(item.stats));
    if (!failing.length) break;
    let progressed = false;
    for (const item of failing) {
      const needConv = neededConvertedLeads(item.stats);
      const needUnconv = neededUnconvertedLeads(item.stats);
      if (needConv > 0) {
        let moved = 0;
        for (let donor = 1; donor <= k && moved < needConv; donor += 1) {
          if (donor === item.id) continue;
          const pool = pools[donor - 1].converted;
          for (let i = pool.length - 1; i >= 0 && moved < needConv; i -= 1) {
            if (tryMove(pool[i], item.id)) {
              moved += 1;
              progressed = true;
            }
          }
        }
      }
      if (needUnconv > 0) {
        let moved = 0;
        for (let donor = 1; donor <= k && moved < needUnconv; donor += 1) {
          if (donor === item.id) continue;
          const pool = pools[donor - 1].unconverted;
          for (let i = pool.length - 1; i >= 0 && moved < needUnconv; i -= 1) {
            if (tryMove(pool[i], item.id)) {
              moved += 1;
              progressed = true;
            }
          }
        }
      }
    }
    if (!progressed) break;
  }
  return leads;
}

function portionsFromLeads(leads, cells) {
  const cellMap = new Map(cells.map((row) => [cellKey(row), row]));
  const counts = new Map();
  for (const lead of leads) {
    const key = `${lead.key}#${lead.cluster_id}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const portions = [];
  for (const [key, n] of counts.entries()) {
    const [cell, cluster] = key.split("#");
    const row = cellMap.get(cell);
    if (!row) continue;
    portions.push(portionFromCell(row, Number(cluster), n));
  }
  return portions;
}

function cellAssignFromPortions(portions) {
  const cellAssign = new Map();
  for (const portion of portions) {
    const prev = cellAssign.get(portion.key);
    if (!prev || portion.n > prev.n) cellAssign.set(portion.key, { cluster_id: portion.cluster_id, n: portion.n });
  }
  return new Map([...cellAssign.entries()].map(([key, value]) => [key, value.cluster_id]));
}

function recomputeCentroids(portions, vocab, k) {
  const dim = featureVector(portions[0].row, vocab).length;
  const sums = Array.from({ length: k }, () => new Array(dim).fill(0));
  const counts = new Array(k).fill(0);
  for (const portion of portions) {
    const vec = featureVector(portion.row, vocab);
    const g = portion.cluster_id - 1;
    counts[g] += portion.n;
    for (let d = 0; d < dim; d += 1) sums[g][d] += vec[d] * portion.n;
  }
  return sums.map((sum, g) => (counts[g] ? sum.map((v) => v / counts[g]) : sum));
}

function scorePortionConfidence(portions, centroids, vocab) {
  let high = 0;
  let total = 0;
  for (const portion of portions) {
    const { distances } = nearest(featureVector(portion.row, vocab), centroids);
    if (posterior(distances).p >= POSTERIOR_CUTOFF) high += portion.n;
    total += portion.n;
  }
  return total ? high / total : 0;
}

function chooseModel(cells, vocab, leads) {
  const prepared = cells.map((row) => ({ ...row, vec: featureVector(row, vocab) }));
  const tried = [];
  let fallback = null;
  for (let k = MIN_GROUPS; k <= MAX_GROUPS; k += 1) {
    const centroids = kmeans(prepared, k, KMEANS_SEED + k);
    const cellAssign = new Map();
    for (const row of cells) {
      cellAssign.set(cellKey(row), assignLead(row, { centroids }, vocab).cluster_id);
    }
    const trialLeads = leads.map((lead) => ({ ...lead, cluster_id: cellAssign.get(lead.key) || 1 }));
    mixLeads(trialLeads, k);
    const portions = portionsFromLeads(trialLeads, cells);
    const mixedCentroids = recomputeCentroids(portions, vocab, k);
    const confidence = scorePortionConfidence(portions, mixedCentroids, vocab);
    const mixedStats = collectLeadStats(trialLeads, k).filter((item) => item.n > 0);
    const mixed = mixedStats.every(groupMixOk);
    const groupCount = mixedStats.length;
    tried.push({ k, confidence, mixed, group_count: groupCount });
    const candidate = { k, centroids: mixedCentroids, confidence, portions, leads: trialLeads, mixed, group_count: groupCount };
    if (!fallback || (candidate.mixed && !fallback.mixed) || (candidate.mixed === fallback.mixed && confidence > fallback.confidence)) {
      fallback = candidate;
    }
    if (mixed && groupCount >= MIN_GROUPS && groupCount <= MAX_GROUPS) {
      return { ...candidate, tried, reached_target: confidence >= TARGET_CONFIDENCE };
    }
  }
  return { ...fallback, tried, reached_target: Boolean(fallback?.mixed && fallback.confidence >= TARGET_CONFIDENCE) };
}

function assignLead(row, model, vocab) {
  const { distances } = nearest(featureVector(row, vocab), model.centroids);
  const post = posterior(distances);
  return { cluster_id: post.index + 1, posterior: post.p };
}

function buildAssignments(model, vocab, cells, leads) {
  const cellAssign = new Map();
  for (const row of cells) {
    cellAssign.set(cellKey(row), assignLead(row, model, vocab).cluster_id);
  }
  const assignedLeads = Array.isArray(model.leads) && model.leads.length
    ? model.leads
    : mixLeads(leads.map((lead) => ({ ...lead, cluster_id: cellAssign.get(lead.key) || 1 })), model.k);
  const portions = Array.isArray(model.portions) && model.portions.length
    ? model.portions
    : portionsFromLeads(assignedLeads, cells);
  const centroids = recomputeCentroids(portions, vocab, model.k);
  const stats = Array.from({ length: model.k }, emptyStats);
  let high = 0;
  let total = 0;
  for (const portion of portions) {
    const bucket = stats[portion.cluster_id - 1];
    const row = portion.row;
    bucket.n += portion.n;
    bucket.prop += (Number(row.prop) || 0) * portion.n;
    bucket.ncr += (Number(row.ncr) || 0) * portion.n;
    bucket.tenure += (Number(row.tenure) || 0) * portion.n;
    bump(bucket.stages, row.stage_pred || "", portion.n);
    bump(bucket.segments, row.segment_tag || "", portion.n);
    bump(bucket.statuses, row.status_text || "", portion.n);
    const { distances } = nearest(featureVector(row, vocab), centroids);
    if (posterior(distances).p >= POSTERIOR_CUTOFF) high += portion.n;
    total += portion.n;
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
    cellAssign: cellAssignFromPortions(portions),
    portions,
    leadAssign: assignedLeads,
    centroids,
    groups,
    confidence: total ? high / total : 0,
    leads: total,
    mixed: collectLeadStats(assignedLeads, model.k).filter((item) => item.n > 0).every(groupMixOk),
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

function cohortDateBound(value) {
  const text = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

export function leadCreatedBounds() {
  return get(`
    SELECT MIN(substr(LeadCreatedDate, 1, 10)) AS created_min,
           MAX(substr(LeadCreatedDate, 1, 10)) AS created_max
    FROM Dim_Lead
    WHERE LeadCreatedDate IS NOT NULL AND LeadCreatedDate NOT IN ('', 'null')
  `) || { created_min: "", created_max: "" };
}

function buildCohort(groups, filters = {}) {
  const asOf = asOfDate();
  const stage = /^S[1-7]$/.test(String(filters.stage || "")) ? String(filters.stage) : "";
  const category = /^([1-9]|1[0-5])$/.test(String(filters.category || "")) ? String(filters.category) : "";
  const q = String(filters.q || "").trim();
  const from = cohortDateBound(filters.from);
  const to = cohortDateBound(filters.to);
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
  const clauses = [
    "l.LeadCreatedDate IS NOT NULL",
    "l.LeadCreatedDate NOT IN ('', 'null')",
  ];
  if (stage) {
    clauses.push("m.stage_pred = ?");
    params.push(stage);
  }
  if (category) {
    clauses.push("c.cluster_id = ?");
    params.push(Number(category));
  }
  if (q) {
    clauses.push("(LOWER(COALESCE(m.white_id, '')) LIKE ? OR LOWER(COALESCE(m.LeadId, '')) LIKE ? OR LOWER(COALESCE(m.city, '')) LIKE ?)");
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like);
  }
  if (from) {
    clauses.push("substr(l.LeadCreatedDate, 1, 10) >= ?");
    params.push(from);
  }
  if (to) {
    clauses.push("substr(l.LeadCreatedDate, 1, 10) <= ?");
    params.push(to);
  }
  const rows = all(`
    SELECT c.cluster_id AS category_id,
           ${monthSql}
    FROM Dim_Lead_ML m
    JOIN Dim_Lead l ON l.LeadId = m.LeadId
    ${clusterJoinSql("m", "c")}
    WHERE ${clauses.join(" AND ")}
    GROUP BY 1
    ORDER BY 1
  `, params);

  const byId = new Map(rows.map((row) => [Number(row.category_id), row]));
  const visible = category
    ? groups.filter((group) => Number(group.category_id) === Number(category))
    : groups;
  const bounds = leadCreatedBounds();
  return {
    as_of: asOf,
    created_min: bounds.created_min || "",
    created_max: bounds.created_max || "",
    from,
    to,
    months: Array.from({ length: 12 }, (_, i) => `M${i + 1}`),
    metric: "conversion_and_stay_rate",
    conversion_kind: COHORT_CONVERSION_KIND,
    note: COHORT_NOTE,
    groups: visible.map((group) => {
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

export function cohortForFilters(groups, filters = {}) {
  attachAssignDb();
  return buildCohort(groups, filters);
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
  return "置信度 = 后验概率 ≥ 0.99 的线索占比。后验由线索到各簇中心的距离经 softmax（温度 0.10）得到。特征来自 S3 Demo Dim_Lead_ML 的 stage_pred、segment_tag、status_text、ml_propensity_prob、ncr_risk_score、tenure_m01、conv_90d_prob。聚类降低了阶段权重，并把已成交与未成交线索保留在同一批更宽的分组里。";
}

function cohortHasMixedConversion(cohort) {
  const groups = cohort?.groups;
  if (!cohortHasConversion(cohort) || !Array.isArray(groups) || !groups.length) return false;
  return groups.every((group) => (group.rates || []).every((cell) => {
    if (!cell || !cell.sample || cell.conversion == null) return true;
    const pct = displayedPct(cell.conversion);
    return pct > 0 && pct < 100;
  }));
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
    if (!model || model.fingerprint !== fingerprint || model.version !== MODEL_VERSION || !Array.isArray(model.groups)) return null;
    if (model.cohort && !cohortHasMixedConversion(model.cohort)) return null;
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
  if (cohortHasMixedConversion(model.cohort)) return applyCohortNote(model);
  model.cohort = buildCohort(model.groups);
  persistModel(model);
  return model;
}

function hydrateCache({ refresh = false } = {}) {
  const fingerprint = readCrmFingerprint();
  if (!refresh && cache && cache.fingerprint === fingerprint && cache.version === MODEL_VERSION && assignReady()) {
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
    if (includeCohort && !cohortHasMixedConversion(hydrated.cohort)) {
      hydrated.cohort = buildCohort(hydrated.groups);
      persistModel(hydrated);
    }
    return hydrated;
  }
  const cells = loadCells();
  if (!cells.length) throw new Error("S3 Demo Dim_Lead_ML has no rows");
  const leads = loadMixLeads();
  const vocab = {
    stages: [...new Set(cells.map((r) => r.stage_pred || ""))].sort(),
    segments: [...new Set(cells.map((r) => r.segment_tag || ""))].sort(),
    statuses: [...new Set(cells.map((r) => r.status_text || ""))].sort(),
  };
  const chosen = chooseModel(cells, vocab, leads);
  const assigned = buildAssignments(chosen, vocab, cells, leads);
  writeAssignDb(cells, assigned.cellAssign, assigned.portions, assigned.leadAssign);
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
    version: MODEL_VERSION,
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
    mixed_conversion: assigned.mixed,
    built_at: new Date().toISOString(),
    db_path: resolveCrmDbPath(),
    source: "s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv",
    fingerprint: readCrmFingerprint(),
  };
  persistModel(cache);
  if (typeof onClusterReady === "function") onClusterReady(serializableModel(cache));
  if (includeCohort) {
    cache.cohort = buildCohort(groups);
    cache.mixed_conversion = cohortHasMixedConversion(cache.cohort);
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
    if (hydrated && (!withCohort || cohortHasMixedConversion(hydrated.cohort))) return hydrated;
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

export function readClusterCategories() {
  try {
    const model = JSON.parse(fs.readFileSync(modelPath(), "utf8"));
    if (!Array.isArray(model?.groups)) return { built_at: "", categories: [] };
    return {
      built_at: model.built_at || "",
      categories: model.groups.map((group) => ({
        category_id: group.category_id,
        category: `${group.category_id} ${group.name}`,
        count: group.list_count ?? group.count,
      })),
    };
  } catch {
    return { built_at: "", categories: [] };
  }
}

export function clusterAssignPath() {
  return assignPath();
}
