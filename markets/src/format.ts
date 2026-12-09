import type { Quote, SortMode, Tone } from "./types";

export function toneOf(pct: number | null): Tone {
  if (pct == null || !Number.isFinite(pct)) return "wait";
  if (pct > 0.004) return "up";
  if (pct < -0.004) return "down";
  return "flat";
}

export function formatPrice(value: number | null, digits: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("zh-CN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatSigned(value: number | null, digits: number): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return (
    sign +
    value.toLocaleString("zh-CN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}

export function formatPct(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function formatCompact(value: number | null): string | null {
  if (value == null || !Number.isFinite(value) || value === 0) return null;
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(1)}万`;
  return `${sign}${abs.toFixed(0)}`;
}

export function ago(ts: number | null, now: number): string {
  if (!ts) return "还在夹";
  const seconds = Math.max(0, Math.round((now - ts) / 1000));
  if (seconds < 2) return "刚刚";
  if (seconds < 60) return `${seconds} 秒前`;
  return `${Math.floor(seconds / 60)} 分钟前`;
}

export function nextLook(ts: number | null, everyMs: number, now: number): string {
  if (!ts) return "正在看";
  const left = Math.max(0, everyMs - (now - ts));
  return `${Math.ceil(left / 1000)} 秒后再看`;
}

export function matches(quote: Quote, query: string, movers: boolean): boolean {
  if (movers && (quote.changePercent == null || Math.abs(quote.changePercent) < 1)) return false;
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [quote.name, quote.symbol, quote.venue].join(" ").toLowerCase().includes(needle);
}

export function arrange(list: Quote[], sort: SortMode): Quote[] {
  if (sort === "shelf") return list;
  return [...list].sort((a, b) => {
    const av = a.changePercent ?? (sort === "up" ? -Infinity : Infinity);
    const bv = b.changePercent ?? (sort === "up" ? -Infinity : Infinity);
    return sort === "up" ? bv - av : av - bv;
  });
}
