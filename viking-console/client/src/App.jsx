import { useEffect, useMemo, useState } from "react";
import { api, pct } from "./api.js";

const NAMES = {
  tower: "Control Tower",
  VikingID: "VikingID 身份中心",
  crm: "用户画像模型",
  agent: "坐席任务台",
  ml: "ML Model Tower",
  ml2: "ML Model Tower 2",
  ml3: "ML Model Tower 3",
  data: "数据需求清单",
  ncr: "NCR / AI 结果",
  sec: "安全管控塔",
  chat: "ChatBI 问数",
};

const NAV = [
  ["工作台", [["VikingID", "VikingID 身份中心"], ["crm", "用户画像模型"], ["data", "数据需求清单"], ["agent", "坐席任务台"]]],
  ["模型与治理", [["tower", "Control Tower"], ["ml", "ML Model Tower"], ["ml2", "ML Model Tower 2"], ["ml3", "ML Model Tower 3"], ["sec", "Security Tower"], ["ncr", "NCR / AI 结果"], ["chat", "ChatBI 问数"]]],
];

function Kpi({ lab, val, unit, chg, warn }) {
  return (
    <div className="card kpi">
      <div className="lab">{lab}</div>
      <div className="val">{val}<span> {unit}</span></div>
      <div className={`chg${warn ? " warn" : ""}`}>{chg}</div>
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
  const [models, setModels] = useState(null);
  const [ncr, setNcr] = useState(null);
  const [sec, setSec] = useState(null);
  const [tables, setTables] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [q, setQ] = useState("");
  const [chat, setChat] = useState([{ role: "a", text: "你好，我是 Viking Call Center+ 问数助手。所有数字来自 SQLite sample.db。" }]);
  const [wi, setWi] = useState({ horizon_days: 90, web_spend_k: 120, wecom_spend_k: 90, phone_spend_k: 60, buy_spend_k: 40, discount_pct: 8, early_bird_pct: 35 });
  const [wiOut, setWiOut] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    Promise.allSettled([api.health(), api.tower(), api.vikingid(), api.crm(), api.agent(), api.models(), api.ncr(), api.security(), api.tables()])
      .then((results) => {
        const val = (i) => (results[i].status === "fulfilled" ? results[i].value : null);
        const failed = results.filter((r) => r.status === "rejected").map((r) => r.reason?.message || "request failed");
        setHealth(val(0)); setTower(val(1)); setViking(val(2)); setCrm(val(3)); setAgent(val(4)); setModels(val(5)); setNcr(val(6)); setSec(val(7)); setTables(val(8));
        if (!val(1)) setError(failed[0] || "tower api failed");
        else if (failed.length) setError("");
      });
  }, []);

  useEffect(() => {
    api.whatif(wi).then(setWiOut).catch(() => {});
  }, [wi]);

  function go(v) {
    setView(v);
    history.replaceState(null, "", `#${v}`);
  }

  async function openCustomer(id) {
    if (!id) return;
    setCustomer(await api.customer(id));
  }

  async function ask(text) {
    const question = (text || q).trim();
    if (!question) return;
    setChat((c) => [...c, { role: "u", text: question }]);
    const ans = await api.ask(question);
    setChat((c) => [...c, { role: "a", text: ans.answer }]);
    setQ("");
  }

  const crmRows = useMemo(() => {
    const rows = crm?.rows || [];
    if (!search.trim()) return rows;
    return rows.filter((r) => String(r.viking_id).includes(search.trim()));
  }, [crm, search]);

  if (error) return <div className="err">无法连接数据库 API：{error}</div>;
  if (!tower) return <div className="loading">正在从 SQLite 加载控制台…</div>;

  return (
    <div className="app">
      <aside className="side">
        <div className="brand">
          <div className="brand-mark"><div className="brand-ico">V</div><div><div className="brand-name">Call Center+</div><div className="brand-sub">维京数据平台</div></div></div>
        </div>
        <div className="nav">
          {NAV.map(([cap, items]) => (
            <div key={cap}>
              <div className="nav-cap" style={{ marginTop: cap === "工作台" ? 0 : 14 }}>{cap}</div>
              {items.map(([id, label]) => (
                <div key={id} className={`nav-item${view === id ? " on" : ""}`} onClick={() => go(id)}>{label}</div>
              ))}
            </div>
          ))}
        </div>
        <div className="side-foot"><span className="dot"></span>SYS · ONLINE<br />数据刷新 <b>T+1 06:30</b><br />SQLite · {health?.dbPath?.split("/").slice(-2).join("/")}</div>
      </aside>
      <div className="main">
        <div className="top">
          <div className="crumb">Viking 数据平台&nbsp; /&nbsp; <b>{NAMES[view]}</b></div>
          <div className="top-right">
            <span className="pill"><span className="dot"></span>已连接 sample.db</span>
            <div className="search"><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索 VikingID / 客户" /></div>
            <div className="avatar">CC</div>
          </div>
        </div>
        <div className="content">
          {view === "tower" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">Control Tower · 经营总览</div><div className="page-sub">数字来自 Dim_Lead / _ML 与航次库存表</div></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="今日待跟进" val={tower.kpis.follow} unit="人" chg="来自 Dim_Lead" />
                <Kpi lab="高意向线索" val={tower.kpis.high} unit="人" chg="分类 6 / 高概率" />
                <Kpi lab="NCR 风险名单" val={tower.kpis.ncr} unit="人" chg="需今日复核" warn />
                <Kpi lab="接通率" val={pct(tower.kpis.connectRate)} unit="" chg="fact_aliyun_cdr_detail" />
              </div>
              <div className="grid g23 mb16">
                <div className="card"><div className="card-h"><div className="card-t">Customer Journey 漏斗</div></div>
                  <div className="card-b">
                    {tower.stages.map((s) => (
                      <div className="funnel-row" key={s.stage}><div className="funnel-lab"><b>{s.stage}</b></div><div className="funnel-track"><div className="funnel-fill" style={{ width: `${Math.max(8, (s.count / Math.max(tower.kpis.follow, 1)) * 100)}%` }}></div></div><div className="funnel-val"><b>{s.count}</b></div></div>
                    ))}
                  </div>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">渠道转化对比</div></div>
                  <div className="card-b">
                    {tower.channels.map((c) => (
                      <div className="barrow" key={c.channel}><div className="bl">{c.channel}</div><div className="bt"><div className="bf" style={{ width: `${Math.max(6, c.rate * 100)}%` }}></div></div><div className="bv">{pct(c.rate)}</div></div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">航次库存与缺口</div></div>
                <table><thead><tr><th>航次</th><th>船名</th><th>航线</th><th>已售</th><th>剩余</th><th>缺口</th><th>建议价</th></tr></thead>
                  <tbody>{tower.voyages.map((v) => (
                    <tr key={v.voyage_id}><td className="mono">{v.voyage_id}</td><td>{v.vessel_name}</td><td>{v.route_name}</td><td>{v.vessel_inv_sold_cabin}</td><td>{v.vessel_inv_available_cabin}</td><td>{v.vessel_inv_capacity_gap_cabin}</td><td>€{v.suggested_price_eur}</td></tr>
                  ))}</tbody></table>
              </div>
              <div className="card"><div className="card-h"><div className="card-t">今日重点</div></div>
                <table><thead><tr><th>VikingID</th><th>分类</th><th>阶段</th><th>状态</th><th>警示</th><th>概率</th></tr></thead>
                  <tbody>{tower.focus.map((r) => (
                    <tr key={r.viking_id} onClick={() => openCustomer(r.viking_id)}><td className="mono"><b>{r.viking_id}</b></td><td>{r.category_id} {r.category_name}</td><td className="stage">{r.stage}</td><td>{r.status_text}</td><td className="warncell">{r.alert_text}</td><td>{pct(r.ml_propensity_prob)}</td></tr>
                  ))}</tbody></table>
              </div>
            </section>
          )}

          {view === "VikingID" && viking && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">VikingID 身份中心</div><div className="page-sub">dim_vikingid_mapping · 挂起行不进模型</div></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="来源键总数" val={viking.total} unit="行" chg="mapping 表" />
                <Kpi lab="已合并" val={pct(viking.mergedRate)} unit="" chg={`${viking.merged} 行`} />
                <Kpi lab="挂起" val={viking.hold} unit="行" chg="不进模型" warn />
                <Kpi lab="源表" val="14" unit="张" chg="只读" />
              </div>
              <div className="card"><table><thead><tr><th>来源</th><th>原值</th><th>VikingID</th><th>冲突</th><th>清洗</th><th>阶段</th></tr></thead>
                <tbody>{viking.rows.map((r, i) => (
                  <tr key={i} onClick={() => openCustomer(r.viking_id)}><td>{r.source_type}</td><td className="mono">{r.source_mask}</td><td className="mono"><b>{r.viking_id || "—"}</b></td><td>{r.conflict_text}</td><td>{r.clean_action}</td><td>{r.stage || "—"}</td></tr>
                ))}</tbody></table></div>
            </section>
          )}

          {view === "crm" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">用户画像模型 · 动态分群</div><div className="page-sub">Dim_Lead + Dim_Lead_ML</div></div></div>
              <div className="card"><table><thead><tr><th>VikingID</th><th>电话</th><th>地址</th><th>分类</th><th>阶段</th><th>概率</th><th>警示</th></tr></thead>
                <tbody>{crmRows.map((r) => (
                  <tr key={r.viking_id} onClick={() => openCustomer(r.viking_id)}><td className="mono"><b>{r.viking_id}</b></td><td className="mono">{r.phone_mask}</td><td>{r.city}</td><td>{r.category_id} {r.category_name}</td><td className="stage">{r.stage}</td><td>{pct(r.ml_propensity_prob)}</td><td className="warncell">{r.alert_text}</td></tr>
                ))}</tbody></table></div>
            </section>
          )}

          {view === "agent" && agent && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">坐席任务台 · 今日优先跟进</div><div className="page-sub">dim_task_all_ML 按转化概率排序</div></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="待呼" val={agent.pending} unit="人" chg="任务表" />
                <Kpi lab="高意向" val={agent.high} unit="人" chg="分类 6" />
                <Kpi lab="NCR 风险" val={agent.ncr} unit="人" chg="需复核" warn />
                <Kpi lab="已接通" val={pct(tower.kpis.connectRate)} unit="" chg="CDR" />
              </div>
              <div className="card"><table><thead><tr><th>VikingID</th><th>电话</th><th>意向</th><th>分类</th><th>阶段</th><th>动作</th></tr></thead>
                <tbody>{agent.rows.map((r) => (
                  <tr key={r.task_id} onClick={() => openCustomer(r.viking_id)}><td className="mono"><b>{r.viking_id}</b></td><td className="mono">{r.phone_mask}</td><td>{pct(r.ml_propensity_prob)}</td><td>{r.segment_tag}</td><td>{r.stage} · {r.status_text}</td><td className="warncell">{r.alert_text} → {r.task_recommended_action || r.action_text}</td></tr>
                ))}</tbody></table></div>
            </section>
          )}

          {view === "ml" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Tower · 模型监控</div><div className="page-sub">ml_model_registry + 航次预测列</div></div></div>
              <div className="grid g3 mb16">
                {models.models.map((m) => (
                  <div className="card model" key={m.model_name}><div className="mh"><div className="mn">{m.model_name}</div><span className="badge b-green">{m.status}</span></div><div className="ma">{m.auc} <span>AUC</span></div><div className="md">{m.algo} · {m.note}</div><div className="meta"><span>v{m.model_version}</span><span>特征 {m.feature_count}</span><span>漂移 {m.drift_level}</span></div></div>
                ))}
              </div>
              <div className="card"><div className="card-h"><div className="card-t">航次 7/30/60/90 预测</div></div>
                <table><thead><tr><th>航次</th><th>7d</th><th>30d</th><th>60d</th><th>90d</th><th>使用率</th></tr></thead>
                  <tbody>{models.voyages.map((v) => (
                    <tr key={v.voyage_id}><td className="mono">{v.voyage_id}</td><td>{v.forecast_ncr_by_pax_7d}</td><td>{v.forecast_ncr_by_pax_30d}</td><td>{v.forecast_ncr_by_pax_60d}</td><td>{v.forecast_ncr_by_pax_90d}</td><td>{pct(v.vessel_inv_occupancy_pct)}</td></tr>
                  ))}</tbody></table>
              </div>
            </section>
          )}

          {view === "ml2" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Tower 2 · 验证与特征治理</div></div></div>
              <div className="grid g2">
                {models.validation.map((v) => (
                  <div className="card" key={v.metric_group}><div className="card-h"><div className="card-t">{v.metric_group} 结算</div></div>
                    <div className="card-b">
                      <div className="cm-grid">
                        <div className="cm-cell tp"><div className="cm-k">TP</div><div className="cm-v">{v.tp}</div></div>
                        <div className="cm-cell fp"><div className="cm-k">FP</div><div className="cm-v">{v.fp}</div></div>
                        <div className="cm-cell fn"><div className="cm-k">FN</div><div className="cm-v">{v.fn}</div></div>
                        <div className="cm-cell tn"><div className="cm-k">TN</div><div className="cm-v">{v.tn}</div></div>
                      </div>
                      <div className="cm-metrics"><span>精确率 <b>{pct(v.precision)}</b></span><span>召回率 <b>{pct(v.recall)}</b></span><span>F1 <b>{pct(v.f1)}</b></span></div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {view === "ml3" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ML Model Tower 3 · What-if</div><div className="page-sub">POST /api/console/whatif，结果写回 whatif_runs</div></div></div>
              <div className="card"><div className="card-b">
                <div className="wi-controls">
                  {[["web_spend_k", "官网留资投入（€k）", 300], ["wecom_spend_k", "企微导流投入（€k）", 300], ["phone_spend_k", "电话咨询投入（€k）", 300], ["buy_spend_k", "外部采买投入（€k）", 300], ["discount_pct", "促销强度（折扣 %）", 25], ["early_bird_pct", "早鸟套餐投放（% 覆盖）", 100]].map(([k, lab, max]) => (
                    <div className="wi-slider" key={k}><div className="wi-lab"><span>{lab}</span><span className="wi-val">{wi[k]}</span></div><input type="range" min="0" max={max} value={wi[k]} onChange={(e) => setWi({ ...wi, [k]: Number(e.target.value) })} /></div>
                  ))}
                </div>
                {wiOut && (
                  <div className="wi-out">
                    <div className="wi-kpi"><div className="k">仿真预测营收</div><div className="v">€{wiOut.revenue_ek}k</div></div>
                    <div className="wi-kpi"><div className="k">销量缺口（舱位）</div><div className="v warn">{wiOut.cabin_gap}</div></div>
                    <div className="wi-kpi"><div className="k">营销投入 ROI</div><div className="v good">{wiOut.roi}</div></div>
                    <div className="wi-kpi"><div className="k">较静态队列测算提升</div><div className="v good">{wiOut.lift_pct}%</div></div>
                  </div>
                )}
                {wiOut && <div className="wi-rec">{wiOut.recommendation}</div>}
              </div></div>
            </section>
          )}

          {view === "ncr" && ncr && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">NCR / AI 结果闭合</div><div className="page-sub">转化窗口来自 Dim_Lead_ML</div></div></div>
              <div className="card"><table><thead><tr><th>窗口</th><th>转化率</th><th>样本</th></tr></thead>
                <tbody>{ncr.windows.map((w) => <tr key={w.window}><td>{w.window} 天</td><td>{pct(w.rate)}</td><td>{w.sample}</td></tr>)}</tbody></table></div>
            </section>
          )}

          {view === "sec" && sec && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">安全管控塔</div><div className="page-sub">dim_event_ML 外部事件 β</div></div></div>
              <div className="grid g2">
                <div className="card"><div className="card-h"><div className="card-t">外部事件</div></div>
                  <table><thead><tr><th>事件</th><th>β</th><th>置信度</th></tr></thead>
                    <tbody>{sec.events.map((e) => <tr key={e.title}><td>{e.title}</td><td>{e.event_beta_signed}</td><td>{e.event_confidence}</td></tr>)}</tbody></table>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">访问留痕</div></div><div className="card-b">{sec.audit.map((a) => <div className="tl" key={a.ts + a.action}><b>{a.ts}</b>{a.actor} · {a.action}</div>)}</div></div>
              </div>
            </section>
          )}

          {view === "data" && tables && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">数据需求清单 · 当前库表</div><div className="page-sub">{tables.dbPath}</div></div></div>
              <div className="card"><table><thead><tr><th>表名</th><th>行数</th></tr></thead>
                <tbody>{tables.tables.map((t) => <tr key={t.name}><td className="mono">{t.name}</td><td>{t.rows}</td></tr>)}</tbody></table></div>
            </section>
          )}

          {view === "chat" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">ChatBI · 自然语言问数</div><div className="page-sub">GET /api/console/genie/ask · SQL-backed</div></div></div>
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
          <div className="drawer-h"><div><div className="id">{customer.viking_id}</div><div className="sub">客户 360 · 来自 sample.db</div></div><span className="x" onClick={() => setCustomer(null)}>×</span></div>
          <div className="drawer-b">
            <div className="dblock"><h4>身份与标签</h4>
              <div className="kv"><span>阶段</span><span>{customer.stage_pred}</span></div>
              <div className="kv"><span>转化概率</span><span>{pct(customer.ml_propensity_prob)}</span></div>
              <div className="kv"><span>Go / NoGo</span><span>{customer.ml_go_nogo}</span></div>
              <div className="kv"><span>模型</span><span>{customer.ml_model_name} v{customer.ml_model_version}</span></div>
            </div>
            <div className="dblock"><h4>5 条跟进建议</h4>
              {customer.recommendations.map((t, i) => <div key={i} style={{ marginBottom: 6 }}><b>{i + 1}.</b> {t}</div>)}
            </div>
            <button className="btn primary" style={{ width: "100%", marginBottom: 8 }} onClick={async () => { await api.feedback({ viking_id: customer.viking_id, verdict: "yes" }); setFeedbackMsg("已记录 Yes"); }}>Yes</button>
            <button className="btn" style={{ width: "100%" }} onClick={async () => { await api.feedback({ viking_id: customer.viking_id, verdict: "fix", note: "需要复核" }); setFeedbackMsg("已记录 Fix it"); }}>Fix it</button>
            {feedbackMsg && <div className="note" style={{ marginTop: 10 }}>{feedbackMsg}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
