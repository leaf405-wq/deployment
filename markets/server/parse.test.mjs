import assert from "node:assert/strict";
import test from "node:test";
import {
  chooseDigits,
  parseSinaDocument,
  parseTencentDocument,
  parseYahooPayload,
  pointsFromMinute,
  prettyTime,
} from "./parse.mjs";

test("tencent index, simplified quote, and commodity future", () => {
  const text = [
    'v_sh000001="1~上证指数~000001~3635.07~3639.59~3630.07~434697901~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~0~~20261209161427~-4.52~-0.12~3644.24~3613.72~3635.07/434697901/685917037256";',
    'v_s_usNDX="200~纳斯达克100~.NDX~26691.38~237.20~0.90~1~2";',
    'v_hf_GC="3804.04,0.18,3803.10,3803.50,3812.60,3760.50,22:00:03,3797.10,3784.10,0,1,2,2026-12-09,纽约黄金";',
    'v_pv_none_match="1";',
  ].join("\n");
  const rows = parseTencentDocument(text);
  assert.equal(rows.length, 3);
  const sh = rows[0];
  assert.equal(sh.feedName, "上证指数");
  assert.equal(sh.price, 3635.07);
  assert.equal(sh.changePercent, -0.12);
  assert.equal(sh.high, 3644.24);
  assert.equal(sh.amount, 685917037256);
  assert.equal(sh.time, "12-09 16:14:27");
  const ndx = rows[1];
  assert.equal(ndx.price, 26691.38);
  assert.equal(ndx.change, 237.2);
  assert.equal(ndx.prev, 26691.38 - 237.2);
  const gold = rows[2];
  assert.equal(gold.feedName, "纽约黄金");
  assert.equal(gold.changePercent, 0.18);
  assert.ok(Math.abs(gold.change - (3804.04 - 3797.1)) < 1e-9);
});

test("sina commodity and index futures", () => {
  const text = [
    'var hq_str_nf_AU0="黄金连续,220404,813.000,814.300,811.260,0,813.360,813.420,813.380,0,810.580,1,9,166006,38755,沪,黄金,2026-12-09,1";',
    'var hq_str_nf_IF0="3978.800,3988.400,3960.000,3974.800,50768,201866554,122550,3974.800,0,4398.6,3599,0,0,3995.000,3998.8,130107,3976.2,1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,2026-12-09,15:00:00,0,1,0,0,0,0,0,0,0,0,3976.256,沪深300指数期货连续";',
    'var hq_str_nf_EMPTY="";',
    'var hq_str_b_DAX="德国DAX指数,25710.6406,-264.62,-1.02,9/26/2025,2025-09-26,2026-12-10,23:56:57,25913.4395,25975.2598,25952.2402,25663.3691,0";',
    'var hq_str_b_BFX="";',
    'var hq_str_hf_NQ="26417.590,,26426.000,26427.000,27058.000,26323.750,23:58:07,26884.250,27014.500,0,1,2,2026-12-10,纳斯达克指数期货,0";',
  ].join("");
  const rows = parseSinaDocument(text);
  assert.equal(rows.length, 4);
  assert.equal(rows[0].feedName, "黄金");
  assert.equal(rows[0].price, 813.38);
  assert.equal(rows[0].prev, 810.58);
  assert.ok(rows[0].changePercent > 0);
  assert.equal(rows[0].time, "12-09 22:04:04");
  assert.equal(rows[1].feedName, "沪深300指数期货");
  assert.equal(rows[1].price, 3974.8);
  assert.equal(rows[1].prev, 3995);
  assert.equal(rows[1].time, "12-09 15:00:00");
  const dax = rows.find((row) => row.code === "b_DAX");
  assert.equal(dax.price, 25710.6406);
  assert.equal(dax.changePercent, -1.02);
  assert.equal(dax.time, "12-10 23:56:57");
  const nq = rows.find((row) => row.code === "hf_NQ");
  assert.equal(nq.feedName, "纳斯达克指数期货");
  assert.equal(nq.price, 26417.59);
  assert.equal(nq.prev, 26884.25);
});

test("yahoo spark payload and minute rows", () => {
  const parsed = parseYahooPayload({
    "BTC-USD": {
      fulldayPrice: 49685.33,
      fulldayChange: 3000,
      fulldayChangePercent: 6.47,
      previousClose: 46685.33,
      close: [1, 2, null, 4],
    },
  });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.quotes.length, 1);
  assert.equal(parsed.quotes[0].symbol, "BTC-USD");
  assert.deepEqual(parsed.quotes[0].spark, [1, 2, 4]);
  assert.equal(parseYahooPayload({ spark: { error: { code: "Not Found" } } }).ok, false);

  const points = pointsFromMinute(
    { data: { sh000001: { data: { data: ["0930 3630.07 1 2", "0931 3633.47 3 4", "bad", "1500 3635.07 5 6"] } } } },
    "sh000001",
  );
  assert.deepEqual(points, [3630.07, 3633.47, 3635.07]);
});

test("digits and clock cleanup", () => {
  assert.equal(chooseDigits("fx", 6.6733), 4);
  assert.equal(chooseDigits("fx", 158.48), 2);
  assert.equal(chooseDigits("crypto", 0.04947), 5);
  assert.equal(chooseDigits("crypto", 49685), 2);
  assert.equal(chooseDigits("fut-cffex", 107.015), 3);
  assert.equal(chooseDigits("fut-shfe", 813.38), 2);
  assert.equal(chooseDigits("global-com", 3.61), 3);
  assert.equal(prettyTime("2026/12/09 18:31:35"), "12-09 18:31:35");
});
