const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const WEIGHTS = [
  ["美联储", 6],
  ["议息", 6],
  ["加息", 5],
  ["降息", 5],
  ["利率决议", 5],
  ["点阵图", 5],
  ["英伟达", 6],
  ["财报", 4],
  ["季报", 4],
  ["非农", 5],
  ["CPI", 4],
  ["通胀", 3],
  ["欧洲央行", 5],
  ["日本央行", 5],
  ["加拿大央行", 4],
  ["英国央行", 4],
  ["鲍威尔", 4],
  ["沃什", 4],
  ["关税", 3],
  ["美股", 3],
  ["标普", 2],
  ["纳斯达克", 2],
  ["道指", 2],
  ["恒生", 2],
  ["原油", 2],
  ["黄金", 2],
  ["比特币", 2],
  ["台积电", 4],
  ["苹果", 3],
  ["微软", 3],
  ["谷歌", 3],
  ["特斯拉", 3],
  ["亚马逊", 3],
  ["甲骨文", 3],
  ["央行", 2],
];

const NOISE = ["连板", "涨停", "跌停", "被冻结", "风险警示", "龙虎榜", "游资", "大乐透", "演唱会"];

export function scoreTitle(title) {
  let score = 0;
  for (const [word, weight] of WEIGHTS) {
    if (title.includes(word)) score += weight;
  }
  for (const word of NOISE) {
    if (title.includes(word)) score -= 6;
  }
  return score;
}

export function safeUrl(value) {
  if (!value || typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

function strip(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fingerprint(title) {
  return title.replace(/[\s，。！？、,:：;；“”"'’\-—]/g, "").slice(0, 24);
}

export function pickHeadlines(rows, limit = 12) {
  const seen = new Set();
  const ranked = [];
  for (const row of rows) {
    const title = strip(row.title);
    if (title.length < 8) continue;
    const key = fingerprint(title);
    if (seen.has(key)) continue;
    const score = scoreTitle(title);
    if (score < 3) continue;
    seen.add(key);
    ranked.push({
      id: String(row.id || key),
      title,
      source: row.source,
      url: safeUrl(row.url),
      time: Number.isFinite(row.time) ? row.time : null,
      score,
    });
  }
  ranked.sort((a, b) => b.score - a.score || (b.time || 0) - (a.time || 0));
  return ranked.slice(0, limit).map(({ score, ...headline }) => {
    void score;
    return headline;
  });
}

async function readJson(url) {
  const response = await fetch(url, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response.json();
}

function epochMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n < 1e12 ? n * 1000 : n;
}

async function fetchWallstreet() {
  const data = await readJson(
    "https://api-one-wscn.awtmt.com/apiv1/content/information-flow?channel=global-channel&accept=article&limit=30&client=pc",
  );
  const items = data?.data?.items || [];
  return items.map((item) => {
    const resource = item.resource || {};
    return {
      id: resource.id || resource.uri,
      title: resource.title || resource.content_short || "",
      source: "华尔街见闻",
      url: resource.uri,
      time: epochMs(resource.display_time),
    };
  });
}

async function fetchSina() {
  const data = await readJson("https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&num=40&page=1");
  const rows = data?.result?.data || [];
  return rows.map((row) => ({
    id: row.docid || row.url,
    title: row.title || "",
    source: "新浪财经",
    url: row.url,
    time: epochMs(row.ctime),
  }));
}

export async function fetchHeadlines() {
  const batches = await Promise.allSettled([fetchWallstreet(), fetchSina()]);
  const rows = [];
  for (const batch of batches) {
    if (batch.status === "fulfilled") rows.push(...batch.value);
  }
  if (!rows.length) throw new Error("empty news");
  return pickHeadlines(rows);
}
