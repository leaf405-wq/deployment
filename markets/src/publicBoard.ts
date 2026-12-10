import { catalog, groups } from "../server/catalog.mjs";
import { pickHeadlines } from "../server/news.mjs";
import { chooseDigits, parseTencentDocument } from "../server/parse.mjs";
import type { Board, Headline, Quote } from "./types";

const EASTMONEY: Record<string, string> = {
  "us-sox": "251.SOX",
  "asia-n225": "100.N225",
  "asia-ks11": "100.KS11",
  "asia-twii": "100.TWII",
  "asia-sti": "100.STI",
  "asia-axjo": "100.AS51",
  "asia-aord": "100.AORD",
  "asia-nz50": "100.NZ50",
  "asia-sensex": "100.SENSEX",
  "asia-jkse": "100.JKSE",
  "asia-klse": "100.KLSE",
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
  "am-tsx": "100.TSX",
  "am-bvsp": "100.BVSP",
  "am-mxx": "100.MXX",
  "fx-dxy": "100.UDI",
  "fx-usdkrw": "119.USDKRW",
};

const TENCENT_BY_ID: Record<string, string> = {
  "us-vix": "s_usVIX",
  "fx-usdcny": "whUSDCNY",
  "fx-usdhkd": "whHKD",
  "fx-usdjpy": "whJPY",
  "fx-usdtwd": "whTWD",
  "fx-usdsgd": "whSGD",
  "fx-eurusd": "whEUR",
  "fx-gbpusd": "whGBP",
  "fx-audusd": "whAUD",
};

const COINS: Record<string, string> = {
  "crypto-btc": "bitcoin",
  "crypto-eth": "ethereum",
  "crypto-sol": "solana",
  "crypto-bnb": "binancecoin",
  "crypto-xrp": "ripple",
  "crypto-doge": "dogecoin",
};

const FUTURES: Array<[string, string, string, string, string, string]> = [
  ["pub-au", "沪金主连", "AU", "fut-shfe", "上期所", "113.aum"],
  ["pub-ag", "沪银主连", "AG", "fut-shfe", "上期所", "113.agm"],
  ["pub-cu", "沪铜主连", "CU", "fut-shfe", "上期所", "113.cum"],
  ["pub-rb", "螺纹钢主连", "RB", "fut-shfe", "上期所", "113.rbm"],
  ["pub-i", "铁矿石主连", "I", "fut-dce", "大商所", "114.im"],
  ["pub-m", "豆粕主连", "M", "fut-dce", "大商所", "114.mm"],
  ["pub-p", "棕榈油主连", "P", "fut-dce", "大商所", "114.pm"],
  ["pub-lh", "生猪主连", "LH", "fut-dce", "大商所", "114.lhm"],
  ["pub-c", "玉米主连", "C", "fut-dce", "大商所", "114.cm"],
  ["pub-sc", "原油主连", "SC", "fut-ine", "上期能源", "142.scm"],
  ["pub-if", "沪深300主连", "IF", "fut-cffex", "中金所", "220.IFM"],
  ["pub-ih", "上证50主连", "IH", "fut-cffex", "中金所", "220.IHM"],
  ["pub-ic", "中证500主连", "IC", "fut-cffex", "中金所", "220.ICM"],
  ["pub-im", "中证1000主连", "IM", "fut-cffex", "中金所", "220.IMM"],
  ["pub-t", "十年国债主连", "T", "fut-cffex", "中金所", "220.TM"],
  ["pub-lc", "碳酸锂主连", "LC", "fut-gfex", "广期所", "225.lcm"],
  ["pub-si", "工业硅主连", "SI", "fut-gfex", "广期所", "225.sim"],
  ["pub-ap", "苹果主连", "AP", "fut-czce", "郑商所", "115.APM"],
  ["pub-sa", "纯碱主连", "SA", "fut-czce", "郑商所", "115.SAM"],
  ["pub-ma", "甲醇主连", "MA", "fut-czce", "郑商所", "115.MAM"],
  ["pub-ta", "PTA主连", "TA", "fut-czce", "郑商所", "115.TAM"],
  ["pub-fg", "玻璃主连", "FG", "fut-czce", "郑商所", "115.FGM"],
  ["pub-sr", "白糖主连", "SR", "fut-czce", "郑商所", "115.SRM"],
  ["pub-cf", "棉花主连", "CF", "fut-czce", "郑商所", "115.CFM"],
];

let cache: { at: number; board: Board } | null = null;
let pending: Promise<Board> | null = null;

export function loadPublicBoard(): Promise<Board> {
  if (cache && Date.now() - cache.at < 10000) return Promise.resolve(cache.board);
  if (pending) return pending;
  pending = buildPublicBoard()
    .then((board) => {
      cache = { at: Date.now(), board };
      return board;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

async function buildPublicBoard(): Promise<Board> {
  const quotes = new Map<string, Quote>();
  for (const entry of catalog) quotes.set(entry.id, blank(entry));

  const tencentCodes = [
    ...catalog.filter((entry) => entry.primary === "tencent").map((entry) => entry.code),
    ...Object.values(TENCENT_BY_ID),
  ];
  const tencentRows = await fetchTencent([...new Set(tencentCodes)]);
  const byCode = new Map(tencentRows.map((row) => [row.code, row]));
  for (const entry of catalog) {
    if (entry.primary !== "tencent") continue;
    const row = byCode.get(entry.code);
    if (row?.price != null) fill(quotes.get(entry.id)!, row, "腾讯行情");
  }
  for (const [id, code] of Object.entries(TENCENT_BY_ID)) {
    const row = byCode.get(code);
    const quote = quotes.get(id);
    if (row?.price != null && quote && quote.price == null) fill(quote, row, "腾讯行情");
  }

  const secidToId = new Map<string, string>(Object.entries(EASTMONEY).map(([id, secid]) => [secid, id]));
  for (const row of FUTURES) secidToId.set(row[5], row[0]);
  const emRows = await fetchEastMoney([...secidToId.keys()]);
  for (const row of emRows) {
    const secid = `${row.f13}.${row.f12}`;
    const id = secidToId.get(secid);
    if (!id) continue;
    const price = asNum(row.f2);
    if (price == null) continue;
    if (id.startsWith("pub-")) {
      const spec = FUTURES.find((item) => item[0] === id);
      if (!spec) continue;
      quotes.set(id, {
        ...blank({
          id,
          name: spec[1],
          symbol: spec[2],
          venue: spec[4],
          group: spec[3],
          seal: spec[1].slice(0, 1),
        }),
        price,
        change: asNum(row.f4),
        changePercent: asNum(row.f3),
        high: asNum(row.f15),
        low: asNum(row.f16),
        open: asNum(row.f17),
        digits: chooseDigits(spec[3], price),
        source: "东方财富",
      });
      continue;
    }
    const quote = quotes.get(id);
    if (!quote || quote.price != null) continue;
    quote.price = price;
    quote.change = asNum(row.f4);
    quote.changePercent = asNum(row.f3);
    quote.high = asNum(row.f15);
    quote.low = asNum(row.f16);
    quote.open = asNum(row.f17);
    quote.digits = chooseDigits(quote.group, price);
    quote.source = "东方财富";
    if (id === "eu-omx") quote.name = "瑞典OMXSPI";
  }

  await fillCoins(quotes);

  const visible: Quote[] = [];
  for (const entry of catalog) {
    const quote = quotes.get(entry.id);
    if (!quote || quote.price == null) continue;
    visible.push(quote);
  }
  for (const spec of FUTURES) {
    const quote = quotes.get(spec[0]);
    if (quote?.price != null) visible.push(quote);
  }

  if (!visible.length) throw new Error("empty public board");
  return {
    now: Date.now(),
    refreshed: { fast: Date.now(), world: Date.now(), futures: Date.now(), minute: null },
    errors: [],
    groups,
    quotes: visible,
    headlines: await fetchNews(),
    notice:
      "这是公网页面，行情直接来自腾讯、东方财富和 CoinGecko，要闻来自华尔街见闻。国内期货展示的是主连。",
  };
}

function blank(entry: {
  id: string;
  name: string;
  symbol: string;
  venue: string;
  group: string;
  featured?: boolean;
  seal?: string;
  flag?: string;
}): Quote {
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
    source: "公开行情",
  };
}

function fill(
  quote: Quote,
  row: {
    price: number | null;
    change: number | null;
    changePercent: number | null;
    open?: number | null;
    high?: number | null;
    low?: number | null;
    prev?: number | null;
    time?: string | null;
    amount?: number | null;
  },
  source: string,
) {
  if (row.price == null) return;
  quote.price = row.price;
  quote.change = row.change;
  quote.changePercent = row.changePercent;
  quote.open = row.open ?? null;
  quote.high = row.high ?? null;
  quote.low = row.low ?? null;
  quote.prev = row.prev ?? null;
  quote.time = row.time ?? null;
  quote.amount = row.amount ?? null;
  quote.digits = chooseDigits(quote.group, row.price);
  quote.source = source;
}

function asNum(value: unknown): number | null {
  if (value == null || value === "-" || value === "--" || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchTencent(codes: string[]) {
  const response = await fetch(`https://qt.gtimg.cn/q=${codes.join(",")}`);
  if (!response.ok) return [];
  const text = new TextDecoder("gbk").decode(await response.arrayBuffer());
  return parseTencentDocument(text);
}

async function fetchEastMoney(secids: string[]) {
  const chunks: string[][] = [];
  for (let index = 0; index < secids.length; index += 8) chunks.push(secids.slice(index, index + 8));
  const rows: Array<Record<string, unknown>> = [];
  await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${chunk.join(",")}&fields=f2,f3,f4,f12,f13,f14,f15,f16,f17,f18`;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          const data = (await jsonp(url, 4500)) as { data?: { diff?: Array<Record<string, unknown>> } };
          const diff = data.data?.diff;
          if (diff?.length) {
            rows.push(...diff);
            return;
          }
        } catch {
          // This host often answers 502. A script tag still works on the next try.
        }
      }
    }),
  );
  return rows;
}

function jsonp(url: string, ms: number): Promise<unknown> {
  const callback = `em_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timer = window.setTimeout(() => finish(new Error("timeout")), ms);
    const finish = (error?: Error, data?: unknown) => {
      window.clearTimeout(timer);
      delete (window as unknown as Record<string, unknown>)[callback];
      script.remove();
      if (error) reject(error);
      else resolve(data);
    };
    (window as unknown as Record<string, (data: unknown) => void>)[callback] = (data) => finish(undefined, data);
    script.src = `${url}&cb=${callback}`;
    script.onerror = () => finish(new Error("script"));
    document.head.appendChild(script);
  });
}

async function fillCoins(quotes: Map<string, Quote>) {
  const ids = [...new Set(Object.values(COINS))].join(",");
  try {
    const response = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
    );
    if (!response.ok) return;
    const data = (await response.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
    for (const [id, coin] of Object.entries(COINS)) {
      const quote = quotes.get(id);
      const row = data[coin];
      if (!quote || quote.price != null || !row || row.usd == null) continue;
      const pct = row.usd_24h_change ?? null;
      const prev = pct == null ? null : row.usd / (1 + pct / 100);
      quote.price = row.usd;
      quote.changePercent = pct;
      quote.change = prev == null ? null : row.usd - prev;
      quote.digits = chooseDigits("crypto", row.usd);
      quote.source = "CoinGecko";
    }
  } catch {
    // Crypto is optional on the public page.
  }
}

async function fetchNews(): Promise<Headline[]> {
  try {
    const response = await fetch(
      "https://api-one-wscn.awtmt.com/apiv1/content/information-flow?channel=global-channel&accept=article&limit=30&client=pc",
    );
    if (!response.ok) return [];
    const data = (await response.json()) as {
      data?: { items?: Array<{ resource?: { id?: string; uri?: string; title?: string; display_time?: number } }> };
    };
    const rows = (data.data?.items || []).map((item) => {
      const resource = item.resource || {};
      const seconds = Number(resource.display_time);
      return {
        id: resource.id || resource.uri,
        title: resource.title || "",
        source: "华尔街见闻",
        url: resource.uri,
        time: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null,
      };
    });
    return pickHeadlines(rows);
  } catch {
    return [];
  }
}
