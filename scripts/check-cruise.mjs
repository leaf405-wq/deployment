import fs from "node:fs";
import path from "node:path";
import { analyze, tableFromCsv } from "../docs/cruise/lib.js";

const dir = path.resolve("docs/cruise/data");
const names = ["guest.csv", "sailing.csv", "booking.csv", "feedback.csv", "media_spend.csv"];
const tables = names.map((name) => tableFromCsv(name, fs.readFileSync(path.join(dir, name), "utf8")));
const result = analyze(tables);
const failures = [];
function check(name, ok, detail) {
  if (!ok) failures.push(`${name}: ${detail}`);
}

const edgeKey = result.schema.edges.map((edge) => `${edge.from}.${edge.column}->${edge.to}`).sort();
check("edges", edgeKey.includes("booking.guest_id->guest") && edgeKey.includes("booking.sailing_id->sailing") && edgeKey.includes("feedback.guest_id->guest") && edgeKey.includes("feedback.sailing_id->sailing"), edgeKey.join(", "));
check("feedback", result.feedback.ready && result.feedback.pos > 0 && result.feedback.neg > 0 && result.feedback.agreeRate > 0.7 && result.feedback.agreeRate < 0.97, JSON.stringify({ pos: result.feedback.pos, neg: result.feedback.neg, agree: result.feedback.agreeRate }));
check("pace", result.pace.future.length >= 3, `future ${result.pace.future.length}`);
const priced = result.pricing.regions.filter((region) => region.enough);
const inverse = priced.filter((region) => region.highOcc < region.lowOcc);
check("price", priced.length >= 2 && inverse.length >= Math.ceil(priced.length / 2), JSON.stringify(priced.map((region) => ({ region: region.region, low: region.lowOcc, high: region.highOcc, slope: region.slope }))));
const search = result.media.rows?.find((row) => row.channel === "搜索");
const outdoor = result.media.rows?.find((row) => row.channel === "户外");
check("media", result.media.ready && search && search.beta > 0 && outdoor && search.contribution > outdoor.contribution, JSON.stringify({ r2: result.media.r2, rows: result.media.rows }));
check("churn", result.churn.ready && result.churn.rate > 0.1 && result.churn.rate < 0.85 && result.churn.r > 0 && result.churn.r < 1, JSON.stringify({ rate: result.churn.rate, r: result.churn.r, eligible: result.churn.eligible }));
const segmentSum = result.segments.rows.reduce((sum, row) => sum + row.count, 0);
check("segments", result.segments.ready && segmentSum === result.segments.active, `${segmentSum} vs ${result.segments.active}`);
check("sales", result.sales.ready && result.sales.mape != null && result.sales.mape > 0 && result.sales.mape < 0.75 && result.sales.forecast.length === 8, JSON.stringify({ mape: result.sales.mape, level: result.sales.level }));
check("entity", result.entity.ready && result.entity.multi >= 10, JSON.stringify({ households: result.entity.households, multi: result.entity.multi, candidates: result.entity.candidateGroups }));
const finiteForecast = result.pace.future.filter((row) => row.forecastOcc != null);
check("forecast", finiteForecast.length >= 3, JSON.stringify(result.pace.future.map((row) => ({ id: row.sailing_id, occ: row.occ, hist: row.hist, forecast: row.forecastOcc }))));

console.log(JSON.stringify({
  cutoff: result.cutoff,
  rows: Object.fromEntries(tables.map((table) => [table.name, table.rows.length])),
  edges: edgeKey,
  feedback: { total: result.feedback.total, agree: result.feedback.agreeRate },
  churn: { rate: result.churn.rate, r: result.churn.r, eligible: result.churn.eligible },
  price: priced,
  media: { r2: result.media.r2, rows: result.media.rows },
  sales: { mape: result.sales.mape, level: result.sales.level },
  segments: result.segments.rows,
  entity: { multi: result.entity.multi, candidates: result.entity.candidateGroups },
  failures,
}, null, 2));
if (failures.length) process.exit(1);
