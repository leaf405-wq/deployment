export function num(value) {
  if (value == null) return null;
  const text = String(value).trim().replace(/,/g, "");
  if (!text || text === "-" || text === "--") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function prettyTime(raw) {
  if (!raw) return null;
  const text = String(raw).trim();
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  if (compact) {
    return `${compact[2]}-${compact[3]} ${compact[4]}:${compact[5]}:${compact[6]}`;
  }
  const dated = text.match(/^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2}:\d{2}:\d{2})$/);
  if (dated) return `${dated[2]}-${dated[3]} ${dated[4]}`;
  const packed = text.match(/^(\d{4})[-/](\d{2})[-/](\d{2})[ T](\d{2})(\d{2})(\d{2})$/);
  if (packed) return `${packed[2]}-${packed[3]} ${packed[4]}:${packed[5]}:${packed[6]}`;
  const clock = text.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (clock) return `${clock[1]}:${clock[2]}:${clock[3]}`;
  return text;
}

export function chooseDigits(group, price) {
  if (price == null || !Number.isFinite(price)) return 2;
  const abs = Math.abs(price);
  if (group === "fx") return abs >= 50 ? 2 : 4;
  if (group === "crypto") return abs >= 1 ? 2 : 5;
  if (group.startsWith("fut-") && abs < 200) return 3;
  if (abs < 10) return 3;
  return 2;
}

export function downsample(values, max = 40) {
  const points = (values || []).filter((n) => typeof n === "number" && Number.isFinite(n));
  if (points.length <= max) return points;
  const out = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i += 1) out.push(points[Math.round(i * step)]);
  return out;
}

function amountFromCombo(field) {
  if (!field || !String(field).includes("/")) return null;
  const parts = String(field).split("/");
  return num(parts[2]);
}

export function parseTencentBlock(code, raw) {
  if (!raw) return null;
  if (code.startsWith("hf_")) {
    const f = raw.split(",");
    const price = num(f[0]);
    const prev = num(f[7]);
    if (price == null) return null;
    return {
      code,
      feedName: (f[13] || "").trim() || null,
      price,
      prev,
      open: num(f[8]),
      high: num(f[4]),
      low: num(f[5]),
      change: prev == null ? null : price - prev,
      changePercent: num(f[1]) ?? (prev ? ((price - prev) / prev) * 100 : null),
      time: prettyTime(`${f[12] || ""} ${f[6] || ""}`.trim()),
    };
  }

  const f = raw.split("~");
  if (code.startsWith("s_")) {
    const price = num(f[3]);
    const change = num(f[4]);
    if (price == null) return null;
    return {
      code,
      feedName: f[1] || null,
      feedSymbol: f[2] || null,
      price,
      change,
      changePercent: num(f[5]),
      prev: change == null ? null : price - change,
    };
  }

  if (code.startsWith("wh")) {
    const price = num(f[3]);
    if (price == null) return null;
    return {
      code,
      feedName: f[1] || null,
      feedSymbol: f[2] || null,
      price,
      open: num(f[6]),
      high: num(f[8]),
      low: num(f[9]),
      change: num(f[12]),
      changePercent: num(f[13]),
      time: prettyTime(f[5]),
    };
  }

  const price = num(f[3]);
  if (price == null) return null;
  return {
    code,
    feedName: f[1] || null,
    feedSymbol: f[2] || null,
    price,
    prev: num(f[4]),
    open: num(f[5]),
    volume: num(f[6]),
    time: prettyTime(f[30]),
    change: num(f[31]),
    changePercent: num(f[32]),
    high: num(f[33]),
    low: num(f[34]),
    amount: amountFromCombo(f[35]),
  };
}

export function parseTencentDocument(text) {
  const out = [];
  for (const line of String(text).split(";")) {
    const trimmed = line.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    let key = trimmed.slice(0, eq).trim();
    if (key.startsWith("v_")) key = key.slice(2);
    if (!key || key.includes("none_match")) continue;
    let raw = trimmed.slice(eq + 1).trim();
    if (raw.startsWith('"') && raw.endsWith('"')) raw = raw.slice(1, -1);
    const quote = parseTencentBlock(key, raw);
    if (quote) out.push(quote);
  }
  return out;
}

function sinaChange(price, prev) {
  if (price == null || prev == null || prev === 0) return { change: null, changePercent: null };
  const change = price - prev;
  return { change, changePercent: (change / prev) * 100 };
}

export function parseSinaBlock(code, raw) {
  if (!raw) return null;
  const f = raw.split(",");
  if (!f[0]) return null;
  const commodity = /[\u4e00-\u9fff]/.test(f[0]);
  if (commodity) {
    const price = num(f[8]);
    const prev = num(f[10]);
    if (price == null || price === 0) return null;
    return {
      code,
      feedName: f[0].replace(/连续$/, "").trim(),
      price,
      prev,
      open: num(f[2]),
      high: num(f[3]),
      low: num(f[4]),
      ...sinaChange(price, prev),
      volume: num(f[14]),
      oi: num(f[13]),
      time: prettyTime(`${f[17] || ""} ${f[1] || ""}`.trim()),
    };
  }

  const price = num(f[3]);
  const prev = num(f[13]);
  const feedName = (f[f.length - 1] || "").replace(/连续$/, "").trim();
  if (price == null || price === 0 || !feedName) return null;
  return {
    code,
    feedName,
    price,
    prev,
    open: num(f[0]),
    high: num(f[1]),
    low: num(f[2]),
    ...sinaChange(price, prev),
    volume: num(f[4]),
    oi: num(f[6]),
    time: prettyTime(`${f[36] || ""} ${f[37] || ""}`.trim()),
  };
}

function parseSinaWorld(code, raw) {
  if (!raw) return null;
  const f = raw.split(",");
  const price = num(f[1]);
  if (price == null || price === 0) return null;
  return {
    code,
    feedName: (f[0] || "").trim() || null,
    price,
    change: num(f[2]),
    changePercent: num(f[3]),
    open: num(f[8]),
    prev: num(f[9]),
    high: num(f[10]),
    low: num(f[11]),
    time: prettyTime(`${f[6] || ""} ${f[7] || ""}`.trim()),
  };
}

export function parseSinaDocument(text) {
  const out = [];
  for (const line of String(text).split(";")) {
    const trimmed = line.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    let key = trimmed.slice(0, eq).trim();
    const mark = "hq_str_";
    const at = key.indexOf(mark);
    if (at >= 0) key = key.slice(at + mark.length);
    let raw = trimmed.slice(eq + 1).trim();
    if (raw.startsWith('"') && raw.endsWith('"')) raw = raw.slice(1, -1);
    let quote = null;
    if (key.startsWith("b_")) quote = parseSinaWorld(key, raw);
    else if (key.startsWith("hf_")) quote = parseTencentBlock(key, raw);
    else quote = parseSinaBlock(key, raw);
    if (quote) out.push(quote);
  }
  return out;
}

export function parseYahooPayload(json) {
  if (!json || typeof json !== "object") return { ok: false, quotes: [] };
  if (json.spark?.error || json.finance?.error) return { ok: false, quotes: [] };
  const quotes = [];
  for (const [symbol, item] of Object.entries(json)) {
    if (!item || typeof item !== "object" || typeof item.fulldayPrice !== "number") continue;
    const close = downsample(item.close, 40);
    quotes.push({
      symbol,
      price: item.fulldayPrice,
      change: num(item.fulldayChange),
      changePercent: num(item.fulldayChangePercent),
      prev: num(item.previousClose ?? item.chartPreviousClose),
      high: close.length ? Math.max(...close) : null,
      low: close.length ? Math.min(...close) : null,
      spark: close,
    });
  }
  return { ok: quotes.length > 0, quotes };
}

export function pointsFromMinute(json, code) {
  const rows = json?.data?.[code]?.data?.data;
  if (!Array.isArray(rows)) return [];
  const points = [];
  for (const row of rows) {
    const price = num(String(row).split(" ")[1]);
    if (price != null && price !== 0) points.push(price);
  }
  return downsample(points, 48);
}
