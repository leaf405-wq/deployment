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
  /** Racing line a rival returns to after a hit. */
  lane?: number;
  /** Seconds left before this car can bump again. */
  cool?: number;
  /** Short sideways shove left by a hit. */
  slide?: number;
}

export interface RaceTrack {
  id: string;
  name: string;
  circuit: string;
  blurb: string;
}

interface Marker {
  x: number;
  y: number;
  corner: string;
  after: string;
}

interface CompiledTrack extends RaceTrack {
  segments: RaceSegment[];
}

function compileTrack(meta: RaceTrack, markers: Marker[]): CompiledTrack {
  const count = markers.length;
  const heading: number[] = [];
  const edge: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = markers[i];
    const b = markers[(i + 1) % count];
    edge.push(Math.hypot(b.x - a.x, b.y - a.y));
    heading.push(Math.atan2(b.y - a.y, b.x - a.x));
  }
  const corners = heading.map((angle, i) => {
    let turn = angle - heading[(i - 1 + count) % count];
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    turn = -turn;
    let steps = Math.max(6, Math.round(Math.abs(turn) * 6));
    if (Math.abs(turn) > 2.4) steps = Math.min(steps, 8);
    const radius = steps / Math.max(Math.abs(turn), 1e-6);
    const tangent = radius * Math.tan(Math.min(Math.abs(turn) / 2, 1.4));
    const sharp = Math.abs(turn);
    const mag = sharp > 2.2 ? 4.2 : sharp > 1.3 ? 2.4 : sharp > 0.55 ? 1.5 : 0.8;
    return { turn, steps, tangent, curve: Math.sign(turn) * mag };
  });
  const straights = edge.map((len, i) => Math.max(4, Math.round(len - corners[i].tangent - corners[(i + 1) % count].tangent)));
  for (let pass = 0; pass < 8; pass += 1) {
    const end = walk(heading[0], straights, corners);
    if (Math.hypot(end.x, end.y) < 1.2) break;
    let bestAt = 0;
    let bestStep = 0;
    let bestError = Math.hypot(end.x, end.y);
    for (let i = 0; i < count; i += 1) {
      const ux = Math.cos(end.heads[i]);
      const uy = Math.sin(end.heads[i]);
      const step = Math.max(-(straights[i] - 4), Math.min(12, -Math.round(end.x * ux + end.y * uy)));
      if (step === 0) continue;
      const error = Math.hypot(end.x + step * ux, end.y + step * uy);
      if (error < bestError) {
        bestError = error;
        bestAt = i;
        bestStep = step;
      }
    }
    if (bestStep === 0) break;
    straights[bestAt] += bestStep;
  }
  const pieces: { n: number; curve: number; name: string; turn: number }[] = [];
  for (let i = 0; i < count; i += 1) {
    const corner = corners[(i + 1) % count];
    pieces.push({ n: straights[i], curve: 0, name: markers[i].after, turn: 0 });
    pieces.push({ n: corner.steps, curve: corner.curve, name: markers[(i + 1) % count].corner, turn: corner.turn });
  }
  const drawn: RaceSegment[] = pieces.flatMap((piece) =>
    Array.from({ length: piece.n }, (_, k) => {
      const ease = piece.curve === 0 ? 1 : Math.min(k, piece.n - 1 - k, 3) / 3;
      return { index: 0, curve: piece.curve * ease, name: piece.name, turn: piece.turn / piece.n, slow: false };
    }),
  );
  const segments = drawn.map((segment, index) => {
    let slow = Math.abs(segment.curve) > 1.2;
    for (let step = 1; step <= 18 && !slow; step += 1) {
      if (Math.abs(drawn[(index + step) % drawn.length].curve) > 1.2) slow = true;
    }
    return { ...segment, index, slow };
  });
  return { ...meta, segments };
}

function walk(
  start: number,
  straights: number[],
  corners: { turn: number; steps: number }[],
): { x: number; y: number; heads: number[] } {
  let x = 0;
  let y = 0;
  let heading = start;
  const heads: number[] = [];
  for (let i = 0; i < straights.length; i += 1) {
    heads.push(heading);
    x += straights[i] * Math.cos(heading);
    y += straights[i] * Math.sin(heading);
    const corner = corners[(i + 1) % corners.length];
    const step = corner.turn / corner.steps;
    for (let k = 0; k < corner.steps; k += 1) {
      x += Math.cos(heading);
      y += Math.sin(heading);
      heading += step;
    }
  }
  return { x, y, heads };
}

const CATALOG: CompiledTrack[] = [
  compileTrack(
    { id: "monza", name: "蒙扎", circuit: "意大利", blurb: "蒙扎：主直道、第一变速弯、大弯、莱斯莫、阿斯卡里和抛物线弯。" },
    [
      { x: 0, y: 0, corner: "抛物线出口", after: "主直道" },
      { x: 0, y: 148, corner: "第一变速弯", after: "变速出口" },
      { x: 30, y: 170, corner: "大弯", after: "大弯" },
      { x: 2, y: 128, corner: "罗贾", after: "莱斯莫直道" },
      { x: 64, y: 112, corner: "第一莱斯莫", after: "莱斯莫间" },
      { x: 100, y: 92, corner: "第二莱斯莫", after: "塞拉利奥" },
      { x: 82, y: 58, corner: "阿斯卡里", after: "阿斯卡里出口" },
      { x: 116, y: 42, corner: "阿斯卡里弯", after: "回直道" },
      { x: 86, y: 8, corner: "回直道弯", after: "抛物线前" },
      { x: 40, y: 0, corner: "抛物线弯", after: "主看台" },
      { x: 14, y: -8, corner: "起跑线", after: "发车直道" },
    ],
  ),
  compileTrack(
    { id: "spa", name: "斯帕", circuit: "比利时", blurb: "斯帕：拉苏斯、欧鲁日、肯梅尔直道、普洪、布兰希蒙和公交站。" },
    [
      { x: 0, y: 0, corner: "拉苏斯", after: "欧鲁日上坡" },
      { x: 32, y: 42, corner: "欧鲁日", after: "肯梅尔直道" },
      { x: 58, y: 118, corner: "雷迪永", after: "肯梅尔" },
      { x: 72, y: 190, corner: "莱孔布", after: "普洪直道" },
      { x: 22, y: 208, corner: "普洪", after: "林间" },
      { x: -18, y: 168, corner: "法涅", after: "斯塔沃洛前" },
      { x: -48, y: 100, corner: "斯塔沃洛", after: "布兰希蒙直道" },
      { x: -58, y: 28, corner: "布兰希蒙", after: "公交站前" },
      { x: -28, y: -8, corner: "公交站", after: "发卡前" },
      { x: -14, y: -28, corner: "发车弯", after: "上坡" },
    ],
  ),
  compileTrack(
    { id: "monaco", name: "摩纳哥", circuit: "摩纳哥", blurb: "摩纳哥：费尔蒙特发卡、隧道、新卡纳、游泳馆和拉斯卡斯。" },
    [
      { x: 0, y: 0, corner: "圣德沃特", after: "博里瓦日" },
      { x: 6, y: 48, corner: "马塞内", after: "赌场直道" },
      { x: 2, y: 88, corner: "赌场广场", after: "米拉博" },
      { x: -22, y: 108, corner: "费尔蒙特发卡", after: "发卡出口" },
      { x: 16, y: 102, corner: "港湾弯", after: "隧道前" },
      { x: 36, y: 72, corner: "隧道入口", after: "隧道" },
      { x: 52, y: 28, corner: "隧道出口", after: "港口直道" },
      { x: 40, y: -2, corner: "新卡纳", after: "烟草店前" },
      { x: 16, y: -12, corner: "烟草店", after: "游泳馆前" },
      { x: -8, y: 8, corner: "游泳馆", after: "拉斯卡斯前" },
      { x: -4, y: 30, corner: "拉斯卡斯", after: "发车直道" },
    ],
  ),
  compileTrack(
    { id: "silverstone", name: "银石", circuit: "英国", blurb: "银石：农场弯、马戈茨、贝基茨、斯托和俱乐部弯。" },
    [
      { x: 0, y: 0, corner: "阿比", after: "农场直道" },
      { x: 16, y: 62, corner: "农场弯", after: "村庄直道" },
      { x: 52, y: 90, corner: "村庄弯", after: "环路" },
      { x: 98, y: 82, corner: "环路", after: "艾翠" },
      { x: 126, y: 50, corner: "艾翠", after: "马戈茨" },
      { x: 108, y: 28, corner: "马戈茨", after: "贝基茨" },
      { x: 140, y: 8, corner: "查珀尔", after: "汉格直道" },
      { x: 112, y: -18, corner: "斯托", after: "俱乐部直道" },
      { x: 50, y: -30, corner: "俱乐部", after: "卢菲前" },
      { x: 8, y: -10, corner: "卢菲", after: "起跑直道" },
    ],
  ),
  compileTrack(
    { id: "suzuka", name: "铃鹿", circuit: "日本", blurb: "铃鹿：连续 S 弯、发卡、勺子弯和 130R。小地图上会像真实赛道一样交叉。" },
    [
      { x: 0, y: 0, corner: "第一弯", after: "连续 S" },
      { x: 14, y: 44, corner: "S 弯", after: "顿巴前" },
      { x: 34, y: 60, corner: "顿巴", after: "回环前" },
      { x: 16, y: 86, corner: "回环", after: "发卡前" },
      { x: -6, y: 102, corner: "发卡", after: "反手弯" },
      { x: -32, y: 80, corner: "反手弯", after: "勺子前" },
      { x: -12, y: 48, corner: "勺子弯", after: "130R 前" },
      { x: 24, y: 36, corner: "130R", after: "卡西欧三角" },
      { x: 56, y: 60, corner: "卡西欧", after: "东直道" },
      { x: 74, y: 26, corner: "最后弯", after: "主看台" },
      { x: 44, y: 4, corner: "主看台", after: "一号弯前" },
      { x: 16, y: -18, corner: "一号弯", after: "主直道" },
    ],
  ),
];

let current = CATALOG[0];

export const RACE_TRACKS: RaceTrack[] = CATALOG.map(({ id, name, circuit, blurb }) => ({ id, name, circuit, blurb }));

export let RACE_SEGMENTS: RaceSegment[] = current.segments;

export let TRACK_LENGTH = current.segments.length * SEGMENT_LENGTH;

export function activeTrack(): RaceTrack {
  return { id: current.id, name: current.name, circuit: current.circuit, blurb: current.blurb };
}

export function selectTrack(id: string): void {
  current = CATALOG.find((track) => track.id === id) ?? CATALOG[0];
  RACE_SEGMENTS = current.segments;
  TRACK_LENGTH = current.segments.length * SEGMENT_LENGTH;
}

export function trackLength(): number {
  return TRACK_LENGTH;
}

export function raceSegment(z: number): RaceSegment {
  const count = RACE_SEGMENTS.length;
  const index = ((Math.floor(z / SEGMENT_LENGTH) % count) + count) % count;
  return RACE_SEGMENTS[index];
}

export function raceKmh(speed: number): number {
  return (speed / SEGMENT_LENGTH) * 5 * 3.6;
}

/** Brake lights only while the driver is holding the brake and the car is still moving. */
export function raceBraking(speed: number, _z = 0, pedal = false): boolean {
  return pedal && speed > 40;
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

/** How hard the upcoming bend is pulling the car off line. Left and right have to answer it. */
function roadBend(z: number): number {
  let sum = 0;
  for (let step = 0; step <= 18; step += 1) {
    const fade = 1 - step / 22;
    sum += raceSegment(z + step * SEGMENT_LENGTH).curve * fade;
  }
  return sum / 9;
}

export function stepPlayer(car: RaceCar, steer: number, throttle: "up" | "down" | "coast", dt: number, draft = 1): void {
  const pace = car.speed / MAX_SPEED;
  const steerRate = 1.15 + pace * 0.55;
  car.x += (steer * steerRate - roadBend(car.z) * pace) * dt;
  car.x += (car.slide ?? 0) * dt;
  car.slide = (car.slide ?? 0) * Math.max(0, 1 - dt * 5);
  car.x = clamp(car.x, -1.8, 1.8);
  if (throttle === "down") {
    car.speed = Math.max(140, car.speed - 900 * dt);
  } else if (throttle === "up") {
    const target = MAX_SPEED * draft;
    const launch = 0.7 + (1 - car.speed / MAX_SPEED) * 1.3;
    car.speed += (target - car.speed) * launch * dt;
  }
  car.z += car.speed * dt;
}

/** Rivals hold a steady pace on one side of the road, leaving the other side open to pass. */
export function stepRival(car: RaceCar, skill: number, dt: number, draft = 1): void {
  const limit = MAX_SPEED * skill * draft;
  car.speed += (limit - car.speed) * 1.4 * dt;
  car.z += car.speed * dt;
  const lane = car.lane ?? car.x;
  car.x += (lane - car.x) * 1.15 * dt;
  car.x += (car.slide ?? 0) * dt;
  car.slide = (car.slide ?? 0) * Math.max(0, 1 - dt * 5);
  car.x = clamp(car.x, -1.05, 1.05);
}

export function inDraft(car: RaceCar, others: RaceCar[]): boolean {
  return others.some((other) => {
    const dz = other.z - car.z;
    return dz > 120 && dz < 1100 && Math.abs(other.x - car.x) < 0.36;
  });
}

/** A side-by-side gap wider than this is a clean pass. */
export const RACE_PASS_GAP = 0.44;

/** Cars this close along the road can touch while they are alongside. */
export const RACE_BUMP_Z = 520;

/** Cars that touch bounce apart. Speed only changes from the pedals. */
export function raceBump(a: RaceCar, b: RaceCar): boolean {
  if ((a.cool ?? 0) > 0 || (b.cool ?? 0) > 0) return false;
  const dz = b.z - a.z;
  if (Math.abs(dz) > RACE_BUMP_Z || Math.abs(a.x - b.x) >= RACE_PASS_GAP) return false;
  const side = a.x === b.x ? (a.z <= b.z ? -1 : 1) : Math.sign(a.x - b.x);
  const mid = (a.x + b.x) / 2;
  const gap = RACE_PASS_GAP + 0.28;
  a.x = clamp(mid + side * gap / 2, -1.05, 1.05);
  b.x = clamp(mid - side * gap / 2, -1.05, 1.05);
  a.slide = side * 0.85;
  b.slide = -side * 0.85;
  const rear = a.z <= b.z ? a : b;
  const front = rear === a ? b : a;
  rear.z -= 22;
  front.z += 12;
  a.cool = 0.4;
  b.cool = 0.4;
  return true;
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
