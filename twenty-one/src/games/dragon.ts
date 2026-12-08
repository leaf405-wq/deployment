import { newDeck, shuffle, type Card, type Rank } from "../engine.ts";

const RANK_VALUE: Record<Rank, number> = {
  A: 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  J: 11,
  Q: 12,
  K: 13,
};

export type DragonSide = "dragon" | "tiger" | "tie";

export function rankValue(card: Card): number {
  return RANK_VALUE[card.rank];
}

export function compareDragon(dragon: Card, tiger: Card): DragonSide {
  const left = rankValue(dragon);
  const right = rankValue(tiger);
  if (left > right) return "dragon";
  if (right > left) return "tiger";
  return "tie";
}

export function dealDragon(rng: () => number = Math.random): { dragon: Card; tiger: Card; result: DragonSide } {
  const deck = shuffle(newDeck(), rng);
  const dragon = deck.pop();
  const tiger = deck.pop();
  if (!dragon || !tiger) throw new Error("牌不够");
  return { dragon, tiger, result: compareDragon(dragon, tiger) };
}

export function dragonReturn(stake: number, bet: DragonSide, result: DragonSide): number {
  if (bet === "tie") return result === "tie" ? stake * 9 : 0;
  if (result === "tie") return Math.floor(stake / 2);
  return bet === result ? stake * 2 : 0;
}
