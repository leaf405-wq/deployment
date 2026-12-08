const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type EvenBet = "red" | "black" | "odd" | "even" | "low" | "high";
export type RouletteBet = { kind: "even"; side: EvenBet } | { kind: "straight"; number: number };

export function spinWheel(rng: () => number = Math.random): number {
  return Math.floor(rng() * 37);
}

export function pocketColor(n: number): "red" | "black" | "green" {
  if (n === 0) return "green";
  return REDS.has(n) ? "red" : "black";
}

export function rouletteWins(bet: RouletteBet, pocket: number): boolean {
  if (bet.kind === "straight") return bet.number === pocket;
  if (pocket === 0) return false;
  if (bet.side === "red") return pocketColor(pocket) === "red";
  if (bet.side === "black") return pocketColor(pocket) === "black";
  if (bet.side === "odd") return pocket % 2 === 1;
  if (bet.side === "even") return pocket % 2 === 0;
  if (bet.side === "low") return pocket >= 1 && pocket <= 18;
  return pocket >= 19 && pocket <= 36;
}

export function rouletteReturn(stake: number, bet: RouletteBet, pocket: number): number {
  if (!rouletteWins(bet, pocket)) return 0;
  return bet.kind === "straight" ? stake * 36 : stake * 2;
}
