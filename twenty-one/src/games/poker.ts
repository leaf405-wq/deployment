import { newDeck, shuffle, type Card, type Rank } from "../engine.ts";

const VALUE: Record<Rank, number> = {
  A: 14,
  K: 13,
  Q: 12,
  J: 11,
  "10": 10,
  "9": 9,
  "8": 8,
  "7": 7,
  "6": 6,
  "5": 5,
  "4": 4,
  "3": 3,
  "2": 2,
};

export function rankValue(card: Card): number {
  return VALUE[card.rank];
}

export function compareScore(left: number[], right: number[]): number {
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

function straightHigh(ranks: number[]): number {
  const unique = [...new Set(ranks)].sort((a, b) => b - a);
  if (unique.length !== 5) return 0;
  if (unique[0]! - unique[4]! === 4) return unique[0]!;
  if (unique.join(",") === "14,5,4,3,2") return 5;
  return 0;
}

export function scoreFive(cards: Card[]): number[] {
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0]?.suit);
  const counts = new Map<number, number>();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const straight = straightHigh(ranks);
  const lead = groups[0];
  const second = groups[1];
  if (!lead || !second) return [0, ...ranks];
  if (flush && straight) return [8, straight];
  if (lead[1] === 4) return [7, lead[0], second[0]];
  if (lead[1] === 3 && second[1] === 2) return [6, lead[0], second[0]];
  if (flush) return [5, ...ranks];
  if (straight) return [4, straight];
  if (lead[1] === 3) return [3, lead[0], ...groups.slice(1).map((group) => group[0])];
  if (lead[1] === 2 && second[1] === 2) {
    const kicker = groups[2]?.[0] ?? 0;
    return [2, lead[0], second[0], kicker];
  }
  if (lead[1] === 2) return [1, lead[0], ...groups.slice(1).map((group) => group[0])];
  return [0, ...ranks];
}

function combinations(cards: Card[]): Card[][] {
  const hands: Card[][] = [];
  for (let a = 0; a < cards.length; a += 1) {
    for (let b = a + 1; b < cards.length; b += 1) {
      for (let c = b + 1; c < cards.length; c += 1) {
        for (let d = c + 1; d < cards.length; d += 1) {
          for (let e = d + 1; e < cards.length; e += 1) {
            const hand = [cards[a], cards[b], cards[c], cards[d], cards[e]].filter(
              (card): card is Card => Boolean(card),
            );
            hands.push(hand);
          }
        }
      }
    }
  }
  return hands;
}

export function bestHand(cards: Card[]): number[] {
  if (cards.length < 5) return scoreHole(cards);
  return combinations(cards).reduce((best, hand) => {
    const score = scoreFive(hand);
    return compareScore(score, best) > 0 ? score : best;
  }, [0]);
}

function scoreHole(cards: Card[]): number[] {
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  if (ranks.length === 2 && ranks[0] === ranks[1]) return [1, ranks[0] ?? 0];
  return [0, ...ranks];
}

export const HAND_NAME = ["高牌", "一对", "两对", "三条", "顺子", "同花", "葫芦", "四条", "同花顺"];

export function handName(score: number[]): string {
  return HAND_NAME[score[0] ?? 0] ?? "高牌";
}

function draw(deck: Card[]): Card {
  const card = deck.pop();
  if (!card) throw new Error("牌不够");
  return card;
}

export interface Holdem {
  deck: Card[];
  player: Card[];
  npc: Card[];
  board: Card[];
  street: "preflop" | "flop" | "turn" | "river" | "done";
  pot: number;
  playerIn: number;
  npcIn: number;
  winner: "player" | "npc" | "push" | null;
  message: string;
}

const STREETS = ["preflop", "flop", "turn", "river"] as const;

export function startHoldem(blind: number, rng: () => number = Math.random): Holdem {
  const deck = shuffle(newDeck(), rng);
  return {
    deck,
    player: [draw(deck), draw(deck)],
    npc: [draw(deck), draw(deck)],
    board: [],
    street: "preflop",
    pot: blind * 2,
    playerIn: blind,
    npcIn: blind,
    winner: null,
    message: "翻牌前。可以过牌、下注，或弃牌。",
  };
}

function dealBoard(state: Holdem): void {
  const count = state.board.length === 0 ? 3 : 1;
  for (let index = 0; index < count; index += 1) state.board.push(draw(state.deck));
}

function streetName(street: Holdem["street"]): string {
  if (street === "flop") return "翻牌";
  if (street === "turn") return "转牌";
  if (street === "river") return "河牌";
  return "翻牌前";
}

function finishShowdown(state: Holdem): Holdem {
  const playerScore = bestHand([...state.player, ...state.board]);
  const npcScore = bestHand([...state.npc, ...state.board]);
  const delta = compareScore(playerScore, npcScore);
  state.street = "done";
  if (delta > 0) {
    state.winner = "player";
    state.message = `你的${handName(playerScore)}大过庄家的${handName(npcScore)}`;
  } else if (delta < 0) {
    state.winner = "npc";
    state.message = `庄家的${handName(npcScore)}大过你的${handName(playerScore)}`;
  } else {
    state.winner = "push";
    state.message = `双方都是${handName(playerScore)}，平分底池`;
  }
  return state;
}

function advance(state: Holdem): Holdem {
  const index = STREETS.indexOf(state.street as (typeof STREETS)[number]);
  if (index >= STREETS.length - 1) return finishShowdown(state);
  const next = STREETS[index + 1];
  if (!next) return finishShowdown(state);
  state.street = next;
  dealBoard(state);
  state.message = `${streetName(next)}已发出。可以过牌、下注，或弃牌。`;
  return state;
}

export function holdemFold(state: Holdem): Holdem {
  if (state.street === "done") return state;
  return {
    ...state,
    street: "done",
    winner: "npc",
    message: "你弃牌，庄家赢下底池",
  };
}

function npcCalls(state: Holdem): boolean {
  const score = bestHand([...state.npc, ...state.board]);
  if ((score[0] ?? 0) >= 1) return true;
  const hole = state.npc.map(rankValue).sort((a, b) => b - a);
  return state.board.length === 0 && (hole[0] ?? 0) >= 12 && (hole[1] ?? 0) >= 10;
}

export function holdemCheck(state: Holdem): Holdem {
  if (state.street === "done") return state;
  return advance({ ...state, deck: state.deck.slice(), player: state.player.slice(), npc: state.npc.slice(), board: state.board.slice() });
}

export function holdemBet(state: Holdem, amount: number): Holdem {
  if (state.street === "done") return state;
  const next: Holdem = {
    ...state,
    deck: state.deck.slice(),
    player: state.player.slice(),
    npc: state.npc.slice(),
    board: state.board.slice(),
    pot: state.pot + amount,
    playerIn: state.playerIn + amount,
  };
  if (!npcCalls(next)) {
    next.street = "done";
    next.winner = "player";
    next.message = "庄家弃牌，你赢下底池";
    return next;
  }
  next.pot += amount;
  next.npcIn += amount;
  const followed = advance(next);
  followed.message = `庄家跟注。${followed.message}`;
  return followed;
}

export function holdemReturn(state: Holdem): number {
  if (state.winner === "player") return state.pot;
  if (state.winner === "push") return state.playerIn;
  return 0;
}

export interface GoldFlower {
  player: Card[];
  npc: Card[];
  winner: "player" | "npc" | "push" | null;
  message: string;
}

function straight3(ranks: number[]): number {
  const [a, b, c] = [...ranks].sort((left, right) => right - left);
  if (a === undefined || b === undefined || c === undefined) return 0;
  if (a === 14 && b === 3 && c === 2) return 3;
  if (a === b + 1 && b === c + 1) return a;
  return 0;
}

/** 豹子 > 同花顺 > 同花 > 顺子 > 对子 > 散牌。A23 是最小的顺子。 */
export function scoreGold(cards: Card[]): number[] {
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0]?.suit);
  const trip = ranks[0] === ranks[2];
  const pair = !trip && (ranks[0] === ranks[1] || ranks[1] === ranks[2]);
  const straight = straight3(ranks);
  if (trip) return [6, ranks[0] ?? 0];
  if (straight && flush) return [5, straight];
  if (flush) return [4, ...ranks];
  if (straight) return [3, straight];
  if (pair) {
    const paired = ranks[0] === ranks[1] ? ranks[0] : ranks[1];
    const kicker = ranks.find((rank) => rank !== paired) ?? 0;
    return [2, paired ?? 0, kicker];
  }
  return [1, ...ranks];
}

export const GOLD_NAME = ["", "散牌", "对子", "顺子", "同花", "同花顺", "豹子"];

export function dealGold(rng: () => number = Math.random): GoldFlower {
  const deck = shuffle(newDeck(), rng);
  return {
    player: [draw(deck), draw(deck), draw(deck)],
    npc: [draw(deck), draw(deck), draw(deck)],
    winner: null,
    message: "看过三张牌后，弃牌或开牌。",
  };
}

export function goldOpen(state: GoldFlower): GoldFlower {
  const delta = compareScore(scoreGold(state.player), scoreGold(state.npc));
  if (delta > 0) {
    return { ...state, winner: "player", message: `你的${GOLD_NAME[scoreGold(state.player)[0] ?? 1]}更大` };
  }
  if (delta < 0) {
    return { ...state, winner: "npc", message: `庄家的${GOLD_NAME[scoreGold(state.npc)[0] ?? 1]}更大` };
  }
  return { ...state, winner: "push", message: "牌力相同，退回筹码" };
}
