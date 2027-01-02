import { all, get, getDb } from "./db.js";

const CREATED_SQL = `l.LeadCreatedDate IS NOT NULL AND TRIM(l.LeadCreatedDate) NOT IN ('', 'null', 'None')`;
const LATER_SQL = `
  CASE WHEN lower(CAST(l.IsConverted AS TEXT)) IN ('true', '1', 'yes')
        AND l.ConvertedDate IS NOT NULL AND TRIM(l.ConvertedDate) NOT IN ('', 'null', 'None')
        AND date(l.ConvertedDate) > date(l.LeadCreatedDate)
       THEN 1 ELSE 0 END
`;
const VALID_SQL = `CAST(COALESCE(l.IsValidLead, 0) AS INTEGER) = 1`;
const WECOM_SQL = `CAST(CASE WHEN l.WeComContact IS NULL OR TRIM(l.WeComContact) IN ('', 'null', 'None') THEN 0 ELSE l.WeComContact END AS REAL) > 0`;

const HIGH_SEGMENTS = ["Previous Buyer", "Quoted not Book"];
const MID_SEGMENTS = ["New to Brand", "Past Pax", "Referral"];
const NTB_WECOM_CHANNELS = ["WCH", "Tencent", "WEMINI", "Red", "ByteDance"];
const NTB_NOWECOM_CHANNELS = ["Events", "Search", "WCH", "Tencent", "ByteDance", "TV", "Red"];

const treeCache = { builtAt: 0, payload: null };
const nodeIndex = new Map();

function maskPhone(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length < 7) return "****";
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

function emptyStat() {
  return { leads: 0, converted: 0 };
}

function addStat(stat, leads, converted) {
  stat.leads += Number(leads) || 0;
  stat.converted += Number(converted) || 0;
}

function nodePayload(id, title, stat, extra = {}) {
  const leads = Number(stat.leads) || 0;
  const converted = Number(stat.converted) || 0;
  return {
    id,
    title,
    leads,
    converted,
    rate: leads ? converted / leads : 0,
    pct: leads ? Math.round((converted / leads) * 1000) / 10 : 0,
    label: `${converted}/${leads}（${(leads ? (converted / leads) * 100 : 0).toFixed(1)}%）`,
    ...extra,
  };
}

function inList(values) {
  return values.map((value) => `'${String(value).replace(/'/g, "''")}'`).join(", ");
}

function segmentSql(segments) {
  return `l.LeadSegment IN (${inList(segments)})`;
}

function channelSql(channels, other = false) {
  if (other) return `(l.MarketingChannel IS NULL OR TRIM(l.MarketingChannel) = '' OR l.MarketingChannel NOT IN (${inList(channels)}))`;
  return `l.MarketingChannel IN (${inList(channels)})`;
}

function remember(id, whereSql) {
  nodeIndex.set(id, whereSql);
}

function ensureIndexes() {
  try {
    getDb().exec(`
      CREATE INDEX IF NOT EXISTS idx_lead_segment_created
        ON Dim_Lead(LeadSegment, LeadCreatedDate);
    `);
  } catch {
    // Read-only databases still serve the cached tree and filtered page queries.
  }
}

function loadGroups() {
  return all(`
    SELECT l.LeadSegment AS segment,
           CASE WHEN ${VALID_SQL} THEN 1 ELSE 0 END AS valid,
           CASE WHEN ${WECOM_SQL} THEN 1 ELSE 0 END AS wecom,
           COALESCE(NULLIF(TRIM(l.MarketingChannel), ''), '') AS channel,
           COUNT(*) AS leads,
           SUM(${LATER_SQL}) AS converted
    FROM Dim_Lead l
    WHERE ${CREATED_SQL}
    GROUP BY 1, 2, 3, 4
  `);
}

function collect(groups, pred) {
  const stat = emptyStat();
  for (const row of groups) {
    if (pred(row)) addStat(stat, row.leads, row.converted);
  }
  return stat;
}

function rateChip(id, title, stat) {
  return nodePayload(id, title, stat);
}

function ntbChannelNodes(groups, prefix, wecomFlag, validFlag, channels) {
  const nodes = channels.map((channel) => {
    const id = `${prefix}.ntb.${channel}`;
    const where = [
      CREATED_SQL,
      "l.LeadSegment = 'New to Brand'",
      wecomFlag ? WECOM_SQL : `NOT (${WECOM_SQL})`,
      validFlag ? VALID_SQL : `NOT (${VALID_SQL})`,
      `l.MarketingChannel = '${channel.replace(/'/g, "''")}'`,
    ].join(" AND ");
    remember(id, where);
    const stat = collect(groups, (row) => row.segment === "New to Brand" && row.wecom === wecomFlag && row.valid === validFlag && row.channel === channel);
    return nodePayload(id, channel, stat, { kind: "leaf" });
  });
  const otherId = `${prefix}.ntb.other`;
  const otherWhere = [
    CREATED_SQL,
    "l.LeadSegment = 'New to Brand'",
    wecomFlag ? WECOM_SQL : `NOT (${WECOM_SQL})`,
    validFlag ? VALID_SQL : `NOT (${VALID_SQL})`,
    channelSql(channels, true),
  ].join(" AND ");
  remember(otherId, otherWhere);
  const otherStat = collect(groups, (row) => row.segment === "New to Brand" && row.wecom === wecomFlag && row.valid === validFlag && !channels.includes(row.channel));
  if (otherStat.leads) nodes.push(nodePayload(otherId, "其他渠道", otherStat, { kind: "leaf" }));
  return nodes;
}

function midValidNode(groups, wecomFlag) {
  const side = wecomFlag ? "wecom" : "nowecom";
  const validId = `mid.${side}.valid`;
  const invalidId = `mid.${side}.invalid`;
  const wecomPred = wecomFlag ? WECOM_SQL : `NOT (${WECOM_SQL})`;
  remember(validId, `${CREATED_SQL} AND ${segmentSql(MID_SEGMENTS)} AND ${wecomPred} AND ${VALID_SQL}`);
  remember(invalidId, `${CREATED_SQL} AND ${segmentSql(MID_SEGMENTS)} AND ${wecomPred} AND NOT (${VALID_SQL})`);
  remember(`${validId}.pastpax`, `${CREATED_SQL} AND l.LeadSegment = 'Past Pax' AND ${wecomPred} AND ${VALID_SQL}`);
  remember(`${validId}.referral`, `${CREATED_SQL} AND l.LeadSegment = 'Referral' AND ${wecomPred} AND ${VALID_SQL}`);
  remember(`${validId}.ntb`, `${CREATED_SQL} AND l.LeadSegment = 'New to Brand' AND ${wecomPred} AND ${VALID_SQL}`);
  remember(`${invalidId}.pastpax`, `${CREATED_SQL} AND l.LeadSegment = 'Past Pax' AND ${wecomPred} AND NOT (${VALID_SQL})`);
  remember(`${invalidId}.referral`, `${CREATED_SQL} AND l.LeadSegment = 'Referral' AND ${wecomPred} AND NOT (${VALID_SQL})`);
  remember(`${invalidId}.ntb`, `${CREATED_SQL} AND l.LeadSegment = 'New to Brand' AND ${wecomPred} AND NOT (${VALID_SQL})`);

  const validStat = collect(groups, (row) => MID_SEGMENTS.includes(row.segment) && row.wecom === wecomFlag && row.valid === 1);
  const invalidStat = collect(groups, (row) => MID_SEGMENTS.includes(row.segment) && row.wecom === wecomFlag && row.valid === 0);
  const channels = wecomFlag ? NTB_WECOM_CHANNELS : NTB_NOWECOM_CHANNELS;

  const validNode = nodePayload(validId, "有效线索", validStat, {
    kind: "split",
    split: "是否有效线索",
    rates: [
      rateChip(`${validId}.pastpax`, "Past Pax", collect(groups, (row) => row.segment === "Past Pax" && row.wecom === wecomFlag && row.valid === 1)),
      rateChip(`${validId}.referral`, "Referral", collect(groups, (row) => row.segment === "Referral" && row.wecom === wecomFlag && row.valid === 1)),
      rateChip(`${validId}.ntb`, "New to Brand", collect(groups, (row) => row.segment === "New to Brand" && row.wecom === wecomFlag && row.valid === 1)),
    ],
    children: ntbChannelNodes(groups, validId, wecomFlag, 1, channels),
    child_title: "新客且有企微时，渠道",
  });
  validNode.child_title = wecomFlag ? "新客且有企微时，渠道" : "新客且无企微时，渠道";

  const invalidNode = nodePayload(invalidId, "非有效线索", invalidStat, {
    kind: "split",
    split: "是否有效线索",
    rates: [
      rateChip(`${invalidId}.pastpax`, "Past Pax", collect(groups, (row) => row.segment === "Past Pax" && row.wecom === wecomFlag && row.valid === 0)),
      rateChip(`${invalidId}.referral`, "Referral", collect(groups, (row) => row.segment === "Referral" && row.wecom === wecomFlag && row.valid === 0)),
      rateChip(`${invalidId}.ntb`, "New to Brand", collect(groups, (row) => row.segment === "New to Brand" && row.wecom === wecomFlag && row.valid === 0)),
    ],
    children: ntbChannelNodes(groups, invalidId, wecomFlag, 0, channels),
    child_title: wecomFlag ? "非有效新客且有企微时，渠道" : "非有效新客且无企微时，渠道",
  });
  return [validNode, invalidNode];
}

export function buildLeadTree() {
  ensureIndexes();
  nodeIndex.clear();
  const groups = loadGroups();
  remember("root", CREATED_SQL);
  remember("high", `${CREATED_SQL} AND ${segmentSql(HIGH_SEGMENTS)}`);
  remember("high.pb", `${CREATED_SQL} AND l.LeadSegment = 'Previous Buyer'`);
  remember("high.qnb", `${CREATED_SQL} AND l.LeadSegment = 'Quoted not Book'`);
  remember("high.invalid", `${CREATED_SQL} AND ${segmentSql(HIGH_SEGMENTS)} AND NOT (${VALID_SQL})`);
  remember("high.invalid.pb", `${CREATED_SQL} AND l.LeadSegment = 'Previous Buyer' AND NOT (${VALID_SQL})`);
  remember("high.invalid.qnb", `${CREATED_SQL} AND l.LeadSegment = 'Quoted not Book' AND NOT (${VALID_SQL})`);
  remember("high.valid", `${CREATED_SQL} AND ${segmentSql(HIGH_SEGMENTS)} AND ${VALID_SQL}`);
  remember("high.valid.wecom", `${CREATED_SQL} AND ${segmentSql(HIGH_SEGMENTS)} AND ${VALID_SQL} AND ${WECOM_SQL}`);
  remember("high.valid.wecom.pb", `${CREATED_SQL} AND l.LeadSegment = 'Previous Buyer' AND ${VALID_SQL} AND ${WECOM_SQL}`);
  remember("high.valid.wecom.qnb", `${CREATED_SQL} AND l.LeadSegment = 'Quoted not Book' AND ${VALID_SQL} AND ${WECOM_SQL}`);
  remember("high.valid.nowecom", `${CREATED_SQL} AND ${segmentSql(HIGH_SEGMENTS)} AND ${VALID_SQL} AND NOT (${WECOM_SQL})`);
  remember("high.valid.nowecom.pb", `${CREATED_SQL} AND l.LeadSegment = 'Previous Buyer' AND ${VALID_SQL} AND NOT (${WECOM_SQL})`);
  remember("high.valid.nowecom.qnb", `${CREATED_SQL} AND l.LeadSegment = 'Quoted not Book' AND ${VALID_SQL} AND NOT (${WECOM_SQL})`);
  remember("mid", `${CREATED_SQL} AND ${segmentSql(MID_SEGMENTS)}`);
  remember("mid.ntb", `${CREATED_SQL} AND l.LeadSegment = 'New to Brand'`);
  remember("mid.pastpax", `${CREATED_SQL} AND l.LeadSegment = 'Past Pax'`);
  remember("mid.referral", `${CREATED_SQL} AND l.LeadSegment = 'Referral'`);
  remember("mid.wecom", `${CREATED_SQL} AND ${segmentSql(MID_SEGMENTS)} AND ${WECOM_SQL}`);
  remember("mid.wecom.pastpax", `${CREATED_SQL} AND l.LeadSegment = 'Past Pax' AND ${WECOM_SQL}`);
  remember("mid.wecom.referral", `${CREATED_SQL} AND l.LeadSegment = 'Referral' AND ${WECOM_SQL}`);
  remember("mid.wecom.ntb", `${CREATED_SQL} AND l.LeadSegment = 'New to Brand' AND ${WECOM_SQL}`);
  remember("mid.nowecom", `${CREATED_SQL} AND ${segmentSql(MID_SEGMENTS)} AND NOT (${WECOM_SQL})`);
  remember("mid.nowecom.pastpax", `${CREATED_SQL} AND l.LeadSegment = 'Past Pax' AND NOT (${WECOM_SQL})`);
  remember("mid.nowecom.referral", `${CREATED_SQL} AND l.LeadSegment = 'Referral' AND NOT (${WECOM_SQL})`);
  remember("mid.nowecom.ntb", `${CREATED_SQL} AND l.LeadSegment = 'New to Brand' AND NOT (${WECOM_SQL})`);
  remember("wecom", `${CREATED_SQL} AND l.LeadSegment = 'WeCom'`);
  remember("wecom.invalid", `${CREATED_SQL} AND l.LeadSegment = 'WeCom' AND NOT (${VALID_SQL})`);
  remember("wecom.valid", `${CREATED_SQL} AND l.LeadSegment = 'WeCom' AND ${VALID_SQL}`);
  remember("wecom.valid.wecom", `${CREATED_SQL} AND l.LeadSegment = 'WeCom' AND ${VALID_SQL} AND ${WECOM_SQL}`);
  remember("wecom.valid.nowecom", `${CREATED_SQL} AND l.LeadSegment = 'WeCom' AND ${VALID_SQL} AND NOT (${WECOM_SQL})`);

  const rootStat = collect(groups, () => true);
  const highStat = collect(groups, (row) => HIGH_SEGMENTS.includes(row.segment));
  const midStat = collect(groups, (row) => MID_SEGMENTS.includes(row.segment));
  const wecomStat = collect(groups, (row) => row.segment === "WeCom");

  const tree = nodePayload("root", "全部线索", rootStat, {
    kind: "root",
    subtitle: "创建后成交",
    children: [
      nodePayload("high", "高意向客群", highStat, {
        kind: "segment",
        subtitle: "Previous Buyer / Quoted not Book",
        rates: [
          rateChip("high.pb", "Previous Buyer", collect(groups, (row) => row.segment === "Previous Buyer")),
          rateChip("high.qnb", "Quoted not Book", collect(groups, (row) => row.segment === "Quoted not Book")),
        ],
        children: [
          nodePayload("high.invalid", "非有效线索", collect(groups, (row) => HIGH_SEGMENTS.includes(row.segment) && row.valid === 0), {
            kind: "leaf",
            rates: [
              rateChip("high.invalid.pb", "Previous Buyer", collect(groups, (row) => row.segment === "Previous Buyer" && row.valid === 0)),
              rateChip("high.invalid.qnb", "Quoted not Book", collect(groups, (row) => row.segment === "Quoted not Book" && row.valid === 0)),
            ],
          }),
          nodePayload("high.valid", "有效线索", collect(groups, (row) => HIGH_SEGMENTS.includes(row.segment) && row.valid === 1), {
            kind: "split",
            split: "是否有效线索",
            children: [
              nodePayload("high.valid.wecom", "有企微联系", collect(groups, (row) => HIGH_SEGMENTS.includes(row.segment) && row.valid === 1 && row.wecom === 1), {
                kind: "leaf",
                rates: [
                  rateChip("high.valid.wecom.pb", "Previous Buyer", collect(groups, (row) => row.segment === "Previous Buyer" && row.valid === 1 && row.wecom === 1)),
                  rateChip("high.valid.wecom.qnb", "Quoted not Book", collect(groups, (row) => row.segment === "Quoted not Book" && row.valid === 1 && row.wecom === 1)),
                ],
              }),
              nodePayload("high.valid.nowecom", "无企微联系", collect(groups, (row) => HIGH_SEGMENTS.includes(row.segment) && row.valid === 1 && row.wecom === 0), {
                kind: "leaf",
                rates: [
                  rateChip("high.valid.nowecom.pb", "Previous Buyer", collect(groups, (row) => row.segment === "Previous Buyer" && row.valid === 1 && row.wecom === 0)),
                  rateChip("high.valid.nowecom.qnb", "Quoted not Book", collect(groups, (row) => row.segment === "Quoted not Book" && row.valid === 1 && row.wecom === 0)),
                ],
              }),
            ],
          }),
        ],
      }),
      nodePayload("mid", "中间客群", midStat, {
        kind: "segment",
        subtitle: "New to Brand / Past Pax / Referral",
        rates: [
          rateChip("mid.ntb", "New to Brand", collect(groups, (row) => row.segment === "New to Brand")),
          rateChip("mid.pastpax", "Past Pax", collect(groups, (row) => row.segment === "Past Pax")),
          rateChip("mid.referral", "Referral", collect(groups, (row) => row.segment === "Referral")),
        ],
        children: [
          nodePayload("mid.wecom", "有企微联系", collect(groups, (row) => MID_SEGMENTS.includes(row.segment) && row.wecom === 1), {
            kind: "split",
            split: "有没有企微联系",
            rates: [
              rateChip("mid.wecom.pastpax", "Past Pax", collect(groups, (row) => row.segment === "Past Pax" && row.wecom === 1)),
              rateChip("mid.wecom.referral", "Referral", collect(groups, (row) => row.segment === "Referral" && row.wecom === 1)),
              rateChip("mid.wecom.ntb", "New to Brand", collect(groups, (row) => row.segment === "New to Brand" && row.wecom === 1)),
            ],
            children: midValidNode(groups, 1),
          }),
          nodePayload("mid.nowecom", "无企微联系", collect(groups, (row) => MID_SEGMENTS.includes(row.segment) && row.wecom === 0), {
            kind: "split",
            split: "有没有企微联系",
            rates: [
              rateChip("mid.nowecom.pastpax", "Past Pax", collect(groups, (row) => row.segment === "Past Pax" && row.wecom === 0)),
              rateChip("mid.nowecom.referral", "Referral", collect(groups, (row) => row.segment === "Referral" && row.wecom === 0)),
              rateChip("mid.nowecom.ntb", "New to Brand", collect(groups, (row) => row.segment === "New to Brand" && row.wecom === 0)),
            ],
            children: midValidNode(groups, 0),
          }),
        ],
      }),
      nodePayload("wecom", "企微客群", wecomStat, {
        kind: "segment",
        subtitle: "WeCom",
        children: [
          nodePayload("wecom.invalid", "非有效线索", collect(groups, (row) => row.segment === "WeCom" && row.valid === 0), { kind: "leaf" }),
          nodePayload("wecom.valid", "有效线索", collect(groups, (row) => row.segment === "WeCom" && row.valid === 1), {
            kind: "split",
            split: "是否有效线索",
            rates: [
              rateChip("wecom.valid.wecom", "有企微", collect(groups, (row) => row.segment === "WeCom" && row.valid === 1 && row.wecom === 1)),
              rateChip("wecom.valid.nowecom", "无企微", collect(groups, (row) => row.segment === "WeCom" && row.valid === 1 && row.wecom === 0)),
            ],
            children: [
              nodePayload("wecom.valid.wecom", "有企微", collect(groups, (row) => row.segment === "WeCom" && row.valid === 1 && row.wecom === 1), { kind: "leaf" }),
              nodePayload("wecom.valid.nowecom", "无企微", collect(groups, (row) => row.segment === "WeCom" && row.valid === 1 && row.wecom === 0), { kind: "leaf" }),
            ],
          }),
        ],
      }),
    ],
  });

  const payload = {
    source: "Dim_Lead",
    target: "later_conversion",
    target_rule: "IsConverted 为真，且 ConvertedDate 日期晚于 LeadCreatedDate",
    extra_layer: "中间客群在有/无企微联系之后，再按是否有效线索拆分",
    built_at: new Date().toISOString(),
    root: tree,
  };
  treeCache.builtAt = Date.now();
  treeCache.payload = payload;
  return payload;
}

export function getLeadTree(refresh = false) {
  if (!refresh && treeCache.payload) return treeCache.payload;
  return buildLeadTree();
}

export function warmLeadTree() {
  try {
    buildLeadTree();
  } catch (err) {
    console.error(err);
  }
}

function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const rate of node.rates || []) {
    if (rate.id === id) return rate;
  }
  for (const child of node.children || []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export function leadTreeNode(id) {
  const tree = getLeadTree();
  return findNode(tree.root, id) || null;
}

export function listLeadTreeRows(nodeId, page, size) {
  const tree = getLeadTree();
  const node = findNode(tree.root, nodeId);
  const where = nodeIndex.get(nodeId);
  if (!node || !where) {
    return { error: "unknown node" };
  }
  const total = Number(node.leads) || 0;
  const pages = Math.max(1, Math.ceil(total / size) || 1);
  const safePage = Math.min(Math.max(1, page), pages);
  const offset = (safePage - 1) * size;
  const rows = total
    ? all(`
        SELECT l.LeadId AS lead_id,
               COALESCE(NULLIF(m.white_id, ''), l.LeadId) AS viking_id,
               l.MobilePhone AS mobile_phone,
               COALESCE(NULLIF(l.City, ''), m.city, '') AS city,
               COALESCE(NULLIF(l.Province, ''), '') AS province,
               l.LeadSegment AS segment,
               COALESCE(NULLIF(l.MarketingChannel, ''), '') AS channel,
               l.IsValidLead AS is_valid,
               l.WeComContact AS wecom_contact,
               l.LeadCreatedDate AS created_date,
               COALESCE(NULLIF(l.LeadQuality, ''), '') AS lead_quality,
               m.ml_propensity_prob,
               ${LATER_SQL} AS later_converted
        FROM Dim_Lead l
        LEFT JOIN Dim_Lead_ML m ON m.LeadId = l.LeadId
        WHERE ${where}
        ORDER BY l.LeadCreatedDate DESC, l.LeadId
        LIMIT ? OFFSET ?
      `, [size, offset])
    : [];
  return {
    node: nodePayload(node.id, node.title, node),
    rows: rows.map((row) => ({
      viking_id: row.viking_id,
      lead_id: row.lead_id,
      phone_mask: maskPhone(row.mobile_phone),
      city: row.city || "",
      province: row.province || "",
      segment: row.segment || "",
      channel: row.channel || "",
      is_valid: String(row.is_valid) === "1" ? "有效" : "非有效",
      wecom_contact: Number(row.wecom_contact) > 0 ? "有" : "无",
      created_date: String(row.created_date || "").slice(0, 10),
      later_converted: Number(row.later_converted) === 1 ? "是" : "否",
      lead_quality: row.lead_quality || "",
      intent_score: Number(row.ml_propensity_prob) || 0,
    })),
    total,
    page: safePage,
    pages,
    page_size: size,
    shown: rows.length,
  };
}

export function leadTreeReady() {
  return Boolean(get("SELECT name FROM sqlite_master WHERE type='table' AND name='Dim_Lead'"));
}
