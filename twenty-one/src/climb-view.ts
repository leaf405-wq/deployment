import { spend } from "./bank";
import {
  answer,
  applyPass,
  applyPlay,
  beats,
  cardKey,
  cardLabel,
  comboText,
  isRed,
  openClimb,
  readCombo,
  type ClimbCard,
  type ClimbTable,
} from "./games/climb";
import { mountShell, refillButton, settle, STAKE } from "./shell";

const NAMES = ["你", "东家", "西家"];

export function mountClimb(root: HTMLElement): () => void {
  const table = mountShell(
    root,
    "争上游",
    "纸牌",
    "你对两位 NPC。单张、对子、三张、五张及以上顺子，炸弹压过它们。2 最大，不进顺子。最先出完的赢。",
  );
  const selected = new Set<string>();
  let live: ClimbTable | null = null;
  let log = "先开一局。";
  let timer = 0;

  const stopNpc = () => {
    window.clearTimeout(timer);
  };

  const render = () => {
    if (!live) {
      table.stage.innerHTML = `<p class="wait">一副牌去掉一张，三人各 17 张。你先出或接牌。</p>`;
      table.actions.innerHTML = `<button type="button" class="primary" data-deal>开局</button>`;
      table.note.textContent = log;
      return;
    }
    const yours = live.hands[0] ?? [];
    const lead = live.lead ? `场上 ${comboText(live.lead)}` : "你可以任意出牌";
    table.stage.innerHTML = `
      <p class="climb-status">${NAMES[live.turn] ?? ""} 出牌 · ${lead}</p>
      <p class="climb-log">${log}</p>
      <div class="cards climb-hand">
        ${yours
          .map((card: ClimbCard) => {
            const key = cardKey(card);
            const on = selected.has(key) ? " is-on" : "";
            const red = isRed(card) ? " red" : "";
            return `<button type="button" class="card climb-card${red}${on}" data-card="${key}">${cardLabel(card)}</button>`;
          })
          .join("")}
      </div>
      <p class="climb-counts">东家 ${live.hands[1]?.length ?? 0} 张 · 西家 ${live.hands[2]?.length ?? 0} 张</p>
    `;
    const yoursTurn = live.winner === null && live.turn === 0;
    table.actions.innerHTML = `
      <button type="button" class="primary" data-play ${yoursTurn ? "" : "disabled"}>出牌</button>
      <button type="button" class="ghost" data-pass ${yoursTurn && live.lead ? "" : "disabled"}>要不起</button>
    `;
  };

  const finish = (winner: number) => {
    const you = winner === 0;
    settle(table.note, you ? STAKE * 2 : 0, you ? "你最先出完" : `${NAMES[winner]}最先出完`);
    log = table.note.textContent ?? log;
    refillButton(table.actions);
    render();
  };

  const stepNpc = () => {
    if (!live || live.winner !== null || live.turn === 0) return;
    const who = live.turn;
    const play = answer(live.hands[who] ?? [], live.lead);
    if (!play) {
      log = `${NAMES[who]}要不起`;
      applyPass(live);
    } else {
      log = `${NAMES[who]}出 ${comboText(play)}`;
      applyPlay(live, play);
    }
    if (live.winner !== null) {
      finish(live.winner);
      return;
    }
    render();
    if (live.turn !== 0) timer = window.setTimeout(stepNpc, 650);
  };

  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.deal !== undefined) {
      if (!spend(STAKE)) {
        table.note.textContent = "筹码不够。先领一笔新的娱乐筹码。";
        refillButton(table.actions);
        return;
      }
      stopNpc();
      selected.clear();
      live = openClimb();
      log = `${NAMES[live.turn]}先出。`;
      render();
      if (live.turn !== 0) timer = window.setTimeout(stepNpc, 650);
      return;
    }
    const key = target.dataset.card;
    if (key && live && live.winner === null && live.turn === 0) {
      if (selected.has(key)) selected.delete(key);
      else selected.add(key);
      render();
      return;
    }
    if (!live || live.winner !== null || live.turn !== 0) return;
    if (target.dataset.pass !== undefined) {
      if (!live.lead) return;
      log = "你要不起";
      applyPass(live);
      selected.clear();
      render();
      timer = window.setTimeout(stepNpc, 450);
      return;
    }
    if (target.dataset.play === undefined) return;
    const chosen = (live.hands[0] ?? []).filter((card: ClimbCard) => selected.has(cardKey(card)));
    const combo = readCombo(chosen);
    if (!combo || !beats(combo, live.lead)) {
      table.note.textContent = "这手牌压不过场上的牌。";
      return;
    }
    log = `你出 ${comboText(combo)}`;
    applyPlay(live, combo);
    selected.clear();
    if (live.winner !== null) {
      finish(live.winner);
      return;
    }
    render();
    timer = window.setTimeout(stepNpc, 450);
  });

  render();
  return () => {
    stopNpc();
    table.release();
  };
}
