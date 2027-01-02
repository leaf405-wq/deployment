import { spawn } from "node:child_process";
import fs from "node:fs";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getIdentity } from "../cursor/identity.js";
import { all, get, getDb, resolveDbPath, run, tableExists } from "./db.js";
import { clusterAssignPath, clusterJoinSql, clusterLabel, cohortForFilters, ensureClusterModel, leadCreatedBounds, readClusterCategories, readCrmFingerprint, resetClusterCache } from "./cluster.js";
import { getTowerPayload, warmTowerCache } from "./tower-cache.js";
import { all as crmAll, closeCrmDb, crmLeadHasConverted, get as crmGet, resolveCrmDbPath, tableExists as crmTableExists } from "./crmdb.js";
import { getLeadTree, leadTreeReady, listLeadTreeRows, warmLeadTree } from "./lead-tree.js";
import { mountSwagger } from "./swagger.js";
import { buildMl2Validation } from "./ml2-fit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const app = express();
app.use(express.json({ limit: "32kb" }));
app.use("/api", async (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const identity = await getIdentity(req);
    if (!identity.verified) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  } catch (err) {
    console.error(err);
    res.status(401).json({ error: "unauthorized" });
  }
});

const SOURCE_TABLES = [
  "kaptiotravel__itinerary__c",
  "Dim_Lead",
  "dim_task_all",
  "lead_tracking",
  "fact_aliyun_cdr_detail",
  "fact_customer_journey",
  "fact_wechat_user_interaction",
  "fact_wecom_customer_action",
  "dim_passenger",
  "dim_coupon",
  "payment_application__c",
  "dim_event",
  "complaint_log__c",
  "dim_pre_quote",
];

function pct(n) {
  return Math.round((Number(n) || 0) * 1000) / 10;
}

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length < 7) return "****";
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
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

function matrix(rows, predKey, actualKey, threshold, actualThreshold = threshold) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const row of rows) {
    const pred = Number(row[predKey]) >= threshold;
    const actual = Number(row[actualKey]) >= actualThreshold;
    if (pred && actual) tp += 1;
    else if (pred && !actual) fp += 1;
    else if (!pred && actual) fn += 1;
    else tn += 1;
  }
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const accuracy = rows.length ? (tp + tn) / rows.length : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, tn, precision, recall, accuracy, f1, sample: rows.length, threshold };
}

function wrap(handler) {
  return (req, res) => {
    Promise.resolve()
      .then(() => handler(req, res))
      .catch((err) => {
        console.error(err);
        if (!res.headersSent) res.status(500).json({ error: err.message || "query failed" });
      });
  };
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

const CATEGORY_SQL = `
  CASE
    WHEN m.stage_pred = 'S7' THEN '8 取消挽回'
    WHEN m.stage_pred = 'S6' THEN '3 履约在途'
    WHEN m.stage_pred = 'S5' AND CAST(COALESCE(m.ncr_risk_score, 0) AS REAL) >= 0.12 THEN '4 付款风险'
    WHEN l.Status = 'Unqualified' THEN '5 服务问题'
    WHEN m.stage_pred = 'S2' THEN '7 沉默 ≥30 天'
    WHEN l.LeadSegment IN ('Past Pax', 'Previous Buyer') THEN '1 复购家庭'
    WHEN CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) >= 0.75 OR l.LeadSegment = 'Quoted not Book' OR m.stage_pred = 'S4' THEN '6 高意向'
    ELSE '2 首航客人'
  END
`;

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

function tagClass(row) {
  if (row.stage_pred === "S5" || row.stage_pred === "S6") return "运营部";
  if (row.LeadSegment === "Past Pax" || row.LeadSegment === "Previous Buyer") return "个人 / 身份";
  return "营销 Lead";
}

function maskKey(value) {
  const text = String(value || "");
  if (text.length < 6) return text ? "****" : "—";
  return `${text.slice(0, 3)}***${text.slice(-2)}`;
}

function ensureFeedbackTables() {
  run(`CREATE TABLE IF NOT EXISTS score_feedback (
    customer_id TEXT, verdict TEXT, note TEXT, created_at TEXT
  )`);
  run(`CREATE TABLE IF NOT EXISTS score_corrections (
    target_type TEXT, target_id TEXT, verdict TEXT, before_json TEXT, after_json TEXT, created_at TEXT
  )`);
}

function latestCorrection(targetType, targetId) {
  ensureFeedbackTables();
  return get(
    "SELECT * FROM score_corrections WHERE target_type = ? AND target_id = ? ORDER BY created_at DESC LIMIT 1",
    [targetType, targetId],
  );
}

function registryColumns() {
  try {
    return new Set(all("PRAGMA table_info(score_registry)").map((row) => row.name));
  } catch {
    return new Set();
  }
}

function parseScoreWindow(value) {
  const days = Number(value || 30);
  return [7, 30, 60, 90].includes(days) ? days : 30;
}

function formatScoreDelta(current, previous) {
  if (previous == null || previous === "" || Number.isNaN(Number(previous))) return "（—）";
  const points = Math.round((Number(current) - Number(previous)) * 1000) / 10;
  const sign = points > 0 ? "+" : "";
  return `（${sign}${points.toFixed(1)}%）`;
}

function readScoreModels(windowDays = 30) {
  const columns = registryColumns();
  const rows = columns.has("window_days")
    ? all("SELECT * FROM score_registry WHERE CAST(window_days AS INTEGER) = ? ORDER BY rowid", [windowDays])
    : all("SELECT * FROM score_registry");
  return rows.map((row) => ({
    ...row,
    window_days: row.window_days == null ? windowDays : Number(row.window_days),
    previous_value: row.previous_value == null || row.previous_value === "" ? null : Number(row.previous_value),
    delta_text: formatScoreDelta(row.metric_value, row.previous_value),
  }));
}

function explainFor(name, windowDays = 30) {
  const columns = registryColumns();
  const model = columns.has("window_days")
    ? get("SELECT * FROM score_registry WHERE score_name = ? AND CAST(window_days AS INTEGER) = ?", [name, windowDays])
    : get("SELECT * FROM score_registry WHERE score_name = ?", [name]);
  if (!model) return null;
  if (name === "线索转化") {
    const lead = get(`
      SELECT l.LeadId AS customer_id, l.City AS city, l.Status AS status_text, l.LeadSegment AS segment_tag,
             l.MarketingChannel AS channel, m.stage_pred, m.ml_propensity_prob, m.ncr_risk_score
      FROM Dim_Lead_ML m JOIN Dim_Lead l ON l.LeadId = m.LeadId
      WHERE CAST(m.ml_propensity_prob AS REAL) >= 0.8
      ORDER BY CAST(m.ml_propensity_prob AS REAL) DESC LIMIT 1
    `);
    const base = Number(get("SELECT AVG(CAST(ml_propensity_prob AS REAL)) AS v FROM Dim_Lead_ML")?.v || 0);
    const prob = Number(lead?.ml_propensity_prob || 0);
    const stageAvg = Number(get("SELECT AVG(CAST(ml_propensity_prob AS REAL)) AS v FROM Dim_Lead_ML WHERE stage_pred = ?", [lead?.stage_pred || "S1"])?.v || 0);
    const channelAvg = Number(get("SELECT AVG(CAST(ml_propensity_prob AS REAL)) AS v FROM Dim_Lead_ML WHERE channel = ?", [lead?.channel || ""])?.v || 0);
    const bars = [
      { label: `当前阶段 ${lead?.stage_pred || "—"}`, value: stageAvg - base, text: `${Math.round(stageAvg * 100)}%` },
      { label: `渠道 ${lead?.channel || "—"}`, value: channelAvg - base, text: `${Math.round(channelAvg * 100)}%` },
      { label: `标签 ${lead?.segment_tag || "—"}`, value: prob - stageAvg, text: `${Math.round(prob * 100)}%` },
      { label: "NCR 风险", value: -Number(lead?.ncr_risk_score || 0), text: `${Math.round(Number(lead?.ncr_risk_score || 0) * 100)}%` },
    ];
    return {
      title: "线索转化 · 解释",
      sub: `${lead?.customer_id || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)} · 基准转化 ${Math.round(base * 100)}%`,
      chart_title: `单案例对照 · ${lead?.customer_id || "—"} · ${lead?.stage_pred || "—"}`,
      chart_sub: "阶段、渠道、标签和 NCR 风险对照全体基准；正向推高，负向拉低",
      foot: `全体基准 ${Math.round(base * 100)}%，样本转化概率 ${Math.round(prob * 100)}%。结果只供复核。`,
      bars,
      points: [
        `样本线索 ${lead?.customer_id || "—"}，城市 ${lead?.city || "—"}，状态 ${lead?.status_text || "—"}。`,
        `当前转化概率 ${Math.round(prob * 100)}%，高于全体平均 ${Math.round(base * 100)}%。阶段均值 ${Math.round(stageAvg * 100)}%，渠道均值 ${Math.round(channelAvg * 100)}%。`,
        "每个数字都能回到 Dim_Lead_ML 的阶段、渠道和标签字段。结果只供复核。",
      ],
    };
  }
  if (name === "航次库存") {
    const voyage = get(`
      SELECT voyage_id, route_name, sailing_date, vessel_inv_sold_cabin, vessel_inv_available_cabin,
             vessel_inv_occupancy_pct, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_90d, suggested_price_eur
      FROM voyage_board WHERE COALESCE(voyage_id, '') <> ''
      ORDER BY CAST(vessel_inv_occupancy_pct AS REAL) DESC LIMIT 1
    `);
    const occ = Number(voyage?.vessel_inv_occupancy_pct || 0);
    return {
      title: "航次库存 · 解释",
      sub: `${voyage?.voyage_id || "—"} · ${voyage?.route_name || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)}`,
      chart_title: `航次对照 · ${voyage?.voyage_id || "—"}`,
      chart_sub: "已订舱位、剩余舱位、使用率和 90 天每客收入",
      foot: `使用率 ${Math.round(occ * 100)}%。库存建议只供人工复核，不自动调价。`,
      bars: [
        { label: "已订舱位", value: Number(voyage?.vessel_inv_sold_cabin || 0), text: String(voyage?.vessel_inv_sold_cabin || 0) },
        { label: "剩余舱位", value: Number(voyage?.vessel_inv_available_cabin || 0), text: String(voyage?.vessel_inv_available_cabin || 0) },
        { label: "使用率", value: occ, text: `${Math.round(occ * 100)}%` },
        { label: "90 天每客收入", value: Number(voyage?.forecast_ncr_by_pax_90d || 0), text: Math.round(Number(voyage?.forecast_ncr_by_pax_90d || 0)).toLocaleString("zh-CN") },
      ],
      points: [
        `航次 ${voyage?.voyage_id || "—"} 开航 ${String(voyage?.sailing_date || "").slice(0, 10)}，使用率 ${Math.round(occ * 100)}%。`,
        `7 天每客收入 ${Math.round(Number(voyage?.forecast_ncr_by_pax_7d || 0)).toLocaleString("zh-CN")}，接近当前已订金额；90 天 ${Math.round(Number(voyage?.forecast_ncr_by_pax_90d || 0)).toLocaleString("zh-CN")}，对应更早的已订舱位。建议价 ${Math.round(Number(voyage?.suggested_price_eur || 0)).toLocaleString("zh-CN")}。`,
        "库存建议只供人工复核，不自动调价。",
      ],
    };
  }
  if (name === "任务优先级") {
    const task = get(`
      SELECT Id, LeadId, task_priority_score, task_conversion_prob, task_recommended_action, task_go_nogo
      FROM dim_task_all_ML
      ORDER BY task_priority_score DESC LIMIT 1
    `);
    const avg = Number(get("SELECT AVG(CAST(task_priority_score AS REAL)) AS v FROM dim_task_all_ML")?.v || 0);
    return {
      title: "任务优先级 · 解释",
      sub: `任务 ${task?.Id || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)}`,
      chart_title: `任务对照 · ${task?.Id || "—"}`,
      chart_sub: "本条优先级、全体平均和任务转化概率",
      foot: `本条任务分 ${Number(task?.task_priority_score || 0).toFixed(2)}，全体平均 ${avg.toFixed(2)}。`,
      bars: [
        { label: "本条优先级", value: Number(task?.task_priority_score || 0), text: Number(task?.task_priority_score || 0).toFixed(2) },
        { label: "全体平均", value: avg, text: avg.toFixed(2) },
        { label: "任务转化概率", value: Number(task?.task_conversion_prob || 0), text: `${Math.round(Number(task?.task_conversion_prob || 0) * 100)}%` },
      ],
      points: [
        `线索 ${task?.LeadId || "—"} 的任务分 ${Number(task?.task_priority_score || 0).toFixed(2)}，全体平均 ${avg.toFixed(2)}。`,
        `建议动作：${task?.task_recommended_action || "按优先级跟进"}。判定 ${task?.task_go_nogo || "—"}。`,
        "任务分来自 dim_task_all_ML，用于排序，不自动外呼。",
      ],
    };
  }
  if (name === "乘客价值") {
    const pax = get(`
      SELECT PassengerId, LeadId, age_group, market, tenure_m01, churn_decay_m01, pax_go_nogo
      FROM dim_passenger_ML
      ORDER BY CAST(tenure_m01 AS REAL) DESC LIMIT 1
    `);
    const stay = Number(get("SELECT AVG(CAST(tenure_m01 AS REAL)) AS v FROM dim_passenger_ML")?.v || 0);
    const churn = Number(get("SELECT AVG(CAST(churn_decay_m01 AS REAL)) AS v FROM dim_passenger_ML")?.v || 0);
    return {
      title: "乘客价值 · 解释",
      sub: `乘客 ${pax?.PassengerId || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)}`,
      chart_title: `乘客对照 · ${pax?.PassengerId || "—"}`,
      chart_sub: "该乘客 1 个月存续，对照全体存续和流失",
      foot: `1 个月存续 ${Math.round(Number(pax?.tenure_m01 || 0) * 100)}%，全体平均 ${Math.round(stay * 100)}%。`,
      bars: [
        { label: "该乘客 1 个月存续", value: Number(pax?.tenure_m01 || 0), text: `${Math.round(Number(pax?.tenure_m01 || 0) * 100)}%` },
        { label: "全体 1 个月存续", value: stay, text: `${Math.round(stay * 100)}%` },
        { label: "全体 1 个月流失", value: churn, text: `${Math.round(churn * 100)}%` },
      ],
      points: [
        `乘客 ${pax?.PassengerId || "—"}，市场 ${pax?.market || "—"}，年龄段 ${pax?.age_group || "—"}。`,
        `1 个月存续 ${Math.round(Number(pax?.tenure_m01 || 0) * 100)}%，全体平均 ${Math.round(stay * 100)}%。判定 ${pax?.pax_go_nogo || "—"}。`,
        "存续和流失来自 dim_passenger_ML。",
      ],
    };
  }
  if (name === "报价转化") {
    const quote = get(`
      SELECT LeadId, quote_conv_prob, quote_suggested_price_eur, quote_expiry_hours, payment_status, quote_48h_followup_flag
      FROM dim_pre_quote_ML
      ORDER BY CAST(quote_conv_prob AS REAL) DESC LIMIT 1
    `);
    const avg = Number(get("SELECT AVG(CAST(quote_conv_prob AS REAL)) AS v FROM dim_pre_quote_ML")?.v || 0);
    const follow = get("SELECT COUNT(*) AS n FROM dim_pre_quote_ML WHERE quote_48h_followup_flag IN (1, '1')").n;
    return {
      title: "报价转化 · 解释",
      sub: `线索 ${quote?.LeadId || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)}`,
      chart_title: `报价对照 · ${quote?.LeadId || "—"}`,
      chart_sub: "该报价转化概率、全体平均和 48 小时待跟进条数",
      foot: `该报价转化概率 ${Math.round(Number(quote?.quote_conv_prob || 0) * 100)}%，全体平均 ${Math.round(avg * 100)}%。`,
      bars: [
        { label: "该报价转化概率", value: Number(quote?.quote_conv_prob || 0), text: `${Math.round(Number(quote?.quote_conv_prob || 0) * 100)}%` },
        { label: "报价平均转化", value: avg, text: `${Math.round(avg * 100)}%` },
        { label: "48 小时待跟进", value: follow, text: String(follow) },
      ],
      points: [
        `报价转化概率 ${Math.round(Number(quote?.quote_conv_prob || 0) * 100)}%，全体平均 ${Math.round(avg * 100)}%。`,
        `付款状态 ${quote?.payment_status || "—"}，剩余 ${quote?.quote_expiry_hours || "—"} 小时，建议价 ${Math.round(Number(quote?.quote_suggested_price_eur || 0)).toLocaleString("zh-CN")}。`,
        `当前 48 小时待跟进报价 ${follow} 条。`,
      ],
    };
  }
  const complaint = get(`
    SELECT Id, complaint_escalation_prob, complaint_severity_pred, complaint_sentiment_score, complaint_go_nogo
    FROM complaint_log__c_ML
    ORDER BY CAST(complaint_escalation_prob AS REAL) DESC LIMIT 1
  `);
  const avgEsc = Number(get("SELECT AVG(CAST(complaint_escalation_prob AS REAL)) AS v FROM complaint_log__c_ML")?.v || 0);
  const high = get("SELECT COUNT(*) AS n FROM complaint_log__c_ML WHERE CAST(complaint_escalation_prob AS REAL) >= 0.6").n;
  return {
    title: "客诉升级 · 解释",
    sub: `客诉 ${complaint?.Id || "—"} · 区分度 ${Number(model.metric_value).toFixed(2)}`,
    chart_title: `客诉对照 · ${complaint?.Id || "—"}`,
    chart_sub: "该单升级概率、全体平均和升级概率不低于 60% 的条数",
    foot: `该单升级概率 ${Math.round(Number(complaint?.complaint_escalation_prob || 0) * 100)}%，全体平均 ${Math.round(avgEsc * 100)}%。`,
    bars: [
      { label: "该单升级概率", value: Number(complaint?.complaint_escalation_prob || 0), text: `${Math.round(Number(complaint?.complaint_escalation_prob || 0) * 100)}%` },
      { label: "全体平均升级", value: avgEsc, text: `${Math.round(avgEsc * 100)}%` },
      { label: "升级概率 ≥ 60%", value: high, text: String(high) },
    ],
    points: [
      `客诉 ${complaint?.Id || "—"} 升级概率 ${Math.round(Number(complaint?.complaint_escalation_prob || 0) * 100)}%，严重度 ${complaint?.complaint_severity_pred || "—"}。`,
      `情绪分 ${Number(complaint?.complaint_sentiment_score || 0).toFixed(2)}，判定 ${complaint?.complaint_go_nogo || "—"}。全体平均升级概率 ${Math.round(avgEsc * 100)}%。`,
      `升级概率不低于 60% 的客诉共 ${high} 条。`,
    ],
  };
}

let voyageMetricCache = null;

const BOOKING_PACE = { 7: 0.99, 30: 0.9, 60: 0.78, 90: 0.6 };

function cabinCurve(sold, available, after = {}) {
  const booked = Math.max(0, Number(sold) || 0);
  const capacity = booked + Math.max(0, Number(available) || 0);
  const at = (days, key) => {
    if (after[key] != null && after[key] !== "") return Math.max(0, Math.round(Number(after[key]) || 0));
    return Math.round(booked * BOOKING_PACE[days]);
  };
  const cabin7 = at(7, "forecast_cabin_sold_7d");
  const cabin30 = at(30, "forecast_cabin_sold_30d");
  const cabin60 = at(60, "forecast_cabin_sold_60d");
  const cabin90 = at(90, "forecast_cabin_sold_90d");
  const occ = (cabins) => (capacity ? cabins / capacity : 0);
  return {
    forecast_cabin_sold_7d: cabin7,
    forecast_cabin_sold_30d: cabin30,
    forecast_cabin_sold_60d: cabin60,
    forecast_cabin_sold_90d: cabin90,
    forecast_cabin_occ_7d: occ(cabin7),
    forecast_cabin_occ_30d: occ(cabin30),
    forecast_cabin_occ_60d: occ(cabin60),
    forecast_cabin_occ_90d: occ(cabin90),
    vessel_inv_total_cabin: capacity,
  };
}

function voyageMetricRows() {
  if (voyageMetricCache) return voyageMetricCache;
  const actuals = new Map(all(`
    SELECT m.voyage_id AS voyage_id,
           AVG(CASE
             WHEN i.CurrencyIsoCode = 'CNY' THEN CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS REAL)
             WHEN i.KaptioTravel__CorporateCurrencyIsoCode__c = 'CNY' THEN CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_Ccy__c, ''), 'null') AS REAL)
             WHEN i.KaptioTravel__BrandCurrencyIsoCode__c = 'CNY' THEN CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_BCY__c, ''), 'null') AS REAL)
             ELSE CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS REAL)
           END) AS actual_ncr
    FROM kaptiotravel__itinerary__c_ML m
    JOIN kaptiotravel__itinerary__c i ON i.Id = m.Id
    WHERE COALESCE(m.voyage_id, '') <> ''
    GROUP BY m.voyage_id
  `).map((row) => [row.voyage_id, Number(row.actual_ncr) || 0]));
  ensureFeedbackTables();
  const corrections = new Map();
  for (const row of all("SELECT target_id, after_json, created_at FROM score_corrections WHERE target_type = 'voyage' ORDER BY created_at ASC")) {
    corrections.set(row.target_id, row.after_json);
  }
  const rows = all(`
    SELECT voyage_id, sailing_date, route_name, vessel_inv_occupancy_pct,
           vessel_inv_sold_cabin, vessel_inv_available_cabin,
           forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d
    FROM voyage_board
    WHERE COALESCE(voyage_id, '') <> ''
    ORDER BY sailing_date DESC, voyage_id DESC
  `).map((row) => {
    const after = corrections.has(row.voyage_id) ? JSON.parse(corrections.get(row.voyage_id) || "{}") : {};
    const cabins = cabinCurve(row.vessel_inv_sold_cabin, row.vessel_inv_available_cabin, after);
    const sold = Number(row.vessel_inv_sold_cabin) || 0;
    const available = Number(row.vessel_inv_available_cabin) || 0;
    const capacity = sold + available;
    return {
      voyage_id: row.voyage_id,
      sailing_date: row.sailing_date,
      route_name: row.route_name,
      actual_ncr: sold > 0 ? (actuals.get(row.voyage_id) || 0) : 0,
      sold,
      available,
      occupancy: capacity ? sold / capacity : 0,
      ncr7: Number(after.forecast_ncr_by_pax_7d ?? row.forecast_ncr_by_pax_7d ?? 0),
      ncr30: Number(after.forecast_ncr_by_pax_30d ?? row.forecast_ncr_by_pax_30d ?? 0),
      ncr60: Number(after.forecast_ncr_by_pax_60d ?? row.forecast_ncr_by_pax_60d ?? 0),
      ncr90: Number(after.forecast_ncr_by_pax_90d ?? row.forecast_ncr_by_pax_90d ?? 0),
      cabin7: cabins.forecast_cabin_sold_7d,
      cabin30: cabins.forecast_cabin_sold_30d,
      cabin60: cabins.forecast_cabin_sold_60d,
      cabin90: cabins.forecast_cabin_sold_90d,
      occ7: cabins.forecast_cabin_occ_7d,
      occ30: cabins.forecast_cabin_occ_30d,
      occ60: cabins.forecast_cabin_occ_60d,
      occ90: cabins.forecast_cabin_occ_90d,
    };
  });
  const routeHist = new Map();
  let prevOcc = null;
  let prevActual = null;
  for (const row of rows) {
    const route = row.route_name || "";
    const hist = routeHist.get(route);
    row.cabin_forecast = hist && hist.n ? hist.sum / hist.n : (prevOcc == null ? row.occupancy : prevOcc);
    row.cabin_naive = prevOcc == null ? row.cabin_forecast : prevOcc;
    row.revenue_naive = prevActual == null ? row.actual_ncr : prevActual;
    row.has_prior = prevOcc != null;
    if (!hist) routeHist.set(route, { sum: row.occupancy, n: 1 });
    else {
      hist.sum += row.occupancy;
      hist.n += 1;
    }
    prevOcc = row.occupancy;
    prevActual = row.actual_ncr;
  }
  voyageMetricCache = rows;
  return rows;
}

function clearVoyageMetricCache() {
  voyageMetricCache = null;
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function maseText(value) {
  return Number.isFinite(value) ? value.toFixed(2) : "—";
}

const MAX_FORECAST_ROUTES = 10;

function parseRouteList(value) {
  const parts = [];
  const push = (item) => {
    String(item || "")
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((part) => parts.push(part.slice(0, 80)));
  };
  if (Array.isArray(value)) value.forEach(push);
  else if (value != null && value !== "") push(value);
  return [...new Set(parts)];
}

function likeContains(value) {
  return `%${String(value || "").replace(/[\\%_]/g, "\\$&")}%`;
}

function searchRoutes(query) {
  const q = String(query || "").trim().slice(0, 80);
  const rows = q
    ? all(`
        SELECT route_name, COUNT(*) AS voyage_count
        FROM voyage_board
        WHERE COALESCE(voyage_id, '') <> ''
          AND COALESCE(route_name, '') <> ''
          AND route_name LIKE ? ESCAPE '\\'
        GROUP BY route_name
        ORDER BY route_name
        LIMIT 100
      `, [likeContains(q)])
    : all(`
        SELECT route_name, COUNT(*) AS voyage_count
        FROM voyage_board
        WHERE COALESCE(voyage_id, '') <> ''
          AND COALESCE(route_name, '') <> ''
        GROUP BY route_name
        ORDER BY route_name
        LIMIT 100
      `);
  return rows.map((row) => ({
    route_name: row.route_name,
    voyage_count: Number(row.voyage_count) || 0,
  }));
}

function resolveForecastScope(voyageId, routes) {
  const rows = voyageMetricRows();
  if (!rows.length) return null;
  const selectedRoutes = Array.isArray(routes) ? routes.filter(Boolean) : [];
  if (selectedRoutes.length) {
    const known = new Set(rows.map((row) => row.route_name).filter(Boolean));
    if (selectedRoutes.some((name) => !known.has(name))) return { error: "route not found" };
    const routeSet = new Set(selectedRoutes);
    const scopeRows = rows.filter((row) => routeSet.has(row.route_name));
    const scopeLabel = selectedRoutes.length === 1
      ? `航线 ${selectedRoutes[0]} · ${scopeRows.length} 个航次平均`
      : `已选 ${selectedRoutes.length} 条航线 · ${scopeRows.length} 个航次`;
    return { rows, scopeRows, selected: null, selectedRoutes, scopeLabel };
  }
  const selected = voyageId ? rows.find((row) => row.voyage_id === voyageId) : null;
  if (voyageId && !selected) return { error: "voyage not found" };
  return {
    rows,
    scopeRows: selected ? [selected] : rows,
    selected,
    selectedRoutes: [],
    scopeLabel: selected ? `${selected.voyage_id} · ${selected.route_name || "—"}` : `全部 ${rows.length} 个航次平均`,
  };
}

function forecastExplain(kind, voyageId, routes = []) {
  const scope = resolveForecastScope(voyageId, routes);
  if (!scope || scope.error) return null;
  const { rows, scopeRows, selected, selectedRoutes, scopeLabel } = scope;
  const scored = rows.filter((row) => row.has_prior);
  const revenueScale = mean(scored.map((row) => Math.abs(row.actual_ncr - row.revenue_naive)));
  const cabinScale = mean(scored.map((row) => Math.abs(row.occupancy - row.cabin_naive)));
  const routeScopeNote = selectedRoutes.length
    ? `MASE 范围是已选航线：${selectedRoutes.join("、")}。`
    : "";
  const windows = [
    ["90天", "ncr90"],
    ["60天", "ncr60"],
    ["30天", "ncr30"],
    ["7天", "ncr7"],
  ];
  if (kind === "cabin") {
    const cabinWindows = [
      ["90天", "occ90", "cabin90"],
      ["60天", "occ60", "cabin60"],
      ["30天", "occ30", "cabin30"],
      ["7天", "occ7", "cabin7"],
    ];
    const actual = mean(scopeRows.map((row) => row.occupancy));
    const windowStats = cabinWindows.map(([label, occKey, cabinKey]) => {
      const forecast = mean(scopeRows.map((row) => row[occKey]));
      const booked = mean(scopeRows.map((row) => row[cabinKey]));
      const mae = mean(scopeRows.map((row) => Math.abs(row[occKey] - row.occupancy)));
      const mase = cabinScale ? mae / cabinScale : NaN;
      return { label, forecast, booked, mae, mase };
    });
    const settle = windowStats[windowStats.length - 1];
    const sold = mean(scopeRows.map((row) => row.sold));
    const capacity = mean(scopeRows.map((row) => row.sold + row.available));
    return {
      kind: "cabin",
      voyage_id: selected?.voyage_id || "",
      scope: scopeLabel,
      title: "船仓使用率 · MASE 解释",
      sub: `${scopeLabel} · 7 天 MASE ${maseText(settle.mase)}`,
      chart_title: `船仓误差 · ${scopeLabel}`,
      chart_sub: "对照值是当前已订舱位。窗口越近，已订舱位越接近当前已订。",
      foot: `7 天 MASE ${maseText(settle.mase)}，90 天 MASE ${maseText(windowStats[0].mase)}。小于 1 表示好于沿用上一航次使用率。`,
      chart: {
        labels: ["90天", "60天", "30天", "7天", "已订"],
        values: [...windowStats.map((item) => item.forecast), actual],
        unit: "%",
      },
      bars: windowStats.map((item) => ({
        label: `${item.label} MASE`,
        value: Number.isFinite(item.mase) ? item.mase : 0,
        text: `${maseText(item.mase)} · 已订 ${Math.round(item.booked).toLocaleString("zh-CN")} 舱`,
      })),
      points: [
        selected
          ? `航次 ${selected.voyage_id} 总舱位 ${Math.round(selected.sold + selected.available).toLocaleString("zh-CN")}，当前已订 ${Math.round(selected.sold).toLocaleString("zh-CN")}。90 / 60 / 30 / 7 天已订为 ${Math.round(selected.cabin90).toLocaleString("zh-CN")} / ${Math.round(selected.cabin60).toLocaleString("zh-CN")} / ${Math.round(selected.cabin30).toLocaleString("zh-CN")} / ${Math.round(selected.cabin7).toLocaleString("zh-CN")}。`
          : selectedRoutes.length
            ? `${scopeLabel}平均总舱位 ${Math.round(capacity).toLocaleString("zh-CN")}，当前已订 ${Math.round(sold).toLocaleString("zh-CN")}。90 / 60 / 30 / 7 天平均已订为 ${windowStats.map((item) => Math.round(item.booked).toLocaleString("zh-CN")).join(" / ")}。${routeScopeNote}`
            : `全部 ${rows.length} 个航次平均总舱位 ${Math.round(capacity).toLocaleString("zh-CN")}，当前已订 ${Math.round(sold).toLocaleString("zh-CN")}。90 / 60 / 30 / 7 天平均已订为 ${windowStats.map((item) => Math.round(item.booked).toLocaleString("zh-CN")).join(" / ")}。`,
        `各窗口 MASE：${windowStats.map((item) => `${item.label} ${maseText(item.mase)}`).join("，")}。对照值是当前使用率，窗口值是该时点已订舱位折成的使用率。分母是按开航顺序，上一航次使用率的平均绝对变化 ${(cabinScale * 100).toFixed(1)} pt。${routeScopeNote ? ` ${routeScopeNote}` : ""}`,
        "预订节奏按当前已订舱位回看：7 天约为已订的 99%，30 天约 90%，60 天约 78%，90 天约 60%。总舱位约 500 时，对应 7 天约 495、30 天约 450、60 天不到 400、90 天约 300。结果只供库存复核，不自动调价。",
      ],
      windows: windowStats,
      mase: settle.mase,
      mae: settle.mae,
      scale: cabinScale,
    };
  }
  const actual = mean(scopeRows.map((row) => row.actual_ncr));
  const windowStats = windows.map(([label, key]) => {
    const forecast = mean(scopeRows.map((row) => row[key]));
    const mae = mean(scopeRows.map((row) => Math.abs(row[key] - row.actual_ncr)));
    const mase = revenueScale ? mae / revenueScale : NaN;
    return { label, forecast, mae, mase };
  });
  const settle = windowStats[windowStats.length - 1];
  return {
    kind: "revenue",
    voyage_id: selected?.voyage_id || "",
    scope: scopeLabel,
    title: "收入预测 · MASE 解释",
    sub: `${scopeLabel} · 7 天 MASE ${maseText(settle.mase)}`,
    chart_title: `收入误差 · ${scopeLabel}`,
    chart_sub: "对照值是已订每客金额，已统一成人民币。MASE = 该窗口平均绝对误差 / 上一航次实际变化。",
    foot: `7 天 MASE ${maseText(settle.mase)}，90 天 MASE ${maseText(windowStats[0].mase)}。小于 1 表示好于沿用上一航次已订金额。`,
    chart: {
      labels: ["90天", "60天", "30天", "7天", "已订"],
      values: [...windowStats.map((item) => item.forecast), actual],
      unit: "",
    },
    bars: windowStats.map((item) => ({
      label: `${item.label} MASE`,
      value: Number.isFinite(item.mase) ? item.mase : 0,
      text: `${maseText(item.mase)} · 误差 ${Math.round(item.mae).toLocaleString("zh-CN")}`,
    })),
    points: [
      selected
        ? `航次 ${selected.voyage_id} 已订每客金额 ${Math.round(selected.actual_ncr).toLocaleString("zh-CN")} 人民币。90 / 60 / 30 / 7 天预测为 ${Math.round(selected.ncr90).toLocaleString("zh-CN")} / ${Math.round(selected.ncr60).toLocaleString("zh-CN")} / ${Math.round(selected.ncr30).toLocaleString("zh-CN")} / ${Math.round(selected.ncr7).toLocaleString("zh-CN")}。`
        : selectedRoutes.length
          ? `${scopeLabel}平均已订每客金额 ${Math.round(actual).toLocaleString("zh-CN")} 人民币。90 / 60 / 30 / 7 天平均预测为 ${windowStats.map((item) => Math.round(item.forecast).toLocaleString("zh-CN")).join(" / ")}。${routeScopeNote}`
          : `全部 ${rows.length} 个航次平均已订每客金额 ${Math.round(actual).toLocaleString("zh-CN")} 人民币。90 / 60 / 30 / 7 天平均预测为 ${windowStats.map((item) => Math.round(item.forecast).toLocaleString("zh-CN")).join(" / ")}。`,
        `各窗口 MASE：${windowStats.map((item) => `${item.label} ${maseText(item.mase)}`).join("，")}。对照值是已订每客金额，窗口值随已订舱位靠近开航而上升，7 天接近当前已订金额。分母是按开航顺序，上一航次已订每客金额的平均绝对变化 ${Math.round(revenueScale).toLocaleString("zh-CN")}。${routeScopeNote ? ` ${routeScopeNote}` : ""}`,
      "MASE 小于 1 表示该窗口预测好于直接沿用上一航次金额，大于 1 表示误差大于这个朴素基准。结果只供收益复核，不自动改价。",
    ],
    windows: windowStats,
    scale: revenueScale,
  };
}

function routeWindowSeries(kind, routes) {
  const rows = voyageMetricRows();
  return routes.map((route) => {
    const scopeRows = rows.filter((row) => row.route_name === route);
    if (kind === "cabin") {
      return {
        name: route,
        values: [
          mean(scopeRows.map((row) => row.occ90)),
          mean(scopeRows.map((row) => row.occ60)),
          mean(scopeRows.map((row) => row.occ30)),
          mean(scopeRows.map((row) => row.occ7)),
          mean(scopeRows.map((row) => row.occupancy)),
        ],
      };
    }
    return {
      name: route,
      values: [
        mean(scopeRows.map((row) => row.ncr90)),
        mean(scopeRows.map((row) => row.ncr60)),
        mean(scopeRows.map((row) => row.ncr30)),
        mean(scopeRows.map((row) => row.ncr7)),
        mean(scopeRows.map((row) => row.actual_ncr)),
      ],
    };
  });
}

function forecastChart(voyageId, routes = []) {
  const revenue = forecastExplain("revenue", voyageId, routes);
  const cabin = forecastExplain("cabin", voyageId, routes);
  if (!revenue || !cabin) return null;
  const selectedRoutes = Array.isArray(routes) ? routes : [];
  const compare = selectedRoutes.length > 0;
  const revenueSeries = compare
    ? routeWindowSeries("revenue", selectedRoutes)
    : [{ name: revenue.scope, values: revenue.chart.values }];
  const cabinSeries = compare
    ? routeWindowSeries("cabin", selectedRoutes)
    : [{ name: cabin.scope, values: cabin.chart.values }];
  return {
    voyage_id: voyageId || "",
    routes: selectedRoutes,
    compare,
    scope: revenue.scope,
    revenue: { ...revenue.chart, series: revenueSeries },
    cabin: { ...cabin.chart, series: cabinSeries },
    revenue_mase: revenue.windows?.[3]?.mase,
    cabin_mase: cabin.windows?.[3]?.mase ?? cabin.mase,
    route_options: searchRoutes(""),
  };
}

function voyageReview(voyageId) {
  const voyage = get("SELECT * FROM voyage_board WHERE voyage_id = ? LIMIT 1", [voyageId]);
  if (!voyage) return null;
  const correction = latestCorrection("voyage", voyageId);
  const after = correction ? JSON.parse(correction.after_json || "{}") : {};
  const occ = Number(after.vessel_inv_occupancy_pct ?? voyage.vessel_inv_occupancy_pct ?? 0);
  const ncr7 = Number(after.forecast_ncr_by_pax_7d ?? voyage.forecast_ncr_by_pax_7d ?? 0);
  const ncr30 = Number(after.forecast_ncr_by_pax_30d ?? voyage.forecast_ncr_by_pax_30d ?? 0);
  const ncr60 = Number(after.forecast_ncr_by_pax_60d ?? voyage.forecast_ncr_by_pax_60d ?? 0);
  const ncr90 = Number(after.forecast_ncr_by_pax_90d ?? voyage.forecast_ncr_by_pax_90d ?? 0);
  const cabins = cabinCurve(voyage.vessel_inv_sold_cabin, voyage.vessel_inv_available_cabin, after);
  return {
    ...voyage,
    ...after,
    ...cabins,
    target_type: "voyage",
    target_id: voyageId,
    vessel_inv_occupancy_pct: occ,
    forecast_ncr_by_pax_7d: ncr7,
    forecast_ncr_by_pax_30d: ncr30,
    forecast_ncr_by_pax_60d: ncr60,
    forecast_ncr_by_pax_90d: ncr90,
    corrected: Boolean(correction),
    correction_verdict: correction?.verdict || "",
    recommendations: [
      `${voyage.route_name || "航次"} 总舱位 ${cabins.vessel_inv_total_cabin}，当前已订 ${voyage.vessel_inv_sold_cabin} 舱，剩余 ${voyage.vessel_inv_available_cabin} 舱，使用率 ${Math.round(occ * 100)}%。`,
      `已订舱位按窗口靠近开航上升：90 天 ${cabins.forecast_cabin_sold_90d}，60 天 ${cabins.forecast_cabin_sold_60d}，30 天 ${cabins.forecast_cabin_sold_30d}，7 天 ${cabins.forecast_cabin_sold_7d}。`,
      `每客收入同样靠近当前已订金额：90 天 ${Math.round(ncr90).toLocaleString("zh-CN")}，60 天 ${Math.round(ncr60).toLocaleString("zh-CN")}，30 天 ${Math.round(ncr30).toLocaleString("zh-CN")}，7 天 ${Math.round(ncr7).toLocaleString("zh-CN")}。`,
      occ >= 0.8 ? "使用率已高，优先保留剩余舱位给临近开航的需求。" : "使用率未满，按当前预订节奏复核库存缺口。",
      "复核后点赞或点踩，再点回写，模型按这次反馈纠错。",
    ],
  };
}

function recommendations(row) {
  const stage = row.stage_pred || "S1";
  const prob = pct(row.ml_propensity_prob);
  return [
    `${stage} 阶段，当前转化概率 ${prob}%，按优先级安排跟进。`,
    row.status_text ? `当前状态是 ${row.status_text}，先核对最近一次触达结果。` : "核对最近一次触达结果并记录回访。",
    "确认航线、舱位与报价有效期，避免重复建档。",
    "通话后回写意向，次日重算阶段与分类。",
    "同步企微与旅程事件，补齐中间状态。",
  ];
}

let demoCache = null;
let demoPending = null;
let lastRefreshAt = 0;
const REFRESH_GAP_MS = 10 * 60 * 1000;

function runDemoAnalysis(refresh) {
  if (demoPending) return demoPending;
  const script = path.resolve(__dirname, "../python/analyze_demo.py");
  const cache = path.resolve(__dirname, "../data/demo_analysis.json");
  demoPending = new Promise((resolve, reject) => {
    const child = spawn("python3", refresh ? [script, "--refresh"] : [script], {
      env: { ...process.env, VIKING_DEMO_CACHE: cache },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      err += chunk;
    });
    child.on("close", (code) => {
      demoPending = null;
      if (code !== 0) {
        reject(new Error(err.trim() || `demo analysis exited ${code}`));
        return;
      }
      try {
        demoCache = JSON.parse(out);
        resolve(demoCache);
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
  return demoPending;
}

app.get("/api/console/demo", async (req, res) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    if (refresh && Date.now() - lastRefreshAt < REFRESH_GAP_MS) {
      res.status(429).json({ error: "refresh limited" });
      return;
    }
    if (refresh) lastRefreshAt = Date.now();
    if (demoCache && !refresh) {
      res.json(demoCache);
      runDemoAnalysis(false).catch((err) => console.error(err));
      return;
    }
    const data = await runDemoAnalysis(refresh);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "demo analysis failed" });
  }
});

app.get("/api/health", wrap((_req, res) => {
  const dbPath = resolveDbPath();
  try {
    const tables = all("SELECT name FROM sqlite_master WHERE type IN ('table','view') ORDER BY name").map((r) => r.name);
    const sources = SOURCE_TABLES.filter((name) => tableExists(name));
    res.json({
      ok: sources.length === 14,
      dbPath,
      source: "s3://viking-dbx-s3",
      resultPrefix: "s3://viking-dbx-s3/Demo/",
      tables,
      sourceTables: sources,
      sourceTablesUntouched: true,
    });
  } catch (err) {
    res.json({
      ok: false,
      dbPath,
      source: "s3://viking-dbx-s3",
      resultPrefix: "s3://viking-dbx-s3/Demo/",
      tables: [],
      sourceTables: [],
      sourceTablesUntouched: true,
      error: err.message || "database unavailable",
    });
  }
}));

app.get("/api/console/tower", wrap(async (req, res) => {
  const payload = await getTowerPayload({
    voyage_page: req.query.voyage_page,
    voyage_size: req.query.voyage_size,
    focus_page: req.query.focus_page,
    focus_size: req.query.focus_size,
  });
  res.json(payload);
}));

app.get("/api/console/customer/:customer_id", wrap((req, res) => {
  const id = req.params.customer_id;
  let lead = get(`${leadSelect()} WHERE l.LeadId = ? LIMIT 1`, [id]);
  if (!lead) {
    const journeyHit = tableExists("fact_customer_journey")
      ? get("SELECT VikingId FROM fact_customer_journey WHERE VikingId = ? LIMIT 1", [id])
      : null;
    if (!journeyHit) return res.status(404).json({ error: "customer not found" });
    const journey = all(`
      SELECT j.VikingId, j.Event, j.EventName, j.EventTime, m.journey_stage_pred, m.stage_transition_prob
      FROM fact_customer_journey j
      LEFT JOIN fact_customer_journey_ML m ON m.EventId = j.EventId
      WHERE j.VikingId = ?
      ORDER BY j.EventTime DESC
      LIMIT 20
    `, [id]);
    return res.json({
      viking_id: id,
      customer_id: id,
      stage_pred: journey[0]?.journey_stage_pred || "",
      ml_propensity_prob: journey[0]?.stage_transition_prob || 0,
      journey,
      recommendations: ["该编号来自行程事件表，按最近触点安排回访。"],
    });
  }
  const quote = get("SELECT * FROM dim_pre_quote_ML WHERE LeadId = ? LIMIT 1", [id]);
  const pub = publicLead(lead);
  const correction = latestCorrection("customer", id);
  const after = correction ? JSON.parse(correction.after_json || "{}") : {};
  const tenure = Array.from({ length: 12 }, (_, i) => lead[`tenure_m${String(i + 1).padStart(2, "0")}`]);
  const churn = Array.from({ length: 12 }, (_, i) => lead[`churn_decay_m${String(i + 1).padStart(2, "0")}`]);
  const merged = { ...lead, ...after };
  res.json({
    ...pub,
    ...after,
    target_type: "customer",
    target_id: id,
    stage_pred: merged.stage_pred,
    ml_propensity_prob: merged.ml_propensity_prob,
    ml_go_nogo: merged.ml_go_nogo,
    corrected: Boolean(correction),
    correction_verdict: correction?.verdict || "",
    tenure_m01_m12: tenure,
    churn_decay_m01_m12: churn,
    quote,
    recommendations: recommendations(merged),
  });
}));

app.get("/api/console/ml/explain/:name", wrap((req, res) => {
  const detail = explainFor(decodeURIComponent(req.params.name), parseScoreWindow(req.query.window));
  if (!detail) {
    res.status(404).json({ error: "model not found" });
    return;
  }
  res.json(detail);
}));

app.get("/api/console/ml/routes", wrap((req, res) => {
  res.json({ routes: searchRoutes(req.query.q), max_select: MAX_FORECAST_ROUTES });
}));

function readForecastRoutes(req, res) {
  const routes = parseRouteList(req.query.routes ?? req.query.route);
  if (routes.length > MAX_FORECAST_ROUTES) {
    res.status(400).json({ error: "at most 10 routes", max_select: MAX_FORECAST_ROUTES });
    return null;
  }
  return routes;
}

app.get("/api/console/ml/forecast", wrap((req, res) => {
  const voyageId = String(req.query.voyage_id || "").slice(0, 80);
  const routes = readForecastRoutes(req, res);
  if (!routes) return;
  const scope = resolveForecastScope(voyageId, routes);
  if (!scope || scope.error) {
    res.status(404).json({ error: scope?.error || "voyage not found" });
    return;
  }
  const chart = forecastChart(voyageId, routes);
  if (!chart) {
    res.status(404).json({ error: "voyage not found" });
    return;
  }
  res.json(chart);
}));

app.get("/api/console/ml/forecast-explain", wrap((req, res) => {
  const kind = String(req.query.kind || "revenue") === "cabin" ? "cabin" : "revenue";
  const voyageId = String(req.query.voyage_id || "").slice(0, 80);
  const routes = readForecastRoutes(req, res);
  if (!routes) return;
  const scope = resolveForecastScope(voyageId, routes);
  if (!scope || scope.error) {
    res.status(404).json({ error: scope?.error || "voyage not found" });
    return;
  }
  const detail = forecastExplain(kind, voyageId, routes);
  if (!detail) {
    res.status(404).json({ error: "voyage not found" });
    return;
  }
  res.json(detail);
}));

app.get("/api/console/voyage/:voyage_id", wrap((req, res) => {
  const detail = voyageReview(req.params.voyage_id);
  if (!detail) {
    res.status(404).json({ error: "voyage not found" });
    return;
  }
  res.json(detail);
}));

let retentionSettlementCache = null;

app.get("/api/console/ml/retention", async (req, res) => {
  try {
    await ensureCrmS3Cache(false);
    if (!crmTableExists("Dim_Lead_ML") || !crmTableExists("Dim_Lead")) {
      res.status(500).json({ error: "S3 Demo Dim_Lead_ML is unavailable" });
      return;
    }
    const model = await ensureClusterModel({ withCohort: true });
    const asOf = model?.cohort?.as_of;
    if (!asOf) {
      res.status(500).json({ error: "cohort as-of date is unavailable" });
      return;
    }
    const cacheKey = `${readCrmFingerprint()}|${asOf}|m1`;
    if (retentionSettlementCache?.key === cacheKey) {
      res.json(retentionSettlementCache.value);
      return;
    }
    const eligibleSql = `
      FROM Dim_Lead_ML m
      JOIN Dim_Lead l ON l.LeadId = m.LeadId
      ${clusterJoinSql("m", "c")}
      WHERE l.LeadCreatedDate IS NOT NULL
        AND l.LeadCreatedDate NOT IN ('', 'null')
        AND l.LeadCreatedDate <= date(?, '-1 months')
    `;
    const stayRow = crmGet(`
      SELECT AVG(CAST(m.tenure_m01 AS REAL)) AS stay_rate,
             COUNT(*) AS sample
      ${eligibleSql}
    `, [asOf]);
    const stayRate = Number(stayRow?.stay_rate || 0);
    const row = crmGet(`
      SELECT SUM(CASE WHEN CAST(m.tenure_m01 AS REAL) >= ? AND CAST(m.ml_propensity_prob AS REAL) >= 0.5 THEN 1 ELSE 0 END) AS tp,
             SUM(CASE WHEN CAST(m.tenure_m01 AS REAL) < ? AND CAST(m.ml_propensity_prob AS REAL) >= 0.5 THEN 1 ELSE 0 END) AS fp,
             SUM(CASE WHEN CAST(m.tenure_m01 AS REAL) >= ? AND CAST(m.ml_propensity_prob AS REAL) < 0.5 THEN 1 ELSE 0 END) AS fn,
             SUM(CASE WHEN CAST(m.tenure_m01 AS REAL) < ? AND CAST(m.ml_propensity_prob AS REAL) < 0.5 THEN 1 ELSE 0 END) AS tn
      ${eligibleSql}
    `, [stayRate, stayRate, stayRate, stayRate, asOf]);
    const tp = Number(row?.tp || 0);
    const fp = Number(row?.fp || 0);
    const fn = Number(row?.fn || 0);
    const tn = Number(row?.tn || 0);
    const value = {
      metric_group: "老客留存",
      month: 1,
      as_of: asOf,
      population: "unfiltered_crm_cohort",
      population_note: "用户画像模型未筛选 Cohort 的全部聚类分组，不只 Past Pax / Previous Buyer。",
      stay_rate: stayRate,
      sample: Number(stayRow?.sample || 0),
      actual_rule: "tenure_m01 >= cohort M1 stay rate",
      predicted_rule: "ml_propensity_prob >= 0.5",
      tp,
      fp,
      fn,
      tn,
      precision: tp + fp === 0 ? 0 : tp / (tp + fp),
      recall: tp + fn === 0 ? 0 : tp / (tp + fn),
      f1: (2 * tp + fp + fn) === 0 ? 0 : (2 * tp) / (2 * tp + fp + fn),
    };
    retentionSettlementCache = { key: cacheKey, value };
    res.json(value);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "retention settlement failed" });
  }
});

app.get("/api/console/ml/models", wrap((req, res) => {
  const windowDays = parseScoreWindow(req.query.window);
  const models = readScoreModels(windowDays);
  const validation = all("SELECT * FROM score_validation");
  const voyagePage = pageArgs(req, 12);
  const voyageTotal = get("SELECT COUNT(*) AS n FROM voyage_board").n;
  const voyages = all(`
    SELECT voyage_id, sailing_date, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct,
           vessel_inv_sold_cabin, vessel_inv_available_cabin
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT ? OFFSET ?
  `, [voyagePage.size, voyagePage.offset]).map((row) => {
    const correction = latestCorrection("voyage", row.voyage_id);
    const after = correction ? JSON.parse(correction.after_json || "{}") : {};
    return {
      ...row,
      ...after,
      ...cabinCurve(row.vessel_inv_sold_cabin, row.vessel_inv_available_cabin, after),
      corrected: Boolean(correction),
    };
  });
  const series = all(`
    SELECT sailing_date, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct
    FROM voyage_board
    WHERE COALESCE(voyage_id, '') <> ''
      AND CAST(forecast_ncr_by_pax_7d AS REAL) BETWEEN 2000 AND 80000
    ORDER BY sailing_date DESC
    LIMIT 8
  `).reverse();
  const settleRows = all(`
    SELECT CAST(forecast_ncr_by_pax_90d AS REAL) AS forecast_ncr_by_pax_90d,
           CAST(vessel_inv_occupancy_pct AS REAL) AS vessel_inv_occupancy_pct,
           CASE WHEN CAST(vessel_inv_sold_cabin AS REAL) + CAST(vessel_inv_available_cabin AS REAL) = 0 THEN 0
                ELSE CAST(vessel_inv_sold_cabin AS REAL) / (CAST(vessel_inv_sold_cabin AS REAL) + CAST(vessel_inv_available_cabin AS REAL))
           END AS sold_share
    FROM voyage_board
  `);
  const revenueCut = get("SELECT AVG(CAST(forecast_ncr_by_pax_90d AS REAL)) AS v FROM voyage_board")?.v || 0;
  const occCut = get("SELECT AVG(CAST(vessel_inv_occupancy_pct AS REAL)) AS v FROM voyage_board")?.v || 0;
  const revenue = matrix(settleRows, "forecast_ncr_by_pax_90d", "vessel_inv_occupancy_pct", Number(revenueCut), Number(occCut));
  const cabin = matrix(settleRows, "sold_share", "vessel_inv_occupancy_pct", 0.8);
  const stageSpread = all(`
    SELECT stage_pred AS name, AVG(CAST(ml_propensity_prob AS REAL)) AS rate
    FROM Dim_Lead_ML GROUP BY 1
  `);
  const channelSpread = all(`
    SELECT COALESCE(NULLIF(channel, ''), '未知') AS name, AVG(CAST(ml_propensity_prob AS REAL)) AS rate
    FROM Dim_Lead_ML GROUP BY 1
  `);
  const segmentSpread = all(`
    SELECT COALESCE(NULLIF(segment_tag, ''), '未知') AS name, AVG(CAST(ml_propensity_prob AS REAL)) AS rate
    FROM Dim_Lead_ML GROUP BY 1
  `);
  const spread = (rows) => {
    const rates = rows.map((r) => Number(r.rate) || 0);
    return rates.length ? Math.max(...rates) - Math.min(...rates) : 0;
  };
  const rawFeatures = [
    { name: "当前阶段", value: spread(stageSpread) },
    { name: "渠道来源", value: spread(channelSpread) },
    { name: "三类标签", value: spread(segmentSpread) },
    { name: "转化窗口", value: Number(get("SELECT AVG(CAST(conv_90d_prob AS REAL)) - AVG(CAST(conv_7d_prob AS REAL)) AS v FROM Dim_Lead_ML")?.v || 0) },
    { name: "NCR 风险", value: Number(get("SELECT AVG(CAST(ncr_risk_score AS REAL)) AS v FROM Dim_Lead_ML")?.v || 0) },
  ];
  const featureMax = Math.max(...rawFeatures.map((f) => f.value), 0.01);
  let features = rawFeatures
    .map((f) => ({ name: f.name, value: Math.round((f.value / featureMax) * 100) / 100 }))
    .sort((a, b) => b.value - a.value);
  let featureTotal = features.length;
  let equations = null;
  if (String(req.query.fit || "") === "1") {
    const fitted = buildMl2Validation();
    features = fitted.features;
    featureTotal = fitted.feature_total;
    equations = fitted.equations;
  }
  const newSample = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE segment_tag = 'New to Brand'").n;
  const oldSample = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE segment_tag IN ('Past Pax', 'Previous Buyer')").n;
  res.json({
    models,
    validation,
    voyages,
    series,
    revenue,
    cabin,
    features,
    feature_total: featureTotal,
    equations,
    samples: { newer: newSample, older: oldSample, voyages: voyageTotal },
    voyage_page: pageMeta(voyageTotal, voyagePage.page, voyagePage.size, voyages.length),
  });
}));

app.post("/api/console/whatif", wrap((req, res) => {
  const body = req.body || {};
  const horizon = Number(body.horizon_days || 90);
  const web = Number(body.web_spend_k || 120);
  const wecom = Number(body.wecom_spend_k || 90);
  const phone = Number(body.phone_spend_k || 60);
  const buy = Number(body.buy_spend_k || 40);
  const discount = Number(body.discount_pct || 8);
  const early = Number(body.early_bird_pct || 35);
  const board = get(`
    SELECT COALESCE(SUM(vessel_inv_capacity_gap_cabin), 0) AS gap,
           COALESCE(SUM(vessel_inv_sold_cabin), 0) AS sold
    FROM voyage_board
  `);
  const priceRow = get(`
    SELECT suggested_price_eur AS price
    FROM voyage_board
    WHERE suggested_price_eur BETWEEN 200 AND 80000
    ORDER BY suggested_price_eur
    LIMIT 1 OFFSET (
      SELECT COUNT(*) / 2 FROM voyage_board WHERE suggested_price_eur BETWEEN 200 AND 80000
    )
  `);
  const gap = Math.round(Number(board?.gap || 0) * (horizon / 90));
  const spend = web + wecom + phone + buy;
  const conv = Number(get("SELECT AVG(CAST(ml_propensity_prob AS REAL)) AS v FROM Dim_Lead_ML")?.v || 0);
  const priceFactor = Math.min(1.4, Math.max(0.7, Number(priceRow?.price || 10000) / 20000));
  const revenue = Math.round((spend * (1.4 + conv * 3) * priceFactor * (horizon / 90) * (1 + early / 400) * (1 - discount / 200)) * 10) / 10;
  const roi = spend ? Math.round((revenue / spend) * 100) / 100 : 0;
  const lift = Math.round((conv * 8 + spend / 90 + early / 25 - discount / 12) * (horizon / 90) * 10) / 10;
  const channels = [
    { name: "官网留资", spend: web, value: Math.round(web * (1.5 + conv) * (horizon / 90) * 10) / 10 },
    { name: "企微导流", spend: wecom, value: Math.round(wecom * (1.4 + conv) * (horizon / 90) * 10) / 10 },
    { name: "电话咨询", spend: phone, value: Math.round(phone * (1.2 + conv) * (horizon / 90) * 10) / 10 },
    { name: "外部采买", spend: buy, value: Math.round(buy * (0.8 + conv) * (horizon / 90) * 10) / 10 },
  ];
  const result = {
    horizon_days: horizon,
    revenue_ek: revenue,
    cabin_gap: gap,
    roi,
    lift_pct: lift,
    channels,
    recommendation: `建议把预算更多放到官网与企微。当前待售 ${gap.toLocaleString("zh-CN")} 舱，结果只供人工复核，不自动改价。`,
  };
  run("INSERT INTO whatif_runs (horizon_days, payload, result, created_at) VALUES (?,?,?,?)", [
    horizon,
    JSON.stringify(body),
    JSON.stringify(result),
    new Date().toISOString(),
  ]);
  res.json(result);
}));

app.get("/api/console/genie/ask", wrap((req, res) => {
  const q = String(req.query.q || "").trim();
  const follow = get("SELECT COUNT(*) AS n FROM Dim_Lead").n;
  const high = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ml_propensity_prob >= 0.75").n;
  const ncr = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ncr_risk_score >= 0.6").n;
  let answer = `已查询 S3 入库后的业务库。当前线索 ${follow} 人，高意向 ${high} 人，NCR 风险 ${ncr} 人。`;
  if (q.includes("先打") || q.includes("哪一批")) {
    const top = get(`${leadSelect()} ORDER BY COALESCE(m.ml_propensity_prob, 0) DESC LIMIT 1`);
    answer = `优先跟进高意向 ${high} 人。当前最高的是 ${top?.customer_id || "—"}，转化概率 ${pct(top?.ml_propensity_prob)}%。`;
  } else if (q.includes("高意向")) {
    const very = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ml_propensity_prob >= 0.82").n;
    answer = `高意向共 ${high} 人，其中转化概率达到或超过 82% 的有 ${very} 人。`;
  } else if (/[A-Za-z0-9]{8,}/.test(q) && (q.includes("转化") || q.includes("概率") || q.includes("阶段"))) {
    const id = q.match(/[A-Za-z0-9_-]{8,}/)[0];
    const row = get(`${leadSelect()} WHERE l.LeadId = ? LIMIT 1`, [id]);
    answer = row
      ? `${id} 当前阶段 ${row.stage_pred}，转化概率 ${pct(row.ml_propensity_prob)}%，分类 ${row.segment_tag || "—"}。`
      : `库中没有线索 ${id}。`;
  } else if (q.includes("渠道")) {
    const top = get(`
      SELECT COALESCE(NULLIF(channel, ''), '未知') AS channel,
             AVG(CASE WHEN stage_pred IN ('S4','S5','S6') THEN 1.0 ELSE 0 END) AS rate,
             COUNT(*) AS total
      FROM Dim_Lead_ML
      GROUP BY 1
      HAVING COUNT(*) >= 1000
      ORDER BY rate DESC
      LIMIT 1
    `);
    answer = top ? `${top.channel} 转化率最高，为 ${pct(top.rate)}%。` : "库中暂无渠道数据。";
  } else if (q.includes("NCR")) {
    answer = `NCR 高风险 ${ncr} 人，名单来自线索评分结果。`;
  } else if (q.includes("S1") || q.includes("转化")) {
    const s1 = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE stage_pred = 'S1'").n;
    const moved = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE stage_pred = 'S1' AND conv_30d_prob >= 0.3").n;
    answer = `S1 线索 ${s1} 人，30 天转化观察口径下有 ${moved} 人达到阈值。`;
  }
  res.json({ q, answer, source: "s3+sqlite" });
}));

app.post("/api/console/feedback", wrap((req, res) => {
  const { viking_id = "", customer_id = "", voyage_id = "", verdict = "", note = "" } = req.body || {};
  const id = String(customer_id || viking_id || voyage_id).slice(0, 80);
  const allowed = new Set(["yes", "fix", "up", "down"]);
  if (!id || !allowed.has(String(verdict))) {
    res.status(400).json({ error: "invalid feedback" });
    return;
  }
  ensureFeedbackTables();
  run("INSERT INTO score_feedback (customer_id, verdict, note, created_at) VALUES (?,?,?,?)", [
    id,
    String(verdict),
    String(note).slice(0, 200),
    new Date().toISOString(),
  ]);
  res.json({ ok: true, customer_id: id, verdict });
}));

app.post("/api/console/rewrite", wrap((req, res) => {
  const targetType = String(req.body?.target_type || "");
  const targetId = String(req.body?.target_id || "").slice(0, 80);
  const verdict = String(req.body?.verdict || "");
  if (!["customer", "voyage"].includes(targetType) || !targetId || !["up", "down"].includes(verdict)) {
    res.status(400).json({ error: "invalid rewrite" });
    return;
  }
  ensureFeedbackTables();
  let before = {};
  let after = {};
  if (targetType === "customer") {
    const lead = get(`${leadSelect()} WHERE l.LeadId = ? LIMIT 1`, [targetId]);
    if (!lead) {
      res.status(404).json({ error: "customer not found" });
      return;
    }
    const current = latestCorrection("customer", targetId);
    const base = current ? { ...lead, ...JSON.parse(current.after_json || "{}") } : lead;
    const prob = Number(base.ml_propensity_prob) || 0;
    before = { ml_propensity_prob: prob, ml_go_nogo: base.ml_go_nogo };
    after = verdict === "down"
      ? { ml_propensity_prob: Math.max(0, Math.round((prob - 0.12) * 100) / 100), ml_go_nogo: "HOLD" }
      : { ml_propensity_prob: prob, ml_go_nogo: base.ml_go_nogo || "GO" };
  } else {
    const voyage = get("SELECT * FROM voyage_board WHERE voyage_id = ? LIMIT 1", [targetId]);
    if (!voyage) {
      res.status(404).json({ error: "voyage not found" });
      return;
    }
    const current = latestCorrection("voyage", targetId);
    const base = current ? { ...voyage, ...JSON.parse(current.after_json || "{}") } : voyage;
    const ncr7 = Number(base.forecast_ncr_by_pax_7d) || 0;
    const ncr30 = Number(base.forecast_ncr_by_pax_30d) || 0;
    const ncr60 = Number(base.forecast_ncr_by_pax_60d) || 0;
    const ncr90 = Number(base.forecast_ncr_by_pax_90d) || 0;
    const cabins = cabinCurve(base.vessel_inv_sold_cabin, base.vessel_inv_available_cabin, base);
    const cut = (value) => Math.round(value * 0.96 * 10) / 10;
    const cutCabin = (value) => Math.max(0, Math.round(value * 0.96));
    before = {
      forecast_ncr_by_pax_7d: ncr7,
      forecast_ncr_by_pax_30d: ncr30,
      forecast_ncr_by_pax_60d: ncr60,
      forecast_ncr_by_pax_90d: ncr90,
      forecast_cabin_sold_7d: cabins.forecast_cabin_sold_7d,
      forecast_cabin_sold_30d: cabins.forecast_cabin_sold_30d,
      forecast_cabin_sold_60d: cabins.forecast_cabin_sold_60d,
      forecast_cabin_sold_90d: cabins.forecast_cabin_sold_90d,
      vessel_inv_occupancy_pct: Number(base.vessel_inv_occupancy_pct) || 0,
    };
    after = verdict === "down"
      ? {
          forecast_ncr_by_pax_7d: cut(ncr7),
          forecast_ncr_by_pax_30d: cut(ncr30),
          forecast_ncr_by_pax_60d: cut(ncr60),
          forecast_ncr_by_pax_90d: cut(ncr90),
          forecast_cabin_sold_7d: cutCabin(cabins.forecast_cabin_sold_7d),
          forecast_cabin_sold_30d: cutCabin(cabins.forecast_cabin_sold_30d),
          forecast_cabin_sold_60d: cutCabin(cabins.forecast_cabin_sold_60d),
          forecast_cabin_sold_90d: cutCabin(cabins.forecast_cabin_sold_90d),
          vessel_inv_occupancy_pct: Number(base.vessel_inv_occupancy_pct) || 0,
        }
      : before;
  }
  const created = new Date().toISOString();
  run("INSERT INTO score_feedback (customer_id, verdict, note, created_at) VALUES (?,?,?,?)", [targetId, verdict, "回写", created]);
  run(
    "INSERT INTO score_corrections (target_type, target_id, verdict, before_json, after_json, created_at) VALUES (?,?,?,?,?,?)",
    [targetType, targetId, verdict, JSON.stringify(before), JSON.stringify(after), created],
  );
  if (targetType === "voyage") clearVoyageMetricCache();
  const detail = targetType === "voyage" ? voyageReview(targetId) : null;
  res.json({ ok: true, target_type: targetType, target_id: targetId, verdict, before, after, detail });
}));

app.get("/api/console/vikingid", wrap((_req, res) => {
  const counts = all("SELECT * FROM identity_board");
  const total = counts.reduce((s, r) => s + Number(r.key_count || 0), 0);
  const lead = counts.find((r) => r.source_type === "LeadId")?.key_count || 0;
  const viking = counts.find((r) => r.source_type === "VikingId")?.key_count || 0;
  const hold = get(`
    SELECT COUNT(*) AS n FROM Dim_Lead
    WHERE COALESCE(MobilePhone, '') = '' AND COALESCE(WeChatUnionId, '') = '' AND COALESCE(ProfileId, '') = ''
  `).n;
  const samples = all(`
    SELECT l.LeadId AS customer_id, l.MobilePhone, l.WeChatUnionId, l.ProfileId, l.LeadSegment, l.Status AS status_text,
           m.stage_pred, m.ml_propensity_prob, m.ncr_risk_score
    FROM Dim_Lead l
    LEFT JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
    WHERE l.LeadId IN (
      SELECT LeadId FROM (
        SELECT LeadId, ROW_NUMBER() OVER (PARTITION BY stage_pred ORDER BY CAST(ml_propensity_prob AS REAL) DESC) AS rn
        FROM Dim_Lead_ML
      ) WHERE rn = 1
    )
    ORDER BY m.stage_pred
  `);
  const rows = [];
  for (const sample of samples) {
    const merged = Boolean(sample.MobilePhone || sample.WeChatUnionId || sample.ProfileId);
    if (sample.MobilePhone) {
      rows.push({
        source_type: "手机",
        source_mask: maskPhone(sample.MobilePhone),
        viking_id: sample.customer_id,
        conflict_text: sample.WeChatUnionId ? "与微信同一人" : "无",
        clean_action: merged ? "直接并入" : "挂起，不进样本",
        tag_class: tagClass(sample),
        stage: sample.stage_pred || "—",
        merge_status: merged ? "已合并" : "挂起",
      });
    }
    if (sample.WeChatUnionId && rows.length < 10) {
      rows.push({
        source_type: "微信",
        source_mask: maskKey(sample.WeChatUnionId),
        viking_id: sample.customer_id,
        conflict_text: "与手机同一人",
        clean_action: "并入，不新建",
        tag_class: tagClass(sample),
        stage: sample.stage_pred || "—",
        merge_status: "已合并",
      });
    }
  }
  res.json({
    total,
    merged: lead,
    hold,
    mergedRate: total ? lead / total : 0,
    vikingIds: viking,
    counts,
    rows,
  });
}));

const CRM_SOURCE = "s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv";
const CRM_SOURCE_LABEL = "S3 Demo";
const CRM_FINGERPRINT_TTL_MS = 5 * 60 * 1000;
let crmCachePending = null;
let crmCacheReady = null;
let lastCrmFingerprintCheck = 0;

function runCrmS3Cache(refresh) {
  if (crmCachePending) return crmCachePending;
  const script = path.resolve(__dirname, "../python/crm_s3_cache.py");
  crmCachePending = new Promise((resolve, reject) => {
    const child = spawn("python3", refresh ? [script, "--refresh"] : [script], {
      env: { ...process.env },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      err += chunk;
    });
    child.on("close", (code) => {
      crmCachePending = null;
      if (code !== 0) {
        reject(new Error(err.trim() || `S3 Demo CRM cache exited ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(out));
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
  return crmCachePending;
}

function localCrmCacheHit() {
  const dbPath = resolveCrmDbPath();
  const stampPath = `${dbPath}.stamp`;
  if (!fs.existsSync(dbPath) || !fs.existsSync(stampPath)) return null;
  if (!crmLeadHasConverted()) return null;
  return {
    ok: true,
    source: CRM_SOURCE,
    source_label: CRM_SOURCE_LABEL,
    cache: "hit",
    db_path: dbPath,
    fingerprint: readCrmFingerprint(),
  };
}

function applyCrmCacheResult(loaded, refresh) {
  crmCacheReady = loaded;
  lastCrmFingerprintCheck = Date.now();
  if (refresh || loaded.cache === "miss") {
    closeCrmDb();
    resetClusterCache();
  }
  return loaded;
}

function revalidateCrmCacheSoon() {
  if (Date.now() - lastCrmFingerprintCheck < CRM_FINGERPRINT_TTL_MS) return;
  lastCrmFingerprintCheck = Date.now();
  runCrmS3Cache(false)
    .then((loaded) => {
      applyCrmCacheResult(loaded, false);
    })
    .catch((err) => console.error(err));
}

async function ensureCrmS3Cache(refresh) {
  if (refresh) {
    const loaded = await runCrmS3Cache(true);
    return applyCrmCacheResult(loaded, true);
  }
  const local = localCrmCacheHit();
  if (local) {
    crmCacheReady = local;
    revalidateCrmCacheSoon();
    return local;
  }
  const loaded = await runCrmS3Cache(false);
  return applyCrmCacheResult(loaded, false);
}

function crmAlert(row) {
  const stage = row.stage_pred || "S1";
  if (stage === "S7") return "舱位已释放";
  if (stage === "S6") return "护照页未回";
  if (stage === "S5") return "尾款未付";
  if (stage === "S4") return "报价待确认";
  if (stage === "S3") return "还没有报价 → 推送方案";
  if (stage === "S2") return "空窗超过 30 天";
  if (row.segment_tag === "Past Pax" || row.segment_tag === "Previous Buyer") return "老客问新航线 → 不新建档";
  if (row.status_text === "New") return "今日留资 → 首次跟进";
  return "按当前阶段跟进";
}

function crmStatus(row) {
  const stage = row.stage_pred || "S1";
  if (stage === "S5") return row.status_text || "订金已付";
  if (stage === "S7") return "已取消";
  if (stage === "S2") return "互动未推进";
  if (stage === "S6") return "履约在途";
  if (stage === "S3") return "资格已过";
  if (stage === "S1" && row.status_text === "New") return "今日留资";
  return row.status_text || "—";
}

function queryCrmFromDemoCache(req, model) {
  const stage = String(req.query.stage || "").trim();
  const category = String(req.query.category || "").trim();
  const paging = pageArgs(req, 20);
  const clauses = ["COALESCE(m.mobile_phone, '') <> ''"];
  const params = [];
  if (stage) {
    clauses.push("m.stage_pred = ?");
    params.push(stage);
  }
  if (category) {
    clauses.push("c.cluster_id = ?");
    params.push(Number(category));
  }
  const q = String(req.query.q || "").trim();
  if (q) {
    clauses.push("(LOWER(COALESCE(m.white_id, '')) LIKE ? OR LOWER(COALESCE(m.LeadId, '')) LIKE ? OR LOWER(COALESCE(m.city, '')) LIKE ?)");
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like);
  }
  const where = clauses.join(" AND ");
  const unfiltered = !stage && !category && !q;
  const categoryOnly = !stage && category && !q;
  const cachedCategory = categoryOnly
    ? (model.groups || []).find((group) => Number(group.category_id) === Number(category))
    : null;
  const total = unfiltered && Number.isFinite(Number(model.list_total))
    ? Number(model.list_total)
    : cachedCategory && Number.isFinite(Number(cachedCategory.list_count))
      ? Number(cachedCategory.list_count)
      : crmGet(`SELECT COUNT(*) AS n FROM Dim_Lead_ML m ${clusterJoinSql("m", "c")} WHERE ${where}`, params).n;
  const meta = pageMeta(total, paging.page, paging.size, 0);
  const order = String(req.query.sort || "") === "alert"
    ? "CAST(COALESCE(m.ncr_risk_score, 0) AS REAL) DESC, CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) DESC, m.LeadId"
    : "m.stage_pred, m.LeadId";
  const rows = crmAll(`
    SELECT m.LeadId, COALESCE(NULLIF(m.white_id, ''), m.LeadId) AS viking_id,
           m.mobile_phone, m.city, m.segment_tag, m.stage_pred, m.status_text,
           m.channel, m.ml_propensity_prob, m.ncr_risk_score,
           c.cluster_id AS category_id
    FROM Dim_Lead_ML m
    ${clusterJoinSql("m", "c")}
    WHERE ${where}
    ORDER BY ${order}
    LIMIT ? OFFSET ?
  `, [...params, paging.size, (meta.page - 1) * paging.size]);
  const markets = rows.length && crmTableExists("dim_passenger_ML")
    ? crmAll(`
        SELECT LeadId, MAX(market) AS market
        FROM dim_passenger_ML
        WHERE LeadId IN (${rows.map(() => "?").join(",")})
        GROUP BY LeadId
      `, rows.map((row) => row.LeadId))
    : [];
  const marketByLead = new Map(markets.map((row) => [row.LeadId, row.market]));
  const people = rows.map((row) => {
    const categoryId = Number(row.category_id) || 0;
    const address = [row.city, marketByLead.get(row.LeadId)].filter(Boolean).join(" · ") || "—";
    return {
      customer_id: row.LeadId,
      viking_id: row.viking_id,
      phone_mask: maskPhone(row.mobile_phone) || "—",
      email_mask: "—",
      address,
      category_id: categoryId,
      category: clusterLabel(categoryId, model) || "未分组",
      stage_pred: row.stage_pred || "S1",
      status_text: crmStatus(row),
      alert_text: crmAlert(row),
      city: row.city,
      segment_tag: row.segment_tag,
      channel: row.channel,
      ml_propensity_prob: row.ml_propensity_prob,
    };
  });
  return {
    source: CRM_SOURCE,
    source_label: CRM_SOURCE_LABEL,
    analyzed_at: model.built_at,
    live_ml: true,
    rows: people,
    total: meta.total,
    page: meta.page,
    pages: meta.pages,
    page_size: paging.size,
    shown: people.length,
    categories: model.groups.map((group) => ({
      category_id: group.category_id,
      category: `${group.category_id} ${group.name}`,
      count: group.list_count ?? group.count,
    })),
    group_count: model.k,
    confidence: model.confidence,
    confidence_pct: model.confidence_pct,
    confidence_definition: model.confidence_definition,
    reached_target: model.reached_target,
    max_groups: model.max_groups,
    cohort: model.cohort || null,
    fields: {
      viking_id: "Demo/Dim_Lead_ML.white_id / LeadId",
      phone: "Demo/Dim_Lead_ML.mobile_phone",
      address: "Demo/Dim_Lead_ML.city + Demo/dim_passenger_ML.market",
      stage: "Demo/Dim_Lead_ML.stage_pred",
      status: "Demo/Dim_Lead_ML.status_text",
      category: "live k-means on S3 Demo Dim_Lead_ML fields",
      cohort: "Dim_Lead.LeadCreatedDate + Dim_Lead.IsConverted + Demo/Dim_Lead_ML.tenure_m01..tenure_m12",
    },
  };
}

function emptyCohortPayload() {
  return {
    live_ml: false,
    confidence: null,
    confidence_pct: null,
    group_count: 0,
    categories: [],
    groups: [],
    cohort: { groups: [], months: [], note: "S3 Demo 结果表不可用，Cohort 与置信度没有可展示的实测值。" },
  };
}

const cohortFilterCache = new Map();

function cohortFilterKey(req, builtAt) {
  return [
    builtAt || "",
    String(req.query.stage || "").trim(),
    String(req.query.category || "").trim(),
    String(req.query.q || "").trim().toLowerCase(),
    String(req.query.from || "").trim(),
    String(req.query.to || "").trim(),
  ].join("|");
}

function cohortFiltersActive(req) {
  return Boolean(
    String(req.query.stage || "").trim()
    || String(req.query.category || "").trim()
    || String(req.query.q || "").trim()
    || String(req.query.from || "").trim()
    || String(req.query.to || "").trim(),
  );
}

app.get("/api/console/crm/cohort", async (req, res) => {
  try {
    const refresh = String(req.query.refresh || "") === "1";
    await ensureCrmS3Cache(refresh);
    if (!crmTableExists("Dim_Lead_ML") || !crmTableExists("Dim_Lead")) {
      res.status(500).json({ error: "S3 Demo Dim_Lead_ML is unavailable" });
      return;
    }
    const model = await ensureClusterModel({ refresh, withCohort: true });
    if (refresh) cohortFilterCache.clear();
    const bounds = leadCreatedBounds();
    let cohort = model.cohort;
    if (cohortFiltersActive(req)) {
      const key = cohortFilterKey(req, model.built_at);
      if (!cohortFilterCache.has(key)) {
        cohortFilterCache.set(key, cohortForFilters(model.groups, {
          stage: req.query.stage,
          category: req.query.category,
          q: req.query.q,
          from: req.query.from,
          to: req.query.to,
        }));
      }
      cohort = cohortFilterCache.get(key);
    } else if (cohort) {
      cohort = {
        ...cohort,
        created_min: bounds.created_min || "",
        created_max: bounds.created_max || "",
        from: "",
        to: "",
      };
    }
    res.json({
      live_ml: true,
      source: CRM_SOURCE,
      source_label: CRM_SOURCE_LABEL,
      leads: model.leads,
      group_count: model.k,
      max_groups: model.max_groups,
      confidence: model.confidence,
      confidence_pct: model.confidence_pct,
      confidence_definition: model.confidence_definition,
      reached_target: model.reached_target,
      categories: model.groups.map((group) => ({
        category_id: group.category_id,
        category: `${group.category_id} ${group.name}`,
        count: group.count,
      })),
      cohort,
      built_at: model.built_at,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "S3 Demo cohort failed" });
  }
});

app.get("/api/console/crm", async (req, res) => {
  try {
    const stage = String(req.query.stage || "").trim();
    const category = String(req.query.category || "").trim();
    if (stage && !/^S[1-7]$/.test(stage)) {
      res.status(400).json({ error: "invalid stage" });
      return;
    }
    if (category && !/^([1-9]|1[0-5])$/.test(category)) {
      res.status(400).json({ error: "invalid category" });
      return;
    }
    const refresh = String(req.query.refresh || "") === "1";
    await ensureCrmS3Cache(refresh);
    const model = await ensureClusterModel({ refresh, withCohort: false });
    res.json(queryCrmFromDemoCache(req, model));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "S3 Demo CRM extract failed" });
  }
});

app.get("/api/console/lead-tree", wrap((req, res) => {
  if (!leadTreeReady()) {
    res.status(503).json({ error: "Dim_Lead is unavailable" });
    return;
  }
  res.json(getLeadTree(String(req.query.refresh || "") === "1"));
}));

app.get("/api/console/lead-tree/leads", wrap((req, res) => {
  if (!leadTreeReady()) {
    res.status(503).json({ error: "Dim_Lead is unavailable" });
    return;
  }
  const node = String(req.query.node || "root");
  const size = Math.min(10, Math.max(1, Number(req.query.size || 10) || 10));
  const page = Math.max(1, Number(req.query.page || 1) || 1);
  const payload = listLeadTreeRows(node, page, size);
  if (payload.error) {
    res.status(400).json(payload);
    return;
  }
  res.json(payload);
}));

app.get("/api/console/agent", wrap((_req, res) => {
  const pending = get("SELECT COUNT(*) AS n FROM dim_task_all WHERE Status = 'Not Started'").n;
  const high = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ml_propensity_prob >= 0.75").n;
  const ncr = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ncr_risk_score >= 0.6").n;
  const connected = get("SELECT COUNT(*) AS n FROM fact_aliyun_cdr_detail_ML WHERE connected = 1").n;
  const picks = [
    ["S4", "CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) >= 0.75"],
    ["S2", "CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) < 0.6"],
    ["S5", "CAST(COALESCE(m.ncr_risk_score, 0) AS REAL) >= 0.12"],
    ["S7", "1 = 1"],
    ["S6", "1 = 1"],
    ["S3", "1 = 1"],
    ["S2", "l.LeadSegment = 'Past Pax'"],
    ["S1", "l.Status = 'New'"],
  ];
  const picked = [];
  for (const [stage, extra] of picks) {
    const found = all(`
      SELECT l.LeadId AS customer_id, l.MobilePhone AS mobile_phone, l.LeadSegment AS segment_tag,
             l.Status AS status_text, l.LeadSegment, m.stage_pred, m.ml_propensity_prob, m.ncr_risk_score
      FROM Dim_Lead_ML m
      JOIN Dim_Lead l ON l.LeadId = m.LeadId
      WHERE m.stage_pred = ? AND ${extra} AND COALESCE(l.MobilePhone, '') <> ''
      ORDER BY CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) DESC
      LIMIT 1
    `, [stage]);
    const lower = all(`
      SELECT l.LeadId AS customer_id, l.MobilePhone AS mobile_phone, l.LeadSegment AS segment_tag,
             l.Status AS status_text, l.LeadSegment, m.stage_pred, m.ml_propensity_prob, m.ncr_risk_score
      FROM Dim_Lead_ML m
      JOIN Dim_Lead l ON l.LeadId = m.LeadId
      WHERE m.stage_pred = ? AND ${extra} AND COALESCE(l.MobilePhone, '') <> ''
      ORDER BY CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) ASC
      LIMIT 1
    `, [stage]);
    picked.push(...found, ...lower.filter((row) => !found.some((item) => item.customer_id === row.customer_id)));
  }
  const seen = new Set();
  const unique = picked.filter((row) => {
    if (seen.has(row.customer_id)) return false;
    seen.add(row.customer_id);
    return true;
  });
  const rows = unique.map((r, index) => ({
    task_id: r.customer_id,
    customer_id: r.customer_id,
    viking_id: r.customer_id,
    phone_mask: maskPhone(r.mobile_phone),
    ml_propensity_prob: Number(r.ml_propensity_prob) || 0,
    category: categoryOf(r),
    stage: r.stage_pred,
    status_text: r.status_text,
    ncr_risk: Number(r.ncr_risk_score) >= 0.6 ? "高" : "低",
    alert_text: alertFor(r),
    rank: index + 1,
  }));
  res.json({ pending, high, ncr, connected, rows });
}));

let ncrClusterAttached = false;

function ensureNcrClusterAttach() {
  if (ncrClusterAttached) return;
  const assign = clusterAssignPath();
  if (!fs.existsSync(assign)) throw new Error("CRM cluster assignment is unavailable");
  getDb().exec(`ATTACH DATABASE '${assign.replace(/'/g, "''")}' AS clus`);
  ncrClusterAttached = true;
}

function ncrScope(req) {
  const stage = String(req.query.stage || "");
  const category = String(req.query.category || "");
  const clauses = [];
  const params = [];
  let join = "";
  if (/^S[1-7]$/.test(stage)) {
    clauses.push("m.stage_pred = ?");
    params.push(stage);
  }
  if (/^([1-9]|1[0-5])$/.test(category)) {
    ensureNcrClusterAttach();
    join = "JOIN clus.lead_cluster ncr_cluster ON ncr_cluster.LeadId = m.LeadId";
    clauses.push("ncr_cluster.cluster_id = ?");
    params.push(Number(category));
  }
  return { stage, category, join, where: clauses.length ? ` AND ${clauses.join(" AND ")}` : "", params };
}

const ncrCache = new Map();

function shiftMonth(ym, delta) {
  const [year, month] = String(ym || "").split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function ncrCurrentMonth() {
  return get(`
    SELECT MAX(substr(LeadCreatedDate, 1, 7)) AS month
    FROM Dim_Lead
    WHERE LeadCreatedDate IS NOT NULL AND LeadCreatedDate NOT IN ('', 'null')
  `)?.month || "";
}

function ncrMonthSlice(row, sampleKey, rateKey) {
  const sample = Number(row?.[sampleKey] || 0);
  if (!sample) return { rate: null, sample: 0 };
  const rate = row?.[rateKey];
  return { rate: rate == null ? null : Number(rate), sample };
}

function ncrCompareRows(windows, byMonth, months, sampleKey, ratePrefix) {
  return windows.map((window) => {
    const current = ncrMonthSlice(byMonth.get(months.current), sampleKey, `${ratePrefix}${window}`);
    const previous = ncrMonthSlice(byMonth.get(months.previous), sampleKey, `${ratePrefix}${window}`);
    const prior = ncrMonthSlice(byMonth.get(months.prior), sampleKey, `${ratePrefix}${window}`);
    const yearAgo = ncrMonthSlice(byMonth.get(months.year_ago), sampleKey, `${ratePrefix}${window}`);
    const mom = current.rate == null || previous.rate == null ? null : current.rate - previous.rate;
    return {
      window,
      sample: current.sample,
      rate: current.rate,
      mom_delta: mom,
      current,
      previous,
      prior,
      year_ago: yearAgo,
    };
  });
}

function buildNcrPayload(scope) {
  const totals = get(`
    SELECT COUNT(*) AS leads,
           SUM(CASE WHEN CAST(m.ncr_risk_score AS REAL) >= 0.6 THEN 1 ELSE 0 END) AS risk,
           SUM(CASE WHEN m.segment_tag = 'New to Brand' THEN 1 ELSE 0 END) AS newer,
           SUM(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN 1 ELSE 0 END) AS older,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_7d_prob AS REAL) END) AS conv_7,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_30d_prob AS REAL) END) AS conv_30,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_60d_prob AS REAL) END) AS conv_60,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_90d_prob AS REAL) END) AS conv_90,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m01 AS REAL) END) AS retain_30,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m02 AS REAL) END) AS retain_60,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m03 AS REAL) END) AS retain_90,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m06 AS REAL) END) AS retain_180
    FROM Dim_Lead_ML m
    ${scope.join || ""}
    WHERE 1 = 1${scope.where}
  `, scope.params) || {};
  const sample = Number(totals.leads || 0);
  const risk = Number(totals.risk || 0);
  const newer = Number(totals.newer || 0);
  const older = Number(totals.older || 0);
  const newWindows = [7, 30, 60, 90].map((d) => ({ window: d, rate: totals[`conv_${d}`] || 0, sample: newer }));
  const retention = [30, 60, 90, 180].map((d) => ({ window: d, rate: totals[`retain_${d}`] || 0, sample: older }));

  const currentMonth = ncrCurrentMonth();
  const months = {
    current: currentMonth,
    previous: currentMonth ? shiftMonth(currentMonth, -1) : "",
    prior: currentMonth ? shiftMonth(currentMonth, -2) : "",
    year_ago: currentMonth ? shiftMonth(currentMonth, -12) : "",
  };
  const historyCut = get("SELECT date('now', '-12 months') AS d")?.d || "";
  const rangeStart = [months.year_ago ? `${months.year_ago}-01` : "", historyCut].filter(Boolean).sort()[0] || historyCut;
  const monthRows = rangeStart ? all(`
    SELECT substr(l.LeadCreatedDate, 1, 7) AS month,
           SUM(CASE WHEN l.LeadCreatedDate >= ? THEN 1 ELSE 0 END) AS entered,
           AVG(CASE WHEN l.LeadCreatedDate >= ? THEN CAST(m.conv_90d_prob AS REAL) END) AS conv_90d,
           AVG(CASE WHEN l.LeadCreatedDate >= ? THEN CAST(m.tenure_m03 AS REAL) END) AS retain_90d,
           SUM(CASE WHEN m.segment_tag = 'New to Brand' THEN 1 ELSE 0 END) AS newer,
           SUM(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN 1 ELSE 0 END) AS older,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_7d_prob AS REAL) END) AS conv_7,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_30d_prob AS REAL) END) AS conv_30,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_60d_prob AS REAL) END) AS conv_60,
           AVG(CASE WHEN m.segment_tag = 'New to Brand' THEN CAST(m.conv_90d_prob AS REAL) END) AS conv_90,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m01 AS REAL) END) AS retain_30,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m02 AS REAL) END) AS retain_60,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m03 AS REAL) END) AS retain_90,
           AVG(CASE WHEN m.segment_tag IN ('Past Pax', 'Previous Buyer') THEN CAST(m.tenure_m06 AS REAL) END) AS retain_180
    FROM Dim_Lead l
    JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
    ${scope.join || ""}
    WHERE l.LeadCreatedDate IS NOT NULL
      AND l.LeadCreatedDate NOT IN ('', 'null')
      AND l.LeadCreatedDate >= ?
      ${scope.where}
    GROUP BY 1
    ORDER BY 1
  `, [historyCut, historyCut, historyCut, rangeStart, ...scope.params]) : [];

  const history = monthRows
    .filter((row) => Number(row.entered || 0) > 0)
    .map((row) => ({
      month: row.month,
      entered: Number(row.entered || 0),
      conv_90d: row.conv_90d,
      retain_90d: row.retain_90d,
    }));
  const byMonth = new Map(monthRows.map((row) => [row.month, row]));
  const conversionCompare = ncrCompareRows([7, 30, 60, 90], byMonth, months, "newer", "conv_");
  const retentionCompare = ncrCompareRows([30, 60, 90, 180], byMonth, months, "older", "retain_");
  const latest = history[history.length - 1];
  const previous = history[history.length - 2];
  const delta = latest && previous ? Number(latest.conv_90d || 0) - Number(previous.conv_90d || 0) : 0;
  const retainDelta = latest && previous ? Number(latest.retain_90d || 0) - Number(previous.retain_90d || 0) : 0;
  return {
    windows: newWindows,
    leads: sample,
    risk,
    newer,
    older,
    retention,
    newWindows,
    history,
    history_note: latest && previous
      ? `${latest.month} 相对 ${previous.month}：90 天转化${delta >= 0 ? "上升" : "下降"} ${Math.abs(delta * 100).toFixed(1)} 个百分点，90 天留存${retainDelta >= 0 ? "上升" : "下降"} ${Math.abs(retainDelta * 100).toFixed(1)} 个百分点。`
      : "S1 进入事件不足两个月，暂不能比较升降。",
    current_month: months.current,
    months,
    month_note: months.current
      ? `当前月 ${months.current} 取线索最晚创建月。上月 ${months.previous}，上上月 ${months.prior}，去年该月 ${months.year_ago}。转化按新客 New to Brand 的窗口概率平均，留存按老客 Past Pax / Previous Buyer 的 tenure 平均。`
      : "还没有可用的线索创建月份。",
    conversion_compare: conversionCompare,
    retention_compare: retentionCompare,
    stage: scope.stage,
    category: scope.category,
  };
}

app.get("/api/console/ncr", wrap((req, res) => {
  const scope = ncrScope(req);
  const clusters = readClusterCategories();
  const key = `${scope.stage}|${scope.category}|${clusters.built_at}`;
  if (!ncrCache.has(key)) ncrCache.set(key, buildNcrPayload(scope));
  res.json({ ...ncrCache.get(key), categories: clusters.categories });
}));

function eventDateBound(value) {
  const text = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "";
}

app.get("/api/console/security", wrap((req, res) => {
  const paging = pageArgs(req, 5);
  const from = eventDateBound(req.query.from);
  const to = eventDateBound(req.query.to);
  const dateSql = [];
  const dateParams = [];
  if (from) {
    dateSql.push("substr(event_date, 1, 10) >= ?");
    dateParams.push(from);
  }
  if (to) {
    dateSql.push("substr(event_date, 1, 10) <= ?");
    dateParams.push(to);
  }
  const where = dateSql.length
    ? `WHERE event_date IS NOT NULL AND event_date NOT IN ('', 'null') AND ${dateSql.join(" AND ")}`
    : "";
  const bounds = get(`
    SELECT MIN(substr(event_date, 1, 10)) AS date_min,
           MAX(substr(event_date, 1, 10)) AS date_max
    FROM dim_event_ML
    WHERE event_date IS NOT NULL AND event_date NOT IN ('', 'null')
  `);
  const total = get(`
    SELECT COUNT(*) AS n FROM (
      SELECT 1 FROM dim_event_ML
      ${where}
      GROUP BY COALESCE(NULLIF(Name, ''), Id)
    )
  `, dateParams).n;
  const events = all(`
    SELECT COALESCE(NULLIF(Name, ''), Id) AS title,
           MAX(CASE WHEN event_date IS NULL OR event_date IN ('', 'null') THEN NULL ELSE event_date END) AS event_date,
           MAX(CASE WHEN campaign_city IS NULL OR campaign_city IN ('', 'null') THEN NULL ELSE campaign_city END) AS city,
           AVG(CAST(event_beta_signed AS REAL)) AS event_beta_signed,
           AVG(CAST(event_confidence AS REAL)) AS event_confidence,
           AVG(CAST(event_half_life_days AS REAL)) AS event_half_life_days,
           AVG(CAST(event_impact_ncr_ek AS REAL)) AS event_impact_ncr_ek,
           AVG(CAST(event_impact_occupancy_pt AS REAL)) AS event_impact_occupancy_pt,
           AVG(CAST(event_decay_factor AS REAL)) AS event_decay_factor
    FROM dim_event_ML
    ${where}
    GROUP BY COALESCE(NULLIF(Name, ''), Id)
    ORDER BY event_date IS NULL, event_date DESC, title ASC
    LIMIT ? OFFSET ?
  `, [...dateParams, paging.size, paging.offset]);
  const cabin = get(`
    SELECT AVG(CAST(vessel_inv_occupancy_pct AS REAL)) AS occupancy,
           SUM(CAST(vessel_inv_sold_cabin AS REAL)) AS sold,
           SUM(CAST(vessel_inv_available_cabin AS REAL)) AS available
    FROM kaptiotravel__itinerary__c_ML
    WHERE COALESCE(voyage_id, '') <> ''
      AND COALESCE(sailing_date, '') NOT IN ('', 'null')
  `);
  const audit = all("SELECT * FROM access_audit");
  res.json({
    events,
    audit,
    event_page: pageMeta(total, paging.page, paging.size, events.length),
    cabin_occupancy: Number(cabin?.occupancy) || 0,
    sold_cabins: Number(cabin?.sold) || 0,
    available_cabins: Number(cabin?.available) || 0,
    date_min: bounds?.date_min || "",
    date_max: bounds?.date_max || "",
    from,
    to,
  });
}));

app.get("/api/console/tables", wrap((_req, res) => {
  const catalog = tableExists("source_catalog") ? all("SELECT table_name AS name, row_count AS rows, s3_key FROM source_catalog") : [];
  const ml = SOURCE_TABLES.map((name) => {
    const mlName = `${name}_ML`;
    const rows = tableExists(mlName) ? get(`SELECT COUNT(*) AS n FROM "${mlName}"`).n : 0;
    return { name: mlName, rows, s3_key: `Demo/${mlName}.csv` };
  });
  res.json({ dbPath: resolveDbPath(), source: "s3://viking-dbx-s3", tables: [...catalog, ...ml] });
}));

mountSwagger(app);

const clientDist = [
  path.resolve(__dirname, "../dist"),
  path.resolve(__dirname, "../client/dist"),
].find((dir) => fs.existsSync(path.join(dir, "index.html"))) || path.resolve(__dirname, "../dist");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) res.status(404).json({ error: "frontend not built" });
  });
});

try {
  ncrCache.set(`||${readClusterCategories().built_at}`, buildNcrPayload({ stage: "", category: "", join: "", where: "", params: [] }));
} catch (err) {
  console.error(err);
}

app.listen(PORT, HOST, () => {
  console.log(`viking api http://${HOST}:${PORT}`);
  console.log(`sqlite ${resolveDbPath()}`);
  warmTowerCache();
  warmLeadTree();
});
