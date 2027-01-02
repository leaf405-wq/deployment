async function req(path, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options.timeout || 120000);
  try {
    const res = await fetch(path, { ...options, signal: options.signal || ctrl.signal });
    if (!res.ok) throw new Error(`${path} ${res.status}`);
    return res.json();
  } finally {
    clearTimeout(timer);
  }
}

function snapshotUrl() {
  return `${import.meta.env.BASE_URL}demo-snapshot.json`;
}

async function snapshot() {
  const res = await fetch(snapshotUrl());
  if (!res.ok) throw new Error("demo snapshot missing");
  return res.json();
}

function fromSnapshot(demo) {
  return {
    demo,
    tower: {
      kpis: {
        follow: demo.kpis.leads,
        high: demo.kpis.high,
        ncr: demo.kpis.ncr,
        connectRate: demo.kpis.connect_rate,
      },
      stages: demo.stages,
      channels: demo.channels,
      voyages: (demo.voyage_series || []).map((v, i) => ({
        voyage_id: `航次 ${i + 1}`,
        sailing_date: v.sailing_date,
        route_name: "Demo 汇总",
        vessel_inv_sold_cabin: demo.kpis.sold_cabins,
        vessel_inv_available_cabin: demo.kpis.available_cabins,
        vessel_inv_capacity_gap_cabin: demo.kpis.available_cabins,
        suggested_price_eur: v.ncr_30d,
      })),
      focus: [],
    },
    viking: {
      total: demo.kpis.leads,
      merged: demo.kpis.leads,
      vikingIds: demo.kpis.passengers,
      rows: [
        { source_type: "线索", key_count: demo.kpis.leads, clean_action: "Demo 汇总" },
        { source_type: "乘客", key_count: demo.kpis.passengers, clean_action: "Demo 汇总" },
        { source_type: "通话", key_count: demo.kpis.calls, clean_action: "Demo 汇总" },
      ],
    },
    crm: { rows: [] },
    agent: { pending: demo.kpis.tasks, high: demo.kpis.task_high, ncr: demo.kpis.ncr, connected: Math.round((demo.kpis.calls || 0) * (demo.kpis.connect_rate || 0)), rows: [] },
    models: demo.models_board || {
      models: [
        { score_name: "潜客转化", status: "已发布", metric_value: demo.kpis.avg_propensity, metric_name: "平均概率", note: "Demo/Dim_Lead_ML", version: "snapshot", feature_count: 4, drift_level: "低" },
        { score_name: "航次收入", status: "已发布", metric_value: demo.forecast?.[3]?.ncr, metric_name: "90天", note: "Demo 行程结果", version: "snapshot", feature_count: 4, drift_level: "低" },
      ],
      voyages: (demo.voyage_series || []).map((v, i) => ({
        voyage_id: `航次 ${i + 1}`,
        forecast_ncr_by_pax_7d: v.ncr_7d,
        forecast_ncr_by_pax_30d: v.ncr_30d,
        forecast_ncr_by_pax_60d: v.ncr_60d,
        forecast_ncr_by_pax_90d: v.ncr_90d,
        forecast_cabin_sold_7d: Math.round((demo.kpis.sold_cabins || 0) * 0.99),
        forecast_cabin_sold_30d: Math.round((demo.kpis.sold_cabins || 0) * 0.9),
        forecast_cabin_sold_60d: Math.round((demo.kpis.sold_cabins || 0) * 0.78),
        forecast_cabin_sold_90d: Math.round((demo.kpis.sold_cabins || 0) * 0.6),
        vessel_inv_occupancy_pct: v.occupancy,
      })),
      validation: [],
    },
    forecastChart: demo.forecast_chart || null,
    ncr: demo.ncr || { windows: demo.windows, leads: demo.kpis.leads, risk: demo.kpis.ncr },
    sec: demo.security || {
      events: (demo.events || []).slice(0, 5).map((event) => ({
        ...event,
        event_beta_signed: event.event_beta_signed ?? event.beta,
        event_impact_ncr_ek: event.event_impact_ncr_ek ?? event.ncr_impact,
        event_impact_occupancy_pt: event.event_impact_occupancy_pt ?? 0,
        event_confidence: event.event_confidence ?? event.confidence,
      })),
      audit: [],
      cabin_occupancy: demo.kpis.occupancy,
      sold_cabins: demo.kpis.sold_cabins,
      available_cabins: demo.kpis.available_cabins,
      event_page: { shown: Math.min(5, (demo.events || []).length), page: 1, pages: 1, total: (demo.events || []).length },
    },
    tables: {
      tables: (demo.objects || []).map((o) => ({ name: o.key.split("/").pop(), rows: o.size, s3_key: o.key })),
    },
  };
}

export async function loadConsole() {
  try {
    const health = await api.health();
    return { health, tower: null, live: true };
  } catch {
    const demo = await snapshot();
    return { ...fromSnapshot(demo), health: { ok: true }, live: false };
  }
}

export async function loadConsoleRest() {
  const [viking, agent, tables, demo] = await Promise.allSettled([
    api.vikingid(), api.agent(), api.tables(), api.demo(),
  ]);
  return {
    viking: viking.status === "fulfilled" ? viking.value : null,
    agent: agent.status === "fulfilled" ? agent.value : null,
    tables: tables.status === "fulfilled" ? tables.value : null,
    demo: demo.status === "fulfilled" ? demo.value : null,
  };
}

export const api = {
  health: () => req("/api/health"),
  tower: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.voyagePage) params.set("voyage_page", filters.voyagePage);
    if (filters.focusPage) params.set("focus_page", filters.focusPage);
    const query = params.toString();
    return req(`/api/console/tower${query ? `?${query}` : ""}`);
  },
  customer: (id) => req(`/api/console/customer/${encodeURIComponent(id)}`),
  models: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.page) params.set("page", filters.page);
    if (filters.window) params.set("window", filters.window);
    if (filters.fit) params.set("fit", "1");
    const query = params.toString();
    return req(`/api/console/ml/models${query ? `?${query}` : ""}`, { timeout: filters.fit ? 180000 : 120000 });
  },
  retention: () => req("/api/console/ml/retention", { timeout: 180000 }),
  whatif: (body) => req("/api/console/whatif", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  ask: (q) => req(`/api/console/genie/ask?q=${encodeURIComponent(q)}`),
  feedback: (body) => req("/api/console/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  explain: (name, windowDays) => {
    const params = new URLSearchParams();
    if (windowDays) params.set("window", windowDays);
    const query = params.toString();
    return req(`/api/console/ml/explain/${encodeURIComponent(name)}${query ? `?${query}` : ""}`);
  },
  forecastRoutes: (q = "") => req(`/api/console/ml/routes${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  forecastChart: (routes = []) => {
    const params = new URLSearchParams();
    if (routes.length) params.set("routes", routes.join(","));
    const query = params.toString();
    return req(`/api/console/ml/forecast${query ? `?${query}` : ""}`);
  },
  forecastExplain: (kind, routes = []) => {
    const params = new URLSearchParams();
    params.set("kind", kind);
    if (routes.length) params.set("routes", routes.join(","));
    return req(`/api/console/ml/forecast-explain?${params.toString()}`);
  },
  voyage: (id) => req(`/api/console/voyage/${encodeURIComponent(id)}`),
  rewrite: (body) => req("/api/console/rewrite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  vikingid: () => req("/api/console/vikingid"),
  crm: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.stage) params.set("stage", filters.stage);
    if (filters.category) params.set("category", filters.category);
    if (filters.sort) params.set("sort", filters.sort);
    if (filters.refresh) params.set("refresh", "1");
    if (filters.page) params.set("page", filters.page);
    if (filters.size) params.set("size", filters.size);
    const query = params.toString();
    return req(`/api/console/crm${query ? `?${query}` : ""}`, { timeout: 600000 });
  },
  crmCohort: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters === true || filters.refresh) params.set("refresh", "1");
    if (filters && typeof filters === "object") {
      if (filters.q) params.set("q", filters.q);
      if (filters.stage) params.set("stage", filters.stage);
      if (filters.category) params.set("category", filters.category);
      if (filters.from) params.set("from", filters.from);
      if (filters.to) params.set("to", filters.to);
    }
    const query = params.toString();
    return req(`/api/console/crm/cohort${query ? `?${query}` : ""}`, { timeout: 600000 });
  },
  agent: () => req("/api/console/agent"),
  leadTree: () => req("/api/console/lead-tree"),
  leadTreeLeads: (filters = {}) => {
    const params = new URLSearchParams();
    params.set("node", filters.node || "root");
    params.set("page", String(filters.page || 1));
    params.set("size", String(filters.size || 10));
    return req(`/api/console/lead-tree/leads?${params.toString()}`);
  },
  ncr: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.stage) params.set("stage", filters.stage);
    if (filters.category) params.set("category", filters.category);
    const query = params.toString();
    return req(`/api/console/ncr${query ? `?${query}` : ""}`);
  },
  security: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.page) params.set("page", filters.page);
    if (filters.size) params.set("size", filters.size);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    const query = params.toString();
    return req(`/api/console/security${query ? `?${query}` : ""}`);
  },
  tables: () => req("/api/console/tables"),
  demo: (refresh = false) => req(`/api/console/demo${refresh ? "?refresh=1" : ""}`),
};

export function pct(n) {
  return `${Math.round((Number(n) || 0) * 100)}%`;
}
