export const LOTTERY_MAX = 20;
export const LOTTERY_PICKS = 4;

export function drawLotteryReveal(rng: () => number = Math.random): number[] {
  const pool = Array.from({ length: LOTTERY_MAX }, (_, index) => index + 1);
  const drawn: number[] = [];
  for (let count = 0; count < LOTTERY_PICKS; count += 1) {
    const index = Math.floor(rng() * pool.length);
    const number = pool.splice(index, 1)[0];
    if (number) drawn.push(number);
  }
  return drawn;
}

export function drawLottery(rng: () => number = Math.random): number[] {
  return drawLotteryReveal(rng).slice().sort((a, b) => a - b);
}

export function lotteryHits(picks: number[], drawn: number[]): number {
  const set = new Set(drawn);
  return picks.filter((number) => set.has(number)).length;
}

/** 2 numbers returns the stake. 3 pays 5 to 1. 4 pays 20 to 1. */
export function lotteryReturn(stake: number, hits: number): number {
  if (hits >= 4) return stake * 21;
  if (hits === 3) return stake * 6;
  if (hits === 2) return stake;
  return 0;
}
