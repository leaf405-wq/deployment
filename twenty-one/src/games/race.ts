export const RACE_STAKE = 100;
export const SEGMENT_LENGTH = 200;
export const MAX_SPEED = 3500;
export const RACE_DRIFT = 0.0002;
export const RACE_LAPS = 3;

/** Champion returns the stake plus 100. Anyone else loses the stake. */
export function raceReturn(champion: boolean): number {
  return champion ? RACE_STAKE * 2 : 0;
}

export interface RaceSegment {
  index: number;
  curve: number;
  name: string;
}

export interface RaceCar {
  z: number;
  x: number;
  speed: number;
}

const PIECES: { n: number; curve: number; name: string }[] = [
  { n: 22, curve: 0, name: "起跑直道" },
  { n: 18, curve: 3.6, name: "1号右弯" },
  { n: 10, curve: 0, name: "短直道" },
  { n: 18, curve: -2.8, name: "2号左弯" },
  { n: 14, curve: 2.2, name: "3号右弯" },
  { n: 16, curve: -4.8, name: "发卡左弯" },
  { n: 24, curve: 0, name: "后直道" },
  { n: 16, curve: 3.1, name: "5号右弯" },
  { n: 14, curve: -2.4, name: "6号左弯" },
  { n: 22, curve: 0, name: "终点直道" },
];

export const RACE_SEGMENTS: RaceSegment[] = PIECES.flatMap((piece) =>
  Array.from({ length: piece.n }, (_, k) => {
    const edge = Math.min(k, piece.n - 1 - k, 3) / 3;
    return {
      index: 0,
      curve: piece.curve * (piece.curve === 0 ? 1 : edge),
      name: piece.name,
    };
  }),
).map((segment, index) => ({ ...segment, index }));

export const TRACK_LENGTH = RACE_SEGMENTS.length * SEGMENT_LENGTH;

export function raceSegment(z: number): RaceSegment {
  const count = RACE_SEGMENTS.length;
  const index = ((Math.floor(z / SEGMENT_LENGTH) % count) + count) % count;
  return RACE_SEGMENTS[index];
}

export function raceKmh(speed: number): number {
  return (speed / SEGMENT_LENGTH) * 5 * 3.6;
}

/** How fast this part of the lap can be taken without leaving the asphalt. */
export function raceCornerLimit(z: number): number {
  let sharp = 0;
  for (let step = 2; step <= 12; step += 2) {
    sharp = Math.max(sharp, Math.abs(raceSegment(z + step * SEGMENT_LENGTH).curve));
  }
  if (sharp > 4) return 720;
  if (sharp > 2.4) return 1000;
  if (sharp > 1.2) return 1400;
  return MAX_SPEED;
}

export function raceGear(kmh: number): number {
  if (kmh < 70) return 1;
  if (kmh < 115) return 2;
  if (kmh < 155) return 3;
  if (kmh < 195) return 4;
  if (kmh < 235) return 5;
  if (kmh < 275) return 6;
  return 7;
}

export function stepPlayer(car: RaceCar, steer: number, throttle: "up" | "down" | "coast", dt: number, draft = 1): void {
  const curve = raceSegment(car.z).curve;
  car.x += steer * 1.05 * dt * (0.45 + car.speed / MAX_SPEED);
  car.x -= curve * car.speed * RACE_DRIFT * dt;
  car.x = clamp(car.x, -1.8, 1.8);
  const off = Math.abs(car.x) > 1;
  const drive = throttle === "up" ? MAX_SPEED * draft : throttle === "down" ? 180 : 1120;
  const corner = raceCornerLimit(car.z);
  const target = off ? 520 : Math.min(drive, corner);
  const launch = 0.7 + (1 - car.speed / MAX_SPEED) * 1.3;
  const braking = off || throttle === "down" || car.speed > corner + 40;
  car.speed += (target - car.speed) * (braking ? 2.6 : launch) * dt;
  car.z += car.speed * dt;
}

/** Rivals brake for corners, leave a lane to pass, and stay on the asphalt. */
export function stepRival(car: RaceCar, skill: number, dt: number, draft = 1): void {
  const limit = raceCornerLimit(car.z) * skill * draft;
  car.speed += (limit - car.speed) * 1.6 * dt;
  car.z += car.speed * dt;
  const weave = Math.sin(car.z / 1600) * 0.16;
  const aim = clamp(raceSegment(car.z).curve * 0.1 + weave, -0.6, 0.6);
  car.x += (aim - car.x) * 2.2 * dt;
  car.x = clamp(car.x, -0.75, 0.75);
}

export function inDraft(car: RaceCar, others: RaceCar[]): boolean {
  return others.some((other) => {
    const dz = other.z - car.z;
    return dz > 120 && dz < 1100 && Math.abs(other.x - car.x) < 0.36;
  });
}

/** Cars that overlap bump apart. The one running into the back loses speed. */
export function raceBump(a: RaceCar, b: RaceCar): void {
  const dz = b.z - a.z;
  if (Math.abs(dz) > 340 || Math.abs(a.x - b.x) > 0.48) return;
  const push = (0.48 - Math.abs(a.x - b.x)) * 0.65;
  const sign = a.x <= b.x ? -1 : 1;
  a.x = clamp(a.x + sign * push, -1.7, 1.7);
  b.x = clamp(b.x - sign * push, -1.7, 1.7);
  const rear = dz >= 0 ? a : b;
  const front = dz >= 0 ? b : a;
  rear.speed *= 0.9;
  if (rear.speed > front.speed) front.speed = rear.speed * 0.96;
}

export function raceGapMeters(z: number, others: number[]): number | null {
  const ahead = others.filter((other) => other > z + 40).sort((a, b) => a - b)[0];
  if (ahead === undefined) return null;
  return ((ahead - z) / SEGMENT_LENGTH) * 5;
}

export function racePlace(playerZ: number, rivalZs: number[]): number {
  return 1 + rivalZs.filter((z) => z > playerZ).length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
