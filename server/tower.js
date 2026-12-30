import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, resolveDbPath, tableExists } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../data");

const OVERVIEW_LOOKBACKS = [180, 90, 60, 30];
const OVERVIEW_WINDOWS = [7, 30, 60, 90];
const OVERVIEW_SERIES_COLORS = {
  180: "#8A97A5",
  90: "#2E7D5B",
  60: "#B8860B",
  30: "#2E4C70",
};

let overviewHistoryCache = null;

export function towerCachePath() {
  return process.env.VIKING_TOWER_CACHE_PATH || path.join(DATA_DIR, "tower_overview_cache.json");
}

export function towerFingerprint() {
  const dbPath = resolveDbPath();
  try {
    const stat = fs.statSync(dbPath);
    return `${stat.size}:${Math.trunc(stat.mtimeMs)}`;
  } catch {
    return "missing";
  }
}

export function towerPageKey(query = {}) {
  const voyage = pageArgs({ query: { page: query.voyage_page, size: query.voyage_size } }, 12);
  const focus = pageArgs({ query: { page: query.focus_page, size: query.focus_size } }, 8);
  return `${voyage.page}:${voyage.size}:${focus.page}:${focus.size}`;
}

function pageArgs(req, fallback = 12) {
  const size = Math.min(50, Math.max(1, Number(req.query.size || fallback) || fallback));
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  return { page, size, offset: (page - 1) * size };
}

function pageMeta(total, page, size, shown) {
  const pages = Math.max(1, Math.ceil(Number(total || 0) / size));
  const safePage = Math.min(page, pages);
  return { total: Number(total || 0), page: safePage, pages, page_size: size, shown };
}

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length < 7) return "****";
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

function leadSelect() {
  return `
    SELECT l.LeadId AS customer_id, l.LeadId, l.ProfileId, l.City AS city, l.Status AS status_text,
           l.LeadSegment AS segment_tag, l.MarketingChannel AS channel, l.LeadQuality AS lead_quality,
           l.MobilePhone AS mobile_phone, l.IsConverted,
           m.stage_pred, m.ml_propensity_prob, m.ml_go_nogo, m.ml_coeff_beta, m.ml_corr_r,
           m.conv_7d_prob, m.conv_30d_prob, m.conv_60d_prob, m.conv_90d_prob,
           m.ncr_risk_score, m.cluster_id, m.ml_model_name, m.ml_model_version, m.ml_run_id, m.ml_scored_at,
           m.tenure_m01, m.tenure_m02, m.tenure_m03, m.tenure_m04, m.tenure_m05, m.tenure_m06,
           m.tenure_m07, m.tenure_m08, m.tenure_m09, m.tenure_m10, m.tenure_m11, m.tenure_m12,
           m.churn_decay_m01, m.churn_decay_m02, m.churn_decay_m03, m.churn_decay_m04,
           m.churn_decay_m05, m.churn_decay_m06, m.churn_decay_m07, m.churn_decay_m08,
           m.churn_decay_m09, m.churn_decay_m10, m.churn_decay_m11, m.churn_decay_m12
    FROM Dim_Lead l
    LEFT JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
  `;
}

function publicLead(row) {
  if (!row) return null;
  const { mobile_phone, ...rest } = row;
  return { ...rest, phone_mask: maskPhone(mobile_phone), viking_id: row.customer_id };
}

function categoryOf(row) {
  const stage = row.stage_pred || "";
  const segment = row.segment_tag || row.LeadSegment || "";
  const status = row.status_text || row.Status || "";
  const propensity = Number(row.ml_propensity_prob) || 0;
  const risk = Number(row.ncr_risk_score) || 0;
  if (stage === "S7") return "8 取消挽回";
  if (stage === "S6") return "3 履约在途";
  if (stage === "S5" && risk >= 0.12) return "4 付款风险";
  if (status === "Unqualified") return "5 服务问题";
  if (stage === "S2") return "7 沉默 ≥30 天";
  if (segment === "Past Pax" || segment === "Previous Buyer") return "1 复购家庭";
  if (propensity >= 0.75 || segment === "Quoted not Book" || stage === "S4") return "6 高意向";
  return "2 首航客人";
}

function alertFor(row) {
  const stage = row.stage_pred || "S1";
  const status = row.status_text || row.Status || "";
  if (stage === "S7") return "舱位已释放 → 挽回专案";
  if (stage === "S6") return "出行前资料未齐 → 提醒补齐";
  if (stage === "S5" && Number(row.ncr_risk_score) >= 0.12) return "尾款未付 → 财务协同";
  if (stage === "S5") return "订金已付 → 核对尾款安排";
  if (stage === "S4" && Number(row.ml_propensity_prob) >= 0.7) return "报价待确认 → 优先外呼";
  if (stage === "S4") return "已报价未回复 → 跟进报价";
  if (stage === "S3") return "资格已过 → 推送方案";
  if (stage === "S2") return "互动后未推进 → 唤醒跟进";
  if ((row.segment_tag || row.LeadSegment) === "Past Pax") return "老客问新航线 → 不新建档";
  if (status === "New") return "今日留资 → 首次外呼";
  return "按当前阶段安排跟进并记录结果";
}

function isoDay(value) {
  const text = String(value || "").trim();
  if (!text || text === "null" || text === "None") return "";
  if (/^\d{8}$/.test(text)) return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  return text.slice(0, 10);
}

function shiftIsoDay(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return "";
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function latestOverviewDataDate() {
  const candidates = [];
  if (tableExists("Dim_Lead")) {
    candidates.push(isoDay(get("SELECT MAX(LeadCreatedDate) AS d FROM Dim_Lead")?.d));
    candidates.push(isoDay(get("SELECT MAX(CreatedDate) AS d FROM Dim_Lead")?.d));
    candidates.push(isoDay(get("SELECT MAX(EtlDate) AS d FROM Dim_Lead")?.d));
  }
  if (tableExists("kaptiotravel__itinerary__c")) {
    candidates.push(isoDay(get("SELECT MAX(substr(CreatedDate, 1, 10)) AS d FROM kaptiotravel__itinerary__c")?.d));
    candidates.push(isoDay(get("SELECT MAX(EtlDate) AS d FROM kaptiotravel__itinerary__c")?.d));
  }
  return candidates.filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort().pop() || "";
}

function overviewHistory() {
  if (overviewHistoryCache) return overviewHistoryCache;
  const latest = latestOverviewDataDate();
  if (!latest) return null;
  const slices = OVERVIEW_LOOKBACKS.map((daysAgo) => ({
    days_ago: daysAgo,
    label: `${daysAgo}天前`,
    as_of: shiftIsoDay(latest, -daysAgo),
    color: OVERVIEW_SERIES_COLORS[daysAgo],
  })).filter((slice) => slice.as_of);

  const conversionSelect = slices.flatMap((slice, index) => ([
    `SUM(CASE WHEN substr(COALESCE(NULLIF(l.LeadCreatedDate, ''), l.CreatedDate), 1, 10) <= '${slice.as_of}' THEN 1 ELSE 0 END) AS n${index}`,
    ...OVERVIEW_WINDOWS.map((window) => (
      `AVG(CASE WHEN substr(COALESCE(NULLIF(l.LeadCreatedDate, ''), l.CreatedDate), 1, 10) <= '${slice.as_of}' THEN CAST(m.conv_${window}d_prob AS REAL) END) AS c${window}_${index}`
    )),
  ])).join(",\n      ");
  const conversionRow = tableExists("Dim_Lead") && tableExists("Dim_Lead_ML")
    ? get(`
      SELECT ${conversionSelect}
      FROM Dim_Lead l
      JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
    `)
    : null;

  const revenueSelect = slices.flatMap((slice, index) => ([
    `SUM(CASE WHEN substr(i.CreatedDate, 1, 10) <= '${slice.as_of}' THEN 1 ELSE 0 END) AS n${index}`,
    ...OVERVIEW_WINDOWS.map((window) => (
      `AVG(CASE WHEN substr(i.CreatedDate, 1, 10) <= '${slice.as_of}' THEN CAST(m.forecast_ncr_by_pax_${window}d AS REAL) END) AS ncr${window}_${index}`
    )),
  ])).join(",\n      ");
  const revenueRow = tableExists("kaptiotravel__itinerary__c") && tableExists("kaptiotravel__itinerary__c_ML")
    ? get(`
      SELECT ${revenueSelect}
      FROM kaptiotravel__itinerary__c i
      JOIN kaptiotravel__itinerary__c_ML m ON m.Id = i.Id
    `)
    : null;

  const scoredAt = tableExists("Dim_Lead_ML")
    ? isoDay(get("SELECT MAX(ml_scored_at) AS d FROM Dim_Lead_ML")?.d)
    : "";
  const snapshotDate = tableExists("Dim_Lead_ML")
    ? isoDay(get("SELECT MAX(ml_feature_snapshot_date) AS d FROM Dim_Lead_ML")?.d)
    : "";

  overviewHistoryCache = {
    latest_data_date: latest,
    windows: OVERVIEW_WINDOWS,
    scored_at: scoredAt,
    feature_snapshot_date: snapshotDate,
    conversion: {
      metric: "avg_conv_prob",
      method: "leads_created_on_or_before_as_of",
      date_field: "Dim_Lead.LeadCreatedDate",
      note: `库内转化打分只有 ${scoredAt || "当前"} 一次快照。各条线按线索创建日截到对应截至日，再平均该批线索的 7/30/60/90 天转化概率。`,
      series: slices.map((slice, index) => ({
        ...slice,
        sample: Number(conversionRow?.[`n${index}`] || 0),
        values: OVERVIEW_WINDOWS.map((window) => Number(conversionRow?.[`c${window}_${index}`] || 0)),
      })),
    },
    revenue: {
      metric: "avg_forecast_ncr_cny",
      currency: "CNY",
      method: "itineraries_created_on_or_before_as_of",
      date_field: "kaptiotravel__itinerary__c.CreatedDate",
      note: `库内收入预测打分只有 ${scoredAt || "当前"} 一次快照。各条线按行程创建日截到对应截至日，再平均该批行程的 7/30/60/90 天每客预测收入（人民币）。`,
      series: slices.map((slice, index) => ({
        ...slice,
        sample: Number(revenueRow?.[`n${index}`] || 0),
        values: OVERVIEW_WINDOWS.map((window) => Number(revenueRow?.[`ncr${window}_${index}`] || 0)),
      })),
    },
  };
  return overviewHistoryCache;
}

export function computeTowerPayload(query = {}) {
  const follow = get("SELECT COUNT(*) AS n FROM Dim_Lead").n;
  const high = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE CAST(ml_propensity_prob AS REAL) >= 0.75").n;
  const ncr = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE CAST(ncr_risk_score AS REAL) >= 0.6").n;
  const calls = get("SELECT COUNT(*) AS n, SUM(connected) AS c FROM fact_aliyun_cdr_detail_ML");
  const connectRate = calls.n ? Number(calls.c || 0) / calls.n : 0;
  const stages = all(`
    SELECT stage_pred AS stage, COUNT(*) AS count
    FROM Dim_Lead_ML
    GROUP BY stage_pred
    ORDER BY stage_pred
  `);
  const channels = all(`
    SELECT COALESCE(NULLIF(channel, ''), '未知') AS channel,
           COUNT(*) AS total,
           SUM(CASE WHEN stage_pred IN ('S4','S5','S6') THEN 1 ELSE 0 END) AS converted
    FROM Dim_Lead_ML
    GROUP BY 1
    ORDER BY total DESC
    LIMIT 8
  `).map((c) => ({ ...c, rate: c.total ? c.converted / c.total : 0 }));
  const voyagePage = pageArgs({ query: { page: query.voyage_page, size: query.voyage_size } }, 12);
  const voyageTotal = get("SELECT COUNT(*) AS n FROM voyage_board").n;
  const voyages = all(`
    SELECT voyage_id, sailing_date, route_name, vessel_name,
           vessel_inv_sold_cabin, vessel_inv_available_cabin, vessel_inv_capacity_gap_cabin,
           vessel_inv_occupancy_pct, suggested_price_eur
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT ? OFFSET ?
  `, [voyagePage.size, voyagePage.offset]);
  const focusPage = pageArgs({ query: { page: query.focus_page, size: query.focus_size } }, 8);
  const focusTotal = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE CAST(ml_propensity_prob AS REAL) >= 0.75 OR CAST(ncr_risk_score AS REAL) >= 0.6").n;
  const focusIds = all(`
    SELECT LeadId
    FROM Dim_Lead_ML
    WHERE CAST(ml_propensity_prob AS REAL) >= 0.75 OR CAST(ncr_risk_score AS REAL) >= 0.6
    ORDER BY CAST(ncr_risk_score AS REAL) DESC, CAST(ml_propensity_prob AS REAL) DESC, rowid ASC
    LIMIT ? OFFSET ?
  `, [focusPage.size, focusPage.offset]);
  const focus = focusIds.map(({ LeadId }) => get(`${leadSelect()} WHERE l.LeadId = ? LIMIT 1`, [LeadId])).filter(Boolean).map((row) => ({
    ...publicLead(row),
    category: categoryOf(row),
    alert_text: alertFor(row),
    action_text: alertFor(row).split("→").pop().trim(),
  }));
  return {
    kpis: { follow, high, ncr, connectRate },
    stages,
    channels,
    voyages,
    focus,
    voyage_page: pageMeta(voyageTotal, voyagePage.page, voyagePage.size, voyages.length),
    focus_page: pageMeta(focusTotal, focusPage.page, focusPage.size, focus.length),
    history: overviewHistory(),
  };
}

export function readTowerDiskCache() {
  try {
    const raw = JSON.parse(fs.readFileSync(towerCachePath(), "utf8"));
    if (!raw || raw.fingerprint !== towerFingerprint() || !raw.pages || typeof raw.pages !== "object") return null;
    return raw;
  } catch {
    return null;
  }
}

export function writeTowerDiskCache(pages) {
  const payload = {
    fingerprint: towerFingerprint(),
    saved_at: new Date().toISOString(),
    pages,
  };
  fs.mkdirSync(path.dirname(towerCachePath()), { recursive: true });
  fs.writeFileSync(towerCachePath(), JSON.stringify(payload));
}
