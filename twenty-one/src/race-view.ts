import { getChips, spend } from "./bank";
import { RACE_STAKE, raceReturn } from "./games/race";
import { mountShell, refillButton, settleStake } from "./shell";

const WIDTH = 960;
const HEIGHT = 540;
const SEGMENT_LENGTH = 200;
const ROAD_WIDTH = 1800;
const CAMERA_HEIGHT = 1100;
const CAMERA_DEPTH = 0.84;
const DRAW_DISTANCE = 90;
const MAX_SPEED = 1750;

interface Point {
  world: { x: number; y: number; z: number };
  screen: { x: number; y: number; w: number };
}

interface Segment {
  index: number;
  curve: number;
  name: string;
  p1: Point;
  p2: Point;
}

interface Rival {
  z: number;
  x: number;
  pace: number;
  color: string;
}

const segments = buildTrack();
const TRACK_LENGTH = segments.length * SEGMENT_LENGTH;

export function mountRace(root: HTMLElement): () => void {
  const table = mountShell(
    root,
    "赛车",
    "机台与竞猜",
    "↑ 加速，↓ 刹车，← → 转向。弯道不打方向会冲出赛道。先到终点的是冠军。",
    `入场 ${RACE_STAKE}。冠军再得 ${RACE_STAKE}，不是冠军扣掉这 ${RACE_STAKE}。只在这局里计算。`,
  );
  let frame = 0;
  let running = false;
  const keys = new Set<string>();

  const onKey = (event: KeyboardEvent) => {
    const drive = driveKey(event.key);
    if (event.key === "Enter" && event.type === "keydown") {
      root.querySelector<HTMLButtonElement>(".race-start")?.click();
      return;
    }
    if (!drive) return;
    event.preventDefault();
    if (event.type === "keydown") keys.add(drive);
    else keys.delete(drive);
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);

  const showIdle = () => {
    table.stage.innerHTML = `
      <div class="race-hero">
        <p class="race-kicker">GRAND PRIX</p>
        <p>红车是你的 F1，跟在车尾。白车和蓝车是 NPC。↑ 加速，↓ 刹车，← → 过弯。</p>
        <div class="race-stage">
          <canvas class="race-canvas" width="${WIDTH}" height="${HEIGHT}" aria-label="赛车"></canvas>
          <button type="button" class="primary race-start" data-start>START</button>
        </div>
        <div class="race-pad" aria-label="方向">
          <span></span>
          <button type="button" data-hold="up">↑</button>
          <span></span>
          <button type="button" data-hold="left">←</button>
          <button type="button" data-hold="down">↓</button>
          <button type="button" data-hold="right">→</button>
        </div>
      </div>
    `;
    table.actions.innerHTML = "";
    const canvas = table.stage.querySelector("canvas");
    if (canvas) {
      paint(canvas.getContext("2d"), {
        z: 3900,
        x: 0.34,
        speed: 0,
        steer: 0.4,
        place: 3,
        rivals: [
          { z: 6200, x: -0.32, pace: 0, color: "#f4f6f8" },
          { z: 7800, x: 0.2, pace: 0, color: "#143a86" },
        ],
      });
    }
  };

  const hold = (event: Event, down: boolean) => {
    const target = event.target as HTMLElement;
    const key = target.dataset.hold;
    if (!key) return;
    event.preventDefault();
    if (down && event instanceof PointerEvent) target.setPointerCapture(event.pointerId);
    if (down) keys.add(key);
    else keys.delete(key);
  };
  table.stage.addEventListener("pointerdown", (event) => hold(event, true));
  table.stage.addEventListener("pointerup", (event) => hold(event, false));
  table.stage.addEventListener("pointercancel", (event) => hold(event, false));

  root.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-start]");
    if (!target || running) return;
    if (getChips() < RACE_STAKE) {
      table.note.textContent = `筹码不够 ${RACE_STAKE}。先领一笔新的娱乐筹码。`;
      refillButton(table.actions);
      return;
    }
    if (!spend(RACE_STAKE)) return;
    running = true;
    table.stage.querySelector(".race-start")?.remove();
    table.actions.innerHTML = "";
    const canvas = table.stage.querySelector<HTMLCanvasElement>("canvas");
    if (!canvas) return;
    startRace(canvas, (champion, speed) => {
      running = false;
      keys.clear();
      settleStake(
        table.note,
        RACE_STAKE,
        raceReturn(champion),
        champion ? `你是冠军，冲线 ${Math.round(speed)} km/h` : `不是冠军，冲线 ${Math.round(speed)} km/h`,
      );
      refillButton(table.actions);
      const again = document.createElement("button");
      again.type = "button";
      again.className = "primary race-start";
      again.dataset.start = "1";
      again.textContent = "START";
      table.stage.querySelector(".race-stage")?.append(again);
    });
  });

  showIdle();

  return () => {
    window.cancelAnimationFrame(frame);
    running = false;
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKey);
    table.release();
  };

  function startRace(canvas: HTMLCanvasElement, done: (champion: boolean, kmh: number) => void) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const player = { z: 80, x: 0.34, speed: 360, steer: 0 };
    const rivals: Rival[] = [
      { z: 2400, x: -0.32, pace: 1280, color: "#f4f6f8" },
      { z: 4200, x: 0.08, pace: 1420, color: "#143a86" },
    ];
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const up = keys.has("up");
      const down = keys.has("down");
      player.steer = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
      const curve = segmentAt(player.z).curve;
      const off = Math.abs(player.x) > 1;
      player.x += player.steer * 1.05 * dt * (0.45 + player.speed / MAX_SPEED);
      player.x -= curve * player.speed * 0.0001 * dt;
      player.x = clamp(player.x, -1.8, 1.8);
      const target = off ? 260 : up ? MAX_SPEED : down ? 90 : 560;
      player.speed += (target - player.speed) * (off || down ? 2.4 : 0.9) * dt;
      player.z += player.speed * dt;
      for (const car of rivals) {
        car.z += car.pace * dt;
        const aim = clamp(-segmentAt(car.z).curve * 0.14, -0.62, 0.62);
        car.x += (aim - car.x) * dt * 1.6;
      }
      const place = 1 + rivals.filter((car) => car.z > player.z).length;
      const kmh = toKmh(player.speed);
      paint(ctx, { z: player.z, x: player.x, speed: player.speed, steer: player.steer, place, rivals });
      table.note.textContent = `${segmentAt(player.z + SEGMENT_LENGTH * 8).name} · 第 ${place} 名 · ${Math.round(kmh)} km/h · ↑加速 ↓刹车 ←→转向`;
      const leader = Math.max(player.z, ...rivals.map((car) => car.z));
      if (leader >= TRACK_LENGTH) {
        done(player.z >= leader - 1, kmh);
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
  }
}

function driveKey(key: string): string | null {
  if (key === "ArrowUp" || key === "w" || key === "W") return "up";
  if (key === "ArrowDown" || key === "s" || key === "S") return "down";
  if (key === "ArrowLeft" || key === "a" || key === "A") return "left";
  if (key === "ArrowRight" || key === "d" || key === "D") return "right";
  return null;
}

function buildTrack(): Segment[] {
  const pieces: { n: number; curve: number; name: string }[] = [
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
  const built: Segment[] = [];
  for (const piece of pieces) {
    for (let k = 0; k < piece.n; k += 1) {
      const edge = Math.min(k, piece.n - 1 - k, 7) / 7;
      const index = built.length;
      const point = (): Point => ({
        world: { x: 0, y: 0, z: 0 },
        screen: { x: 0, y: 0, w: 0 },
      });
      built.push({
        index,
        curve: piece.curve * (piece.curve === 0 ? 1 : edge),
        name: piece.name,
        p1: point(),
        p2: point(),
      });
    }
  }
  for (const segment of built) {
    segment.p1.world.z = segment.index * SEGMENT_LENGTH;
    segment.p2.world.z = (segment.index + 1) * SEGMENT_LENGTH;
  }
  return built;
}

function segmentAt(z: number): Segment {
  const index = clamp(Math.floor(z / SEGMENT_LENGTH), 0, segments.length - 1);
  return segments[index];
}

function toKmh(speed: number): number {
  return (speed / SEGMENT_LENGTH) * 10 * 3.6;
}

interface Scene {
  z: number;
  x: number;
  speed: number;
  steer: number;
  place: number;
  rivals: Rival[];
}

function paint(ctx: CanvasRenderingContext2D | null, scene: Scene): void {
  if (!ctx) return;
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.62);
  sky.addColorStop(0, "#5eabe6");
  sky.addColorStop(0.55, "#b7def6");
  sky.addColorStop(1, "#d5efc8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#7ea86a";
  ctx.beginPath();
  ctx.moveTo(0, HEIGHT * 0.46);
  ctx.quadraticCurveTo(WIDTH * 0.28, HEIGHT * 0.36, WIDTH * 0.55, HEIGHT * 0.44);
  ctx.quadraticCurveTo(WIDTH * 0.8, HEIGHT * 0.5, WIDTH, HEIGHT * 0.38);
  ctx.lineTo(WIDTH, HEIGHT);
  ctx.lineTo(0, HEIGHT);
  ctx.fill();
  ctx.fillStyle = "#3f8f46";
  ctx.fillRect(0, HEIGHT * 0.5, WIDTH, HEIGHT);

  const base = segmentAt(scene.z);
  const percent = (scene.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  let x = 0;
  let dx = -base.curve * percent;
  const sprites: { x: number; y: number; scale: number; side: number; kind: "tree" | "post" }[] = [];

  for (let n = 0; n < DRAW_DISTANCE; n += 1) {
    const index = base.index + n;
    if (index >= segments.length) break;
    const segment = segments[index];
    segment.p1.screen.w = 0;
    segment.p2.screen.w = 0;
    const cameraX = scene.x * ROAD_WIDTH;
    const p1 = project(segment.p1.world.z, cameraX - x, scene.z);
    const p2 = project(segment.p2.world.z, cameraX - x - dx, scene.z);
    x += dx;
    dx += segment.curve;
    if (!p1 || !p2 || p2.y >= HEIGHT || p2.y >= p1.y) continue;
    segment.p1.screen = p1;
    segment.p2.screen = p2;
    const fog = clamp((n - 28) / 50, 0, 1);
    grass(ctx, p1, p2, segment.index % 6 < 3 ? "#3c8c44" : "#4c9d52", fog);
    band(ctx, p1, p2, 1.08, 1.28, fogColor(segment.index % 8 < 4 ? "#c6b48a" : "#b7a47c", fog));
    band(ctx, p1, p2, 1, 1.08, fogColor(segment.index % 3 === 0 ? "#f2f2f2" : "#d6453c", fog));
    band(ctx, p1, p2, 0, 1, fogColor(segment.index % 4 < 2 ? "#3c424b" : "#4a515b", fog));
    if (segment.index >= segments.length - 4) checker(ctx, p1, p2);
    else {
      stripe(ctx, p1, p2, 0.98, fogColor("#f4f6f8", fog), 7);
      stripe(ctx, p1, p2, -0.98, fogColor("#f4f6f8", fog), 7);
      if (segment.index % 5 < 2) stripe(ctx, p1, p2, 0, fogColor("#f7f7f7", fog), 4);
    }
    band(ctx, p1, p2, 1.3, 1.38, fogColor("#8d9298", fog));
    band(ctx, p1, p2, -1.38, -1.3, fogColor("#8d9298", fog));
    if (segment.index % 5 === 0) sprites.push({ x: p2.x + p2.w * 1.7, y: p2.y, scale: p2.w / 420, side: 1, kind: "tree" });
    if (segment.index % 5 === 2) sprites.push({ x: p2.x - p2.w * 1.7, y: p2.y, scale: p2.w / 420, side: -1, kind: "tree" });
    if (segment.index % 7 === 0) sprites.push({ x: p2.x - p2.w * 1.34, y: p2.y, scale: p2.w / 500, side: -1, kind: "post" });
  }

  for (let i = sprites.length - 1; i >= 0; i -= 1) drawSprite(ctx, sprites[i]);

  const cars = scene.rivals
    .map((car) => ({ car, point: carPoint(car) }))
    .filter((item): item is { car: Rival; point: { x: number; y: number; scale: number } } => item.point !== null)
    .sort((a, b) => a.point.scale - b.point.scale);
  for (const item of cars) drawF1(ctx, item.point.x, item.point.y, item.point.scale, item.car.color, 0);
  drawF1(ctx, WIDTH / 2 + scene.steer * 16, HEIGHT * 0.84, 1.35, "#e10600", scene.steer * -0.16);

  drawHud(ctx, scene);
}

function project(worldZ: number, cameraX: number, cameraZ: number): { x: number; y: number; w: number } | null {
  const z = worldZ - cameraZ;
  if (z <= 1) return null;
  const scale = CAMERA_DEPTH / z;
  return {
    x: WIDTH / 2 + scale * -cameraX * WIDTH / 2,
    y: HEIGHT / 2 + scale * CAMERA_HEIGHT * HEIGHT / 2,
    w: scale * ROAD_WIDTH * WIDTH / 2,
  };
}

function grass(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number; w: number },
  p2: { x: number; y: number; w: number },
  color: string,
  fog: number,
): void {
  band(ctx, p1, p2, -18, 18, fogColor(color, fog));
}

function band(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number; w: number },
  p2: { x: number; y: number; w: number },
  inner: number,
  outer: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(p1.x + p1.w * inner, p1.y);
  ctx.lineTo(p1.x + p1.w * outer, p1.y);
  ctx.lineTo(p2.x + p2.w * outer, p2.y);
  ctx.lineTo(p2.x + p2.w * inner, p2.y);
  ctx.closePath();
  ctx.fill();
}

function stripe(
  ctx: CanvasRenderingContext2D,
  p1: { x: number; y: number; w: number },
  p2: { x: number; y: number; w: number },
  lane: number,
  color: string,
  width: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, Math.min(width, (p1.w + p2.w) * 0.012));
  ctx.beginPath();
  ctx.moveTo(p1.x + p1.w * lane, p1.y);
  ctx.lineTo(p2.x + p2.w * lane, p2.y);
  ctx.stroke();
}

function checker(ctx: CanvasRenderingContext2D, p1: { x: number; y: number; w: number }, p2: { x: number; y: number; w: number }): void {
  for (let lane = -4; lane < 4; lane += 1) {
    band(ctx, p1, p2, lane / 4, (lane + 1) / 4, Math.abs(lane) % 2 === 0 ? "#f4f4f4" : "#1a1a1a");
  }
}

function fogColor(hex: string, fog: number): string {
  const value = parseInt(hex.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  const mix = (channel: number, sky: number) => Math.round(channel + (sky - channel) * fog);
  return `rgb(${mix(r, 186)}, ${mix(g, 214)}, ${mix(b, 228)})`;
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  sprite: { x: number; y: number; scale: number; kind: "tree" | "post" },
): void {
  if (sprite.scale < 0.04 || sprite.y < 40 || sprite.y > HEIGHT) return;
  const s = sprite.scale;
  if (sprite.kind === "post") {
    ctx.strokeStyle = "#d5dbe3";
    ctx.lineWidth = Math.max(1, 8 * s);
    ctx.beginPath();
    ctx.moveTo(sprite.x, sprite.y);
    ctx.lineTo(sprite.x, sprite.y - 70 * s);
    ctx.stroke();
    return;
  }
  ctx.fillStyle = "#6a4b32";
  ctx.fillRect(sprite.x - 6 * s, sprite.y - 46 * s, 12 * s, 46 * s);
  ctx.fillStyle = "#1d6b30";
  ctx.beginPath();
  ctx.arc(sprite.x, sprite.y - 78 * s, 34 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#2f8d3e";
  ctx.beginPath();
  ctx.arc(sprite.x - 12 * s, sprite.y - 96 * s, 22 * s, 0, Math.PI * 2);
  ctx.fill();
}

function carPoint(car: Rival): { x: number; y: number; scale: number } | null {
  const index = Math.floor(car.z / SEGMENT_LENGTH);
  const segment = segments[index];
  if (!segment || segment.p2.screen.w < 8) return null;
  const t = (car.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const x = lerp(segment.p1.screen.x, segment.p2.screen.x, t) + car.x * lerp(segment.p1.screen.w, segment.p2.screen.w, t);
  const y = lerp(segment.p1.screen.y, segment.p2.screen.y, t);
  const w = lerp(segment.p1.screen.w, segment.p2.screen.w, t);
  if (y > HEIGHT * 0.62 || y < HEIGHT * 0.28) return null;
  return { x, y, scale: clamp(w / 760, 0.16, 0.72) };
}

function drawF1(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, color: string, yaw: number): void {
  const deck = color === "#f4f6f8" ? "#c5ced8" : color === "#143a86" ? "#091833" : "#8d100c";
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(yaw);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(0,0,0,.32)";
  ctx.beginPath();
  ctx.ellipse(0, 18, 96, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  tyre(ctx, -46, -58, 18, 22);
  tyre(ctx, 28, -58, 18, 22);
  round(ctx, -58, -74, 116, 7, 2, "#161616");
  round(ctx, -58, -74, 7, 16, 2, "#161616");
  round(ctx, 51, -74, 7, 16, 2, "#161616");
  round(ctx, -50, -70, 100, 5, 1, color);
  round(ctx, -8, -68, 16, 22, 4, color);

  ctx.strokeStyle = "#222";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -40, 13, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  round(ctx, -13, -50, 26, 20, 7, "#101820");
  ctx.fillStyle = "rgba(190,225,255,.45)";
  ctx.fillRect(-7, -46, 8, 3);

  round(ctx, -36, -36, 72, 48, 8, color);
  round(ctx, -36, -8, 14, 16, 3, deck);
  round(ctx, 22, -8, 14, 16, 3, deck);
  round(ctx, -12, -30, 24, 22, 6, deck);

  tyre(ctx, -62, -16, 28, 42);
  tyre(ctx, 34, -16, 28, 42);

  round(ctx, -28, 8, 56, 10, 2, "#1a1a1a");
  ctx.fillStyle = "#333";
  for (let vane = -2; vane <= 2; vane += 1) ctx.fillRect(vane * 8 - 1, 10, 2, 6);

  round(ctx, -74, -4, 9, 40, 2, "#111");
  round(ctx, 65, -4, 9, 40, 2, "#111");
  ctx.fillStyle = color;
  ctx.fillRect(-73, 6, 6, 14);
  ctx.fillRect(67, 6, 6, 14);
  round(ctx, -70, 16, 140, 8, 2, "#141414");
  round(ctx, -64, 8, 128, 5, 1, "#2c2c2c");
  ctx.fillStyle = "#ff2d2d";
  ctx.fillRect(-7, 14, 14, 4);
  ctx.restore();
}

function tyre(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  round(ctx, x, y, w, h, 5, "#101010");
  round(ctx, x + 5, y + 6, w - 10, h - 12, 3, "#3a3a3a");
}

function drawHud(ctx: CanvasRenderingContext2D, scene: Scene): void {
  ctx.fillStyle = "rgba(8, 16, 28, .78)";
  ctx.fillRect(16, 16, 168, 58);
  ctx.fillStyle = "#f4efe4";
  ctx.font = "700 28px sans-serif";
  ctx.fillText(`P${scene.place}`, 30, 56);
  ctx.font = "12px sans-serif";
  ctx.fillText("GRAND PRIX", 78, 40);
  ctx.fillText(segmentAt(scene.z + SEGMENT_LENGTH * 8).name, 78, 58);

  const kmh = toKmh(scene.speed);
  ctx.save();
  ctx.translate(WIDTH - 88, HEIGHT - 86);
  ctx.fillStyle = "rgba(8, 16, 28, .84)";
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#d5deea";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 50, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  const angle = Math.PI * 0.75 + clamp(kmh / 320, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = "#e10600";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(angle) * 40, Math.sin(angle) * 40);
  ctx.stroke();
  ctx.fillStyle = "#f4efe4";
  ctx.textAlign = "center";
  ctx.font = "700 22px sans-serif";
  ctx.fillText(String(Math.round(kmh)).padStart(3, "0"), 0, 6);
  ctx.font = "11px sans-serif";
  ctx.fillText("km/h", 0, 22);
  ctx.restore();

  drawMap(ctx, scene.z);
}

function drawMap(ctx: CanvasRenderingContext2D, z: number): void {
  const pts: { x: number; y: number }[] = [];
  let x = 0;
  let dx = 0;
  for (const segment of segments) {
    pts.push({ x, y: segment.index });
    x += dx;
    dx += segment.curve;
  }
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = 0;
  const maxY = segments.length;
  ctx.save();
  ctx.translate(18, HEIGHT - 108);
  ctx.fillStyle = "rgba(8, 16, 28, .72)";
  round(ctx, 0, 0, 132, 92, 10, "rgba(8, 16, 28, .72)");
  ctx.beginPath();
  pts.forEach((p, index) => {
    const px = 16 + ((p.x - minX) / (maxX - minX || 1)) * 100;
    const py = 12 + ((p.y - minY) / (maxY - minY || 1)) * 68;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.strokeStyle = "#d7deea";
  ctx.lineWidth = 3;
  ctx.stroke();
  const at = segmentAt(z).index / Math.max(1, segments.length - 1);
  const dot = pts[segmentAt(z).index];
  const dx2 = 16 + ((dot.x - minX) / (maxX - minX || 1)) * 100;
  const dy2 = 12 + at * 68;
  ctx.fillStyle = "#e10600";
  ctx.beginPath();
  ctx.arc(dx2, dy2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
