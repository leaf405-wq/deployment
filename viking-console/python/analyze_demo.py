#!/usr/bin/env python3
"""Read s3://viking-dbx-s3/Demo/ result tables and summarize the new fields for the console."""

import json
import os
import sys
from datetime import datetime, timezone, timedelta

import boto3
import duckdb
from botocore.config import Config

BUCKET = os.environ.get("VIKING_S3_BUCKET", "viking-dbx-s3")
ENDPOINT = os.environ.get("VIKING_S3_ENDPOINT", "s3.cn-northwest-1.amazonaws.com.cn").replace("https://", "").replace("http://", "").strip("/")
REGION = os.environ.get("AWS_DEFAULT_REGION", "cn-northwest-1")
CST = timezone(timedelta(hours=8))

ML_FILES = [
    "Dim_Lead_ML.csv",
    "kaptiotravel__itinerary__c_ML.csv",
    "dim_task_all_ML.csv",
    "lead_tracking_ML.csv",
    "fact_aliyun_cdr_detail_ML.csv",
    "fact_customer_journey_ML.csv",
    "fact_wechat_user_interaction_ML.csv",
    "fact_wecom_customer_action_ML.csv",
    "dim_passenger_ML.csv",
    "dim_coupon_ML.csv",
    "payment_application__c_ML.csv",
    "dim_event_ML.csv",
    "complaint_log__c_ML.csv",
    "dim_pre_quote_ML.csv",
]


def s3_client():
    key = os.environ.get("AWS_ACCESS_KEY_ID", "").strip()
    secret = os.environ.get("AWS_SECRET_ACCESS_KEY", "").strip()
    if not key or not secret:
        raise RuntimeError("Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY")
    return boto3.client(
        "s3",
        region_name=REGION,
        endpoint_url=f"https://{ENDPOINT}",
        aws_access_key_id=key,
        aws_secret_access_key=secret,
        config=Config(s3={"addressing_style": "virtual"}, retries={"max_attempts": 8}),
    )


def list_demo(s3):
    objects = []
    token = None
    while True:
        kwargs = {"Bucket": BUCKET, "Prefix": "Demo/"}
        if token:
            kwargs["ContinuationToken"] = token
        resp = s3.list_objects_v2(**kwargs)
        for item in resp.get("Contents") or []:
            if item["Key"].endswith("/"):
                continue
            objects.append(
                {
                    "key": item["Key"],
                    "size": item["Size"],
                    "etag": item["ETag"].strip('"'),
                    "last_modified": item["LastModified"].astimezone(CST).isoformat(),
                }
            )
        if not resp.get("IsTruncated"):
            break
        token = resp.get("NextContinuationToken")
    return objects


def fingerprint(objects):
    return "|".join(f"{o['key']}:{o['etag']}:{o['size']}" for o in objects)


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


def rows(con, sql):
    cur = con.execute(sql)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


def one(con, sql):
    found = rows(con, sql)
    return found[0] if found else {}


def analyze(objects):
    present = {o["key"].split("/")[-1] for o in objects}
    missing = [name for name in ML_FILES if name not in present]
    con = connect()
    lead = src("Dim_Lead_ML.csv")
    voyage = src("kaptiotravel__itinerary__c_ML.csv")
    task = src("dim_task_all_ML.csv")
    cdr = src("fact_aliyun_cdr_detail_ML.csv")
    journey = src("fact_customer_journey_ML.csv")
    event = src("dim_event_ML.csv")
    quote = src("dim_pre_quote_ML.csv")
    passenger = src("dim_passenger_ML.csv")

    lead_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS leads,
               SUM(CASE WHEN TRY_CAST(ml_propensity_prob AS DOUBLE) >= 0.75 THEN 1 ELSE 0 END) AS high,
               SUM(CASE WHEN TRY_CAST(ncr_risk_score AS DOUBLE) >= 0.6 THEN 1 ELSE 0 END) AS ncr,
               AVG(TRY_CAST(ml_propensity_prob AS DOUBLE)) AS avg_propensity,
               AVG(TRY_CAST(conv_7d_prob AS DOUBLE)) AS conv_7d,
               AVG(TRY_CAST(conv_30d_prob AS DOUBLE)) AS conv_30d,
               AVG(TRY_CAST(conv_60d_prob AS DOUBLE)) AS conv_60d,
               AVG(TRY_CAST(conv_90d_prob AS DOUBLE)) AS conv_90d,
               AVG(TRY_CAST(tenure_m01 AS DOUBLE)) AS tenure_m01,
               AVG(TRY_CAST(tenure_m06 AS DOUBLE)) AS tenure_m06,
               AVG(TRY_CAST(tenure_m12 AS DOUBLE)) AS tenure_m12,
               AVG(TRY_CAST(churn_decay_m01 AS DOUBLE)) AS churn_m01,
               AVG(TRY_CAST(churn_decay_m06 AS DOUBLE)) AS churn_m06,
               AVG(TRY_CAST(churn_decay_m12 AS DOUBLE)) AS churn_m12
        FROM {lead}
        """,
    )
    stages = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(stage_pred, ''), '未分阶段') AS stage, COUNT(*) AS count
        FROM {lead}
        GROUP BY 1
        ORDER BY 1
        """,
    )
    channels = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(channel, ''), '未知') AS channel,
               COUNT(*) AS total,
               AVG(TRY_CAST(ml_propensity_prob AS DOUBLE)) AS propensity,
               AVG(CASE WHEN stage_pred IN ('S4', 'S5', 'S6') THEN 1.0 ELSE 0 END) AS rate
        FROM {lead}
        GROUP BY 1
        HAVING COUNT(*) >= 1000
        ORDER BY total DESC
        LIMIT 8
        """,
    )
    decisions = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(ml_go_nogo, ''), '未判定') AS decision, COUNT(*) AS count
        FROM {lead}
        GROUP BY 1
        ORDER BY count DESC
        """,
    )
    propensity_bins = rows(
        con,
        f"""
        SELECT CAST(FLOOR(TRY_CAST(ml_propensity_prob AS DOUBLE) * 10) AS INTEGER) AS bin,
               COUNT(*) AS count
        FROM {lead}
        WHERE TRY_CAST(ml_propensity_prob AS DOUBLE) IS NOT NULL
        GROUP BY 1
        ORDER BY 1
        """,
    )
    segments = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(segment_tag, ''), '未分类') AS segment,
               COUNT(*) AS count,
               AVG(TRY_CAST(ml_propensity_prob AS DOUBLE)) AS propensity
        FROM {lead}
        GROUP BY 1
        ORDER BY count DESC
        LIMIT 8
        """,
    )
    tenure = one(
        con,
        f"""
        SELECT
          {", ".join(f"AVG(TRY_CAST(tenure_m{i:02d} AS DOUBLE)) AS tenure_m{i:02d}" for i in range(1, 13))},
          {", ".join(f"AVG(TRY_CAST(churn_decay_m{i:02d} AS DOUBLE)) AS churn_m{i:02d}" for i in range(1, 13))}
        FROM {lead}
        """,
    )
    voyage_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS bookings,
               AVG(TRY_CAST(forecast_ncr_by_pax_7d AS DOUBLE)) AS ncr_7d,
               AVG(TRY_CAST(forecast_ncr_by_pax_30d AS DOUBLE)) AS ncr_30d,
               AVG(TRY_CAST(forecast_ncr_by_pax_60d AS DOUBLE)) AS ncr_60d,
               AVG(TRY_CAST(forecast_ncr_by_pax_90d AS DOUBLE)) AS ncr_90d,
               AVG(TRY_CAST(vessel_inv_occupancy_pct AS DOUBLE)) AS occupancy,
               AVG(TRY_CAST(px_elast_coeff AS DOUBLE)) AS elasticity,
               SUM(TRY_CAST(vessel_inv_sold_cabin AS DOUBLE)) AS sold,
               SUM(TRY_CAST(vessel_inv_available_cabin AS DOUBLE)) AS available
        FROM {voyage}
        """,
    )
    voyage_series = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(sailing_date, ''), '') AS sailing_date,
               AVG(TRY_CAST(forecast_ncr_by_pax_7d AS DOUBLE)) AS ncr_7d,
               AVG(TRY_CAST(forecast_ncr_by_pax_30d AS DOUBLE)) AS ncr_30d,
               AVG(TRY_CAST(forecast_ncr_by_pax_60d AS DOUBLE)) AS ncr_60d,
               AVG(TRY_CAST(forecast_ncr_by_pax_90d AS DOUBLE)) AS ncr_90d,
               AVG(TRY_CAST(vessel_inv_occupancy_pct AS DOUBLE)) AS occupancy
        FROM {voyage}
        WHERE sailing_date IS NOT NULL AND sailing_date <> '' AND sailing_date <> 'null'
        GROUP BY 1
        ORDER BY 1 DESC
        LIMIT 12
        """,
    )
    task_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS tasks,
               SUM(CASE WHEN TRY_CAST(task_conversion_prob AS DOUBLE) >= 0.7 THEN 1 ELSE 0 END) AS high,
               AVG(TRY_CAST(task_priority_score AS DOUBLE)) AS avg_priority
        FROM {task}
        """,
    )
    task_bins = rows(
        con,
        f"""
        SELECT CAST(FLOOR(TRY_CAST(task_conversion_prob AS DOUBLE) * 10) AS INTEGER) AS bin,
               COUNT(*) AS count
        FROM {task}
        WHERE TRY_CAST(task_conversion_prob AS DOUBLE) IS NOT NULL
        GROUP BY 1
        ORDER BY 1
        """,
    )
    call_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS calls,
               AVG(TRY_CAST(connected AS DOUBLE)) AS connect_rate,
               AVG(TRY_CAST(call_intent_prob AS DOUBLE)) AS intent,
               AVG(TRY_CAST(sentiment_score AS DOUBLE)) AS sentiment
        FROM {cdr}
        """,
    )
    journey_stages = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(journey_stage_pred, ''), '未分阶段') AS stage, COUNT(*) AS count
        FROM {journey}
        GROUP BY 1
        ORDER BY 1
        """,
    )
    events = rows(
        con,
        f"""
        SELECT COALESCE(NULLIF(Name, ''), Id) AS title,
               TRY_CAST(event_beta_signed AS DOUBLE) AS beta,
               TRY_CAST(event_confidence AS DOUBLE) AS confidence,
               TRY_CAST(event_impact_ncr_ek AS DOUBLE) AS ncr_impact
        FROM {event}
        ORDER BY ABS(TRY_CAST(event_beta_signed AS DOUBLE)) DESC NULLS LAST
        LIMIT 12
        """,
    )
    quote_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS quotes,
               AVG(TRY_CAST(quote_conv_prob AS DOUBLE)) AS conv,
               SUM(CASE WHEN quote_go_nogo = 'GO' THEN 1 ELSE 0 END) AS go_count
        FROM {quote}
        """,
    )
    passenger_kpi = one(
        con,
        f"""
        SELECT COUNT(*) AS passengers,
               AVG(TRY_CAST(pax_churn_prob AS DOUBLE)) AS churn,
               AVG(TRY_CAST(pax_ncr_pred_eur AS DOUBLE)) AS ncr
        FROM {passenger}
        """,
    )
    con.close()

    def num(value):
        try:
            return None if value is None else float(value)
        except (TypeError, ValueError):
            return None

    return {
        "source": f"s3://{BUCKET}/Demo/",
        "analyzed_at": datetime.now(CST).isoformat(),
        "fingerprint": fingerprint(objects),
        "objects": objects,
        "missing": missing,
        "kpis": {
            "leads": int(lead_kpi.get("leads") or 0),
            "high": int(lead_kpi.get("high") or 0),
            "ncr": int(lead_kpi.get("ncr") or 0),
            "avg_propensity": num(lead_kpi.get("avg_propensity")),
            "connect_rate": num(call_kpi.get("connect_rate")),
            "calls": int(call_kpi.get("calls") or 0),
            "tasks": int(task_kpi.get("tasks") or 0),
            "task_high": int(task_kpi.get("high") or 0),
            "quotes": int(quote_kpi.get("quotes") or 0),
            "quote_conv": num(quote_kpi.get("conv")),
            "passengers": int(passenger_kpi.get("passengers") or 0),
            "passenger_churn": num(passenger_kpi.get("churn")),
            "occupancy": num(voyage_kpi.get("occupancy")),
            "sold_cabins": num(voyage_kpi.get("sold")),
            "available_cabins": num(voyage_kpi.get("available")),
        },
        "windows": [
            {"window": 7, "rate": num(lead_kpi.get("conv_7d"))},
            {"window": 30, "rate": num(lead_kpi.get("conv_30d"))},
            {"window": 60, "rate": num(lead_kpi.get("conv_60d"))},
            {"window": 90, "rate": num(lead_kpi.get("conv_90d"))},
        ],
        "forecast": [
            {"window": 7, "ncr": num(voyage_kpi.get("ncr_7d"))},
            {"window": 30, "ncr": num(voyage_kpi.get("ncr_30d"))},
            {"window": 60, "ncr": num(voyage_kpi.get("ncr_60d"))},
            {"window": 90, "ncr": num(voyage_kpi.get("ncr_90d"))},
        ],
        "stages": stages,
        "channels": channels,
        "decisions": decisions,
        "propensity_bins": propensity_bins,
        "segments": segments,
        "tenure": [num(tenure.get(f"tenure_m{i:02d}")) for i in range(1, 13)],
        "churn": [num(tenure.get(f"churn_m{i:02d}")) for i in range(1, 13)],
        "voyage_series": list(reversed(voyage_series)),
        "task_bins": task_bins,
        "journey_stages": journey_stages,
        "events": events,
        "call_intent": num(call_kpi.get("intent")),
        "elasticity": num(voyage_kpi.get("elasticity")),
    }


def main():
    refresh = "--refresh" in sys.argv
    cache = os.environ.get("VIKING_DEMO_CACHE", "")
    s3 = s3_client()
    objects = list_demo(s3)
    stamp = fingerprint(objects)
    if cache and os.path.exists(cache) and not refresh:
        cached = json.loads(open(cache, encoding="utf-8").read())
        if cached.get("fingerprint") == stamp:
            cached["cache"] = "hit"
            print(json.dumps(cached, ensure_ascii=False))
            return
    result = analyze(objects)
    result["cache"] = "miss"
    if cache:
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        with open(cache, "w", encoding="utf-8") as handle:
            json.dump(result, handle, ensure_ascii=False)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
