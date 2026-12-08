import { getChips, spend } from "./bank";
import { RACE_STAKE, raceReturn } from "./games/race";
import { mountShell, refillButton, settleStake } from "./shell";

const TRACK = 1600;

export function mountRace(root: HTMLElement): () => void {
  const table = mountShell(
    root,
    "赛车",
    "机台与竞猜",
    "方向键或 WASD 开车。冲出赛道会失速。先到终点的是冠军。",
    `入场 ${RACE_STAKE}。冠军再得 ${RACE_STAKE}，不是冠军扣掉这 ${RACE_STAKE}。只在这局里计算。`,
  );
  let frame = 0;
  let running = false;
  const keys = new Set<string>();

  const onKey = (event: KeyboardEvent) => {
    if (!running) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
    if (event.type === "keydown") keys.add(event.key);
    else keys.delete(event.key);
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);

  const showIdle = () => {
    table.stage.innerHTML = `
      <div class="race-hero">
        <p class="race-kicker">FOREST ASCENT</p>
        <p>你的红车对两辆 NPC。赛道约 ${TRACK} 米，先冲线的是冠军。</p>
        <canvas class="race-canvas" width="960" height="540" aria-label="赛车"></canvas>
      </div>
    `;
    table.actions.innerHTML = `<button type="button" class="primary" data-start>发车 · ${RACE_STAKE}</button>`;
    paintStill(table.stage.querySelector("canvas"));
  };

  const paintStill = (canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawRoad(ctx, canvas.width, canvas.height, 0, 0, []);
  };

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
    const player = { progress: 0, speed: 0, lateral: 0 };
    const field = [
      { name: "白车", progress: 8, lateral: -0.45, pace: 34 },
      { name: "蓝车", progress: 4, lateral: 0.5, pace: 32 },
    ];
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const accel = keys.has("ArrowUp") || keys.has("w") || keys.has("W");
      const brake = keys.has("ArrowDown") || keys.has("s") || keys.has("S");
      const left = keys.has("ArrowLeft") || keys.has("a") || keys.has("A");
      const right = keys.has("ArrowRight") || keys.has("d") || keys.has("D");
      player.lateral = Math.max(-1.35, Math.min(1.35, player.lateral + (right ? 1.6 : left ? -1.6 : 0) * dt));
      player.lateral += curveAt(player.progress) * dt * 0.85;
      const off = Math.abs(player.lateral) > 1.05;
      const target = off ? 8 : accel ? 62 : brake ? 6 : 28;
      player.speed += (target - player.speed) * (off ? 3.2 : 1.4) * dt;
      player.progress += player.speed * dt;
      for (const car of field) {
        const wobble = Math.sin(now / 700 + car.pace) * 0.35;
        car.progress += (car.pace + wobble) * dt;
        car.lateral = Math.sin(now / 900 + car.pace) * 0.55;
      }
      drawRoad(ctx, canvas.width, canvas.height, player.progress, player.lateral, [
        { progress: player.progress, lateral: player.lateral, color: "#d23b2f", mine: true },
        ...field.map((car, index) => ({
          progress: car.progress,
          lateral: car.lateral,
          color: index === 0 ? "#f4f4f4" : "#2f6fbe",
          mine: false,
        })),
      ]);
      const order = [player.progress, ...field.map((car) => car.progress)].sort((a, b) => b - a);
      const place = order.indexOf(player.progress) + 1;
      const bend = bendLabel(player.progress + 40);
      table.note.textContent = `${bend} · 第 ${place} 名 · ${Math.round(player.speed * 3.6)} km/h`;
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

function bendLabel(distance: number): string {
  const curve = curveAt(distance);
  if (curve > 0.35) return "RIGHT BEND AHEAD";
  if (curve < -0.35) return "LEFT BEND AHEAD";
  return "STRAIGHT";
}

function curveAt(distance: number): number {
  return Math.sin(distance / 90) * 0.9 + Math.sin(distance / 37) * 0.35;
}

interface Sprite {
  progress: number;
  lateral: number;
  color: string;
  mine: boolean;
}

function drawRoad(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  progress: number,
  lateral: number,
  cars: Sprite[],
): void {
  ctx.fillStyle = "#8fd0ea";
  ctx.fillRect(0, 0, width, height);
  const horizon = height * 0.42;
  ctx.fillStyle = "#2f6a3a";
  ctx.fillRect(0, horizon, width, height - horizon);
  ctx.fillStyle = "#214e2c";
  for (let tree = 0; tree < 8; tree += 1) {
    const x = (tree * 137 + progress * 8) % width;
    ctx.fillRect(x, horizon - 18 - (tree % 3) * 6, 10, 28);
  }
  const strips: { y: number; half: number; shade: string; center: number }[] = [];
  for (let step = 48; step >= 1; step -= 1) {
    const far = step / 48;
    const y = horizon + (1 - far) * (height - horizon - 8);
    const world = progress + step * 6;
    const curve = curveAt(world);
    const center = width / 2 + curve * (1 - far) * width * 0.42 - lateral * (1 - far) * width * 0.28;
    const half = 18 + (1 - far) * width * 0.34;
    const shade = Math.floor(world / 16) % 2 === 0 ? "#3c424b" : "#515862";
    strips.push({ y, half, shade, center });
  }
  for (let index = 0; index < strips.length - 1; index += 1) {
    const near = strips[index]!;
    const far = strips[index + 1]!;
    ctx.fillStyle = near.shade;
    ctx.beginPath();
    ctx.moveTo(near.center - near.half, near.y);
    ctx.lineTo(near.center + near.half, near.y);
    ctx.lineTo(far.center + far.half, far.y);
    ctx.lineTo(far.center - far.half, far.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(near.center, near.y);
    ctx.lineTo(far.center, far.y);
    ctx.stroke();
  }
  const sorted = cars
    .filter((car) => !car.mine)
    .map((car) => ({ car, gap: car.progress - progress }))
    .filter((item) => item.gap > 1 && item.gap < 90)
    .sort((a, b) => b.gap - a.gap);
  for (const item of sorted) {
    const far = 1 - item.gap / 90;
    const y = horizon + far * (height * 0.42);
    const curve = curveAt(progress + item.gap);
    const center =
      width / 2 + curve * (1 - far * 0.3) * 40 + item.car.lateral * (40 + far * 160) - lateral * far * 80;
    const size = 10 + far * 36;
    ctx.fillStyle = item.car.color;
    ctx.fillRect(center - size * 0.45, y - size, size * 0.9, size);
  }
  ctx.fillStyle = "#d23b2f";
  ctx.beginPath();
  ctx.moveTo(width / 2, height - 118);
  ctx.lineTo(width / 2 + 46, height - 36);
  ctx.lineTo(width / 2 - 46, height - 36);
  ctx.closePath();
  ctx.fill();
}
