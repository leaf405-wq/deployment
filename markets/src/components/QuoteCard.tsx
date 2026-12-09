import { useEffect, useRef, useState } from "react";
import { formatCompact, formatPct, formatPrice, formatSigned, toneOf } from "../format";
import type { Quote } from "../types";
import { Spark } from "./Spark";

export function QuoteCard({ quote, size }: { quote: Quote; size: "hero" | "card" | "compact" }) {
  const tone = toneOf(quote.changePercent);
  const flash = useFlash(quote.price);
  const seal = quote.seal || quote.flag || quote.name.slice(0, 1);
  const amount = formatCompact(quote.amount);
  const oi = formatCompact(quote.oi);
  const waiting = quote.price == null;
  const arrow = tone === "up" ? "▲" : tone === "down" ? "▼" : tone === "flat" ? "•" : "…";

  return (
    <article
      className={`ticket is-${tone} size-${size} ${flash ? `flash-${flash}` : ""}`}
      title={`${quote.name} · ${quote.symbol} · ${quote.source}`}
      aria-label={`${quote.name} ${waiting ? "等待报价" : formatPrice(quote.price, quote.digits)} ${formatPct(quote.changePercent)}`}
    >
      <div className="ticket-top">
        <span className={`seal ${seal.length > 2 ? "seal-long" : ""}`} aria-hidden="true">
          {seal}
        </span>
        <div className="ticket-name">
          <h3>{quote.name}</h3>
          <p>
            {quote.venue}
            <span> · {quote.symbol}</span>
          </p>
        </div>
      </div>
      <div className={`price ${waiting ? "is-skeleton" : ""}`}>{formatPrice(quote.price, quote.digits)}</div>
      <div className={`delta tone-${tone}`}>
        <b>
          {arrow} {formatPct(quote.changePercent)}
        </b>
        {size !== "compact" && <span>{formatSigned(quote.change, quote.digits)}</span>}
      </div>
      {size !== "compact" && <Spark points={quote.spark} tone={tone} />}
      {size !== "compact" && (
        <Range low={quote.low} high={quote.high} price={quote.price} digits={quote.digits} />
      )}
      {size !== "compact" && (
        <div className="meta">
          {quote.open != null && <span>开 {formatPrice(quote.open, quote.digits)}</span>}
          {amount && <span>额 {amount}</span>}
          {oi && <span>仓 {oi}</span>}
          {quote.time && <span className="when">报价 {quote.time}</span>}
        </div>
      )}
      {size === "compact" && oi && <div className="meta">仓 {oi}</div>}
    </article>
  );
}

function Range({
  low,
  high,
  price,
  digits,
}: {
  low: number | null;
  high: number | null;
  price: number | null;
  digits: number;
}) {
  if (low == null || high == null || price == null || high <= low) return null;
  const spot = Math.min(1, Math.max(0, (price - low) / (high - low)));
  return (
    <div className="range">
      <span>{formatPrice(low, digits)}</span>
      <span className="range-track" aria-hidden="true">
        <i style={{ left: `${spot * 100}%` }} />
      </span>
      <span>{formatPrice(high, digits)}</span>
    </div>
  );
}

function useFlash(value: number | null) {
  const prev = useRef(value);
  const [flash, setFlash] = useState<"" | "up" | "down">("");
  useEffect(() => {
    if (prev.current != null && value != null && value !== prev.current) {
      setFlash(value > prev.current ? "up" : "down");
      const timer = window.setTimeout(() => setFlash(""), 700);
      prev.current = value;
      return () => window.clearTimeout(timer);
    }
    prev.current = value;
  }, [value]);
  return flash;
}
