export interface Match {
  id: string;
  home: string;
  away: string;
  odds: { home: number; draw: number; away: number };
  weight: { home: number; draw: number; away: number };
}

export const MATCHES: Match[] = [
  {
    id: "river",
    home: "江心队",
    away: "北岸队",
    odds: { home: 1.9, draw: 3.3, away: 1.9 },
    weight: { home: 0.42, draw: 0.24, away: 0.34 },
  },
  {
    id: "harbor",
    home: "云岭队",
    away: "海港队",
    odds: { home: 2.4, draw: 3.2, away: 1.62 },
    weight: { home: 0.28, draw: 0.26, away: 0.46 },
  },
  {
    id: "oldtown",
    home: "旧城队",
    away: "新城队",
    odds: { home: 1.72, draw: 3.5, away: 2.25 },
    weight: { home: 0.5, draw: 0.24, away: 0.26 },
  },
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
