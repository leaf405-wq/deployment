import cors from "cors";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { all, get, resolveDbPath, run, tableExists } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const app = express();
app.use(cors());
app.use(express.json());

function pct(n) {
  return Math.round((Number(n) || 0) * 1000) / 10;
}

function leadJoin() {
  return `
    SELECT l.*, m.ml_propensity_prob, m.ml_go_nogo, m.ml_coeff_beta, m.ml_corr_r,
           m.conv_7d_prob, m.conv_30d_prob, m.conv_60d_prob, m.conv_90d_prob,
           m.ncr_risk_score, m.cluster_id, m.segment_tag, m.ml_model_name, m.ml_model_version,
           m.ml_run_id, m.ml_scored_at, m.tenure_m01, m.churn_decay_m01
    FROM Dim_Lead l
    LEFT JOIN Dim_Lead_ML m ON m.viking_id = l.viking_id
  `;
}

function recommendations(row) {
  const stage = row.stage || "S1";
  const prob = pct(row.ml_propensity_prob);
  return [
    `${stage} 阶段优先跟进，当前转化概率 ${prob}%。`,
    row.alert_text ? `处理警示：${row.alert_text}。` : "核对最近一次触达结果并记录回访。",
    "确认航线、舱位与报价有效期，避免重复建档。",
    "通话后回写意向标签，次日重算阶段与分类。",
    "同步企微 / 旅程中间态，补齐事件链路。",
  ];
}

app.get("/api/health", (_req, res) => {
  const dbPath = resolveDbPath();
  const tables = all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").map((r) => r.name);
  res.json({ ok: true, dbPath, tables, sourceTablesUntouched: true });
});

app.get("/api/console/tower", (_req, res) => {
  const leads = all(leadJoin());
  const follow = leads.length;
  const high = leads.filter((r) => Number(r.category_id) === 6 || Number(r.ml_propensity_prob) >= 0.75).length;
  const ncr = leads.filter((r) => Number(r.ncr_risk_score) >= 0.6).length;
  const calls = tableExists("fact_aliyun_cdr_detail") ? all("SELECT connected FROM fact_aliyun_cdr_detail") : [];
  const connected = calls.filter((r) => Number(r.connected) === 1).length;
  const connectRate = calls.length ? connected / calls.length : 0;
  const stages = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"].map((stage) => ({
    stage,
    count: leads.filter((r) => r.stage === stage).length,
  }));
  const channels = {};
  for (const row of leads) {
    const key = row.channel || "未知";
    channels[key] ||= { channel: key, total: 0, converted: 0 };
    channels[key].total += 1;
    if (["S4", "S5", "S6"].includes(row.stage)) channels[key].converted += 1;
  }
  const channelRows = Object.values(channels).map((c) => ({
    ...c,
    rate: c.total ? c.converted / c.total : 0,
  }));
  const voyages = tableExists("kaptiotravel_itinerary_c_ML")
    ? all(`
        SELECT v.voyage_id, v.sailing_date, v.vessel_name, v.route_name, v.list_price_eur,
               m.vessel_inv_total_cabin, m.vessel_inv_available_cabin, m.vessel_inv_sold_cabin,
               m.vessel_inv_occupancy_pct, m.vessel_inv_capacity_gap_cabin, m.suggested_price_eur
        FROM kaptiotravel_itinerary_c v
        LEFT JOIN kaptiotravel_itinerary_c_ML m
          ON m.voyage_id = v.voyage_id AND m.sailing_date = v.sailing_date
      `)
    : [];
  const focus = [...leads]
    .sort((a, b) => Number(b.ml_propensity_prob || 0) - Number(a.ml_propensity_prob || 0))
    .slice(0, 6);
  res.json({
    kpis: {
      follow,
      high,
      ncr,
      connectRate,
    },
    stages,
    channels: channelRows,
    voyages,
    focus,
  });
});

app.get("/api/console/customer/:viking_id", (req, res) => {
  const vikingId = req.params.viking_id;
  const lead = get(`${leadJoin()} WHERE l.viking_id = ?`, [vikingId]);
  if (!lead) return res.status(404).json({ error: "customer not found" });
  const journey = tableExists("fact_customer_journey")
    ? all("SELECT * FROM fact_customer_journey WHERE viking_id = ? ORDER BY event_ts", [vikingId])
    : [];
  const quote = tableExists("dim_pre_quote_ML")
    ? get("SELECT * FROM dim_pre_quote_ML WHERE viking_id = ?", [vikingId])
    : null;
  const ml = get("SELECT * FROM Dim_Lead_ML WHERE viking_id = ?", [vikingId]) || {};
  const tenure = Array.from({ length: 12 }, (_, i) => ml[`tenure_m${String(i + 1).padStart(2, "0")}`]);
  const churn = Array.from({ length: 12 }, (_, i) => ml[`churn_decay_m${String(i + 1).padStart(2, "0")}`]);
  res.json({
    viking_id: lead.viking_id,
    stage_pred: lead.stage,
    ml_propensity_prob: lead.ml_propensity_prob,
    ml_go_nogo: lead.ml_go_nogo,
    ml_coeff_beta: lead.ml_coeff_beta,
    ml_corr_r: lead.ml_corr_r,
    conv_7d_prob: lead.conv_7d_prob,
    conv_30d_prob: lead.conv_30d_prob,
    conv_60d_prob: lead.conv_60d_prob,
    conv_90d_prob: lead.conv_90d_prob,
    tenure_m01_m12: tenure,
    churn_decay_m01_m12: churn,
    ml_model_name: lead.ml_model_name,
    ml_model_version: lead.ml_model_version,
    ml_run_id: lead.ml_run_id,
    ml_scored_at: lead.ml_scored_at,
    phone_mask: lead.phone_mask,
    email_mask: lead.email_mask,
    city: lead.city,
    tag_class: lead.tag_class,
    identity_keys: lead.identity_keys,
    status_text: lead.status_text,
    alert_text: lead.alert_text,
    category_id: lead.category_id,
    category_name: lead.category_name,
    ncr_risk_score: lead.ncr_risk_score,
    journey,
    quote,
    recommendations: recommendations(lead),
  });
});

app.get("/api/console/ml/models", (_req, res) => {
  const models = tableExists("ml_model_registry") ? all("SELECT * FROM ml_model_registry") : [];
  const validation = tableExists("ml_validation") ? all("SELECT * FROM ml_validation") : [];
  const events = tableExists("dim_event_ML")
    ? all(`
        SELECT e.event_id, e.title, e.event_date, e.source_url,
               m.event_beta_signed, m.event_confidence, m.event_decay_factor,
               m.event_impact_ncr_ek, m.event_impact_occupancy_pt
        FROM dim_event e
        LEFT JOIN dim_event_ML m ON m.event_id = e.event_id
      `)
    : [];
  const voyages = tableExists("kaptiotravel_itinerary_c_ML")
    ? all("SELECT voyage_id, forecast_ncr_by_pax_7d, forecast_ncr_by_pax_30d, forecast_ncr_by_pax_60d, forecast_ncr_by_pax_90d, vessel_inv_occupancy_pct FROM kaptiotravel_itinerary_c_ML")
    : [];
  res.json({ models, validation, events, voyages });
});

app.post("/api/console/whatif", (req, res) => {
  const body = req.body || {};
  const horizon = Number(body.horizon_days || 90);
  const web = Number(body.web_spend_k || 120);
  const wecom = Number(body.wecom_spend_k || 90);
  const phone = Number(body.phone_spend_k || 60);
  const buy = Number(body.buy_spend_k || 40);
  const discount = Number(body.discount_pct || 8);
  const early = Number(body.early_bird_pct || 35);
  const voyages = tableExists("kaptiotravel_itinerary_c_ML")
    ? all("SELECT * FROM kaptiotravel_itinerary_c_ML")
    : [];
  const gap = voyages.reduce((s, v) => s + Number(v.vessel_inv_capacity_gap_cabin || 0), 0);
  const spend = web + wecom + phone + buy;
  const revenue = Math.round((spend * (1.8 + early / 200) * (1 - discount / 250) * (horizon / 90) + 860) * 10) / 10;
  const roi = spend ? Math.round((revenue / spend) * 100) / 100 : 0;
  const lift = Math.round((8 + early / 20 - discount / 10) * 10) / 10;
  const result = {
    horizon_days: horizon,
    revenue_ek: revenue,
    cabin_gap: gap,
    roi,
    lift_pct: lift,
    recommendation: `建议把预算更多放到官网与企微；当前缺口 ${gap} 舱，输出仅供人工复核，不自动改价。`,
  };
  if (tableExists("whatif_runs")) {
    run("INSERT INTO whatif_runs (horizon_days, payload, result, created_at) VALUES (?,?,?,?)", [
      horizon,
      JSON.stringify(body),
      JSON.stringify(result),
      new Date().toISOString(),
    ]);
  }
  res.json(result);
});

app.get("/api/console/genie/ask", (req, res) => {
  const q = String(req.query.q || "").trim();
  const leads = all(leadJoin());
  const high = leads.filter((r) => Number(r.category_id) === 6);
  const ncr = leads.filter((r) => Number(r.ncr_risk_score) >= 0.6);
  const top = [...leads].sort((a, b) => Number(b.ml_propensity_prob || 0) - Number(a.ml_propensity_prob || 0))[0];
  let answer = `已查询 sample.db。当前线索 ${leads.length} 人，高意向 ${high.length} 人，NCR 风险 ${ncr.length} 人。`;
  if (q.includes("先打") || q.includes("哪一批")) {
    answer = `优先拨打分类 6 高意向 ${high.length} 人；${top?.viking_id || "—"} 转化概率 ${pct(top?.ml_propensity_prob)}%，排第一位。`;
  } else if (q.includes("高意向")) {
    answer = `高意向（分类 6）共 ${high.length} 人，其中转化概率达到或超过 82% 的有 ${high.filter((r) => Number(r.ml_propensity_prob) >= 0.82).length} 人。`;
  } else if (/V-\d+/.test(q)) {
    const id = q.match(/V-\d+/)[0];
    const row = leads.find((r) => r.viking_id === id);
    answer = row
      ? `${id} 当前阶段 ${row.stage}，转化概率 ${pct(row.ml_propensity_prob)}%，分类 ${row.category_name}。`
      : `库中没有 ${id}。`;
  } else if (q.includes("渠道")) {
    const by = {};
    for (const row of leads) {
      const key = row.channel || "未知";
      by[key] ||= { total: 0, hit: 0 };
      by[key].total += 1;
      if (["S4", "S5", "S6"].includes(row.stage)) by[key].hit += 1;
    }
    const ranked = Object.entries(by)
      .map(([channel, v]) => ({ channel, rate: v.total ? v.hit / v.total : 0 }))
      .sort((a, b) => b.rate - a.rate);
    answer = ranked.length
      ? `${ranked[0].channel} 转化率最高，为 ${pct(ranked[0].rate)}%。`
      : "库中暂无渠道数据。";
  } else if (q.includes("NCR")) {
    answer = `NCR 高风险 ${ncr.length} 人，名单来自 Dim_Lead_ML.ncr_risk_score。`;
  } else if (q.includes("S1") || q.includes("转化")) {
    const s1 = leads.filter((r) => r.stage === "S1");
    const moved = s1.filter((r) => Number(r.conv_30d_prob) >= 0.3).length;
    answer = `S1 线索 ${s1.length} 人，30 天转化观察口径下有 ${moved} 人达到阈值。`;
  }
  res.json({ q, answer, source: "sqlite", rows: leads.slice(0, 8) });
});

app.post("/api/console/feedback", (req, res) => {
  const { viking_id = "", verdict = "", note = "" } = req.body || {};
  if (tableExists("ml_feedback")) {
    run("INSERT INTO ml_feedback (viking_id, verdict, note, created_at) VALUES (?,?,?,?)", [
      viking_id,
      verdict,
      note,
      new Date().toISOString(),
    ]);
  }
  res.json({ ok: true, viking_id, verdict });
});

app.get("/api/console/vikingid", (_req, res) => {
  const rows = tableExists("dim_vikingid_mapping") ? all("SELECT * FROM dim_vikingid_mapping") : [];
  const merged = rows.filter((r) => r.merge_status === "merged").length;
  const hold = rows.filter((r) => r.merge_status === "hold").length;
  res.json({
    total: rows.length,
    merged,
    hold,
    mergedRate: rows.length ? merged / rows.length : 0,
    rows,
  });
});

app.get("/api/console/crm", (_req, res) => {
  res.json({ rows: all(leadJoin()) });
});

app.get("/api/console/agent", (_req, res) => {
  const rows = all(`
    SELECT t.*, l.category_id, l.category_name, m.ml_propensity_prob, m.ncr_risk_score, m.segment_tag,
           tm.task_priority_score, tm.task_recommended_action
    FROM dim_task_all t
    LEFT JOIN Dim_Lead l ON l.viking_id = t.viking_id
    LEFT JOIN Dim_Lead_ML m ON m.viking_id = t.viking_id
    LEFT JOIN dim_task_all_ML tm ON tm.task_id = t.task_id
    ORDER BY COALESCE(tm.task_priority_score, 0) DESC
  `);
  res.json({
    pending: rows.length,
    high: rows.filter((r) => Number(r.category_id) === 6).length,
    ncr: rows.filter((r) => Number(r.ncr_risk_score) >= 0.6).length,
    rows,
  });
});

app.get("/api/console/ncr", (_req, res) => {
  const leads = all(leadJoin());
  const windows = [30, 60, 90].map((d) => {
    const key = `conv_${d}d_prob`;
    const avg = leads.length ? leads.reduce((s, r) => s + Number(r[key] || 0), 0) / leads.length : 0;
    return { window: d, rate: avg, sample: leads.length };
  });
  res.json({ windows, leads: leads.length });
});

app.get("/api/console/security", (_req, res) => {
  const events = tableExists("dim_event_ML")
    ? all(`
        SELECT e.title, e.event_date, m.event_beta_signed, m.event_confidence, m.event_source_url
        FROM dim_event e LEFT JOIN dim_event_ML m ON m.event_id = e.event_id
      `)
    : [];
  const audit = tableExists("access_audit") ? all("SELECT * FROM access_audit") : [];
  res.json({ events, audit });
});

app.get("/api/console/tables", (_req, res) => {
  const tables = all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
  res.json({
    dbPath: resolveDbPath(),
    tables: tables.map((t) => ({
      name: t.name,
      rows: get(`SELECT COUNT(*) AS n FROM "${t.name}"`).n,
    })),
  });
});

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
