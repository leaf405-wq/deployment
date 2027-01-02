#!/usr/bin/env python3
"""Build the profile page from the 14 result tables under s3://viking-dbx-s3/Demo/."""

import json
import os
import sys
from datetime import datetime, timedelta, timezone

import boto3
import duckdb
from botocore.config import Config

BUCKET = os.environ.get("VIKING_S3_BUCKET", "viking-dbx-s3")
ENDPOINT = os.environ.get("VIKING_S3_ENDPOINT", "s3.cn-northwest-1.amazonaws.com.cn").replace("https://", "").replace("http://", "").strip("/")
REGION = os.environ.get("AWS_DEFAULT_REGION", "cn-northwest-1")
CST = timezone(timedelta(hours=8))
CATS = ["复购家庭", "首航客人", "履约在途", "付款风险", "服务问题", "高意向", "沉默 ≥30 天", "取消挽回"]


def s3_client():
    return boto3.client(
        "s3",
        region_name=REGION,
        endpoint_url=f"https://{ENDPOINT}",
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        config=Config(s3={"addressing_style": "virtual"}, retries={"max_attempts": 8}),
    )


def fingerprint():
    objects = []
    token = None
    s3 = s3_client()
    while True:
        kwargs = {"Bucket": BUCKET, "Prefix": "Demo/"}
        if token:
            kwargs["ContinuationToken"] = token
        resp = s3.list_objects_v2(**kwargs)
        for item in resp.get("Contents") or []:
            if item["Key"].endswith("_ML.csv"):
                objects.append(f"{item['Key']}:{item['ETag']}:{item['Size']}")
        if not resp.get("IsTruncated"):
            break
        token = resp.get("NextContinuationToken")
    return "|".join(objects)


def connect():
    con = duckdb.connect()
    con.execute("INSTALL httpfs")
    con.execute("LOAD httpfs")
    con.execute(f"SET s3_region='{REGION}'")
    con.execute(f"SET s3_endpoint='{ENDPOINT}'")
    con.execute("SET s3_url_style='vhost'")
    key = os.environ["AWS_ACCESS_KEY_ID"].replace("'", "")
    secret = os.environ["AWS_SECRET_ACCESS_KEY"].replace("'", "")
    con.execute(f"SET s3_access_key_id='{key}'")
    con.execute(f"SET s3_secret_access_key='{secret}'")
    return con


def src(name):
    return f"read_csv('s3://{BUCKET}/Demo/{name}', header=true, all_varchar=true, ignore_errors=true)"


def mask_phone(value):
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    if not digits:
        return "—"
    if len(digits) < 7:
        return "****"
    return f"{digits[:3]}****{digits[-4:]}"


def category_sql():
    return """
    CASE
      WHEN stage_pred = 'S7' THEN 8
      WHEN stage_pred = 'S6' THEN 3
      WHEN stage_pred = 'S5' AND (CAST(COALESCE(ncr_risk_score, '0') AS DOUBLE) >= 0.12 OR payment_risk = 1) THEN 4
      WHEN complaint_hit = 1 OR status_text = 'Unqualified' THEN 5
      WHEN stage_pred = 'S2' THEN 7
      WHEN segment_tag IN ('Past Pax', 'Previous Buyer') THEN 1
      WHEN CAST(COALESCE(ml_propensity_prob, '0') AS DOUBLE) >= 0.75 OR stage_pred = 'S4' OR quote_hit = 1 THEN 6
      ELSE 2
    END
    """


def build(con):
    con.execute(f"""
    CREATE TEMP TABLE leads AS
    SELECT
      LeadId,
      COALESCE(NULLIF(white_id, ''), LeadId) AS viking_id,
      mobile_phone,
      city,
      segment_tag,
      stage_pred,
      status_text,
      channel,
      ml_propensity_prob,
      ncr_risk_score,
      WeChatUnionId
    FROM {src("Dim_Lead_ML.csv")}
    """)
    con.execute(f"""
    CREATE TEMP TABLE quotes AS
    SELECT LeadId,
           MAX(CASE WHEN quote_48h_followup_flag IN ('1', 'true', 'TRUE') THEN 1 ELSE 0 END) AS quote_follow,
           MAX(CAST(NULLIF(quote_expiry_hours, '') AS DOUBLE)) AS quote_expiry_hours,
           MAX(payment_status) AS payment_status
    FROM {src("dim_pre_quote_ML.csv")}
    GROUP BY 1
    """)
    con.execute(f"""
    CREATE TEMP TABLE passengers AS
    SELECT LeadId, MAX(age_group) AS age_group, MAX(market) AS market, MAX(PassengerId) AS passenger_id
    FROM {src("dim_passenger_ML.csv")}
    GROUP BY 1
    """)
    con.execute(f"""
    CREATE TEMP TABLE complaints AS
    SELECT p.LeadId, 1 AS complaint_hit
    FROM {src("complaint_log__c_ML.csv")} c
    JOIN passengers p ON p.passenger_id = c.Passenger__c
    GROUP BY 1
    """)
    con.execute("""
    CREATE TEMP TABLE enriched AS
    SELECT
      l.*,
      COALESCE(q.quote_follow, 0) AS quote_follow,
      q.quote_expiry_hours,
      q.payment_status,
      CASE WHEN q.LeadId IS NULL THEN 0 ELSE 1 END AS quote_hit,
      p.age_group,
      p.market,
      COALESCE(c.complaint_hit, 0) AS complaint_hit,
      CAST(NULL AS VARCHAR) AS task_action,
      CAST(NULL AS VARCHAR) AS journey_stage,
      CAST(NULL AS VARCHAR) AS last_event,
      CASE WHEN CAST(COALESCE(l.ncr_risk_score, '0') AS DOUBLE) >= 0.12 THEN 1 ELSE 0 END AS payment_risk
    FROM leads l
    LEFT JOIN quotes q ON q.LeadId = l.LeadId
    LEFT JOIN passengers p ON p.LeadId = l.LeadId
    LEFT JOIN complaints c ON c.LeadId = l.LeadId
    """)
    counts = con.execute(f"""
      SELECT {category_sql()} AS category_id, COUNT(*) AS count
      FROM enriched
      GROUP BY 1
      ORDER BY 1
    """).fetchall()
    stage_counts = con.execute("""
      SELECT COALESCE(stage_pred, 'S1') AS stage, COUNT(*) AS count
      FROM enriched
      GROUP BY 1
      ORDER BY 1
    """).fetchall()
    rows = con.execute(f"""
      SELECT *
      FROM (
        SELECT *, {category_sql()} AS category_id,
               ROW_NUMBER() OVER (
                 PARTITION BY COALESCE(stage_pred, 'S1'), {category_sql()}
                 ORDER BY CAST(COALESCE(ml_propensity_prob, '0') AS DOUBLE) DESC
               ) AS rn
        FROM enriched
        WHERE COALESCE(mobile_phone, '') <> ''
      )
      WHERE rn <= 2
      ORDER BY stage_pred, category_id
    """).fetchall()
    cols = [d[0] for d in con.description]
    people = []
    for raw in rows:
        row = dict(zip(cols, raw))
        cat = int(row["category_id"] or 2)
        stage = row.get("stage_pred") or row.get("journey_stage") or "S1"
        status = row.get("status_text") or "—"
        if row.get("quote_follow") == 1:
            alert = "48 小时后失效"
        elif stage == "S7":
            alert = "舱位已释放"
        elif stage == "S5" and (row.get("payment_status") or row.get("payment_risk") == 1):
            alert = "尾款未付"
        elif stage == "S6":
            alert = "护照页未回"
        elif stage == "S2":
            alert = "空窗超过 30 天"
        elif stage == "S4":
            alert = "报价待确认"
        elif row.get("task_action"):
            alert = row["task_action"]
        else:
            alert = "按当前阶段跟进"
        if stage == "S4" and row.get("quote_hit"):
            status = "报价已读"
        elif stage == "S5":
            status = row.get("payment_status") or "订金已付"
        elif stage == "S7":
            status = "已取消"
        elif stage == "S2":
            status = "互动未推进"
        address = " · ".join(part for part in [row.get("city"), row.get("market")] if part) or "—"
        people.append({
            "customer_id": row["LeadId"],
            "viking_id": row["viking_id"],
            "phone_mask": mask_phone(row.get("mobile_phone")),
            "email_mask": "—",
            "address": address,
            "category_id": cat,
            "category": f"{cat} {CATS[cat - 1]}",
            "stage_pred": stage,
            "status_text": status,
            "alert_text": alert,
            "city": row.get("city"),
            "segment_tag": row.get("segment_tag"),
            "age_group": row.get("age_group"),
            "channel": row.get("channel"),
            "ml_propensity_prob": row.get("ml_propensity_prob"),
            "last_event": row.get("last_event"),
        })
    return {
        "source": f"s3://{BUCKET}/Demo/",
        "analyzed_at": datetime.now(CST).isoformat(),
        "rows": people,
        "stages": [{"stage": stage, "count": count} for stage, count in stage_counts],
        "categories": [
            {"category_id": int(category_id), "category": f"{int(category_id)} {CATS[int(category_id) - 1]}", "count": count}
            for category_id, count in counts
        ],
        "fields": {
            "viking_id": "Dim_Lead_ML.white_id / LeadId",
            "phone": "Dim_Lead_ML.mobile_phone",
            "address": "Dim_Lead_ML.city + dim_passenger_ML.market",
            "stage": "Dim_Lead_ML.stage_pred / fact_customer_journey_ML.journey_stage_pred",
            "status": "Dim_Lead_ML.status_text",
            "category": "stage_pred, segment_tag, ncr_risk_score, dim_pre_quote_ML, complaint_log__c_ML",
            "alert": "dim_pre_quote_ML.quote_48h_followup_flag, payment status, dim_task_all_ML.task_recommended_action",
        },
    }


def arg(name, default=""):
    if name in sys.argv:
        index = sys.argv.index(name)
        if index + 1 < len(sys.argv):
            return sys.argv[index + 1]
    return default


def query_cached(path, stage, category, sort_alert, q="", page=1, page_size=20):
    con = duckdb.connect()
    con.execute(f"CREATE TEMP TABLE enriched AS SELECT * FROM read_parquet('{path}')")
    counts = con.execute(f"""
      SELECT {category_sql()} AS category_id, COUNT(*) AS count
      FROM enriched GROUP BY 1 ORDER BY 1
    """).fetchall()
    stage_counts = con.execute("""
      SELECT COALESCE(stage_pred, 'S1') AS stage, COUNT(*) AS count
      FROM enriched GROUP BY 1 ORDER BY 1
    """).fetchall()
    where = ["COALESCE(mobile_phone, '') <> ''"]
    params = []
    if stage:
        where.append("stage_pred = ?")
        params.append(stage)
    if category:
        where.append(f"{category_sql()} = ?")
        params.append(int(category))
    if q:
        where.append("(LOWER(COALESCE(viking_id, '')) LIKE ? OR LOWER(COALESCE(LeadId, '')) LIKE ? OR LOWER(COALESCE(city, '')) LIKE ?)")
        like = f"%{q.lower()}%"
        params.extend([like, like, like])
    order = "CAST(COALESCE(ncr_risk_score, '0') AS DOUBLE) DESC, CAST(COALESCE(ml_propensity_prob, '0') AS DOUBLE) DESC" if sort_alert else "stage_pred, LeadId"
    filtered = f"""
      SELECT *, {category_sql()} AS category_id
      FROM enriched
      WHERE {' AND '.join(where)}
    """
    total = con.execute(f"SELECT COUNT(*) FROM ({filtered})", params).fetchone()[0]
    page = max(1, int(page or 1))
    page_size = min(50, max(1, int(page_size or 20)))
    pages = max(1, (int(total) + page_size - 1) // page_size)
    if page > pages:
        page = pages
    offset = (page - 1) * page_size
    rows = con.execute(f"""
      SELECT * FROM ({filtered})
      ORDER BY {order}
      LIMIT {page_size} OFFSET {offset}
    """, params).fetchall()
    cols = [d[0] for d in con.description]
    con.close()
    return counts, stage_counts, [dict(zip(cols, raw)) for raw in rows], {
        "total": int(total),
        "page": page,
        "pages": pages,
        "page_size": page_size,
        "shown": len(rows),
    }


def present(counts, stage_counts, rows, stamp, cache_state, paging):
    people = []
    for row in rows:
        cat = int(row["category_id"] or 2)
        stage = row.get("stage_pred") or row.get("journey_stage") or "S1"
        status = row.get("status_text") or "—"
        if row.get("quote_follow") in (1, "1"):
            alert = "48 小时后失效"
        elif stage == "S7":
            alert = "舱位已释放"
        elif stage == "S5":
            alert = "尾款未付"
        elif stage == "S6":
            alert = "护照页未回"
        elif stage == "S2":
            alert = "空窗超过 30 天"
        elif stage == "S4":
            alert = "报价待确认"
        elif stage == "S3":
            alert = "还没有报价 → 推送方案"
        elif row.get("segment_tag") in ("Past Pax", "Previous Buyer"):
            alert = "老客问新航线 → 不新建档"
        elif row.get("task_action"):
            alert = row["task_action"]
        else:
            alert = "今日留资 → 首次跟进"
        if stage == "S4" and row.get("quote_hit") in (1, "1"):
            status = "报价已读"
        elif stage == "S5":
            status = row.get("payment_status") or "订金已付"
        elif stage == "S7":
            status = "已取消"
        elif stage == "S2":
            status = "互动未推进"
        elif stage == "S6":
            status = "履约在途"
        elif stage == "S3":
            status = "资格已过"
        elif stage == "S1" and status == "New":
            status = "今日留资"
        address = " · ".join(part for part in [row.get("city"), row.get("market")] if part) or "—"
        people.append({
            "customer_id": row["LeadId"],
            "viking_id": row["viking_id"],
            "phone_mask": mask_phone(row.get("mobile_phone")),
            "email_mask": "—",
            "address": address,
            "category_id": cat,
            "category": f"{cat} {CATS[cat - 1]}",
            "stage_pred": stage,
            "status_text": status,
            "alert_text": alert,
            "city": row.get("city"),
            "segment_tag": row.get("segment_tag"),
            "age_group": row.get("age_group"),
            "channel": row.get("channel"),
            "ml_propensity_prob": row.get("ml_propensity_prob"),
            "last_event": row.get("last_event"),
        })
    return {
        "source": f"s3://{BUCKET}/Demo/",
        "analyzed_at": datetime.now(CST).isoformat(),
        "fingerprint": stamp,
        "cache": cache_state,
        "rows": people,
        "total": paging["total"],
        "page": paging["page"],
        "pages": paging["pages"],
        "page_size": paging["page_size"],
        "shown": paging["shown"],
        "stages": [{"stage": stage, "count": count} for stage, count in stage_counts],
        "categories": [
            {"category_id": int(category_id), "category": f"{int(category_id)} {CATS[int(category_id) - 1]}", "count": count}
            for category_id, count in counts
        ],
        "fields": {
            "viking_id": "Demo/Dim_Lead_ML.white_id",
            "phone": "Demo/Dim_Lead_ML.mobile_phone",
            "address": "Demo/Dim_Lead_ML.city + Demo/dim_passenger_ML.market",
            "stage": "Demo/Dim_Lead_ML.stage_pred",
            "status": "Demo/Dim_Lead_ML.status_text",
            "category": "stage_pred, segment_tag, ncr_risk_score, Demo/dim_pre_quote_ML, Demo/complaint_log__c_ML",
            "alert": "Demo/dim_pre_quote_ML.quote_48h_followup_flag and payment_status",
        },
    }


def main():
    refresh = "--refresh" in sys.argv
    stage = arg("--stage")
    category = arg("--category")
    sort_alert = "--sort-alert" in sys.argv
    q = arg("--q")
    page = arg("--page", "1")
    page_size = arg("--page-size", "20")
    cache = os.environ.get("VIKING_CRM_CACHE", "")
    parquet = os.environ.get("VIKING_CRM_PARQUET", "")
    stamp = fingerprint()
    stamp_path = f"{parquet}.stamp" if parquet else ""
    ready = parquet and os.path.exists(parquet) and os.path.exists(stamp_path) and open(stamp_path, encoding="utf-8").read() == stamp
    if not ready or refresh:
        con = connect()
        build(con)
        if not parquet:
            raise RuntimeError("VIKING_CRM_PARQUET is required")
        os.makedirs(os.path.dirname(parquet), exist_ok=True)
        con.execute(f"COPY enriched TO '{parquet}' (FORMAT PARQUET)")
        con.close()
        with open(stamp_path, "w", encoding="utf-8") as handle:
            handle.write(stamp)
        cache_state = "miss"
    else:
        cache_state = "hit"
    counts, stage_counts, rows, paging = query_cached(parquet, stage, category, sort_alert, q, page, page_size)
    print(json.dumps(present(counts, stage_counts, rows, stamp, cache_state, paging), ensure_ascii=False))


if __name__ == "__main__":
    main()
