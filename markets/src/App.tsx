import { useEffect, useMemo, useRef, useState } from "react";
import { QuoteCard } from "./components/QuoteCard";
import { Mascot, type Mood } from "./components/Mascot";
import { ago, arrange, matches, nextLook, toneOf } from "./format";
import { loadPublicBoard } from "./publicBoard";
import { sessionLabel, shanghaiClock } from "./session";
import type { Board, Headline, Quote, SortMode } from "./types";

const DESSERT = ["crypto-btc", "g-hf_XAU", "g-hf_CL", "g-hf_OIL"];

export function App() {
  const [board, setBoard] = useState<Board | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("shelf");
  const [movers, setMovers] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let stop = false;
    async function pull() {
      try {
        const response = await fetch("/api/board");
        if (response.ok) {
          const data = (await response.json()) as Board;
          if (!stop && data.quotes?.length) {
            setBoard(data);
            setOffline(false);
            return;
          }
        }
      } catch {
        // The public site has no local kitchen, so the browser reads quotes itself.
      }
      try {
        const data = await loadPublicBoard();
        if (!stop) {
          setBoard(data);
          setOffline(false);
        }
      } catch {
        if (!stop) setOffline(true);
      }
    }
    void pull();
    const timer = window.setInterval(() => void pull(), 3000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (event.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") {
        setQuery("");
        searchRef.current?.blur();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const quotes = board?.quotes ?? [];
  const visible = useMemo(
    () => quotes.filter((quote) => matches(quote, query, movers)),
    [quotes, query, movers],
  );
  const hero = arrange(
    visible.filter((quote) => quote.group === "cn" && quote.featured),
    sort,
  );
  const dessert = arrange(
    DESSERT.map((id) => visible.find((quote) => quote.id === id)).filter((quote): quote is Quote => Boolean(quote)),
    sort,
  );
  const priced = quotes.filter((quote) => quote.price != null && quote.changePercent != null);
  const up = priced.filter((quote) => (quote.changePercent ?? 0) > 0.004).length;
  const down = priced.filter((quote) => (quote.changePercent ?? 0) < -0.004).length;
  const flat = Math.max(0, priced.length - up - down);
  const shanghai = quotes.find((quote) => quote.id === "cn-sh000001");
  const mood = moodOf(shanghai?.changePercent ?? null);
  const speech = speechOf(shanghai?.changePercent ?? null, board != null);
  const clock = shanghaiClock(new Date(now));

  return (
    <div className="table">
      <div className="bento">
        <header className="top">
          <div className="brand">
            <Mascot mood={mood.face} />
            <div>
              <p className="speech">{speech}</p>
              <h1>饭团行情</h1>
              <p className="tagline">把全球价钱捏进同一只便当盒。红涨，绿跌。</p>
              <p className="clock">上海时间 {clock}</p>
            </div>
          </div>
          <div className="status">
            <span className="pill">A股 {board ? nextLook(board.refreshed.fast, 3000, now) : "正在看"}</span>
            <span className="pill">期货 {board ? nextLook(board.refreshed.futures, 3000, now) : "正在看"}</span>
            <span className="pill">海外 {board ? nextLook(board.refreshed.world, 10000, now) : "正在看"}</span>
            <span className="pill quiet">
              {board ? `整盒更新 ${ago(Math.max(board.refreshed.fast ?? 0, board.refreshed.world ?? 0, board.refreshed.futures ?? 0) || null, now)}` : "后厨热锅"}
            </span>
          </div>
        </header>

        {(offline || (board?.errors.length ?? 0) > 0) && (
          <p className="banner" role="status">
            {offline ? "和后厨眨了下眼，页面还留着上一盒。" : board?.errors[0]}
          </p>
        )}

        <div className="tug-row">
          <div className="tug" role="img" aria-label={`涨 ${up}，平 ${flat}，跌 ${down}`}>
            {priced.length === 0 && <i className="flat" style={{ flex: 1 }} />}
            {up > 0 && <i className="up" style={{ flex: up }} />}
            {flat > 0 && <i className="flat" style={{ flex: flat }} />}
            {down > 0 && <i className="down" style={{ flex: down }} />}
          </div>
          <p>
            <b className="tone-up">涨 {up}</b>
            <b className="tone-flat">平 {flat}</b>
            <b className="tone-down">跌 {down}</b>
            <span>这一盒里有价钱的，都算在内。</span>
          </p>
        </div>

        <div className="belt" aria-hidden="true">
          <div className="belt-track">
            {[0, 1].map((copy) => (
              <div className="belt-set" key={copy}>
                {priced.slice(0, 80).map((quote) => (
                  <span key={`${copy}-${quote.id}`} className={`chip tone-${toneOf(quote.changePercent)}`}>
                    {quote.name}
                    <b>{quote.changePercent == null ? "—" : `${quote.changePercent > 0 ? "+" : ""}${quote.changePercent.toFixed(2)}%`}</b>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <NewsWire headlines={board?.headlines ?? []} />

        <div className="tools">
          <label className="search">
            <span>搜</span>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="比特币、原油、科创、恒生… 按 / 聚焦"
              aria-label="搜索行情"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="清空搜索">
                清
              </button>
            )}
          </label>
          <div className="sorts" role="group" aria-label="排序">
            <button type="button" aria-pressed={sort === "shelf"} onClick={() => setSort("shelf")}>
              原位
            </button>
            <button type="button" aria-pressed={sort === "up"} onClick={() => setSort("up")}>
              涨得多
            </button>
            <button type="button" aria-pressed={sort === "down"} onClick={() => setSort("down")}>
              跌得多
            </button>
            <button type="button" aria-pressed={movers} onClick={() => setMovers((value) => !value)}>
              只看大动
            </button>
          </div>
        </div>

        <nav className="jumps" aria-label="分区">
          <Jump id="hero" label="A股主菜" count={hero.length} />
          <Jump id="dessert" label="币和商品" count={dessert.length} />
          {(board?.groups ?? []).map((group) => {
            const count = visible.filter((quote) => quote.group === group.id && !(quote.group === "cn" && quote.featured)).length;
            return <Jump key={group.id} id={group.id} label={group.nav || group.title} count={count} />;
          })}
        </nav>

        {!board && <Loading />}

        {board && (
          <>
            <section id="sec-hero" className="block">
              <SectionHead
                sign="主"
                title="A股主菜"
                note="上证、深证、创业板、科创 50、科创 100、北证 50。大约每 3 秒看一次。"
                session={sessionLabel("cn", new Date(now))}
                fresh={ago(board.refreshed.fast, now)}
              />
              {hero.length === 0 ? (
                <p className="empty">主菜被筛掉了。</p>
              ) : (
                <div className="hero-grid">
                  {hero.map((quote) => (
                    <QuoteCard key={quote.id} quote={quote} size="hero" />
                  ))}
                </div>
              )}
            </section>

            <section id="sec-dessert" className="block">
              <SectionHead
                sign="甜"
                title="先夹一口"
                note="比特币、伦敦金、纽约原油和布伦特。完整一格在下面的分区里。"
                session={sessionLabel("crypto", new Date(now))}
                fresh={ago(board.refreshed.world, now)}
              />
              {dessert.length === 0 ? (
                <p className="empty">这口甜点还在路上，或是被筛掉了。</p>
              ) : (
                <div className="hero-grid dessert-grid">
                  {dessert.map((quote) => (
                    <QuoteCard key={quote.id} quote={quote} size="card" />
                  ))}
                </div>
              )}
            </section>

            {board.groups.map((group) => {
              const rows = arrange(
                visible.filter((quote) => quote.group === group.id && !(group.id === "cn" && quote.featured)),
                sort,
              );
              if (rows.length === 0) return null;
              const compact = group.id.startsWith("fut-");
              const stamp = group.id.startsWith("fut-")
                ? board.refreshed.futures
                : group.refreshSec <= 3
                  ? board.refreshed.fast
                  : board.refreshed.world;
              return (
                <section key={group.id} id={`sec-${group.id}`} className="block">
                  <SectionHead
                    sign={group.sign}
                    title={group.title}
                    note={group.note}
                    session={sessionLabel(group.session, new Date(now))}
                    fresh={ago(stamp, now)}
                  />
                  <div className={compact ? "grid compact" : "grid"}>
                    {rows.map((quote) => (
                      <QuoteCard key={quote.id} quote={quote} size={compact ? "compact" : "card"} />
                    ))}
                  </div>
                </section>
              );
            })}

            {visible.length === 0 && <p className="empty big">这只便当里没有「{query || "大动"}」。</p>}
          </>
        )}

        <footer>
          <p>
            红涨绿跌。A股、港股、美股和国内期货大约每 3 秒看一次，亚太、欧洲、汇率和加密货币大约每 10 秒看一次。
            报价来自腾讯行情、新浪财经、东方财富、OKX 和 Yahoo Finance。要闻标题来自华尔街见闻和新浪财经，大约每分钟换一批。卡片上的「报价」是源站给的时间，页头时钟是上海时间。数据可能延迟，只是看一看，不是投资建议。
          </p>
          {board?.notice && <p>{board.notice}</p>}
          <p>本地打开：在 markets 目录运行 npm install，再 npm run dev，然后访问本机 45323 端口。</p>
        </footer>
      </div>
    </div>
  );
}

function NewsWire({ headlines }: { headlines: Headline[] }) {
  const rows = headlines.length ? headlines : [];
  return (
    <section className="wire" aria-label="全球要闻">
      <span className="wire-label">要闻</span>
      <div className="wire-window">
        {rows.length === 0 ? (
          <p className="wire-wait">要闻还在夹，稍等。</p>
        ) : (
          <div className="wire-track">
            {[0, 1].map((copy) => (
              <div className="wire-set" key={copy} aria-hidden={copy === 1}>
                {rows.map((item) => (
                  <HeadlineItem key={`${copy}-${item.id}`} item={item} />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function HeadlineItem({ item }: { item: Headline }) {
  const when = headlineClock(item.time);
  const body = (
    <>
      {item.title}
      <time>
        {item.source}
        {when ? ` ${when}` : ""}
      </time>
    </>
  );
  if (!item.url) return <span className="wire-item">{body}</span>;
  return (
    <a className="wire-item" href={item.url} target="_blank" rel="noreferrer">
      {body}
    </a>
  );
}

function headlineClock(time: number | null): string {
  if (!time) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(time));
}

function Jump({ id, label, count }: { id: string; label: string; count: number }) {
  return (
    <button
      type="button"
      className="jump"
      disabled={count === 0}
      onClick={() => document.getElementById(`sec-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })}
    >
      {label}
      <i>{count}</i>
    </button>
  );
}

function SectionHead({
  sign,
  title,
  note,
  session,
  fresh,
}: {
  sign: string;
  title: string;
  note: string;
  session: { text: string; open: boolean };
  fresh: string;
}) {
  return (
    <div className="section-head">
      <span className="tape">{sign}</span>
      <div>
        <h2>{title}</h2>
        <p>{note}</p>
      </div>
      <div className="section-pills">
        <span className={session.open ? "session open" : "session"}>{session.text}</span>
        <span className="session">{fresh}</span>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div className="hero-grid" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div className="ticket is-wait size-hero" key={index}>
          <div className="price is-skeleton">—</div>
        </div>
      ))}
    </div>
  );
}

function moodOf(pct: number | null): { face: Mood } {
  if (pct == null) return { face: "calm" };
  if (pct > 0.4) return { face: "happy" };
  if (pct < -0.4) return { face: "sad" };
  return { face: "calm" };
}

function speechOf(pct: number | null, ready: boolean): string {
  if (!ready) return "饭团还在捏紧";
  if (pct == null) return "上证还没端上来";
  if (pct > 0.4) return "上证红着脸";
  if (pct < -0.4) return "上证有点蔫";
  return "上证在发呆";
}
