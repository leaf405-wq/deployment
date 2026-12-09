import "./style.css";
import { canStake, getChips, onChips, refill, STAKE } from "./bank";
import { mountBlackjack } from "./blackjack-view";
import { categories } from "./catalog";
import { mountClimb } from "./climb-view";
import {
  mountBaccarat,
  mountDragon,
  mountFpc,
  mountGold,
  mountHoldem,
  mountLottery,
  mountRoulette,
  mountSicbo,
  mountSlots,
  mountSports,
} from "./mounts";
import { mountRace } from "./race-view";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("#app missing");
const root = app;

const mounts: Record<string, (root: HTMLElement) => () => void> = {
  baccarat: mountBaccarat,
  dragon: mountDragon,
  blackjack: mountBlackjack,
  holdem: mountHoldem,
  goldflower: mountGold,
  climb: mountClimb,
  roulette: mountRoulette,
  sicbo: mountSicbo,
  fpc: mountFpc,
  slots: mountSlots,
  lottery: mountLottery,
  sports: mountSports,
  race: mountRace,
};

function mountHall(root: HTMLElement): () => void {
  const snake = location.pathname.endsWith("blackjack.html")
    ? `<a class="home" href="${import.meta.env.BASE_URL}">贪吃蛇</a>`
    : "";
  root.innerHTML = `
    <div class="room hall">
      <header class="mast">
        <div>
          <p class="eyebrow">娱乐筹码 · 同一张桌</p>
          <h1>游戏大乐园</h1>
        </div>
        ${snake}
        <dl class="score">
          <div><dt>筹码</dt><dd data-bank>${getChips()}</dd></div>
        </dl>
      </header>
      <p class="rule hall-rule">选一个分类进桌。每注 ${STAKE} 点娱乐筹码，不能兑换。二十一点沿用原来的牌桌，每局赢 +10、输 −10。</p>
      <button type="button" class="ghost refill" data-refill ${canStake() ? "hidden" : ""}>再领 1000 筹码</button>
      ${categories
        .map(
          (category) => `
          <section class="category" aria-label="${category.name}">
            <h2>${category.name}</h2>
            <div class="hall-grid">
              ${category.games
                .map(
                  (game) => `
                  <button type="button" class="tile" data-game="${game.id}">
                    <strong>${game.name}</strong>
                    <span>${game.blurb}</span>
                  </button>`,
                )
                .join("")}
            </div>
          </section>`,
        )
        .join("")}
    </div>
  `;
  const bank = root.querySelector<HTMLElement>("[data-bank]")!;
  const refillButton = root.querySelector<HTMLButtonElement>("[data-refill]")!;
  const stop = onChips(() => {
    bank.textContent = String(getChips());
    refillButton.hidden = canStake();
  });
  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.refill !== undefined) {
      refill();
      return;
    }
    const id = target.closest<HTMLElement>("[data-game]")?.dataset.game;
    if (id) location.hash = `#/${id}`;
  });
  return stop;
}

let cleanup = () => {};

function render() {
  cleanup();
  const id = location.hash.replace(/^#\/?/, "").split("/")[0] ?? "";
  const mount = mounts[id];
  root.replaceChildren();
  cleanup = mount ? mount(root) : mountHall(root);
  if (!mount) document.title = "游戏大乐园";
}

window.addEventListener("hashchange", render);
render();
