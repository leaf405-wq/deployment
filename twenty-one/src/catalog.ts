export interface GameInfo {
  id: string;
  name: string;
  blurb: string;
}

export interface Category {
  id: string;
  name: string;
  games: GameInfo[];
}

export const categories: Category[] = [
  {
    id: "cards",
    name: "纸牌",
    games: [
      { id: "baccarat", name: "百家乐", blurb: "闲、庄、和。最常见的一张台。" },
      { id: "dragon", name: "龙虎", blurb: "各发一张牌，点数大的赢。" },
      { id: "blackjack", name: "二十一点", blurb: "比谁更接近 21，超过即负。" },
      { id: "holdem", name: "德州扑克", blurb: "你和一位 NPC 打到河牌。" },
      { id: "goldflower", name: "炸金花", blurb: "另一张扑克桌，三张牌比大小。" },
          { id: "climb", name: "争上游", blurb: "你对两位 NPC，最先出完手牌的赢。" },
    ],
  },
  {
    id: "wheel",
    name: "轮盘与骰子",
    games: [
      { id: "roulette", name: "轮盘", blurb: "0 到 36。红黑、单双，或押一个号码。" },
      { id: "sicbo", name: "骰宝", blurb: "三颗骰子，押大、小、围骰或某个点数。" },
      { id: "fpc", name: "鱼虾蟹", blurb: "押鱼、虾、蟹、钱、葫芦、鸡。" },
    ],
  },
  {
    id: "floor",
    name: "机台与竞猜",
    games: [
{ id: "slots", name: "老虎机", blurb: "拉下拉杆，三轴从左到右停下。" },
          { id: "lottery", name: "彩票", blurb: "选 4 个号。请示确认后，一个一个开出。" },
          { id: "sports", name: "体育投注", blurb: "英超本周公开赔率，押主胜、平或客胜。" },
          { id: "race", name: "赛车", blurb: "冠军 +100，不是冠军 -100。" },
    ],
  },
];

export function findGame(id: string): GameInfo | undefined {
  for (const category of categories) {
    const game = category.games.find((item) => item.id === id);
    if (game) return game;
  }
  return undefined;
}
