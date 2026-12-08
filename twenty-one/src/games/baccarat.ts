import { newDeck, shuffle, type Card } from "../engine.ts";

export type Side = "player" | "banker" | "tie";

export interface BaccaratHand {
  player: Card[];
  banker: Card[];
  point: { player: number; banker: number };
  result: Side;
}

export function pip(card: Card): number {
  if (card.rank === "A") return 1;
  if (card.rank === "10" || card.rank === "J" || card.rank === "Q" || card.rank === "K") return 0;
  return Number(card.rank);
}

export function handPoint(cards: Card[]): number {
  return cards.reduce((sum, card) => sum + pip(card), 0) % 10;
}

function take(queue: Card[]): Card {
  const card = queue.shift();
  if (!card) throw new Error("牌不够");
  return card;
}

/** Banker draws a third card under punto banco. `third` is null when the player stood. */
export function bankerDraws(total: number, third: number | null): boolean {
  if (third === null) return total <= 5;
  if (total <= 2) return true;
  if (total === 3) return third !== 8;
  if (total === 4) return third !== 0 && third !== 1 && third !== 8 && third !== 9;
  if (total === 5) return third >= 4 && third <= 7;
  if (total === 6) return third === 6 || third === 7;
  return false;
}

/** `queue` is dealt from the front: player, banker, player, banker, then thirds. */
export function finishBaccarat(queue: Card[]): BaccaratHand {
  const shoe = queue.slice();
  const playerFirst = take(shoe);
  const bankerFirst = take(shoe);
  const player = [playerFirst, take(shoe)];
  const banker = [bankerFirst, take(shoe)];
  const playerPoint = handPoint(player);
  const bankerPoint = handPoint(banker);
  const natural = playerPoint >= 8 || bankerPoint >= 8;
  if (!natural) {
    let third: number | null = null;
    if (playerPoint <= 5) {
      const card = take(shoe);
      player.push(card);
      third = pip(card);
    }
    if (bankerDraws(bankerPoint, third)) banker.push(take(shoe));
  }
  const point = { player: handPoint(player), banker: handPoint(banker) };
  const result: Side =
    point.player > point.banker ? "player" : point.banker > point.player ? "banker" : "tie";
  return { player, banker, point, result };
}

export function dealBaccarat(rng: () => number = Math.random): BaccaratHand {
  return finishBaccarat(shuffle(newDeck(), rng));
}

/** Chips returned, including the stake. Tie pushes the player and banker bets. */
export function baccaratReturn(stake: number, bet: Side, result: Side): number {
  if (bet === "tie") return result === "tie" ? stake * 9 : 0;
  if (result === "tie") return stake;
  if (bet !== result) return 0;
  if (bet === "banker") return stake + Math.floor(stake * 0.95);
  return stake * 2;
}
