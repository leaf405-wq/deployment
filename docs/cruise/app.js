import { EXAMPLE_FILES, analyze, erSvg, label, tableFromCsv } from "./lib.js";
import { GLOSSARY, MODULES, UI } from "./copy.js";

const state = {
  lang: localStorage.getItem("aida-cruise-lang") === "en" ? "en" : "zh",
  tables: [],
  result: null,
  module: "feedback_sentiment",
  preview: "",
  gloss: "",
  loading: false,
  error: "",
  explain: "off",
  explainData: null,
};

const main = document.querySelector("#main");
const gloss = document.querySelector("#gloss");

function text() {
  return UI[state.lang];
}

function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function rich(source) {
  return String(source)
    .split(/\[\[([a-z_]+)\]\]/g)
    .map((part, index) => {
      if (index % 2 === 0) return esc(part);
      const item = GLOSSARY[part];
      const name = item ? item[state.lang][0] : part;
      return `<button type="button" class="term" data-term="${part}">${esc(name)}</button>`;
    })
    .join("");
}

function money(value) {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(state.lang === "en" ? "en-US" : "zh-CN", { maximumFractionDigits: 0 }).format(Math.round(value));
}

function pct(value) {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(1)}%`;
}

function fixed(value, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function toneWord(code) {
  const ui = text();
  if (code === "pos") return ui.pos;
  if (code === "neg") return ui.neg;
  return ui.mid;
}

function named(kind, value) {
  return esc(label(kind, value, state.lang));
}

function recompute() {
  state.result = analyze(state.tables);
  if (!state.tables.some((table) => table.name === state.preview)) state.preview = state.tables[0]?.name || "";
}

function grid(headers, rows) {
  const head = headers.map((cell) => `<th>${cell}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function kpis(items) {
  return `<div class="kpis">${items
    .map((item) => `<div class="kpi"><span>${item.term ? rich(`[[${item.term}]]`) : esc(item.label)}</span><strong>${esc(item.value)}</strong></div>`)
    .join("")}</div>`;
}

function bars(rows) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return `<div class="bars">${rows
    .map(
      (row) => `<div class="bar-row"><span>${esc(row.label)}</span><span class="track"><span style="width:${(row.value / max) * 100}%"></span></span><b>${esc(row.display)}</b></div>`,
    )
    .join("")}</div>`;
}

function missing(block) {
  const ui = text();
  const fields = (block.missing || []).map((field) => `<li>${esc(field)}</li>`).join("");
  return `<p>${esc(ui.notReady)}</p><h3>${esc(ui.need)}</h3><ul>${fields}</ul>`;
}

function feedbackView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const words = state.lang === "en" ? block.words.POS_EN : block.words.POS_ZH;
  const bad = state.lang === "en" ? block.words.NEG_EN : block.words.NEG_ZH;
  const method =
    state.lang === "en"
      ? "Sentiment is a [[lexicon]] on the English sentence. [[nps]] bands are separate. The agreement rate is the share of surveys where the word list and the NPS band land on the same side."
      : "情绪按中文句子的[[lexicon]]计数。[[nps]]分组另行计算。一致比例是词表和 NPS 落在同一侧的问卷占比。";
  const topics = block.topics
    .map((topic) => {
      const width = topic.n || 1;
      return `<div class="stack-row"><span>${named("topic", topic.topic)}</span><span class="stack" title="${esc(ui.surveys)} ${topic.n}"><i class="pos" style="width:${(topic.pos / width) * 100}%"></i><i class="mid" style="width:${(topic.mid / width) * 100}%"></i><i class="neg" style="width:${(topic.neg / width) * 100}%"></i></span><b>${fixed(topic.nps, 1)}</b></div>`;
    })
    .join("");
  const sampleTable = (rows) =>
    grid(
      [ui.topics, "NPS", ui.tone, ui.comment],
      rows.map((row) => [
        named("topic", row.topic),
        String(row.nps),
        esc(toneWord(state.lang === "en" ? row.lexEn : row.lex)),
        esc(state.lang === "en" ? row.comment_en : row.comment_zh),
      ]),
    );
  return `
    <p class="method">${rich(method)}</p>
    <p class="words"><b>${esc(ui.wordsPos)}</b> ${esc(words.join(state.lang === "en" ? ", " : "、"))}</p>
    <p class="words"><b>${esc(ui.wordsNeg)}</b> ${esc(bad.join(state.lang === "en" ? ", " : "、"))}</p>
    ${kpis([
      { label: ui.surveys, value: String(block.total) },
      { label: ui.pos, value: pct(block.pos / block.total) },
      { label: ui.neg, value: pct(block.neg / block.total) },
      { label: ui.agree, value: pct(block.agreeRate) },
    ])}
    <h3>${esc(ui.topics)}</h3>
    <div class="legend"><i class="pos"></i>${esc(ui.pos)} <i class="mid"></i>${esc(ui.mid)} <i class="neg"></i>${esc(ui.neg)} · NPS</div>
    <div class="stacks">${topics}</div>
    <h3>${esc(ui.samplesLow)}</h3>
    ${sampleTable(block.low.slice(0, 4))}
    <h3>${esc(ui.samplesHigh)}</h3>
    ${sampleTable(block.high.slice(0, 4))}
  `;
}

function sailingLine(row) {
  const ui = text();
  const ship = label("ship_name", row.ship_name, state.lang);
  const dest = label("destination", row.destination, state.lang);
  const forecast =
    row.forecastOcc == null
      ? state.lang === "en"
        ? "Historical pace is under 8 percent, so final occupancy is not projected."
        : "历史节奏低于 8%，不回推最终上座率。"
      : state.lang === "en"
        ? `Projected occupancy is ${pct(row.forecastOcc)}.`
        : `回推上座率为 ${pct(row.forecastOcc)}。`;
  const nps = row.nps == null ? "—" : fixed(row.nps, 1);
  const fare = Number.isFinite(row.fare) ? money(row.fare) : "—";
  if (state.lang === "en") {
    return `${ship} departs ${row.depart_date} for ${dest}. ${row.booked} cabins are booked out of ${Math.round(row.capacity)}. Current occupancy is ${pct(row.occ)}, ${row.lead} days ahead. Historical pace at ${row.bucket} days is ${pct(row.hist)}. ${forecast} Average booked fare is ${fare} yuan. Mean NPS is ${nps}.`;
  }
  return `${ship} 于 ${row.depart_date} 前往${dest}。已订 ${row.booked} 舱，可售 ${Math.round(row.capacity)} 舱。当前上座率 ${pct(row.occ)}，提前 ${row.lead} 天。${row.bucket} 天档的历史节奏是 ${pct(row.hist)}。${forecast}已订舱平均票价 ${fare} 元，问卷 NPS 均值 ${nps}。`;
}

function paceView(block, mode) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    mode === "note"
      ? state.lang === "en"
        ? "Folder name: genai_forcast. The sentences below are fixed. The blanks are filled from [[cutoff]], [[occupancy]], and [[pace]]. No text model is called."
        : "目录名 genai_forcast。下面的句子是固定的，空位填[[cutoff]]、[[occupancy]]和[[pace]]。不调用文本模型。"
      : state.lang === "en"
        ? "Final occupancy is current [[occupancy]] divided by historical [[pace]] at the nearest day bucket, and capped at 99 percent. Buckets under 8 percent are left blank."
        : "最终[[occupancy]] = 当前上座率 / 最接近天数档的历史[[pace]]，上限 99%。节奏低于 8% 的档不回推。";
  if (!block.future.length) return `<p class="method">${rich(method)}</p><p>${esc(ui.noFuture)}</p>`;
  if (mode === "note") {
    const cards = block.future.map((row) => `<article><h3>${esc(row.sailing_id)}</h3><p>${esc(sailingLine(row))}</p></article>`).join("");
    return `<p class="method">${rich(method)}</p><div class="notes">${cards}</div>`;
  }
  const buckets = Object.entries(block.pace).map(([day, value]) => [esc(day), pct(value)]);
  const paceLabel = state.lang === "en" ? `${block.past} sailed departures` : `${block.past} 个已出发航次`;
  return `
    <p class="method">${rich(method)}</p>
    <p class="meta">${rich("[[cutoff]]")} ${esc(block.cutoff)} · ${esc(paceLabel)}</p>
    ${bars(block.future.map((row) => ({ label: `${row.sailing_id} ${row.depart_date}`, value: row.forecastOcc || 0, display: pct(row.forecastOcc) })))}
    ${grid(
      [ui.depart, ui.ship, ui.dest, ui.lead, ui.current, ui.hist, ui.finalOcc],
      block.future.map((row) => [
        esc(row.depart_date),
        esc(label("ship_name", row.ship_name, state.lang)),
        named("destination", row.destination),
        esc(String(row.lead)),
        pct(row.occ),
        pct(row.hist),
        pct(row.forecastOcc),
      ]),
    )}
    <h3>${esc(ui.paceTable)}</h3>
    ${grid([ui.days, esc(GLOSSARY.occupancy[state.lang][0])], buckets)}
  `;
}

function churnView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? `[[cutoff]] is ${block.cutoff}. [[churn]] uses ${block.horizon} as the 300-day line. [[repurchase]] r is ${pct(block.r)} (${block.returned} of ${block.base}). [[ltv]] uses that r. [[loyalty]] is read from the guest file.`
      : `[[cutoff]]为 ${block.cutoff}。[[churn]]以 ${block.horizon} 为 300 天分界。[[repurchase]] r = ${pct(block.r)}（${block.base} 人中的 ${block.returned} 人）。[[ltv]]使用这个 r。[[loyalty]]直接读客人表。`;
  return `
    <p class="method">${rich(method)}</p>
    ${kpis([
      { term: "cutoff", value: block.cutoff },
      { label: ui.eligible, value: String(block.eligible) },
      { term: "churn", value: pct(block.rate) },
      { term: "repurchase", value: pct(block.r) },
      { label: ui.total, value: money(block.medianTotal) },
    ])}
    ${grid(
      [ui.tier, ui.eligible, ui.rate],
      block.tiers.map((row) => [named("loyalty_tier", row.tier), String(row.eligible), pct(row.eligible ? row.churned / row.eligible : NaN)]),
    )}
    <h3>${esc(ui.total)}</h3>
    ${grid(
      [ui.guest, ui.tier, ui.trips, ui.historical, ui.forward, ui.total, ui.lost],
      block.top.map((row) => [
        esc(row.guest_id),
        named("loyalty_tier", row.tier),
        String(row.trips),
        money(row.spend),
        money(row.forward),
        money(row.total),
        esc(row.lost ? ui.lost : ui.active),
      ]),
    )}
  `;
}

function segmentView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? `[[segment]] rules, in order, for guests with a non-cancelled booking. 1. Promo group: one booking, agency or OTA, and a promo code. 2. Repeat family: two or more people on the same [[household]], and at least two bookings. 3. High-spend repeat: at least two bookings and spend at or above ${money(block.p75)} yuan, the 75th percentile. 4. Silent first cruise: one booking, latest departure on or before ${block.silentLine}. 5. High-cabin first cruise: one booking in a balcony or suite. 6. Everyone else is regular.`
      : `有未取消预订的客人按顺序进入[[segment]]。1. 促销团客：1 次预订，渠道为旅行社或 OTA，且有促销代码。2. 家庭重复：同一[[household]]至少 2 人，且本人至少 2 次。3. 高消费重复：至少 2 次，消费不低于 ${money(block.p75)} 元（75 分位）。4. 沉默首航：1 次预订，最近出发不晚于 ${block.silentLine}。5. 高舱首航：1 次预订，舱型为阳台或套房。6. 其余为常规。`;
  return `
    <p class="method">${rich(method)}</p>
    ${kpis([
      { label: ui.count, value: String(block.active) },
      { label: ui.p75, value: money(block.p75) },
    ])}
    ${bars(block.rows.map((row) => ({ label: label("segment", row.id, state.lang), value: row.count, display: String(row.count) })))}
    ${grid(
      [ui.folder, ui.count, ui.avgSpend, ui.trips],
      block.rows.map((row) => [esc(label("segment", row.id, state.lang)), String(row.count), money(row.spend / row.count), fixed(row.trips / row.count, 2)]),
    )}
  `;
}

function pricingView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? "Folder name: redkite_pricing. Past sailings in the same region are split by [[elasticity]]. Nightly fare is average cabin fare divided by nights. Sailings with fewer than 8 bookings are left out."
      : "目录名 redkite_pricing。同一航区已出发航次按[[elasticity]]对照。每晚票价 = 平均舱位票价 / 晚数。预订少于 8 笔的航次不进入。";
  return `
    <p class="method">${rich(method)}</p>
    ${grid(
      [ui.region, ui.n, ui.low, ui.high, ui.slope, ui.r2],
      block.regions.map((row) =>
        row.enough
          ? [named("region", row.region), String(row.n), `${money(row.lowFare)} · ${pct(row.lowOcc)}`, `${money(row.highFare)} · ${pct(row.highOcc)}`, fixed(row.slope, 2), fixed(row.r2, 2)]
          : [named("region", row.region), String(row.n), esc(ui.few), "—", "—", "—"],
      ),
    )}
    <h3>${esc(ui.nightly)}</h3>
    ${grid(
      [ui.depart, ui.region, ui.dest, ui.nightly, ui.current],
      block.sailings.map((row) => [esc(row.depart_date), named("region", row.region), named("destination", row.destination), money(row.nightly), pct(row.occ)]),
    )}
  `;
}

function mediaView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? `[[mmm]] on ${block.weeks} weeks, fitted by [[ols]]. Spend enters as 10,000 yuan. [[contribution]] is coefficient × average weekly spend in that unit. [[adstock]] is not applied. Fit is ${fixed(block.r2, 2)}.`
      : `[[mmm]]使用 ${block.weeks} 周，用[[ols]]拟合。花费按万元进入方程。[[contribution]] = 系数 × 周均花费（万元）。未做[[adstock]]。拟合优度 ${fixed(block.r2, 2)}。`;
  const ordered = [...block.rows].sort((a, b) => b.contribution - a.contribution);
  return `
    <p class="method">${rich(method)}</p>
    ${bars(ordered.map((row) => ({ label: label("channel", row.channel, state.lang), value: Math.max(0, row.contribution), display: fixed(row.contribution, 1) })))}
    ${grid(
      [ui.channel, ui.meanSpend, ui.beta, esc(GLOSSARY.contribution[state.lang][0])],
      ordered.map((row) => [named("channel", row.channel), money(row.meanSpend), fixed(row.beta, 2), fixed(row.contribution, 1)]),
    )}
  `;
}

function salesView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? `Each future week is the average fare of the last 8 fitted weeks, ${money(block.level)} yuan. [[mape]] on the fitted weeks, using the prior 8 weeks as the prediction, is ${pct(block.mape)}. Weeks after ${block.matureCut} stay out of the fit.`
      : `往后每一周都取最近 8 个拟合周的平均票款 ${money(block.level)} 元。拟合周上，用前 8 周均值作预测，[[mape]]为 ${pct(block.mape)}。${block.matureCut} 之后的周不进入拟合。`;
  const max = Math.max(...block.history.map((row) => row.actual), ...block.forecast.map((row) => row.amount), 1);
  const history = block.history
    .map(
      (row) => `<div class="bar-row ${row.mature ? "" : "is-tail"}"><span>${esc(row.week)}</span><span class="track"><span style="width:${(row.actual / max) * 100}%"></span></span><b>${money(row.actual)}</b></div>`,
    )
    .join("");
  const forecast = block.forecast
    .map(
      (row) => `<div class="bar-row is-forecast"><span>${esc(row.week)}</span><span class="track"><span style="width:${(row.amount / max) * 100}%"></span></span><b>${money(row.amount)}</b></div>`,
    )
    .join("");
  return `
    <p class="method">${rich(method)}</p>
    ${kpis([
      { term: "mape", value: pct(block.mape) },
      { label: ui.level, value: money(block.level) },
    ])}
    <h3>${esc(ui.actual)}</h3>
    <p class="meta">${esc(ui.tail)}</p>
    <div class="bars">${history}</div>
    <h3>${esc(ui.forecast)}</h3>
    <div class="bars">${forecast}</div>
  `;
}

function entityView(block) {
  if (!block.ready) return missing(block);
  const ui = text();
  const method =
    state.lang === "en"
      ? "[[entity]] matches on [[household]] only. The review list is not a merge."
      : "[[entity]]只按[[household]]归并。待核对名单不合并。";
  return `
    <p class="method">${rich(method)}</p>
    ${kpis([
      { label: ui.households, value: String(block.households) },
      { label: ui.multi, value: String(block.multi) },
      { label: ui.candidates, value: String(block.candidateGroups) },
    ])}
    ${grid(
      [ui.house, ui.home, ui.members, ui.shared, ui.spend],
      block.shown.map((row) => [esc(`${row.household_id} · ${row.ids.join(" ")}`), named("home_region", row.region), String(row.members), String(row.shared), money(row.spend)]),
    )}
    <h3>${esc(ui.candidates)}</h3>
    <p class="meta">${esc(ui.candidateDek)}</p>
    ${grid(
      [ui.home, ui.age, ui.tier, ui.year, ui.households, ui.guest],
      block.candidates.map((row) => [
        named("home_region", row.region),
        esc(row.age),
        named("loyalty_tier", row.tier),
        esc(row.year),
        String(row.households),
        esc(row.ids.join(" ")),
      ]),
    )}
  `;
}

function moduleBody() {
  const result = state.result;
  if (!result) return "";
  const id = state.module;
  if (id === "feedback_sentiment") return feedbackView(result.feedback);
  if (id === "genai_forcast") return paceView(result.pace, "note");
  if (id === "demand_forecast") return paceView(result.pace, "table");
  if (id === "churn_ltv") return churnView(result.churn);
  if (id === "customer_segmentation") return segmentView(result.segments);
  if (id === "redkite_pricing") return pricingView(result.pricing);
  if (id === "media_mix_modeling") return mediaView(result.media);
  if (id === "sales_forecast") return salesView(result.sales);
  if (id === "customer_er") return entityView(result.entity);
  return "";
}

function importBlock() {
  const ui = text();
  const chips = state.tables
    .map(
      (table) => `<li><b>${esc(table.name)}</b><span>${table.rows.length} ${esc(ui.rows)} · ${table.columns.length} ${esc(ui.cols)}</span><button type="button" data-remove="${esc(table.name)}">${esc(ui.remove)}</button></li>`,
    )
    .join("");
  const preview = state.tables.find((table) => table.name === state.preview);
  const previewHtml = preview
    ? `<label class="preview-pick">${esc(ui.preview)} <select id="preview">${state.tables
        .map((table) => `<option value="${esc(table.name)}"${table.name === preview.name ? " selected" : ""}>${esc(table.name)}</option>`)
        .join("")}</select></label>${grid(preview.columns.map(esc), preview.rows.slice(0, 8).map((row) => preview.columns.map((column) => esc(row[column]))))}`
    : `<p>${esc(ui.empty)}</p>`;
  return `
    <section>
      <h2>${esc(ui.importTitle)}</h2>
      <div class="drop">
        <p>${esc(ui.drop)}</p>
        <label class="file">${esc(ui.choose)}<input id="files" type="file" accept=".csv,text/csv" multiple></label>
        <button type="button" id="example" ${state.loading ? "disabled" : ""}>${esc(state.loading ? ui.loading : ui.example)}</button>
        <button type="button" id="clear">${esc(ui.clear)}</button>
      </div>
      ${state.error ? `<p class="error">${esc(ui.loadError)}</p>` : ""}
      <ul class="chips">${chips}</ul>
      ${previewHtml}
    </section>
  `;
}

function diagramBlock() {
  const ui = text();
  const schema = state.result?.schema || { nodes: [], edges: [] };
  const svg = erSvg(schema);
  const edges = schema.edges.length
    ? `<ul class="edges">${schema.edges.map((edge) => `<li>${esc(edge.from)}.${esc(edge.column)} → ${esc(edge.to)}</li>`).join("")}</ul>`
    : `<p>${esc(state.tables.length ? ui.noEdges : ui.empty)}</p>`;
  const noPk = schema.nodes.filter((node) => !node.pk).map((node) => `${esc(node.name)}：${esc(ui.noPk)}`);
  const householdGap = schema.nodes.some((node) => node.columns.includes("household_id")) && !schema.nodes.some((node) => node.name === "household");
  const image = state.lang === "en" ? "er_diagram_a4_en.svg" : "er_diagram_a4.svg";
  return `
    <section class="diagrams">
      <div>
        <h2>${rich("[[er]]")}</h2>
        <p class="meta">${esc(ui.erDek)}</p>
        <div class="er-live">${svg || `<p>${esc(ui.empty)}</p>`}</div>
        <h3>${esc(ui.edges)}</h3>
        ${edges}
        ${noPk.length ? `<p class="meta">${noPk.join(" · ")}</p>` : ""}
        ${householdGap ? `<p class="meta">${rich(state.lang === "en" ? "guest.household_id has no household table in this import. See [[household]]." : "这次导入里，guest.household_id 没有对应的家庭表。见[[household]]。")}</p>` : ""}
      </div>
      <div>
        <h2>${esc(ui.idealTitle)}</h2>
        <p class="meta">${esc(ui.idealDek)}</p>
        <a class="ideal" href="${image}"><img src="${image}" alt="${esc(ui.idealAlt)}"></a>
        <p><a href="${image}">${esc(ui.openSvg)}</a></p>
      </div>
    </section>
  `;
}

function explainPanel() {
  const ui = text();
  if (state.explain === "loading") return `<div class="explain"><p>${esc(ui.explainLoading)}</p></div>`;
  if (state.explain === "error") return `<div class="explain"><p class="error">${esc(ui.explainError)}</p></div>`;
  if (state.explain !== "on" || !state.explainData) return "";
  const block = state.explainData[state.module]?.[state.lang];
  if (!block) return "";
  const steps = block.steps
    .map((step) => `<li><h3>${esc(step.h)}</h3>${step.p.split("\n\n").map((para) => `<p>${rich(para)}</p>`).join("")}</li>`)
    .join("");
  return `<article class="explain"><p>${rich(block.lead)}</p><ol>${steps}</ol></article>`;
}

function folderBlock() {
  const ui = text();
  const options = MODULES.map(
    ([id, zh, en]) => `<option value="${id}"${id === state.module ? " selected" : ""}>${id} · ${esc(state.lang === "en" ? en : zh)}</option>`,
  ).join("");
  const terms = Object.keys(GLOSSARY)
    .map((id) => `<button type="button" class="term" data-term="${id}">${esc(GLOSSARY[id][state.lang][0])}</button>`)
    .join("");
  const explainLabel = state.explain === "loading" ? ui.explaining : state.explain === "on" ? ui.explainHide : ui.explain;
  return `
    <section>
      <label class="folder">${esc(ui.folder)} <select id="module">${options}</select></label>
      <div class="explain-row">
        <button type="button" id="explain" aria-expanded="${state.explain === "on" ? "true" : "false"}" ${state.explain === "loading" ? "disabled" : ""}>${esc(explainLabel)}</button>
        <p class="meta">${esc(ui.explainDek)}</p>
      </div>
      ${explainPanel()}
      <div class="module">${moduleBody()}</div>
      <h2>${esc(ui.terms)}</h2>
      <p class="meta">${esc(ui.termsDek)}</p>
      <div class="term-index">${terms}</div>
    </section>
  `;
}

function render() {
  const ui = text();
  const scrollY = window.scrollY;
  document.documentElement.lang = state.lang === "en" ? "en" : "zh-CN";
  document.title = state.lang === "en" ? "Adora cruises · data warehouse" : "爱达邮轮 · 数据仓库";
  document.querySelector("#path").textContent = ui.path;
  document.querySelector("#title").textContent = ui.title;
  document.querySelector("#dek").textContent = ui.dek;
  document.querySelectorAll("[data-set-lang]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.setLang === state.lang));
  });
  main.innerHTML = `<p class="note">${esc(ui.note)}</p>${importBlock()}${diagramBlock()}${folderBlock()}`;
  renderGloss();
  window.scrollTo(0, scrollY);
}

function renderGloss() {
  const ui = text();
  if (!state.gloss || !GLOSSARY[state.gloss]) {
    gloss.hidden = true;
    gloss.innerHTML = "";
    return;
  }
  const [name, body] = GLOSSARY[state.gloss][state.lang];
  gloss.hidden = false;
  gloss.innerHTML = `<button type="button" id="gloss-close">${esc(ui.close)}</button><h2>${esc(name)}</h2><p>${esc(body)}</p>`;
}

async function loadExample() {
  state.loading = true;
  state.error = "";
  render();
  try {
    const tables = [];
    for (const name of EXAMPLE_FILES) {
      const response = await fetch(`data/${name}`);
      if (!response.ok) throw new Error(name);
      tables.push(tableFromCsv(name, await response.text()));
    }
    state.tables = tables;
    recompute();
  } catch {
    state.error = "load";
    state.tables = [];
    state.result = null;
  } finally {
    state.loading = false;
    render();
  }
}

async function ingestFiles(fileList) {
  const next = [...state.tables];
  for (const file of fileList) {
    if (!file.name.toLowerCase().endsWith(".csv")) continue;
    const table = tableFromCsv(file.name, await file.text());
    const index = next.findIndex((item) => item.name === table.name);
    if (index >= 0) next[index] = table;
    else next.push(table);
  }
  state.tables = next;
  state.error = "";
  recompute();
  render();
}

document.body.addEventListener("click", (event) => {
  const lang = event.target.closest("[data-set-lang]");
  if (lang) {
    state.lang = lang.dataset.setLang;
    localStorage.setItem("aida-cruise-lang", state.lang);
    render();
    return;
  }
  const term = event.target.closest("[data-term]");
  if (term) {
    state.gloss = state.gloss === term.dataset.term ? "" : term.dataset.term;
    renderGloss();
    return;
  }
  if (event.target.id === "gloss-close") {
    state.gloss = "";
    renderGloss();
    return;
  }
  if (event.target.id === "explain") {
    if (state.explain === "on") {
      state.explain = "off";
      render();
      return;
    }
    if (state.explainData) {
      state.explain = "on";
      render();
      return;
    }
    state.explain = "loading";
    render();
    import("./explain.js")
      .then((mod) => {
        state.explainData = mod.EXPLAIN;
        state.explain = "on";
        render();
      })
      .catch(() => {
        state.explain = "error";
        render();
      });
    return;
  }
  if (event.target.id === "example") {
    loadExample();
    return;
  }
  if (event.target.id === "clear") {
    state.tables = [];
    state.result = analyze([]);
    state.preview = "";
    state.error = "";
    render();
    return;
  }
  const remove = event.target.closest("[data-remove]");
  if (remove) {
    state.tables = state.tables.filter((table) => table.name !== remove.dataset.remove);
    recompute();
    render();
  }
});

document.body.addEventListener("change", (event) => {
  if (event.target.id === "module") {
    state.module = event.target.value;
    render();
  } else if (event.target.id === "preview") {
    state.preview = event.target.value;
    render();
  } else if (event.target.id === "files") {
    ingestFiles(event.target.files);
  }
});

document.body.addEventListener("dragover", (event) => {
  if (event.target.closest(".drop")) event.preventDefault();
});

document.body.addEventListener("drop", (event) => {
  if (!event.target.closest(".drop")) return;
  event.preventDefault();
  ingestFiles(event.dataTransfer.files);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.gloss) {
    state.gloss = "";
    renderGloss();
  }
});

render();
loadExample();
