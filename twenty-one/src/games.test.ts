import assert from "node:assert/strict";
import type { Card, Rank, Suit } from "./engine.ts";
import { baccaratReturn, bankerDraws, finishBaccarat, handPoint } from "./games/baccarat.ts";
import { compareDragon, dragonReturn } from "./games/dragon.ts";
import { fpcReturn } from "./games/fpc.ts";
import { answer, beats, dealClimb, openClimb, readCombo, starter, type ClimbCard } from "./games/climb.ts";
import { drawLotteryReveal, lotteryHits, lotteryReturn } from "./games/lottery.ts";
import {
  MAX_SPEED,
  RACE_SEGMENTS,
  RACE_TRACKS,
  SEGMENT_LENGTH,
  TRACK_LENGTH,
  raceBraking,
  raceKmh,
  selectTrack,
  trackClosure,
  raceBump,
  raceGapMeters,
  raceGear,
  racePlace,
  raceReturn,
  stepPlayer,
  stepRival,
  type RaceCar,
} from "./games/race.ts";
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

{
  const reveal = drawLotteryReveal(() => 0);
  assert.equal(reveal.length, 4);
  assert.equal(new Set(reveal).size, 4);
}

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

{
  const single = readCombo([{ rank: 0, suit: 0 }]);
  const higher = readCombo([{ rank: 1, suit: 0 }]);
  const bomb = readCombo([
    { rank: 3, suit: 0 },
    { rank: 3, suit: 1 },
    { rank: 3, suit: 2 },
    { rank: 3, suit: 3 },
  ]);
  assert.ok(single && higher && bomb);
  assert.equal(beats(higher!, single!), true);
  assert.equal(beats(single!, higher!), false);
  assert.equal(beats(bomb!, higher!), true);
  const hands = dealClimb(() => 0.3);
  assert.equal(hands.reduce((sum, hand) => sum + hand.length, 0), 51);
  const table = openClimb(() => 0.2);
  assert.ok(table.turn === starter(table.hands));
  const lead = answer(table.hands[table.turn]!, null);
  assert.ok(lead);
  let guard = 0;
  let winner = -1;
  const live = table;
  while (live.winner === null && guard < 500) {
    const play = answer(live.hands[live.turn]!, live.lead);
    if (!play) {
      live.passes += 1;
      live.turn = (live.turn + 1) % 3;
      if (live.passes >= 2) {
        live.passes = 0;
        live.lead = null;
      }
    } else {
      for (const card of play.cards) {
        const hand = live.hands[live.turn]!;
        const index = hand.findIndex((item: ClimbCard) => item.rank === card.rank && item.suit === card.suit);
        hand.splice(index, 1);
      }
      if (live.hands[live.turn]!.length === 0) {
        winner = live.turn;
        break;
      }
      live.lead = play;
      live.passes = 0;
      live.turn = (live.turn + 1) % 3;
    }
    guard += 1;
  }
  assert.ok(winner >= 0);
}

assert.equal(raceReturn(true), 200);
assert.equal(raceReturn(false), 0);
assert.equal(raceGear(40), 1);
assert.equal(raceGear(300), 7);
assert.equal(raceGapMeters(100, [80, 500]), ((500 - 100) / 200) * 5);
assert.equal(raceGapMeters(900, [100, 400]), null);
{
  const back: RaceCar = { z: 1000, x: 0, speed: 2200 };
  const front: RaceCar = { z: 1120, x: 0.05, speed: 1400 };
  const backX = back.x;
  const frontX = front.x;
  assert.equal(raceBump(back, front), true, "overlapping cars collide");
  assert.equal(back.speed, 2200, "a bump does not brake");
  assert.equal(front.speed, 1400, "the car in front keeps its speed");
  assert.ok(back.x < backX && front.x > frontX, "both cars bounce apart");
  assert.ok(Math.abs(back.x - front.x) > 0.5, "the bounce leaves a gap");
  const clearBack: RaceCar = { z: 1000, x: -0.32, speed: 2200 };
  const clearFront: RaceCar = { z: 1120, x: 0.32, speed: 1400 };
  assert.equal(raceBump(clearBack, clearFront), false, "a gap beside the car is a clean pass");
  assert.equal(clearBack.x, -0.32);
  assert.equal(clearFront.x, 0.32);
  back.cool = 0;
  front.cool = 0;
  assert.equal(raceBump(back, front), false, "after the bounce the cars are clear");
}
assert.ok(raceKmh(MAX_SPEED) > 300 && raceKmh(MAX_SPEED) < 330);
selectTrack("monza");
{
  const hairpin = RACE_SEGMENTS.find((segment) => Math.abs(segment.curve) >= 4);
  assert.ok(hairpin, "the lap has a hairpin");
  assert.equal(raceBraking(MAX_SPEED, hairpin.index * SEGMENT_LENGTH), false);
  assert.equal(raceBraking(MAX_SPEED, hairpin.index * SEGMENT_LENGTH, true), true);
}
{
  assert.equal(RACE_TRACKS.length, 5);
  for (const track of RACE_TRACKS) {
    selectTrack(track.id);
    const loop = trackClosure();
    assert.ok(Math.hypot(loop.x, loop.y) < 1.5, `${track.name} returns to the start`);
    const spin = Math.atan2(Math.sin(loop.turn), Math.cos(loop.turn));
    assert.ok(Math.abs(spin) < 0.05, `${track.name} finishes pointing along the start`);
  }
  selectTrack("monza");
  const monza = trackClosure();
  assert.ok(Math.abs(Math.abs(monza.turn) - Math.PI * 2) < 0.05, "Monza turns a full circle");
  const monzaLength = TRACK_LENGTH;
  selectTrack("monaco");
  assert.notEqual(TRACK_LENGTH, monzaLength);
  selectTrack("monza");
}
assert.equal(raceBraking(MAX_SPEED, 0), false);

{
  const rival: RaceCar = { z: 400, x: 0, speed: 1800 };
  let farthest = 0;
  for (let step = 0; step < 8000 && rival.z < TRACK_LENGTH; step += 1) {
    stepRival(rival, 0.9, 0.05);
    farthest = Math.max(farthest, Math.abs(rival.x));
  }
  assert.ok(rival.z >= TRACK_LENGTH, "rival finishes the lap");
  assert.ok(farthest <= 0.75, "rival stays on the asphalt");
  const lined: RaceCar = { z: 400, x: 0.64, lane: 0.64, speed: 1800 };
  stepRival(lined, 0.96, 0.2);
  assert.ok(Math.abs(lined.x - 0.64) < 0.08, "a rival holds the side lane so the other side stays open");
}

{
  const straight: RaceCar = { z: 80, x: 0.2, speed: MAX_SPEED };
  for (let step = 0; step < 40; step += 1) stepPlayer(straight, 0, "up", 0.05);
  assert.ok(Math.abs(straight.x - 0.2) < 0.02, "a fast straight does not pull the car off line");
  assert.ok(straight.speed > 3400, "the straight does not brake");
  const hairpin = RACE_SEGMENTS.find((segment) => Math.abs(segment.curve) >= 4)!;
  const approach = (hairpin.index - 10) * SEGMENT_LENGTH;
  const missed: RaceCar = { z: approach, x: 0, speed: MAX_SPEED };
  for (let step = 0; step < 22; step += 1) stepPlayer(missed, 0, "up", 0.05);
  assert.equal(missed.speed, MAX_SPEED, "a fast corner does not brake");
  assert.ok(Math.abs(missed.x) > 0.8, "a corner leaves the lane unless you steer");
  const countered: RaceCar = { z: approach, x: 0, speed: MAX_SPEED };
  const ignored: RaceCar = { z: approach, x: 0, speed: MAX_SPEED };
  stepPlayer(countered, Math.sign(hairpin.curve), "up", 0.05);
  stepPlayer(ignored, 0, "up", 0.05);
  assert.ok(Math.abs(countered.x) < Math.abs(ignored.x), "the matching direction counters the bend");
  const planted: RaceCar = { z: approach, x: 0, speed: 500 };
  for (let step = 0; step < 22; step += 1) stepPlayer(planted, 0, "coast", 0.05);
  assert.ok(Math.abs(planted.x) < Math.abs(missed.x) * 0.45, "a slower corner asks for less steering");
  const braking: RaceCar = { z: 80, x: 0, speed: MAX_SPEED };
  stepPlayer(braking, 0, "down", 0.05);
  assert.ok(braking.speed < MAX_SPEED, "down trims speed");
  assert.ok(braking.speed > MAX_SPEED - 200, "one moment of brake is only a small step");
  const held: RaceCar = { z: 80, x: 0, speed: MAX_SPEED };
  for (let step = 0; step < 20; step += 1) stepPlayer(held, 0, "down", 0.05);
  assert.ok(held.speed < braking.speed, "holding down keeps slowing");
  const coast: RaceCar = { z: 80, x: 0, speed: 2400 };
  stepPlayer(coast, 0, "coast", 0.5);
  assert.equal(coast.speed, 2400);
  const wide: RaceCar = { z: approach, x: 1.5, speed: MAX_SPEED };
  for (let step = 0; step < 30; step += 1) stepPlayer(wide, 0, "up", 0.05);
  assert.equal(wide.speed, MAX_SPEED, "only the down button slows the car");
  const shoved: RaceCar = { z: 80, x: 0, speed: 2000 };
  for (let step = 0; step < 80; step += 1) stepPlayer(shoved, 1, "up", 0.05);
  assert.ok(Math.abs(shoved.x) > 1, "holding the wheel still changes lane");
  const ahead = racePlace(100, [40, 180]);
  assert.equal(ahead, 2);
}

console.log("paradise games ok");
