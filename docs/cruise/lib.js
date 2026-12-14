export function parseCsv(text) {
  const src = String(text)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
  if (!src) return { columns: [], rows: [] };
  const grid = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      grid.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    grid.push(row);
  }
  const columns = (grid.shift() || []).map((name) => name.trim());
  const rows = grid
    .filter((item) => item.some((value) => value !== ""))
    .map((item) => {
      const record = {};
      columns.forEach((name, index) => {
        record[name] = item[index] ?? "";
      });
      return record;
    });
  return { columns, rows };
}

export function tableFromCsv(filename, text) {
  const parsed = parseCsv(text);
  const base = filename.split(/[/\\]/).pop().replace(/\.csv$/i, "").trim().toLowerCase();
  return { name: base || "table", columns: parsed.columns, rows: parsed.rows };
}

function uniqueColumn(table, column) {
  const seen = new Set();
  for (const row of table.rows) {
    const value = row[column];
    if (!value || seen.has(value)) return false;
    seen.add(value);
  }
  return seen.size > 0;
}

function choosePk(table) {
  const candidates = [`${table.name}_id`, "id", ...table.columns.filter((name) => name.endsWith("_id"))];
  for (const column of candidates) {
    if (table.columns.includes(column) && uniqueColumn(table, column)) return column;
  }
  return null;
}

export function inferSchema(tables) {
  const nodes = tables.map((table) => ({
    name: table.name,
    columns: table.columns,
    pk: choosePk(table),
    rowCount: table.rows.length,
  }));
  const edges = [];
  for (const node of nodes) {
    for (const column of node.columns) {
      if (!column.endsWith("_id") || column === node.pk) continue;
      const stem = column.slice(0, -3);
      const byPk = nodes.find((item) => item.pk === column && item.name !== node.name);
      const byName = nodes.find((item) => item.name === stem && item.name !== node.name);
      const target = byPk || byName;
      if (target) edges.push({ from: node.name, to: target.name, column });
    }
  }
  return { nodes, edges };
}

function xml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function erSvg(schema) {
  const nodes = schema.nodes;
  if (!nodes.length) return "";
  const cols = Math.min(3, nodes.length);
  const boxW = 228;
  const gapX = 48;
  const gapY = 36;
  const heights = nodes.map((node) => 40 + Math.max(node.columns.length, 1) * 16 + 12);
  const rowHeights = [];
  nodes.forEach((_, index) => {
    const row = Math.floor(index / cols);
    rowHeights[row] = Math.max(rowHeights[row] || 0, heights[index]);
  });
  const rowY = [];
  let cursor = 20;
  for (const height of rowHeights) {
    rowY.push(cursor);
    cursor += height + gapY;
  }
  const placed = nodes.map((node, index) => ({
    node,
    h: heights[index],
    x: 16 + (index % cols) * (boxW + gapX),
    y: rowY[Math.floor(index / cols)],
  }));
  const byName = Object.fromEntries(placed.map((item) => [item.node.name, item]));
  const width = 16 + cols * boxW + (cols - 1) * gapX + 16;
  const height = cursor + 8;
  const paths = schema.edges
    .map((edge) => {
      const from = byName[edge.from];
      const to = byName[edge.to];
      if (!from || !to) return "";
      if (from.x === to.x) {
        const upper = from.y < to.y ? from : to;
        const lower = from.y < to.y ? to : from;
        const x = upper.x + 12;
        return `<path d="M ${x} ${upper.y + upper.h} L ${x} ${lower.y}" fill="none" stroke="#8d9aa6" stroke-width="1.2"/>`;
      }
      const colIndex = Math.max(0, from.node.columns.indexOf(edge.column));
      const y1 = from.y + 36 + colIndex * 16;
      const y2 = to.y + 20;
      const left = from.x < to.x ? from : to;
      const right = from.x < to.x ? to : from;
      const gap = right.x - (left.x + boxW);
      if (gap < boxW) {
        const gutter = left.x + boxW + gap / 2;
        const startX = from.x < to.x ? left.x + boxW : right.x;
        const endX = from.x < to.x ? right.x : left.x + boxW;
        return `<path d="M ${startX} ${y1} L ${gutter} ${y1} L ${gutter} ${y2} L ${endX} ${y2}" fill="none" stroke="#8d9aa6" stroke-width="1.2"/>`;
      }
      return `<path d="M ${from.x} ${from.y + from.h / 2} L ${from.x - 8} ${from.y + from.h / 2} L ${from.x - 8} ${height - 14} L ${to.x - 8} ${height - 14} L ${to.x - 8} ${to.y + to.h / 2} L ${to.x} ${to.y + to.h / 2}" fill="none" stroke="#8d9aa6" stroke-width="1.2"/>`;
    })
    .join("");
  const rects = placed
    .map(({ node, x, y, h }) => {
      const fields = (node.columns.length ? node.columns : ["—"])
        .map((column, index) => {
          const kind = column === node.pk ? "pk" : column.endsWith("_id") ? "fk" : "";
          const deco = kind === "pk" ? ' text-decoration="underline"' : "";
          const mark = kind === "fk" ? "*" : "";
          return `<text x="${x + 10}" y="${y + 38 + index * 16}" fill="${kind === "pk" ? "#1a3348" : "#3d4a57"}" font-size="11"${deco}>${xml(column)}${mark}</text>`;
        })
        .join("");
      return `<g>
        <rect x="${x}" y="${y}" width="${boxW}" height="${h}" fill="#fbf9f4" stroke="#1a3348"/>
        <rect x="${x}" y="${y}" width="${boxW}" height="22" fill="#1a3348"/>
        <text x="${x + 10}" y="${y + 15}" fill="#fbf9f4" font-size="12">${xml(node.name)} · ${node.rowCount}</text>
        ${fields}
      </g>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img">${paths}${rects}</svg>`;
}

function findTable(tables, names) {
  const wanted = names.map((name) => name.toLowerCase());
  return (
    tables.find((table) => wanted.includes(table.name)) ||
    tables.find((table) => wanted.some((name) => table.name.includes(name))) ||
    null
  );
}

function findColumn(table, names) {
  if (!table) return null;
  return names.find((name) => table.columns.includes(name)) || null;
}

function isDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function diffDays(later, earlier) {
  return Math.round((new Date(`${later}T00:00:00Z`) - new Date(`${earlier}T00:00:00Z`)) / 86400000);
}

export function mondayOf(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  const day = date.getUTCDay();
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

function numberOf(value) {
  const n = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
}

function cancelled(status) {
  const text = String(status ?? "").trim().toLowerCase();
  return text === "已取消" || text === "cancelled" || text === "canceled" || text === "cancel";
}

export function cutoffOf(tables) {
  const columns = ["book_date", "survey_date", "week_start"];
  let max = "";
  for (const table of tables) {
    const present = columns.filter((name) => table.columns.includes(name));
    for (const row of table.rows) {
      for (const column of present) {
        if (isDate(row[column]) && row[column] > max) max = row[column];
      }
    }
  }
  if (max) return max;
  for (const table of tables) {
    if (!table.columns.includes("depart_date")) continue;
    for (const row of table.rows) {
      if (isDate(row.depart_date) && row.depart_date > max) max = row.depart_date;
    }
  }
  return max || null;
}

function solve(matrix, vector) {
  const n = matrix.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const divisor = rows[col][col];
    if (Math.abs(divisor) < 1e-10) return null;
    for (let colIndex = col; colIndex <= n; colIndex += 1) rows[col][colIndex] /= divisor;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = rows[row][col];
      for (let colIndex = col; colIndex <= n; colIndex += 1) rows[row][colIndex] -= factor * rows[col][colIndex];
    }
  }
  return rows.map((row) => row[n]);
}

export function ols(y, predictors) {
  const n = y.length;
  const width = predictors.length + 1;
  if (n < width + 2) return null;
  const xtx = Array.from({ length: width }, () => Array(width).fill(0));
  const xty = Array(width).fill(0);
  for (let i = 0; i < n; i += 1) {
    const x = [1, ...predictors.map((series) => series[i])];
    for (let a = 0; a < width; a += 1) {
      xty[a] += x[a] * y[i];
      for (let b = 0; b < width; b += 1) xtx[a][b] += x[a] * x[b];
    }
  }
  const beta = solve(xtx, xty);
  if (!beta) return null;
  const mean = y.reduce((sum, value) => sum + value, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    let fitted = beta[0];
    predictors.forEach((series, index) => {
      fitted += beta[index + 1] * series[i];
    });
    ssTot += (y[i] - mean) ** 2;
    ssRes += (y[i] - fitted) ** 2;
  }
  return { beta, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot };
}

function quantile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[index];
}

function median(values) {
  return quantile(values, 0.5);
}

const POS_ZH = ["干净", "整齐", "热情", "准时", "推荐", "安静", "清楚", "丰盛"];
const NEG_ZH = ["排队", "吵", "延误", "偏冷", "失望", "拥挤", "慢"];
const POS_EN = ["clean", "quiet", "neat", "hearty", "on time", "clear"];
const NEG_EN = ["cold", "noisy", "queue", "slow", "delayed", "crowded", "disappointed"];

function toneOf(text, positive, negative) {
  const source = String(text || "").toLowerCase();
  let pos = 0;
  let neg = 0;
  for (const word of positive) if (source.includes(word)) pos += 1;
  for (const word of negative) if (source.includes(word)) neg += 1;
  if (neg > pos) return "neg";
  if (pos > neg) return "pos";
  return "mid";
}

function npsTone(nps) {
  if (nps >= 9) return "pos";
  if (nps <= 6) return "neg";
  return "mid";
}

function missingResult(missing) {
  return { ready: false, missing };
}

function feedbackBlock(tables) {
  const feedback = findTable(tables, ["feedback", "survey", "review"]);
  const npsCol = findColumn(feedback, ["nps"]);
  const topicCol = findColumn(feedback, ["topic"]);
  const zhCol = findColumn(feedback, ["comment_zh", "comment"]);
  const enCol = findColumn(feedback, ["comment_en", "comment"]);
  if (!feedback || !npsCol || !topicCol || !zhCol) {
    return missingResult(["feedback.nps", "feedback.topic", "feedback.comment_zh"]);
  }
  const byTopic = new Map();
  let pos = 0;
  let neg = 0;
  let mid = 0;
  let agree = 0;
  const samples = [];
  for (const row of feedback.rows) {
    const nps = numberOf(row[npsCol]);
    if (!Number.isFinite(nps)) continue;
    const topic = row[topicCol] || "—";
    const lex = toneOf(row[zhCol], POS_ZH, NEG_ZH);
    const lexEn = toneOf(row[enCol || zhCol], POS_EN, NEG_EN);
    if (lex === "pos") pos += 1;
    else if (lex === "neg") neg += 1;
    else mid += 1;
    if (lex === npsTone(nps)) agree += 1;
    const bucket = byTopic.get(topic) || { topic, n: 0, pos: 0, neg: 0, mid: 0, nps: 0 };
    bucket.n += 1;
    bucket[lex] += 1;
    bucket.nps += nps;
    byTopic.set(topic, bucket);
    samples.push({
      nps,
      topic,
      sailing_id: row.sailing_id || "",
      comment_zh: row[zhCol] || "",
      comment_en: row[enCol || zhCol] || "",
      lex,
      lexEn,
    });
  }
  const total = pos + neg + mid;
  const topics = [...byTopic.values()]
    .map((item) => ({ ...item, nps: item.n ? item.nps / item.n : 0 }))
    .sort((a, b) => b.n - a.n);
  samples.sort((a, b) => a.nps - b.nps);
  return {
    ready: total > 0,
    missing: [],
    total,
    pos,
    neg,
    mid,
    agreeRate: total ? agree / total : 0,
    topics,
    low: samples.slice(0, 5),
    high: samples.slice(-5).reverse(),
    words: { POS_ZH, NEG_ZH, POS_EN, NEG_EN },
  };
}

function sailingMap(sailing, idCol) {
  const map = new Map();
  for (const row of sailing.rows) map.set(row[idCol], row);
  return map;
}

function paceBlock(tables) {
  const sailing = findTable(tables, ["sailing", "voyage"]);
  const booking = findTable(tables, ["booking", "reservation"]);
  const feedback = findTable(tables, ["feedback", "survey"]);
  const sid = findColumn(sailing, ["sailing_id", "voyage_id"]);
  const bid = findColumn(booking, ["sailing_id", "voyage_id"]);
  const depart = findColumn(sailing, ["depart_date"]);
  const capacity = findColumn(sailing, ["cabin_capacity", "capacity"]);
  const bookDate = findColumn(booking, ["book_date"]);
  const status = findColumn(booking, ["status"]);
  const nights = findColumn(sailing, ["nights"]);
  const fare = findColumn(booking, ["fare_cny", "fare"]);
  if (!sailing || !booking || !sid || !bid || !depart || !capacity || !bookDate) {
    return missingResult(["sailing.sailing_id", "sailing.depart_date", "sailing.cabin_capacity", "booking.sailing_id", "booking.book_date"]);
  }
  const cut = cutoffOf(tables);
  const ships = sailingMap(sailing, sid);
  const kept = booking.rows.filter((row) => !cancelled(status ? row[status] : ""));
  const bySailing = new Map();
  for (const row of kept) {
    const list = bySailing.get(row[bid]) || [];
    list.push(row);
    bySailing.set(row[bid], list);
  }
  const npsBySailing = new Map();
  const npsCol = findColumn(feedback, ["nps"]);
  const fsid = findColumn(feedback, ["sailing_id", "voyage_id"]);
  if (feedback && npsCol && fsid) {
    for (const row of feedback.rows) {
      const nps = numberOf(row[npsCol]);
      if (!Number.isFinite(nps)) continue;
      const item = npsBySailing.get(row[fsid]) || { sum: 0, n: 0 };
      item.sum += nps;
      item.n += 1;
      npsBySailing.set(row[fsid], item);
    }
  }
  const past = [];
  const future = [];
  for (const row of sailing.rows) {
    const id = row[sid];
    const when = row[depart];
    if (!isDate(when) || !cut) continue;
    const cap = numberOf(row[capacity]);
    const books = bySailing.get(id) || [];
    const item = {
      sailing_id: id,
      ship_name: row.ship_name || row.ship_code || "",
      destination: row.destination || "",
      region: row.region || "",
      depart_date: when,
      nights: nights ? numberOf(row[nights]) : NaN,
      capacity: cap,
      booked: books.length,
      occ: cap > 0 ? books.length / cap : NaN,
      fare: fare && books.length ? books.reduce((sum, book) => sum + (numberOf(book[fare]) || 0), 0) / books.length : NaN,
      nps: npsBySailing.get(id) ? npsBySailing.get(id).sum / npsBySailing.get(id).n : null,
      books,
    };
    if (when > cut) future.push(item);
    else past.push(item);
  }
  const buckets = [0, 15, 30, 45, 60, 90, 120, 150, 180];
  const pace = {};
  for (const bucket of buckets) {
    const ratios = [];
    for (const item of past) {
      if (!(item.capacity > 0)) continue;
      const limit = addDays(item.depart_date, -bucket);
      const count = item.books.filter((book) => isDate(book[bookDate]) && book[bookDate] <= limit).length;
      ratios.push(count / item.capacity);
    }
    pace[bucket] = ratios.length ? median(ratios) : null;
  }
  const forecast = future
    .map((item) => {
      const lead = diffDays(item.depart_date, cut);
      const bucket = buckets.reduce((best, value) => (Math.abs(value - lead) < Math.abs(best - lead) ? value : best));
      const hist = pace[bucket];
      const forecastOcc = hist && hist >= 0.08 && item.occ >= 0 ? Math.min(0.99, item.occ / hist) : null;
      return { ...item, books: undefined, lead, bucket, hist, forecastOcc };
    })
    .sort((a, b) => a.depart_date.localeCompare(b.depart_date));
  return { ready: true, missing: [], cutoff: cut, past: past.length, future: forecast, pace };
}

function guestTrips(tables) {
  const guest = findTable(tables, ["guest", "customer"]);
  const booking = findTable(tables, ["booking", "reservation"]);
  const sailing = findTable(tables, ["sailing", "voyage"]);
  const gid = findColumn(guest, ["guest_id", "customer_id"]);
  const bgid = findColumn(booking, ["guest_id", "customer_id"]);
  const sid = findColumn(sailing, ["sailing_id", "voyage_id"]);
  const bsid = findColumn(booking, ["sailing_id", "voyage_id"]);
  const depart = findColumn(sailing, ["depart_date"]);
  const fare = findColumn(booking, ["fare_cny", "fare"]);
  const onboard = findColumn(booking, ["onboard_cny", "onboard"]);
  const status = findColumn(booking, ["status"]);
  const household = findColumn(guest, ["household_id"]);
  const tier = findColumn(guest, ["loyalty_tier", "tier"]);
  const region = findColumn(guest, ["home_region", "region"]);
  const age = findColumn(guest, ["age_band"]);
  const year = findColumn(guest, ["first_cruise_year"]);
  const cabin = findColumn(booking, ["cabin_category", "cabin"]);
  const channel = findColumn(booking, ["channel"]);
  const promo = findColumn(booking, ["promo_code", "promo"]);
  if (!guest || !booking || !sailing || !gid || !bgid || !sid || !bsid || !depart) return null;
  const cut = cutoffOf(tables);
  const ships = sailingMap(sailing, sid);
  const people = new Map();
  for (const row of guest.rows) {
    people.set(row[gid], {
      guest_id: row[gid],
      household_id: household ? row[household] : "",
      tier: tier ? row[tier] : "",
      region: region ? row[region] : "",
      age: age ? row[age] : "",
      year: year ? row[year] : "",
      trips: [],
      spend: 0,
      cabins: [],
      channels: [],
      promos: [],
    });
  }
  for (const row of booking.rows) {
    if (cancelled(status ? row[status] : "")) continue;
    const person = people.get(row[bgid]);
    const sail = ships.get(row[bsid]);
    if (!person || !sail || !isDate(sail[depart])) continue;
    const amount = (fare ? numberOf(row[fare]) : 0) + (onboard ? numberOf(row[onboard]) : 0);
    person.spend += Number.isFinite(amount) ? amount : 0;
    person.trips.push(sail[depart]);
    if (cabin) person.cabins.push(row[cabin]);
    if (channel) person.channels.push(row[channel]);
    if (promo && row[promo]) person.promos.push(row[promo]);
  }
  return { people: [...people.values()], cut, household: Boolean(household) };
}

function churnBlock(tables) {
  const packed = guestTrips(tables);
  if (!packed || !packed.cut) return missingResult(["guest.guest_id", "booking.guest_id", "sailing.depart_date"]);
  const horizon = addDays(packed.cut, -300);
  const year = Number(packed.cut.slice(0, 4));
  let eligible = 0;
  let churned = 0;
  let base = 0;
  let returned = 0;
  const tierMap = new Map();
  const rows = [];
  for (const person of packed.people) {
    const sailed = person.trips.filter((date) => date <= packed.cut).sort();
    if (!sailed.length) continue;
    const first = sailed[0];
    const last = sailed[sailed.length - 1];
    const canJudge = first <= horizon;
    const lost = canJudge && last <= horizon;
    if (canJudge) {
      eligible += 1;
      if (lost) churned += 1;
      const tierRow = tierMap.get(person.tier || "—") || { tier: person.tier || "—", eligible: 0, churned: 0 };
      tierRow.eligible += 1;
      if (lost) tierRow.churned += 1;
      tierMap.set(tierRow.tier, tierRow);
    }
    const inBase = sailed.some((date) => date.startsWith(String(year - 1)));
    const inNext = person.trips.some((date) => date.startsWith(String(year)));
    if (inBase) {
      base += 1;
      if (inNext) returned += 1;
    }
    const trips = person.trips.length;
    const aov = trips ? person.spend / trips : 0;
    rows.push({ ...person, trips, first, last, lost, canJudge, aov, sailed: sailed.length });
  }
  const r = base ? returned / base : 0;
  const forwardFactor = r + r ** 2 + r ** 3;
  for (const row of rows) row.forward = row.aov * forwardFactor;
  for (const row of rows) row.total = row.spend + row.forward;
  const ranked = [...rows].sort((a, b) => b.total - a.total);
  return {
    ready: eligible > 0,
    missing: [],
    cutoff: packed.cut,
    horizon,
    eligible,
    churned,
    rate: eligible ? churned / eligible : 0,
    base,
    returned,
    r,
    tiers: [...tierMap.values()].sort((a, b) => b.eligible - a.eligible),
    top: ranked.slice(0, 8).map(publicGuest),
    medianTotal: median(rows.map((row) => row.total)),
  };
}

function publicGuest(row) {
  return {
    guest_id: row.guest_id,
    tier: row.tier,
    region: row.region,
    trips: row.trips,
    spend: row.spend,
    forward: row.forward,
    total: row.total,
    lost: row.lost,
  };
}

function segmentBlock(tables) {
  const packed = guestTrips(tables);
  if (!packed || !packed.cut) return missingResult(["guest.guest_id", "booking.guest_id", "sailing.depart_date"]);
  const active = packed.people.filter((person) => person.trips.length);
  const houseSize = new Map();
  for (const person of packed.people) {
    if (!person.household_id) continue;
    houseSize.set(person.household_id, (houseSize.get(person.household_id) || 0) + 1);
  }
  const p75 = quantile(active.map((person) => person.spend), 0.75);
  const silentLine = addDays(packed.cut, -365);
  const groups = new Map();
  for (const person of active) {
    const trips = person.trips.length;
    const last = [...person.trips].sort().at(-1);
    const promoGroup =
      trips === 1 &&
      person.channels.some((channel) => channel === "旅行社" || channel === "OTA" || /ota|agency/i.test(channel)) &&
      person.promos.length > 0;
    const family = (houseSize.get(person.household_id) || 0) >= 2 && trips >= 2;
    const high = trips >= 2 && person.spend >= p75;
    const silent = trips === 1 && last <= silentLine;
    const highCabin = trips === 1 && person.cabins.some((cabin) => cabin === "套房" || cabin === "阳台" || /suite|balcony/i.test(cabin));
    const id = promoGroup ? "promo_group" : family ? "family_repeat" : high ? "high_repeat" : silent ? "silent_first" : highCabin ? "high_cabin_first" : "regular";
    const bucket = groups.get(id) || { id, count: 0, spend: 0, trips: 0 };
    bucket.count += 1;
    bucket.spend += person.spend;
    bucket.trips += trips;
    groups.set(id, bucket);
  }
  const order = ["promo_group", "family_repeat", "high_repeat", "silent_first", "high_cabin_first", "regular"];
  return {
    ready: active.length > 0,
    missing: [],
    cutoff: packed.cut,
    p75,
    silentLine,
    active: active.length,
    rows: order.filter((id) => groups.has(id)).map((id) => groups.get(id)),
  };
}

function pricingBlock(tables) {
  const pace = paceBlock(tables);
  if (!pace.ready) return missingResult(pace.missing);
  const sailing = findTable(tables, ["sailing", "voyage"]);
  const nightsCol = findColumn(sailing, ["nights"]);
  const pastRows = [];
  const sailingTable = findTable(tables, ["sailing", "voyage"]);
  const sid = findColumn(sailingTable, ["sailing_id", "voyage_id"]);
  const byId = new Map(sailingTable.rows.map((row) => [row[sid], row]));
  const booking = findTable(tables, ["booking", "reservation"]);
  const bid = findColumn(booking, ["sailing_id", "voyage_id"]);
  const fare = findColumn(booking, ["fare_cny", "fare"]);
  const status = findColumn(booking, ["status"]);
  const depart = findColumn(sailingTable, ["depart_date"]);
  const cut = pace.cutoff;
  if (!fare) return missingResult(["booking.fare_cny"]);
  const kept = booking.rows.filter((row) => !cancelled(status ? row[status] : ""));
  const grouped = new Map();
  for (const row of kept) {
    const sail = byId.get(row[bid]);
    if (!sail || !isDate(sail[depart]) || sail[depart] > cut) continue;
    const list = grouped.get(row[bid]) || [];
    list.push(row);
    grouped.set(row[bid], list);
  }
  for (const [id, books] of grouped) {
    const sail = byId.get(id);
    const nights = nightsCol ? numberOf(sail[nightsCol]) : 1;
    const cap = numberOf(sail.cabin_capacity ?? sail.capacity);
    if (!(cap > 0) || !(nights > 0) || books.length < 8) continue;
    const avgFare = books.reduce((sum, row) => sum + numberOf(row[fare]), 0) / books.length;
    pastRows.push({
      sailing_id: id,
      region: sail.region || "—",
      destination: sail.destination || "",
      depart_date: sail[depart],
      nightly: avgFare / nights,
      occ: books.length / cap,
      booked: books.length,
      capacity: cap,
    });
  }
  const regions = [];
  for (const region of new Set(pastRows.map((row) => row.region))) {
    const rows = pastRows.filter((row) => row.region === region).sort((a, b) => a.nightly - b.nightly);
    if (rows.length < 6) {
      regions.push({ region, enough: false, n: rows.length });
      continue;
    }
    const mid = Math.floor(rows.length / 2);
    const low = rows.slice(0, mid);
    const high = rows.slice(mid);
    const mean = (list, key) => list.reduce((sum, row) => sum + row[key], 0) / list.length;
    const xs = rows.map((row) => Math.log(row.nightly));
    const ys = rows.map((row) => Math.log(Math.min(0.999, Math.max(0.01, row.occ))));
    const fit = ols(ys, [xs]);
    regions.push({
      region,
      enough: true,
      n: rows.length,
      lowFare: mean(low, "nightly"),
      highFare: mean(high, "nightly"),
      lowOcc: mean(low, "occ"),
      highOcc: mean(high, "occ"),
      slope: fit ? fit.beta[1] : null,
      r2: fit ? fit.r2 : null,
    });
  }
  return {
    ready: pastRows.length > 0,
    missing: [],
    cutoff: cut,
    regions,
    sailings: pastRows.sort((a, b) => a.nightly - b.nightly).slice(0, 12),
  };
}

function mediaBlock(tables) {
  const media = findTable(tables, ["media_spend", "media", "spend"]);
  const booking = findTable(tables, ["booking", "reservation"]);
  const weekCol = findColumn(media, ["week_start", "week"]);
  const channelCol = findColumn(media, ["channel"]);
  const spendCol = findColumn(media, ["spend_cny", "spend"]);
  const bookDate = findColumn(booking, ["book_date"]);
  const status = findColumn(booking, ["status"]);
  if (!media || !booking || !weekCol || !channelCol || !spendCol || !bookDate) {
    return missingResult(["media_spend.week_start", "media_spend.channel", "media_spend.spend_cny", "booking.book_date"]);
  }
  const bookingsByWeek = new Map();
  for (const row of booking.rows) {
    if (cancelled(status ? row[status] : "")) continue;
    if (!isDate(row[bookDate])) continue;
    const week = mondayOf(row[bookDate]);
    bookingsByWeek.set(week, (bookingsByWeek.get(week) || 0) + 1);
  }
  const spendByWeek = new Map();
  for (const row of media.rows) {
    if (!isDate(row[weekCol])) continue;
    const week = mondayOf(row[weekCol]);
    const channel = row[channelCol] || "—";
    const spend = numberOf(row[spendCol]);
    if (!Number.isFinite(spend)) continue;
    const item = spendByWeek.get(week) || new Map();
    item.set(channel, (item.get(channel) || 0) + spend);
    spendByWeek.set(week, item);
  }
  const channelSpend = new Map();
  for (const item of spendByWeek.values()) {
    for (const [channel, spend] of item) channelSpend.set(channel, (channelSpend.get(channel) || 0) + spend);
  }
  const channels = [...channelSpend.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map((item) => item[0]);
  const weeks = [...spendByWeek.keys()].sort();
  if (weeks.length < 12 || !channels.length) return { ready: false, missing: [], weeks: weeks.length };
  const y = weeks.map((week) => bookingsByWeek.get(week) || 0);
  const predictors = channels.map((channel) => weeks.map((week) => (spendByWeek.get(week).get(channel) || 0) / 10000));
  const fit = ols(y, predictors);
  if (!fit) return { ready: false, missing: [], weeks: weeks.length };
  const rows = channels.map((channel, index) => {
    const series = predictors[index];
    const mean = series.reduce((sum, value) => sum + value, 0) / series.length;
    return {
      channel,
      beta: fit.beta[index + 1],
      meanSpend: mean * 10000,
      contribution: fit.beta[index + 1] * mean,
    };
  });
  return { ready: true, missing: [], weeks: weeks.length, r2: fit.r2, intercept: fit.beta[0], rows };
}

function salesBlock(tables) {
  const booking = findTable(tables, ["booking", "reservation"]);
  const bookDate = findColumn(booking, ["book_date"]);
  const fare = findColumn(booking, ["fare_cny", "fare"]);
  const status = findColumn(booking, ["status"]);
  if (!booking || !bookDate || !fare) return missingResult(["booking.book_date", "booking.fare_cny"]);
  const cut = cutoffOf(tables);
  const matureCut = cut ? addDays(cut, -21) : null;
  const totals = new Map();
  for (const row of booking.rows) {
    if (cancelled(status ? row[status] : "")) continue;
    if (!isDate(row[bookDate])) continue;
    if (cut && row[bookDate] > cut) continue;
    const week = mondayOf(row[bookDate]);
    const amount = numberOf(row[fare]);
    if (!Number.isFinite(amount)) continue;
    totals.set(week, (totals.get(week) || 0) + amount);
  }
  const weeks = [...totals.keys()].sort();
  const mature = weeks.filter((week) => !matureCut || week <= matureCut);
  if (mature.length < 16) return { ready: false, missing: [], weeks: weeks.length };
  const errors = [];
  for (let index = 8; index < mature.length; index += 1) {
    const window = mature.slice(index - 8, index).map((week) => totals.get(week));
    const mean = window.reduce((sum, value) => sum + value, 0) / window.length;
    const actual = totals.get(mature[index]);
    if (actual > 0) errors.push(Math.abs(actual - mean) / actual);
  }
  const level = mature.slice(-8).reduce((sum, week) => sum + totals.get(week), 0) / 8;
  const history = weeks.slice(-16).map((week) => ({
    week,
    actual: totals.get(week),
    mature: !matureCut || week <= matureCut,
  }));
  const forecast = [];
  for (let step = 1; step <= 8; step += 1) {
    forecast.push({ week: addDays(weeks.at(-1), step * 7), amount: level });
  }
  return {
    ready: true,
    missing: [],
    cutoff: cut,
    matureCut,
    mape: errors.length ? errors.reduce((sum, value) => sum + value, 0) / errors.length : null,
    level,
    history,
    forecast,
  };
}

function entityBlock(tables) {
  const packed = guestTrips(tables);
  if (!packed) return missingResult(["guest.guest_id", "guest.household_id"]);
  if (!packed.household) return missingResult(["guest.household_id"]);
  const houses = new Map();
  for (const person of packed.people) {
    if (!person.household_id) continue;
    const item = houses.get(person.household_id) || {
      household_id: person.household_id,
      region: person.region,
      members: [],
      spend: 0,
      sailings: new Map(),
    };
    item.members.push(person.guest_id);
    item.spend += person.spend;
    houses.set(person.household_id, item);
  }
  const booking = findTable(tables, ["booking", "reservation"]);
  const guestCol = findColumn(booking, ["guest_id", "customer_id"]);
  const sailCol = findColumn(booking, ["sailing_id", "voyage_id"]);
  const status = findColumn(booking, ["status"]);
  const guestHouse = new Map(packed.people.map((person) => [person.guest_id, person.household_id]));
  if (booking && guestCol && sailCol) {
    for (const row of booking.rows) {
      if (cancelled(status ? row[status] : "")) continue;
      const houseId = guestHouse.get(row[guestCol]);
      const house = houses.get(houseId);
      if (!house || !row[sailCol]) continue;
      const set = house.sailings.get(row[sailCol]) || new Set();
      set.add(row[guestCol]);
      house.sailings.set(row[sailCol], set);
    }
  }
  const multi = [...houses.values()].filter((house) => house.members.length >= 2);
  const shown = multi
    .map((house) => ({
      household_id: house.household_id,
      region: house.region,
      members: house.members.length,
      ids: house.members.slice(0, 4),
      spend: house.spend,
      shared: [...house.sailings.values()].filter((set) => set.size >= 2).length,
    }))
    .sort((a, b) => b.members - a.members || b.spend - a.spend)
    .slice(0, 8);
  const trait = new Map();
  for (const person of packed.people) {
    if (!person.region || !person.age || !person.tier) continue;
    const key = [person.region, person.age, person.tier, person.year].join("|");
    const item = trait.get(key) || { key, households: new Set(), ids: [] };
    item.households.add(person.household_id);
    if (item.ids.length < 4) item.ids.push(person.guest_id);
    trait.set(key, item);
  }
  const candidates = [...trait.values()]
    .filter((item) => item.households.size >= 2)
    .slice(0, 8)
    .map((item) => {
      const [region, age, tier, year] = item.key.split("|");
      return { region, age, tier, year, households: item.households.size, ids: item.ids };
    });
  return {
    ready: true,
    missing: [],
    households: houses.size,
    multi: multi.length,
    shown,
    candidateGroups: [...trait.values()].filter((item) => item.households.size >= 2).length,
    candidates,
  };
}

export function analyze(tables) {
  return {
    cutoff: cutoffOf(tables),
    schema: inferSchema(tables),
    feedback: feedbackBlock(tables),
    pace: paceBlock(tables),
    churn: churnBlock(tables),
    segments: segmentBlock(tables),
    pricing: pricingBlock(tables),
    media: mediaBlock(tables),
    sales: salesBlock(tables),
    entity: entityBlock(tables),
  };
}

export const EXAMPLE_FILES = ["guest.csv", "sailing.csv", "booking.csv", "feedback.csv", "media_spend.csv"];

export const LABELS = {
  home_region: {
    华东: ["华东", "East China"],
    华北: ["华北", "North China"],
    华南: ["华南", "South China"],
    西南: ["西南", "Southwest"],
    海外: ["海外", "Overseas Chinese"],
  },
  region: {
    日本: ["日本", "Japan"],
    韩国: ["韩国", "Korea"],
    东南亚: ["东南亚", "Southeast Asia"],
    沿岸: ["沿岸", "Coastal"],
  },
  destination: {
    福冈: ["福冈", "Fukuoka"],
    釜山: ["釜山", "Busan"],
    冲绳: ["冲绳", "Okinawa"],
    舟山: ["舟山", "Zhoushan"],
    济州: ["济州", "Jeju"],
    下龙湾: ["下龙湾", "Ha Long"],
    长崎: ["长崎", "Nagasaki"],
    芽庄: ["芽庄", "Nha Trang"],
    厦门: ["厦门", "Xiamen"],
    上海: ["上海", "Shanghai"],
  },
  ship_name: {
    "爱达·魔都号": ["爱达·魔都号", "Adora Magic City"],
    "爱达·地中海号": ["爱达·地中海号", "Adora Mediterranea"],
  },
  cabin_category: {
    内舱: ["内舱", "Inside"],
    海景: ["海景", "Oceanview"],
    阳台: ["阳台", "Balcony"],
    套房: ["套房", "Suite"],
  },
  channel: {
    官网: ["官网", "Website"],
    小程序: ["小程序", "Mini program"],
    OTA: ["OTA", "OTA"],
    旅行社: ["旅行社", "Agency"],
    呼叫中心: ["呼叫中心", "Call center"],
    搜索: ["搜索", "Search"],
    信息流: ["信息流", "Feed"],
    社交: ["社交", "Social"],
    户外: ["户外", "Outdoor"],
    OTA坑位: ["OTA坑位", "OTA placement"],
    短信: ["短信", "SMS"],
  },
  topic: {
    客舱: ["客舱", "Cabin"],
    餐饮: ["餐饮", "Dining"],
    服务: ["服务", "Service"],
    岸上: ["岸上", "Shore"],
    登船: ["登船", "Boarding"],
  },
  loyalty_tier: {
    蓝卡: ["蓝卡", "Blue"],
    银卡: ["银卡", "Silver"],
    金卡: ["金卡", "Gold"],
    黑卡: ["黑卡", "Black"],
  },
  status: {
    已出行: ["已出行", "Sailed"],
    已确认: ["已确认", "Confirmed"],
    已取消: ["已取消", "Cancelled"],
  },
  segment: {
    promo_group: ["促销团客", "Promo group"],
    family_repeat: ["家庭重复", "Repeat family"],
    high_repeat: ["高消费重复", "High-spend repeat"],
    silent_first: ["沉默首航", "Silent first cruise"],
    high_cabin_first: ["高舱首航", "High-cabin first cruise"],
    regular: ["常规", "Regular"],
  },
};

export function label(kind, value, lang) {
  const pair = LABELS[kind]?.[value];
  if (!pair) return value || "—";
  return pair[lang === "en" ? 1 : 0];
}
