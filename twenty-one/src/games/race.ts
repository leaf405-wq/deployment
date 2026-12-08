export const RACE_STAKE = 100;

/** Champion returns the stake plus 100. Anyone else loses the stake. */
export function raceReturn(champion: boolean): number {
  return champion ? RACE_STAKE * 2 : 0;
}
