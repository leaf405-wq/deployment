export interface ClimbCard {
  rank: number;
  suit: number;
}

export type ComboKind = "single" | "pair" | "triple" | "straight" | "bomb";

export interface Combo {
  kind: ComboKind;
  rank: number;
  length: number;
  cards: ClimbCard[];
}

export interface ClimbTable {
  hands: ClimbCard[][];
  turn: number;
  lead: Combo | null;
  passes: number;
  winner: number | null;
}

const RANK_LABEL = ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"];
const SUIT_LABEL = ["♠", "♥", "♦", "♣"];

export function cardKey(card: ClimbCard): string {
  return `${card.rank}-${card.suit}`;
}

export function cardLabel(card: ClimbCard): string {
  return `${SUIT_LABEL[card.suit] ?? ""}${RANK_LABEL[card.rank] ?? ""}`;
}

export function isRed(card: ClimbCard): boolean {
  return card.suit === 1 || card.suit === 2;
}

function byRank(a: ClimbCard, b: ClimbCard): number {
  return a.rank - b.rank || a.suit - b.suit;
}

export function readCombo(cards: ClimbCard[]): Combo | null {
  if (cards.length === 0) return null;
  const ranks = cards.map((card) => card.rank).sort((a, b) => a - b);
  if (cards.length === 1) return { kind: "single", rank: ranks[0]!, length: 1, cards };
  if (cards.length === 2 && ranks[0] === ranks[1]) return { kind: "pair", rank: ranks[0]!, length: 2, cards };
  if (cards.length === 3 && ranks[0] === ranks[2]) return { kind: "triple", rank: ranks[0]!, length: 3, cards };
  if (cards.length === 4 && ranks[0] === ranks[3]) return { kind: "bomb", rank: ranks[0]!, length: 4, cards };
  if (cards.length < 5) return null;
  if (new Set(ranks).size !== ranks.length) return null;
  if (ranks.some((rank) => rank === 12)) return null;
  for (let index = 1; index < ranks.length; index += 1) {
    if (ranks[index] !== ranks[index - 1]! + 1) return null;
  }
  return { kind: "straight", rank: ranks[ranks.length - 1]!, length: ranks.length, cards };
}

export function beats(next: Combo, previous: Combo | null): boolean {
  if (!previous) return true;
  if (next.kind === "bomb" && previous.kind !== "bomb") return true;
  if (next.kind === "bomb" && previous.kind === "bomb") return next.rank > previous.rank;
  if (previous.kind === "bomb") return false;
  return next.kind === previous.kind && next.length === previous.length && next.rank > previous.rank;
}

export function dealClimb(rng: () => number = Math.random): ClimbCard[][] {
  const deck: ClimbCard[] = [];
  for (let suit = 0; suit < 4; suit += 1) {
    for (let rank = 0; rank < 13; rank += 1) deck.push({ rank, suit });
  }
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const current = deck[index]!;
    deck[index] = deck[swap]!;
    deck[swap] = current;
  }
  return [deck.slice(0, 17), deck.slice(17, 34), deck.slice(34, 51)];
}

export function starter(hands: ClimbCard[][]): number {
  let player = 0;
  let best = hands[0]![0]!;
  hands.forEach((hand, index) => {
    for (const card of hand) {
      if (byRank(card, best) < 0) {
        best = card;
        player = index;
      }
    }
  });
  return player;
}

function grouped(hand: ClimbCard[]): Map<number, ClimbCard[]> {
  const groups = new Map<number, ClimbCard[]>();
  for (const card of hand) {
    const bucket = groups.get(card.rank) ?? [];
    bucket.push(card);
    groups.set(card.rank, bucket);
  }
  return groups;
}

function allCombos(hand: ClimbCard[]): Combo[] {
  const found: Combo[] = [];
  const groups = grouped(hand);
  for (const [rank, cards] of groups) {
    found.push({ kind: "single", rank, length: 1, cards: cards.slice(0, 1) });
    if (cards.length >= 2) found.push({ kind: "pair", rank, length: 2, cards: cards.slice(0, 2) });
    if (cards.length >= 3) found.push({ kind: "triple", rank, length: 3, cards: cards.slice(0, 3) });
    if (cards.length >= 4) found.push({ kind: "bomb", rank, length: 4, cards: cards.slice(0, 4) });
  }
  const ranks = [...groups.keys()].filter((rank) => rank < 12).sort((a, b) => a - b);
  for (let start = 0; start < ranks.length; start += 1) {
    for (let end = start + 4; end <= ranks.length; end += 1) {
      const slice = ranks.slice(start, end);
      const straight = slice.every((rank, index) => index === 0 || rank === slice[index - 1]! + 1);
      if (!straight) continue;
      const cards = slice.map((rank) => groups.get(rank)![0]!);
      found.push({ kind: "straight", rank: slice[slice.length - 1]!, length: slice.length, cards });
    }
  }
  return found;
}

export function answer(hand: ClimbCard[], lead: Combo | null): Combo | null {
  const options = allCombos(hand).filter((combo) => beats(combo, lead));
  options.sort((left, right) => {
    const leftBomb = left.kind === "bomb" ? 1 : 0;
    const rightBomb = right.kind === "bomb" ? 1 : 0;
    if (leftBomb !== rightBomb) return leftBomb - rightBomb;
    if (left.rank !== right.rank) return left.rank - right.rank;
    return left.length - right.length;
  });
  return options[0] ?? null;
}

function sameCard(left: ClimbCard, right: ClimbCard): boolean {
  return left.rank === right.rank && left.suit === right.suit;
}

export function openClimb(rng: () => number = Math.random): ClimbTable {
  const hands = dealClimb(rng).map((hand) => hand.sort(byRank));
  return { hands, turn: starter(hands), lead: null, passes: 0, winner: null };
}

export function applyPlay(table: ClimbTable, combo: Combo): void {
  const hand = table.hands[table.turn]!;
  for (const card of combo.cards) {
    const index = hand.findIndex((item) => sameCard(item, card));
    if (index >= 0) hand.splice(index, 1);
  }
  if (hand.length === 0) {
    table.winner = table.turn;
    return;
  }
  table.lead = combo;
  table.passes = 0;
  table.turn = (table.turn + 1) % 3;
}

export function applyPass(table: ClimbTable): void {
  table.passes += 1;
  table.turn = (table.turn + 1) % 3;
  if (table.passes >= 2) {
    table.passes = 0;
    table.lead = null;
  }
}

export function comboText(combo: Combo): string {
  return combo.cards
    .slice()
    .sort(byRank)
    .map((card) => cardLabel(card))
    .join(" ");
}
