import fs from "node:fs";
import path from "node:path";

const boxes = [
  { id: "household", x: 36, y: 104, zh: "家庭", en: "Household", fields: [["household_id", "pk"], ["home_region", ""]] },
  { id: "guest", x: 36, y: 220, zh: "客人", en: "Guest", fields: [["guest_id", "pk"], ["household_id", "fk"], ["loyalty_tier", ""], ["home_region", ""]] },
  { id: "feedback", x: 36, y: 390, zh: "反馈", en: "Feedback", fields: [["feedback_id", "pk"], ["guest_id", "fk"], ["sailing_id", "fk"], ["nps", ""], ["topic", ""]] },
  { id: "ship", x: 292, y: 104, zh: "船舶", en: "Ship", fields: [["ship_code", "pk"], ["ship_name", ""]] },
  { id: "itinerary", x: 292, y: 220, zh: "航线", en: "Itinerary", fields: [["itinerary_code", "pk"], ["region", ""], ["destination", ""], ["nights", ""]] },
  { id: "sailing", x: 292, y: 390, zh: "航次", en: "Sailing", fields: [["sailing_id", "pk"], ["ship_code", "fk"], ["itinerary_code", "fk"], ["depart_date", ""], ["cabin_capacity", ""]] },
  { id: "cabin", x: 548, y: 104, zh: "舱型", en: "Cabin", fields: [["cabin_category", "pk"], ["fare_band", ""]] },
  { id: "channel", x: 548, y: 220, zh: "渠道", en: "Channel", fields: [["channel", "pk"]] },
  { id: "booking", x: 548, y: 352, zh: "预订", en: "Booking", fields: [["booking_id", "pk"], ["guest_id", "fk"], ["sailing_id", "fk"], ["cabin_category", "fk"], ["channel", "fk"], ["fare_cny", ""], ["status", ""]] },
  { id: "date", x: 804, y: 104, zh: "日期", en: "Date", fields: [["date_id", "pk"], ["week_start", ""]] },
  { id: "price", x: 804, y: 220, zh: "价格日历", en: "Price day", fields: [["sailing_id", "fk"], ["cabin_category", "fk"], ["date_id", "fk"], ["fare_cny", ""]] },
  { id: "inventory", x: 804, y: 390, zh: "舱位库存", en: "Inventory", fields: [["sailing_id", "fk"], ["cabin_category", "fk"], ["capacity", ""], ["booked", ""]] },
  { id: "campaign", x: 292, y: 568, zh: "活动", en: "Campaign", fields: [["campaign_id", "pk"], ["channel", "fk"]] },
  { id: "media", x: 548, y: 568, zh: "媒介花费", en: "Media spend", fields: [["week_start", "fk"], ["channel", "fk"], ["campaign_id", "fk"], ["spend_cny", ""]] },
  { id: "onboard", x: 804, y: 568, zh: "船上消费", en: "Onboard", fields: [["onboard_id", "pk"], ["booking_id", "fk"], ["amount_cny", ""]] },
];

const links = [
  ["household", "guest"],
  ["guest", "feedback"],
  ["ship", "sailing"],
  ["itinerary", "sailing"],
  ["guest", "booking"],
  ["sailing", "booking"],
  ["cabin", "booking"],
  ["channel", "booking"],
  ["sailing", "feedback"],
  ["booking", "onboard"],
  ["date", "price"],
  ["date", "media"],
  ["channel", "media"],
  ["campaign", "media"],
  ["sailing", "price"],
  ["sailing", "inventory"],
  ["booking", "price"],
];

const copy = {
  zh: {
    title: "爱达邮轮 · 商业数仓理想模型",
    sub: ["A4 横版。示例五表是子集：客人、航次、预订、反馈、媒介花费。价格日历、舱位库存、船上消费、活动、家庭在理想模型中单列。"],
    pk: "下划线为主键",
    fk: "星号为外键",
    file: "er_diagram_a4.svg",
  },
  en: {
    title: "Adora cruise · target commercial model",
    sub: [
      "A4 landscape. The five example tables are a subset: guest, sailing, booking, feedback, and media spend.",
      "Price day, inventory, onboard spend, campaign, and household are separate in the target model.",
    ],
    pk: "Underline marks the primary key",
    fk: "A star marks a foreign key",
    file: "er_diagram_a4_en.svg",
  },
};

function boxHeight(box) {
  return 34 + box.fields.length * 16 + 10;
}

function documentFor(lang) {
  const text = copy[lang];
  const byId = Object.fromEntries(boxes.map((box) => [box.id, box]));
  const columns = [...new Set(boxes.map((box) => box.x))].sort((a, b) => a - b);
  const boxW = 236;
  const gutterX = (index) => {
    const left = columns[index];
    const right = columns[index + 1];
    if (right == null) return left + boxW + 28;
    return left + boxW + (right - left - boxW) / 2;
  };
  let lane = 0;
  const lines = links
    .map(([fromId, toId]) => {
      const a = byId[fromId];
      const b = byId[toId];
      const upper = a.y <= b.y ? a : b;
      const lower = a.y <= b.y ? b : a;
      const gap = lower.y - (upper.y + boxHeight(upper));
      if (a.x === b.x && gap > 6 && gap < 100) {
        const x = upper.x + 18;
        return `<path d="M ${x} ${upper.y + boxHeight(upper)} L ${x} ${lower.y}" fill="none" stroke="#7eb6d9" stroke-width="1.1"/>`;
      }
      const left = a.x <= b.x ? a : b;
      const right = a.x <= b.x ? b : a;
      const leftCol = columns.indexOf(left.x);
      const rightCol = columns.indexOf(right.x);
      const x1 = left.x + boxW;
      const y1 = left.y + boxHeight(left) / 2;
      const x2 = right.x;
      const y2 = right.y + boxHeight(right) / 2;
      const startGutter = gutterX(leftCol);
      const endGutter = gutterX(rightCol - 1);
      if (leftCol + 1 === rightCol) {
        return `<path d="M ${x1} ${y1} L ${startGutter} ${y1} L ${startGutter} ${y2} L ${x2} ${y2}" fill="none" stroke="#7eb6d9" stroke-width="1.1"/>`;
      }
      const y = 688 + lane * 5;
      lane += 1;
      return `<path d="M ${x1} ${y1} L ${startGutter} ${y1} L ${startGutter} ${y} L ${endGutter} ${y} L ${endGutter} ${y2} L ${x2} ${y2}" fill="none" stroke="#7eb6d9" stroke-width="1.1"/>`;
    })
    .join("");
  const rects = boxes
    .map((box) => {
      const h = boxHeight(box);
      const title = lang === "zh" ? box.zh : box.en;
      const fields = box.fields
        .map(([name, kind], index) => {
          const y = box.y + 40 + index * 16;
          const deco = kind === "pk" ? ' text-decoration="underline"' : "";
          const suffix = kind === "fk" ? "*" : "";
          const fill = kind === "pk" ? "#081f4c" : "#304659";
          return `<text x="${box.x + 12}" y="${y}" fill="${fill}" font-size="11"${deco}>${name}${suffix}</text>`;
        })
        .join("");
      return `<g>
        <rect x="${box.x}" y="${box.y}" width="236" height="${h}" fill="#ffffff" stroke="#46b1ff" stroke-width="1.25"/>
        <rect x="${box.x}" y="${box.y}" width="236" height="24" fill="#46b1ff"/>
        <text x="${box.x + 12}" y="${box.y + 16}" fill="#ffffff" font-size="12">${title}</text>
        ${fields}
      </g>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1122" height="794" viewBox="0 0 1122 794" role="img">
  <rect width="1122" height="794" fill="#eef7ff"/>
  <rect x="18" y="18" width="1086" height="758" fill="none" stroke="#46b1ff" stroke-width="1.5"/>
  <text x="36" y="48" fill="#081f4c" font-size="20" font-family="PingFang SC, Microsoft YaHei, Segoe UI, sans-serif">${text.title}</text>
  ${text.sub.map((line, index) => `<text x="36" y="${68 + index * 16}" fill="#8f9db3" font-size="11" font-family="Segoe UI, PingFang SC, sans-serif">${line}</text>`).join("")}
  <g font-family="Segoe UI, PingFang SC, sans-serif">
    ${lines}
    ${rects}
  </g>
  <text x="36" y="758" fill="#8f9db3" font-size="11" font-family="Segoe UI, PingFang SC, sans-serif">${text.pk} · ${text.fk}</text>
</svg>
`;
}

const dir = path.resolve("docs/cruise");
fs.mkdirSync(dir, { recursive: true });
for (const lang of ["zh", "en"]) {
  const text = copy[lang];
  fs.writeFileSync(path.join(dir, text.file), documentFor(lang), "utf8");
}
console.log("wrote er diagrams");
