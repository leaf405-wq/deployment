import { getChips, spend } from "./bank";
import {
  RACE_LAPS,
  RACE_SEGMENTS,
  RACE_STAKE,
  RACE_TRACKS,
  SEGMENT_LENGTH,
  activeTrack,
  inDraft,
  raceBump,
  raceBraking,
  raceGapMeters,
  raceGear,
  raceKmh,
  racePlace,
  raceReturn,
  raceSegment,
  selectTrack,
  stepPlayer,
  stepRival,
  trackLength,
  trackOutline,
} from "./games/race";
import { mountShell, refillButton, settleStake } from "./shell";

const WIDTH = 960;
const HEIGHT = 540;
const ROAD_WIDTH = 1800;
const CAMERA_HEIGHT = 780;
const CAMERA_DEPTH = 0.84;
const DRAW_DISTANCE = 110;
const CURVE_LOOK = 9;

interface Point {
  world: { x: number; y: number; z: number };
  screen: { x: number; y: number; w: number };
}

interface Segment {
  index: number;
  curve: number;
  name: string;
  slow: boolean;
  p1: Point;
  p2: Point;
}

interface Rival {
  z: number;
  x: number;
  speed: number;
  skill: number;
  color: string;
  lane: number;
  cool?: number;
  ahead?: number;
  bump?: number;
}

const FIELD: Rival[] = [
  { z: 1800, x: 0.66, lane: 0.66, speed: 2100, skill: 0.928, color: "#f2c14e" },
  { z: 3400, x: -0.66, lane: -0.66, speed: 2200, skill: 0.938, color: "#f4f6f8" },
  { z: 5200, x: 0.66, lane: 0.66, speed: 2300, skill: 0.948, color: "#1f8a4c" },
  { z: 7200, x: -0.66, lane: -0.66, speed: 2400, skill: 0.956, color: "#143a86" },
  { z: 9400, x: 0.66, lane: 0.66, speed: 2500, skill: 0.964, color: "#e07a2f" },
  { z: 11800, x: -0.66, lane: -0.66, speed: 2600, skill: 0.972, color: "#d7dde6" },
];

function meshOf(source: typeof RACE_SEGMENTS): Segment[] {
  return source.map((segment) => ({
    index: segment.index,
    curve: segment.curve,
    name: segment.name,
    slow: segment.slow,
    p1: {
      world: { x: 0, y: 0, z: segment.index * SEGMENT_LENGTH },
      screen: { x: 0, y: 0, w: 0 },
    },
    p2: {
      world: { x: 0, y: 0, z: (segment.index + 1) * SEGMENT_LENGTH },
      screen: { x: 0, y: 0, w: 0 },
    },
  }));
}

let segments = meshOf(RACE_SEGMENTS);

function bindTrack(): void {
  segments = meshOf(RACE_SEGMENTS);
}

function savedTrack(): string {
  try {
    return sessionStorage.getItem("paradise-track") || "monza";
  } catch {
    return "monza";
  }
}

export function mountRace(root: HTMLElement): () => void {
  const table = mountShell(
    root,
    "赛车",
    "机台与竞猜",
    "发车前选一条大奖赛赛道。左右平滑转向，从旁边超车。撞上会弹开，只有按住 ↓ 才会减速。",
    `入场 ${RACE_STAKE}。冠军再得 ${RACE_STAKE}，不是冠军扣掉这 ${RACE_STAKE}。只在这局里计算。`,
  );
  selectTrack(savedTrack());
  bindTrack();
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
        <div class="race-tracks">
          ${RACE_TRACKS.map((track) => `<button type="button" class="ghost tiny${track.id === activeTrack().id ? " is-on" : ""}" data-track="${track.id}">${track.name}</button>`).join("")}
        </div>
        <p class="race-blurb">${activeTrack().blurb}</p>
        <p>左右平滑转向，从旁边超车。撞上会弹开，只有按住 ↓ 才会减速。</p>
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
        z: 80,
        travel: 80,
        x: 0,
        speed: 0,
        steer: 0,
        place: racePlace(80, FIELD.map((car) => car.z)),
        rivals: visibleCars(80, FIELD.map((car) => ({ ...car, speed: 0 }))),
        lights: -1,
        braking: false,
        draft: false,
        hit: 0,
        lap: 1,
        gap: "",
        markers: FIELD.map((car) => ({ z: car.z, color: car.color })),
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

  const chooseTrack = (id: string) => {
    if (running) return;
    selectTrack(id);
    bindTrack();
    try {
      sessionStorage.setItem("paradise-track", activeTrack().id);
    } catch {
      /* the lap still changes for this visit */
    }
    table.stage.querySelectorAll<HTMLButtonElement>("[data-track]").forEach((button) => {
      button.classList.toggle("is-on", button.dataset.track === activeTrack().id);
    });
    const blurb = table.stage.querySelector(".race-blurb");
    if (blurb) blurb.textContent = activeTrack().blurb;
    const canvas = table.stage.querySelector("canvas");
    if (!canvas) return;
    paint(canvas.getContext("2d"), {
      z: 80,
      travel: 80,
      x: 0,
      speed: 0,
      steer: 0,
      place: racePlace(80, FIELD.map((car) => car.z)),
      rivals: visibleCars(80, FIELD.map((car) => ({ ...car, speed: 0 }))),
      lights: -1,
      braking: false,
      draft: false,
      hit: 0,
      lap: 1,
      gap: "",
      markers: FIELD.map((car) => ({ z: car.z, color: car.color })),
    });
  };

  const lockTracks = (locked: boolean) => {
    table.stage.querySelectorAll<HTMLButtonElement>("[data-track]").forEach((button) => {
      button.disabled = locked;
    });
  };

  root.addEventListener("click", (event) => {
    const picked = (event.target as HTMLElement).closest<HTMLElement>("[data-track]");
    if (picked?.dataset.track) {
      chooseTrack(picked.dataset.track);
      return;
    }
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-start]");
    if (!target || running) return;
    if (getChips() < RACE_STAKE) {
      table.note.textContent = `筹码不够 ${RACE_STAKE}。先领一笔新的娱乐筹码。`;
      refillButton(table.actions);
      return;
    }
    if (!spend(RACE_STAKE)) return;
    running = true;
    lockTracks(true);
    table.stage.querySelector(".race-start")?.remove();
    table.actions.innerHTML = "";
    const canvas = table.stage.querySelector<HTMLCanvasElement>("canvas");
    if (!canvas) return;
    startRace(canvas, (champion, speed) => {
      running = false;
      lockTracks(false);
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
    const player = { z: 80, x: 0, speed: 0, steer: 0, cool: 0 };
    const rivals = FIELD.map((car) => ({ ...car, speed: 0 }));
    let gate = 3;
    let hit = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      gate -= dt;
      hit = Math.max(0, hit - dt);
      const up = keys.has("up");
      const down = keys.has("down");
      const want = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
      player.steer += (want - player.steer) * Math.min(1, dt * 4.2);
      if (Math.abs(player.steer) < 0.015 && want === 0) player.steer = 0;
      player.cool = Math.max(0, (player.cool ?? 0) - dt);
      for (const car of rivals) {
        car.cool = Math.max(0, (car.cool ?? 0) - dt);
        car.bump = Math.max(0, (car.bump ?? 0) - dt);
      }
      if (gate <= 0) {
        const throttle = down ? "down" : up ? "up" : "coast";
        const draft = inDraft(player, rivals) ? 1.06 : 1;
        stepPlayer(player, player.steer, throttle, dt, draft);
        for (const car of rivals) {
          const tow = inDraft(car, [player, ...rivals.filter((other) => other !== car)]) ? 1.04 : 1;
          stepRival(car, car.skill, dt, tow);
        }
        const pack = [player, ...rivals];
        for (let i = 0; i < pack.length; i += 1) {
          for (let j = i + 1; j < pack.length; j += 1) {
            if (!raceBump(pack[i], pack[j])) continue;
            if (pack[i] === player || pack[j] === player) hit = 0.38;
            if (pack[i] !== player) (pack[i] as Rival).bump = 0.38;
            if (pack[j] !== player) (pack[j] as Rival).bump = 0.38;
          }
        }
      }
      const place = racePlace(player.z, rivals.map((car) => car.z));
      const kmh = raceKmh(player.speed);
      const lap = Math.min(RACE_LAPS, Math.floor(player.z / trackLength()) + 1);
      const here = raceSegment(player.z).name;
      const next = raceSegment(player.z + SEGMENT_LENGTH * 6).name;
      const corner = here === next ? here : `${here} · 前方${next}`;
      const gapMeters = raceGapMeters(player.z, rivals.map((car) => car.z));
      const gap = gapMeters === null ? "领先" : `前车 ${Math.round(gapMeters)} m`;
      const lapLength = trackLength();
      const cam = ((player.z % lapLength) + lapLength) % lapLength;
      paint(ctx, {
        z: cam,
        travel: player.z,
        x: player.x,
        speed: player.speed,
        steer: player.steer,
        place,
        rivals: visibleCars(player.z, rivals),
        lights: gate,
        braking: raceBraking(player.speed, player.z, down),
        draft: inDraft(player, rivals),
        hit,
        lap,
        gap,
        markers: [{ z: player.z, color: "#e10600" }, ...rivals.map((car) => ({ z: car.z, color: car.color }))],
      });
      const light = gate > 2 ? "红灯 3" : gate > 1 ? "红灯 2" : gate > 0 ? "红灯 1" : gate > -0.45 ? "GO" : corner;
      const brake = gate <= 0 && raceBraking(player.speed, player.z, down) ? " · 刹车" : "";
      table.note.textContent = `${light} · 第 ${lap}/${RACE_LAPS} 圈 · 第 ${place}/${rivals.length + 1} 名 · ${gap} · ${Math.round(kmh)} km/h${brake}`;
      const leader = Math.max(player.z, ...rivals.map((car) => car.z));
      if (leader >= trackLength() * RACE_LAPS) {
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

interface Scene {
  z: number;
  travel: number;
  x: number;
  speed: number;
  steer: number;
  place: number;
  rivals: Rival[];
  lights: number;
  braking: boolean;
  draft: boolean;
  hit: number;
  lap: number;
  gap: string;
  markers: { z: number; color: string }[];
}

function visibleCars(cameraTravel: number, cars: Rival[]): Rival[] {
  const lapLength = trackLength();
  const cam = ((cameraTravel % lapLength) + lapLength) % lapLength;
  return cars.flatMap((car) => {
    let delta = car.z - cameraTravel;
    delta = ((delta % lapLength) + lapLength) % lapLength;
    if (delta > lapLength / 2) delta -= lapLength;
    if (delta < -420 || delta > 16000) return [];
    return [{ ...car, z: cam + delta, ahead: delta }];
  });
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

  for (const segment of segments) {
    segment.p1.screen.w = 0;
    segment.p2.screen.w = 0;
  }
  const base = raceSegment(scene.z);
  let roadX = 0;
  let bend = 0;
  const sprites: { x: number; y: number; scale: number; side: number; kind: "tree" | "post" }[] = [];

  for (let n = 0; n < DRAW_DISTANCE; n += 1) {
    const index = (base.index + n) % segments.length;
    const looped = base.index + n >= segments.length;
    const segment = segments[index];
    const ahead = looped ? trackLength() : 0;
    const cameraX = 0;
    const p1 = project(segment.p1.world.z + ahead, cameraX - roadX, scene.z);
    const ease = Math.min(1, n / 4);
    bend += segment.curve * CURVE_LOOK * ease;
    roadX += bend;
    const p2 = project(segment.p2.world.z + ahead, cameraX - roadX, scene.z);
    if (!p1 || !p2 || p2.y >= p1.y || (p1.y >= HEIGHT && p2.y >= HEIGHT)) continue;
    segment.p1.screen = p1;
    segment.p2.screen = p2;
    const fog = clamp((n - 28) / 50, 0, 1);
    const curb = segment.slow ? (segment.index % 2 === 0 ? "#ffd8d4" : "#ff2d2d") : segment.index % 3 === 0 ? "#f2f2f2" : "#d6453c";
    grass(ctx, p1, p2, segment.index % 6 < 3 ? "#3c8c44" : "#4c9d52", fog);
    band(ctx, p1, p2, 1.1, 1.28, fogColor(segment.index % 8 < 4 ? "#c6b48a" : "#b7a47c", fog));
    band(ctx, p1, p2, -1.28, -1.1, fogColor(segment.index % 8 < 4 ? "#c6b48a" : "#b7a47c", fog));
    band(ctx, p1, p2, 1, 1.1, fogColor(curb, fog));
    band(ctx, p1, p2, -1.1, -1, fogColor(curb, fog));
    band(ctx, p1, p2, -1, 1, fogColor(segment.index % 4 < 2 ? "#3c424b" : "#4a515b", fog));
    if (segment.index < 6) checker(ctx, p1, p2);
    else {
      stripe(ctx, p1, p2, 0.98, fogColor("#f4f6f8", fog), 7);
      stripe(ctx, p1, p2, -0.98, fogColor("#f4f6f8", fog), 7);
      if (segment.index % 2 === 0) stripe(ctx, p1, p2, 0, fogColor("#f7f7f7", fog), 4);
    }
    band(ctx, p1, p2, 1.32, 1.4, fogColor("#8d9298", fog));
    band(ctx, p1, p2, -1.4, -1.32, fogColor("#8d9298", fog));
    const marker = p1.y < HEIGHT ? p1 : p2;
    if (segment.index % 3 === 0) {
      sprites.push({ x: marker.x + marker.w * 1.55, y: marker.y, scale: marker.w / 240, side: 1, kind: "tree" });
      sprites.push({ x: marker.x - marker.w * 1.55, y: marker.y, scale: marker.w / 240, side: -1, kind: "tree" });
    }
    if (segment.index % 5 === 0) sprites.push({ x: marker.x + marker.w * 1.46, y: marker.y, scale: marker.w / 340, side: 1, kind: "post" });
  }

  for (let i = sprites.length - 1; i >= 0; i -= 1) drawSprite(ctx, sprites[i]);

  const cars = scene.rivals
    .map((car) => ({ car, point: carPoint(car) }))
    .filter((item): item is { car: Rival; point: { x: number; y: number; scale: number } } => item.point !== null)
    .sort((a, b) => a.point.scale - b.point.scale);
  for (const item of cars) {
    const slowing = raceBraking(item.car.speed, item.car.z);
    const shake = (item.car.bump ?? 0) > 0 ? Math.sin((item.car.bump ?? 0) * 70) * 6 : 0;
    drawF1(ctx, item.point.x + shake, item.point.y, item.point.scale, item.car.color, 0, slowing);
    if ((item.car.bump ?? 0) > 0) drawSparks(ctx, item.point.x, item.point.y, item.car.bump ?? 0);
  }
  const tail = HEIGHT * 0.84;
  const lane = laneAt(tail);
  const across = clamp(scene.x, -1.55, 1.55);
  const nose = clamp(lane.x + across * lane.w + scene.steer * 8, 108, WIDTH - 108);
  if (Math.abs(scene.x) > 1) drawDust(ctx, nose, tail);
  if (scene.hit > 0) {
    const shake = Math.sin(scene.hit * 70) * 7 * scene.hit;
    ctx.save();
    ctx.translate(shake, 0);
  }
  drawF1(ctx, nose, tail, 1.35, "#e10600", scene.steer * -0.28, scene.braking);
  if (scene.hit > 0) {
    drawSparks(ctx, nose, tail, scene.hit);
    ctx.restore();
  }
  drawLights(ctx, scene.lights);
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
  if (sprite.scale < 0.05 || sprite.y < 36 || sprite.y > HEIGHT + 8) return;
  if (sprite.x < -140 || sprite.x > WIDTH + 140) return;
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

function laneAt(y: number): { x: number; w: number } {
  let best: Segment | null = null;
  let gap = Infinity;
  for (const segment of segments) {
    if (segment.p1.screen.w < 40 || segment.p1.screen.w > WIDTH * 0.48) continue;
    const distance = Math.abs(segment.p1.screen.y - y);
    if (distance < gap) {
      gap = distance;
      best = segment;
    }
  }
  if (!best) return { x: WIDTH / 2, w: 210 };
  return { x: best.p1.screen.x, w: best.p1.screen.w };
}

function carPoint(car: Rival): { x: number; y: number; scale: number } | null {
  const ahead = car.ahead ?? 2400;
  if (ahead < -420 || ahead > 16000) return null;
  const index = ((Math.floor(car.z / SEGMENT_LENGTH) % segments.length) + segments.length) % segments.length;
  const segment = segments[index];
  const projected = segment && segment.p2.screen.w >= 8 ? projectCar(car, segment) : null;
  if (projected && ahead > 980 && projected.y < HEIGHT * 0.72 && projected.y > HEIGHT * 0.33) {
    return projected;
  }
  if (ahead > 980 && !projected) return null;
  const close = ahead >= 0 ? clamp(1 - ahead / 980, 0, 1) : clamp(1 + ahead / 360, 0, 1);
  const eased = close * close * (3 - 2 * close);
  const far = projected ?? { x: WIDTH / 2 + car.x * 160, y: HEIGHT * 0.56, scale: 0.36 };
  const lane = laneAt(HEIGHT * 0.78);
  const roadX = clamp(car.x, -1.2, 1.2);
  const near = {
    x: lane.x + roadX * lane.w * 0.92,
    y: HEIGHT * 0.8 - Math.max(0, ahead) * 0.028 + Math.max(0, -ahead) * 0.03,
    scale: 0.98,
  };
  const y = lerp(Math.min(far.y, HEIGHT * 0.7), near.y, eased);
  if (y < HEIGHT * 0.33 || y > HEIGHT * 0.9) return null;
  const road = laneAt(y);
  const x = lerp(far.x, road.x + roadX * road.w * 0.92, eased);
  return {
    x,
    y,
    scale: lerp(Math.min(far.scale, 0.62), near.scale, eased),
  };
}

function projectCar(car: Rival, segment: Segment): { x: number; y: number; scale: number } | null {
  const t = (car.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
  const x = lerp(segment.p1.screen.x, segment.p2.screen.x, t) + car.x * lerp(segment.p1.screen.w, segment.p2.screen.w, t);
  const y = lerp(segment.p1.screen.y, segment.p2.screen.y, t);
  const w = lerp(segment.p1.screen.w, segment.p2.screen.w, t);
  if (y < HEIGHT * 0.33) return null;
  return { x, y, scale: clamp(w / 760, 0.08, 0.7) };
}

function drawSparks(ctx: CanvasRenderingContext2D, x: number, y: number, hit: number): void {
  ctx.save();
  ctx.globalAlpha = Math.min(1, hit * 3);
  for (let i = 0; i < 9; i += 1) {
    const angle = -Math.PI + (i / 8) * Math.PI;
    const reach = 28 + (1 - hit) * 46;
    ctx.strokeStyle = i % 2 === 0 ? "#ffe08a" : "#ff7a3a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y - 8);
    ctx.lineTo(x + Math.cos(angle) * reach, y - 8 + Math.sin(angle) * reach * 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDust(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = "rgba(196, 176, 130, .45)";
  ctx.beginPath();
  ctx.ellipse(x - 36, y + 8, 18, 8, 0, 0, Math.PI * 2);
  ctx.ellipse(x + 34, y + 10, 22, 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLights(ctx: CanvasRenderingContext2D, gate: number): void {
  if (gate <= -0.45) return;
  const label = gate > 2 ? "3" : gate > 1 ? "2" : gate > 0 ? "1" : "GO";
  ctx.save();
  ctx.fillStyle = "rgba(8, 14, 22, .55)";
  ctx.fillRect(WIDTH / 2 - 70, 78, 140, 84);
  ctx.fillStyle = label === "GO" ? "#7dff9a" : "#ff4b4b";
  ctx.font = "800 54px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, WIDTH / 2, 140);
  ctx.restore();
}

function drawF1(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  color: string,
  yaw: number,
  braking: boolean,
): void {
  const light = color === "#f4f6f8" || color === "#d7dde6";
  const deck = light ? "#c5ced8" : color === "#143a86" ? "#091833" : "#24140f";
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
  ctx.fillStyle = braking ? "#ff2a1a" : "#6e1414";
  ctx.beginPath();
  ctx.arc(-46, 6, braking ? 11 : 5, 0, Math.PI * 2);
  ctx.arc(46, 6, braking ? 11 : 5, 0, Math.PI * 2);
  ctx.fill();
  if (braking) {
    ctx.fillStyle = "rgba(255, 48, 32, .5)";
    ctx.beginPath();
    ctx.arc(-46, 6, 20, 0, Math.PI * 2);
    ctx.arc(46, 6, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff4c8";
    ctx.beginPath();
    ctx.arc(-46, 6, 5, 0, Math.PI * 2);
    ctx.arc(46, 6, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function tyre(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  round(ctx, x, y, w, h, 5, "#101010");
  round(ctx, x + 5, y + 6, w - 10, h - 12, 3, "#3a3a3a");
}

function drawHud(ctx: CanvasRenderingContext2D, scene: Scene): void {
  ctx.fillStyle = "rgba(8, 16, 28, .78)";
  ctx.fillRect(16, 16, 176, 58);
  ctx.fillStyle = "#f4efe4";
  ctx.font = "700 26px sans-serif";
  ctx.fillText(`P${scene.place}/${scene.markers.length}`, 28, 56);
  ctx.font = "12px sans-serif";
  ctx.fillText(`L${scene.lap}/${RACE_LAPS}${scene.draft ? " 尾流" : ""}`, 112, 40);
  ctx.fillText(raceSegment(scene.z).name, 112, 58);

  const kmh = raceKmh(scene.speed);
  ctx.save();
  ctx.translate(WIDTH - 78, 78);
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
  ctx.font = "700 13px sans-serif";
  ctx.fillText(`${raceGear(kmh)}`, 0, -28);
  if (scene.braking && kmh > 40) {
    ctx.fillStyle = "#ff5a5a";
    ctx.font = "700 12px sans-serif";
    ctx.fillText("刹车", 0, 40);
  }
  ctx.restore();

  drawMap(ctx, scene.markers);
}

function drawMap(ctx: CanvasRenderingContext2D, markers: { z: number; color: string }[]): void {
  const pts = trackOutline();
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  const fit = Math.min(100 / spanX, 68 / spanY);
  const ox = 16 + (100 - spanX * fit) / 2;
  const oy = 12 + (68 - spanY * fit) / 2;
  const place = (p: { x: number; y: number }) => ({
    x: ox + (p.x - minX) * fit,
    y: oy + (p.y - minY) * fit,
  });
  ctx.save();
  ctx.translate(18, 84);
  round(ctx, 0, 0, 132, 92, 10, "rgba(8, 16, 28, .72)");
  ctx.beginPath();
  pts.forEach((p, index) => {
    const at = place(p);
    if (index === 0) ctx.moveTo(at.x, at.y);
    else ctx.lineTo(at.x, at.y);
  });
  ctx.closePath();
  ctx.strokeStyle = "#d7deea";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const marker of markers) {
    const at = raceSegment(marker.z).index;
    const dot = place(pts[at] ?? pts[0]);
    ctx.fillStyle = marker.color;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, marker.color === "#e10600" ? 4 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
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
