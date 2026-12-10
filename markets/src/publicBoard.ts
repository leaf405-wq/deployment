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
  "g-hf_NQ": "103.NQ00Y",
  "g-hf_YM": "103.YM00Y",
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
  "crypto-btc": "BTC-USDT",
  "crypto-eth": "ETH-USDT",
  "crypto-sol": "SOL-USDT",
  "crypto-bnb": "BNB-USDT",
  "crypto-xrp": "XRP-USDT",
  "crypto-doge": "DOGE-USDT",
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
  const secidToId = new Map<string, string>(Object.entries(EASTMONEY).map(([id, secid]) => [secid, id]));
  for (const row of FUTURES) secidToId.set(row[5], row[0]);
  const [tencentRows, emRows] = await Promise.all([
    fetchTencent([...new Set(tencentCodes)]),
    fetchEastMoney([...secidToId.keys()]),
    fillCoins(quotes),
  ]);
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
      "这是公网页面。欧洲指数来自东方财富，比特币来自 OKX，外盘股指期货含纳斯达克100和道琼斯。国内期货展示的是主连。",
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
  const rows: Array<Record<string, unknown>> = [];
  let cursor = 0;
  async function worker() {
    while (cursor < secids.length) {
      const secid = secids[cursor];
      cursor += 1;
      const row = await fetchEastMoneyOne(secid);
      if (row) rows.push(row);
    }
  }
  const done = Promise.all(Array.from({ length: 6 }, () => worker())).then(() => rows);
  const capped = new Promise<Array<Record<string, unknown>>>((resolve) => {
    setTimeout(() => resolve(rows), 8000);
  });
  return Promise.race([done, capped]);
}

async function fetchEastMoneyOne(secid: string) {
  const url = `https://push2delay.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secid}&fields=f2,f3,f4,f12,f13,f14,f15,f16,f17,f18`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return null;
    const data = (await response.json()) as { data?: { diff?: Array<Record<string, unknown>> } };
    const row = data.data?.diff?.[0];
    if (!row || row.f2 == null || row.f2 === "-") return null;
    const [market, code] = secid.split(".");
    return { ...row, f12: code, f13: Number(market) };
  } catch {
    return null;
  }
}

async function fillCoins(quotes: Map<string, Quote>) {
  await Promise.all(
    Object.entries(COINS).map(async ([id, inst]) => {
      const quote = quotes.get(id);
      if (!quote) return;
      const okx = await readOkx(inst);
      if (okx) {
        writeCoin(quote, okx, "OKX");
        return;
      }
      const gate = await readGate(inst.replace("-", "_"));
      if (gate) writeCoin(quote, gate, "Gate");
    }),
  );
}

async function readOkx(inst: string) {
  try {
    const response = await fetch(`https://www.okx.com/api/v5/market/ticker?instId=${inst}`);
    if (!response.ok) return null;
    const data = (await response.json()) as { data?: Array<Record<string, string>> };
    const row = data.data?.[0];
    const price = asNum(row?.last);
    const open = asNum(row?.open24h);
    if (price == null) return null;
    return {
      price,
      open,
      high: asNum(row?.high24h),
      low: asNum(row?.low24h),
      change: open == null ? null : price - open,
      changePercent: open ? ((price - open) / open) * 100 : null,
    };
  } catch {
    return null;
  }
}

async function readGate(pair: string) {
  try {
    const response = await fetch(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${pair}`);
    if (!response.ok) return null;
    const data = (await response.json()) as Array<Record<string, string>>;
    const row = data[0];
    const price = asNum(row?.last);
    const changePercent = asNum(row?.change_percentage);
    if (price == null) return null;
    const prev = changePercent == null ? null : price / (1 + changePercent / 100);
    return {
      price,
      changePercent,
      change: prev == null ? null : price - prev,
      high: asNum(row?.high_24h),
      low: asNum(row?.low_24h),
      open: null,
    };
  } catch {
    return null;
  }
}

function writeCoin(
  quote: Quote,
  row: { price: number; change: number | null; changePercent: number | null; open?: number | null; high: number | null; low: number | null },
  source: string,
) {
  quote.price = row.price;
  quote.change = row.change;
  quote.changePercent = row.changePercent;
  quote.open = row.open ?? null;
  quote.high = row.high;
  quote.low = row.low;
  quote.digits = chooseDigits("crypto", row.price);
  quote.source = source;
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
