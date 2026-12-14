import fs from "node:fs";
import path from "node:path";

const outDir = path.resolve("docs/cruise/data");
const ASOF = "2025-10-12";
const seed = 20251214;

function mulberry32(a) {
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(seed);

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diffDays(later, earlier) {
  return Math.round(
    (new Date(`${later}T00:00:00Z`) - new Date(`${earlier}T00:00:00Z`)) / 86400000,
  );
}

function mondayOf(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDay();
  const back = day === 0 ? 6 : day - 1;
  return addDays(iso, -back);
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function pick(list) {
  return list[Math.floor(rand() * list.length)];
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function writeCsv(name, headers, rows) {
  const lines = [headers.join(",")];
  for (const row of rows) lines.push(headers.map((h) => csvCell(row[h])).join(","));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, name), `${lines.join("\n")}\n`, "utf8");
}

const MEDIA = [
  { channel: "搜索", base: 260000, weight: 0.42, cpm: 38, ctr: 0.045 },
  { channel: "OTA坑位", base: 210000, weight: 0.22, cpm: 55, ctr: 0.018 },
  { channel: "信息流", base: 160000, weight: 0.14, cpm: 28, ctr: 0.012 },
  { channel: "社交", base: 110000, weight: 0.1, cpm: 22, ctr: 0.009 },
  { channel: "短信", base: 42000, weight: 0.07, cpm: 180, ctr: 0.06 },
  { channel: "户外", base: 80000, weight: 0.05, cpm: 12, ctr: 0.002 },
];

function seasonOf(iso) {
  const month = Number(iso.slice(5, 7));
  const day = Number(iso.slice(8, 10));
  if (month === 1 || month === 2) return 1.18;
  if (month === 7 || month === 8) return 1.28;
  if (month === 10 && day <= 7) return 1.16;
  if (month === 12) return 1.06;
  return 0.9;
}

const weeks = [];
for (let iso = "2024-01-01"; iso <= ASOF; iso = addDays(iso, 7)) {
  const spends = {};
  for (const item of MEDIA) {
    spends[item.channel] = Math.round(item.base * seasonOf(iso) * (0.78 + rand() * 0.44));
  }
  let index = 0;
  for (const item of MEDIA) index += item.weight * (spends[item.channel] / item.base);
  weeks.push({ week_start: iso, spends, index });
}
const indexMean = weeks.reduce((sum, week) => sum + week.index, 0) / weeks.length;
const mediaNorm = new Map(
  weeks.map((week) => [week.week_start, clamp(week.index / indexMean, 0.45, 1.7)]),
);

const ITINS = [
  { code: "JP-FUK", region: "日本", port: "上海", dest: "福冈", nights: 5, ship: "MAGIC" },
  { code: "KR-PUS", region: "韩国", port: "上海", dest: "釜山", nights: 4, ship: "MAGIC" },
  { code: "JP-OKA", region: "日本", port: "上海", dest: "冲绳", nights: 6, ship: "MED" },
  { code: "CN-ZOS", region: "沿岸", port: "上海", dest: "舟山", nights: 3, ship: "MAGIC" },
  { code: "KR-CJU", region: "韩国", port: "上海", dest: "济州", nights: 5, ship: "MAGIC" },
  { code: "SEA-HLB", region: "东南亚", port: "上海", dest: "下龙湾", nights: 7, ship: "MED" },
  { code: "JP-NGS", region: "日本", port: "上海", dest: "长崎", nights: 5, ship: "MAGIC" },
  { code: "SEA-NHA", region: "东南亚", port: "上海", dest: "芽庄", nights: 8, ship: "MED" },
  { code: "CN-XMN", region: "沿岸", port: "上海", dest: "厦门", nights: 4, ship: "MED" },
];

const SHIPS = {
  MAGIC: { ship_code: "MAGIC", ship_name: "爱达·魔都号", cabin_capacity: 168 },
  MED: { ship_code: "MED", ship_name: "爱达·地中海号", cabin_capacity: 196 },
};

const sailings = [];
let cursor = "2024-05-04";
let seq = 1;
while (cursor <= "2026-01-17") {
  const itin = ITINS[(seq - 1) % ITINS.length];
  const ship = SHIPS[itin.ship];
  const priceIndex = 0.86 + ((seq * 3) % 10) * 0.034;
  sailings.push({
    sailing_id: `S${String(seq).padStart(3, "0")}`,
    ...ship,
    itinerary_code: itin.code,
    region: itin.region,
    embark_port: itin.port,
    destination: itin.dest,
    depart_date: cursor,
    nights: itin.nights,
    priceIndex,
    quality: 0.32 + rand() * 0.68,
  });
  seq += 1;
  cursor = addDays(cursor, 16);
}

const HOME = ["华东", "华北", "华南", "西南", "海外"];
const HOME_P = [0.48, 0.66, 0.82, 0.94, 1];
const AGES = ["18-29", "30-39", "40-49", "50-59", "60+"];
const CABINS = [
  ["内舱", 0.34, 3180],
  ["海景", 0.62, 4620],
  ["阳台", 0.93, 7280],
  ["套房", 1, 13680],
];

function homeRegion() {
  const r = rand();
  return HOME[HOME_P.findIndex((cut) => r <= cut)];
}

function cabinOf() {
  const r = rand();
  return CABINS.find((item) => r <= item[1]);
}

function channelOf() {
  const r = rand();
  if (r < 0.3) return "官网";
  if (r < 0.5) return "小程序";
  if (r < 0.72) return "OTA";
  if (r < 0.9) return "旅行社";
  return "呼叫中心";
}

const guests = [];
const households = [];
const guestTrips = new Map();

function overlaps(guestId, depart, nights) {
  const trips = guestTrips.get(guestId) || [];
  const start = depart;
  const end = addDays(depart, nights);
  return trips.some((trip) => !(end <= trip.start || start >= trip.end));
}

function newGuest() {
  const region = homeRegion();
  let household = null;
  if (rand() < 0.34) {
    const candidates = households.filter((item) => item.home_region === region && item.size < 4);
    if (candidates.length) household = candidates[Math.floor(rand() * candidates.length)];
  }
  if (!household) {
    household = {
      household_id: `H${String(households.length + 1).padStart(5, "0")}`,
      home_region: region,
      size: 0,
    };
    households.push(household);
  }
  household.size += 1;
  const guest = {
    guest_id: `G${String(guests.length + 1).padStart(5, "0")}`,
    household_id: household.household_id,
    home_region: region,
    age_band: pick(AGES),
    loyalty_tier: "蓝卡",
    first_cruise_year: "",
    contact_status: rand() < 0.08 ? "已退订" : "可联系",
    trips: 0,
  };
  guests.push(guest);
  return guest;
}

function takeGuest(depart, nights) {
  if (guests.length && rand() < 0.42) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const guest = guests[Math.floor(rand() * guests.length)];
      if (!overlaps(guest.guest_id, depart, nights)) return guest;
    }
  }
  return newGuest();
}

function sampleBookDate(open, close) {
  let best = open;
  let bestScore = -1;
  const span = Math.max(1, diffDays(close, open));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const u = span === 0 ? 0 : Math.pow(rand(), 1 / 1.55);
    const date = addDays(open, Math.min(span, Math.round(u * span)));
    const weight = mediaNorm.get(mondayOf(date)) ?? 1;
    const score = weight * (0.25 + rand());
    if (score > bestScore) {
      bestScore = score;
      best = date;
    }
  }
  return best;
}

const LINES = {
  客舱: {
    pos: [
      ["客舱干净，床铺整齐，夜里安静。", "The cabin was clean and quiet, and the bed was neat."],
      ["房间干净，夜里安静。", "The room was clean and quiet at night."],
      ["床铺整齐，客舱干净。", "The bed was neat and the cabin was clean."],
    ],
    neg: [
      ["客舱偏冷，空调吵。", "The cabin was cold and the air conditioner was noisy."],
      ["夜里空调吵，房间偏冷。", "The air conditioner was noisy and the room was cold."],
      ["客舱偏冷。", "The cabin was cold."],
    ],
    mid: [
      ["客舱位于中部，有一张沙发。", "The cabin is midship and has a sofa."],
      ["客舱在甲板中部。", "The cabin is on the middle of the deck."],
      ["舱内有一张沙发。", "There is a sofa in the cabin."],
    ],
  },
  餐饮: {
    pos: [
      ["晚餐丰盛，服务员热情。", "Dinner was hearty and the staff were clear."],
      ["早餐丰盛。", "Breakfast was hearty."],
      ["服务员热情，晚餐丰盛。", "The staff were clear and dinner was hearty."],
    ],
    neg: [
      ["餐厅排队，出餐慢。", "The dining room had a queue and service was slow."],
      ["出餐慢。", "Service was slow."],
      ["晚餐要排队。", "Dinner had a queue."],
    ],
    mid: [
      ["晚餐有三道菜。", "Dinner had three courses."],
      ["餐厅在主甲板。", "The dining room is on the main deck."],
      ["早餐从七点开始。", "Breakfast starts at seven."],
    ],
  },
  服务: {
    pos: [
      ["乘务员清楚，处理准时。", "The crew were clear and the request was on time."],
      ["处理准时，说明清楚。", "The request was on time and the explanation was clear."],
      ["乘务员清楚。", "The crew were clear."],
    ],
    neg: [
      ["问询排队，回复慢，客人失望。", "The desk had a queue, the reply was slow, and the guest was disappointed."],
      ["回复慢，客人失望。", "The reply was slow and the guest was disappointed."],
      ["问询要排队。", "The desk had a queue."],
    ],
    mid: [
      ["乘务员在晚上巡舱。", "The crew walked the corridor in the evening."],
      ["服务台在五层。", "The desk is on deck five."],
      ["白天可以打电话到服务台。", "The desk answers the phone during the day."],
    ],
  },
  岸上: {
    pos: [
      ["岸上集合准时，讲解清楚。", "The shore meeting was on time and the guide was clear."],
      ["讲解清楚，集合准时。", "The guide was clear and the meeting was on time."],
      ["岸上集合准时。", "The shore meeting was on time."],
    ],
    neg: [
      ["岸上集合延误，现场拥挤。", "The shore meeting was delayed and the pier was crowded."],
      ["现场拥挤。", "The pier was crowded."],
      ["集合延误。", "The meeting was delayed."],
    ],
    mid: [
      ["岸上停留六个小时。", "The shore stay lasted six hours."],
      ["集合地点在码头。", "The meeting point is at the pier."],
      ["岸上行程在下午结束。", "The shore program ends in the afternoon."],
    ],
  },
  登船: {
    pos: [
      ["登船准时，指示清楚。", "Boarding was on time and the signs were clear."],
      ["指示清楚，登船准时。", "The signs were clear and boarding was on time."],
      ["登船准时。", "Boarding was on time."],
    ],
    neg: [
      ["登船排队，入口拥挤。", "Boarding had a queue and the hall was crowded."],
      ["入口拥挤。", "The hall was crowded."],
      ["登船要排队。", "Boarding had a queue."],
    ],
    mid: [
      ["登船从下午开始。", "Boarding started in the afternoon."],
      ["登船口在二层。", "The gangway is on deck two."],
      ["登船需要船票。", "Boarding requires the ticket."],
    ],
  },
};
const TOPICS = Object.keys(LINES);

const bookings = [];
const feedback = [];

for (const sailing of sailings) {
  const finalOcc = clamp(1.08 - 0.72 * (sailing.priceIndex - 0.86), 0.57, 0.96);
  const future = sailing.depart_date > ASOF;
  let progress = 1;
  if (future) {
    const lead = diffDays(sailing.depart_date, ASOF);
    const openLead = 180;
    const t = clamp((openLead - lead) / openLead, 0, 1);
    progress = Math.pow(t, 1.55);
  }
  const kept = Math.round(sailing.cabin_capacity * finalOcc * progress);
  const cancelled = Math.round(kept * 0.045);
  const open = addDays(sailing.depart_date, -180);
  const close = future ? ASOF : addDays(sailing.depart_date, -2);
  if (close < open) continue;

  for (let i = 0; i < kept + cancelled; i += 1) {
    const guest = takeGuest(sailing.depart_date, sailing.nights);
    const [cabin, , baseFare] = cabinOf();
    const channel = channelOf();
    const bookDate = sampleBookDate(open, close);
    const lead = diffDays(sailing.depart_date, bookDate);
    const status = i >= kept ? "已取消" : future ? "已确认" : "已出行";
    let promo = "";
    if (channel === "旅行社" && rand() < 0.78) promo = "GROUP";
    else if (lead > 120 && rand() < 0.42) promo = "EARLY";
    const partyRoll = rand();
    const party = partyRoll < 0.18 ? 1 : partyRoll < 0.7 ? 2 : partyRoll < 0.88 ? 3 : 4;
    const fare = Math.round((baseFare * sailing.priceIndex * (0.97 + rand() * 0.06)) / 10) * 10;
    const onboardBase = cabin === "套房" ? 1800 : cabin === "阳台" ? 980 : 620;
    const onboard = status === "已取消" ? 0 : Math.round((onboardBase * (0.45 + rand() * 0.9)) / 10) * 10;
    const booking = {
      booking_id: `B${String(bookings.length + 1).padStart(6, "0")}`,
      guest_id: guest.guest_id,
      sailing_id: sailing.sailing_id,
      cabin_category: cabin,
      book_date: bookDate,
      fare_cny: fare,
      onboard_cny: onboard,
      party_size: party,
      status,
      channel,
      promo_code: promo,
    };
    bookings.push(booking);
    if (status !== "已取消") {
      guest.trips += 1;
      const trips = guestTrips.get(guest.guest_id) || [];
      trips.push({ start: sailing.depart_date, end: addDays(sailing.depart_date, sailing.nights) });
      guestTrips.set(guest.guest_id, trips);
      if (!guest.first_cruise_year || sailing.depart_date.slice(0, 4) < guest.first_cruise_year) {
        guest.first_cruise_year = sailing.depart_date.slice(0, 4);
      }
    }
    if (status === "已出行" && rand() < 0.6) {
      let nps = Math.round(2.4 + sailing.quality * 7.4 - (sailing.priceIndex - 1) * 4 + (rand() - 0.5) * 1.6);
      nps = clamp(nps, 0, 10);
      const topic = pick(TOPICS);
      let tone = nps >= 9 ? "pos" : nps <= 6 ? "neg" : "mid";
      if (tone !== "mid" && rand() < 0.14) tone = tone === "pos" ? "neg" : "pos";
      const bank = LINES[topic][tone];
      const [commentZh, commentEn] = bank[feedback.length % bank.length];
      const survey = addDays(sailing.depart_date, sailing.nights + 1 + Math.floor(rand() * 4));
      if (survey <= ASOF) {
        feedback.push({
          feedback_id: `F${String(feedback.length + 1).padStart(6, "0")}`,
          guest_id: guest.guest_id,
          sailing_id: sailing.sailing_id,
          survey_date: survey,
          nps,
          topic,
          comment_zh: commentZh,
          comment_en: commentEn,
        });
      }
    }
  }
}

for (const guest of guests) {
  guest.loyalty_tier = guest.trips >= 5 ? "黑卡" : guest.trips >= 3 ? "金卡" : guest.trips === 2 ? "银卡" : "蓝卡";
  if (!guest.first_cruise_year) guest.first_cruise_year = "2024";
}

const mediaRows = [];
for (const week of weeks) {
  for (const item of MEDIA) {
    const spend = week.spends[item.channel];
    const impressions = Math.round((spend / item.cpm) * 1000);
    mediaRows.push({
      week_start: week.week_start,
      channel: item.channel,
      spend_cny: spend,
      impressions,
      clicks: Math.round(impressions * item.ctr * (0.85 + rand() * 0.3)),
    });
  }
}

writeCsv("guest.csv", ["guest_id", "household_id", "home_region", "age_band", "loyalty_tier", "first_cruise_year", "contact_status"], guests);
writeCsv(
  "sailing.csv",
  ["sailing_id", "ship_code", "ship_name", "itinerary_code", "region", "embark_port", "destination", "depart_date", "nights", "cabin_capacity"],
  sailings.map(({ priceIndex, quality, ...row }) => row),
);
writeCsv(
  "booking.csv",
  ["booking_id", "guest_id", "sailing_id", "cabin_category", "book_date", "fare_cny", "onboard_cny", "party_size", "status", "channel", "promo_code"],
  bookings,
);
writeCsv(
  "feedback.csv",
  ["feedback_id", "guest_id", "sailing_id", "survey_date", "nps", "topic", "comment_zh", "comment_en"],
  feedback,
);
writeCsv("media_spend.csv", ["week_start", "channel", "spend_cny", "impressions", "clicks"], mediaRows);

console.log(
  JSON.stringify(
    {
      guests: guests.length,
      households: households.length,
      sailings: sailings.length,
      bookings: bookings.length,
      feedback: feedback.length,
      media: mediaRows.length,
      future: sailings.filter((row) => row.depart_date > ASOF).length,
    },
    null,
    2,
  ),
);
