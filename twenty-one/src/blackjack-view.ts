import { addChips, getChips, onChips, refill, spend, STAKE } from "./bank";
import {
  freshRound,
  hit,
  stand,
  totalLabel,
  upcardTotal,
  type Card,
  type Round,
} from "./engine";

const SUIT_MARK: Record<Card["suit"], string> = {
  S: "♠",
  H: "♥",
  D: "♦",
  C: "♣",
};
const SUIT_NAME: Record<Card["suit"], string> = {
  S: "黑桃",
  H: "红桃",
  D: "方块",
  C: "梅花",
};

export function mountBlackjack(root: HTMLElement): () => void {
  root.innerHTML = `
    <div class="room">
      <header class="mast">
        <div>
          <p class="eyebrow">纸牌 · 你 vs 庄家</p>
          <h1>二十一点</h1>
        </div>
        <button type="button" class="ghost tiny" data-back>返回乐园</button>
        <dl class="score">
          <div><dt>筹码</dt><dd data-bank>${getChips()}</dd></div>
          <div><dt>你</dt><dd data-wins>0</dd></div>
          <div><dt>平</dt><dd data-pushes>0</dd></div>
          <div><dt>庄家</dt><dd data-losses>0</dd></div>
        </dl>
      </header>

      <section class="table" aria-label="21 点牌桌">
        <div class="hand">
          <div class="hand-label"><span>庄家</span><strong data-dealer-total>—</strong></div>
          <div class="cards" data-dealer></div>
        </div>
        <p class="verdict" data-verdict role="status"></p>
        <div class="hand player">
          <div class="hand-label"><span>你</span><strong data-player-total>0</strong></div>
          <div class="cards" data-player></div>
        </div>
      </section>

      <div class="actions">
        <button type="button" class="primary" data-hit>要牌 <kbd>空格</kbd></button>
        <button type="button" class="ghost" data-stand>停牌 <kbd>S</kbd></button>
        <button type="button" class="primary" data-again hidden>再来一局 <kbd>回车</kbd></button>
      </div>
      <p class="rule">每局 ${STAKE} 点筹码。你赢 +${STAKE}，平局不输不赢，你输 -${STAKE}。比谁更接近 21，超过 21 这局判负。庄家不到 17 必须要牌。</p>
    </div>
  `;

  const elWins = root.querySelector<HTMLElement>("[data-wins]")!;
  const elPushes = root.querySelector<HTMLElement>("[data-pushes]")!;
  const elLosses = root.querySelector<HTMLElement>("[data-losses]")!;
  const elDealerTotal = root.querySelector<HTMLElement>("[data-dealer-total]")!;
  const elPlayerTotal = root.querySelector<HTMLElement>("[data-player-total]")!;
  const elDealer = root.querySelector<HTMLElement>("[data-dealer]")!;
  const elPlayer = root.querySelector<HTMLElement>("[data-player]")!;
  const elVerdict = root.querySelector<HTMLElement>("[data-verdict]")!;
  const elHit = root.querySelector<HTMLButtonElement>("[data-hit]")!;
  const elStand = root.querySelector<HTMLButtonElement>("[data-stand]")!;
  const elAgain = root.querySelector<HTMLButtonElement>("[data-again]")!;
  const elBank = root.querySelector<HTMLElement>("[data-bank]")!;
  const elActions = root.querySelector<HTMLElement>(".actions")!;

  let round: Round = freshRound();
  let wins = 0;
  let pushes = 0;
  let losses = 0;
  let scored = false;
  let chipNote = "";
  const stopChips = onChips(() => {
    elBank.textContent = String(getChips());
  });

  function cardFace(card: Card, fresh: boolean): string {
    const red = card.suit === "H" || card.suit === "D" ? " red" : "";
    const mark = SUIT_MARK[card.suit];
    return `
      <article class="card${red}${fresh ? " fresh" : ""}" aria-label="${SUIT_NAME[card.suit]} ${card.rank}">
        <span class="corner">${card.rank}<br/>${mark}</span>
        <span class="pip">${mark}</span>
        <span class="corner flip">${card.rank}<br/>${mark}</span>
      </article>
    `;
  }

  function renderCards(target: HTMLElement, cards: Card[], hideHole: boolean) {
    target.innerHTML = cards
      .map((card, index) => {
        if (hideHole && index === 1) {
          return `<article class="card back" aria-label="庄家暗牌"><span>廿一</span></article>`;
        }
        return cardFace(card, index === cards.length - 1);
      })
      .join("");
  }

  function paint() {
    const playing = round.phase === "player";
    elPlayerTotal.textContent = totalLabel(round.player);
    elDealerTotal.textContent = playing ? `明牌 ${upcardTotal(round)}` : upcardTotal(round);
    renderCards(elPlayer, round.player, false);
    renderCards(elDealer, round.dealer, playing);
    elVerdict.textContent = chipNote && round.phase === "done" ? `${round.message}，${chipNote}` : round.message;
    elVerdict.dataset.outcome = round.outcome ?? "";
    elHit.hidden = !playing;
    elStand.hidden = !playing;
    elAgain.hidden = playing;
    elWins.textContent = String(wins);
    elPushes.textContent = String(pushes);
    elLosses.textContent = String(losses);
    if (playing) elHit.focus();
    else elAgain.focus();
  }

  function scoreRound() {
    if (round.phase !== "done" || scored) return;
    scored = true;
    let returned = 0;
    if (round.outcome === "player") {
      wins += 1;
      returned = STAKE * 2;
    } else if (round.outcome === "push") {
      pushes += 1;
      returned = STAKE;
    } else if (round.outcome === "dealer") {
      losses += 1;
    }
    if (returned > 0) addChips(returned);
    chipNote = returned > STAKE ? `筹码 +${returned - STAKE}` : returned === STAKE ? "筹码不输不赢" : `筹码 -${STAKE}`;
  }

  function beginHand() {
    chipNote = "";
    if (!spend(STAKE)) {
      elHit.hidden = true;
      elStand.hidden = true;
      elAgain.hidden = true;
      elVerdict.textContent = `筹码不够 ${STAKE}。先领一笔新的娱乐筹码。`;
      if (!elActions.querySelector("[data-refill]")) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ghost";
        button.dataset.refill = "1";
        button.textContent = "再领 1000 筹码";
        button.addEventListener("click", () => {
          refill();
          button.remove();
          beginHand();
        });
        elActions.append(button);
      }
      return;
    }
    round = freshRound();
    scored = false;
    scoreRound();
    paint();
  }

  function onHit() {
    round = hit(round);
    scoreRound();
    paint();
  }

  function onStand() {
    round = stand(round);
    scoreRound();
    paint();
  }

  function onAgain() {
    beginHand();
  }

  function onKey(event: KeyboardEvent) {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (round.phase === "player" && (event.key === " " || event.key === "Enter")) {
      event.preventDefault();
      onHit();
    } else if (round.phase === "player" && (event.key === "s" || event.key === "S")) {
      event.preventDefault();
      onStand();
    } else if (round.phase === "done" && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onAgain();
    }
  }

  elHit.addEventListener("click", onHit);
  elStand.addEventListener("click", onStand);
  elAgain.addEventListener("click", onAgain);
  root.querySelector("[data-back]")!.addEventListener("click", () => {
    location.hash = "#/";
  });
  window.addEventListener("keydown", onKey);
  beginHand();
  return () => {
    stopChips();
    window.removeEventListener("keydown", onKey);
  };
}
