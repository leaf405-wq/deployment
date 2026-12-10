import iconv from "iconv-lite";
import { catalog, groups } from "./catalog.mjs";
import { fetchHeadlines } from "./news.mjs";
import {
  chooseDigits,
  num,
  parseSinaDocument,
  parseTencentDocument,
  parseYahooPayload,
  pointsFromMinute,
} from "./parse.mjs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const quotes = new Map();
const trails = new Map();
const refreshed = { fast: null, world: null, futures: null, minute: null };
const problems = new Map();
const busy = new Set();
let headlines = [];
let started = false;

const EUROPE_EASTMONEY = {
  "eu-stoxx": "100.SX5E",
  "eu-dax": "100.GDAXI",
  "eu-cac": "100.FCHI",
  "eu-ftse": "100.FTSE",
  "eu-aex": "100.AEX",
  "eu-smi": "100.SSMI",
  "eu-ibex": "100.IBEX",
  "eu-omx": "100.OMXSPI",
  "eu-bfx": "100.BFX",
  "eu-atx": "100.ATX",
  "eu-mib": "100.MIB",
};

function sourceLabel(entry) {
  if (entry.primary === "okx") return "OKX";
  if (entry.primary === "sina" && String(entry.code).startsWith("b_")) return "新浪财经";
  if (entry.primary === "sina") return "新浪期货";
  if (entry.primary === "yahoo") return "Yahoo Finance";
  return "腾讯行情";
}

function blank(entry) {
  return {
    id: entry.id,
    name: entry.name,
    symbol: entry.symbol,
    venue: entry.venue,
    group: entry.group,
    featured: Boolean(entry.featured),
    seal: entry.seal || "",
    flag: entry.flag || "",
    digits: 2,
    price: null,
    change: null,
    changePercent: null,
    open: null,
    high: null,
    low: null,
    prev: null,
    volume: null,
    amount: null,
    oi: null,
    time: null,
    spark: [],
    sparkKind: "none",
    source: sourceLabel(entry),
  };
}

for (const entry of catalog) quotes.set(entry.id, blank(entry));

function pushTrail(id, price) {
  const arr = trails.get(id) || [];
  arr.push(price);
  if (arr.length > 42) arr.shift();
  trails.set(id, arr);
  return arr.slice();
}

function apply(entry, patch, { sparkOnly = false } = {}) {
  const prev = quotes.get(entry.id) || blank(entry);
  const next = { ...prev };
  if (!sparkOnly) {
    for (const key of [
      "price",
      "change",
      "changePercent",
      "open",
      "high",
      "low",
      "prev",
      "volume",
      "amount",
      "oi",
      "time",
    ]) {
      if (patch[key] != null) next[key] = patch[key];
    }
    if (patch.price != null) next.digits = chooseDigits(entry.group, patch.price);
    next.source = sourceLabel(entry);
  }
  if (patch.spark?.length) {
    next.spark = patch.spark;
    next.sparkKind = "intraday";
  } else if (prev.sparkKind === "intraday") {
    next.spark = prev.spark;
  } else if (!sparkOnly && patch.price != null) {
    next.spark = pushTrail(entry.id, patch.price);
    next.sparkKind = "trail";
  }
  quotes.set(entry.id, next);
}

async function getText(url, { gbk = false, referer } = {}) {
  const response = await fetch(url, {
    headers: {
      "user-agent": UA,
      accept: "*/*",
      ...(referer ? { referer } : {}),
    },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const buf = Buffer.from(await response.arrayBuffer());
  return gbk ? iconv.decode(buf, "gbk") : buf.toString("utf8");
}

function fail(key, error) {
  const text = String(error?.name || error?.message || error || "");
  const timed = /abort|timeout/i.test(text);
  const message = timed ? "这一路超时了，先留着上一口" : "这一路没接上，先留着上一口";
  if (!problems.has(key)) console.error(`[market:${key}]`, text || message);
  problems.set(key, message);
}

function ok(key) {
  problems.delete(key);
  refreshed[key] = Date.now();
}

async function pollFast() {
  const entries = catalog.filter((entry) => entry.primary === "tencent");
  const url = `https://qt.gtimg.cn/q=${entries.map((entry) => entry.code).join(",")}`;
  const text = await getText(url, { gbk: true });
  const parsed = parseTencentDocument(text);
  if (!parsed.length) throw new Error("empty tencent");
  const byCode = new Map(parsed.map((row) => [row.code, row]));
  for (const entry of entries) {
    const row = byCode.get(entry.code);
    if (row) apply(entry, row);
  }
}

async function loadYahoo(symbols) {
  const found = [];
  async function load(list) {
    if (!list.length) return;
    const query = list.map((symbol) => encodeURIComponent(symbol)).join(",");
    const url = `https://query1.finance.yahoo.com/v8/finance/spark?symbols=${query}&range=1d&interval=15m`;
    let parsed = { ok: false, quotes: [] };
    try {
      const text = await getText(url);
      parsed = parseYahooPayload(JSON.parse(text));
    } catch (error) {
      if (list.length === 1) throw error;
      const mid = Math.ceil(list.length / 2);
      await load(list.slice(0, mid));
      await load(list.slice(mid));
      return;
    }
    if (!parsed.ok) {
      if (list.length === 1) return;
      const mid = Math.ceil(list.length / 2);
      await load(list.slice(0, mid));
      await load(list.slice(mid));
      return;
    }
    found.push(...parsed.quotes);
  }
  const chunks = [];
  for (let i = 0; i < symbols.length; i += 8) chunks.push(symbols.slice(i, i + 8));
  await Promise.all(chunks.map((chunk) => load(chunk)));
  return found;
}

async function pollWorld() {
  const symbols = new Set();
  for (const entry of catalog) {
    if (entry.primary === "yahoo") symbols.add(entry.code);
    if (entry.spark) symbols.add(entry.spark);
  }
  const rows = await loadYahoo([...symbols]);
  if (!rows.length) throw new Error("empty yahoo");
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  for (const entry of catalog) {
    if (entry.primary === "yahoo") {
      const row = bySymbol.get(entry.code);
      if (row) apply(entry, row);
      continue;
    }
    if (entry.spark && bySymbol.get(entry.spark)) {
      apply(entry, { spark: bySymbol.get(entry.spark).spark }, { sparkOnly: true });
    }
  }
}

async function eastMoneyQuote(secid) {
  const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secid}&fields=f2,f3,f4,f15,f16,f17,f18`;
  const data = JSON.parse(await getText(url));
  const row = data?.data?.diff?.[0];
  const price = num(row?.f2);
  if (price == null) return null;
  return {
    price,
    change: num(row.f4),
    changePercent: num(row.f3),
    open: num(row.f17),
    high: num(row.f15),
    low: num(row.f16),
    prev: num(row.f18),
  };
}

async function fillEuropeFromEastMoney() {
  const pending = catalog.filter(
    (entry) => entry.group === "europe" && quotes.get(entry.id)?.price == null && EUROPE_EASTMONEY[entry.id],
  );
  await Promise.all(
    pending.map(async (entry) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const row = await eastMoneyQuote(EUROPE_EASTMONEY[entry.id]);
          if (!row) continue;
          apply(entry, row);
          quotes.get(entry.id).source = "东方财富";
          return;
        } catch {
          // Sina already covers most of Europe. This fills the ones Sina leaves blank.
        }
      }
    }),
  );
}

async function pollFutures() {
  const entries = catalog.filter((entry) => entry.primary === "sina");
  const url = `https://hq.sinajs.cn/list=${entries.map((entry) => entry.code).join(",")}`;
  let parsed = [];
  try {
    const text = await getText(url, { gbk: true, referer: "https://finance.sina.com.cn" });
    parsed = parseSinaDocument(text);
    const byCode = new Map(parsed.map((row) => [row.code, row]));
    for (const entry of entries) {
      const row = byCode.get(entry.code);
      if (row) apply(entry, row);
    }
  } catch (error) {
    await fillEuropeFromEastMoney();
    if (![...quotes.values()].some((quote) => quote.group === "europe" && quote.price != null)) throw error;
    return;
  }
  await fillEuropeFromEastMoney();
  if (!parsed.length && ![...quotes.values()].some((quote) => quote.group === "europe" && quote.price != null)) {
    throw new Error("empty sina");
  }
}

async function okxTicker(instId) {
  const data = JSON.parse(await getText(`https://www.okx.com/api/v5/market/ticker?instId=${instId}`));
  const row = data?.data?.[0];
  const price = num(row?.last);
  const open = num(row?.open24h);
  if (price == null) return null;
  return {
    price,
    open,
    high: num(row.high24h),
    low: num(row.low24h),
    change: open == null ? null : price - open,
    changePercent: open ? ((price - open) / open) * 100 : null,
  };
}

async function gateTicker(pair) {
  const data = JSON.parse(await getText(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${pair}`));
  const row = Array.isArray(data) ? data[0] : null;
  const price = num(row?.last);
  const changePercent = num(row?.change_percentage);
  if (price == null) return null;
  const prev = changePercent == null ? null : price / (1 + changePercent / 100);
  return {
    price,
    changePercent,
    change: prev == null ? null : price - prev,
    high: num(row.high_24h),
    low: num(row.low_24h),
  };
}

async function pollCrypto() {
  const entries = catalog.filter((entry) => entry.primary === "okx");
  let got = 0;
  await Promise.all(
    entries.map(async (entry) => {
      let row = null;
      let source = "OKX";
      try {
        row = await okxTicker(entry.code);
      } catch {
        row = null;
      }
      if (!row) {
        try {
          row = await gateTicker(entry.code.replace("-", "_"));
          source = "Gate";
        } catch {
          row = null;
        }
      }
      if (!row) return;
      apply(entry, row);
      const quote = quotes.get(entry.id);
      if (quote) quote.source = source;
      got += 1;
    }),
  );
  if (!got) throw new Error("empty crypto");
}

async function pollNews() {
  try {
    const next = await fetchHeadlines();
    if (next.length) headlines = next;
  } catch (error) {
    console.error("[market:news]", String(error?.message || error));
  }
}

async function pollMinute() {
  const entries = catalog.filter((entry) => entry.minute);
  await Promise.all(
    entries.map(async (entry) => {
      try {
        const text = await getText(
          `https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=${entry.code}`,
        );
        const spark = pointsFromMinute(JSON.parse(text), entry.code);
        if (spark.length > 1) apply(entry, { spark }, { sparkOnly: true });
      } catch {
        // Intraday lines are optional. The price poll still stands.
      }
    }),
  );
}

function schedule(key, ms, fn) {
  const run = async () => {
    if (busy.has(key)) return;
    busy.add(key);
    try {
      await fn();
      ok(key);
    } catch (error) {
      fail(key, error);
    } finally {
      busy.delete(key);
    }
  };
  void run();
  setInterval(() => {
    void run();
  }, ms);
}

export function startHub() {
  if (started) return;
  started = true;
  schedule("fast", 3000, pollFast);
  schedule("futures", 3000, pollFutures);
  schedule("world", 10000, pollWorld);
  schedule("crypto", 10000, pollCrypto);
  schedule("minute", 15000, pollMinute);
  schedule("news", 60000, pollNews);
}

export function getBoard() {
  const list = [];
  for (const entry of catalog) {
    const quote = quotes.get(entry.id);
    if (!quote) continue;
    if (quote.price == null && (entry.hideUntilPrice || (entry.primary === "yahoo" && refreshed.world))) {
      continue;
    }
    const { sparkKind, ...pub } = quote;
    void sparkKind;
    list.push(pub);
  }
  return {
    now: Date.now(),
    refreshed: { ...refreshed },
    errors: [...problems.values()],
    groups,
    quotes: list,
    headlines,
  };
}
