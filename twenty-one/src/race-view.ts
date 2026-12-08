import { getChips, spend } from "./bank";
import { RACE_STAKE, raceReturn } from "./games/race";
import { mountShell, refillButton, settleStake } from "./shell";

const TRACK = 1600;

export function mountRace(root: HTMLElement): () => void {
  const table = mountShell(
    root,
    "赛车",
    "机台与竞猜",
    "↑ 加速，↓ 刹车，← → 转弯。弯道不打方向会冲出赛道。先到终点的是冠军。",
    `入场 ${RACE_STAKE}。冠军再得 ${RACE_STAKE}，不是冠军扣掉这 ${RACE_STAKE}。只在这局里计算。`,
  );
  let frame = 0;
  let running = false;
  const keys = new Set<string>();

  const onKey = (event: KeyboardEvent) => {
    const drive = driveKey(event.key);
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
        <p class="race-kicker">FOREST ASCENT</p>
        <p>红车是你的。白车和蓝车是 NPC。↑ 加速，↓ 刹车，← → 贴着赛道走。</p>
        <canvas class="race-canvas" width="960" height="540" aria-label="赛车"></canvas>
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
    table.actions.innerHTML = `<button type="button" class="primary" data-start>发车 · ${RACE_STAKE}</button>`;
    const canvas = table.stage.querySelector("canvas");
    if (canvas) {
      drawScene(canvas.getContext("2d"), canvas.width, canvas.height, 0, 0, 0, 2, [
        { progress: 3.6, lateral: 0, color: "#e10600", mine: true },
        { progress: 18, lateral: 0.42, color: "#f4f6f8", mine: false },
      ]);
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
    const target = event.target as HTMLElement;
    if (target.dataset.start === undefined || running) return;
    if (getChips() < RACE_STAKE) {
      table.note.textContent = `筹码不够 ${RACE_STAKE}。先领一笔新的娱乐筹码。`;
      refillButton(table.actions);
      return;
    }
    if (!spend(RACE_STAKE)) return;
    running = true;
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
      again.className = "primary";
      again.dataset.start = "1";
      again.textContent = `再赛一场 · ${RACE_STAKE}`;
      table.actions.append(again);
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

  function startRace(canvas: HTMLCanvasElement, done: (champion: boolean, speed: number) => void) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const player = { progress: 0, speed: 18, lateral: 0, steer: 0 };
    const field = [
      { progress: 18, lateral: 0.35, pace: 36 },
      { progress: 10, lateral: -0.4, pace: 33 },
    ];
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const up = keys.has("up");
      const down = keys.has("down");
      const left = keys.has("left");
      const right = keys.has("right");
      player.steer = (right ? 1 : 0) - (left ? 1 : 0);
      player.lateral += player.steer * 1.85 * dt;
      player.lateral += curveAt(player.progress) * 1.25 * dt;
      player.lateral = Math.max(-1.55, Math.min(1.55, player.lateral));
      const off = Math.abs(player.lateral) > 1;
      const target = off ? 8 : up ? 68 : down ? 4 : 26;
      player.speed += (target - player.speed) * (off ? 2.8 : 1.5) * dt;
      player.progress += player.speed * dt;
      for (const car of field) {
        car.progress += car.pace * dt;
        const aim = -curveAt(car.progress) * 0.35;
        car.lateral += (aim - car.lateral) * dt * 1.4;
      }
      const rivals = field.map((car, index) => ({
        progress: car.progress,
        lateral: car.lateral,
        color: index === 0 ? "#f4f6f8" : "#143a86",
        mine: false,
      }));
      const cars = [
        { progress: player.progress, lateral: player.lateral, color: "#e10600", mine: true },
        ...rivals,
      ];
      const place = 1 + cars.filter((car) => car.progress > player.progress + 0.01).length;
      drawScene(ctx, canvas.width, canvas.height, player.progress, player.lateral, player.speed * 3.6, place, cars, player.steer);
      table.note.textContent = `${bendLabel(player.progress + 50)} · 第 ${place} 名 · ${Math.round(player.speed * 3.6)} km/h · ↑加速 ↓刹车 ←→转向`;
      const leader = Math.max(player.progress, ...field.map((car) => car.progress));
      if (leader >= TRACK) {
        done(player.progress >= leader - 0.01, player.speed * 3.6);
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
  }
};

function driveKey(key: string): string | null {
  if (key === "ArrowUp" || key === "w" || key === "W") return "up";
  if (key === "ArrowDown" || key === "s" || key === "S") return "down";
  if (key === "ArrowLeft" || key === "a" || key === "A") return "left";
  if (key === "ArrowRight" || key === "d" || key === "D") return "right";
  return null;
}

function bendLabel(distance: number): string {
  const curve = curveAt(distance);
  if (curve > 0.28) return "RIGHT BEND AHEAD";
  if (curve < -0.28) return "LEFT BEND AHEAD";
  return "STRAIGHT";
}

function curveAt(distance: number): number {
  return Math.sin(distance / 110) * 0.85 + Math.sin(distance / 46) * 0.4;
}

function roadOffset(distance: number): number {
  return -93.5 * Math.cos(distance / 110) - 18.4 * Math.cos(distance / 46);
}

interface CarSprite {
  progress: number;
  lateral: number;
  color: string;
  mine: boolean;
}

function project(
  width: number,
  height: number,
  camera: number,
  distance: number,
  lane: number,
  cameraLane = 0,
): { x: number; y: number; scale: number } | null {
  const z = distance - camera;
  if (z < 1.15 || z > 160) return null;
  const horizon = height * 0.4;
  const scale = 230 / z;
  const bend = (roadOffset(distance) - roadOffset(camera)) * 0.018;
  const x = width / 2 + bend * scale * 16 + (lane - cameraLane) * scale * 2.55;
  const y = horizon + scale * 2.15;
  return { x, y, scale };
}

function drawScene(
  ctx: CanvasRenderingContext2D | null,
  width: number,
  height: number,
  progress: number,
  cameraLane: number,
  kmh: number,
  place: number,
  cars: CarSprite[],
  steer = 0,
): void {
  if (!ctx) return;
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.48);
  sky.addColorStop(0, "#7ec8f0");
  sky.addColorStop(1, "#d7f0c8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  const horizon = height * 0.4;
  ctx.fillStyle = "#6ea84d";
  ctx.beginPath();
  ctx.moveTo(0, horizon + 30);
  ctx.quadraticCurveTo(width * 0.25, horizon - 36, width * 0.5, horizon + 8);
  ctx.quadraticCurveTo(width * 0.75, horizon + 40, width, horizon - 10);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.fill();
  ctx.fillStyle = "#3f8f45";
  ctx.fillRect(0, horizon + 8, width, height);

  for (let step = 46; step >= 0; step -= 1) {
    const farD = progress + 1.2 + (step + 1) * 2.5;
    const nearD = progress + 1.2 + step * 2.5;
    const farLeft = project(width, height, progress, farD, -1, cameraLane);
    const farRight = project(width, height, progress, farD, 1, cameraLane);
    const nearLeft = project(width, height, progress, nearD, -1, cameraLane);
    const nearRight = project(width, height, progress, nearD, 1, cameraLane);
    if (!farLeft || !farRight || !nearLeft || !nearRight) continue;
    ctx.fillStyle = Math.floor(nearD / 8) % 2 === 0 ? "#b7b1a6" : "#8c867c";
    band(ctx, width, height, progress, nearD, farD, -1.18, -1.62, cameraLane);
    ctx.fillStyle = Math.floor(nearD / 14) % 2 === 0 ? "#3a414b" : "#4c5561";
    quad(ctx, nearLeft, nearRight, farRight, farLeft);
    const rumble = Math.floor(nearD / 7) % 2 === 0 ? "#d7d7d7" : "#c4382f";
    ctx.fillStyle = rumble;
    band(ctx, width, height, progress, nearD, farD, -1.08, -1, cameraLane);
    band(ctx, width, height, progress, nearD, farD, 1, 1.08, cameraLane);
    ctx.strokeStyle = "rgba(255,255,255,.9)";
    ctx.lineWidth = Math.max(1, Math.min(4, nearLeft.scale * 0.045));
    edge(ctx, width, height, progress, nearD, farD, -0.98, cameraLane);
    edge(ctx, width, height, progress, nearD, farD, 0.98, cameraLane);
    if (Math.floor(nearD / 10) % 2 === 0) {
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = Math.max(1.5, Math.min(7, nearLeft.scale * 0.05));
      edge(ctx, width, height, progress, nearD, farD, 0, cameraLane);
    }
    if (step % 3 === 0) rail(ctx, width, height, progress, nearD, cameraLane);
    if (step % 4 === 0) prop(ctx, width, height, progress, nearD, 1.55, "#2f6b34", cameraLane);
  }

  const drawn = cars
    .filter((car) => !car.mine)
    .map((car) => ({ car, point: project(width, height, progress, car.progress, car.lateral, cameraLane) }))
    .filter((item): item is { car: CarSprite; point: { x: number; y: number; scale: number } } => item.point !== null)
    .sort((a, b) => a.point.scale - b.point.scale);
  for (const item of drawn) {
    drawCar(ctx, item.point.x, item.point.y, Math.min(1.25, Math.max(0.34, item.point.scale / 34)), item.car.color, 0);
  }
  const mine = cars.find((car) => car.mine);
  if (mine) {
    const anchor = project(width, height, progress, progress + 2.6, mine.lateral, cameraLane);
    if (anchor) drawCar(ctx, anchor.x, Math.min(height - 36, anchor.y), 2.45, mine.color, steer * -0.12);
  }

  ctx.fillStyle = "rgba(10, 18, 28, .72)";
  ctx.fillRect(18, 16, 150, 64);
  ctx.fillStyle = "#f4efe4";
  ctx.font = "600 28px sans-serif";
  ctx.fillText(`${place} / 3`, 32, 58);
  ctx.font = "12px sans-serif";
  ctx.fillText("FOREST ASCENT", 32, 34);

  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(10, 18, 28, .72)";
  ctx.fillRect(width - 230, 16, 212, 42);
  ctx.fillStyle = "#f4efe4";
  ctx.font = "600 16px sans-serif";
  ctx.fillText(bendLabel(progress + 50), width - 28, 44);
  ctx.textAlign = "left";

  drawGauge(ctx, width - 92, height - 92, kmh);
}

function quad(
  ctx: CanvasRenderingContext2D,
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  d: { x: number; y: number },
): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fill();
}

function band(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: number,
  nearD: number,
  farD: number,
  inner: number,
  outer: number,
  cameraLane: number,
): void {
  const a = project(width, height, camera, nearD, inner, cameraLane);
  const b = project(width, height, camera, nearD, outer, cameraLane);
  const c = project(width, height, camera, farD, outer, cameraLane);
  const d = project(width, height, camera, farD, inner, cameraLane);
  if (!a || !b || !c || !d) return;
  quad(ctx, a, b, c, d);
}

function edge(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: number,
  nearD: number,
  farD: number,
  lane: number,
  cameraLane: number,
): void {
  const near = project(width, height, camera, nearD, lane, cameraLane);
  const far = project(width, height, camera, farD, lane, cameraLane);
  if (!near || !far) return;
  ctx.beginPath();
  ctx.moveTo(near.x, near.y);
  ctx.lineTo(far.x, far.y);
  ctx.stroke();
}

function rail(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: number,
  distance: number,
  cameraLane: number,
): void {
  const here = project(width, height, camera, distance, -1.42, cameraLane);
  const next = project(width, height, camera, distance + 7.5, -1.42, cameraLane);
  if (!here) return;
  const post = Math.max(6, here.scale * 0.42);
  ctx.strokeStyle = "#d5dbe3";
  ctx.lineWidth = Math.max(1.5, here.scale * 0.035);
  ctx.beginPath();
  ctx.moveTo(here.x, here.y);
  ctx.lineTo(here.x, here.y - post);
  ctx.stroke();
  if (!next) return;
  ctx.beginPath();
  ctx.moveTo(here.x, here.y - post * 0.72);
  ctx.lineTo(next.x, next.y - Math.max(6, next.scale * 0.42) * 0.72);
  ctx.stroke();
}

function prop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  camera: number,
  distance: number,
  lane: number,
  color: string,
  cameraLane: number,
): void {
  const point = project(width, height, camera, distance, lane, cameraLane);
  if (!point) return;
  const size = Math.max(4, point.scale * 0.35);
  ctx.fillStyle = "#6d645b";
  ctx.fillRect(point.x - size * 0.15, point.y - size * 1.6, size * 0.3, size * 1.6);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(point.x, point.y - size * 2, size, 0, Math.PI * 2);
  ctx.fill();
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, body: string, yaw: number): void {
  const deck = body === "#f4f6f8" ? "#c5ccd4" : body === "#143a86" ? "#0c2458" : "#9a1208";
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(yaw);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.beginPath();
  ctx.ellipse(0, 20, 48, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  tyre(ctx, -40, -28, 14, 16);
  tyre(ctx, 26, -28, 14, 16);
  tyre(ctx, -48, -2, 18, 30);
  tyre(ctx, 30, -2, 18, 30);
  round(ctx, -24, -46, 48, 26, 8, deck);
  round(ctx, -18, -40, 36, 16, 4, "#1b2836");
  ctx.fillStyle = "rgba(255,255,255,.4)";
  ctx.fillRect(-12, -36, 10, 3);
  round(ctx, -38, -22, 76, 40, 8, body);
  ctx.fillStyle = "rgba(0,0,0,.16)";
  ctx.fillRect(-38, -4, 76, 4);
  round(ctx, -38, 10, 76, 14, 4, deck);
  ctx.fillStyle = "#141414";
  ctx.fillRect(-10, -24, 5, 10);
  ctx.fillRect(5, -24, 5, 10);
  round(ctx, -44, -28, 88, 7, 2, "#141414");
  round(ctx, -34, 0, 18, 8, 2, "#ff2a2a");
  round(ctx, 16, 0, 18, 8, 2, "#ff2a2a");
  ctx.fillStyle = "#ffd36a";
  ctx.fillRect(-30, 2, 10, 3);
  ctx.fillRect(20, 2, 10, 3);
  round(ctx, -9, 12, 18, 8, 1, "#f4efe4");
  round(ctx, -34, -36, 10, 6, 2, body);
  round(ctx, 24, -36, 10, 6, 2, body);
  ctx.restore();
}

function tyre(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  round(ctx, x, y, w, h, 4, "#141414");
  round(ctx, x + 3, y + 4, w - 6, h - 8, 2, "#3c3c3c");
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

function drawGauge(ctx: CanvasRenderingContext2D, x: number, y: number, kmh: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(8, 16, 28, .82)";
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#d7deea";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 50, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  const t = Math.max(0, Math.min(1, kmh / 260));
  const angle = Math.PI * 0.75 + t * Math.PI * 1.5;
  ctx.strokeStyle = "#e10600";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(angle) * 40, Math.sin(angle) * 40);
  ctx.stroke();
  ctx.fillStyle = "#f4efe4";
  ctx.textAlign = "center";
  ctx.font = "700 22px sans-serif";
  ctx.fillText(String(Math.round(kmh)).padStart(3, "0"), 0, 8);
  ctx.font = "11px sans-serif";
  ctx.fillText("km/h", 0, 24);
  ctx.restore();
}
