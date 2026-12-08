export const FPC_FACES = ["鱼", "虾", "蟹", "钱", "葫芦", "鸡"] as const;
export type FpcFace = (typeof FPC_FACES)[number];

export function rollFpc(rng: () => number = Math.random): [FpcFace, FpcFace, FpcFace] {
  const face = () => FPC_FACES[Math.floor(rng() * FPC_FACES.length)]!;
  return [face(), face(), face()];
}

/** One match returns the stake plus one stake. Two matches pay 2 to 1, three pay 3 to 1. */
export function fpcReturn(stake: number, pick: FpcFace, dice: FpcFace[]): number {
  const hits = dice.filter((face) => face === pick).length;
  if (hits === 0) return 0;
  return stake * (hits + 1);
}
