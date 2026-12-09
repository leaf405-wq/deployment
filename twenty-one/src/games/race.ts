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
  /** Heading change for this segment. The whole lap turns one full circle. */
  turn: number;
  /** The braking zone into the next corner. */
  slow: boolean;
}

export interface RaceCar {
  z: number;
  x: number;
  speed: number;
}

const PIECES: { n: number; curve: number; name: string; turn: number }[] = [
  { n: 192, curve: 0, name: "起跑直道", turn: 0 },
  { n: 8, curve: 2.2, name: "1号右弯", turn: 1.165905 },
  { n: 54, curve: 0, name: "出弯直道", turn: 0 },
  { n: 17, curve: 4.4, name: "2号右发卡", turn: 2.38058 },
  { n: 49, curve: 0, name: "连接直道", turn: 0 },
  { n: 13, curve: -3.2, name: "3号左弯", turn: -1.851333 },
  { n: 60, curve: 0, name: "上坡直道", turn: 0 },
  { n: 14, curve: 3.2, name: "4号右弯", turn: 1.986861 },
  { n: 37, curve: 0, name: "河谷直道", turn: 0 },
  { n: 14, curve: -3.2, name: "5号左弯", turn: -1.969319 },
  { n: 49, curve: 0, name: "大直道", turn: 0 },
  { n: 14, curve: 3.2, name: "6号右弯", turn: 1.969319 },
  { n: 37, curve: 0, name: "桥下直道", turn: 0 },
  { n: 14, curve: -3.2, name: "7号左弯", turn: -1.969319 },
  { n: 49, curve: 0, name: "林间直道", turn: 0 },
  { n: 14, curve: 3.2, name: "8号右弯", turn: 1.969319 },
  { n: 42, curve: 0, name: "海岸直道", turn: 0 },
  { n: 9, curve: 3.2, name: "9号右弯", turn: 1.275355 },
  { n: 73, curve: 0, name: "回正直道", turn: 0 },
  { n: 8, curve: -2.2, name: "10号左弯", turn: -1.172274 },
  { n: 40, curve: 0, name: "内场直道", turn: 0 },
  { n: 9, curve: 3.2, name: "11号右弯", turn: 1.307802 },
  { n: 45, curve: 0, name: "外场直道", turn: 0 },
  { n: 6, curve: 2.2, name: "12号右快弯", turn: 0.726642 },
  { n: 16, curve: 0, name: "收尾直道", turn: 0 },
  { n: 6, curve: 1.6, name: "13号右快弯", turn: 0.463648 },
];

const DRAWN: RaceSegment[] = PIECES.flatMap((piece) =>
  Array.from({ length: piece.n }, (_, k) => {
    const edge = piece.curve === 0 ? 1 : Math.min(k, piece.n - 1 - k, 3) / 3;
    return {
      index: 0,
      curve: piece.curve * edge,
      name: piece.name,
      turn: piece.turn / piece.n,
      slow: false,
    };
  }),
).map((segment, index) => ({ ...segment, index }));

export const RACE_SEGMENTS: RaceSegment[] = DRAWN.map((segment, index) => {
  let slow = Math.abs(segment.curve) > 1.2;
  for (let step = 1; step <= 18 && !slow; step += 1) {
    if (Math.abs(DRAWN[(index + step) % DRAWN.length].curve) > 1.2) slow = true;
  }
  return { ...segment, slow };
});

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
  for (let step = 2; step <= 22; step += 4) {
    sharp = Math.max(sharp, Math.abs(raceSegment(z + step * SEGMENT_LENGTH).curve));
  }
  if (sharp > 3) return 780;
  if (sharp > 2.4) return 980;
  if (sharp > 1.2) return 1320;
  return MAX_SPEED;
}

/** Brake lights stay on through a corner, and whenever the driver is on the pedal. */
export function raceBraking(speed: number, z: number, pedal = false): boolean {
  if (pedal) return true;
  const corner = raceCornerLimit(z);
  return corner < MAX_SPEED && speed > corner * 0.72;
}

/** Top-down lap. Opposite straights match, so the line returns to the start. */
export function trackClosure(): { x: number; y: number; turn: number } {
  let x = 0;
  let y = 0;
  let heading = -Math.PI / 2;
  let turn = 0;
  for (const segment of RACE_SEGMENTS) {
    x += Math.cos(heading);
    y += Math.sin(heading);
    heading += segment.turn;
    turn += segment.turn;
  }
  return { x, y, turn };
}

export function trackOutline(): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  let heading = -Math.PI / 2;
  for (const segment of RACE_SEGMENTS) {
    points.push({ x, y });
    x += Math.cos(heading);
    y += Math.sin(heading);
    heading += segment.turn;
  }
  return points;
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
  car.x += steer * 1.05 * dt * (0.45 + car.speed / MAX_SPEED);
  car.x = clamp(car.x, -1.8, 1.8);
  const off = Math.abs(car.x) > 1;
  const drive = throttle === "up" ? MAX_SPEED * draft : throttle === "down" ? 180 : 1120;
  const corner = raceCornerLimit(car.z);
  const target = off ? 520 : Math.min(drive, corner);
  const launch = 0.7 + (1 - car.speed / MAX_SPEED) * 1.3;
  const braking = off || throttle === "down" || car.speed > corner + 40;
  car.speed += (target - car.speed) * (braking ? 3.4 : launch) * dt;
  car.z += car.speed * dt;
}

/** Rivals brake for corners, leave a lane to pass, and stay on the asphalt. */
export function stepRival(car: RaceCar, skill: number, dt: number, draft = 1): void {
  const limit = raceCornerLimit(car.z) * skill * draft;
  const braking = car.speed > limit + 40;
  car.speed += (limit - car.speed) * (braking ? 2.8 : 1.4) * dt;
  car.z += car.speed * dt;
  const aim = Math.sin(car.z / 1600) * 0.12;
  car.x += (aim - car.x) * 2.2 * dt;
  car.x = clamp(car.x, -0.55, 0.55);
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
