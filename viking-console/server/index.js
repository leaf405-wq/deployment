import { spawn } from "node:child_process";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getIdentity } from "../cursor/identity.js";
import { all, get, resolveDbPath, run, tableExists } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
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
    try {
      handler(req, res);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: err.message || "query failed" });
    }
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
}));

app.get("/api/console/tower", wrap((req, res) => {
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
  const voyagePage = pageArgs({ query: { page: req.query.voyage_page, size: req.query.voyage_size } }, 12);
  const voyageTotal = get("SELECT COUNT(*) AS n FROM voyage_board").n;
  const voyages = all(`
    SELECT voyage_id, sailing_date, route_name, vessel_name,
           vessel_inv_sold_cabin, vessel_inv_available_cabin, vessel_inv_capacity_gap_cabin,
           vessel_inv_occupancy_pct, suggested_price_eur
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT ? OFFSET ?
  `, [voyagePage.size, voyagePage.offset]);
  const focusPage = pageArgs({ query: { page: req.query.focus_page, size: req.query.focus_size } }, 8);
  const focusTotal = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE CAST(ml_propensity_prob AS REAL) >= 0.75 OR CAST(ncr_risk_score AS REAL) >= 0.6").n;
  const focus = all(`
    ${leadSelect()}
    WHERE CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) >= 0.75 OR CAST(COALESCE(m.ncr_risk_score, 0) AS REAL) >= 0.6
    ORDER BY CAST(COALESCE(m.ncr_risk_score, 0) AS REAL) DESC, CAST(COALESCE(m.ml_propensity_prob, 0) AS REAL) DESC
    LIMIT ? OFFSET ?
  `, [focusPage.size, focusPage.offset]).map((row) => ({
    ...publicLead(row),
    category: categoryOf(row),
    alert_text: alertFor(row),
    action_text: alertFor(row).split("→").pop().trim(),
  }));
  res.json({
    kpis: { follow, high, ncr, connectRate },
    stages,
    channels,
    voyages,
    focus,
    voyage_page: pageMeta(voyageTotal, voyagePage.page, voyagePage.size, voyages.length),
    focus_page: pageMeta(focusTotal, focusPage.page, focusPage.size, focus.length),
  });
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
  const tenure = Array.from({ length: 12 }, (_, i) => lead[`tenure_m${String(i + 1).padStart(2, "0")}`]);
  const churn = Array.from({ length: 12 }, (_, i) => lead[`churn_decay_m${String(i + 1).padStart(2, "0")}`]);
  res.json({
    ...pub,
    stage_pred: lead.stage_pred,
    tenure_m01_m12: tenure,
    churn_decay_m01_m12: churn,
    quote,
    recommendations: recommendations(lead),
  });
}));

app.get("/api/console/ml/models", wrap((req, res) => {
  const models = all("SELECT * FROM score_registry");
  const validation = all("SELECT * FROM score_validation");
  const voyagePage = pageArgs(req, 12);
  const voyageTotal = get("SELECT COUNT(*) AS n FROM voyage_board").n;
  const voyages = all(`
    SELECT voyage_id, sailing_date, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT ? OFFSET ?
  `, [voyagePage.size, voyagePage.offset]);
  const series = all(`
    SELECT sailing_date, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct
    FROM voyage_board
    WHERE COALESCE(voyage_id, '') <> ''
      AND CAST(forecast_ncr_by_pax_90d AS REAL) BETWEEN 2000 AND 80000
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
  const features = rawFeatures
    .map((f) => ({ name: f.name, value: Math.round((f.value / featureMax) * 100) / 100 }))
    .sort((a, b) => b.value - a.value);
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
  const { viking_id = "", customer_id = "", verdict = "", note = "" } = req.body || {};
  const id = String(customer_id || viking_id).slice(0, 80);
  const allowed = new Set(["yes", "fix"]);
  if (!id || !allowed.has(String(verdict))) {
    res.status(400).json({ error: "invalid feedback" });
    return;
  }
  run("INSERT INTO score_feedback (customer_id, verdict, note, created_at) VALUES (?,?,?,?)", [
    id,
    String(verdict),
    String(note).slice(0, 200),
    new Date().toISOString(),
  ]);
  res.json({ ok: true, customer_id: id, verdict });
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

let crmPending = null;

function runCrmFromS3(query) {
  const script = path.resolve(__dirname, "../python/crm_demo.py");
  const parquet = path.resolve(__dirname, "../data/crm_leads.parquet");
  const args = [script];
  if (query.refresh) args.push("--refresh");
  if (query.stage) args.push("--stage", query.stage);
  if (query.category) args.push("--category", query.category);
  if (query.sortAlert) args.push("--sort-alert");
  if (query.q) args.push("--q", query.q);
  if (query.page) args.push("--page", String(query.page));
  if (query.pageSize) args.push("--page-size", String(query.pageSize));
  const run = () => new Promise((resolve, reject) => {
    const child = spawn("python3", args, {
      env: { ...process.env, VIKING_CRM_PARQUET: parquet },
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
      if (code !== 0) {
        reject(new Error(err.trim() || `crm extract exited ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(out));
      } catch (parseErr) {
        reject(parseErr);
      }
    });
  });
  if (crmPending) return crmPending.then(run);
  crmPending = run().finally(() => {
    crmPending = null;
  });
  return crmPending;
}

app.get("/api/console/crm", async (req, res) => {
  try {
    const stage = String(req.query.stage || "").trim();
    const category = String(req.query.category || "").trim();
    if (stage && !/^S[1-7]$/.test(stage)) {
      res.status(400).json({ error: "invalid stage" });
      return;
    }
    if (category && !/^[1-8]$/.test(category)) {
      res.status(400).json({ error: "invalid category" });
      return;
    }
    const data = await runCrmFromS3({
      stage,
      category,
      refresh: String(req.query.refresh || "") === "1",
      sortAlert: String(req.query.sort || "") === "alert",
      q: String(req.query.q || "").trim(),
      page: String(req.query.page || "1"),
      pageSize: String(req.query.size || "20"),
    });
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "crm extract failed" });
  }
});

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

app.get("/api/console/ncr", wrap((_req, res) => {
  const sample = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML").n;
  const windows = [7, 30, 60, 90].map((d) => {
    const row = get(`SELECT AVG(CAST(conv_${d}d_prob AS REAL)) AS rate FROM Dim_Lead_ML`);
    return { window: d, rate: row.rate || 0, sample };
  });
  const risk = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE CAST(ncr_risk_score AS REAL) >= 0.6").n;
  const newer = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE segment_tag = 'New to Brand'").n;
  const older = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE segment_tag IN ('Past Pax', 'Previous Buyer')").n;
  const retention = [1, 2, 3, 6].map((month) => {
    const col = `tenure_m${String(month).padStart(2, "0")}`;
    const row = get(`SELECT AVG(CAST(${col} AS REAL)) AS rate FROM Dim_Lead_ML`);
    return { window: month * 30, rate: row.rate || 0, sample: older || sample };
  });
  const newWindows = [30, 60, 90].map((d) => {
    const row = get(`SELECT AVG(CAST(conv_${d}d_prob AS REAL)) AS rate FROM Dim_Lead_ML WHERE segment_tag = 'New to Brand'`);
    return { window: d, rate: row.rate || 0, sample: newer };
  });
  res.json({ windows, leads: sample, risk, newer, older, retention, newWindows });
}));

app.get("/api/console/security", wrap((req, res) => {
  const paging = pageArgs(req, 12);
  const total = get("SELECT COUNT(DISTINCT Name) AS n FROM dim_event").n;
  const events = all(`
    SELECT title, event_date, city, event_beta_signed, event_confidence, event_half_life_days,
           event_impact_ncr_ek, event_impact_occupancy_pt, event_decay_factor
    FROM (
      SELECT e.Name AS title, e.Date AS event_date, e.CampaignCity AS city,
             m.event_beta_signed, m.event_confidence, m.event_half_life_days,
             m.event_impact_ncr_ek, m.event_impact_occupancy_pt, m.event_decay_factor,
             ROW_NUMBER() OVER (PARTITION BY e.Name ORDER BY e.Date DESC) AS rn
      FROM dim_event e
      LEFT JOIN dim_event_ML m ON m.Id = e.Id
    )
    WHERE rn = 1
    ORDER BY event_date DESC
    LIMIT ? OFFSET ?
  `, [paging.size, paging.offset]);
  const audit = all("SELECT * FROM access_audit");
  res.json({ events, audit, event_page: pageMeta(total, paging.page, paging.size, events.length) });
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

const clientDist = path.resolve(__dirname, "../client/dist");
app.use(express.static(clientDist));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) res.status(404).json({ error: "frontend not built" });
  });
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`viking api http://127.0.0.1:${PORT}`);
  console.log(`sqlite ${resolveDbPath()}`);
});
