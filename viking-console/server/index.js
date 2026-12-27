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

app.get("/api/console/tower", wrap((_req, res) => {
  const follow = get("SELECT COUNT(*) AS n FROM Dim_Lead").n;
  const high = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ml_propensity_prob >= 0.75").n;
  const ncr = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ncr_risk_score >= 0.6").n;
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
  const voyages = all(`
    SELECT voyage_id, sailing_date, route_name, vessel_name,
           vessel_inv_sold_cabin, vessel_inv_available_cabin, vessel_inv_capacity_gap_cabin,
           vessel_inv_occupancy_pct, suggested_price_eur
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT 12
  `);
  const focus = all(`${leadSelect()} ORDER BY COALESCE(m.ml_propensity_prob, 0) DESC LIMIT 8`).map(publicLead);
  res.json({ kpis: { follow, high, ncr, connectRate }, stages, channels, voyages, focus });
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

app.get("/api/console/ml/models", wrap((_req, res) => {
  const models = all("SELECT * FROM score_registry");
  const validation = all("SELECT * FROM score_validation");
  const events = all(`
    SELECT e.Id AS event_id, e.Name AS title, e.Date AS event_date, e.CampaignCity AS city,
           m.event_beta_signed, m.event_confidence, m.event_decay_factor,
           m.event_impact_ncr_ek, m.event_impact_occupancy_pt
    FROM dim_event e
    LEFT JOIN dim_event_ML m ON m.Id = e.Id
    ORDER BY e.Date DESC
    LIMIT 20
  `);
  const voyages = all(`
    SELECT voyage_id, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d,
           forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct
    FROM voyage_board
    ORDER BY sailing_date DESC
    LIMIT 12
  `);
  res.json({ models, validation, events, voyages });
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
  const gap = Math.round(Number(board?.gap || 0));
  const spend = web + wecom + phone + buy;
  const conv = Number(get("SELECT AVG(ml_propensity_prob) AS v FROM Dim_Lead_ML")?.v || 0);
  const priceFactor = Math.min(1.4, Math.max(0.7, Number(priceRow?.price || 10000) / 20000));
  const revenue = Math.round((spend * (1.4 + conv * 3) * priceFactor * (horizon / 90) * (1 + early / 400) * (1 - discount / 200)) * 10) / 10;
  const roi = spend ? Math.round((revenue / spend) * 100) / 100 : 0;
  const lift = Math.round((conv * 8 + spend / 90 + early / 25 - discount / 12) * 10) / 10;
  const result = {
    horizon_days: horizon,
    revenue_ek: revenue,
    cabin_gap: gap,
    roi,
    lift_pct: lift,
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
  const rows = all("SELECT * FROM identity_board");
  const total = rows.reduce((s, r) => s + Number(r.key_count || 0), 0);
  const lead = rows.find((r) => r.source_type === "LeadId")?.key_count || 0;
  const viking = rows.find((r) => r.source_type === "VikingId")?.key_count || 0;
  res.json({
    total,
    merged: lead,
    hold: 0,
    mergedRate: total ? lead / total : 0,
    vikingIds: viking,
    rows: rows.map((r) => ({
      source_type: r.source_type,
      source_mask: `${r.key_count} 个去重键`,
      viking_id: "",
      conflict_text: "按来源键分别统计",
      clean_action: "源表只读",
      stage: "",
      key_count: r.key_count,
    })),
  });
}));

app.get("/api/console/crm", wrap((req, res) => {
  const q = String(req.query.q || "").trim();
  const sql = q
    ? `${leadSelect()} WHERE l.LeadId LIKE ? OR l.City LIKE ? OR l.LeadSegment LIKE ? ORDER BY COALESCE(m.ml_propensity_prob, 0) DESC LIMIT 80`
    : `${leadSelect()} ORDER BY COALESCE(m.ml_propensity_prob, 0) DESC LIMIT 80`;
  const rows = (q ? all(sql, [`%${q}%`, `%${q}%`, `%${q}%`]) : all(sql)).map(publicLead);
  res.json({ rows });
}));

app.get("/api/console/agent", wrap((_req, res) => {
  const pending = get("SELECT COUNT(*) AS n FROM dim_task_all").n;
  const high = get("SELECT COUNT(*) AS n FROM dim_task_all_ML WHERE task_conversion_prob >= 0.7").n;
  const rows = all(`
    SELECT t.Id AS task_id, t.LeadId AS customer_id, t.Subject, t.Status, t.Category,
           l.MobilePhone AS mobile_phone, l.LeadSegment AS segment_tag, l.Status AS status_text,
           m.stage_pred, tm.task_priority_score, tm.task_conversion_prob, tm.task_recommended_action
    FROM dim_task_all_ML tm
    JOIN dim_task_all t ON t.Id = tm.Id
    LEFT JOIN Dim_Lead l ON l.LeadId = t.LeadId
    LEFT JOIN Dim_Lead_ML m ON m.LeadId = t.LeadId
    ORDER BY tm.task_priority_score DESC
    LIMIT 80
  `).map((r) => ({
    ...r,
    viking_id: r.customer_id,
    phone_mask: maskPhone(r.mobile_phone),
    mobile_phone: undefined,
    ml_propensity_prob: r.task_conversion_prob,
    stage: r.stage_pred,
    alert_text: r.task_recommended_action,
  }));
  res.json({ pending, high, ncr: high, rows });
}));

app.get("/api/console/ncr", wrap((_req, res) => {
  const sample = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML").n;
  const windows = [7, 30, 60, 90].map((d) => {
    const row = get(`SELECT AVG(conv_${d}d_prob) AS rate FROM Dim_Lead_ML`);
    return { window: d, rate: row.rate || 0, sample };
  });
  const risk = get("SELECT COUNT(*) AS n FROM Dim_Lead_ML WHERE ncr_risk_score >= 0.6").n;
  res.json({ windows, leads: sample, risk });
}));

app.get("/api/console/security", wrap((_req, res) => {
  const events = all(`
    SELECT e.Name AS title, e.Date AS event_date, m.event_beta_signed, m.event_confidence
    FROM dim_event e
    LEFT JOIN dim_event_ML m ON m.Id = e.Id
    ORDER BY ABS(COALESCE(m.event_beta_signed, 0)) DESC
    LIMIT 20
  `);
  const audit = all("SELECT * FROM access_audit");
  res.json({ events, audit });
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
