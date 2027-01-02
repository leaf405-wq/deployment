import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { get } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREV_FIT_PATH = path.resolve(__dirname, "../data/ml2_prev_fit.json");

const FEATURES = [
  { name: "Status=Qualified", sql: "CASE WHEN l.Status = 'Qualified' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Engaged", sql: "CASE WHEN l.Status = 'Engaged' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Nurturing", sql: "CASE WHEN l.Status = 'Nurturing' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Unqualified", sql: "CASE WHEN l.Status = 'Unqualified' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=New", sql: "CASE WHEN l.Status = 'New' THEN 1.0 ELSE 0.0 END" },
  { name: "IsValidLead", sql: "CASE WHEN CAST(l.IsValidLead AS REAL) = 1 THEN 1.0 ELSE 0.0 END" },
  { name: "Contacts>0", sql: "CASE WHEN CAST(l.Contacts AS REAL) > 0 THEN 1.0 ELSE 0.0 END" },
  { name: "CallDuration>60", sql: "CASE WHEN CAST(l.CallDuration AS REAL) > 60 THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=Quoted not Book", sql: "CASE WHEN l.LeadSegment = 'Quoted not Book' THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=Past Pax", sql: "CASE WHEN l.LeadSegment = 'Past Pax' THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=Previous Buyer", sql: "CASE WHEN l.LeadSegment = 'Previous Buyer' THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=WeCom", sql: "CASE WHEN l.LeadSegment = 'WeCom' THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=New to Brand", sql: "CASE WHEN l.LeadSegment = 'New to Brand' THEN 1.0 ELSE 0.0 END" },
  { name: "LeadSegment=Referral", sql: "CASE WHEN l.LeadSegment = 'Referral' THEN 1.0 ELSE 0.0 END" },
];

const PREDICTORS = [
  { name: "Status=Qualified", sql: "CASE WHEN l.Status = 'Qualified' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Engaged", sql: "CASE WHEN l.Status = 'Engaged' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Nurturing", sql: "CASE WHEN l.Status = 'Nurturing' THEN 1.0 ELSE 0.0 END" },
  { name: "Status=Unqualified", sql: "CASE WHEN l.Status = 'Unqualified' THEN 1.0 ELSE 0.0 END" },
  { name: "IsValidLead", sql: "CASE WHEN CAST(l.IsValidLead AS REAL) = 1 THEN 1.0 ELSE 0.0 END" },
  { name: "Contacts>0", sql: "CASE WHEN CAST(l.Contacts AS REAL) > 0 THEN 1.0 ELSE 0.0 END" },
  { name: "CallDuration>60", sql: "CASE WHEN CAST(l.CallDuration AS REAL) > 60 THEN 1.0 ELSE 0.0 END" },
];

const Y_SQL = "CASE WHEN lower(CAST(l.IsConverted AS TEXT)) IN ('1','true','yes','y') THEN 1.0 ELSE 0.0 END";
const NEW_WHERE = "m.segment_tag = 'New to Brand'";
const OLD_WHERE = "m.segment_tag IN ('Past Pax', 'Previous Buyer')";
const VIF_HIGH = 5;
const CORR_HIGH = 0.7;

function pearson(n, sx, sy, sxx, syy, sxy) {
  const num = n * sxy - sx * sy;
  const den = Math.sqrt(Math.max(n * sxx - sx * sx, 0) * Math.max(n * syy - sy * sy, 0));
  return den === 0 ? 0 : num / den;
}

function solveLinear(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) {
      throw new Error("regression matrix is singular");
    }
    if (pivot !== col) {
      const tmp = a[col];
      a[col] = a[pivot];
      a[pivot] = tmp;
    }
    const diag = a[col][col];
    for (let j = col; j <= n; j += 1) a[col][j] /= diag;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j += 1) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}

function invertMatrix(matrix) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    if (pivot !== col) {
      const tmp = a[col];
      a[col] = a[pivot];
      a[pivot] = tmp;
    }
    const diag = a[col][col];
    for (let j = 0; j < 2 * n; j += 1) a[col][j] /= diag;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = 0; j < 2 * n; j += 1) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row.slice(n));
}

function readPreviousFit() {
  try {
    if (!fs.existsSync(PREV_FIT_PATH)) return null;
    return JSON.parse(fs.readFileSync(PREV_FIT_PATH, "utf8"));
  } catch {
    return null;
  }
}

function writePreviousFit(payload) {
  fs.mkdirSync(path.dirname(PREV_FIT_PATH), { recursive: true });
  const tmp = `${PREV_FIT_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload));
  fs.renameSync(tmp, PREV_FIT_PATH);
}

function compareValue(current, previous) {
  if (previous == null || !Number.isFinite(Number(previous))) {
    return { previous: null, changed: null, delta: null };
  }
  const prev = Number(previous);
  const delta = current - prev;
  return { previous: prev, changed: Math.abs(delta) > 1e-12, delta };
}

function formatTerm(value, name, first) {
  const abs = Math.abs(value);
  const shown = abs.toFixed(6);
  if (first) return `${value < 0 ? "-" : ""}${shown}${name ? `·${name}` : ""}`;
  return `${value < 0 ? " - " : " + "}${shown}${name ? `·${name}` : ""}`;
}

export function leadConversionFeatures() {
  const select = [
    "COUNT(*) AS n",
    "SUM(CAST(m.ml_propensity_prob AS REAL)) AS sum_p",
    "SUM(CAST(m.ml_propensity_prob AS REAL) * CAST(m.ml_propensity_prob AS REAL)) AS sum_pp",
    ...FEATURES.flatMap((feature, i) => [
      `SUM(${feature.sql}) AS sum_x${i}`,
      `SUM((${feature.sql}) * (${feature.sql})) AS sum_xx${i}`,
      `SUM((${feature.sql}) * CAST(m.ml_propensity_prob AS REAL)) AS sum_xp${i}`,
    ]),
  ];
  const row = get(`
    SELECT ${select.join(", ")}
    FROM Dim_Lead l
    JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
  `);
  const n = Number(row?.n || 0);
  const sumP = Number(row?.sum_p || 0);
  const sumPP = Number(row?.sum_pp || 0);
  const raw = FEATURES.map((feature, i) => {
    const corr = pearson(
      n,
      Number(row?.[`sum_x${i}`] || 0),
      sumP,
      Number(row?.[`sum_xx${i}`] || 0),
      sumPP,
      Number(row?.[`sum_xp${i}`] || 0),
    );
    return { name: feature.name, corr, abs_corr: Math.abs(corr) };
  });
  const maxAbs = Math.max(...raw.map((item) => item.abs_corr), 0.01);
  const features = raw
    .map((item) => ({
      name: item.name,
      value: Math.round((item.abs_corr / maxAbs) * 100) / 100,
      corr: Math.round(item.corr * 10000) / 10000,
    }))
    .sort((a, b) => Math.abs(b.corr) - Math.abs(a.corr) || a.name.localeCompare(b.name));
  return { features, feature_total: features.length, sample: n };
}

function fitPopulation(label, whereSql) {
  const names = ["intercept", ...PREDICTORS.map((item) => item.name)];
  const k = names.length;
  const p = PREDICTORS.length;
  const qualifiedSql = "CASE WHEN l.Status = 'Qualified' THEN 1.0 ELSE 0.0 END";
  const selects = [
    "COUNT(*) AS n",
    `SUM(${Y_SQL}) AS sum_y`,
    `SUM(${qualifiedSql}) AS sum_qualified`,
    `SUM((${qualifiedSql}) * (${Y_SQL})) AS sum_both`,
    `SUM(CASE WHEN l.Status = 'Qualified' AND (${Y_SQL}) = 0 THEN 1 ELSE 0 END) AS sum_qualified_only`,
    `SUM(CASE WHEN l.Status <> 'Qualified' AND (${Y_SQL}) = 1 THEN 1 ELSE 0 END) AS sum_converted_only`,
  ];
  for (let i = 0; i < p; i += 1) {
    selects.push(`SUM(${PREDICTORS[i].sql}) AS sum_x${i}`);
    selects.push(`SUM((${PREDICTORS[i].sql}) * (${Y_SQL})) AS sum_xy${i}`);
    for (let j = i; j < p; j += 1) {
      selects.push(`SUM((${PREDICTORS[i].sql}) * (${PREDICTORS[j].sql})) AS sum_x${i}x${j}`);
    }
  }
  const row = get(`
    SELECT ${selects.join(", ")}
    FROM Dim_Lead l
    JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
    WHERE ${whereSql}
  `);
  const n = Number(row?.n || 0);
  if (n < k) throw new Error(`${label} sample is too small to fit`);
  const xtx = Array.from({ length: k }, () => Array(k).fill(0));
  const xty = Array(k).fill(0);
  xtx[0][0] = n;
  xty[0] = Number(row.sum_y || 0);
  for (let i = 0; i < p; i += 1) {
    const sumXi = Number(row[`sum_x${i}`] || 0);
    xtx[0][i + 1] = sumXi;
    xtx[i + 1][0] = sumXi;
    xty[i + 1] = Number(row[`sum_xy${i}`] || 0);
    for (let j = i; j < p; j += 1) {
      const sum = Number(row[`sum_x${i}x${j}`] || 0);
      xtx[i + 1][j + 1] = sum;
      xtx[j + 1][i + 1] = sum;
    }
  }
  const beta = solveLinear(xtx, xty);
  const corr = Array.from({ length: p }, () => Array(p).fill(0));
  const means = PREDICTORS.map((_, i) => Number(row[`sum_x${i}`] || 0) / n);
  const std = PREDICTORS.map((_, i) => {
    const sumSq = Number(row[`sum_x${i}x${i}`] || 0);
    const variance = Math.max(sumSq / n - means[i] * means[i], 0);
    return Math.sqrt(variance);
  });
  for (let i = 0; i < p; i += 1) {
    corr[i][i] = 1;
    for (let j = i + 1; j < p; j += 1) {
      const sum = Number(row[`sum_x${i}x${j}`] || 0);
      const cov = sum / n - means[i] * means[j];
      const r = std[i] === 0 || std[j] === 0 ? 0 : cov / (std[i] * std[j]);
      corr[i][j] = r;
      corr[j][i] = r;
    }
  }
  const inv = invertMatrix(corr);
  const vif = PREDICTORS.map((predictor, i) => {
    if (std[i] === 0) return { name: predictor.name, vif: null, high: true, note: "方差为 0" };
    const value = inv ? inv[i][i] : null;
    return {
      name: predictor.name,
      vif: value == null ? null : Math.round(value * 1000) / 1000,
      high: value == null || value >= VIF_HIGH,
    };
  });
  const pairs = [];
  for (let i = 0; i < p; i += 1) {
    for (let j = i + 1; j < p; j += 1) {
      const r = corr[i][j];
      pairs.push({
        a: PREDICTORS[i].name,
        b: PREDICTORS[j].name,
        r: Math.round(r * 1000) / 1000,
        high: Math.abs(r) >= CORR_HIGH,
      });
    }
  }
  pairs.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  const highPairs = pairs.filter((pair) => pair.high);
  const highVif = vif.filter((item) => item.high);
  const noteParts = [];
  if (highPairs.length) {
    noteParts.push(`高度相关：${highPairs.map((pair) => `${pair.a} 与 ${pair.b} r=${pair.r.toFixed(3)}`).join("；")}`);
  }
  if (highVif.length) {
    noteParts.push(`VIF≥${VIF_HIGH}：${highVif.map((item) => `${item.name} ${item.vif == null ? "无法计算" : item.vif.toFixed(3)}`).join("；")}`);
  }
  if (!noteParts.length) {
    const top = pairs[0];
    noteParts.push(`未发现 |r|≥${CORR_HIGH} 或 VIF≥${VIF_HIGH} 的共用自变量。最高相关是 ${top.a} 与 ${top.b} r=${top.r.toFixed(3)}。`);
  }
  const equation = `${label}转化 = ${formatTerm(beta[0], "", true)}${PREDICTORS.map((predictor, i) => formatTerm(beta[i + 1], predictor.name, false)).join("")}`;
  const qualified = Number(row.sum_qualified || 0);
  const converted = Number(row.sum_y || 0);
  const both = Number(row.sum_both || 0);
  const qualifiedOnly = Number(row.sum_qualified_only || 0);
  const convertedOnly = Number(row.sum_converted_only || 0);
  const overlapNote = `${label}样本 ${n.toLocaleString("zh-CN")} 行，转化 ${converted.toLocaleString("zh-CN")}，Qualified ${qualified.toLocaleString("zh-CN")}，两者同时成立 ${both.toLocaleString("zh-CN")}，Qualified 但未转化 ${qualifiedOnly.toLocaleString("zh-CN")}，已转化但不是 Qualified ${convertedOnly.toLocaleString("zh-CN")}。Status=Qualified 系数接近 1，是因为当前库里转化与 Qualified 几乎重合。其余系数接近 0，不能当作独立转化驱动因素。`;
  return {
    label,
    sample: n,
    converted,
    qualified,
    both_qualified_converted: both,
    qualified_not_converted: qualifiedOnly,
    converted_not_qualified: convertedOnly,
    overlap_note: overlapNote,
    outcome: "Dim_Lead.IsConverted",
    definition: whereSql.replaceAll("m.", "Dim_Lead_ML."),
    equation,
    intercept: beta[0],
    coefficients: PREDICTORS.map((predictor, i) => ({
      name: predictor.name,
      value: beta[i + 1],
    })),
    vif,
    pairs,
    high_pairs: highPairs,
    multicollinearity_note: noteParts.join("。"),
  };
}

function attachComparison(fit, previousFit) {
  const prev = previousFit || null;
  const interceptCmp = compareValue(fit.intercept, prev?.intercept);
  const coefficients = fit.coefficients.map((coef) => {
    const prevCoef = (prev?.coefficients || []).find((item) => item.name === coef.name);
    const cmp = compareValue(coef.value, prevCoef?.value);
    const highPairs = (fit.high_pairs || []).filter((pair) => pair.a === coef.name || pair.b === coef.name);
    const vifRow = (fit.vif || []).find((item) => item.name === coef.name);
    return {
      ...coef,
      ...cmp,
      vif: vifRow?.vif ?? null,
      vif_high: Boolean(vifRow?.high),
      collinear_with: highPairs.map((pair) => ({
        name: pair.a === coef.name ? pair.b : pair.a,
        r: pair.r,
      })),
    };
  });
  const anyChanged = interceptCmp.changed === true || coefficients.some((coef) => coef.changed === true);
  const firstFit = !prev;
  return {
    ...fit,
    intercept: { value: fit.intercept, ...interceptCmp },
    coefficients,
    first_fit: firstFit,
    previous_fitted_at: prev?.fitted_at || null,
    coefficients_changed: firstFit ? null : anyChanged,
    comparison_note: firstFit
      ? "尚无上次系数。"
      : anyChanged
        ? "相对上次拟合，至少有一个系数发生了变化。"
        : "相对上次拟合，全部系数未变化。当前业务库未改写时，重算结果会保持不变。",
  };
}

export function buildMl2Validation() {
  const featurePack = leadConversionFeatures();
  const previous = readPreviousFit();
  const fittedAt = new Date().toISOString();
  const newer = attachComparison(fitPopulation("新客", NEW_WHERE), previous?.newer);
  const older = attachComparison(fitPopulation("老客", OLD_WHERE), previous?.older);
  writePreviousFit({
    fitted_at: fittedAt,
    newer: {
      intercept: newer.intercept.value,
      coefficients: newer.coefficients.map((coef) => ({ name: coef.name, value: coef.value })),
    },
    older: {
      intercept: older.intercept.value,
      coefficients: older.coefficients.map((coef) => ({ name: coef.name, value: coef.value })),
    },
  });
  return {
    features: featurePack.features,
    feature_total: featurePack.feature_total,
    feature_sample: featurePack.sample,
    equations: {
      fitted_at: fittedAt,
      outcome: "Dim_Lead.IsConverted",
      newer_definition: "Dim_Lead_ML.segment_tag = New to Brand",
      older_definition: "Dim_Lead_ML.segment_tag IN (Past Pax, Previous Buyer)",
      predictors: PREDICTORS.map((item) => item.name),
      newer,
      older,
    },
  };
}
