import "./style.css";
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

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("#app missing");

const snakeLink = location.pathname.endsWith("blackjack.html")
  ? `<a class="home" href="${import.meta.env.BASE_URL}">贪吃蛇</a>`
  : "";

app.innerHTML = `
  <div class="room">
    <header class="mast">
      <div>
        <p class="eyebrow">你 vs 庄家 · NPC</p>
        <h1>廿一</h1>
      </div>
      ${snakeLink}
      <dl class="score">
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
    <p class="rule">比谁更接近 21，超过 21 这局判负。庄家不到 17 必须要牌，到 17 停牌。起手两张凑成 21 是黑杰克。</p>
  </div>
`;

const elWins = app.querySelector<HTMLElement>("[data-wins]")!;
const elPushes = app.querySelector<HTMLElement>("[data-pushes]")!;
const elLosses = app.querySelector<HTMLElement>("[data-losses]")!;
const elDealerTotal = app.querySelector<HTMLElement>("[data-dealer-total]")!;
const elPlayerTotal = app.querySelector<HTMLElement>("[data-player-total]")!;
const elDealer = app.querySelector<HTMLElement>("[data-dealer]")!;
const elPlayer = app.querySelector<HTMLElement>("[data-player]")!;
const elVerdict = app.querySelector<HTMLElement>("[data-verdict]")!;
const elHit = app.querySelector<HTMLButtonElement>("[data-hit]")!;
const elStand = app.querySelector<HTMLButtonElement>("[data-stand]")!;
const elAgain = app.querySelector<HTMLButtonElement>("[data-again]")!;

let round: Round = freshRound();
let wins = 0;
let pushes = 0;
let losses = 0;
let scored = false;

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
  const faces = cards.map((card, index) => {
    if (hideHole && index === 1) {
      return `<article class="card back" aria-label="庄家暗牌"><span>廿一</span></article>`;
    }
    const fresh = index === cards.length - 1;
    return cardFace(card, fresh);
  });
  target.innerHTML = faces.join("");
}

function paint() {
  const playing = round.phase === "player";
  elPlayerTotal.textContent = totalLabel(round.player);
  elDealerTotal.textContent = playing ? `明牌 ${upcardTotal(round)}` : upcardTotal(round);
  renderCards(elPlayer, round.player, false);
  renderCards(elDealer, round.dealer, playing);
  elVerdict.textContent = playing ? round.message : round.message;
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
  if (round.outcome === "player") wins += 1;
  else if (round.outcome === "push") pushes += 1;
  else if (round.outcome === "dealer") losses += 1;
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
  round = freshRound();
  scored = false;
  scoreRound();
  paint();
}

elHit.addEventListener("click", onHit);
elStand.addEventListener("click", onStand);
elAgain.addEventListener("click", onAgain);

window.addEventListener("keydown", (event) => {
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
});

scoreRound();
paint();
