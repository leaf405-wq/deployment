export const groups = [
  {
    id: "cn",
    title: "A股配菜",
    sign: "灯",
    note: "主板、深市、创业板、科创和北证旁边的宽基指数。",
    refreshSec: 3,
    session: "cn",
  },
  {
    id: "hk",
    title: "港股",
    sign: "港",
    note: "恒生、恒生科技、国企和红筹。",
    refreshSec: 3,
    session: "hk",
  },
  {
    id: "us",
    title: "美股",
    sign: "美",
    note: "道琼斯、标普、纳斯达克、费城半导体、罗素和恐慌指数。",
    refreshSec: 3,
    session: "us",
  },
  {
    id: "asia",
    title: "亚太",
    sign: "亚",
    note: "日本、韩国、台湾、新加坡、澳洲、新西兰、印度和东南亚。",
    refreshSec: 10,
    session: "mixed",
  },
  {
    id: "europe",
    title: "欧洲",
    sign: "欧",
    note: "泛欧和各国主要指数。意大利若源站没有，这一格会空着。",
    refreshSec: 10,
    session: "eu",
  },
  {
    id: "americas",
    title: "美洲其他",
    sign: "洲",
    note: "加拿大、巴西、墨西哥。",
    refreshSec: 10,
    session: "mixed",
  },
  {
    id: "fx",
    title: "汇率",
    sign: "汇",
    note: "美元指数和主要兑换价。",
    refreshSec: 10,
    session: "fx",
  },
  {
    id: "crypto",
    title: "加密货币",
    sign: "币",
    note: "比特币打头，旁边是几只常看的币。",
    refreshSec: 10,
    session: "crypto",
  },
  {
    id: "global-com",
    title: "黄金、原油和外盘商品",
    nav: "外盘商品",
    sign: "金",
    note: "纽约和伦敦的金属、能源、农产品。",
    refreshSec: 3,
    session: "global",
  },
  {
    id: "global-idx",
    title: "外盘股指期货",
    sign: "指",
    note: "标普500、纳斯达克100、道琼斯和恒生的股指期货。",
    refreshSec: 3,
    session: "global",
  },
  {
    id: "fut-cffex",
    title: "中金所期货",
    sign: "金",
    note: "股指期货和国债期货，连续合约。",
    refreshSec: 3,
    session: "cnfut",
  },
  {
    id: "fut-shfe",
    title: "上期所期货",
    sign: "沪",
    note: "上期所连续合约。",
    refreshSec: 3,
    session: "cnfut",
  },
  {
    id: "fut-ine",
    title: "上期能源",
    sign: "能",
    note: "原油、低硫燃油、国际铜、20号胶和集运。",
    refreshSec: 3,
    session: "cnfut",
  },
  {
    id: "fut-dce",
    title: "大商所期货",
    sign: "连",
    note: "大连商品交易所连续合约。",
    refreshSec: 3,
    session: "cnfut",
  },
  {
    id: "fut-czce",
    title: "郑商所期货",
    sign: "郑",
    note: "郑州商品交易所连续合约。",
    refreshSec: 3,
    session: "cnfut",
  },
  {
    id: "fut-gfex",
    title: "广期所期货",
    sign: "广",
    note: "工业硅、碳酸锂、多晶硅、铂和钯。",
    refreshSec: 3,
    session: "cnfut",
  },
];

function item(partial) {
  return {
    featured: false,
    hideUntilPrice: false,
    minute: false,
    seal: "",
    flag: "",
    spark: "",
    ...partial,
  };
}

const cn = [
  ["sh000001", "上证指数", "000001.SH", "上交所", true, "🏮"],
  ["sz399001", "深证成指", "399001.SZ", "深交所", true, "🌊"],
  ["sz399006", "创业板指", "399006.SZ", "创业板", true, "🌱"],
  ["sh000688", "科创50", "000688.SH", "科创板", true, "🚀"],
  ["sh000698", "科创100", "000698.SH", "科创板", true, "🧪"],
  ["bj899050", "北证50", "899050.BJ", "北交所", true, "🏔️"],
  ["sh000300", "沪深300", "000300.SH", "沪深", false, ""],
  ["sh000016", "上证50", "000016.SH", "上交所", false, ""],
  ["sh000905", "中证500", "000905.SH", "中证", false, ""],
  ["sh000852", "中证1000", "000852.SH", "中证", false, ""],
  ["sh000510", "中证A500", "000510.SH", "中证", false, ""],
  ["sh000903", "中证A100", "000903.SH", "中证", false, ""],
  ["sh000010", "上证180", "000010.SH", "上交所", false, ""],
  ["sz399106", "深证综指", "399106.SZ", "深交所", false, ""],
  ["sz399102", "创业板综", "399102.SZ", "创业板", false, ""],
  ["sz399673", "创业板50", "399673.SZ", "创业板", false, ""],
  ["sh000680", "科创综指", "000680.SH", "科创板", false, ""],
  ["sz399303", "国证2000", "399303.SZ", "国证", false, ""],
].map(([code, name, symbol, venue, featured, seal]) =>
  item({
    id: `cn-${code}`,
    name,
    symbol,
    venue,
    group: "cn",
    primary: "tencent",
    code,
    featured,
    seal,
    minute: true,
  }),
);

const hk = [
  ["hkHSI", "恒生指数", "HSI", "^HSI", "🇭🇰"],
  ["hkHSTECH", "恒生科技", "HSTECH", "", "💻"],
  ["hkHSCEI", "国企指数", "HSCEI", "", "🏢"],
  ["hkHSCCI", "红筹指数", "HSCCI", "", "🧧"],
].map(([code, name, symbol, spark, seal]) =>
  item({
    id: `hk-${code}`,
    name,
    symbol,
    venue: "香港",
    group: "hk",
    primary: "tencent",
    code,
    spark,
    seal,
    minute: true,
    featured: code === "hkHSI",
  }),
);

const us = [
  item({
    id: "us-dji",
    name: "道琼斯",
    symbol: "DJI",
    venue: "纽约",
    group: "us",
    primary: "tencent",
    code: "usDJI",
    spark: "^DJI",
    seal: "🇺🇸",
  }),
  item({
    id: "us-spx",
    name: "标普500",
    symbol: "SPX",
    venue: "纽约",
    group: "us",
    primary: "tencent",
    code: "usINX",
    spark: "^GSPC",
    seal: "🇺🇸",
  }),
  item({
    id: "us-ixic",
    name: "纳斯达克",
    symbol: "IXIC",
    venue: "纳斯达克",
    group: "us",
    primary: "tencent",
    code: "usIXIC",
    spark: "^IXIC",
    seal: "🇺🇸",
  }),
  item({
    id: "us-ndx",
    name: "纳斯达克100",
    symbol: "NDX",
    venue: "纳斯达克",
    group: "us",
    primary: "tencent",
    code: "s_usNDX",
    spark: "^NDX",
    seal: "💯",
  }),
  item({
    id: "us-sox",
    name: "费城半导体指数",
    symbol: "^SOX",
    venue: "费城",
    group: "us",
    primary: "yahoo",
    code: "^SOX",
    seal: "💾",
  }),
  item({
    id: "us-rut",
    name: "罗素2000",
    symbol: "^RUT",
    venue: "纽约",
    group: "us",
    primary: "yahoo",
    code: "^RUT",
    seal: "🇺🇸",
  }),
  item({
    id: "us-vix",
    name: "恐慌指数",
    symbol: "^VIX",
    venue: "芝加哥",
    group: "us",
    primary: "yahoo",
    code: "^VIX",
    seal: "恐",
  }),
];

function yahoo(id, name, symbol, venue, group, seal, extra = {}) {
  return item({
    id,
    name,
    symbol,
    venue,
    group,
    primary: "yahoo",
    code: symbol,
    seal,
    ...extra,
  });
}

const asia = [
  yahoo("asia-n225", "日经225", "^N225", "东京", "asia", "🇯🇵"),
  yahoo("asia-ks11", "韩国KOSPI", "^KS11", "首尔", "asia", "🇰🇷"),
  yahoo("asia-kq11", "韩国KOSDAQ", "^KQ11", "首尔", "asia", "🇰🇷"),
  yahoo("asia-twii", "台湾加权", "^TWII", "台北", "asia", "🇹🇼"),
  yahoo("asia-sti", "海峡时报", "^STI", "新加坡", "asia", "🇸🇬"),
  yahoo("asia-axjo", "澳洲标普200", "^AXJO", "悉尼", "asia", "🇦🇺"),
  yahoo("asia-aord", "澳洲全普通", "^AORD", "悉尼", "asia", "🇦🇺"),
  yahoo("asia-nz50", "新西兰50", "^NZ50", "奥克兰", "asia", "🇳🇿"),
  yahoo("asia-sensex", "印度Sensex", "^BSESN", "孟买", "asia", "🇮🇳"),
  yahoo("asia-nifty", "印度Nifty", "^NSEI", "孟买", "asia", "🇮🇳"),
  yahoo("asia-jkse", "雅加达综合", "^JKSE", "雅加达", "asia", "🇮🇩"),
  yahoo("asia-klse", "富时马来西亚", "^KLSE", "吉隆坡", "asia", "🇲🇾"),
];

function sinaIndex(id, name, symbol, code, venue, seal) {
  return item({
    id,
    name,
    symbol,
    venue,
    group: "europe",
    primary: "sina",
    code,
    seal,
    hideUntilPrice: true,
  });
}

const europe = [
  sinaIndex("eu-stoxx", "欧洲斯托克50", "^STOXX50E", "b_SX5E", "泛欧", "🇪🇺"),
  sinaIndex("eu-dax", "德国DAX", "^GDAXI", "b_DAX", "法兰克福", "🇩🇪"),
  sinaIndex("eu-cac", "法国CAC40", "^FCHI", "b_CAC", "巴黎", "🇫🇷"),
  sinaIndex("eu-ftse", "英国富时100", "^FTSE", "b_UKX", "伦敦", "🇬🇧"),
  sinaIndex("eu-aex", "荷兰AEX", "^AEX", "b_AEX", "阿姆斯特丹", "🇳🇱"),
  sinaIndex("eu-smi", "瑞士SMI", "^SSMI", "b_SMI", "苏黎世", "🇨🇭"),
  sinaIndex("eu-ibex", "西班牙IBEX", "^IBEX", "b_IBEX", "马德里", "🇪🇸"),
  sinaIndex("eu-omx", "瑞典OMX30", "^OMXS30", "b_OMX", "斯德哥尔摩", "🇸🇪"),
  sinaIndex("eu-bfx", "比利时BEL20", "^BFX", "b_BFX", "布鲁塞尔", "🇧🇪"),
  sinaIndex("eu-atx", "奥地利ATX", "^ATX", "b_ATX", "维也纳", "🇦🇹"),
  sinaIndex("eu-mib", "意大利富时MIB", "FTSEMIB.MI", "b_MIB", "米兰", "🇮🇹"),
];

const americas = [
  yahoo("am-tsx", "加拿大TSX", "^GSPTSE", "多伦多", "americas", "🇨🇦"),
  yahoo("am-bvsp", "巴西IBOV", "^BVSP", "圣保罗", "americas", "🇧🇷"),
  yahoo("am-mxx", "墨西哥IPC", "^MXX", "墨西哥城", "americas", "🇲🇽"),
];

const fx = [
  yahoo("fx-dxy", "美元指数", "DX-Y.NYB", "洲际", "fx", "💵"),
  yahoo("fx-usdcny", "美元/人民币", "CNY=X", "在岸", "fx", "🇨🇳"),
  yahoo("fx-usdhkd", "美元/港币", "HKD=X", "香港", "fx", "🇭🇰"),
  yahoo("fx-usdjpy", "美元/日元", "JPY=X", "东京", "fx", "🇯🇵"),
  yahoo("fx-usdkrw", "美元/韩元", "KRW=X", "首尔", "fx", "🇰🇷"),
  yahoo("fx-usdtwd", "美元/新台币", "TWD=X", "台北", "fx", "🇹🇼"),
  yahoo("fx-usdsgd", "美元/新加坡元", "SGD=X", "新加坡", "fx", "🇸🇬"),
  yahoo("fx-eurusd", "欧元/美元", "EURUSD=X", "欧洲", "fx", "🇪🇺"),
  yahoo("fx-gbpusd", "英镑/美元", "GBPUSD=X", "伦敦", "fx", "🇬🇧"),
  yahoo("fx-audusd", "澳元/美元", "AUDUSD=X", "悉尼", "fx", "🇦🇺"),
];

function okxCoin(id, name, symbol, seal, extra = {}) {
  return item({
    id,
    name,
    symbol,
    venue: "美元",
    group: "crypto",
    primary: "okx",
    code: `${symbol}-USDT`,
    seal,
    hideUntilPrice: true,
    ...extra,
  });
}

const crypto = [
  okxCoin("crypto-btc", "比特币", "BTC", "₿", { featured: true }),
  okxCoin("crypto-eth", "以太坊", "ETH", "◆"),
  okxCoin("crypto-sol", "Solana", "SOL", "◎"),
  okxCoin("crypto-bnb", "BNB", "BNB", "🔶"),
  okxCoin("crypto-xrp", "XRP", "XRP", "✕"),
  okxCoin("crypto-doge", "狗狗币", "DOGE", "🐶"),
];

const globalCom = [
  ["hf_GC", "纽约黄金", "COMEX金"],
  ["hf_SI", "纽约白银", "COMEX银"],
  ["hf_XAU", "伦敦金", "现货黄金"],
  ["hf_XAG", "伦敦银", "现货白银"],
  ["hf_CL", "纽约原油", "WTI"],
  ["hf_OIL", "布伦特原油", "布伦特"],
  ["hf_NG", "美国天然气", "NYMEX"],
  ["hf_HG", "美铜", "COMEX"],
  ["hf_CAD", "伦铜", "LME"],
  ["hf_AHD", "伦铝", "LME"],
  ["hf_NID", "伦镍", "LME"],
  ["hf_PBD", "伦铅", "LME"],
  ["hf_SND", "伦锡", "LME"],
  ["hf_ZSD", "伦锌", "LME"],
  ["hf_C", "美国玉米", "CBOT"],
  ["hf_S", "美国大豆", "CBOT"],
  ["hf_W", "美国小麦", "CBOT"],
  ["hf_BO", "美黄豆油", "CBOT"],
  ["hf_SM", "美黄豆粉", "CBOT"],
  ["hf_LHC", "美瘦猪肉", "CME"],
].map(([code, name, venue]) =>
  item({
    id: `g-${code}`,
    name,
    symbol: code.replace("hf_", ""),
    venue,
    group: "global-com",
    primary: "tencent",
    code,
    hideUntilPrice: true,
  }),
);

const globalIdx = [
  ["hf_ES", "标普500期货", "CME", "tencent"],
  ["hf_NQ", "纳斯达克100期货", "CME", "sina"],
  ["hf_YM", "道琼斯期货", "CME", "sina"],
  ["hf_HSI", "恒生指数期货", "香港", "tencent"],
].map(([code, name, venue, primary]) =>
  item({
    id: `g-${code}`,
    name,
    symbol: code.replace("hf_", ""),
    venue,
    group: "global-idx",
    primary,
    code,
    hideUntilPrice: true,
  }),
);

function futures(group, rows) {
  return rows.map(([code, name]) =>
    item({
      id: `${group}-${code}`,
      name,
      symbol: code,
      venue: groups.find((g) => g.id === group)?.title.replace("期货", "").replace("期货", "") || "",
      group,
      primary: "sina",
      code: `nf_${code}`,
      hideUntilPrice: true,
    }),
  );
}

const futCffex = futures("fut-cffex", [
  ["IF0", "沪深300期货"],
  ["IH0", "上证50期货"],
  ["IC0", "中证500期货"],
  ["IM0", "中证1000期货"],
  ["T0", "10年国债期货"],
  ["TF0", "5年国债期货"],
  ["TS0", "2年国债期货"],
  ["TL0", "30年国债期货"],
]);

const futShfe = futures("fut-shfe", [
  ["AU0", "沪金"],
  ["AG0", "沪银"],
  ["CU0", "沪铜"],
  ["AL0", "沪铝"],
  ["ZN0", "沪锌"],
  ["PB0", "沪铅"],
  ["NI0", "沪镍"],
  ["SN0", "沪锡"],
  ["RB0", "螺纹钢"],
  ["HC0", "热卷"],
  ["SS0", "不锈钢"],
  ["BU0", "沥青"],
  ["RU0", "橡胶"],
  ["FU0", "燃料油"],
  ["SP0", "纸浆"],
  ["AO0", "氧化铝"],
  ["BR0", "丁二烯橡胶"],
  ["WR0", "线材"],
]);

const futIne = futures("fut-ine", [
  ["SC0", "上海原油"],
  ["NR0", "20号胶"],
  ["LU0", "低硫燃油"],
  ["BC0", "国际铜"],
  ["EC0", "集运欧线"],
]);

const futDce = futures("fut-dce", [
  ["A0", "豆一"],
  ["B0", "豆二"],
  ["M0", "豆粕"],
  ["Y0", "豆油"],
  ["P0", "棕榈油"],
  ["C0", "玉米"],
  ["CS0", "淀粉"],
  ["JD0", "鸡蛋"],
  ["LH0", "生猪"],
  ["RR0", "粳米"],
  ["I0", "铁矿石"],
  ["J0", "焦炭"],
  ["JM0", "焦煤"],
  ["L0", "塑料"],
  ["V0", "PVC"],
  ["PP0", "聚丙烯"],
  ["EG0", "乙二醇"],
  ["EB0", "苯乙烯"],
  ["PG0", "液化气"],
  ["LG0", "原木"],
  ["FB0", "纤维板"],
  ["BB0", "胶合板"],
]);

const futCzce = futures("fut-czce", [
  ["CF0", "棉花"],
  ["SR0", "白糖"],
  ["TA0", "PTA"],
  ["MA0", "甲醇"],
  ["OI0", "菜油"],
  ["RM0", "菜粕"],
  ["FG0", "玻璃"],
  ["SA0", "纯碱"],
  ["UR0", "尿素"],
  ["SF0", "硅铁"],
  ["SM0", "锰硅"],
  ["AP0", "苹果"],
  ["CJ0", "红枣"],
  ["PK0", "花生"],
  ["PF0", "短纤"],
  ["PX0", "对二甲苯"],
  ["SH0", "烧碱"],
  ["PR0", "瓶片"],
  ["CY0", "棉纱"],
  ["RS0", "菜籽"],
]);

const futGfex = futures("fut-gfex", [
  ["SI0", "工业硅"],
  ["LC0", "碳酸锂"],
  ["PS0", "多晶硅"],
  ["PT0", "铂"],
  ["PD0", "钯"],
]);

export const catalog = [
  ...cn,
  ...hk,
  ...us,
  ...asia,
  ...europe,
  ...americas,
  ...fx,
  ...crypto,
  ...globalCom,
  ...globalIdx,
  ...futCffex,
  ...futShfe,
  ...futIne,
  ...futDce,
  ...futCzce,
  ...futGfex,
];

export const groupById = new Map(groups.map((group) => [group.id, group]));
export const catalogById = new Map(catalog.map((entry) => [entry.id, entry]));
export const catalogByCode = new Map(catalog.map((entry) => [entry.code, entry]));
