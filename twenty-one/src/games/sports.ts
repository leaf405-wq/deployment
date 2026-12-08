export interface Match {
  id: string;
  kickoff: string;
  home: string;
  away: string;
  odds: { home: number; draw: number; away: number };
  weight: { home: number; draw: number; away: number };
}

/** Decimal 1X2 read from public Premier League prices on 2026-12-08. Entertainment reference only. */
export const ODDS_AS_OF = "2026-12-08";
export const ODDS_NOTE = "英超 12 月 12–14 日。赔率取自当日公开十进制盘口，只用来算这局里的筹码。";

function weightFromOdds(odds: Match["odds"]): Match["weight"] {
  const home = 1 / odds.home;
  const draw = 1 / odds.draw;
  const away = 1 / odds.away;
  const sum = home + draw + away;
  return { home: home / sum, draw: draw / sum, away: away / sum };
}

function match(
  id: string,
  kickoff: string,
  home: string,
  away: string,
  homeOdds: number,
  drawOdds: number,
  awayOdds: number,
): Match {
  const odds = { home: homeOdds, draw: drawOdds, away: awayOdds };
  return { id, kickoff, home, away, odds, weight: weightFromOdds(odds) };
}

export const MATCHES: Match[] = [
  match("fulham", "12月12日 23:00", "富勒姆", "布伦特福德", 3.14, 3.56, 2.32),
  match("ipswich", "12月12日 23:00", "伊普斯维奇", "纽卡斯尔", 3.6, 3.65, 2.08),
  match("liverpool", "12月12日 23:00", "利物浦", "利兹联", 1.81, 3.99, 4.38),
  match("city", "12月13日 01:30", "曼城", "切尔西", 1.56, 4.82, 5.41),
  match("arsenal", "12月13日 22:00", "阿森纳", "伯恩茅斯", 1.62, 4.21, 5.5),
  match("brighton", "12月13日 22:00", "布莱顿", "埃弗顿", 1.68, 4.16, 5),
  match("sunderland", "12月13日 22:00", "桑德兰", "诺丁汉森林", 3.25, 3.2, 2.4),
  match("coventry", "12月14日 00:30", "考文垂", "阿斯顿维拉", 3.75, 3.8, 1.95),
  match("palace", "12月14日 03:00", "水晶宫", "曼联", 3.35, 3.75, 2.05),
  match("hull", "12月15日 04:00", "赫尔城", "热刺", 4.6, 3.85, 1.8),
];

export type PickSide = "home" | "draw" | "away";

export function playMatch(match: Match, rng: () => number = Math.random): { side: PickSide; score: string } {
  const roll = rng();
  const side: PickSide =
    roll < match.weight.home ? "home" : roll < match.weight.home + match.weight.draw ? "draw" : "away";
  const goals = (low: number, high: number) => low + Math.floor(rng() * (high - low + 1));
  let home = 0;
  let away = 0;
  if (side === "home") {
    home = goals(1, 3);
    away = goals(0, home - 1);
  } else if (side === "away") {
    away = goals(1, 3);
    home = goals(0, away - 1);
  } else {
    home = goals(0, 2);
    away = home;
  }
  return { side, score: `${home} : ${away}` };
}

export function sportsReturn(stake: number, match: Match, pick: PickSide, result: PickSide): number {
  if (pick !== result) return 0;
  return Math.round(stake * match.odds[pick]);
}
