import assert from "node:assert/strict";
import test from "node:test";
import { pickHeadlines, safeUrl, scoreTitle } from "./news.mjs";

test("important market headlines outrank local noise", () => {
  const picked = pickHeadlines([
    {
      id: "1",
      title: "黄酒狂欢后分化！会稽山三连板抢位",
      source: "新浪财经",
      url: "https://finance.sina.com.cn/a",
      time: 200,
    },
    {
      id: "2",
      title: "开盘：三大股指小幅下挫，交易员为美联储加息做准备",
      source: "新浪财经",
      url: "https://finance.sina.com.cn/b",
      time: 100,
    },
    {
      id: "3",
      title: "美股今夜过两关：美联储会有多鹰？英伟达季报能否交卷？",
      source: "华尔街见闻",
      url: "https://wallstreetcn.com/articles/1",
      time: 90,
    },
    {
      id: "4",
      title: "美股今夜过两关：美联储会有多鹰？英伟达季报能否交卷？",
      source: "新浪财经",
      url: "javascript:alert(1)",
      time: 300,
    },
    {
      id: "5",
      title: "加拿大央行加息至2.75%，称油价下跌已经影响到短期通胀前景",
      source: "华尔街见闻",
      url: "https://wallstreetcn.com/articles/2",
      time: 80,
    },
  ]);
  assert.equal(picked[0].title.includes("英伟达"), true);
  assert.equal(picked.some((item) => item.title.includes("三连板")), false);
  assert.equal(picked.filter((item) => item.title.includes("英伟达")).length, 1);
  assert.equal(picked[0].url, "https://wallstreetcn.com/articles/1");
  assert.ok(picked.some((item) => item.title.includes("加拿大央行")));
  assert.ok(scoreTitle("英伟达季报") > scoreTitle("会稽山三连板"));
  assert.equal(safeUrl("javascript:alert(1)"), null);
});
