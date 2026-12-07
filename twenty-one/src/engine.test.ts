import assert from "node:assert/strict";
import {
  freshRound,
  handTotal,
  hit,
  stand,
  startRound,
  type Card,
  type Rank,
  type Suit,
} from "./engine.ts";

function card(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

/** Arguments are deal order: player, dealer, player, dealer, then later draws. */
function roundFrom(...order: Card[]) {
  return startRound([...order].reverse());
}

const totals: Array<[Card[], number, boolean]> = [
  [[card("A", "S"), card("K", "H")], 21, true],
  [[card("A", "S"), card("A", "H"), card("9", "D")], 21, true],
  [[card("A", "S"), card("A", "H"), card("A", "D")], 13, true],
  [[card("K", "S"), card("Q", "H"), card("2", "D")], 22, false],
  [[card("A", "S"), card("6", "H")], 17, true],
  [[card("A", "S"), card("6", "H"), card("10", "D")], 17, false],
];

for (const [cards, total, soft] of totals) {
  const got = handTotal(cards);
  assert.equal(got.total, total, cards.map((c) => c.rank).join(""));
  assert.equal(got.soft, soft);
}

{
  const round = roundFrom(card("A", "S"), card("10", "H"), card("K", "D"), card("9", "C"));
  assert.equal(round.outcome, "player");
  assert.equal(round.dealer.length, 2);
  assert.match(round.message, /黑杰克/);
}

{
  const round = roundFrom(card("A", "S"), card("A", "H"), card("K", "D"), card("Q", "C"));
  assert.equal(round.outcome, "push");
  assert.match(round.message, /平局/);
}

{
  const round = roundFrom(card("10", "S"), card("A", "H"), card("Q", "D"), card("K", "C"));
  assert.equal(round.outcome, "dealer");
  assert.equal(round.phase, "done");
  assert.equal(hit(round), round);
}

{
  const dealt = roundFrom(card("10", "S"), card("5", "H"), card("9", "D"), card("6", "C"), card("K", "S"));
  const busted = hit(dealt);
  assert.equal(handTotal(busted.player).total, 29);
  assert.equal(busted.outcome, "dealer");
  assert.equal(busted.dealer.length, 2);
}

{
  const dealt = roundFrom(
    card("10", "S"),
    card("10", "H"),
    card("6", "D"),
    card("7", "C"),
    card("5", "S"),
  );
  const done = hit(dealt);
  assert.equal(handTotal(done.player).total, 21);
  assert.equal(handTotal(done.dealer).total, 17);
  assert.equal(done.outcome, "player");
  assert.equal(done.dealer.length, 2);
}

{
  const dealt = roundFrom(
    card("10", "S"),
    card("10", "H"),
    card("9", "D"),
    card("6", "C"),
    card("5", "S"),
  );
  const done = stand(dealt);
  assert.equal(handTotal(done.dealer).total, 21);
  assert.equal(done.outcome, "dealer");
  assert.match(done.message, /庄家更接近 21/);
}

{
  const dealt = roundFrom(card("10", "S"), card("10", "H"), card("8", "D"), card("7", "C"));
  const done = stand(dealt);
  assert.equal(done.dealer.length, 2);
  assert.equal(done.outcome, "player");
}

{
  const dealt = roundFrom(card("10", "S"), card("10", "H"), card("9", "D"), card("9", "C"));
  const done = stand(dealt);
  assert.equal(done.outcome, "push");
  assert.match(done.message, /19 点，平局/);
}

{
  const dealt = roundFrom(
    card("10", "S"),
    card("10", "H"),
    card("7", "D"),
    card("6", "C"),
    card("K", "S"),
  );
  const done = stand(dealt);
  assert.equal(handTotal(done.dealer).total, 26);
  assert.equal(done.outcome, "player");
  assert.match(done.message, /超过 21，你赢/);
}

{
  const dealt = roundFrom(card("10", "S"), card("A", "H"), card("9", "D"), card("6", "C"));
  const done = stand(dealt);
  assert.equal(done.dealer.length, 2);
  assert.equal(handTotal(done.dealer).total, 17);
  assert.equal(done.outcome, "player");
}

{
  const round = freshRound(() => 0.42);
  const seen = new Set([...round.player, ...round.dealer, ...round.deck].map((c) => `${c.rank}${c.suit}`));
  assert.equal(seen.size, 52);
  assert.equal(round.player.length + round.dealer.length + round.deck.length, 52);
}

console.log("blackjack engine ok");
