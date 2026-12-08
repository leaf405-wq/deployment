import assert from "node:assert/strict";
import type { Card, Rank, Suit } from "./engine.ts";
import { baccaratReturn, bankerDraws, finishBaccarat, handPoint } from "./games/baccarat.ts";
import { compareDragon, dragonReturn } from "./games/dragon.ts";
import { fpcReturn } from "./games/fpc.ts";
import { lotteryHits, lotteryReturn } from "./games/lottery.ts";
import { compareScore, handName, scoreFive, scoreGold } from "./games/poker.ts";
import { pocketColor, rouletteReturn } from "./games/roulette.ts";
import { sicboReturn } from "./games/sicbo.ts";
import { slotsReturn } from "./games/slots.ts";
import { MATCHES, playMatch, sportsReturn } from "./games/sports.ts";

function card(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

assert.equal(handPoint([card("9", "S"), card("K", "H")]), 9);
assert.equal(bankerDraws(3, 8), false);
assert.equal(bankerDraws(3, 4), true);
assert.equal(bankerDraws(6, 7), true);
assert.equal(bankerDraws(6, 5), false);
assert.equal(bankerDraws(7, 6), false);
assert.equal(bankerDraws(5, null), true);

{
  const hand = finishBaccarat([
    card("4", "S"),
    card("3", "H"),
    card("5", "D"),
    card("4", "C"),
  ]);
  assert.equal(hand.player.length, 2);
  assert.equal(hand.banker.length, 2);
  assert.equal(hand.result, "player");
}

{
  const hand = finishBaccarat([
    card("2", "S"),
    card("K", "H"),
    card("3", "D"),
    card("3", "C"),
    card("8", "S"),
  ]);
  assert.equal(hand.player.length, 3);
  assert.equal(hand.banker.length, 2);
  assert.equal(hand.point.player, 3);
  assert.equal(hand.point.banker, 3);
  assert.equal(hand.result, "tie");
}

assert.equal(baccaratReturn(10, "player", "player"), 20);
assert.equal(baccaratReturn(10, "banker", "banker"), 19);
assert.equal(baccaratReturn(10, "player", "tie"), 10);
assert.equal(baccaratReturn(10, "tie", "tie"), 90);

assert.equal(compareDragon(card("A", "S"), card("K", "H")), "tiger");
assert.equal(compareDragon(card("Q", "S"), card("Q", "D")), "tie");
assert.equal(dragonReturn(10, "dragon", "tie"), 5);
assert.equal(dragonReturn(10, "tiger", "tiger"), 20);

assert.equal(pocketColor(0), "green");
assert.equal(pocketColor(1), "red");
assert.equal(pocketColor(2), "black");
assert.equal(rouletteReturn(10, { kind: "even", side: "red" }, 0), 0);
assert.equal(rouletteReturn(10, { kind: "straight", number: 17 }, 17), 360);

assert.equal(sicboReturn(10, { kind: "big" }, [6, 6, 6]), 0);
assert.equal(sicboReturn(10, { kind: "small" }, [1, 2, 3]), 20);
assert.equal(sicboReturn(10, { kind: "triple" }, [4, 4, 4]), 310);
assert.equal(sicboReturn(10, { kind: "face", face: 5 }, [5, 5, 1]), 30);

assert.equal(fpcReturn(10, "虾", ["虾", "鱼", "虾"]), 30);
assert.equal(fpcReturn(10, "鸡", ["鱼", "虾", "蟹"]), 0);

{
  const pair = scoreFive([card("A", "S"), card("A", "H"), card("K", "D"), card("9", "C"), card("4", "S")]);
  const high = scoreFive([card("A", "S"), card("K", "H"), card("Q", "D"), card("9", "C"), card("4", "S")]);
  assert.equal(handName(pair), "一对");
  assert.ok(compareScore(pair, high) > 0);
  const wheel = scoreFive([card("A", "S"), card("2", "H"), card("3", "D"), card("4", "C"), card("5", "S")]);
  assert.equal(handName(wheel), "顺子");
  assert.equal(wheel[1], 5);
  const flush = scoreFive([card("2", "H"), card("5", "H"), card("9", "H"), card("J", "H"), card("K", "H")]);
  assert.ok(compareScore(flush, wheel) > 0);
}

{
  const trip = scoreGold([card("9", "S"), card("9", "H"), card("9", "D")]);
  const pair = scoreGold([card("A", "S"), card("A", "H"), card("K", "D")]);
  const wheel = scoreGold([card("A", "S"), card("2", "H"), card("3", "D")]);
  assert.equal(trip[0], 6);
  assert.ok(compareScore(trip, pair) > 0);
  assert.equal(wheel[0], 3);
  assert.equal(wheel[1], 3);
}

assert.equal(slotsReturn(10, ["7", "7", "7"]), 400);
assert.equal(slotsReturn(10, ["7", "7", "星星"]), 30);
assert.equal(slotsReturn(10, ["樱桃", "铃铛", "星星"]), 0);

assert.equal(lotteryHits([1, 2, 3, 4], [4, 3, 9, 2]), 3);
assert.equal(lotteryReturn(10, 3), 60);
assert.equal(lotteryReturn(10, 1), 0);

{
  const match = MATCHES[0]!;
  const result = playMatch(match, () => 0);
  assert.equal(result.side, "home");
  assert.ok(sportsReturn(10, match, "home", result.side) > 10);
  assert.equal(sportsReturn(10, match, "away", result.side), 0);
}

console.log("paradise games ok");
