export type Suit = "S" | "H" | "D" | "C";
export type Rank =
  | "A"
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "10"
  | "J"
  | "Q"
  | "K";

export interface Card {
  suit: Suit;
  rank: Rank;
}

export type Outcome = "player" | "dealer" | "push";

export interface Round {
  deck: Card[];
  player: Card[];
  dealer: Card[];
  phase: "player" | "done";
  outcome: Outcome | null;
  message: string;
}

const SUITS: Suit[] = ["S", "H", "D", "C"];
const RANKS: Rank[] = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];

export function newDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push({ suit, rank });
  }
  return deck;
}

export function shuffle(deck: Card[], rng: () => number = Math.random): Card[] {
  const next = deck.slice();
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const left = next[i];
    const right = next[j];
    if (!left || !right) continue;
    next[i] = right;
    next[j] = left;
  }
  return next;
}

export function handTotal(cards: Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.rank === "A") {
      aces += 1;
      total += 11;
    } else if (card.rank === "J" || card.rank === "Q" || card.rank === "K") {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return { total, soft: aces > 0 };
}

export function totalLabel(cards: Card[]): string {
  const { total, soft } = handTotal(cards);
  return soft ? `${total} · A 作 11` : String(total);
}

function draw(deck: Card[]): Card {
  const card = deck.pop();
  if (!card) throw new Error("牌堆空了");
  return card;
}

function isBlackjack(cards: Card[]): boolean {
  return cards.length === 2 && handTotal(cards).total === 21;
}

function settle(round: Round): Round {
  const player = handTotal(round.player).total;
  const dealer = handTotal(round.dealer).total;
  const playerBlackjack = isBlackjack(round.player);
  const dealerBlackjack = isBlackjack(round.dealer);
  round.phase = "done";

  if (player > 21) {
    round.outcome = "dealer";
    round.message = `你 ${player} 点，超过 21，庄家赢`;
    return round;
  }
  if (playerBlackjack && dealerBlackjack) {
    round.outcome = "push";
    round.message = "双方都是黑杰克，平局";
    return round;
  }
  if (playerBlackjack) {
    round.outcome = "player";
    round.message = `黑杰克。你 21 点，庄家 ${dealer} 点，你赢`;
    return round;
  }
  if (dealerBlackjack) {
    round.outcome = "dealer";
    round.message = `庄家黑杰克。庄家 21 点，你 ${player} 点，庄家赢`;
    return round;
  }
  if (dealer > 21) {
    round.outcome = "player";
    round.message = `庄家 ${dealer} 点，超过 21，你赢`;
    return round;
  }
  if (player > dealer) {
    round.outcome = "player";
    round.message = `你 ${player} 点，庄家 ${dealer} 点，你更接近 21`;
  } else if (dealer > player) {
    round.outcome = "dealer";
    round.message = `你 ${player} 点，庄家 ${dealer} 点，庄家更接近 21`;
  } else {
    round.outcome = "push";
    round.message = `双方都是 ${player} 点，平局`;
  }
  return round;
}

/** `deck` is dealt from the end: last card is the player's first card. */
export function startRound(deck: Card[]): Round {
  const pile = deck.slice();
  const player1 = draw(pile);
  const dealer1 = draw(pile);
  const player2 = draw(pile);
  const dealer2 = draw(pile);
  const round: Round = {
    deck: pile,
    player: [player1, player2],
    dealer: [dealer1, dealer2],
    phase: "player",
    outcome: null,
    message: "要牌，或停牌让庄家出牌",
  };
  if (isBlackjack(round.player) || isBlackjack(round.dealer)) return settle(round);
  return round;
}

export function freshRound(rng: () => number = Math.random): Round {
  return startRound(shuffle(newDeck(), rng));
}

export function hit(round: Round): Round {
  if (round.phase !== "player") return round;
  const next: Round = {
    ...round,
    deck: round.deck.slice(),
    player: round.player.slice(),
    dealer: round.dealer.slice(),
    message: "可以继续要牌，或停牌",
  };
  next.player.push(draw(next.deck));
  const total = handTotal(next.player).total;
  if (total > 21) return settle(next);
  if (total === 21) return playDealer(next);
  return next;
}

export function stand(round: Round): Round {
  if (round.phase !== "player") return round;
  return playDealer({
    ...round,
    deck: round.deck.slice(),
    player: round.player.slice(),
    dealer: round.dealer.slice(),
  });
}

function playDealer(round: Round): Round {
  while (handTotal(round.dealer).total < 17) {
    round.dealer.push(draw(round.deck));
  }
  return settle(round);
}

export function upcardTotal(round: Round): string {
  if (round.phase === "done") return totalLabel(round.dealer);
  const up = round.dealer[0];
  return up ? totalLabel([up]) : "—";
}
