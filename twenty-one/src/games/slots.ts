export const REELS = ["7", "BAR", "樱桃", "铃铛", "星星"] as const;
export type Reel = (typeof REELS)[number];

const PAYOUT: Record<Reel, number> = {
  "7": 40,
  BAR: 20,
  樱桃: 12,
  铃铛: 8,
  星星: 5,
};

export function spinSlots(rng: () => number = Math.random): [Reel, Reel, Reel] {
  const reel = () => REELS[Math.floor(rng() * REELS.length)]!;
  return [reel(), reel(), reel()];
}

/** Returned chips, including the stake. Three of a kind pays the table. Two 7s pay 2 to 1. */
export function slotsReturn(stake: number, reels: Reel[]): number {
  if (reels[0] === reels[1] && reels[1] === reels[2]) {
    return stake * (PAYOUT[reels[0]!] ?? 0);
  }
  const sevens = reels.filter((reel) => reel === "7").length;
  if (sevens === 2) return stake * 3;
  return 0;
}
