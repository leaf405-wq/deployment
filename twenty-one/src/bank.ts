const KEY = "paradise-chips";
export const STAKE = 10;
export const REFILL = 1000;

const listeners = new Set<() => void>();

function read(): number {
  const raw = sessionStorage.getItem(KEY);
  if (raw === null) return REFILL;
  const stored = Number(raw);
  return Number.isFinite(stored) && stored >= 0 ? Math.floor(stored) : REFILL;
}

let chips = read();

export function getChips(): number {
  return chips;
}

export function setChips(next: number): void {
  chips = Math.max(0, Math.floor(next));
  sessionStorage.setItem(KEY, String(chips));
  for (const listener of listeners) listener();
}

export function addChips(delta: number): void {
  setChips(chips + delta);
}

export function onChips(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canStake(): boolean {
  return chips >= STAKE;
}

export function spend(amount: number): boolean {
  if (chips < amount) return false;
  addChips(-amount);
  return true;
}

export function refill(): void {
  setChips(chips + REFILL);
}
