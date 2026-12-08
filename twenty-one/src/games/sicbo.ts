export type SicboBet =
  | { kind: "big" }
  | { kind: "small" }
  | { kind: "triple" }
  | { kind: "face"; face: number };

export function rollDice(rng: () => number = Math.random): [number, number, number] {
  const die = () => 1 + Math.floor(rng() * 6);
  return [die(), die(), die()];
}

export function isTriple(dice: number[]): boolean {
  return dice[0] === dice[1] && dice[1] === dice[2];
}

export function sicboReturn(stake: number, bet: SicboBet, dice: number[]): number {
  const sum = dice[0]! + dice[1]! + dice[2]!;
  const triple = isTriple(dice);
  if (bet.kind === "big") return !triple && sum >= 11 && sum <= 17 ? stake * 2 : 0;
  if (bet.kind === "small") return !triple && sum >= 4 && sum <= 10 ? stake * 2 : 0;
  if (bet.kind === "triple") return triple ? stake * 31 : 0;
  const hits = dice.filter((die) => die === bet.face).length;
  if (hits === 0) return 0;
  return stake * (hits + 1);
}
