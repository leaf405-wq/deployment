import { useEffect, useMemo, useState } from "react";
import { api, loadConsole, pct } from "./api.js";

const NAMES = {
  tower: "经营总览",
  VikingID: "VikingID 身份中心",
  crm: "用户画像模型",
  agent: "坐席任务台",
  ml: "预测监控",
  ml2: "预测验证",
  ml3: "销量仿真",
  data: "数据需求清单",
  ncr: "NCR 结果",
  sec: "安全管控",
  chat: "问数",
};

const NAV = [
  ["工作台", [["VikingID", "VikingID 身份中心"], ["crm", "用户画像模型"], ["data", "数据需求清单"], ["agent", "坐席任务台"]]],
  ["经营与治理", [["tower", "经营总览"], ["ml", "预测监控"], ["ml2", "预测验证"], ["ml3", "销量仿真"], ["sec", "安全管控"], ["ncr", "NCR 结果"], ["chat", "问数"]]],
];

function num(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return n ?? "—";
  return v.toLocaleString("zh-CN");
}

function day(value) {
  return String(value || "").slice(0, 10) || "—";
}

function money(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return Math.round(v).toLocaleString("zh-CN");
}

function LineChart({ labels, series }) {
  const width = 400;
  const height = 190;
  const pad = { l: 36, r: 12, t: 12, b: 28 };
  const values = series.flatMap((s) => s.values.map((v) => Number(v) || 0));
  const max = Math.max(...values, 0.01);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const x = (i) => pad.l + (i * (width - pad.l - pad.r)) / Math.max(labels.length - 1, 1);
  const y = (v) => pad.t + (1 - ((Number(v) || 0) - min) / span) * (height - pad.t - pad.b);
  return (
    <svg className="chart-svg" viewBox={`0 0 ${width} ${height}`}>
      {[0, 0.5, 1].map((t) => {
        const yy = pad.t + t * (height - pad.t - pad.b);
        return <line key={t} x1={pad.l} x2={width - pad.r} y1={yy} y2={yy} stroke="#E6EDF3" />;
      })}
      {series.map((s) => (
        <polyline
          key={s.name}
          fill="none"
          stroke={s.color}
          strokeWidth="2.2"
          points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
        />
      ))}
      {labels.map((lab, i) => (
        <text key={lab} x={x(i)} y={height - 8} textAnchor="middle" fontSize="10" fill="#7A8897">{lab}</text>
      ))}
    </svg>
  );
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
  const [chat, setChat] = useState([{ role: "a", text: "你好，可以问渠道转化、客户分层、NCR 风险或跟进优先级。数字来自 S3 十四张表入库后的业务库。" }]);
  const [wi, setWi] = useState({ horizon_days: 90, web_spend_k: 120, wecom_spend_k: 90, phone_spend_k: 60, buy_spend_k: 40, discount_pct: 8, early_bird_pct: 35 });
  const [wiOut, setWiOut] = useState(null);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [crmSort, setCrmSort] = useState("");
  const [crmBusy, setCrmBusy] = useState(false);
  const [idFilter, setIdFilter] = useState("全部");
  const [demo, setDemo] = useState(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [live, setLive] = useState(true);

  useEffect(() => {
    loadConsole()
      .then((data) => {
        setHealth(data.health); setTower(data.tower); setViking(data.viking); setCrm(data.crm); setAgent(data.agent); setModels(data.models); setNcr(data.ncr); setSec(data.sec); setTables(data.tables); setDemo(data.demo); setLive(data.live);
      })
      .catch((err) => setError(err.message || "load failed"));
  }, []);

  async function refreshDemo() {
    setDemoBusy(true);
    try {
      if (live) setDemo(await api.demo(true));
      else setDemo(await fetch("/demo-snapshot.json").then((r) => r.json()));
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
    api.whatif(wi).then(setWiOut).catch(() => {});
  }, [wi, live, demo]);

  useEffect(() => {
    const handle = setTimeout(() => {
      if (!live) return;
      setCrmBusy(true);
      api.crm({ q: search, stage: stageFilter, category: categoryFilter, sort: crmSort }).then(setCrm).catch(() => {}).finally(() => setCrmBusy(false));
    }, 250);
    return () => clearTimeout(handle);
  }, [search, stageFilter, categoryFilter, crmSort, live]);

  async function refreshCrm() {
    setCrmBusy(true);
    try {
      setCrm(await api.crm({ q: search, stage: stageFilter, category: categoryFilter, sort: crmSort, refresh: true }));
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
    setCustomer(await api.customer(id));
  }

  async function ask(text) {
    const question = (text || q).trim();
    if (!question) return;
    setChat((c) => [...c, { role: "u", text: question }]);
    const ans = live
      ? await api.ask(question)
      : { answer: `Demo 快照：线索 ${demo?.kpis.leads ?? "—"}，高意向 ${demo?.kpis.high ?? "—"}，90 天转化 ${pct(demo?.windows?.[3]?.rate)}。` };
    setChat((c) => [...c, { role: "a", text: ans.answer }]);
    setQ("");
  }

  const crmRows = useMemo(() => crm?.rows || [], [crm]);

  if (error) return <div className="err">无法连接业务库 API：{error}</div>;
  if (!tower) return <div className="loading">正在从 S3 业务库加载控制台…</div>;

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
                <div key={id} className={`nav-item${view === id ? " on" : ""}`} onClick={() => go(id)}>{label}</div>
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
          {view === "tower" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">经营总览</div><div className="page-sub">{demo ? `${live ? "图形来自" : "快照来自"} ${demo.source} · ${demo.analyzed_at}` : "正在读取 S3 Demo 目录"}</div></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="待跟进线索" val={demo?.kpis.leads ?? tower.kpis.follow} unit="人" chg="Demo/Dim_Lead_ML" />
                <Kpi lab="高意向线索" val={demo?.kpis.high ?? tower.kpis.high} unit="人" chg="转化概率 ≥ 75%" />
                <Kpi lab="NCR 风险名单" val={demo?.kpis.ncr ?? tower.kpis.ncr} unit="人" chg="需今日复核" warn />
                <Kpi lab="接通率" val={pct(demo?.kpis.connect_rate ?? tower.kpis.connectRate)} unit="" chg="Demo 通话结果" />
              </div>
              {demo && (
                <div className="grid g2 mb16">
                  <div className="card"><div className="card-h"><div className="card-t">7 / 30 / 60 / 90 天转化<small>Demo/Dim_Lead_ML</small></div></div>
                    <div className="card-b">
                      <div className="chart-legend"><span><i style={{ background: "#2E4C70" }}></i>平均转化概率</span></div>
                      <LineChart labels={demo.windows.map((w) => `${w.window}天`)} series={[{ name: "转化", color: "#2E4C70", values: demo.windows.map((w) => w.rate) }]} />
                      <div className="chart-stat">90 天平均 <b>{pct(demo.windows[3]?.rate)}</b></div>
                    </div>
                  </div>
                  <div className="card"><div className="card-h"><div className="card-t">航次收入预测<small>Demo 行程结果表</small></div></div>
                    <div className="card-b">
                      <div className="chart-legend"><span><i style={{ background: "#B8860B" }}></i>每客预测收入</span></div>
                      <LineChart labels={demo.forecast.map((w) => `${w.window}天`)} series={[{ name: "收入", color: "#B8860B", values: demo.forecast.map((w) => w.ncr) }]} />
                      <div className="chart-stat">舱位使用率 <b>{pct(demo.kpis.occupancy)}</b> · 待售 <b>{num(demo.kpis.available_cabins)}</b></div>
                    </div>
                  </div>
                </div>
              )}
              <div className="grid g23 mb16">
                <div className="card"><div className="card-h"><div className="card-t">客户阶段分布</div></div>
                  <div className="card-b">
                    {(demo?.stages || tower.stages).map((s) => (
                      <div className="funnel-row" key={s.stage}><div className="funnel-lab"><b>{s.stage}</b></div><div className="funnel-track"><div className="funnel-fill" style={{ width: `${Math.max(8, (s.count / Math.max(demo?.kpis.leads || tower.kpis.follow, 1)) * 100)}%` }}></div></div><div className="funnel-val"><b>{num(s.count)}</b></div></div>
                    ))}
                  </div>
                </div>
                <div className="card"><div className="card-h"><div className="card-t">渠道转化对比</div></div>
                  <div className="card-b">
                    {(demo?.channels || tower.channels).map((c) => (
                      <div className="barrow" key={c.channel}><div className="bl">{c.channel}</div><div className="bt"><div className="bf" style={{ width: `${Math.max(6, (c.rate || 0) * 100)}%` }}></div></div><div className="bv">{pct(c.rate)}</div></div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="card mb16"><div className="card-h"><div className="card-t">航次库存与缺口</div></div>
                <table><thead><tr><th>航次</th><th>日期</th><th>航线</th><th>已订舱位</th><th>剩余舱位</th><th>待售缺口</th><th>建议价</th></tr></thead>
                  <tbody>{tower.voyages.map((v) => (
                    <tr key={`${v.voyage_id}-${v.sailing_date}`}><td className="mono">{v.voyage_id || "—"}</td><td>{day(v.sailing_date)}</td><td>{v.route_name || "—"}</td><td>{num(v.vessel_inv_sold_cabin)}</td><td>{num(v.vessel_inv_available_cabin)}</td><td>{num(v.vessel_inv_capacity_gap_cabin)}</td><td>{Number(v.suggested_price_eur) > 100000 ? "—" : money(v.suggested_price_eur)}</td></tr>
                  ))}</tbody></table>
              </div>
              <div className="card"><div className="card-h"><div className="card-t">今日重点</div></div>
                <table><thead><tr><th>线索编号</th><th>分类</th><th>阶段</th><th>状态</th><th>城市</th><th>概率</th></tr></thead>
                  <tbody>{tower.focus.map((r) => (
                    <tr key={r.customer_id} onClick={() => openCustomer(r.customer_id)}><td className="mono"><b>{r.customer_id}</b></td><td>{r.segment_tag}</td><td className="stage">{r.stage_pred}</td><td>{r.status_text}</td><td>{r.city}</td><td>{pct(r.ml_propensity_prob)}</td></tr>
                  ))}</tbody></table>
              </div>
            </section>
          )}

          {view === "VikingID" && viking && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">VikingID 身份中心 · 归并规则</div><div className="page-sub">先合成一个人，再写三类标签。护照优先关联最早账号，多手机号临时归并，补齐证件后拆分。</div></div></div>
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
              <div className="card mb16"><div className="card-h"><div className="card-t">清洗四步</div></div>
                <div className="card-b"><div className="steps">
                  <div className="step"><div className="n">01 / 认人</div><div className="t">收成一个 VikingID</div><div className="d">手机、微信、档案号和行程编号归到同一个人。</div></div>
                  <div className="step"><div className="n">02 / 冲突</div><div className="t">临时归并，待强身份拆分</div><div className="d">没有强标识时先挂在已有编号上，补齐证件后再拆分。</div></div>
                  <div className="step"><div className="n">03 / 挂起</div><div className="t">身份键不齐先挂起</div><div className="d">没有手机、微信和档案号的行先挂起，不新建第二个人。</div></div>
                  <div className="step"><div className="n">04 / 每天重刷</div><div className="t">全量合并后开放</div><div className="d">冲突未写完的行不进入跟进名单。</div></div>
                </div></div>
              </div>
              <div className="grid g23">
                <div className="card"><div className="card-h"><div className="card-t">后台名单 · 一行一个来源键</div>
                  <div className="chips" style={{ margin: 0 }}>{["全部", "已合并", "挂起"].map((name) => <span key={name} className={`chip${idFilter === name ? " on" : ""}`} onClick={() => setIdFilter(name)}>{name}</span>)}</div>
                </div>
                  <table><thead><tr><th>来源</th><th>原值</th><th>VikingID</th><th>冲突</th><th>清洗</th><th>三类标签</th><th>阶段</th></tr></thead>
                    <tbody>{(viking.rows || []).filter((r) => idFilter === "全部" || r.merge_status === idFilter).map((r, i) => (
                      <tr key={`${r.viking_id}-${r.source_type}-${i}`} onClick={() => openCustomer(r.viking_id)}><td>{r.source_type}</td><td className="mono">{r.source_mask}</td><td className="mono"><b>{r.viking_id}</b></td><td>{r.conflict_text}</td><td>{r.clean_action}</td><td><span className="badge b-gold">{r.tag_class}</span></td><td>{r.stage}</td></tr>
                    ))}</tbody></table>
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
              <div className="page-head"><div><div className="page-title">用户画像模型 · 动态分群</div><div className="page-sub">8 个动态页 · 7 个 Journey · 事实标签 + S1–S7 维度标签 · 内容读取 s3://viking-dbx-s3/Demo/{crmBusy ? " · 正在读取" : ""}</div></div>
                <div className="head-actions"><button className="btn" onClick={downloadCrm}>下载今日名单</button><button className="btn" onClick={refreshCrm}>重读 Demo</button><button className="btn primary" onClick={() => setCrmSort("alert")}>按警示排序</button></div></div>
              <div className="card mb16"><div className="card-b" style={{ padding: "12px 16px" }}>
                <div className="chips">
                  <span className={`chip${!stageFilter ? " on" : ""}`} onClick={() => setStageFilter("")}>全部阶段</span>
                  {[["S1", "获客"], ["S2", "互动"], ["S3", "资格"], ["S4", "报价"], ["S5", "预订"], ["S6", "履约"], ["S7", "挽回"]].map(([id, label]) => (
                    <span key={id} className={`chip${stageFilter === id ? " on" : ""}`} onClick={() => setStageFilter(id)}>{id} {label}</span>
                  ))}
                </div>
                <div className="chips" style={{ margin: 0 }}>
                  <span className={`chip${!categoryFilter ? " on" : ""}`} onClick={() => setCategoryFilter("")}>全部细分</span>
                  {[["1", "复购家庭"], ["2", "首航客人"], ["3", "履约在途"], ["4", "付款风险"], ["5", "服务问题"], ["6", "高意向"], ["7", "沉默 ≥30 天"], ["8", "取消挽回"]].map(([id, label]) => (
                    <span key={id} className={`chip${categoryFilter === id ? " on" : ""}`} onClick={() => setCategoryFilter(id)}><span className="num">{id}</span>{label}</span>
                  ))}
                </div>
              </div></div>
              <div className="card mb16"><div className="card-h"><div className="card-t">标签体系与核心客群画像（数据锚定）<small>事实标签 + S1–S7 维度标签 + 历史行为；以数据统计结果为准，不预设主观分类</small></div><button className="btn" onClick={() => go("data")}>数据需求清单 →</button></div>
                <div className="card-b grid g3">
                  <div><div className="badge b-navy">事实与画像标签</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>城市来自 Dim_Lead_ML.city，市场和年龄段来自 dim_passenger_ML。客群结论以 Demo 统计为准。</div></div>
                  <div><div className="badge b-gold">S1–S7 维度标签</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>阶段读取 Dim_Lead_ML.stage_pred，分类结合 segment_tag、ncr_risk_score、报价和投诉结果。</div></div>
                  <div><div className="badge b-green">输出边界</div><div style={{ fontSize: 11.5, color: "var(--body)", marginTop: 7, lineHeight: 1.7 }}>本页输出分层和跟进建议，不直接执行外呼或营销动作。</div></div>
                </div>
              </div>
              <div className="grid g23">
                <div className="card"><div className="card-h"><div className="card-t">今天要联系的人<small>电话 / 邮件 / 地址 / 分类 / 阶段 / 状态 / 警示</small></div><span className="tiny">{crm?.source || "Demo"}</span></div>
                  <table><thead><tr><th>VikingID</th><th>电话</th><th>邮件</th><th>地址</th><th>分类</th><th>阶段</th><th>状态</th><th>警示</th></tr></thead>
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
                </div>
                <div className="card"><div className="card-h"><div className="card-t">一个人 · 一个 VikingID<small>8 页分类</small></div></div><div className="card-b">
                  {(crm?.categories || []).map((c) => (
                    <div className="kv" key={c.category_id || c.category}><span><span className="num" style={{ fontFamily: "Consolas", color: "#B8860B", marginRight: 6 }}>{c.category_id}</span>{c.category?.replace(/^\d+\s/, "")}</span><span>{num(c.count)} 人</span></div>
                  ))}
                  <div className="note" style={{ marginTop: 14 }}>名单按 Demo 结果表字段匹配：VikingID 用 white_id，电话用 mobile_phone，阶段用 stage_pred，警示用报价跟进和付款状态。14 张 Demo 表里没有邮箱字段，所以邮件列为空。</div>
                </div></div>
              </div>
            </section>
          )}

          {view === "agent" && agent && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">坐席任务台 · 今日优先跟进</div><div className="page-sub">按线索意向和风险排序，意向得分来自线索结果，不再使用同一任务分</div></div></div>
              <div className="grid g4 mb16">
                <Kpi lab="待呼任务" val={agent.pending} unit="条" chg="未开始" />
                <Kpi lab="高意向" val={agent.high} unit="人" chg="意向 ≥ 75%" />
                <Kpi lab="NCR 风险" val={agent.ncr} unit="人" chg="需复核" warn />
                <Kpi lab="已接通" val={agent.connected} unit="通" chg="通话明细" />
              </div>
              <div className="card"><div className="card-h"><div className="card-t">坐席任务清单</div></div>
                <table><thead><tr><th>优先</th><th>VikingID</th><th>电话</th><th>意向得分</th><th>分类</th><th>阶段 / 状态</th><th>NCR 风险</th><th>警示与动作</th></tr></thead>
                  <tbody>{agent.rows.map((r) => (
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
              </div>
            </section>
          )}

          {view === "ml" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">预测监控</div><div className="page-sub">评分版本、区分度与航次预测</div></div></div>
              <div className="grid g3 mb16">
                {models.models.map((m) => (
                  <div className="card model" key={m.score_name}><div className="mh"><div className="mn">{m.score_name}</div><span className="badge b-green">{m.status}</span></div><div className="ma">{m.metric_value} <span>{m.metric_name}</span></div><div className="md">{m.note}</div><div className="meta"><span>v{m.version}</span><span>特征 {m.feature_count}</span><span>漂移 {m.drift_level}</span></div></div>
                ))}
              </div>
              {demo && (
                <div className="grid g2 mb16">
                  <div className="card"><div className="card-h"><div className="card-t">近期航次收入预测</div></div>
                    <div className="card-b">
                      <LineChart
                        labels={demo.voyage_series.map((v) => String(v.sailing_date).slice(5, 10))}
                        series={[
                          { name: "7天", color: "#2E4C70", values: demo.voyage_series.map((v) => v.ncr_7d) },
                          { name: "90天", color: "#B8860B", values: demo.voyage_series.map((v) => v.ncr_90d) },
                        ]}
                      />
                      <div className="chart-legend"><span><i style={{ background: "#2E4C70" }}></i>7 天</span><span><i style={{ background: "#B8860B" }}></i>90 天</span></div>
                    </div>
                  </div>
                  <div className="card"><div className="card-h"><div className="card-t">逐月存续与流失</div></div>
                    <div className="card-b">
                      <LineChart labels={demo.tenure.map((_, i) => `M${i + 1}`)} series={[{ name: "存续", color: "#2E7D5B", values: demo.tenure }]} />
                      <div className="chart-legend"><span><i style={{ background: "#2E7D5B" }}></i>逐月存续</span></div>
                      <LineChart labels={demo.churn.map((_, i) => `M${i + 1}`)} series={[{ name: "流失", color: "#B4472F", values: demo.churn }]} />
                      <div className="chart-legend"><span><i style={{ background: "#B4472F" }}></i>逐月流失</span></div>
                    </div>
                  </div>
                </div>
              )}
              <div className="card"><div className="card-h"><div className="card-t">航次 7/30/60/90 预测</div></div>
                <table><thead><tr><th>航次</th><th>7天</th><th>30天</th><th>60天</th><th>90天</th><th>使用率</th></tr></thead>
                  <tbody>{models.voyages.map((v) => (
                    <tr key={v.voyage_id}><td className="mono">{v.voyage_id}</td><td>{Number(v.forecast_ncr_by_pax_7d || 0).toFixed(0)}</td><td>{Number(v.forecast_ncr_by_pax_30d || 0).toFixed(0)}</td><td>{Number(v.forecast_ncr_by_pax_60d || 0).toFixed(0)}</td><td>{Number(v.forecast_ncr_by_pax_90d || 0).toFixed(0)}</td><td>{pct(v.vessel_inv_occupancy_pct)}</td></tr>
                  ))}</tbody></table>
              </div>
            </section>
          )}

          {view === "ml2" && models && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">预测验证</div><div className="page-sub">用线索实际转化核对评分结果</div></div></div>
              <div className="grid g2">
                {models.validation.map((v) => (
                  <div className="card" key={v.metric_group}><div className="card-h"><div className="card-t">{v.metric_group} 结算</div></div>
                    <div className="card-b">
                      <div className="cm-grid">
                        <div className="cm-cell tp"><div className="cm-k">判对且转化</div><div className="cm-v">{v.tp}</div></div>
                        <div className="cm-cell fp"><div className="cm-k">判高但未转化</div><div className="cm-v">{v.fp}</div></div>
                        <div className="cm-cell fn"><div className="cm-k">判低但已转化</div><div className="cm-v">{v.fn}</div></div>
                        <div className="cm-cell tn"><div className="cm-k">判低且未转化</div><div className="cm-v">{v.tn}</div></div>
                      </div>
                      <div className="cm-metrics"><span>精确率 <b>{pct(v.precision)}</b></span><span>召回率 <b>{pct(v.recall)}</b></span><span>综合 <b>{pct(v.f1)}</b></span></div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {view === "ml3" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">销量仿真</div><div className="page-sub">调整投入后重算营收、缺口与回报，结果只供复核</div></div></div>
              <div className="card"><div className="card-b">
                <div className="wi-controls">
                  {[["web_spend_k", "官网留资投入", 300], ["wecom_spend_k", "企微导流投入", 300], ["phone_spend_k", "电话咨询投入", 300], ["buy_spend_k", "外部采买投入", 300], ["discount_pct", "促销强度（折扣 %）", 25], ["early_bird_pct", "早鸟套餐投放（% 覆盖）", 100]].map(([k, lab, max]) => (
                    <div className="wi-slider" key={k}><div className="wi-lab"><span>{lab}</span><span className="wi-val">{wi[k]}</span></div><input type="range" min="0" max={max} value={wi[k]} onChange={(e) => setWi({ ...wi, [k]: Number(e.target.value) })} /></div>
                  ))}
                </div>
                {wiOut && (
                  <div className="wi-out">
                    <div className="wi-kpi"><div className="k">仿真预测营收</div><div className="v">{num(wiOut.revenue_ek)} 千</div></div>
                    <div className="wi-kpi"><div className="k">销量缺口（舱位）</div><div className="v warn">{num(wiOut.cabin_gap)}</div></div>
                    <div className="wi-kpi"><div className="k">投入回报</div><div className="v good">{wiOut.roi}</div></div>
                    <div className="wi-kpi"><div className="k">较静态测算提升</div><div className="v good">{wiOut.lift_pct}%</div></div>
                  </div>
                )}
                {wiOut && <div className="wi-rec">{wiOut.recommendation}</div>}
              </div></div>
            </section>
          )}

          {view === "ncr" && ncr && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">NCR 结果</div><div className="page-sub">转化窗口来自 Demo 结果表，高风险 {num(demo?.kpis.ncr ?? ncr.risk)} 人</div></div></div>
              <div className="card"><table><thead><tr><th>窗口</th><th>转化率</th><th>样本</th></tr></thead>
                <tbody>{(demo?.windows || ncr.windows).map((w) => <tr key={w.window}><td>{w.window} 天</td><td>{pct(w.rate)}</td><td>{num(demo?.kpis.leads ?? w.sample)}</td></tr>)}</tbody></table></div>
              {demo && (
                <div className="card" style={{ marginTop: 16 }}><div className="card-h"><div className="card-t">转化窗口曲线</div></div>
                  <div className="card-b"><LineChart labels={demo.windows.map((w) => `${w.window}天`)} series={[{ name: "转化", color: "#2E4C70", values: demo.windows.map((w) => w.rate) }]} /></div>
                </div>
              )}
            </section>
          )}

          {view === "sec" && sec && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">安全管控</div><div className="page-sub">活动事件影响与访问留痕</div></div></div>
              <div className="grid g2">
                <div className="card"><div className="card-h"><div className="card-t">活动事件</div></div>
                  <table><thead><tr><th>事件</th><th>影响系数</th><th>置信度</th></tr></thead>
                    <tbody>{(demo?.events || sec.events).map((e, i) => <tr key={`${e.title}-${i}`}><td>{e.title}</td><td>{e.beta ?? e.event_beta_signed}</td><td>{e.confidence ?? e.event_confidence}</td></tr>)}</tbody></table>
                  {demo && <div className="card-b"><Bars rows={demo.events.map((e) => ({ ...e, mag: Math.abs(Number(e.beta) || 0) }))} labelKey="title" valueKey="mag" format={(v) => Number(v).toFixed(2)} /></div>}
                </div>
                <div className="card"><div className="card-h"><div className="card-t">访问留痕</div></div><div className="card-b">{sec.audit.map((a) => <div className="tl" key={a.ts + a.action}><b>{a.ts}</b>{a.actor} · {a.action}</div>)}</div></div>
              </div>
            </section>
          )}

          {view === "data" && tables && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">数据需求清单 · 当前库表</div><div className="page-sub">源表来自 s3://viking-dbx-s3，结果写入 Demo/。下方对象清单直接读取 Demo 目录。</div></div></div>
              {demo && (
                <div className="card mb16"><div className="card-h"><div className="card-t">Demo 目录对象</div></div>
                  <table><thead><tr><th>对象</th><th>大小</th><th>更新时间</th></tr></thead>
                    <tbody>{demo.objects.map((o) => <tr key={o.key}><td className="mono">{o.key}</td><td>{num(o.size)}</td><td>{o.last_modified}</td></tr>)}</tbody></table>
                </div>
              )}
              <div className="card"><table><thead><tr><th>表名</th><th>行数</th><th>位置</th></tr></thead>
                <tbody>{tables.tables.map((t) => <tr key={t.name}><td className="mono">{t.name}</td><td>{t.rows}</td><td className="mono">{t.s3_key || "本地业务库"}</td></tr>)}</tbody></table></div>
            </section>
          )}

          {view === "chat" && (
            <section className="view on">
              <div className="page-head"><div><div className="page-title">问数</div><div className="page-sub">问题由业务库查询回答</div></div></div>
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
          <div className="drawer-h"><div><div className="id">{customer.customer_id || customer.viking_id}</div><div className="sub">客户详情 · 来自 S3 业务库</div></div><span className="x" onClick={() => setCustomer(null)}>×</span></div>
          <div className="drawer-b">
            <div className="dblock"><h4>身份与标签</h4>
              <div className="kv"><span>阶段</span><span>{customer.stage_pred}</span></div>
              <div className="kv"><span>转化概率</span><span>{pct(customer.ml_propensity_prob)}</span></div>
              <div className="kv"><span>跟进建议</span><span>{customer.ml_go_nogo}</span></div>
              <div className="kv"><span>评分版本</span><span>{customer.ml_model_name} v{customer.ml_model_version}</span></div>
              <div className="kv"><span>电话</span><span>{customer.phone_mask || "—"}</span></div>
              <div className="kv"><span>城市</span><span>{customer.city || "—"}</span></div>
            </div>
            <div className="dblock"><h4>5 条跟进建议</h4>
              {(customer.recommendations || []).map((t, i) => <div key={i} style={{ marginBottom: 6 }}><b>{i + 1}.</b> {t}</div>)}
            </div>
            <button className="btn primary" style={{ width: "100%", marginBottom: 8 }} onClick={async () => { await api.feedback({ customer_id: customer.customer_id, verdict: "yes" }); setFeedbackMsg("已记录 Yes"); }}>Yes</button>
            <button className="btn" style={{ width: "100%" }} onClick={async () => { await api.feedback({ customer_id: customer.customer_id, verdict: "fix", note: "需要复核" }); setFeedbackMsg("已记录 Fix it"); }}>Fix it</button>
            {feedbackMsg && <div className="note" style={{ marginTop: 10 }}>{feedbackMsg}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
