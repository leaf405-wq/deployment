import { addChips, STAKE } from "./bank";
import { cardsHtml } from "./cards-html";
import { baccaratReturn, dealBaccarat, type Side } from "./games/baccarat";
import { dealDragon, dragonReturn, type DragonSide } from "./games/dragon";
import { fpcReturn, rollFpc, FPC_FACES, type FpcFace } from "./games/fpc";
import { LOTTERY_MAX, LOTTERY_PICKS, drawLotteryReveal, lotteryHits, lotteryReturn } from "./games/lottery";
import { dealGold, goldOpen, holdemBet, holdemCheck, holdemFold, holdemReturn, startHoldem, type Holdem } from "./games/poker";
import { rouletteReturn, spinWheel, pocketColor, type EvenBet } from "./games/roulette";
import { rollDice, sicboReturn, type SicboBet } from "./games/sicbo";
import { slotsReturn, spinSlots } from "./games/slots";
import { MATCHES, ODDS_AS_OF, ODDS_NOTE, playMatch, sportsReturn, type PickSide } from "./games/sports";
import { mountShell, playStake, refillButton, settle } from "./shell";

const SIDE_NAME: Record<Side, string> = { player: "闲", banker: "庄", tie: "和" };
const DRAGON_NAME: Record<DragonSide, string> = { dragon: "龙", tiger: "虎", tie: "和" };
const EVEN_NAME: Record<EvenBet, string> = {
  red: "红",
  black: "黑",
  odd: "单",
  even: "双",
  low: "小",
  high: "大",
};

function buttons(labels: Array<[string, string]>): string {
  return labels
    .map(([id, label]) => `<button type="button" class="ghost" data-bet="${id}">${label}</button>`)
    .join("");
}

export function mountBaccarat(root: HTMLElement): () => void {
  const table = mountShell(root, "百家乐", "纸牌", "闲 1 赔 1，庄赢抽 5%，和 1 赔 8。开和时，闲和庄的注退回。");
  table.actions.innerHTML = buttons([
    ["player", "闲"],
    ["banker", "庄"],
    ["tie", "和"],
  ]);
  table.actions.addEventListener("click", (event) => {
    const bet = (event.target as HTMLElement).dataset.bet as Side | undefined;
    if (!bet || !playStake(table.note)) return;
    const hand = dealBaccarat();
    table.stage.innerHTML = `
      <div class="hand-label"><span>闲 ${hand.point.player}</span><span>庄 ${hand.point.banker}</span></div>
      <div class="split">
        <div class="cards">${cardsHtml(hand.player)}</div>
        <div class="cards">${cardsHtml(hand.banker)}</div>
      </div>
    `;
    settle(table.note, baccaratReturn(STAKE, bet, hand.result), `${SIDE_NAME[bet]}，开出${SIDE_NAME[hand.result]}`);
    refillButton(table.actions);
  });
  return table.release;
}

export function mountDragon(root: HTMLElement): () => void {
  const table = mountShell(root, "龙虎", "纸牌", "只比两张牌的点数，A 最小，K 最大。龙虎 1 赔 1。开和时龙虎注退回一半，和注 1 赔 8。");
  table.actions.innerHTML = buttons([
    ["dragon", "龙"],
    ["tiger", "虎"],
    ["tie", "和"],
  ]);
  table.actions.addEventListener("click", (event) => {
    const bet = (event.target as HTMLElement).dataset.bet as DragonSide | undefined;
    if (!bet || !playStake(table.note)) return;
    const hand = dealDragon();
    table.stage.innerHTML = `
      <div class="hand-label"><span>龙 ${hand.dragon.rank}</span><span>虎 ${hand.tiger.rank}</span></div>
      <div class="split">
        <div class="cards">${cardsHtml([hand.dragon])}</div>
        <div class="cards">${cardsHtml([hand.tiger])}</div>
      </div>
    `;
    settle(table.note, dragonReturn(STAKE, bet, hand.result), `${DRAGON_NAME[bet]}，开出${DRAGON_NAME[hand.result]}`);
    refillButton(table.actions);
  });
  return table.release;
}

export function mountRoulette(root: HTMLElement): () => void {
  const table = mountShell(root, "轮盘", "轮盘与骰子", "欧式单零。红黑、单双、大小 1 赔 1，押中单个号码 1 赔 35。0 吃掉红黑和大小。");
  const even = (Object.keys(EVEN_NAME) as EvenBet[]).map((id) => [id, EVEN_NAME[id]] as [string, string]);
  table.actions.innerHTML = `
    ${buttons(even)}
    <label class="number-bet">号码
      <input name="pocket" type="number" min="0" max="36" value="17" />
      <button type="button" class="primary" data-straight>押这个号码</button>
    </label>
  `;
  const input = table.actions.querySelector<HTMLInputElement>("[name=pocket]")!;
  table.actions.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const evenBet = target.dataset.bet as EvenBet | undefined;
    const straight = target.dataset.straight !== undefined;
    if (!evenBet && !straight) return;
    const number = Number(input.value);
    if (straight && (!Number.isInteger(number) || number < 0 || number > 36)) {
      table.note.textContent = "号码要在 0 到 36 之间。";
      return;
    }
    if (!playStake(table.note)) return;
    const pocket = spinWheel();
    const color = pocketColor(pocket);
    table.stage.innerHTML = `<p class="pocket ${color}" aria-label="开出 ${pocket}">${pocket}</p>`;
    const bet = straight
      ? ({ kind: "straight", number } as const)
      : ({ kind: "even", side: evenBet! } as const);
    const label = straight ? `号码 ${number}` : EVEN_NAME[evenBet!];
    settle(table.note, rouletteReturn(STAKE, bet, pocket), `${label}，开出 ${pocket}`);
    refillButton(table.actions);
  });
  return table.release;
}

export function mountSicbo(root: HTMLElement): () => void {
  const table = mountShell(root, "骰宝", "轮盘与骰子", "三颗骰子。大是 11 到 17，小是 4 到 10，围骰通吃大小。围骰 1 赔 30。押中一个点数，出现几次就按几倍派彩。");
  table.actions.innerHTML = `
    ${buttons([
      ["big", "大"],
      ["small", "小"],
      ["triple", "围骰"],
    ])}
    ${[1, 2, 3, 4, 5, 6].map((face) => `<button type="button" class="ghost" data-face="${face}">${face}</button>`).join("")}
  `;
  table.actions.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const kind = target.dataset.bet;
    const face = Number(target.dataset.face);
    if (!kind && !target.dataset.face) return;
    if (!playStake(table.note)) return;
    const dice = rollDice();
    table.stage.innerHTML = `<div class="dice">${dice.map((die) => `<span class="die">${die}</span>`).join("")}</div>`;
    const bet: SicboBet = target.dataset.face ? { kind: "face", face } : { kind: kind as "big" | "small" | "triple" };
    const label = bet.kind === "face" ? `点数 ${bet.face}` : bet.kind === "big" ? "大" : bet.kind === "small" ? "小" : "围骰";
    settle(table.note, sicboReturn(STAKE, bet, dice), `${label}，开出 ${dice.join(" ")}`);
    refillButton(table.actions);
  });
  return table.release;
}

export function mountFpc(root: HTMLElement): () => void {
  const table = mountShell(root, "鱼虾蟹", "轮盘与骰子", "三颗图案骰。押中一个图案，出现一次 1 赔 1，两次 1 赔 2，三次 1 赔 3。");
  table.actions.innerHTML = buttons(FPC_FACES.map((face) => [face, face]));
  table.actions.addEventListener("click", (event) => {
    const pick = (event.target as HTMLElement).dataset.bet as FpcFace | undefined;
    if (!pick || !playStake(table.note)) return;
    const dice = rollFpc();
    table.stage.innerHTML = `<div class="dice">${dice.map((face) => `<span class="die word">${face}</span>`).join("")}</div>`;
    settle(table.note, fpcReturn(STAKE, pick, dice), `${pick}，开出 ${dice.join(" ")}`);
    refillButton(table.actions);
  });
  return table.release;
}

export function mountHoldem(root: HTMLElement): () => void {
  const table = mountShell(root, "德州扑克", "纸牌", "你和庄家各下盲注。过牌免费进入下一条街，下注后再跟注或让庄家弃牌。牌力从高牌到同花顺。");
  let hand: Holdem | null = null;
  const render = () => {
    if (!hand) {
      table.stage.innerHTML = `<p class="wait">发牌后能看到自己的两张底牌。</p>`;
      table.actions.innerHTML = `<button type="button" class="primary" data-deal>发牌</button>`;
      return;
    }
    const done = hand.street === "done";
    table.stage.innerHTML = `
      <div class="hand-label"><span>庄家</span><span>底池 ${hand.pot}</span></div>
      <div class="cards">${done ? cardsHtml(hand.npc) : `<article class="card back"><span>庄</span></article><article class="card back"><span>庄</span></article>`}</div>
      <div class="cards board">${cardsHtml(hand.board)}</div>
      <div class="hand-label"><span>你</span></div>
      <div class="cards">${cardsHtml(hand.player)}</div>
    `;
    table.note.textContent = hand.message;
    table.actions.innerHTML = done
      ? `<button type="button" class="primary" data-deal>再来一手</button>`
      : buttons([
          ["fold", "弃牌"],
          ["check", "过牌"],
          ["bet", "下注"],
        ]);
  };
  table.actions.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.deal !== undefined) {
      if (!playStake(table.note)) return;
      hand = startHoldem(STAKE);
      render();
      return;
    }
    const action = target.dataset.bet;
    if (!hand || hand.street === "done" || !action) return;
    if (action === "fold") hand = holdemFold(hand);
    else if (action === "check") hand = holdemCheck(hand);
    else if (action === "bet") {
      if (!playStake(table.note)) return;
      hand = holdemBet(hand, STAKE);
    } else return;
    const done = hand.street === "done";
    if (done) {
      const returned = holdemReturn(hand);
      if (returned > 0) addChips(returned);
      const net = returned - hand.playerIn;
      hand = { ...hand, message: `${hand.message}${net > 0 ? `，赢得 ${net}` : net === 0 ? "，不输不赢" : `，输掉 ${-net}`}` };
    }
    render();
    if (done) refillButton(table.actions);
  });
  render();
  return table.release;
}

export function mountGold(root: HTMLElement): () => void {
  const table = mountShell(root, "炸金花", "纸牌", "豹子大于同花顺，然后是同花、顺子、对子、散牌。A23 是最小的顺子。");
  let deal = dealGold();
  let open = false;
  let live = false;
  const render = () => {
    table.stage.innerHTML = live
      ? `
      <div class="hand-label"><span>庄家</span></div>
      <div class="cards">${open ? cardsHtml(deal.npc) : `<article class="card back"><span>金</span></article>`.repeat(3)}</div>
      <div class="hand-label"><span>你</span></div>
      <div class="cards">${cardsHtml(deal.player)}</div>
    `
      : `<p class="wait">发牌后看自己的三张牌。</p>`;
    table.actions.innerHTML =
      !live || open
        ? `<button type="button" class="primary" data-next>发牌</button>`
        : buttons([
            ["fold", "弃牌"],
            ["open", "开牌"],
          ]);
  };
  const begin = () => {
    if (!playStake(table.note)) return;
    deal = dealGold();
    open = false;
    live = true;
    table.note.textContent = deal.message;
    render();
  };
  table.actions.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.dataset.next !== undefined) {
      begin();
      return;
    }
    const action = target.dataset.bet;
    if (!live || open || !action) return;
    open = true;
    if (action === "fold") {
      table.note.textContent = "你弃牌，输掉本注";
      render();
      refillButton(table.actions);
      return;
    }
    const result = goldOpen(deal);
    const returned = result.winner === "player" ? STAKE * 2 : result.winner === "push" ? STAKE : 0;
    settle(table.note, returned, result.message);
    render();
    refillButton(table.actions);
  });
  render();
  return table.release;
}

export function mountSlots(root: HTMLElement): () => void {
  const table = mountShell(root, "老虎机", "机台与竞猜", "三个一样：7 赔 40，BAR 赔 20，樱桃 12，铃铛 8，星星 5。两个 7 赔 2。拉下拉杆后，三轴从左到右停下。");
  let busy = false;
  let timers: number[] = [];
  const symbols = ["7", "BAR", "樱桃", "铃铛", "星星"];
  const paint = (faces: string[], spinning: boolean[]) => {
    table.stage.innerHTML = `
      <div class="slot-machine">
        <div class="reels">
          ${faces
            .map((face, index) => `<span class="${spinning[index] ? "is-spin" : ""}">${face}</span>`)
            .join("")}
        </div>
        <button type="button" class="lever${busy ? " is-pulled" : ""}" data-spin aria-label="拉杆">拉杆</button>
      </div>
    `;
  };
  paint(["7", "BAR", "樱桃"], [false, false, false]);
  root.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).dataset.spin === undefined || busy) return;
    if (!playStake(table.note)) {
      refillButton(table.actions);
      return;
    }
    busy = true;
    const reels = spinSlots();
    const faces = ["7", "BAR", "樱桃"];
    const spinning = [true, true, true];
    paint(faces, spinning);
    timers.forEach((timer) => window.clearInterval(timer));
    timers = faces.map((_, index) =>
      window.setInterval(() => {
        if (!spinning[index]) return;
        faces[index] = symbols[Math.floor(Math.random() * symbols.length)]!;
        paint(faces, spinning);
      }, 90),
    );
    reels.forEach((reel, index) => {
      window.setTimeout(() => {
        spinning[index] = false;
        faces[index] = reel;
        window.clearInterval(timers[index]);
        paint(faces, spinning);
        if (index === reels.length - 1) {
          busy = false;
          settle(table.note, slotsReturn(STAKE, reels), reels.join(" · "));
          refillButton(table.actions);
        }
      }, 700 + index * 650);
    });
  });
  return () => {
    timers.forEach((timer) => window.clearInterval(timer));
    table.release();
  };
}

export function mountLottery(root: HTMLElement): () => void {
  const table = mountShell(root, "彩票", "机台与竞猜", "选 4 个号码。主持人请示确认后，号码一个一个开出。中 2 个退回本金，中 3 个 1 赔 5，中 4 个 1 赔 20。");
  const picked = new Set<number>();
  let busy = false;
  let revealTimer = 0;
  const paint = () => {
    table.stage.innerHTML = `
      <div class="picks">
        ${Array.from({ length: LOTTERY_MAX }, (_, index) => index + 1)
          .map((number) => `<button type="button" class="pick${picked.has(number) ? " is-on" : ""}" data-num="${number}">${number}</button>`)
          .join("")}
      </div>
    `;
    table.actions.innerHTML = `<button type="button" class="primary" data-draw ${picked.size === LOTTERY_PICKS && !busy ? "" : "disabled"}>开奖</button>`;
  };
  const showBalls = (shown: Array<number | null>) => {
    table.stage.innerHTML = `
      <div class="draw-show">
        ${shown
          .map((number) => `<span class="draw-ball${number === null ? " is-wait" : ""}">${number ?? "·"}</span>`)
          .join("")}
      </div>
    `;
  };
  root.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (busy && target.dataset.confirm === undefined) return;
    const number = Number(target.dataset.num);
    if (target.dataset.num && !busy) {
      if (picked.has(number)) picked.delete(number);
      else if (picked.size < LOTTERY_PICKS) picked.add(number);
      paint();
      return;
    }
    if (target.dataset.draw !== undefined && !busy && picked.size === LOTTERY_PICKS) {
      if (!playStake(table.note)) {
        refillButton(table.actions);
        return;
      }
      busy = true;
      const reveal = drawLotteryReveal();
      const hits = lotteryHits([...picked], reveal);
      table.note.textContent = "";
      table.actions.innerHTML = "";
      table.stage.innerHTML = `
        <div class="host-card">
          <div class="host" aria-hidden="true"></div>
          <div>
            <p class="eyebrow">开奖仪式</p>
            <h2>美女请示</h2>
            <p>请确认本期开奖可以公布？</p>
            <button type="button" class="primary" data-confirm>确认</button>
          </div>
        </div>
      `;
      const confirm = table.stage.querySelector<HTMLButtonElement>("[data-confirm]")!;
      confirm.addEventListener("click", () => {
        const shown: Array<number | null> = [null, null, null, null];
        showBalls(shown);
        let step = 0;
        const drop = () => {
          shown[step] = reveal[step] ?? null;
          step += 1;
          showBalls(shown);
          if (step < reveal.length) {
            revealTimer = window.setTimeout(drop, 700);
            return;
          }
          busy = false;
          settle(table.note, lotteryReturn(STAKE, hits), `开出 ${reveal.join(" ")}，中了 ${hits} 个`);
          refillButton(table.actions);
          paint();
        };
        drop();
      });
    }
  });
  paint();
  return () => {
    window.clearTimeout(revealTimer);
    table.release();
  };
}

export function mountSports(root: HTMLElement): () => void {
  const table = mountShell(root, "体育投注", "机台与竞猜", `${ODDS_NOTE} 盘口日期 ${ODDS_AS_OF}。猜中后按该赔率派彩，猜错输掉本注。`);
  table.stage.innerHTML = MATCHES.map(
    (match) => `
      <article class="match">
        <p class="kickoff">${match.kickoff}</p>
        <strong>${match.home} 对 ${match.away}</strong>
        <div class="actions tight">
          <button type="button" class="ghost" data-match="${match.id}" data-side="home">主胜 ${match.odds.home.toFixed(2)}</button>
          <button type="button" class="ghost" data-match="${match.id}" data-side="draw">平 ${match.odds.draw.toFixed(2)}</button>
          <button type="button" class="ghost" data-match="${match.id}" data-side="away">客胜 ${match.odds.away.toFixed(2)}</button>
        </div>
      </article>
    `,
  ).join("");
  table.stage.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const id = target.dataset.match;
    const side = target.dataset.side as PickSide | undefined;
    if (!id || !side) return;
    const match = MATCHES.find((item) => item.id === id);
    if (!match || !playStake(table.note)) return;
    const played = playMatch(match);
    const label = (value: PickSide) => (value === "home" ? "主胜" : value === "away" ? "客胜" : "平局");
    settle(
      table.note,
      sportsReturn(STAKE, match, side, played.side),
      `${match.home} ${played.score} ${match.away}。你押${label(side)}，赛果${label(played.side)}`,
    );
    refillButton(table.actions);
  });
  return table.release;
}
