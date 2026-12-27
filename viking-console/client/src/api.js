async function req(path, options) {
  const res = await fetch(path, options);
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.json();
}

export const api = {
  health: () => req("/api/health"),
  tower: () => req("/api/console/tower"),
  customer: (id) => req(`/api/console/customer/${encodeURIComponent(id)}`),
  models: () => req("/api/console/ml/models"),
  whatif: (body) => req("/api/console/whatif", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  ask: (q) => req(`/api/console/genie/ask?q=${encodeURIComponent(q)}`),
  feedback: (body) => req("/api/console/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  vikingid: () => req("/api/console/vikingid"),
  crm: (q = "") => req(`/api/console/crm${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  agent: () => req("/api/console/agent"),
  ncr: () => req("/api/console/ncr"),
  security: () => req("/api/console/security"),
  tables: () => req("/api/console/tables"),
  demo: (refresh = false) => req(`/api/console/demo${refresh ? "?refresh=1" : ""}`),
};

export function pct(n) {
  return `${Math.round((Number(n) || 0) * 100)}%`;
}
