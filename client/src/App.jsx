import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, loadConsole, loadConsoleRest, pct } from "./api.js";

const NAMES = {
  tower: "经营总览",
  VikingID: "VikingID 身份中心",
  crm: "用户画像模型",
  agent: "坐席任务台",
  leadtree: "New-Leads决策树",
  ml: "预测监控",
  ml2: "预测验证",
  ml3: "销量仿真",
  data: "数据需求清单",
  ncr: "NCR 结果",
  sec: "安全管控",
  chat: "问数",
};

const NAV = [
  ["工作台", [["VikingID", "VikingID 身份中心"], ["crm", "用户画像模型"], ["data", "数据需求清单"], ["agent", "坐席任务台"], ["leadtree", "New-Leads决策树"]]],
  ["经营与治理", [["tower", "经营总览"], ["ml", "预测监控"], ["ml2", "预测验证"], ["ml3", "销量仿真"], ["sec", "安全管控"], ["ncr", "NCR 结果"], ["chat", "问数"]]],
];

function NavIcon({ id }) {
  const common = { viewBox: "0 0 24 24", "aria-hidden": "true", strokeLinecap: "round", strokeLinejoin: "round" };
  if (id === "VikingID") {
    return (
      <svg {...common}>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M19 8v6M16 11h6" />
      </svg>
    );
  }
  if (id === "crm") {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M3 9h18M9 9v11" />
      </svg>
    );
  }
  if (id === "data") {
    return (
      <svg {...common}>
        <ellipse cx="12" cy="6" rx="8" ry="3" />
        <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6" />
        <path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
      </svg>
    );
  }
  if (id === "agent") {
    return (
      <svg {...common}>
        <rect x="6" y="4" width="12" height="17" rx="2" />
        <path d="M9 4.5h6V7H9z" />
        <path d="M9 11h6M9 15h6" />
      </svg>
    );
  }
  if (id === "leadtree") {
    return (
      <svg {...common}>
        <circle cx="12" cy="5" r="2.2" />
        <circle cx="6" cy="18" r="2.2" />
        <circle cx="18" cy="18" r="2.2" />
        <path d="M12 7.2v3.3M12 10.5H6.8A1.8 1.8 0 0 0 5 12.3V15.8M12 10.5h5.2A1.8 1.8 0 0 1 19 12.3V15.8" />
      </svg>
    );
  }
  if (id === "ml2") {
    return (
      <svg {...common}>
        <path d="M4 7h16M4 12h16M4 17h16" />
        <circle cx="9" cy="7" r="1.6" />
        <circle cx="15" cy="12" r="1.6" />
        <circle cx="11" cy="17" r="1.6" />
      </svg>
    );
  }
  if (id === "ml3") {
    return (
      <svg {...common}>
        <path d="M6 20V10M12 20V4M18 20v-7" />
      </svg>
    );
  }
  if (id === "sec") {
    return (
      <svg {...common}>
        <path d="M12 3 5 6v6c0 4.5 3 7.4 7 9 4-1.6 7-4.5 7-9V6l-7-3z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (id === "chat") {
    return (
      <svg {...common}>
        <path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 16.5 9.2 11l3.3 3.2L20 7" />
    </svg>
  );
}

function LoadingMark() {
  return (
    <div className="load-mask" role="status" aria-live="polite" aria-label="Loading">
      <div className="load-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="46" className="load-track" />
          <circle cx="60" cy="60" r="46" className="load-arc" />
        </svg>
        <span>Loading</span>
      </div>
    </div>
  );
}

function num(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return n ?? "—";
  return v.toLocaleString("zh-CN");
}

function day(value) {
  const text = String(value || "").slice(0, 10);
  return !text || text === "null" || text === "None" ? "—" : text;
}

function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return Math.round(v).toLocaleString("zh-CN");
}

function mixRgb(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function cohortRgb(rate) {
  if (rate == null || !Number.isFinite(Number(rate))) return null;
  const raw = Math.max(0, Math.min(1, Number(rate)));
  // Color follows conversion, green at the high end and red at the low end.
  // 25% and above is green, 5% is the pale critical band, and values under 5% lean red.
  const red = [184, 58, 46];
  const pale = [214, 196, 150];
  const green = [34, 128, 72];
  if (raw <= 0.05) return mixRgb(red, pale, raw / 0.05);
  if (raw >= 0.25) return green;
  return mixRgb(pale, green, (raw - 0.05) / 0.2);
}

function cohortTone(rate) {
  const rgb = cohortRgb(rate);
  return rgb ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})` : null;
}

function cohortInk(rate) {
  const rgb = cohortRgb(rate);
  if (!rgb) return undefined;
  const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return lum > 0.55 ? "#1F3552" : "#fff";
}

function cohortPct(value) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return Math.round(Number(value) * 100);
}

function cohortHasConversion(cohort) {
  const cell = cohort?.groups?.[0]?.rates?.[0];
  return Boolean(cohort?.groups?.length && cell && (cell.rate == null || cell.conversion != null));
}

function CohortCell({ cell }) {
  const ref = useRef(null);
  const stayPct = cohortPct(cell.rate);
  const convPct = cohortPct(cell.conversion);
  const text = stayPct == null || convPct == null ? null : `${convPct}%/${stayPct}%`;
  const bg = cohortTone(cell.conversion);
  const title = cell.sample
    ? `样本 ${cell.sample}（创建已满该月，未满该月不计入分母） · 成交比例 ${convPct ?? "—"}% · 存续率 ${stayPct ?? "—"}%`
    : "未满该月龄，不计入分母";

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || text == null) return undefined;
    const fit = () => {
      let size = 12;
      el.style.fontSize = `${size}px`;
      while (size > 8 && el.scrollWidth > el.clientWidth + 0.5) {
        size -= 0.5;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [text]);

  return (
    <div
      ref={ref}
      className={`cohort-cell${text == null ? " empty" : ""}`}
      style={bg ? { background: bg, color: cohortInk(cell.conversion) } : undefined}
      title={title}
    >
      {text == null ? "—" : text}
    </div>
  );
}

function CohortHeatmap({ cohort }) {
  const groups = cohort?.groups || [];
  if (!groups.length) {
    return <div className="note">本地 _ML 业务库不可用，或尚未算出分组。Cohort 与聚类置信度不展示估算值。</div>;
  }
  return (
    <div className="cohort-wrap">
      <table className="cohort-table">
        <thead>
          <tr>
            <th className="grp">分组</th>
            {(cohort.months || []).map((month) => <th key={month}>{month}</th>)}
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.category_id}>
              <td className="grp"><span className="num" style={{ fontFamily: "Consolas", color: "#B8860B", marginRight: 6 }}>{group.category_id}</span>{group.name}</td>
              {(group.rates || []).map((cell) => (
                <td key={`${group.category_id}-${cell.month}`}>
                  <CohortCell cell={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cohort-legend"><span>高</span><i /><span>低</span><span>格子为转化率/存续率。颜色按转化率：25% 及以上为绿，5% 临界为淡绿红，低于 5% 偏红。第一个百分数是成交人数比例（IsConverted），第二个是平均存续率（tenure_mNN）。未满 N 个月的线索不计入该列分母。</span></div>
    </div>
  );
}

function formatChartValue(value, unit, precise = false) {
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (unit === "%") {
    const pctValue = n * (n <= 1 ? 100 : 1);
    return precise ? `${pctValue.toFixed(1)}%` : `${Math.round(pctValue)}%`;
  }
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString("zh-CN");
  return n.toFixed(n >= 10 ? 0 : 1);
}

function LineChart({ labels, series, unit = "", pointLabels = false, axisTitle = "", tall = false, history = false, wide = false, fitAxis = false, precise = false }) {
  const roomy = history || wide;
  const width = history ? 1200 : wide ? 608 : 420;
  const height = history ? 380 : wide ? 402 : tall ? 268 : 210;
  const pad = { l: roomy ? 62 : 46, r: roomy ? 28 : 18, t: roomy ? 42 : tall ? 46 : 22, b: axisTitle ? 42 : roomy ? 38 : 32 };
  const values = series.flatMap((s) => s.values.map((v) => (v == null || v === "" ? null : Number(v))).filter((v) => Number.isFinite(v)));
  const dataMax = values.length ? Math.max(...values) : 0.01;
  const dataMin = values.length ? Math.min(...values) : 0;
  const fit = (fitAxis || history) && values.length > 0;
  const max = fit ? dataMax * 1.1 : Math.max(dataMax, 0.01);
  const min = fit ? Math.max(0, dataMin * 0.9) : Math.min(dataMin, 0);
  const span = max - min || 1;
  const axisFont = roomy ? 12 : 9;
  const pointFont = roomy ? 12 : 9;
  const x = (i) => pad.l + (i * (width - pad.l - pad.r)) / Math.max(labels.length - 1, 1);
  const y = (v) => pad.t + (1 - ((Number(v) || 0) - min) / span) * (height - pad.t - pad.b);
  const axisY = height - pad.b;
  const showLabels = pointLabels || series.length === 1;
  const stacked = showLabels && series.length > 1;
  return (
    <svg className={`chart-svg${history ? " chart-svg-history" : wide ? " chart-svg-wide" : tall ? " chart-svg-tall" : ""}`} viewBox={`0 0 ${width} ${height}`} data-ymin={min} data-ymax={max}>
      {[0, 0.5, 1].map((t) => {
        const value = max - t * span;
        const yy = pad.t + t * (height - pad.t - pad.b);
        return (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={yy} y2={yy} stroke="#E6EDF3" />
            <text x={pad.l - 6} y={yy + 4} textAnchor="end" fontSize={axisFont} fill="#8A97A5">{formatChartValue(value, unit, precise)}</text>
          </g>
        );
      })}
      <line x1={pad.l} x2={pad.l} y1={pad.t} y2={axisY} stroke="#C5D0DA" strokeWidth="1.2" />
      <line x1={pad.l} x2={width - pad.r} y1={axisY} y2={axisY} stroke="#8A97A5" strokeWidth="1.4" />
      {series.map((s) => (
        <g key={s.name}>
          <polyline
            fill="none"
            stroke={s.color}
            strokeWidth="2.2"
            points={s.values.map((v, i) => (v == null || v === "" ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(" ")}
          />
          {s.values.map((v, i) => (
            v == null || v === "" ? null : (
            <g key={`${s.name}-${i}`}>
              <circle cx={x(i)} cy={y(v)} r="3" fill={s.color} />
              {!showLabels && series.length <= 3 && series.length > 1 && <text x={x(i)} y={y(v) - 7 - (series.indexOf(s) * (roomy ? 13 : 9))} textAnchor="middle" fontSize={pointFont} fontWeight="700" fill={s.color}>{formatChartValue(v, unit, precise)}</text>}
              {!showLabels && series.length > 3 && i === s.values.length - 1 && <text x={x(i) - 4} y={y(v) - 8} textAnchor="end" fontSize={roomy ? 12 : 8} fontWeight="700" fill={s.color}>{formatChartValue(v, unit, precise)}</text>}
            </g>
            )
          ))}
        </g>
      ))}
      {showLabels && labels.map((_, i) => {
        const items = series.filter((s) => s.values[i] != null && s.values[i] !== "").map((s) => ({
          name: s.name,
          color: s.color,
          text: formatChartValue(s.values[i], unit, precise),
          py: y(s.values[i]),
        })).sort((a, b) => a.py - b.py);
        if (!items.length) return null;
        if (!stacked) {
          return items.map((item) => (
            <text key={`${item.name}-${i}`} x={x(i)} y={item.py - 8} textAnchor="middle" fontSize={pointFont} fontWeight="700" fill={item.color}>{item.text}</text>
          ));
        }
        const placed = [];
        let cursor = items[0].py - 8;
        for (const item of items) {
          const ly = Math.min(item.py - 8, cursor);
          placed.push({ ...item, ly });
          cursor = ly - (roomy ? 13 : 9);
        }
        return placed.map((item) => (
          <text key={`${item.name}-${i}`} x={x(i)} y={item.ly} textAnchor="middle" fontSize={roomy ? 12 : 8} fontWeight="700" fill={item.color}>{item.text}</text>
        ));
      })}
      {labels.map((lab, i) => (
        <g key={lab}>
          <line x1={x(i)} x2={x(i)} y1={axisY} y2={axisY + 4} stroke="#8A97A5" strokeWidth="1.2" />
          <text x={x(i)} y={axisY + 18} textAnchor="middle" fontSize={roomy ? 12 : 10} fill="#5C6B7A">{lab}</text>
        </g>
      ))}
      {axisTitle && <text x={(pad.l + width - pad.r) / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="#7A8897">{axisTitle}</text>}
    </svg>
  );
}

const ROUTE_COLORS = ["#2E4C70", "#B8860B", "#2E7D5B", "#C0392B", "#6C5B7B", "#1F7A8C", "#D4762C", "#3D5A80", "#8A5A44", "#4F6F52"];
const MAX_FORECAST_ROUTES = 10;

function chartSeries(chart, fallbackName, fallbackColor) {
  const rows = chart?.series?.length ? chart.series : [{ name: fallbackName, values: chart?.values || [] }];
  return rows.map((row, index) => ({
    name: row.name,
    color: ROUTE_COLORS[index] || fallbackColor,
    values: row.values || [],
  }));
}

function RouteMultiSelect({ selected, onChange, live }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [hint, setHint] = useState("");
  const boxRef = useRef(null);

  useEffect(() => {
    if (!live) return undefined;
    let cancelled = false;
    setSearching(true);
    const handle = setTimeout(() => {
      api.forecastRoutes(query).then((data) => {
        if (!cancelled) setOptions(data.routes || []);
      }).catch(() => {
        if (!cancelled) setOptions([]);
      }).finally(() => {
        if (!cancelled) setSearching(false);
      });
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query, live]);

  useEffect(() => {
    function onDoc(event) {
      if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function toggle(routeName) {
    if (selected.includes(routeName)) {
      onChange(selected.filter((name) => name !== routeName));
      setHint("");
      return;
    }
    if (selected.length >= MAX_FORECAST_ROUTES) {
      setHint("最多选择 10 条航线");
      return;
    }
    onChange([...selected, routeName]);
    setHint("");
  }

  return (
    <div className="chart-scope route-picker" ref={boxRef}>
      <label htmlFor="chart-route-search">航线</label>
      <div className="route-picker-box">
        <div className="route-chips">
          {!selected.length && <span className="route-default">全部平均</span>}
          {selected.map((name) => (
            <button type="button" className="route-chip" key={name} onClick={() => toggle(name)}>{name} ×</button>
          ))}
        </div>
        <input
          id="chart-route-search"
          value={query}
          placeholder="搜索航线，最多 10 条"
          onFocus={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOptions([]); setOpen(true); }}
        />
        {open && (
          <div className="route-menu">
            <button type="button" className={`route-option${!selected.length ? " on" : ""}`} onClick={() => { onChange([]); setHint(""); setOpen(false); }}>全部平均</button>
            {options.map((row) => (
              <button
                type="button"
                key={row.route_name}
                className={`route-option${selected.includes(row.route_name) ? " on" : ""}`}
                onClick={() => toggle(row.route_name)}
              >
                <span>{row.route_name}</span>
                <small>{row.voyage_count} 个航次</small>
              </button>
            ))}
            {searching && <div className="route-empty">正在搜索航线</div>}
            {!searching && !options.length && <div className="route-empty">没有匹配的航线</div>}
          </div>
        )}
        <div className="route-meta">{selected.length ? `已选 ${selected.length} / ${MAX_FORECAST_ROUTES}` : "未选航线时显示全部航线平均"}{hint ? ` · ${hint}` : ""}</div>
      </div>
    </div>
  );
}

const NCR_MONTH_SERIES = [
  { key: "current", name: "当前月", color: "#2E7D5B" },
  { key: "previous", name: "上月", color: "#2E4C70" },
  { key: "prior", name: "上上月", color: "#B8860B" },
  { key: "year_ago", name: "去年该月", color: "#C0392B" },
];

function ncrRateText(rate) {
  return rate == null ? "—" : pct(rate);
}

function ncrMomMark(delta) {
  if (delta == null || !Number.isFinite(Number(delta))) return null;
  const points = Math.round(Number(delta) * 1000) / 10;
  const sign = points > 0 ? "+" : "";
  return { text: `（${sign}${points.toFixed(1)}%）`, cls: points > 0 ? "up" : points < 0 ? "down" : "" };
}

function ncrMonthSeries(rows, months) {
  return NCR_MONTH_SERIES.map((item) => ({
    name: months?.[item.key] ? `${item.name} ${months[item.key]}` : item.name,
    color: item.color,
    values: (rows || []).map((row) => row?.[item.key]?.rate ?? null),
  }));
}

function ChartLegend({ series, unit = "", precise = false }) {
  return (
    <div className="chart-legend">
      {series.map((s) => (
        <span key={s.name}>
          <i style={{ background: s.color }}></i>
          {s.name}
          <b>{s.values.map((v) => formatChartValue(v, unit, precise)).join(" / ")}</b>
        </span>
      ))}
    </div>
  );
}

function coefText(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  return n.toFixed(6);
}

function coefCompare(row) {
  if (!row || row.previous == null) return "尚无上次系数";
  const delta = Number(row.delta);
  const sign = delta > 0 ? "+" : "";
  return `上次 ${coefText(row.previous)} → 本次 ${coefText(row.value)} · ${row.changed ? `已更新 ${sign}${coefText(delta)}` : "未变化"}`;
}

function EquationBlock({ title, fit }) {
  if (!fit) return <div className="note">{title}方程暂时不可用。</div>;
  return (
    <div className="eq-block">
      <div className="eq-title">{title} · 样本 {num(fit.sample)} 人 · 转化 {num(fit.converted)} 人</div>
      <div className="eq-line">{fit.equation}</div>
      <div className="eq-coef">口径：{fit.definition} · 因变量 {fit.outcome}</div>
      {fit.overlap_note ? <div className="note" style={{ marginTop: 8 }}>{fit.overlap_note}</div> : null}
      <div className="eq-coef">截距 {coefText(fit.intercept?.value)} · {coefCompare(fit.intercept)}</div>
      {(fit.coefficients || []).map((coef) => (
        <div className="eq-coef" key={coef.name}>
          <b>{coef.name}</b> {coefText(coef.value)} · {coefCompare(coef)}
          {coef.name !== "Status=Qualified" && Math.abs(Number(coef.value)) < 0.01 ? " · 接近 0，不是独立转化驱动" : ""}
          {coef.vif != null ? ` · VIF ${Number(coef.vif).toFixed(3)}` : ""}
          {(coef.collinear_with || []).length ? <span className="eq-warn"> · 共线：{(coef.collinear_with || []).map((item) => `${item.name} r=${Number(item.r).toFixed(3)}`).join("，")}</span> : null}
          {coef.vif_high && !(coef.collinear_with || []).length ? <span className="eq-warn"> · VIF 偏高</span> : null}
        </div>
      ))}
      <div className="note" style={{ marginTop: 8 }}>{fit.comparison_note} {fit.multicollinearity_note}</div>
    </div>
  );
}

function PageMeta({ shown, page = 1, pages = 1, total, unit = "条" }) {
  return (
    <div className="page-meta">
      本页显示 <b>{num(shown)}</b> {unit} · 第 <b>{page}</b> / <b>{pages}</b> 页 · 总共 <b>{num(total)}</b> {unit}
    </div>
  );
}

function Pager({ shown, page = 1, pages = 1, total, unit = "条", onPage }) {
  return (
    <div className="pager">
      <span>显示 <b>{num(shown)}</b> {unit} · 第 <b>{page}</b> / <b>{pages}</b> 页 · 总共 <b>{num(total)}</b> {unit}</span>
      <span className="btns">
        <button className="btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
        <button className="btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>下一页</button>
      </span>
    </div>
  );
}

function treeRate(node) {
  if (!node) return "—";
  const leads = Number(node.leads) || 0;
  const converted = Number(node.converted) || 0;
  const pctText = (leads ? (converted / leads) * 100 : 0).toFixed(1);
  return `${num(converted)}/${num(leads)}（${pctText}%）`;
}

function findTreeNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const rate of node.rates || []) {
    if (rate.id === id) return rate;
  }
  for (const child of node.children || []) {
    const found = findTreeNode(child, id);
    if (found) return found;
  }
  return null;
}

function LeadTreeNode({ node, selectedId, onSelect }) {
  if (!node) return null;
  const selected = selectedId === node.id;
  return (
    <div className={`lt-node${selected ? " on" : ""}`} data-node={node.id}>
      <button type="button" className="lt-hit" onClick={() => onSelect(node.id)}>
        {node.subtitle ? <div className="lt-kicker">{node.subtitle}</div> : null}
        <div className="lt-title">{node.title}</div>
        <div className="lt-rate">{treeRate(node)}</div>
      </button>
      {(node.rates || []).length ? (
        <div className="lt-rates">
          {node.rates.map((rate) => (
            <button
              type="button"
              key={rate.id}
              className={`lt-chip${selectedId === rate.id ? " on" : ""}`}
              data-node={rate.id}
              onClick={() => onSelect(rate.id)}
            >
              <span>{rate.title}</span>
              <b>{treeRate(rate)}</b>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function LeadTreeBranch({ node, selectedId, onSelect }) {
  if (!node) return null;
  const kids = node.children || [];
  const leafKids = kids.length > 0 && kids.every((child) => !(child.children || []).length && !(child.rates || []).length);
  const rowClass = node.id === "root" ? "lt-forest" : leafKids ? "lt-row wrap" : "lt-row split";
  const splitLabel = node.id === "root" ? "客群" : node.split || "";
  return (
    <div className={`lt-branch${node.id === "root" ? " root" : ""}`}>
      <LeadTreeNode node={node} selectedId={selectedId} onSelect={onSelect} />
      {kids.length ? (
        <div className={`lt-children${leafKids ? " leaves" : ""}`}>
          <div className="lt-down" aria-hidden="true" />
          {splitLabel ? <div className="lt-diamond">{splitLabel}</div> : null}
          {splitLabel ? <div className="lt-down" aria-hidden="true" /> : null}
          {node.child_title ? <div className="lt-split">{node.child_title}</div> : null}
          <div className={rowClass}>
            {kids.map((child) => (
              <LeadTreeBranch key={child.id} node={child} selectedId={selectedId} onSelect={onSelect} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function slicePage(rows, page, size) {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const safe = Math.min(Math.max(1, page), pages);
  const start = (safe - 1) * size;
  return { rows: rows.slice(start, start + size), page: safe, pages, total, shown: Math.min(size, Math.max(0, total - start)) };
}

function Bars({ rows, labelKey, valueKey, format }) {
  const max = Math.max(...rows.map((r) => Number(r[valueKey]) || 0), 1);
  return rows.map((r) => (
    <div className="barrow" key={r[labelKey]}>
      <div className="bl">{r[labelKey]}</div>
      <div className="bt"><div className="bf" style={{ width: `${Math.max(4, ((Number(r[valueKey]) || 0) / max) * 100)}%` }}></div></div>
      <div className="bv">{format ? format(r[valueKey]) : num(r[valueKey])}</div>
    </div>
  ));
}

function Kpi({ lab, val, unit, chg, warn }) {
  return (
    <div className="card kpi">
      <div className="lab">{lab}</div>
      <div className="val">{typeof val === "number" ? num(val) : val}<span> {unit}</span></div>
      <div className={`chg${warn ? " warn" : ""}`}>{chg}</div>
    </div>
  );
}

function ExplainChart({ detail }) {
  const bars = detail?.bars || [];
  const width = 820;
  const height = 64 + bars.length * 32 + 46;
  const x = 196;
  const bw = 400;
  const maxVal = Math.max(...bars.map((b) => Math.abs(Number(b.value) || 0)), 0.01);
  return (
    <svg viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill="#FBFCFE" />
      <text x="18" y="26" fontSize="12.5" fontWeight="700" fill="#1F3552">{detail.chart_title || detail.title}</text>
      <text x="18" y="45" fontSize="10.5" fill="#8A97A5">{detail.chart_sub || ""}</text>
      {bars.map((bar, i) => {
        const y = 66 + i * 32;
        const w = Math.max(2, (Math.abs(Number(bar.value) || 0) / maxVal) * bw);
        const fill = Number(bar.value) < 0 ? "#B4472F" : "#2E4C70";
        return (
          <g key={`${bar.label}-${i}`}>
            <text x="18" y={y + 14} fontSize="11" fill="#44546A">{bar.label}</text>
            <rect x={x} y={y + 2} width={w} height="16" rx="2" fill={fill} />
            <text x={x + w + 8} y={y + 15} fontSize="10.5" fontWeight="700" fill="#22344C">{bar.text}</text>
          </g>
        );
      })}
      <line x1="18" y1={64 + bars.length * 32 + 10} x2={width - 18} y2={64 + bars.length * 32 + 10} stroke="#DCE3EB" />
      <text x="18" y={64 + bars.length * 32 + 32} fontSize="12" fill="#1F3552">{detail.foot || ""}</text>
    </svg>
  );
}

function ReviewActions({ vote, onVote, onRewrite, busy, msg }) {
  return (
    <div className="review-actions">
      <div className="review-thumbs">
        <button type="button" className={`thumb${vote === "up" ? " on" : ""}`} onClick={() => onVote("up")} aria-label="点赞">👍</button>
        <button type="button" className={`thumb${vote === "down" ? " on" : ""}`} onClick={() => onVote("down")} aria-label="点踩">👎</button>
      </div>
      {vote && <button type="button" className="btn primary" style={{ width: "100%" }} disabled={busy} onClick={onRewrite}>{busy ? "回写中…" : "回写"}</button>}
      {msg && <div className="note" style={{ marginTop: 10 }}>{msg}</div>}
    </div>
  );
}

const WEBIQ_FEATURES = [
  { k: "route_diversion", n: "航线改道 / 港口关闭", b: -18.6, c: -9.4, p: "p<0.01", conf: 0.92, decay: 21, cat: "交通变动" },
  { k: "water_level", n: "水位上涨 / 通航净空受限", b: -14.2, c: -6.8, p: "p<0.01", conf: 0.88, decay: 14, cat: "交通变动" },
  { k: "political", n: "政治 / 签证限制", b: -11.4, c: -5.2, p: "p<0.01", conf: 0.81, decay: 30, cat: "地缘冲突" },
  { k: "weather", n: "极端天气 / 风暴窗口", b: -7.8, c: -3.1, p: "p<0.01", conf: 0.86, decay: 7, cat: "公共事件" },
  { k: "resupply", n: "紧急补给停靠", b: -5.3, c: -1.9, p: "p<0.05", conf: 0.83, decay: 7, cat: "交通变动" },
  { k: "promo_response", n: "WebIQ 触发早鸟促销", b: 5.2, c: 2.9, p: "p<0.05", conf: 0.77, decay: 14, cat: "营销活动" },
  { k: "fx_shift", n: "有利汇率变动", b: 6.9, c: 2.4, p: "p<0.01", conf: 0.85, decay: 30, cat: "公共事件" },
  { k: "demand_surge", n: "目的地需求激增", b: 8.4, c: 3.7, p: "p<0.01", conf: 0.8, decay: 21, cat: "公共事件" },
  { k: "port_reopen", n: "港口复航 / 泊位恢复", b: 7.1, c: 3.2, p: "p<0.01", conf: 0.84, decay: 14, cat: "交通变动" },
  { k: "shore_partner", n: "岸上游览合作扩容", b: 4.6, c: 1.8, p: "p<0.05", conf: 0.76, decay: 21, cat: "营销活动" },
];

const WEBIQ_EVENTS = [
  { k: "route_diversion", sev: "高", cls: "b-red", src: "WebIQ · 河道管理局公告", t: "帕绍泊位因应急河道施工关闭；01/12 多瑙河改挂替代港口", sail: "01/12 多瑙河", date: "2027-01-12", act: "重算 30 天 / 7 天预测；向运营发布调整后泊位窗口；暂缓 90 天舱位分配。" },
  { k: "demand_surge", sev: "正向", cls: "b-green", src: "WebIQ · 目的地委员会", t: "目的地旅游推广使邮轮咨询量 +22%", sail: "05/20 波罗的海", date: "2027-05-20", act: "提高早鸟舱位建议；任何调价动作前先监测转化。" },
  { k: "water_level", sev: "高", cls: "b-red", src: "WebIQ · 水文数据", t: "科隆段莱茵河水位上涨 +1.6 米；桥梁净空限制上层甲板通行", sail: "04/10 莱茵河", date: "2027-04-10", act: "运行净空约束情景；复核上层甲板舱位库存；不自动调价。" },
  { k: "fx_shift", sev: "正向", cls: "b-green", src: "WebIQ · 外汇监测", t: "欧元相对主要客源货币走弱；船上消费预期改善", sail: "全部示例航次", date: "2026-12-28", act: "调整收入预测中的附加消费假设；最低限价保持不变。" },
  { k: "political", sev: "高", cls: "b-red", src: "WebIQ · 旅行警示", t: "主要客源国申根签证审理延迟；登船 no-show 风险上升", sail: "S5–S6 共 3 个航次", date: "2027-01-18", act: "在 NCR 名单中标记护照 / no-show 风险；触发主动证件核查。" },
  { k: "port_reopen", sev: "正向", cls: "b-green", src: "WebIQ · 港口运营", t: "帕绍替代泊位确认复航；01/12 多瑙河挂靠窗口恢复", sail: "01/12 多瑙河", date: "2027-01-16", act: "恢复该航次舱位分配复核；重算 30 天 / 7 天预测，不自动调价。" },
  { k: "weather", sev: "高", cls: "b-red", src: "WebIQ · 海事气象", t: "北海风暴窗口预报；12/25 北欧峡湾挂靠有取消风险", sail: "12/25 北欧", date: "2026-12-25", act: "重算挂靠风险；准备客人沟通模板与补偿准备金。" },
  { k: "promo_response", sev: "正向", cls: "b-green", src: "WebIQ · 活动监测", t: "WebIQ 触发早鸟套餐抵消改道行程的取消", sail: "01/12 多瑙河", date: "2027-01-12", act: "记录增量响应供归因复核；无对照组不得宣称增量效果。" },
  { k: "resupply", sev: "中", cls: "b-gold", src: "WebIQ · 港口运营", t: "供应商召回后临时在林茨补给停靠；增加泊位费并压缩行程", sail: "01/12 多瑙河", date: "2027-01-12", act: "将补给成本计入净贡献复核；更新岸上游览库存。" },
  { k: "shore_partner", sev: "正向", cls: "b-green", src: "WebIQ · 目的地合作", t: "波罗的海新增两家岸上游览合作方；可售游览库存上升", sail: "05/20 波罗的海", date: "2027-05-08", act: "把新增游览写入推荐清单；先观察预订转化，再决定是否加推。" },
];

function inDateRange(date, from, to) {
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function signedEuro(value) {
  return `${value < 0 ? "−" : "+"}€${Math.abs(value).toFixed(1)}k`;
}

function signedPt(value) {
  return `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(1)}pt`;
}

function WebiqStatic({ from = "", to = "" }) {
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState(null);
  const matched = WEBIQ_EVENTS.filter((event) => inDateRange(event.date, from, to));
  const pageSize = 5;
  const pages = matched.length > pageSize ? 2 : 1;
  const safePage = Math.min(page, pages - 1);
  const visible = matched.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const features = visible.map((event) => WEBIQ_FEATURES.find((item) => item.k === event.k)).filter(Boolean);
  const feature = WEBIQ_FEATURES.find((item) => item.k === picked);
  const news = WEBIQ_EVENTS.find((item) => item.k === picked);
  const sumB = features.reduce((sum, item) => sum + (item.b || 0), 0);
  const sumC = features.reduce((sum, item) => sum + (item.c || 0), 0);
  useEffect(() => {
    setPage(0);
    setPicked(null);
  }, [from, to]);
  return (
    <div className="card mb16">
      <div className="card-h">
        <div className="card-t">外部因素回归 · 对 NCR 与船仓使用率的有符号影响<small>WebIQ 待实现 · 静态示例 · 根据历史事件回归做因果分析</small></div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span className="tiny">静态示例 · 非实时 API · 第 {safePage + 1} / {pages} 页 · {matched.length} 条</span>
          <button className="btn gold" onClick={() => { setPage((safePage + 1) % pages); setPicked(null); }}>WebIQ 获取邮轮外部新闻</button>
        </div>
      </div>
      <div className="card-b">
        <div className="note" style={{ marginBottom: 12 }}>这是 WebIQ 待实现的静态版本。系数来自历史事件回归的因果分析示例，用来说明外部因素对单航次 NCR 和船仓使用率的有符号影响。当前没有接入实时 WebIQ。</div>
        <div className="grid g23 sec-split">
          <div className="sec-coef webiq-coef">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 10 }}>
              <span className="sec-coef-h" style={{ marginBottom: 0 }}>标准化系数 β · NCR（€k）/ 船仓使用率（pt）</span>
              <span className="tiny">n = 10,000 示例航次 · adj. R² 0.68 · VIF &lt; 3</span>
            </div>
            <div className="ext-list">
            {features.length === 0 && <div className="note">所选日期内没有外部事件。</div>}
            {features.map((item) => {
              const width = Math.min(48, Math.abs(item.b) * 2.2);
              return (
                <div className={`ext-row live${picked === item.k ? " sel" : ""}`} key={item.k} onClick={() => setPicked(item.k)}>
                  <div className="ext-name" title={`${item.n} · ${item.cat} · 置信度 ${item.conf} · 半衰期 ${item.decay} 天`}>{item.n}</div>
                  <div className="ext-track"><div className="ext-zero"></div><div className="ext-bar" style={{ left: item.b < 0 ? `${50 - width}%` : "50%", width: `${width}%`, background: item.b < 0 ? "#B4472F" : "#2E7D5B" }}></div></div>
                  <div className={`ext-val ${item.b < 0 ? "ext-neg" : "ext-pos"}`}>{signedEuro(item.b)} NCR / {signedPt(item.c)} 使用率</div>
                </div>
              );
            })}
            </div>
            <div className="note" style={{ marginTop: 10 }}>符号约定：β = 在控制季节性、票价与预订节奏不变时，外部因素触发后单航次 NCR（€k）与船仓使用率（pt）的变化。红色 = 负向拖累，绿色 = 正向拉动。挂起 / 尾款未付行已排除；系数仅用于复核与重预测，不触发自动调价。</div>
          </div>
          <div className="sec-feed">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="sec-coef-h" style={{ marginBottom: 0 }}>WebIQ 外部新闻流</span>
              <span className="tiny">静态 · 第 {safePage + 1} / {pages} 页 · T+1 06:30</span>
            </div>
            {visible.map((event) => {
              const item = WEBIQ_FEATURES.find((row) => row.k === event.k);
              return (
                <div className={`wq-item${picked === event.k ? " sel" : ""}`} key={`${safePage}-${event.k}`} onClick={() => setPicked(event.k)}>
                  <div className="wq-top"><span className={`badge ${event.cls}`}>{event.sev}</span><span className="wq-title">{event.t}</span></div>
                  <div className="wq-meta">{event.date} · {event.src} · {event.sail}</div>
                  <div className={`wq-beta ${item.b < 0 ? "ext-neg" : "ext-pos"}`}>β = {signedEuro(item.b)} NCR / {signedPt(item.c)} 使用率 · {item.p}</div>
                  <div style={{ marginTop: 4, fontSize: 9.5 }}><span className="conf-pill">{item.cat}</span><span className="conf-pill">置信度 {item.conf.toFixed(2)}</span><span className="decay-pill">半衰期 {item.decay} 天</span></div>
                </div>
              );
            })}
            <div className="note" style={{ marginTop: 8 }}>
              {feature
                ? <><b>映射特征：{feature.n}</b> · β = <span className={feature.b < 0 ? "ext-neg" : "ext-pos"}>{signedEuro(feature.b)} NCR / {signedPt(feature.c)} 使用率</span> ({feature.p}).{news ? <><br /><b>新闻信号：</b>{news.t} ({news.sail}).<br /><b>建议动作：</b>{news.act}</> : null}<br /><b>事件权重：</b>类别 {feature.cat} · 置信度 {feature.conf.toFixed(2)} · 时间衰减半衰期 {feature.decay} 天。<br /><b>边界：</b>WebIQ 待实现。历史事件回归只用于因果分析示例，不自动调价。</>
                : <>已加载静态第 {safePage + 1} / {pages} 页 · 综合 β = {signedEuro(sumB)} NCR / {signedPt(sumC)} 使用率。点击任意新闻或系数行查看单特征拆解与建议动作。综合影响仅为示意，无实时 API，仅用于监控。</>}
            </div>
            <div className="pager" style={{ padding: "10px 0 0", borderTop: 0 }}>
              <span>显示 <b>{visible.length}</b> 条 · 第 <b>{safePage + 1}</b> / <b>{pages}</b> 页 · 总共 <b>{matched.length}</b> 条</span>
              <span className="btns">
                <button className="btn" type="button" disabled={safePage <= 0} onClick={() => { setPage(safePage - 1); setPicked(null); }}>上一页</button>
                <button className="btn" type="button" disabled={safePage >= pages - 1} onClick={() => { setPage(safePage + 1); setPicked(null); }}>下一页</button>
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState(location.hash.slice(1) || "tower");
  const [health, setHealth] = useState(null);
  const [tower, setTower] = useState(null);
  const [viking, setViking] = useState(null);
  const [crm, setCrm] = useState(null);
  const [agent, setAgent] = useState(null);
  const [leadTree, setLeadTree] = useState(null);
  const [leadRows, setLeadRows] = useState(null);
  const [leadNode, setLeadNode] = useState("root");
  const [leadPage, setLeadPage] = useState(1);
  const [models, setModels] = useState(null);
  const [retention, setRetention] = useState(null);
  const [ncr, setNcr] = useState(null);
  const [sec, setSec] = useState(null);
  const [tables, setTables] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [voyage, setVoyage] = useState(null);
  const [chartRoutes, setChartRoutes] = useState([]);
  const [forecastChart, setForecastChart] = useState(null);
  const [explain, setExplain] = useState(null);
  const [explainBusy, setExplainBusy] = useState(false);
  const [vote, setVote] = useState("");
  const [rewriteBusy, setRewriteBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [q, setQ] = useState("");
  const [chat, setChat] = useState([{ role: "a", text: "你好，可以问渠道转化、客户分层、NCR 风险或跟进优先级。数字来自 S3 十四张表入库后的业务库。" }]);
  const [wi, setWi] = useState({ horizon_days: 90, web_spend_k: 120, wecom_spend_k: 90, phone_spend_k: 60, buy_spend_k: 40, discount_pct: 8, early_bird_pct: 35 });
  const [wiOut, setWiOut] = useState(null);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [cohortFrom, setCohortFrom] = useState("");
  const [cohortTo, setCohortTo] = useState("");
  const [ncrStage, setNcrStage] = useState("");
  const [ncrCategory, setNcrCategory] = useState("");
  const [crmSort, setCrmSort] = useState("");
  const [crmBusy, setCrmBusy] = useState(false);
  const [idFilter, setIdFilter] = useState("全部");
  const [demo, setDemo] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [live, setLive] = useState(false);
  const crmReadyRef = useRef(false);
  const ncrReadyRef = useRef(false);
  const restStartedRef = useRef(false);
  const [voyagePage, setVoyagePage] = useState(1);
  const [focusPage, setFocusPage] = useState(1);
  const [crmPage, setCrmPage] = useState(1);
  const [modelPage, setModelPage] = useState(1);
  const [featurePage, setFeaturePage] = useState(1);
  const [scoreWindow, setScoreWindow] = useState(30);
  const [eventPage, setEventPage] = useState(1);
  const [secFrom, setSecFrom] = useState("");
  const [secTo, setSecTo] = useState("");
  const [agentPage, setAgentPage] = useState(1);
  const [vikingPage, setVikingPage] = useState(1);
  const [dataPage, setDataPage] = useState(1);
  const [horizon, setHorizon] = useState(90);
  const [pickedEvent, setPickedEvent] = useState(null);
  const [pending, setPending] = useState(0);

  function track(promise) {
    setPending((count) => count + 1);
    return Promise.resolve(promise).finally(() => setPending((count) => Math.max(0, count - 1)));
  }

  useEffect(() => {
    track(loadConsole()
      .then((data) => {
        setHealth(data.health); if (data.tower) setTower(data.tower); setLive(data.live);
        if (!data.live) {
          setViking(data.viking); setCrm(data.crm); setAgent(data.agent); setModels(data.models); setNcr(data.ncr); setSec(data.sec); setTables(data.tables); setDemo(data.demo);
          if (data.forecastChart) setForecastChart(data.forecastChart);
          return;
        }
        const startRest = () => {
          if (restStartedRef.current) return;
          restStartedRef.current = true;
          loadConsoleRest()
            .then((rest) => {
              if (rest.viking) setViking(rest.viking);
              if (rest.agent) setAgent(rest.agent);
              if (rest.tables) setTables(rest.tables);
              if (rest.demo) setDemo(rest.demo);
            })
            .catch(() => {});
        };
        const startHash = location.hash.slice(1) || "tower";
        if (startHash === "crm") {
          const waitForCrm = () => {
            if (crmReadyRef.current) startRest();
            else setTimeout(waitForCrm, 40);
          };
          waitForCrm();
        } else if (startHash !== "ncr") {
          startRest();
        }
      })
      .catch((err) => setError(err.message || "load failed")));
  }, []);

  async function refreshDemo() {
    setDemoBusy(true);
    try {
      if (live) setDemo(await track(api.demo(true)));
      else setDemo(await track(fetch(`${import.meta.env.BASE_URL}demo-snapshot.json`).then((r) => r.json())));
    } finally {
      setDemoBusy(false);
    }
  }

  useEffect(() => {
    if (!live) {
      const spend = wi.web_spend_k + wi.wecom_spend_k + wi.phone_spend_k + wi.buy_spend_k;
      const base = Number(demo?.forecast?.[1]?.ncr || 0) / 10;
      const revenue = Math.round(base * (1 + spend / 800) * (1 - wi.discount_pct / 200));
      setWiOut({
        revenue_ek: revenue,
        cabin_gap: Math.round(Number(demo?.kpis.available_cabins || 0) / 100),
        roi: spend ? (revenue / spend).toFixed(2) : "0",
        lift_pct: Math.round((spend / 800) * 10),
        recommendation: "快照仿真：投入增加会抬高预测营收，折扣会压低回报。",
      });
      return;
    }
    api.whatif({ ...wi, horizon_days: horizon }).then(setWiOut).catch(() => {});
  }, [wi, live, demo, horizon]);

  useEffect(() => {
    setCrmPage(1);
  }, [search, stageFilter, categoryFilter, crmSort]);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (view !== "crm") return;
      if (!live && (location.hash.slice(1) || "tower") !== "crm") return;
      setCrmBusy(true);
      api.crm({ q: search, stage: stageFilter, category: categoryFilter, sort: crmSort, page: crmPage, size: 20 })
        .then((data) => {
          setCrm((prev) => ({
            ...data,
            cohort: cohortHasConversion(data.cohort) ? data.cohort : prev?.cohort,
          }));
          if (!cohortHasConversion(data.cohort) && !search && !stageFilter && !categoryFilter && !cohortFrom && !cohortTo) {
            api.crmCohort().then((cohortData) => {
              setCrm((prev) => (prev ? {
                ...prev,
                cohort: cohortData.cohort,
                confidence: cohortData.confidence ?? prev.confidence,
                confidence_pct: cohortData.confidence_pct ?? prev.confidence_pct,
                confidence_definition: cohortData.confidence_definition ?? prev.confidence_definition,
                reached_target: cohortData.reached_target ?? prev.reached_target,
                group_count: cohortData.group_count ?? prev.group_count,
              } : prev));
            }).catch(() => {});
          }
        })
        .catch(() => {})
        .finally(() => {
          crmReadyRef.current = true;
          setCrmBusy(false);
        });
    }, 0);
    return () => clearTimeout(handle);
  }, [search, stageFilter, categoryFilter, crmSort, crmPage, live, view]);

  useEffect(() => {
    if (!live || view !== "crm") return undefined;
    const handle = setTimeout(() => {
      api.crmCohort({ q: search, stage: stageFilter, category: categoryFilter, from: cohortFrom, to: cohortTo })
        .then((cohortData) => {
          setCrm((prev) => (prev ? { ...prev, cohort: cohortData.cohort } : prev));
        })
        .catch(() => {});
    }, search ? 280 : 0);
    return () => clearTimeout(handle);
  }, [search, stageFilter, categoryFilter, cohortFrom, cohortTo, live, view]);



  useEffect(() => {
    if (!live || view === "ncr" || view === "crm" || restStartedRef.current) return;
    restStartedRef.current = true;
    loadConsoleRest()
      .then((rest) => {
        if (rest.viking) setViking(rest.viking);
        if (rest.agent) setAgent(rest.agent);
        if (rest.tables) setTables(rest.tables);
        if (rest.demo) setDemo(rest.demo);
      })
      .catch(() => {});
  }, [live, view]);

  useEffect(() => {
    if (!live) return;
    if (view === "crm" || view === "ncr") return;
    const request = api.tower({ voyagePage, focusPage }).then((data) => setTower((prev) => ({ ...data, history: data.history || prev?.history }))).catch(() => {});
    if (view === "tower" || !tower) track(request);
  }, [voyagePage, focusPage, live, view]);

  useEffect(() => {
    if (!live) return;
    if (view !== "ml" && view !== "ml2") return;
    const request = api.models({ page: modelPage, window: scoreWindow, fit: view === "ml2" }).then(setModels).catch(() => {});
    if (models) track(request);
  }, [modelPage, live, view, scoreWindow]);

  useEffect(() => {
    if (!live || view !== "ml2") return;
    const request = api.retention().then(setRetention).catch(() => setRetention({ unavailable: true }));
    if (retention) track(request);
  }, [live, view]);

  useEffect(() => {
    if (!live || view !== "ml") return undefined;
    let cancelled = false;
    const handle = setTimeout(() => {
      const request = api.forecastChart(chartRoutes).then((data) => {
        if (!cancelled) setForecastChart(data);
      }).catch(() => {});
      if (forecastChart) track(request);
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [chartRoutes, live, view]);

  useEffect(() => {
    if (!live || view !== "ncr") return;
    let cancelled = false;
    const request = api.ncr({ stage: ncrStage, category: ncrCategory }).then((data) => {
      if (!cancelled) setNcr(data);
    }).catch(() => {}).finally(() => {
      ncrReadyRef.current = true;
    });
    if (ncr) track(request);
    return () => {
      cancelled = true;
    };
  }, [ncrStage, ncrCategory, live, view]);

  useEffect(() => {
    if (!live || view !== "leadtree") return undefined;
    let cancelled = false;
    const request = api.leadTree().then((data) => {
      if (!cancelled) setLeadTree(data);
    }).catch(() => {});
    if (leadTree) track(request);
    else track(request);
    return () => {
      cancelled = true;
    };
  }, [live, view]);

  useEffect(() => {
    if (!live || view !== "leadtree") return undefined;
    let cancelled = false;
    const request = api.leadTreeLeads({ node: leadNode, page: leadPage, size: 10 }).then((data) => {
      if (!cancelled) setLeadRows(data);
    }).catch(() => {
      if (!cancelled) setLeadRows({ rows: [], total: 0, page: 1, pages: 1, shown: 0 });
    });
    track(request);
    return () => {
      cancelled = true;
    };
  }, [live, view, leadNode, leadPage]);

  useEffect(() => {
    if (!live || view !== "sec") return;
    let cancelled = false;
    setPickedEvent(null);
    const request = api.security({ page: eventPage, size: 5, from: secFrom, to: secTo }).then((data) => {
      if (!cancelled) setSec(data);
    }).catch(() => {});
    if (sec) track(request);
    return () => {
      cancelled = true;
    };
  }, [eventPage, secFrom, secTo, live, view]);

  useEffect(() => {
    function onKey(e) {
      if (e.key !== "Escape") return;
      setExplain(null);
      setCustomer(null);
      setVoyage(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function refreshCrm() {
    setCrmBusy(true);
    try {
      const data = await api.crm({ q: search, stage: stageFilter, category: categoryFilter, sort: crmSort, page: crmPage, size: 20, refresh: true });
      setCrm({ ...data, cohort: cohortHasConversion(data.cohort) ? data.cohort : null });
      const cohortData = await api.crmCohort({ q: search, stage: stageFilter, category: categoryFilter, from: cohortFrom, to: cohortTo, refresh: true });
      setCrm((prev) => (prev ? { ...prev, cohort: cohortData.cohort } : prev));
    } finally {
      setCrmBusy(false);
    }
  }

  function downloadCrm() {
    const lines = [["VikingID", "电话", "邮件", "地址", "分类", "阶段", "状态", "警示"].join(",")].concat(
      (crm?.rows || []).map((r) => [r.viking_id, r.phone_mask, r.email_mask, r.address, r.category, r.stage_pred, r.status_text, r.alert_text].map((v) => `"${String(v || "").replaceAll('"', '""')}"`).join(",")),
    );
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "profile-list.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  function go(v) {
    setView(v);
    history.replaceState(null, "", `#${v}`);
  }

  async function openCustomer(id) {
    if (!id) return;
    setFeedbackMsg("");
    setVote("");
    setVoyage(null);
    setCustomer(await track(api.customer(id)));
  }

  async function openVoyage(id) {
    if (!id || !live) return;
    setFeedbackMsg("");
    setVote("");
    setCustomer(null);
    setVoyage(await track(api.voyage(id)));
  }

  async function openForecastExplain(kind) {
    setExplainBusy(true);
    try {
      if (live) setExplain(await track(api.forecastExplain(kind, chartRoutes)));
      else setExplain({ title: "MASE 解释", sub: "快照模式没有明细", bars: [], points: ["当前使用快照，MASE 需要本地业务库。"], chart_title: "MASE", chart_sub: "", foot: "" });
    } catch (err) {
      setExplain({ title: "MASE 解释", sub: "读取失败", bars: [], points: [err.message || "解释读取失败"], chart_title: "MASE", chart_sub: "", foot: "" });
    } finally {
      setExplainBusy(false);
    }
  }

  async function openExplain(name) {
    if (!name) return;
    setExplainBusy(true);
    try {
      if (live) setExplain(await track(api.explain(name, scoreWindow)));
      else setExplain({ title: `${name} · 解释`, sub: "快照模式没有明细", bars: [], points: ["当前使用快照，解释需要本地业务库。"], chart_title: name, chart_sub: "", foot: "" });
    } catch (err) {
      setExplain({ title: `${name} · 解释`, sub: "读取失败", bars: [], points: [err.message || "解释读取失败"], chart_title: name, chart_sub: "", foot: "" });
    } finally {
      setExplainBusy(false);
    }
  }

  async function rewriteReview(targetType, targetId) {
    if (!vote || !targetId) return;
    setRewriteBusy(true);
    try {
      const result = await track(api.rewrite({ target_type: targetType, target_id: targetId, verdict: vote }));
      if (targetType === "voyage") {
        const detail = result.detail || await track(api.voyage(targetId));
        setVoyage(detail);
        if (live) track(api.forecastChart(chartRoutes).then(setForecastChart).catch(() => {}));
        setModels((prev) => prev ? {
          ...prev,
          voyages: (prev.voyages || []).map((row) => row.voyage_id === targetId ? {
            ...row,
            forecast_ncr_by_pax_7d: detail.forecast_ncr_by_pax_7d,
            forecast_ncr_by_pax_30d: detail.forecast_ncr_by_pax_30d,
            forecast_ncr_by_pax_60d: detail.forecast_ncr_by_pax_60d,
            forecast_ncr_by_pax_90d: detail.forecast_ncr_by_pax_90d,
            forecast_cabin_sold_7d: detail.forecast_cabin_sold_7d,
            forecast_cabin_sold_30d: detail.forecast_cabin_sold_30d,
            forecast_cabin_sold_60d: detail.forecast_cabin_sold_60d,
            forecast_cabin_sold_90d: detail.forecast_cabin_sold_90d,
            vessel_inv_occupancy_pct: detail.vessel_inv_occupancy_pct,
            corrected: true,
          } : row),
        } : prev);
        const before = Number(result.before?.forecast_ncr_by_pax_7d || 0);
        const after = Number(result.after?.forecast_ncr_by_pax_7d || 0);
        setFeedbackMsg(vote === "down"
          ? `已回写。7 天每客收入从 ${Math.round(before).toLocaleString("zh-CN")} 纠错为 ${Math.round(after).toLocaleString("zh-CN")}。`
          : "已回写。这次点赞确认当前预测，数值保持不变。");
      } else {
        setCustomer((prev) => prev ? {
          ...prev,
          ml_propensity_prob: result.after?.ml_propensity_prob ?? prev.ml_propensity_prob,
          ml_go_nogo: result.after?.ml_go_nogo ?? prev.ml_go_nogo,
          corrected: true,
        } : prev);
        const before = Math.round((Number(result.before?.ml_propensity_prob) || 0) * 100);
        const after = Math.round((Number(result.after?.ml_propensity_prob) || 0) * 100);
        setFeedbackMsg(vote === "down"
          ? `已回写。转化概率从 ${before}% 纠错为 ${after}%，跟进建议改为 ${result.after?.ml_go_nogo || "HOLD"}。`
          : "已回写。这次点赞确认当前评分，数值保持不变。");
        track(api.customer(targetId).then(setCustomer).catch(() => {}));
      }
      setVote("");
    } catch (err) {
      setFeedbackMsg(err.message || "回写失败");
    } finally {
      setRewriteBusy(false);
    }
  }

  async function ask(text) {
    const question = (text || q).trim();
    if (!question) return;
    setChat((c) => [...c, { role: "u", text: question }]);
    const ans = live
      ? await track(api.ask(question))
      : { answer: `Demo 快照：线索 ${demo?.kpis.leads ?? "—"}，高意向 ${demo?.kpis.high ?? "—"}，90 天转化 ${pct(demo?.windows?.[3]?.rate)}。` };
    setChat((c) => [...c, { role: "a", text: ans.answer }]);
    setQ("");
  }

  const crmRows = useMemo(() => crm?.rows || [], [crm]);
  const vikingRows = useMemo(() => (viking?.rows || []).filter((r) => idFilter === "全部" || r.merge_status === idFilter), [viking, idFilter]);
  const vikingSlice = slicePage(vikingRows, vikingPage, 8);
  const agentSlice = slicePage(agent?.rows || [], agentPage, 8);
  const dataRows = useMemo(() => [...(demo?.objects || []).map((o) => ({ name: o.key, rows: o.size, s3_key: o.last_modified, kind: "demo" })), ...(tables?.tables || [])], [demo, tables]);
  const dataSlice = slicePage(dataRows, dataPage, 12);

  if (error) return <div className="err">无法连接业务库 API：{error}</div>;
  if (!live && !tower) return <LoadingMark />;
  const viewLoading = live && (
    (view === "tower" && !tower)
    || (view === "VikingID" && !viking)
    || (view === "agent" && !agent)
    || (view === "leadtree" && (!leadTree || !leadRows))
    || ((view === "ml" || view === "ml2") && !models)
    || (view === "ml2" && !retention)
    || (view === "ncr" && !ncr)
    || (view === "sec" && !sec)
    || (view === "data" && !tables)
  );

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <div className="brand-mark"><div className="brand-ico"><img src="https://www.vikingcruises.cn/favicon.ico" alt="Viking Cruises" /></div><div><div className="brand-name">Call Center+</div><div className="brand-sub">维京数据平台</div></div></div>
        </div>
        <div className="nav">
          {NAV.map(([cap, items]) => (
            <div key={cap}>
              <div className="nav-cap" style={{ marginTop: cap === "工作台" ? 0 : 14 }}>{cap}</div>
              {items.map(([id, label]) => (
                <div key={id} className={`nav-item${view === id ? " on" : ""}`} onClick={() => go(id)}>
                  <NavIcon id={id} />
                  <span className="nav-label">{label}</span>
                  {id === "crm" ? <span className="tag">8 页</span> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="side-foot"><span className="dot"></span>SYS · ONLINE<br />数据刷新 <b>T+1 06:30</b><br />S3 · viking-dbx-s3</div>
      </aside>
      <div className="main">
        <div className="top">
          <div className="crumb">Viking 数据平台&nbsp; /&nbsp; <b>{NAMES[view]}</b></div>
          <div className="top-right">
            <span className="pill"><span className="dot"></span>{live ? (demo ? "已读取 S3 Demo 结果" : "已连接 S3 十四张表") : "Demo 汇总快照"}</span>
            <button className="btn" onClick={refreshDemo} disabled={demoBusy}>{demoBusy ? "正在重读 Demo" : "重读 Demo"}</button>
            <div className="search"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索线索编号 / 城市" /></div>
            <div className="avatar">CC</div>
          </div>
        </div>
        <div className="content">
          {view === "tower" && tower && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">Control Tower · 经营总览</div><div className="page-sub">全链路漏斗、渠道转化与今日运营重点 · 数据截至 T+1 06:30{demo ? ` · ${demo.source}` : ""}</div></div>
                <div className="head-actions"><button className="btn" onClick={() => go("agent")}>进入坐席任务台</button></div></div>
              <PageMeta shown={4} page={1} pages={1} total={4} unit="项指标" />
              <div className="card mb16 meet-band"><div className="card-b"><div><b>定位与边界：</b>输出分析结果、业务建议、用户画像与数据洞察，不直接执行外呼或营销动作。</div><button className="btn primary" onClick={() => go("ml3")}>销量仿真 →</button></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="今日待跟进" val={demo?.kpis.leads ?? tower.kpis.follow} unit="人" chg="Demo/Dim_Lead_ML" />
                <Kpi lab="高意向线索" val={demo?.kpis.high ?? tower.kpis.high} unit="人" chg="分类 6 · 转化概率 ≥ 75%" />
                <Kpi lab="NCR 风险名单" val={demo?.kpis.ncr ?? tower.kpis.ncr} unit="人" chg="需今日复核" warn />
                <Kpi lab="接通 / 意向转化" val={pct(demo?.kpis.connect_rate ?? tower.kpis.connectRate)} unit="" chg="Demo 通话结果" />
              </div>
              {(tower.history?.conversion?.series?.length || demo) && (
                <div className="grid g2 mb16">
                  <div className="card"><div className="card-h"><div className="card-t">7 / 30 / 60 / 90 天转化<small>{tower.history ? `线索创建日切片 · 最新 ${tower.history.latest_data_date}` : "Demo/Dim_Lead_ML"}</small></div></div>
                    <div className="card-b">
                      {tower.history?.conversion?.series?.length ? (
                        <>
                          <ChartLegend unit="%" precise series={tower.history.conversion.series.map((row) => ({ name: `${row.label} · ${row.as_of}`, color: row.color, values: row.values }))} />
                          <LineChart unit="%" precise tall pointLabels axisTitle="展望窗口" labels={(tower.history.windows || [7, 30, 60, 90]).map((window) => `${window}天`)} series={tower.history.conversion.series.map((row) => ({ name: row.label, color: row.color, values: row.values }))} />
                          <div className="chart-stat">截至日 {tower.history.conversion.series.map((row) => `${row.label} ${row.as_of}`).join(" · ")} · 30 天前线 90 天平均 <b>{formatChartValue(tower.history.conversion.series.find((row) => row.days_ago === 30)?.values?.[3], "%", true)}</b></div>
                          <div className="tiny">{tower.history.conversion.note}</div>
                        </>
                      ) : (
                        <>
                          <ChartLegend unit="%" series={[{ name: "平均转化概率", color: "#2E4C70", values: demo.windows.map((w) => w.rate) }]} />
                          <LineChart unit="%" labels={demo.windows.map((w) => `${w.window}天`)} series={[{ name: "转化", color: "#2E4C70", values: demo.windows.map((w) => w.rate) }]} />
                          <div className="chart-stat">90 天平均 <b>{pct(demo.windows[3]?.rate)}</b> · 样本 <b>{num(demo.kpis.leads)}</b> 人</div>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="card"><div className="card-h"><div className="card-t">航次收入预测<small>{tower.history ? `行程创建日切片 · 人民币 · 最新 ${tower.history.latest_data_date}` : "Demo 行程结果表 · 人民币"}</small></div></div>
                    <div className="card-b">
                      {tower.history?.revenue?.series?.length ? (
                        <>
                          <ChartLegend series={tower.history.revenue.series.map((row) => ({ name: `${row.label} · ${row.as_of}`, color: row.color, values: row.values }))} />
                          <LineChart tall pointLabels axisTitle="展望窗口" labels={(tower.history.windows || [7, 30, 60, 90]).map((window) => `${window}天`)} series={tower.history.revenue.series.map((row) => ({ name: row.label, color: row.color, values: row.values }))} />
                          <div className="chart-stat">截至日 {tower.history.revenue.series.map((row) => `${row.label} ${row.as_of}`).join(" · ")} · 人民币每客预测</div>
                          <div className="tiny">{tower.history.revenue.note}</div>
                        </>
                      ) : (
                        <>
                          <ChartLegend series={[{ name: "每客预测收入（人民币）", color: "#B8860B", values: demo.forecast.map((w) => w.ncr) }]} />
                          <LineChart labels={demo.forecast.map((w) => `${w.window}天`)} series={[{ name: "收入", color: "#B8860B", values: demo.forecast.map((w) => w.ncr) }]} />
                          <div className="chart-stat">舱位使用率 <b>{pct(demo.kpis.occupancy)}</b> · 待售 <b>{num(demo.kpis.available_cabins)}</b></div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div className="grid g23 mb16">
                <div className="card"><div className="card-h"><div className="card-t">Customer Journey 漏斗<small>7 阶段 · 人数来自 Demo 结果表</small></div><span className="tiny">共 {(demo?.stages || tower.stages).length} 个阶段</span></div>
                  <div className="card-b">
                    {(demo?.stages || tower.stages).map((s) => (
                      <div className="funnel-row" key={s.stage}><div className="funnel-lab"><b>{s.stage}</b>{{ S1: "获客", S2: "互动", S3: "资格", S4: "报价", S5: "预订", S6: "履约", S7: "挽回" }[s.stage] || ""}</div><div className="funnel-track"><div className="funnel-fill" style={{ width: `${Math.max(8, (s.count / Math.max(demo?.kpis.leads || tower.kpis.follow, 1)) * 100)}%` }}></div></div><div className="funnel-val"><b>{num(s.count)}</b></div></div>
                    ))}
                    <div className="foot-note">阶段人数按 Demo/Dim_Lead_ML.stage_pred 统计，合计 {num(demo?.kpis.leads ?? tower.kpis.follow)} 人。</div>
                  </div>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">渠道转化对比<small>同线索量级下的质量差异</small></div><span className="tiny">显示 {(demo?.channels || tower.channels).length} 个渠道</span></div>
                  <div className="card-b">
                    {(demo?.channels || tower.channels).map((c) => (
                      <div className="barrow" key={c.channel}><div className="bl">{c.channel}</div><div className="bt"><div className="bf" style={{ width: `${Math.max(6, (c.rate || 0) * 100)}%` }}></div></div><div className="bv">{pct(c.rate)}</div></div>
                    ))}
                    <div className="note" style={{ marginTop: 16 }}>渠道转化率来自 Demo 结果表。数字用于复核，不自动调整投放。</div>
                  </div>
                </div>
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">航次库存与缺口</div></div>
                <table><thead><tr><th>航次</th><th>日期</th><th>航线</th><th>已订舱位</th><th>剩余舱位</th><th>待售缺口</th><th>建议价</th></tr></thead>
                  <tbody>{tower.voyages.map((v) => (
                    <tr key={`${v.voyage_id}-${v.sailing_date}`}><td className="mono">{v.voyage_id || "—"}</td><td>{day(v.sailing_date)}</td><td>{v.route_name || "—"}</td><td>{num(v.vessel_inv_sold_cabin)}</td><td>{num(v.vessel_inv_available_cabin)}</td><td>{num(v.vessel_inv_capacity_gap_cabin)}</td><td>{money(v.suggested_price_eur)}</td></tr>
                  ))}</tbody></table>
                <Pager shown={tower.voyage_page?.shown ?? tower.voyages.length} page={tower.voyage_page?.page ?? 1} pages={tower.voyage_page?.pages ?? 1} total={tower.voyage_page?.total ?? tower.voyages.length} onPage={setVoyagePage} />
              </div>
              <div className="card"><div className="card-h"><div className="card-t">今日重点 · 按警示打，不按平均数打<small>来自用户画像结果</small></div><button className="btn" onClick={() => go("agent")}>查看全部 →</button></div>
                <table><thead><tr><th>VikingID</th><th>分类</th><th>阶段</th><th>状态</th><th>警示</th><th>建议动作</th></tr></thead>
                  <tbody>{tower.focus.map((r) => (
                    <tr key={r.customer_id} onClick={() => openCustomer(r.customer_id)}><td className="mono"><b>{r.viking_id || r.customer_id}</b></td><td><span className="badge b-gold">{r.category || r.segment_tag}</span></td><td><span className="stage">{r.stage_pred}</span></td><td>{r.status_text}</td><td className="warncell">{r.alert_text || r.city}</td><td>{r.action_text || "跟进"}</td></tr>
                  ))}</tbody></table>
                <Pager shown={tower.focus_page?.shown ?? tower.focus.length} page={tower.focus_page?.page ?? 1} pages={tower.focus_page?.pages ?? 1} total={tower.focus_page?.total ?? tower.focus.length} unit="人" onPage={setFocusPage} />
              </div>
            </section>
          )}

          {view === "VikingID" && viking && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">VikingID 身份中心 · 归并规则</div><div className="page-sub">先合成一个人，再写三类标签。护照优先关联最早账号，多手机号临时归并，补齐证件后拆分。</div></div></div>
              <PageMeta shown={vikingSlice.shown} page={vikingSlice.page} pages={vikingSlice.pages} total={vikingSlice.total} unit="行" />
              <div className="grid g4 mb16">
                <Kpi lab="来源键总数" val={viking.total} unit="个" chg="身份键合计" />
                <Kpi lab="线索编号" val={viking.merged} unit="个" chg="已进入归并" />
                <Kpi lab="待补身份" val={viking.hold} unit="行" chg="缺少手机、微信和档案号" warn />
                <Kpi lab="行程 VikingID" val={viking.vikingIds} unit="个" chg="旅程表" />
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">客户标识规则对照表</div></div>
                <table><thead><tr><th>规则类型</th><th>触发条件</th><th>处理逻辑</th></tr></thead><tbody>
                  <tr><td><span className="badge b-green">跨账号客户合并</span></td><td>通过护照号识别为同一客户</td><td>历史出行记录关联到最早的账号，避免首航日早于账号创建时间。</td></tr>
                  <tr><td><span className="badge b-gold">多手机号临时归并</span></td><td>没有护照或身份证，只留有多个手机号</td><td>多个手机号暂时归到同一个 VikingID 下。</td></tr>
                  <tr><td><span className="badge b-blue">独立身份拆分</span></td><td>后续提供护照或身份证</td><td>拆成独立完整身份，并重建历史旅程。</td></tr>
                </tbody></table>
              </div>
              <div className="grid g23">
                <div className="card"><div className="card-h"><div className="card-t">后台名单 · 一行一个来源键</div>
                  <div className="chips" style={{ margin: 0 }}>{["全部", "已合并", "挂起"].map((name) => <span key={name} className={`chip${idFilter === name ? " on" : ""}`} onClick={() => setIdFilter(name)}>{name}</span>)}</div>
                </div>
                  <table><thead><tr><th>来源</th><th>原值</th><th>VikingID</th><th>冲突</th><th>清洗</th><th>三类标签</th><th>阶段</th></tr></thead>
                    <tbody>{vikingSlice.rows.map((r, i) => (
                      <tr key={`${r.viking_id}-${r.source_type}-${i}`} onClick={() => openCustomer(r.viking_id)}><td>{r.source_type}</td><td className="mono">{r.source_mask}</td><td className="mono"><b>{r.viking_id}</b></td><td>{r.conflict_text}</td><td>{r.clean_action}</td><td><span className="badge b-gold">{r.tag_class}</span></td><td>{r.stage}</td></tr>
                    ))}</tbody></table>
                  <Pager shown={vikingSlice.shown} page={vikingSlice.page} pages={vikingSlice.pages} total={vikingSlice.total} unit="行" onPage={setVikingPage} />
                </div>
                <div className="card"><div className="card-h"><div className="card-t">三类标签写在行上</div></div><div className="card-b">
                  <div style={{ marginBottom: 13 }}><div className="badge b-gold">营销 Lead</div><div style={{ fontSize: 11.5, marginTop: 6 }}>还在获客到报价，或沉默，或取消后要挽回。</div></div>
                  <div style={{ marginBottom: 13 }}><div className="badge b-blue">个人 / 身份</div><div style={{ fontSize: 11.5, marginTop: 6 }}>已经能对上历史客人，不新建档。</div></div>
                  <div style={{ marginBottom: 13 }}><div className="badge b-navy">运营部</div><div style={{ fontSize: 11.5, marginTop: 6 }}>已订、在付、在走。取消和履约也在这一类。</div></div>
                </div></div>
              </div>
            </section>
          )}

          {view === "crm" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">用户画像模型 · 动态分群</div><div className="page-sub">{crm?.group_count || (crm?.categories || []).length || 8} 个聚类分组 · 目标置信度 99% · 上限 15 组 · 内容读取 S3 Demo · {crm?.source || "s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv"}{crmBusy ? " · 正在读取" : ""}</div></div>
                <div className="head-actions"><button className="btn" onClick={downloadCrm}>下载今日名单</button><button className="btn" onClick={refreshCrm}>重算聚类</button><button className="btn primary" onClick={() => setCrmSort("alert")}>按警示排序</button></div></div>
              <PageMeta shown={crm?.shown ?? crmRows.length} page={crm?.page ?? 1} pages={crm?.pages ?? 1} total={crm?.total ?? crmRows.length} unit="人" />
              {!live && <div className="note" style={{ marginBottom: 12 }}>公开页面使用 Demo 汇总快照。客户明细留在本地业务库，不随 GitHub Pages 发布。</div>}
              <div className="grid g4 mb16">
                <Kpi lab="聚类置信度" val={crm?.confidence_pct ?? "—"} unit={crm?.confidence_pct == null ? "" : "%"} chg={crm?.reached_target ? "达到 99% 目标" : "按实测值显示"} />
                <Kpi lab="分组数" val={crm?.group_count ?? (crm?.categories || []).length ?? "—"} unit="组" chg="上限 15" />
                <Kpi lab="建模线索" val={crm?.total ?? "—"} unit="人" chg="当前筛选名单" />
                <Kpi lab="数据来源" val={crm?.source_label || (crm?.live_ml ? "S3 Demo" : "快照")} unit="" chg={crm?.source || "s3://viking-dbx-s3/Demo/Dim_Lead_ML.csv"} />
              </div>
              {crm?.confidence_definition && <div className="note" style={{ marginBottom: 12 }}>{crm.confidence_definition}</div>}
              <div className="card mb16"><div className="card-b" style={{ padding: "12px 16px" }}>
                <div className="chips">
                  <span className={`chip${!stageFilter ? " on" : ""}`} onClick={() => setStageFilter("")}>全部阶段</span>
                  {[["S1", "获客"], ["S2", "互动"], ["S3", "资格"], ["S4", "报价"], ["S5", "预订"], ["S6", "履约"], ["S7", "挽回"]].map(([id, label]) => (
                    <span key={id} className={`chip${stageFilter === id ? " on" : ""}`} onClick={() => setStageFilter(id)}>{id} {label}</span>
                  ))}
                </div>
                <div className="chips" style={{ margin: 0 }}>
                  <span className={`chip${!categoryFilter ? " on" : ""}`} onClick={() => setCategoryFilter("")}>全部细分</span>
                  {(crm?.categories?.length ? crm.categories : []).map((c) => (
                    <span key={c.category_id} className={`chip${categoryFilter === String(c.category_id) ? " on" : ""}`} onClick={() => setCategoryFilter(String(c.category_id))}><span className="num">{c.category_id}</span>{(c.category || "").replace(/^\d+\s/, "")}</span>
                  ))}
                </div>
              </div></div>
              <div className="card mb16"><div className="card-h"><div className="card-t">标签体系与核心客群画像（数据锚定）<small>特征来自 S3 Demo Dim_Lead_ML 的阶段、意向、NCR、客群和存续字段；分组由当场聚类得到</small></div><button className="btn" onClick={() => go("data")}>数据需求清单 →</button></div>
                <div className="card-b grid g3">
                  <div><div className="badge b-navy">事实与画像标签</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>城市来自 Demo/Dim_Lead_ML.city，市场来自 Demo/dim_passenger_ML。分组人数按当前聚类当场统计。</div></div>
                  <div><div className="badge b-gold">聚类特征</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>stage_pred、segment_tag、status_text、ml_propensity_prob、ncr_risk_score、tenure_m01、conv_90d_prob。</div></div>
                  <div><div className="badge b-green">输出边界</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>本页输出分层和跟进建议，不直接执行外呼或营销动作。</div></div>
                </div>
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">Cohort 分类表现 · M1–M12<small>Y 轴为当前聚类分组</small></div>
                  <div className="sec-dates">
                    <label>Leads Creation
                      <input type="date" value={cohortFrom} onChange={(e) => setCohortFrom(e.target.value)} />
                      <span>to</span>
                      <input type="date" value={cohortTo} onChange={(e) => setCohortTo(e.target.value)} />
                    </label>
                    <span className="tiny">{cohortFrom || crm?.cohort?.created_min || "yyyy-mm-dd"} to {cohortTo || crm?.cohort?.created_max || "yyyy-mm-dd"}</span>
                  </div>
                </div>
                <div className="card-b">
                  {crm?.cohort?.note && <div className="note" style={{ marginBottom: 12 }}>{crm.cohort.note} 截止日期 {crm.cohort.as_of || "—"}。</div>}
                  {live && !(crm?.cohort?.groups || []).length
                    ? <div className="note">Cohort 热力正在填入。</div>
                    : <CohortHeatmap cohort={live ? crm?.cohort : null} />}
                </div>
              </div>
              <div className="grid g23 crm-split">
                <div className="card"><div className="card-h"><div className="card-t">今天要联系的人<small>电话 / 邮件 / 地址 / 分类 / 阶段 / 状态 / 警示</small></div><span className="tiny">{crm?.source || "Demo"}</span></div>
                  <table className="crm-leads"><thead><tr><th>VikingID</th><th>电话</th><th>邮件</th><th>地址</th><th>分类</th><th>阶段</th><th>状态</th><th>警示</th></tr></thead>
                    <tbody>{crmRows.map((r) => (
                      <tr key={r.customer_id} onClick={() => openCustomer(r.customer_id)}>
                        <td className="mono"><b>{r.viking_id || r.customer_id}</b></td>
                        <td className="mono">{r.phone_mask || "—"}</td>
                        <td>{r.email_mask || "—"}</td>
                        <td>{r.address || "—"}</td>
                        <td><span className={`badge ${r.category_id >= 7 ? "b-red" : r.category_id === 6 ? "b-gold" : "b-blue"}`}>{r.category}</span></td>
                        <td><span className="stage">{r.stage_pred}</span></td>
                        <td>{r.status_text}</td>
                        <td className="warncell">{r.alert_text}</td>
                      </tr>
                    ))}</tbody></table>
                  <Pager shown={crm?.shown ?? crmRows.length} page={crm?.page ?? 1} pages={crm?.pages ?? 1} total={crm?.total ?? crmRows.length} unit="人" onPage={setCrmPage} />
                </div>
                <div className="card"><div className="card-h"><div className="card-t">一个人 · 一个 VikingID<small>{crm?.group_count || (crm?.categories || []).length || 0} 组聚类</small></div></div><div className="card-b">
                  {(crm?.categories || []).map((c) => (
                    <div className="kv" key={c.category_id || c.category}><span><span className="num" style={{ fontFamily: "Consolas", color: "#B8860B", marginRight: 6 }}>{c.category_id}</span>{c.category?.replace(/^\d+\s/, "")}</span><span>{num(c.count)} 人</span></div>
                  ))}
                  <div className="note" style={{ marginTop: 14 }}>名单按 S3 Demo 字段匹配：VikingID 用 Demo/Dim_Lead_ML.white_id，电话用 mobile_phone 并掩码，阶段用 stage_pred。14 张结果表里没有邮箱字段，所以邮件列为空。</div>
                </div></div>
              </div>
            </section>
          )}

          {view === "leadtree" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">New-Leads决策树 · 创建后成交</div><div className="page-sub">分子是创建后成交人数，分母是该节点线索数。创建后成交要求 IsConverted 为真，且 ConvertedDate 晚于 LeadCreatedDate。中间客群在企微联系之后再按是否有效线索拆一层。</div></div></div>
              {!live && <div className="note" style={{ marginBottom: 12 }}>公开页面不展示线索明细。决策树和名单留在本地业务库。</div>}
              {live && leadTree?.root && (
                <>
                  <div className="card mb16">
                    <div className="card-h"><div className="card-t">线索转化决策树<small>点击节点查看该组线索</small></div><span className="tiny">{leadTree.target_rule}</span></div>
                    <div className="card-b lt-wrap">
                      <LeadTreeBranch
                        node={leadTree.root}
                        selectedId={leadNode}
                        onSelect={(id) => {
                          setLeadNode(id);
                          setLeadPage(1);
                        }}
                      />
                    </div>
                  </div>
                  <PageMeta shown={leadRows?.shown ?? 0} page={leadRows?.page ?? 1} pages={leadRows?.pages ?? 1} total={leadRows?.total ?? 0} unit="条" />
                  <div className="card">
                    <div className="card-h">
                      <div className="card-t">节点线索<small>{(findTreeNode(leadTree.root, leadNode) || leadTree.root).title} · {treeRate(findTreeNode(leadTree.root, leadNode) || leadTree.root)}</small></div>
                    </div>
                    <table className="lt-table">
                      <thead><tr><th>VikingID</th><th>电话</th><th>城市</th><th>省份</th><th>客群</th><th>渠道</th><th>是否有效</th><th>企微联系</th><th>创建日</th><th>创建后成交</th><th>意向得分</th><th>线索质量</th></tr></thead>
                      <tbody>
                        {(leadRows?.rows || []).length ? (leadRows.rows.map((r) => (
                          <tr key={r.lead_id} onClick={() => openCustomer(r.lead_id)}>
                            <td className="mono"><b>{r.viking_id || "—"}</b></td>
                            <td className="mono">{r.phone_mask || "—"}</td>
                            <td>{r.city || "—"}</td>
                            <td>{r.province || "—"}</td>
                            <td>{r.segment || "—"}</td>
                            <td>{r.channel || "—"}</td>
                            <td>{r.is_valid}</td>
                            <td>{r.wecom_contact}</td>
                            <td>{day(r.created_date)}</td>
                            <td><span className={`badge ${r.later_converted === "是" ? "b-green" : "b-navy"}`}>{r.later_converted}</span></td>
                            <td><b>{pct(r.intent_score)}</b></td>
                            <td>{r.lead_quality || "—"}</td>
                          </tr>
                        ))) : (
                          <tr><td colSpan={12} className="tiny">该节点没有线索</td></tr>
                        )}
                      </tbody>
                    </table>
                    <Pager shown={leadRows?.shown ?? 0} page={leadRows?.page ?? 1} pages={leadRows?.pages ?? 1} total={leadRows?.total ?? 0} unit="条" onPage={setLeadPage} />
                  </div>
                </>
              )}
            </section>
          )}

          {view === "agent" && agent && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">坐席任务台 · 今日优先跟进</div><div className="page-sub">按线索意向和风险排序，意向得分来自线索结果，不再使用同一任务分</div></div></div>
              <PageMeta shown={agentSlice.shown} page={agentSlice.page} pages={agentSlice.pages} total={agentSlice.total} unit="条" />
              {!live && <div className="note" style={{ marginBottom: 12 }}>公开页面只显示任务汇总。坐席名单留在本地业务库，不随 GitHub Pages 发布。</div>}
              <div className="grid g4 mb16">
                <Kpi lab="待呼任务" val={agent.pending} unit="条" chg="未开始" />
                <Kpi lab="高意向" val={agent.high} unit="人" chg="意向 ≥ 75%" />
                <Kpi lab="NCR 风险" val={agent.ncr} unit="人" chg="需复核" warn />
                <Kpi lab="已接通" val={agent.connected} unit="通" chg="通话明细" />
              </div>
              <div className="card"><div className="card-h"><div className="card-t">坐席任务清单</div></div>
                <table><thead><tr><th>优先</th><th>VikingID</th><th>电话</th><th>意向得分</th><th>分类</th><th>阶段 / 状态</th><th>NCR 风险</th><th>警示与动作</th></tr></thead>
                  <tbody>{agentSlice.rows.map((r) => (
                    <tr key={r.task_id} onClick={() => openCustomer(r.customer_id)}>
                      <td><span className="badge b-gold">{String(r.rank).padStart(2, "0")}</span></td>
                      <td className="mono"><b>{r.customer_id || "—"}</b></td>
                      <td className="mono">{r.phone_mask || "—"}</td>
                      <td><b>{pct(r.ml_propensity_prob)}</b> <span className="tiny">{Number(r.ml_propensity_prob) >= 0.7 ? "高" : "中"}</span></td>
                      <td><span className="badge b-gold">{r.category}</span></td>
                      <td>{r.stage || "—"} · {r.status_text || "—"}</td>
                      <td><span className={`badge ${r.ncr_risk === "高" ? "b-red" : "b-green"}`}>{r.ncr_risk}</span></td>
                      <td className="warncell">{r.alert_text}</td>
                    </tr>
                  ))}</tbody></table>
                <Pager shown={agentSlice.shown} page={agentSlice.page} pages={agentSlice.pages} total={agentSlice.total} unit="条" onPage={setAgentPage} />
              </div>
            </section>
          )}

          {view === "ml" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Tower · 预测监控</div><div className="page-sub">六张卡片显示窗口内总体平均分，对照上一版已发布值 · 评分日 2026-12-26 · 7/30/60/90 天收入与船仓预测</div></div>
                <div className="head-actions">
                  <label className="window-select">窗口
                    <select value={scoreWindow} onChange={(e) => setScoreWindow(Number(e.target.value))} aria-label="评分窗口">
                      <option value={7}>7天</option>
                      <option value={30}>30天</option>
                      <option value={60}>60天</option>
                      <option value={90}>90天</option>
                    </select>
                  </label>
                  <button className="btn" onClick={() => go("ml2")}>预测验证</button>
                </div></div>
              <PageMeta shown={models.models.length} page={1} pages={1} total={models.models.length} unit="个模型" />
              <div className="note mb16">线索转化取窗口内新建线索的平均意向分 ml_propensity_prob，窗口按 Dim_Lead.LeadCreatedDate，相对评分日 2026-12-26。其余卡片取对应模型主分数在同一窗口的平均值。对照值为上一版 Demo 发布结果；首次发布没有上一版时显示（—）。</div>
              <div className="card mb16"><div className="card-h"><div className="card-t">T+1 批量链路<small>每天 06:30 自动运行</small></div><span className="badge b-green">本轮已完成</span></div><div className="card-b">
                <div className="pipe">
                  <div className="pnode"><div className="pcircle ok">1</div><div className="pt">读已合并行</div><div className="ps">身份键</div></div><div className="pline ok"></div>
                  <div className="pnode"><div className="pcircle ok">2</div><div className="pt">特征加工</div><div className="ps">阶段 / 渠道 / 标签</div></div><div className="pline ok"></div>
                  <div className="pnode"><div className="pcircle ok">3</div><div className="pt">模型打分</div><div className="ps">转化 / 留存 / NCR</div></div><div className="pline ok"></div>
                  <div className="pnode"><div className="pcircle ok">4</div><div className="pt">写回名单</div><div className="ps">8 页分类与警示</div></div><div className="pline ok"></div>
                  <div className="pnode"><div className="pcircle ok">5</div><div className="pt">推送坐席</div><div className="ps">次日优先清单</div></div>
                </div>
              </div></div>
              <div className="grid g3 mb16">
                {models.models.map((m) => (
                  <div className="card model clickable" key={m.score_name} onClick={() => openExplain(m.score_name)}><div className="mh"><div className="mn">{m.score_name}</div><span className="badge b-green">{m.status}</span></div><div className="ma">{Number(m.metric_value).toFixed(2)} <span>{m.metric_name}</span><span className="delta">{m.delta_text || "（—）"}</span></div><div className="md">{m.note}</div><div className="meta"><span>v{m.version}</span><span>特征 {m.feature_count}</span><span>漂移 {m.drift_level}</span></div><span className="hint">查看算法解释图 ↗</span></div>
                ))}
              </div>
              {(forecastChart || models.series || demo?.voyage_series) && (
                <div className="card mb16">
                  <div className="card-h"><div className="card-t">7 / 30 / 60 / 90 天预测<small>{forecastChart?.scope || "全部航次平均"}</small></div><span className="tiny">{forecastChart ? "点击图表查看 MASE" : `显示 ${(models.series || demo.voyage_series).length} 个航次`}</span></div>
                  <div className="card-b">
                    <RouteMultiSelect selected={chartRoutes} onChange={setChartRoutes} live={live} />
                    <div className="grid g2c">
                      <div className="chart-click" onClick={() => openForecastExplain("revenue")} title="点击查看收入预测 MASE 解释">
                        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy)", marginBottom: 2 }}>收入预测（人民币）</div>
                        {forecastChart ? (
                          <>
                            <ChartLegend series={chartSeries(forecastChart.revenue, forecastChart.scope, "#2E4C70")} />
                            <LineChart labels={forecastChart.revenue.labels} series={chartSeries(forecastChart.revenue, "收入", "#2E4C70")} />
                            <div className="chart-stat">7 天 MASE <b>{Number.isFinite(forecastChart.revenue_mase) ? Number(forecastChart.revenue_mase).toFixed(2) : "—"}</b></div>
                          </>
                        ) : (
                          <>
                            <ChartLegend series={[
                              { name: "7天", color: "#2E7D5B", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_7d ?? v.ncr_7d) },
                              { name: "30天", color: "#2E4C70", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_30d ?? v.ncr_30d) },
                              { name: "60天", color: "#B8860B", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_60d ?? v.ncr_60d) },
                              { name: "90天", color: "#8A97A5", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_90d ?? v.ncr_90d) },
                            ]} />
                            <LineChart
                              labels={(models.series || demo.voyage_series).map((v) => String(v.sailing_date).slice(5, 10))}
                              series={[
                                { name: "7天", color: "#2E7D5B", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_7d ?? v.ncr_7d) },
                                { name: "30天", color: "#2E4C70", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_30d ?? v.ncr_30d) },
                                { name: "60天", color: "#B8860B", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_60d ?? v.ncr_60d) },
                                { name: "90天", color: "#8A97A5", values: (models.series || demo.voyage_series).map((v) => v.forecast_ncr_by_pax_90d ?? v.ncr_90d) },
                              ]}
                            />
                          </>
                        )}
                        <div className="chart-cta">点击图表打开 MASE 解释 ↗</div>
                      </div>
                      <div className="chart-click" onClick={() => openForecastExplain("cabin")} title="点击查看船仓使用率 MASE 解释">
                        <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy)", marginBottom: 2 }}>船仓使用率</div>
                        {forecastChart ? (
                          <>
                            <ChartLegend unit="%" series={chartSeries(forecastChart.cabin, forecastChart.scope, "#2E4C70")} />
                            <LineChart unit="%" labels={forecastChart.cabin.labels} series={chartSeries(forecastChart.cabin, "使用率", "#2E4C70")} />
                            <div className="chart-stat">MASE <b>{Number.isFinite(forecastChart.cabin_mase) ? Number(forecastChart.cabin_mase).toFixed(2) : "—"}</b></div>
                          </>
                        ) : (
                          <>
                            <ChartLegend unit="%" series={[{ name: "使用率", color: "#2E4C70", values: (models.series || demo.voyage_series).map((v) => v.vessel_inv_occupancy_pct ?? v.occupancy) }]} />
                            <LineChart unit="%" labels={(models.series || demo.voyage_series).map((v) => String(v.sailing_date).slice(5, 10))} series={[{ name: "使用率", color: "#2E4C70", values: (models.series || demo.voyage_series).map((v) => v.vessel_inv_occupancy_pct ?? v.occupancy) }]} />
                          </>
                        )}
                        <div className="chart-cta">点击图表打开 MASE 解释 ↗</div>
                      </div>
                    </div>
                    <div className="note" style={{ marginTop: 12 }}>每个点都标出数值。窗口从 90 天到 7 天靠近开航，已订舱位和收入随之上升，7 天接近当前已订。默认看全部航线平均，也可搜索并多选最多 10 条航线对照。船仓预测只给库存建议，不自动调价。</div>
                  </div>
                </div>
              )}
              <div className="card"><div className="card-h"><div className="card-t">航次 7/30/60/90 已订舱位</div></div>
                <table><thead><tr><th>航次</th><th>7天已订</th><th>30天已订</th><th>60天已订</th><th>90天已订</th><th>7天收入</th><th>使用率</th></tr></thead>
                  <tbody>{models.voyages.map((v) => (
                    <tr key={v.voyage_id} className={voyage?.voyage_id === v.voyage_id ? "sel" : ""} onClick={() => openVoyage(v.voyage_id)}><td className="mono">{v.voyage_id}{v.corrected ? " · 已纠错" : ""}</td><td>{num(v.forecast_cabin_sold_7d)}</td><td>{num(v.forecast_cabin_sold_30d)}</td><td>{num(v.forecast_cabin_sold_60d)}</td><td>{num(v.forecast_cabin_sold_90d)}</td><td>{Number(v.forecast_ncr_by_pax_7d || 0).toFixed(0)}</td><td>{pct(v.vessel_inv_occupancy_pct)}</td></tr>
                  ))}</tbody></table>
                <Pager shown={models.voyage_page?.shown ?? models.voyages.length} page={models.voyage_page?.page ?? 1} pages={models.voyage_page?.pages ?? 1} total={models.voyage_page?.total ?? models.voyages.length} onPage={setModelPage} />
              </div>
            </section>
          )}

          {view === "ml2" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Tower 2 · 预测验证</div><div className="page-sub">航次回归结算（TN / TP / FN / FP）· 线索转化与留存率结算 · 潜客转化特征重要性</div></div>
                <div className="head-actions"><button className="btn" onClick={() => go("ml")}>← 预测监控</button></div></div>
              <PageMeta shown={(models.revenue ? 1 : 0) + (models.cabin ? 1 : 0) + (models.validation || []).length + (retention && !retention.unavailable ? 1 : 0)} page={1} pages={1} total={(models.revenue ? 1 : 0) + (models.cabin ? 1 : 0) + (models.validation || []).length + (retention && !retention.unavailable ? 1 : 0)} unit="组结算" />
              <div className="card mb16">
                <div className="card-h"><div className="card-t">假设验证 · 回归结算（TN / TP / FN / FP）<small>连续预测按业务阈值二值化后核对</small></div><span className="tiny">航次样本 {num(models.samples?.voyages ?? 0)}</span></div>
                <div className="card-b grid g2c">
                  {[["收入预测结算", models.revenue, `阈值 ≥ ${money(models.revenue?.threshold)}，对照使用率`], ["船仓预测结算", models.cabin, "阈值 ≥ 80% 使用率"]].map(([title, v, note]) => v && (
                    <div key={title}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--navy)", marginBottom: 8 }}>{title} · {note}</div>
                      <div className="cm-head"><span>实际达标</span><span>实际未达标</span></div>
                      <div className="cm-grid">
                        <div className="cm-cell tp"><div className="cm-k">TP · 预测达标 / 实际达标</div><div className="cm-v">{num(v.tp)}</div></div>
                        <div className="cm-cell fp"><div className="cm-k">FP · 预测达标 / 实际未达标</div><div className="cm-v">{num(v.fp)}</div></div>
                        <div className="cm-cell fn"><div className="cm-k">FN · 预测未达标 / 实际达标</div><div className="cm-v">{num(v.fn)}</div></div>
                        <div className="cm-cell tn"><div className="cm-k">TN · 预测未达标 / 实际未达标</div><div className="cm-v">{num(v.tn)}</div></div>
                      </div>
                      <div className="cm-metrics"><span>精确率 <b>{pct(v.precision)}</b></span><span>召回率 <b>{pct(v.recall)}</b></span><span>准确率 <b>{pct(v.accuracy)}</b></span><span>F1 <b>{pct(v.f1)}</b></span></div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid g2 mb16">
                {(models.validation || []).map((v) => (
                  <div className="card" key={v.metric_group}><div className="card-h"><div className="card-t">{v.metric_group} · 线索转化结算</div><span className="tiny">样本 {num(Number(v.tp) + Number(v.fp) + Number(v.fn) + Number(v.tn))}</span></div>
                    <div className="card-b">
                      <div className="cm-grid">
                        <div className="cm-cell tp"><div className="cm-k">TP · 判对且转化</div><div className="cm-v">{num(v.tp)}</div></div>
                        <div className="cm-cell fp"><div className="cm-k">FP · 判高但未转化</div><div className="cm-v">{num(v.fp)}</div></div>
                        <div className="cm-cell fn"><div className="cm-k">FN · 判低但已转化</div><div className="cm-v">{num(v.fn)}</div></div>
                        <div className="cm-cell tn"><div className="cm-k">TN · 判低且未转化</div><div className="cm-v">{num(v.tn)}</div></div>
                      </div>
                      <div className="cm-metrics"><span>精确率 <b>{pct(v.precision)}</b></span><span>召回率 <b>{pct(v.recall)}</b></span><span>综合 <b>{pct(v.f1)}</b></span></div>
                    </div>
                  </div>
                ))}
                <div className="card"><div className="card-h"><div className="card-t">老客留存 · 留存率结算</div><span className="tiny">样本 {retention?.unavailable ? "—" : num(retention?.sample)}</span></div>
                  <div className="card-b">
                    {!retention || retention.unavailable ? <div className="note">留存率结算暂时不可用。</div> : (
                      <>
                        <div className="cm-grid">
                          <div className="cm-cell tp"><div className="cm-k">TP · 判留且已留存</div><div className="cm-v">{num(retention.tp)}</div></div>
                          <div className="cm-cell fp"><div className="cm-k">FP · 判留但未留存</div><div className="cm-v">{num(retention.fp)}</div></div>
                          <div className="cm-cell fn"><div className="cm-k">FN · 判未留但已留存</div><div className="cm-v">{num(retention.fn)}</div></div>
                          <div className="cm-cell tn"><div className="cm-k">TN · 判未留且未留存</div><div className="cm-v">{num(retention.tn)}</div></div>
                        </div>
                        <div className="cm-metrics"><span>精确率 <b>{pct(retention.precision)}</b></span><span>召回率 <b>{pct(retention.recall)}</b></span><span>综合 <b>{pct(retention.f1)}</b></span><span>M1 存续率 <b>{(Number(retention.stay_rate) * 100).toFixed(1)}%</b></span></div>
                        <div className="note" style={{ marginTop: 12 }}>口径与用户画像模型未筛选 Cohort 相同：全部聚类分组，创建已满 1 个月的线索计入，截止日期 {retention.as_of || "—"}。M1 存续率是 tenure_m01 的平均值。实际留存：tenure_m01 不低于该存续率。预测留存：ml_propensity_prob ≥ 0.5。无阶段、细分、搜索或日期筛选。</div>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="card mb16">
                <div className="card-h"><div className="card-t">特征重要性 · 潜客转化模型</div><span className="tiny">共 {num(models.feature_total ?? (models.features || []).length)} 项</span></div><div className="card-b">
                  {(() => {
                    const rows = models.features || [];
                    const size = 10;
                    const pages = Math.max(1, Math.ceil(rows.length / size));
                    const page = Math.min(featurePage, pages);
                    const slice = rows.slice((page - 1) * size, page * size);
                    return (
                      <>
                        {slice.map((f) => {
                          const corr = Number(f.corr);
                          const signed = Number.isFinite(corr) ? corr : Number(f.value);
                          const negative = signed < 0;
                          const bar = Math.abs(Number(f.value) || 0);
                          return (
                            <div className={`barrow wide${negative ? " neg" : ""}`} key={f.name}><div className="bl">{f.name}</div><div className="bt"><div className={`bf${negative ? " neg" : ""}`} style={{ width: `${Math.max(6, bar * 100)}%` }}></div></div><div className="bv">{signed.toFixed(2)}</div></div>
                          );
                        })}
                        <Pager shown={slice.length} page={page} pages={pages} total={rows.length} unit="项" onPage={setFeaturePage} />
                      </>
                    );
                  })()}
                </div></div>
              <div className="card">
                <div className="card-h"><div className="card-t">回归行与样本口径</div><span className="tiny">每次刷新按当前业务库重估</span></div>
                <div className="card-b">
                  <div style={{ fontSize: 12, lineHeight: 2, color: "var(--body)" }}>
                    <div>回归行： <b style={{ color: "var(--ink)" }}>NCR、阶段、渠道、舱、票价</b></div>
                    <div>样本：新客 {num(models.samples?.newer)} 人 · 老客 {num(models.samples?.older)} 人</div>
                    <div>航次样本 {num(models.samples?.voyages)} 个</div>
                    <div>挂起行与冲突行 <span className="badge b-red">不进样本</span></div>
                    <div>方程因变量：Dim_Lead.IsConverted。新客口径 {models.equations?.newer_definition || "Dim_Lead_ML.segment_tag = New to Brand"}。老客口径 {models.equations?.older_definition || "Dim_Lead_ML.segment_tag IN (Past Pax, Previous Buyer)"}。两式共用同一组自变量。</div>
                  </div>
                  <div className="eq-grid">
                    <EquationBlock title="新客" fit={models.equations?.newer} />
                    <EquationBlock title="老客" fit={models.equations?.older} />
                  </div>
                  <div className="note" style={{ marginTop: 14 }}>结算数字来自当前业务库航次和线索结果，用于复核，不是演示固定值。系数对照只写本地上次拟合，不改 14 个源表。</div>
                </div>
              </div>
            </section>
          )}

          {view === "ml3" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Model Tower 3 · 销量仿真</div><div className="page-sub">动态销量仿真 What-if · 标签体系 · 外部事件入模 · 结果只供复核</div></div>
                <div className="head-actions"><button className="btn" onClick={() => go("ml2")}>← 预测验证</button><button className="btn primary" onClick={() => go("data")}>数据需求清单 →</button></div></div>
              <div className="card mb16">
                <div className="card-h"><div className="card-t">动态销量仿真 What-if 求解器<small>模拟渠道投入与促销变量对最终营收的影响，测算销量缺口并给出投入建议</small></div>
                  <div className="horizon-tabs">{[30, 60, 90, 120].map((d) => <span key={d} className={horizon === d ? "on" : ""} onClick={() => setHorizon(d)}>{d} 天</span>)}</div></div>
                <div className="card-b">
                  <div className="wi-controls">
                    {[["web_spend_k", "官网留资投入（€k）", 300], ["wecom_spend_k", "企微导流投入（€k）", 300], ["phone_spend_k", "电话咨询投入（€k）", 300], ["buy_spend_k", "外部采买投入（€k）", 300], ["discount_pct", "促销强度（折扣 %）", 25], ["early_bird_pct", "早鸟套餐投放（% 覆盖）", 100]].map(([k, lab, max]) => (
                      <div className="wi-slider" key={k}><div className="wi-lab"><span>{lab}</span><span className="wi-val">{wi[k]}</span></div><input type="range" min="0" max={max} value={wi[k]} onChange={(e) => setWi({ ...wi, [k]: Number(e.target.value) })} /></div>
                    ))}
                  </div>
                  {wiOut && (
                    <div className="wi-out">
                      <div className="wi-kpi"><div className="k">仿真预测营收</div><div className="v">{num(wiOut.revenue_ek)} 千</div></div>
                      <div className="wi-kpi"><div className="k">销量缺口（舱位）</div><div className="v warn">{num(wiOut.cabin_gap)}</div></div>
                      <div className="wi-kpi"><div className="k">营销投入 ROI</div><div className="v good">{wiOut.roi}</div></div>
                      <div className="wi-kpi"><div className="k">较静态队列测算提升</div><div className="v good">{wiOut.lift_pct}%</div></div>
                    </div>
                  )}
                  {(wiOut?.channels || []).map((c, i) => (
                    <div className="wi-bar-row" key={c.name}><span>{c.name}</span><div className="wi-bar-track"><div className={`wi-bar-fill${i < 2 ? " green" : ""}`} style={{ width: `${Math.max(6, (c.value / Math.max(...wiOut.channels.map((x) => x.value), 1)) * 100)}%` }}></div></div><b>{num(c.value)}</b></div>
                  ))}
                  {wiOut && <div className="wi-rec"><b>最优投入建议（{horizon} 天窗口）：</b>{wiOut.recommendation}</div>}
                  <div className="note" style={{ marginTop: 10 }}>输出为投入建议，不自动调整预算或票价。当前窗口 {horizon} 天。</div>
                </div>
              </div>
            </section>
          )}

          {view === "ncr" && ncr && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">NCR 结果闭合</div><div className="page-sub">新客转化、老客留存与 NCR · 高风险 {num(ncr.risk)} 人 · S1–S7 与 {(ncr.categories || []).length || 8} 个动态细分{ncr.current_month ? ` · 当前月 ${ncr.current_month}` : ""}</div></div></div>
              <PageMeta shown={(ncr.conversion_compare || ncr.newWindows || ncr.windows || []).length + (ncr.retention_compare || ncr.retention || []).length} page={1} pages={1} total={ncr.leads} unit="人" />
              <div className="card mb16"><div className="card-b" style={{ padding: "12px 16px" }}>
                <div className="chips">
                  <span className={`chip${!ncrStage ? " on" : ""}`} onClick={() => setNcrStage("")}>全部阶段</span>
                  {[["S1", "获客"], ["S2", "互动"], ["S3", "资格"], ["S4", "报价"], ["S5", "预订"], ["S6", "履约"], ["S7", "挽回"]].map(([id, label]) => (
                    <span key={id} className={`chip${ncrStage === id ? " on" : ""}`} onClick={() => setNcrStage(id)}>{id} {label}</span>
                  ))}
                </div>
                <div className="chips" style={{ margin: 0 }}>
                  <span className={`chip${!ncrCategory ? " on" : ""}`} onClick={() => setNcrCategory("")}>全部细分</span>
                  {(ncr.categories || []).map((c) => (
                    <span key={c.category_id} className={`chip${ncrCategory === String(c.category_id) ? " on" : ""}`} onClick={() => setNcrCategory(String(c.category_id))}><span className="num">{c.category_id}</span>{(c.category || "").replace(/^\d+\s/, "")}</span>
                  ))}
                </div>
              </div></div>
              {ncr.month_note && <div className="note mb16">{ncr.month_note}</div>}
              <div className="grid g2 mb16">
                <div className="card"><div className="card-h"><div className="card-t">新客 · 转化</div><span className="tiny">当前月样本 {num(ncr.conversion_compare?.[0]?.sample ?? ncr.newer ?? ncr.leads)} · 显示 {(ncr.conversion_compare || ncr.newWindows || ncr.windows || []).length} 行 · 第 1 / 1 页</span></div>
                  <table className="ncr-compare"><thead><tr><th>窗口</th><th>当前月{ncr.months?.current ? ` ${ncr.months.current}` : ""}</th><th>上月 (MoM){ncr.months?.previous ? ` ${ncr.months.previous}` : ""}</th><th>上上月{ncr.months?.prior ? ` ${ncr.months.prior}` : ""}</th><th>去年该月{ncr.months?.year_ago ? ` ${ncr.months.year_ago}` : ""}</th><th>样本</th></tr></thead><tbody>
                    {(ncr.conversion_compare || []).map((w) => {
                      const mom = ncrMomMark(w.mom_delta);
                      return <tr key={w.window}><td><b>{w.window} 天</b></td><td><b>{ncrRateText(w.current?.rate)}</b>{mom && <span className={`ncr-mom ${mom.cls}`}>{mom.text}</span>}</td><td>{ncrRateText(w.previous?.rate)}</td><td>{ncrRateText(w.prior?.rate)}</td><td>{ncrRateText(w.year_ago?.rate)}</td><td>{num(w.sample)}</td></tr>;
                    })}
                  </tbody></table>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">老客 · 留存</div><span className="tiny">当前月样本 {num(ncr.retention_compare?.[0]?.sample ?? ncr.older ?? ncr.leads)} · 显示 {(ncr.retention_compare || ncr.retention || []).length} 行 · 第 1 / 1 页</span></div>
                  <table className="ncr-compare"><thead><tr><th>窗口</th><th>当前月{ncr.months?.current ? ` ${ncr.months.current}` : ""}</th><th>上月 (MoM){ncr.months?.previous ? ` ${ncr.months.previous}` : ""}</th><th>上上月{ncr.months?.prior ? ` ${ncr.months.prior}` : ""}</th><th>去年该月{ncr.months?.year_ago ? ` ${ncr.months.year_ago}` : ""}</th><th>样本</th></tr></thead><tbody>
                    {(ncr.retention_compare || []).map((w) => {
                      const mom = ncrMomMark(w.mom_delta);
                      return <tr key={w.window}><td><b>{w.window} 天</b></td><td><b>{ncrRateText(w.current?.rate)}</b>{mom && <span className={`ncr-mom ${mom.cls}`}>{mom.text}</span>}</td><td>{ncrRateText(w.previous?.rate)}</td><td>{ncrRateText(w.prior?.rate)}</td><td>{ncrRateText(w.year_ago?.rate)}</td><td>{num(w.sample)}</td></tr>;
                    })}
                  </tbody></table>
                </div>
              </div>
              <div className="grid g2 mb16">
                <div className="card"><div className="card-h"><div className="card-t">转化窗口曲线</div><span className="tiny">新客 · 当前月为绿色</span></div>
                  <div className="card-b">
                    {(ncr.conversion_compare || []).some((row) => Number(row.current?.sample || row.sample || 0) > 0 || [row.previous, row.prior, row.year_ago].some((month) => Number(month?.sample || 0) > 0)) ? (
                      <>
                        <ChartLegend unit="%" series={ncrMonthSeries(ncr.conversion_compare, ncr.months)} />
                        <LineChart wide fitAxis unit="%" labels={(ncr.conversion_compare || []).map((w) => `${w.window}天`)} series={ncrMonthSeries(ncr.conversion_compare, ncr.months)} />
                      </>
                    ) : <div className="note">当前阶段或细分下没有新客样本，转化曲线不画。</div>}
                  </div>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">老客留存曲线</div><span className="tiny">老客 · 当前月为绿色</span></div>
                  <div className="card-b">
                    {(ncr.retention_compare || []).some((row) => Number(row.current?.sample || row.sample || 0) > 0 || [row.previous, row.prior, row.year_ago].some((month) => Number(month?.sample || 0) > 0)) ? (
                      <>
                        <ChartLegend unit="%" series={ncrMonthSeries(ncr.retention_compare, ncr.months)} />
                        <LineChart wide fitAxis unit="%" labels={(ncr.retention_compare || []).map((w) => `${w.window}天`)} series={ncrMonthSeries(ncr.retention_compare, ncr.months)} />
                      </>
                    ) : <div className="note">当前阶段或细分下没有老客样本，留存曲线不画。</div>}
                  </div>
                </div>
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">S1 进入事件 · 历史分析<small>按线索创建月份，作为进入 S1 获客的历史事件</small></div><span className="tiny">近 12 个月</span></div>
                <div className="card-b">
                  <div className="note" style={{ marginBottom: 10 }}>{ncr.history_note || "选择阶段或细分后，比较各月进入 S1 的转化和留存是上升还是下降。"}</div>
                  {(ncr.history || []).length > 0 && (
                    <>
                      <ChartLegend unit="%" precise series={[
                        { name: "90 天转化", color: "#2E4C70", values: ncr.history.map((row) => row.conv_90d) },
                      ]} />
                      <LineChart history fitAxis precise unit="%" labels={ncr.history.map((row) => row.month.slice(2))} series={[
                        { name: "转化", color: "#2E4C70", values: ncr.history.map((row) => row.conv_90d) },
                      ]} />
                      <ChartLegend unit="%" precise series={[
                        { name: "90 天留存", color: "#2E7D5B", values: ncr.history.map((row) => row.retain_90d) },
                      ]} />
                      <LineChart history fitAxis precise unit="%" labels={ncr.history.map((row) => row.month.slice(2))} series={[
                        { name: "留存", color: "#2E7D5B", values: ncr.history.map((row) => row.retain_90d) },
                      ]} />
                      <div className="tiny" style={{ marginTop: 8 }}>各月进入人数 {ncr.history.map((row) => `${row.month.slice(2)} ${num(row.entered)}`).join(" · ")}</div>
                    </>
                  )}
                </div>
              </div>
            </section>
          )}

          {view === "sec" && sec && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">安全管控塔 · 外部事件因子与权限审计</div><div className="page-sub">活动事件的置信度与时间衰减 · 纳入销量预测复核 · 部门视图隔离与访问留痕</div></div>
                <div className="sec-dates">
                  <label>开始<input type="date" value={secFrom} min={sec.date_min || undefined} max={secTo || sec.date_max || undefined} onChange={(e) => { setSecFrom(e.target.value); setEventPage(1); }} /></label>
                  <label>结束<input type="date" value={secTo} min={secFrom || sec.date_min || undefined} max={sec.date_max || undefined} onChange={(e) => { setSecTo(e.target.value); setEventPage(1); }} /></label>
                  <button className="btn" type="button" onClick={() => { setSecFrom(""); setSecTo(""); setEventPage(1); }}>全部日期</button>
                </div>
              </div>
              <PageMeta shown={sec.event_page?.shown ?? sec.events.length} page={sec.event_page?.page ?? 1} pages={sec.event_page?.pages ?? 1} total={sec.event_page?.total ?? sec.events.length} unit="条事件" />
              <div className="card mb16">
                <div className="card-h"><div className="card-t">内部事件回归 · 对 NCR 与船仓使用率的有符号影响<small>dim_event_ML 有符号 β · 行程 ML 船舱使用率</small></div><span className="tiny">总共 {num(sec.event_page?.total ?? sec.events.length)} 条</span></div>
                <div className="card-b">
                  <div className="chart-stat" style={{ marginBottom: 10 }}>船舱使用率 <b>{pct(sec.cabin_occupancy)}</b> · 已订 <b>{num(sec.sold_cabins)}</b> 舱 · 待售 <b>{num(sec.available_cabins)}</b> 舱 · 来自行程 ML 表{secFrom || secTo ? ` · ${secFrom || sec.date_min || "最早"} 至 ${secTo || sec.date_max || "最新"}` : ""}</div>
                  <div className="grid g23 sec-split">
                    <div className="sec-coef">
                      <div className="sec-coef-h">标准化系数 β · NCR / 船仓使用率</div>
                      <div className="ext-list">
                      {sec.events.length === 0 && <div className="note">所选日期内没有内部事件。</div>}
                      {sec.events.map((e, i) => {
                        const beta = Number(e.event_beta_signed ?? e.beta) || 0;
                        const ncr = Number(e.event_impact_ncr_ek) || 0;
                        const occ = Number(e.event_impact_occupancy_pt) || 0;
                        const width = Math.min(48, Math.abs(beta) * 18);
                        const signed = (value, digits = 2) => `${value < 0 ? "−" : "+"}${Math.abs(value).toFixed(digits)}`;
                        return (
                          <div className={`ext-row live${pickedEvent === i ? " sel" : ""}`} key={`${e.title}-${e.event_date || ""}-${i}`} onClick={() => setPickedEvent(i)}>
                            <div className="ext-name">{e.title}</div>
                            <div className="ext-track"><div className="ext-zero"></div><div className="ext-bar" style={{ left: beta < 0 ? `${50 - width}%` : "50%", width: `${width}%`, background: beta < 0 ? "#B4472F" : "#2E7D5B" }}></div></div>
                            <div className={`ext-val ${beta < 0 ? "ext-neg" : "ext-pos"}`}>β {signed(beta)} · NCR {signed(ncr)} · 使用率 {signed(occ)}pt</div>
                          </div>
                        );
                      })}
                      </div>
                    </div>
                    <div className="sec-feed">
                      <div className="sec-coef-h">活动事件流</div>
                      {sec.events.map((e, i) => (
                        <div className={`wq-item${pickedEvent === i ? " sel" : ""}`} key={`feed-${e.title}-${i}`} onClick={() => setPickedEvent(i)}>
                          <div className="wq-title">{e.title}</div>
                          <div className="wq-meta">{day(e.event_date)} · {day(e.city) === "—" ? "—" : e.city}</div>
                          <div className="wq-beta">β = {Number(e.event_beta_signed || 0).toFixed(2)} · NCR {Number(e.event_impact_ncr_ek || 0).toFixed(2)} · 使用率影响 {Number(e.event_impact_occupancy_pt || 0).toFixed(2)}pt · 置信度 {Number(e.event_confidence || 0).toFixed(2)} · 半衰期 {e.event_half_life_days || "—"} 天</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="note" style={{ marginTop: 10 }}>β 由活动响应概率换算。未报价、且状态不是到场时，概率 0.30，β 为 −1.20。同名活动按报名记录平均，红色为负向，绿色为正向。系数只用于复核与重预测，不触发自动调价。{pickedEvent == null ? " 点击事件或系数行查看映射与建议。" : ` ${sec.events[pickedEvent]?.title} · β ${Number(sec.events[pickedEvent]?.event_beta_signed || 0).toFixed(2)} · NCR 影响 ${Number(sec.events[pickedEvent]?.event_impact_ncr_ek || 0).toFixed(2)} · 使用率影响 ${Number(sec.events[pickedEvent]?.event_impact_occupancy_pt || 0).toFixed(2)} pt。船舱使用率 ${pct(sec.cabin_occupancy)}。`}</div>
                </div>
                <Pager shown={sec.event_page?.shown ?? sec.events.length} page={sec.event_page?.page ?? 1} pages={sec.event_page?.pages ?? 1} total={sec.event_page?.total ?? sec.events.length} unit="条事件" onPage={setEventPage} />
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">访问留痕</div><span className="tiny">显示 {sec.audit.length} 条 · 第 1 / 1 页 · 共 {sec.audit.length} 条</span></div><div className="card-b">
                {sec.audit.map((a) => <div className="tl" key={a.ts + a.action}><b>{a.ts}</b>{a.actor} · {a.action}</div>)}
                <div className="note" style={{ marginTop: 12 }}>电话等身份字段已掩码。源表只读。</div>
              </div></div>
              <WebiqStatic from={secFrom} to={secTo} />
              <div className="card"><div className="card-h"><div className="card-t">部门视图隔离</div><span className="tiny">显示 5 行 · 第 1 / 1 页 · 共 5 行</span></div><table><thead><tr><th>角色</th><th>可见页面</th><th>敏感字段</th><th>写回权限</th></tr></thead><tbody>
                <tr><td>数据组</td><td>VikingID 身份中心</td><td><span className="badge b-red">原值可见</span></td><td>合并 / 挂起</td></tr>
                <tr><td>营销部</td><td>用户画像模型</td><td><span className="badge b-green">已掩码</span></td><td>警示备注</td></tr>
                <tr><td>坐席</td><td>坐席任务台</td><td><span className="badge b-green">已掩码</span></td><td>通话标记</td></tr>
                <tr><td>财务部</td><td>NCR 结果</td><td><span className="badge b-green">仅汇总</span></td><td>口径签字</td></tr>
                <tr><td>管理层</td><td>经营总览</td><td><span className="badge b-green">汇总</span></td><td>无明细写回</td></tr>
              </tbody></table></div>
            </section>
          )}

          {view === "data" && tables && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">数据需求清单 · 当前库表</div><div className="page-sub">源表来自 s3://viking-dbx-s3，结果写入 Demo/。下方对象清单直接读取 Demo 目录。</div></div></div>
              <PageMeta shown={dataSlice.shown} page={dataSlice.page} pages={dataSlice.pages} total={dataSlice.total} unit="项" />
              <div className="card"><table><thead><tr><th>表名 / 对象</th><th>行数或大小</th><th>位置</th></tr></thead>
                <tbody>{dataSlice.rows.map((t) => <tr key={t.name}><td className="mono">{t.name}</td><td>{num(t.rows)}</td><td className="mono">{t.s3_key || "本地业务库"}</td></tr>)}</tbody></table>
                <Pager shown={dataSlice.shown} page={dataSlice.page} pages={dataSlice.pages} total={dataSlice.total} unit="项" onPage={setDataPage} />
              </div>
            </section>
          )}

          {view === "chat" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">问数</div><div className="page-sub">问题由业务库查询回答</div></div></div>
              <PageMeta shown={chat.length} page={1} pages={1} total={chat.length} unit="条消息" />
              <div className="card chatwrap">
                <div className="chatbody">{chat.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.text}</div>)}</div>
                <div className="suggest">
                  {["今天先打哪一批 leads？", "高意向客户有多少人？", "哪个渠道转化率最高？", "NCR 风险名单怎么看？"].map((s) => <span key={s} onClick={() => ask(s)}>{s}</span>)}
                </div>
                <div className="chatinput"><input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} placeholder="输入问题" /><button className="btn primary" onClick={() => ask()}>发送</button></div>
              </div>
            </section>
          )}
        </div>
      </div>

      {customer && (
        <div className="drawer on">
          <div className="drawer-h"><div><div className="id">{customer.customer_id || customer.viking_id}</div><div className="sub">客户详情 · 来自 S3 业务库{customer.corrected ? " · 已纠错" : ""}</div></div><span className="x" onClick={() => { setCustomer(null); setVote(""); setFeedbackMsg(""); }}>×</span></div>
          <div className="drawer-b">
            <div className="dblock"><h4>身份与标签</h4>
              <div className="kv"><span>阶段</span><span>{customer.stage_pred}</span></div>
              <div className="kv"><span>意向得分</span><span>{pct(customer.ml_propensity_prob)}</span></div>
              <div className="kv"><span>跟进建议</span><span>{customer.ml_go_nogo}</span></div>
              <div className="kv"><span>评分版本</span><span>{customer.ml_model_name} v{customer.ml_model_version}</span></div>
              <div className="kv"><span>电话</span><span>{customer.phone_mask || "—"}</span></div>
              <div className="kv"><span>城市</span><span>{customer.city || "—"}</span></div>
            </div>
            <div className="dblock"><h4>5 条跟进建议</h4>
              {(customer.recommendations || []).map((t, i) => <div key={i} style={{ marginBottom: 6 }}><b>{i + 1}.</b> {t}</div>)}
            </div>
            <ReviewActions vote={vote} onVote={setVote} busy={rewriteBusy} msg={feedbackMsg} onRewrite={() => rewriteReview("customer", customer.customer_id || customer.viking_id)} />
          </div>
        </div>
      )}

      {voyage && (
        <div className="drawer on">
          <div className="drawer-h"><div><div className="id">{voyage.voyage_id}</div><div className="sub">航次复核 · {voyage.route_name || "—"} · {voyage.vessel_name || "—"}{voyage.corrected ? " · 已纠错" : ""}</div></div><span className="x" onClick={() => { setVoyage(null); setVote(""); setFeedbackMsg(""); }}>×</span></div>
          <div className="drawer-b">
            <div className="dblock"><h4>航次与库存</h4>
              <div className="kv"><span>开航</span><span>{day(voyage.sailing_date)}</span></div>
              <div className="kv"><span>总舱位</span><span>{num(voyage.vessel_inv_total_cabin ?? (Number(voyage.vessel_inv_sold_cabin || 0) + Number(voyage.vessel_inv_available_cabin || 0)))}</span></div>
              <div className="kv"><span>已订舱位</span><span>{num(voyage.vessel_inv_sold_cabin)}</span></div>
              <div className="kv"><span>剩余舱位</span><span>{num(voyage.vessel_inv_available_cabin)}</span></div>
              <div className="kv"><span>使用率</span><span>{pct(voyage.vessel_inv_occupancy_pct)}</span></div>
              <div className="kv"><span>建议价</span><span>{money(voyage.suggested_price_eur)}</span></div>
              <div className="kv"><span>预订行</span><span>{num(voyage.booking_rows)}</span></div>
            </div>
            <div className="dblock"><h4>7 / 30 / 60 / 90 天已订舱位</h4>
              <div className="kv"><span>7 天</span><span>{num(voyage.forecast_cabin_sold_7d)}</span></div>
              <div className="kv"><span>30 天</span><span>{num(voyage.forecast_cabin_sold_30d)}</span></div>
              <div className="kv"><span>60 天</span><span>{num(voyage.forecast_cabin_sold_60d)}</span></div>
              <div className="kv"><span>90 天</span><span>{num(voyage.forecast_cabin_sold_90d)}</span></div>
            </div>
            <div className="dblock"><h4>7 / 30 / 60 / 90 天每客收入（人民币）</h4>
              <div className="kv"><span>7 天</span><span>{money(voyage.forecast_ncr_by_pax_7d)}</span></div>
              <div className="kv"><span>30 天</span><span>{money(voyage.forecast_ncr_by_pax_30d)}</span></div>
              <div className="kv"><span>60 天</span><span>{money(voyage.forecast_ncr_by_pax_60d)}</span></div>
              <div className="kv"><span>90 天</span><span>{money(voyage.forecast_ncr_by_pax_90d)}</span></div>
            </div>
            <div className="dblock"><h4>5 条复核建议</h4>
              {(voyage.recommendations || []).map((t, i) => <div key={i} style={{ marginBottom: 6 }}><b>{i + 1}.</b> {t}</div>)}
            </div>
            <ReviewActions vote={vote} onVote={setVote} busy={rewriteBusy} msg={feedbackMsg} onRewrite={() => rewriteReview("voyage", voyage.voyage_id)} />
          </div>
        </div>
      )}

      {(explain || explainBusy) && (
        <div className="explain-mask on" onClick={(e) => { if (e.target === e.currentTarget) setExplain(null); }}>
          <div className="explain">
            <div className="explain-h"><div><div className="t">{explain?.title || "解释"}</div><div className="s">{explain?.sub || ""}</div></div><span className="x" style={{ cursor: "pointer", fontSize: 20, lineHeight: 1 }} onClick={() => setExplain(null)}>×</span></div>
            <div className="explain-b">
              {explain && <ExplainChart detail={explain} />}
              <div className="explain-pts">{(explain?.points || []).map((t, i) => <div key={i}><b>{i === 0 ? "业务解释：" : i === 1 ? "具体数据：" : "复核边界："}</b>{t}</div>)}</div>
            </div>
          </div>
        </div>
      )}
      {(pending > 0 || viewLoading) && <LoadingMark />}
    </div>
  );
}
