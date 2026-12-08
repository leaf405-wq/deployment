import type { Card } from "./engine";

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

export function cardHtml(card: Card): string {
  const red = card.suit === "H" || card.suit === "D" ? " red" : "";
  const mark = SUIT_MARK[card.suit];
  return `
    <article class="card${red}" aria-label="${SUIT_NAME[card.suit]} ${card.rank}">
      <span class="corner">${card.rank}<br/>${mark}</span>
      <span class="pip">${mark}</span>
      <span class="corner flip">${card.rank}<br/>${mark}</span>
    </article>
  `;
}

export function cardsHtml(cards: Card[]): string {
  return cards.map((card) => cardHtml(card)).join("");
}
