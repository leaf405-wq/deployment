import { addChips, canStake, getChips, onChips, refill, STAKE } from "./bank";

export interface TableShell {
  stage: HTMLElement;
  note: HTMLElement;
  actions: HTMLElement;
  release: () => void;
}

export function mountShell(
  root: HTMLElement,
  title: string,
  eyebrow: string,
  rule: string,
  stakeLine?: string,
): TableShell {
  root.innerHTML = `
    <div class="room">
      <header class="mast">
        <div>
          <p class="eyebrow">${eyebrow}</p>
          <h1>${title}</h1>
        </div>
        <button type="button" class="ghost tiny" data-back>返回乐园</button>
        <dl class="score">
          <div><dt>筹码</dt><dd data-bank>${getChips()}</dd></div>
        </dl>
      </header>
      <section class="panel" data-stage></section>
      <p class="verdict" data-note role="status"></p>
      <div class="actions" data-actions></div>
      <p class="rule">${rule} ${stakeLine ?? `每注 ${STAKE} 点娱乐筹码，只在这局里计算。`}</p>
    </div>
  `;
  const bank = root.querySelector<HTMLElement>("[data-bank]")!;
  const stop = onChips(() => {
    bank.textContent = String(getChips());
  });
  root.querySelector("[data-back]")!.addEventListener("click", () => {
    location.hash = "#/";
  });
  return {
    stage: root.querySelector<HTMLElement>("[data-stage]")!,
    note: root.querySelector<HTMLElement>("[data-note]")!,
    actions: root.querySelector<HTMLElement>("[data-actions]")!,
    release: stop,
  };
}

export function playStake(note: HTMLElement): boolean {
  if (!canStake()) {
    note.textContent = "筹码不够。先领一笔新的娱乐筹码。";
    return false;
  }
  addChips(-STAKE);
  return true;
}

export function settleStake(note: HTMLElement, stake: number, returned: number, message: string): void {
  if (returned > 0) addChips(returned);
  const delta = returned - stake;
  const tail = delta > 0 ? `，赢得 ${delta}` : delta === 0 ? "，不输不赢" : `，输掉 ${stake - returned}`;
  note.textContent = `${message}${tail}`;
}

export function settle(note: HTMLElement, returned: number, message: string): void {
  settleStake(note, STAKE, returned, message);
}

export function refillButton(actions: HTMLElement): void {
  if (canStake() || actions.querySelector("[data-refill]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ghost";
  button.dataset.refill = "1";
  button.textContent = "再领 1000 筹码";
  button.addEventListener("click", () => {
    refill();
    button.remove();
  });
  actions.append(button);
}

export { STAKE };
