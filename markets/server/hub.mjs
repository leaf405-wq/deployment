import iconv from "iconv-lite";
import { catalog, groups } from "./catalog.mjs";
import { fetchHeadlines } from "./news.mjs";
import {
  chooseDigits,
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

function sourceLabel(primary) {
  if (primary === "sina") return "新浪期货";
  if (primary === "yahoo") return "Yahoo Finance";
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
    source: sourceLabel(entry.primary),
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
    next.source = sourceLabel(entry.primary);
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

async function pollFutures() {
  const entries = catalog.filter((entry) => entry.primary === "sina");
  const url = `https://hq.sinajs.cn/list=${entries.map((entry) => entry.code).join(",")}`;
  const text = await getText(url, { gbk: true, referer: "https://finance.sina.com.cn" });
  const parsed = parseSinaDocument(text);
  if (!parsed.length) throw new Error("empty sina");
  const byCode = new Map(parsed.map((row) => [row.code, row]));
  for (const entry of entries) {
    const row = byCode.get(entry.code);
    if (row) apply(entry, row);
  }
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
