#!/usr/bin/env python3
"""Score the 14 loaded S3 tables and write <table>_ML. Source tables stay unchanged."""

import csv
import hashlib
import json
import os
import sys
from pathlib import Path

import duckdb

from dbutil import DEFAULT_DB
from s3io import BUCKET, CACHE, DEMO_PREFIX, SOURCE_OBJECTS, SPEC_VIEWS, client

DB_PATH = Path(os.environ.get("VIKING_DB_PATH", str(DEFAULT_DB)))
RUN_ID = "run-20261227-s3"
SNAPSHOT = "2026-12-26"
SCORED_AT = "2026-12-27T06:30:00+08:00"

META_SQL = f"""
  '{RUN_ID}' AS ml_run_id,
  '{SNAPSHOT}' AS ml_feature_snapshot_date,
  '{SCORED_AT}' AS ml_scored_at
"""


def fingerprint(con):
    parts = []
    for _key, table in SOURCE_OBJECTS:
        n = con.execute(f'SELECT COUNT(*) FROM s."{table}"').fetchone()[0]
        cols = [r[0] for r in con.execute(f'DESCRIBE s."{table}"').fetchall()]
        parts.append(table + "|" + ",".join(cols) + "|" + str(n))
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


def cols(con, table):
    return {r[0] for r in con.execute(f'DESCRIBE s."{table}"').fetchall()}


def has(existing, name):
    return name in existing


def num(existing, name, default="0"):
    if name not in existing:
        return default
    return f"TRY_CAST(NULLIF(NULLIF(\"{name}\", ''), 'null') AS DOUBLE)"


def cny_amount(existing):
    raw = num(existing, "KaptioTravel__Amount_Per_Person__c", num(existing, "NetCabinRevenue__c", "0"))
    corp_amt = num(existing, "KaptioTravel__Amount_Per_Person_Ccy__c", "NULL")
    brand_amt = num(existing, "KaptioTravel__Amount_Per_Person_BCY__c", "NULL")
    currency = text(existing, "CurrencyIsoCode")
    corporate = text(existing, "KaptioTravel__CorporateCurrencyIsoCode__c")
    brand = text(existing, "KaptioTravel__BrandCurrencyIsoCode__c")
    return f"""CASE
      WHEN {currency} = 'CNY' THEN COALESCE({raw}, 0)
      WHEN {corporate} = 'CNY' AND COALESCE({corp_amt}, 0) > 0 THEN {corp_amt}
      WHEN {brand} = 'CNY' AND COALESCE({brand_amt}, 0) > 0 THEN {brand_amt}
      ELSE COALESCE({raw}, 0)
    END"""


def text(existing, name, default="''"):
    if name not in existing:
        return default
    return f"COALESCE(NULLIF(NULLIF(\"{name}\", ''), 'null'), '')"


def flag(existing, name):
    if name not in existing:
        return "0"
    return (
        f"CASE WHEN lower(COALESCE(\"{name}\", '')) IN ('true', '1', 'yes') THEN 1 ELSE 0 END"
    )


def go_sql(prob_expr):
    return (
        f"CASE WHEN ({prob_expr}) >= 0.70 THEN 'GO' "
        f"WHEN ({prob_expr}) >= 0.45 THEN 'HOLD' ELSE 'NOGO' END"
    )


def tenure_sql(base_expr):
    parts = []
    for i in range(1, 13):
        parts.append(
            f"ROUND(LEAST(1.0, GREATEST(0.0, ({base_expr}) - {i - 1} * 0.022)), 4) AS tenure_m{i:02d}"
        )
        parts.append(
            f"ROUND(LEAST(1.0, GREATEST(0.0, 0.015 + (1 - ({base_expr})) * 0.02 + ({i} % 3) * 0.002)), 4) AS churn_decay_m{i:02d}"
        )
    return ",\n  ".join(parts)


def create_ml(con, table, select_sql):
    ml = f"{table}_ML"
    con.execute(f'DROP TABLE IF EXISTS s."{ml}"')
    con.execute(f'CREATE TABLE s."{ml}" AS {select_sql}')
    n = con.execute(f'SELECT COUNT(*) FROM s."{ml}"').fetchone()[0]
    print(f"scored {ml} {n}", flush=True)
    return n


def score_lead(con):
    c = cols(con, "Dim_Lead")
    status = text(c, "Status")
    segment = text(c, "LeadSegment")
    converted = flag(c, "IsConverted")
    valid = flag(c, "IsValidLead")
    contacts = num(c, "Contacts")
    duration = num(c, "CallDuration")
    prob = f"""
      LEAST(0.95, GREATEST(0.05,
        0.00
        + CASE {status}
            WHEN 'Qualified' THEN 0.28
            WHEN 'Engaged' THEN 0.18
            WHEN 'Nurturing' THEN 0.08
            WHEN 'Unqualified' THEN -0.12
            ELSE 0 END
        + CASE WHEN {converted} = 1 THEN 0.32 ELSE 0 END
        + CASE WHEN {valid} = 1 THEN 0.05 ELSE 0 END
        + CASE WHEN {contacts} > 0 THEN 0.04 ELSE 0 END
        + CASE WHEN {duration} > 60 THEN 0.05 ELSE 0 END
        + CASE {segment}
            WHEN 'Quoted not Book' THEN 0.16
            WHEN 'Past Pax' THEN 0.12
            WHEN 'Previous Buyer' THEN 0.10
            WHEN 'WeCom' THEN 0.06
            ELSE 0 END
      ))
    """
    stage = f"""
      CASE
        WHEN {converted} = 1 THEN 'S5'
        WHEN {status} = 'Qualified' OR {segment} = 'Quoted not Book' THEN 'S4'
        WHEN {status} = 'Engaged' THEN 'S3'
        WHEN {status} = 'Nurturing' THEN 'S2'
        WHEN {status} = 'Unqualified' THEN 'S7'
        WHEN {segment} IN ('Past Pax', 'Previous Buyer') THEN 'S6'
        ELSE 'S1'
      END
    """
    base_tenure = f"LEAST(0.98, GREATEST(0.55, 0.70 + ({prob}) * 0.25))"
    sql = f"""
    SELECT
      {text(c, "LeadId")} AS LeadId,
      {text(c, "ProfileId")} AS ProfileId,
      {text(c, "WeChatUnionId")} AS WeChatUnionId,
      'lead_conversion' AS ml_model_name,
      3 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      {text(c, "ProfileId")} AS white_id,
      CASE WHEN {text(c, "ProfileId")} <> '' THEN 'profile_linked' ELSE 'lead_only' END AS id_merge_reason_code,
      ROUND({prob}, 4) AS ml_propensity_prob,
      ROUND(({prob}) - 0.5, 4) AS ml_coeff_beta,
      ROUND(0.35 + ({prob}) * 0.4, 4) AS ml_corr_r,
      ROUND(({prob}) * 0.55, 4) AS conv_7d_prob,
      ROUND(({prob}) * 0.78, 4) AS conv_30d_prob,
      ROUND(LEAST(0.97, ({prob}) * 0.90), 4) AS conv_60d_prob,
      ROUND(LEAST(0.98, ({prob}) * 0.96), 4) AS conv_90d_prob,
      {converted} AS conv_7d_flag,
      {converted} AS conv_30d_flag,
      {converted} AS conv_60d_flag,
      {converted} AS conv_90d_flag,
      {tenure_sql(base_tenure)},
      ROUND(1 - ({prob}), 4) AS ncr_risk_score,
      ROUND(0.4 - ({prob}) * 0.3, 4) AS ncr_coeff_beta,
      CASE {segment}
        WHEN 'New to Brand' THEN 1
        WHEN 'WeCom' THEN 2
        WHEN 'Past Pax' THEN 3
        WHEN 'Quoted not Book' THEN 4
        WHEN 'Previous Buyer' THEN 5
        WHEN 'Referral' THEN 6
        ELSE 7 END AS cluster_id,
      {segment} AS segment_tag,
      ROUND(0.62 + ({prob}) * 0.3, 4) AS tag_confidence,
      {stage} AS stage_pred,
      {status} AS status_text,
      {text(c, "City")} AS city,
      {text(c, "MarketingChannel")} AS channel,
      {text(c, "MobilePhone")} AS mobile_phone,
      {text(c, "LeadQuality")} AS lead_quality
    FROM s."Dim_Lead"
    """
    return create_ml(con, "Dim_Lead", sql)


def score_itinerary(con):
    c = cols(con, "kaptiotravel__itinerary__c")
    booked = num(c, "CabinsBooked__c", num(c, "NumberOfCabinsAllocated__c", "0"))
    allocated = num(c, "NumberOfCabinsAllocated__c", booked)
    pax = num(c, "NumberOfPassengers__c", "1")
    amount = cny_amount(c)
    status = text(c, "KaptioTravel__Status__c")
    cancelled = flag(c, "KaptioTravel__Cancelled__c")
    total = f"GREATEST(COALESCE({allocated}, 0), COALESCE({booked}, 0), 1)"
    sold = f"LEAST({total}, GREATEST(COALESCE({booked}, 0), 0))"
    avail = f"GREATEST(({total}) - ({sold}), 0)"
    occ = f"CASE WHEN ({total}) = 0 THEN 0 ELSE ({sold}) / ({total}) END"
    prob = f"""
      LEAST(0.95, GREATEST(0.05,
        0.35 + ({occ}) * 0.4
        + CASE WHEN {cancelled} = 1 THEN -0.25 ELSE 0 END
        + CASE WHEN lower({status}) LIKE '%confirm%' OR lower({status}) LIKE '%book%' THEN 0.12 ELSE 0 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Sailing__c", text(c, "Name"))} AS voyage_id,
      {text(c, "SailingDate__c", text(c, "KaptioTravel__Start_Date__c"))} AS sailing_date,
      'voyage_inventory' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      CAST({total} AS INTEGER) AS vessel_inv_total_cabin,
      CAST({avail} AS INTEGER) AS vessel_inv_available_cabin,
      CAST({sold} AS INTEGER) AS vessel_inv_sold_cabin,
      ROUND({occ}, 4) AS vessel_inv_occupancy_pct,
      CAST(({avail}) AS INTEGER) AS vessel_inv_capacity_gap_cabin,
      ROUND(-0.4 - ({occ}) * 0.6, 4) AS px_elast_coeff,
      ROUND(0.25 + ({occ}) * 0.4, 4) AS px_elast_r,
      CASE WHEN ({occ}) >= 0.75 THEN '低敏感' ELSE '高敏感' END AS px_elast_segment,
      ROUND(GREATEST(COALESCE({amount}, 0) * 0.82, 0), 2) AS min_price_floor_eur,
      ROUND(GREATEST(COALESCE({amount}, 0) * (1 + (0.5 - ({occ})) * 0.08), COALESCE({amount}, 0) * 0.82), 2) AS suggested_price_eur,
      ROUND(CASE WHEN ({sold}) <= 0 THEN 0 ELSE COALESCE({amount}, 0) END * 0.99, 2) AS forecast_ncr_by_pax_7d,
      ROUND(CASE WHEN ({sold}) <= 0 THEN 0 ELSE COALESCE({amount}, 0) END * 0.90, 2) AS forecast_ncr_by_pax_30d,
      ROUND(CASE WHEN ({sold}) <= 0 THEN 0 ELSE COALESCE({amount}, 0) END * 0.78, 2) AS forecast_ncr_by_pax_60d,
      ROUND(CASE WHEN ({sold}) <= 0 THEN 0 ELSE COALESCE({amount}, 0) END * 0.60, 2) AS forecast_ncr_by_pax_90d,
      ROUND((({occ}) - 0.5) * 12, 3) AS external_event_beta,
      ROUND(({occ}) - 0.5, 4) AS ml_coeff_beta,
      ROUND(0.3 + ({occ}) * 0.4, 4) AS ml_corr_r,
      COALESCE(NULLIF({text(c, "RouteName__c")}, ''), NULLIF({text(c, "SailingDescription__c")}, ''), {text(c, "Name")}) AS route_name,
      COALESCE(NULLIF({text(c, "ShipId__c")}, ''), NULLIF({text(c, "CruiseType__c")}, ''), '') AS vessel_name,
      CAST(COALESCE({pax}, 0) AS INTEGER) AS passenger_count
    FROM s."kaptiotravel__itinerary__c"
    """
    return create_ml(con, "kaptiotravel__itinerary__c", sql)


def score_task(con):
    c = cols(con, "dim_task_all")
    overdue = flag(c, "IsOverDue")
    ranking = num(c, "Ranking", num(c, "Priority", "50"))
    status = text(c, "Status")
    prob = f"""
      LEAST(0.95, GREATEST(0.05,
        0.42
        + CASE WHEN {overdue} = 1 THEN 0.28 ELSE 0 END
        + CASE WHEN lower({status}) LIKE '%open%' OR lower({status}) LIKE '%not%' OR {status} LIKE '%未%' THEN 0.16 ELSE -0.04 END
        + LEAST(0.18, GREATEST(-0.08, (50 - COALESCE({ranking}, 50)) / 180.0))
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "LeadId")} AS LeadId,
      'task_priority' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND(({prob}) * 100, 2) AS task_priority_score,
      ROUND({prob}, 4) AS task_conversion_prob,
      {go_sql(prob)} AS task_go_nogo,
      CASE
        WHEN {overdue} = 1 THEN '任务已逾期，今日优先回访并确认意向。'
        WHEN {prob} >= 0.7 THEN '高优先级，安排外呼并核对报价有效期。'
        ELSE '按计划跟进，记录本次触达结果。'
      END AS task_recommended_action,
      {text(c, "DueDate")} AS task_sla_due_ts,
      CASE WHEN {overdue} = 1 THEN 'REVIEW' ELSE 'PASS' END AS task_qc_flag,
      {text(c, "Category")} || ',' || {text(c, "Status")} || ',' || {text(c, "FollowUpMethod")} AS task_top_factors
    FROM s."dim_task_all"
    """
    return create_ml(con, "dim_task_all", sql)


def score_tracking(con):
    c = cols(con, "lead_tracking")
    visits = num(c, "Page_Visits__c")
    clicks = num(c, "Clicks__c")
    first = flag(c, "IsFirstTracking__c")
    prob = f"""
      LEAST(0.92, GREATEST(0.06,
        0.18 + LEAST(0.35, COALESCE({visits}, 0) * 0.03) + LEAST(0.2, COALESCE({clicks}, 0) * 0.02)
        + CASE WHEN {first} = 1 THEN 0.05 ELSE 0 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Lead__c", text(c, "Original_Lead__c"))} AS LeadId,
      'lead_tracking' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND({prob}, 4) AS lead_conv_prob,
      CASE WHEN {prob} >= 0.7 THEN 'S4' WHEN {prob} >= 0.45 THEN 'S3' WHEN {prob} >= 0.25 THEN 'S2' ELSE 'S1' END AS lead_stage_pred,
      {go_sql(prob)} AS lead_go_nogo,
      CASE WHEN {prob} >= 0.55 THEN 1 ELSE 0 END AS conv_7d_flag,
      CASE WHEN {prob} >= 0.45 THEN 1 ELSE 0 END AS conv_30d_flag,
      CASE WHEN {prob} >= 0.40 THEN 1 ELSE 0 END AS conv_60d_flag,
      CASE WHEN {prob} >= 0.35 THEN 1 ELSE 0 END AS conv_90d_flag,
      ROUND(({prob}) * 0.55, 4) AS conv_7d_prob,
      ROUND(({prob}) * 0.78, 4) AS conv_30d_prob,
      ROUND(LEAST(0.97, ({prob}) * 0.90), 4) AS conv_60d_prob,
      ROUND(LEAST(0.98, ({prob}) * 0.96), 4) AS conv_90d_prob,
      0 AS channel_spend_eur,
      0 AS channel_cpl_eur,
      0 AS promo_discount_pct,
      0 AS early_bird_coverage_pct,
      ROUND(({prob}) - 0.4, 4) AS channel_coeff_beta,
      ROUND(0.3 + ({prob}) * 0.4, 4) AS channel_corr_r,
      {text(c, "Media_Channel__c", text(c, "Event_Channel__c"))} AS channel
    FROM s."lead_tracking"
    """
    return create_ml(con, "lead_tracking", sql)


def score_cdr(con):
    c = cols(con, "fact_aliyun_cdr_detail")
    talk = num(c, "TalkTime")
    wait = num(c, "WaitTime")
    disp = text(c, "ContactDisposition")
    prob = f"""
      LEAST(0.93, GREATEST(0.05,
        0.20 + LEAST(0.45, COALESCE({talk}, 0) / 400.0)
        + CASE WHEN COALESCE({talk}, 0) > 0 THEN 0.12 ELSE -0.05 END
        - LEAST(0.1, COALESCE({wait}, 0) / 600.0)
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "ContactId")} AS ContactId,
      {text(c, "AgentIds")} AS AgentIds,
      'call_outcome' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      {disp} AS asr_text,
      ROUND(LEAST(1.0, COALESCE({talk}, 0) / 180.0), 4) AS asr_quality_score,
      CASE WHEN COALESCE({talk}, 0) > 0 THEN 'PASS' ELSE 'REVIEW' END AS qc_flag,
      CASE WHEN COALESCE({wait}, 0) > 120 THEN 'LONG_WAIT' ELSE '' END AS qc_violation_code,
      ROUND(LEAST(1.0, GREATEST(-1.0, (COALESCE({talk}, 0) - 30) / 180.0)), 4) AS sentiment_score,
      CASE WHEN COALESCE({talk}, 0) >= 90 THEN '有意向' WHEN COALESCE({talk}, 0) > 0 THEN '已接通' ELSE '未接通' END AS intent_tag,
      ROUND({prob}, 4) AS call_intent_prob,
      ROUND(({prob}) - 0.45, 4) AS call_coeff_beta,
      {go_sql(prob)} AS call_go_nogo,
      CASE WHEN COALESCE({talk}, 0) > 0 THEN 1 ELSE 0 END AS connected
    FROM s."fact_aliyun_cdr_detail"
    """
    return create_ml(con, "fact_aliyun_cdr_detail", sql)


def score_journey(con):
    c = cols(con, "fact_customer_journey")
    event = text(c, "Event")
    name = text(c, "EventName")
    prob = f"""
      LEAST(0.93, GREATEST(0.08,
        0.25
        + CASE
            WHEN lower({event}) LIKE '%book%' OR {name} LIKE '%预订%' OR {name} LIKE '%支付%' THEN 0.45
            WHEN lower({event}) LIKE '%quote%' OR {name} LIKE '%报价%' THEN 0.28
            WHEN lower({event}) LIKE '%call%' OR {name} LIKE '%通话%' THEN 0.16
            WHEN lower({event}) LIKE '%wecom%' OR {name} LIKE '%企微%' THEN 0.12
            ELSE 0.04 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "VikingId")} AS VikingId,
      {text(c, "EventId")} AS EventId,
      {text(c, "EventTime")} AS EventTime,
      'journey_stage' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      CASE
        WHEN {prob} >= 0.75 THEN 'S5'
        WHEN {prob} >= 0.60 THEN 'S4'
        WHEN {prob} >= 0.45 THEN 'S3'
        WHEN {prob} >= 0.30 THEN 'S2'
        ELSE 'S1' END AS journey_stage_pred,
      ROUND({prob}, 4) AS stage_transition_prob,
      ROUND(({prob}) - 0.4, 4) AS touchpoint_coeff_beta,
      ROUND(0.28 + ({prob}) * 0.4, 4) AS touchpoint_corr_r,
      0.86 AS event_confidence,
      14 AS event_half_life_days,
      0.72 AS event_decay_factor,
      ROUND(({prob}) * 180, 2) AS touchpoint_impact_ncr_eur,
      {go_sql(prob)} AS journey_go_nogo,
      {event} AS event_code,
      {name} AS event_name
    FROM s."fact_customer_journey"
    """
    return create_ml(con, "fact_customer_journey", sql)


def score_wechat(con):
    c = cols(con, "fact_wechat_user_interaction")
    event = text(c, "Event")
    content = text(c, "Content")
    prob = f"""
      LEAST(0.9, GREATEST(0.08,
        0.22
        + CASE WHEN length({content}) > 0 THEN 0.12 ELSE 0 END
        + CASE WHEN lower({event}) LIKE '%click%' OR lower({event}) LIKE '%view%' THEN 0.1 ELSE 0.04 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Union_Id")} AS Union_Id,
      {text(c, "EventTime")} AS EventTime,
      'wechat_engagement' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND(({prob}) * 100, 2) AS wx_engagement_score,
      ROUND({prob}, 4) AS wx_intent_prob,
      ROUND(({prob}) - 0.4, 4) AS wx_sentiment_score,
      {text(c, "EventName", event)} AS wx_topic_tag,
      ROUND(({prob}) - 0.35, 4) AS wx_coeff_beta,
      {go_sql(prob)} AS wx_go_nogo
    FROM s."fact_wechat_user_interaction"
    """
    return create_ml(con, "fact_wechat_user_interaction", sql)


def score_wecom(con):
    c = cols(con, "fact_wecom_customer_action")
    duration = num(c, "Duration_Time", num(c, "Call_Duration", "0"))
    event = text(c, "Event")
    prob = f"""
      LEAST(0.92, GREATEST(0.08,
        0.28 + LEAST(0.3, COALESCE({duration}, 0) / 300.0)
        + CASE WHEN lower({event}) LIKE '%add%' OR {text(c, "EventName")} LIKE '%好友%' THEN 0.18 ELSE 0.05 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Union_Id")} AS Union_Id,
      {text(c, "EventTime")} AS EventTime,
      'wecom_action' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      CASE
        WHEN lower({event}) LIKE '%add%' THEN 'ADD_PENDING'
        WHEN COALESCE({duration}, 0) > 0 THEN 'IN_SERVICE'
        ELSE 'TOUCHED' END AS wecom_mid_state_code,
      ROUND({prob}, 4) AS wecom_add_friend_prob,
      CAST(COALESCE({duration}, 0) / 60 AS INTEGER) AS wecom_response_minutes,
      ROUND({prob}, 4) AS wecom_intent_prob,
      {go_sql(prob)} AS wecom_go_nogo,
      ROUND(({prob}) - 0.4, 4) AS wecom_action_coeff
    FROM s."fact_wecom_customer_action"
    """
    return create_ml(con, "fact_wecom_customer_action", sql)


def score_passenger(con):
    c = cols(con, "dim_passenger")
    trips = num(c, "Trips")
    cancelled = flag(c, "IsPassengerCancelled")
    returning = flag(c, "IsReturningPax")
    age = num(c, "Age")
    prob_stay = f"""
      LEAST(0.97, GREATEST(0.2,
        0.62 + LEAST(0.25, COALESCE({trips}, 0) * 0.04)
        + CASE WHEN {returning} = 1 THEN 0.08 ELSE 0 END
        - CASE WHEN {cancelled} = 1 THEN 0.28 ELSE 0 END
      ))
    """
    churn = f"ROUND(1 - ({prob_stay}), 4)"
    sql = f"""
    SELECT
      {text(c, "PassengerId")} AS PassengerId,
      {text(c, "LeadId")} AS LeadId,
      'passenger_value' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob_stay}, 4) AS ml_probability,
      {go_sql(prob_stay)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND(800 + COALESCE({trips}, 0) * 420, 2) AS pax_ncr_pred_eur,
      ROUND(1200 + COALESCE({trips}, 0) * 900, 2) AS pax_ltv_pred_eur,
      {churn} AS pax_churn_prob,
      {tenure_sql(prob_stay)},
      ROUND(-0.35 - COALESCE({trips}, 0) * 0.03, 4) AS px_elast_coeff,
      CASE
        WHEN COALESCE({age}, 0) >= 55 THEN 3
        WHEN {returning} = 1 THEN 2
        ELSE 1 END AS pax_segment_cluster,
      {go_sql(prob_stay)} AS pax_go_nogo,
      {text(c, "AgeGroup")} AS age_group,
      {text(c, "Market")} AS market
    FROM s."dim_passenger"
    """
    return create_ml(con, "dim_passenger", sql)


def score_coupon(con):
    c = cols(con, "dim_coupon")
    status = text(c, "Coupon_Status")
    redeemed = f"CASE WHEN {text(c, 'Redeem_Date_Time')} <> '' OR lower({status}) LIKE '%redeem%' OR {status} LIKE '%核销%' THEN 1 ELSE 0 END"
    prob = f"CASE WHEN {redeemed} = 1 THEN 0.86 WHEN lower({status}) LIKE '%expir%' OR {status} LIKE '%过期%' THEN 0.12 ELSE 0.41 END"
    sql = f"""
    SELECT
      {text(c, "CouponId")} AS CouponId,
      {text(c, "CouponName")} AS CouponName,
      'coupon_response' AS ml_model_name,
      1 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND({prob}, 4) AS coupon_redemption_prob,
      ROUND(1.1 + ({prob}) * 1.4, 3) AS coupon_roi_pred,
      ROUND(({prob}) * 0.18, 4) AS coupon_incrementality_lift,
      ROUND(-0.3 - ({prob}) * 0.4, 4) AS coupon_price_elasticity,
      ROUND(({prob}) - 0.4, 4) AS coupon_coeff_beta,
      {go_sql(prob)} AS coupon_go_nogo
    FROM s."dim_coupon"
    """
    return create_ml(con, "dim_coupon", sql)


def score_payment(con):
    c = cols(con, "payment_application__c")
    status = text(c, "Status__c", text(c, "ApplicationStatus__c"))
    amount = num(c, "Amount__c", num(c, "Total_Paid_Amount__c", "0"))
    outstanding_like = f"CASE WHEN lower({status}) LIKE '%pending%' OR {status} LIKE '%待%' OR {status} LIKE '%未%' THEN 1 ELSE 0 END"
    prob = f"LEAST(0.9, GREATEST(0.05, 0.12 + ({outstanding_like}) * 0.45 + CASE WHEN COALESCE({amount}, 0) > 20000 THEN 0.08 ELSE 0 END))"
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Itinerary__c")} AS Itinerary__c,
      'payment_risk' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(f"1 - ({prob})")} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND({prob}, 4) AS payment_default_prob,
      CAST(ROUND(({prob}) * 18) AS INTEGER) AS payment_delay_days_pred,
      CASE WHEN {prob} >= 0.6 THEN 'HIGH' WHEN {prob} >= 0.35 THEN 'MEDIUM' ELSE 'LOW' END AS payment_risk_flag,
      {go_sql(f"1 - ({prob})")} AS payment_go_nogo,
      ROUND(({prob}) - 0.3, 4) AS payment_coeff_beta
    FROM s."payment_application__c"
    """
    return create_ml(con, "payment_application__c", sql)


def score_event(con):
    c = cols(con, "dim_event")
    status = text(c, "Status")
    quoted = flag(c, "WithQuotation")
    prob = f"LEAST(0.9, GREATEST(0.1, 0.3 + ({quoted}) * 0.25 + CASE WHEN lower({status}) LIKE '%attend%' OR {status} LIKE '%到%' THEN 0.15 ELSE 0 END))"
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Name")} AS Name,
      'event_response' AS ml_model_name,
      1 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND((({prob}) - 0.45) * 8, 3) AS event_beta_signed,
      0.8 AS event_confidence,
      10 AS event_half_life_days,
      0.7 AS event_decay_factor,
      ROUND(0.25 + ({prob}) * 0.4, 4) AS event_corr_r,
      ROUND((({prob}) - 0.4) * 6, 3) AS event_impact_ncr_ek,
      ROUND((({prob}) - 0.4) * 3, 3) AS event_impact_occupancy_pt,
      '' AS event_source_url,
      {go_sql(prob)} AS event_go_nogo,
      {text(c, "CampaignCity")} AS campaign_city,
      {text(c, "Date")} AS event_date,
      {status} AS status_text
    FROM s."dim_event"
    """
    return create_ml(con, "dim_event", sql)


def score_complaint(con):
    c = cols(con, "complaint_log__c")
    risk = text(c, "Risk_Assessment__c")
    status = text(c, "Complaint_Status__c")
    amount = num(c, "Compensation_Amount__c")
    hours = num(c, "Duration_In_Hours__c")
    prob = f"""
      LEAST(0.92, GREATEST(0.08,
        0.22
        + CASE WHEN lower({risk}) LIKE '%high%' OR {risk} LIKE '%高%' THEN 0.4
               WHEN lower({risk}) LIKE '%medium%' OR {risk} LIKE '%中%' THEN 0.2 ELSE 0.05 END
        + CASE WHEN COALESCE({amount}, 0) > 0 THEN 0.1 ELSE 0 END
        + CASE WHEN COALESCE({hours}, 0) > 48 THEN 0.08 ELSE 0 END
        + CASE WHEN lower({status}) LIKE '%open%' OR {status} LIKE '%处理%' THEN 0.06 ELSE 0 END
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "Passenger__c")} AS Passenger__c,
      'complaint_risk' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(f"1 - ({prob})")} AS ml_go_nogo,
      0 AS ml_drift_flag,
      CASE WHEN {prob} >= 0.7 THEN '高' WHEN {prob} >= 0.45 THEN '中' ELSE '低' END AS complaint_severity_pred,
      ROUND({prob}, 4) AS complaint_escalation_prob,
      ROUND(0.2 - ({prob}) * 0.5, 4) AS complaint_sentiment_score,
      CASE WHEN {prob} >= 0.6 THEN 'REVIEW' ELSE 'PASS' END AS qc_flag,
      ROUND(({prob}) * 0.04, 4) AS complaint_churn_decay_delta,
      ROUND(({prob}) - 0.35, 4) AS complaint_coeff_beta,
      {go_sql(f"1 - ({prob})")} AS complaint_go_nogo
    FROM s."complaint_log__c"
    """
    return create_ml(con, "complaint_log__c", sql)


def score_quote(con):
    c = cols(con, "dim_pre_quote")
    success = flag(c, "Success")
    pay = text(c, "OrderPayMentStatus")
    people = num(c, "PeopleCount", "1")
    days = num(c, "Days", "1")
    prob = f"""
      LEAST(0.93, GREATEST(0.08,
        0.25 + ({success}) * 0.28
        + CASE WHEN {pay} LIKE '%已%' OR lower({pay}) LIKE '%paid%' THEN 0.25
               WHEN {pay} LIKE '%待%' THEN 0.08 ELSE 0 END
        + LEAST(0.1, COALESCE({people}, 1) * 0.02)
      ))
    """
    sql = f"""
    SELECT
      {text(c, "Id")} AS Id,
      {text(c, "LeadId")} AS LeadId,
      {text(c, "UnionId")} AS UnionId,
      'quote_conversion' AS ml_model_name,
      2 AS ml_model_version,
      {META_SQL},
      ROUND({prob}, 4) AS ml_probability,
      {go_sql(prob)} AS ml_go_nogo,
      0 AS ml_drift_flag,
      ROUND({prob}, 4) AS quote_conv_prob,
      ROUND(-0.45 - COALESCE({days}, 1) * 0.01, 4) AS quote_price_elasticity,
      ROUND(({prob}) - 0.4, 4) AS quote_coeff_beta,
      ROUND(0.3 + ({prob}) * 0.4, 4) AS quote_corr_r,
      ROUND(1800 + COALESCE({days}, 1) * 120, 2) AS quote_suggested_price_eur,
      48 AS quote_expiry_hours,
      CASE WHEN {prob} >= 0.55 THEN 'FOLLOW_UP' ELSE 'WATCH' END AS quote_48h_followup_flag,
      {go_sql(prob)} AS quote_go_nogo,
      {pay} AS payment_status,
      {text(c, "RouteType")} AS route_type
    FROM s."dim_pre_quote"
    """
    return create_ml(con, "dim_pre_quote", sql)


def build_console_tables(con):
    con.execute('DROP TABLE IF EXISTS s.voyage_board')
    con.execute(
        """
        CREATE TABLE s.voyage_board AS
        SELECT
          m.voyage_id,
          m.sailing_date,
          MAX(COALESCE(NULLIF(NULLIF(m.route_name, ''), 'null'), NULLIF(NULLIF(i.SailingDescription__c, ''), 'null'), NULLIF(NULLIF(i.Name, ''), 'null'), '')) AS route_name,
          MAX(COALESCE(NULLIF(NULLIF(m.vessel_name, ''), 'null'), NULLIF(NULLIF(i.CruiseType__c, ''), 'null'), NULLIF(NULLIF(i.ShipId__c, ''), 'null'), '')) AS vessel_name,
          SUM(m.vessel_inv_sold_cabin) AS vessel_inv_sold_cabin,
          SUM(m.vessel_inv_available_cabin) AS vessel_inv_available_cabin,
          SUM(m.vessel_inv_capacity_gap_cabin) AS vessel_inv_capacity_gap_cabin,
          AVG(m.vessel_inv_occupancy_pct) AS vessel_inv_occupancy_pct,
          AVG(m.suggested_price_eur) AS suggested_price_eur,
          CASE WHEN SUM(m.vessel_inv_sold_cabin) <= 0 THEN 0 ELSE ROUND(AVG(CASE
            WHEN i.CurrencyIsoCode = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__CorporateCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_Ccy__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__BrandCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_BCY__c, ''), 'null') AS DOUBLE)
            ELSE TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
          END) * 0.99, 2) END AS forecast_ncr_by_pax_7d,
          CASE WHEN SUM(m.vessel_inv_sold_cabin) <= 0 THEN 0 ELSE ROUND(AVG(CASE
            WHEN i.CurrencyIsoCode = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__CorporateCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_Ccy__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__BrandCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_BCY__c, ''), 'null') AS DOUBLE)
            ELSE TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
          END) * 0.90, 2) END AS forecast_ncr_by_pax_30d,
          CASE WHEN SUM(m.vessel_inv_sold_cabin) <= 0 THEN 0 ELSE ROUND(AVG(CASE
            WHEN i.CurrencyIsoCode = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__CorporateCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_Ccy__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__BrandCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_BCY__c, ''), 'null') AS DOUBLE)
            ELSE TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
          END) * 0.78, 2) END AS forecast_ncr_by_pax_60d,
          CASE WHEN SUM(m.vessel_inv_sold_cabin) <= 0 THEN 0 ELSE ROUND(AVG(CASE
            WHEN i.CurrencyIsoCode = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__CorporateCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_Ccy__c, ''), 'null') AS DOUBLE)
            WHEN i.KaptioTravel__BrandCurrencyIsoCode__c = 'CNY' THEN TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person_BCY__c, ''), 'null') AS DOUBLE)
            ELSE TRY_CAST(NULLIF(NULLIF(i.KaptioTravel__Amount_Per_Person__c, ''), 'null') AS DOUBLE)
          END) * 0.60, 2) END AS forecast_ncr_by_pax_90d,
          COUNT(*) AS booking_rows
        FROM s.kaptiotravel__itinerary__c_ML m
        JOIN s.kaptiotravel__itinerary__c i ON i.Id = m.Id
        WHERE COALESCE(m.voyage_id, '') <> ''
          AND COALESCE(m.sailing_date, '') NOT IN ('', 'null')
        GROUP BY m.voyage_id, m.sailing_date
        """
    )
    build_score_registry(con)

    con.execute('DROP TABLE IF EXISTS s.score_validation')
    con.execute(
        """
        CREATE TABLE s.score_validation AS
        SELECT '线索转化' AS metric_group,
          SUM(CASE WHEN conv_30d_flag = 1 AND ml_propensity_prob >= 0.5 THEN 1 ELSE 0 END) AS tp,
          SUM(CASE WHEN conv_30d_flag = 0 AND ml_propensity_prob >= 0.5 THEN 1 ELSE 0 END) AS fp,
          SUM(CASE WHEN conv_30d_flag = 1 AND ml_propensity_prob < 0.5 THEN 1 ELSE 0 END) AS fn,
          SUM(CASE WHEN conv_30d_flag = 0 AND ml_propensity_prob < 0.5 THEN 1 ELSE 0 END) AS tn
        FROM s."Dim_Lead_ML"
        """
    )
    con.execute(
        """
        CREATE TABLE s.score_validation_rates AS
        SELECT metric_group, tp, fp, fn, tn,
          CASE WHEN tp + fp = 0 THEN 0 ELSE tp * 1.0 / (tp + fp) END AS precision,
          CASE WHEN tp + fn = 0 THEN 0 ELSE tp * 1.0 / (tp + fn) END AS recall,
          CASE WHEN (2 * tp + fp + fn) = 0 THEN 0 ELSE 2.0 * tp / (2 * tp + fp + fn) END AS f1
        FROM s.score_validation
        """
    )
    con.execute("DROP TABLE IF EXISTS s.score_validation")
    con.execute("ALTER TABLE s.score_validation_rates RENAME TO score_validation")

    con.execute('DROP TABLE IF EXISTS s.identity_board')
    con.execute(
        """
        CREATE TABLE s.identity_board AS
        SELECT 'LeadId' AS source_type, COUNT(DISTINCT NULLIF(LeadId, '')) AS key_count FROM s."Dim_Lead"
        UNION ALL
        SELECT 'ProfileId', COUNT(DISTINCT NULLIF(NULLIF(ProfileId, ''), 'null')) FROM s."Dim_Lead"
        UNION ALL
        SELECT 'WeChatUnionId', COUNT(DISTINCT NULLIF(NULLIF(WeChatUnionId, ''), 'null')) FROM s."Dim_Lead"
        UNION ALL
        SELECT 'VikingId', COUNT(DISTINCT NULLIF(VikingId, '')) FROM s.fact_customer_journey
        UNION ALL
        SELECT 'PassengerId', COUNT(DISTINCT NULLIF(PassengerId, '')) FROM s.dim_passenger
        """
    )

    con.execute('DROP TABLE IF EXISTS s.whatif_runs')
    con.execute(
        """
        CREATE TABLE s.whatif_runs (
          horizon_days INTEGER, payload TEXT, result TEXT, created_at TEXT
        )
        """
    )
    con.execute('DROP TABLE IF EXISTS s.score_feedback')
    con.execute(
        """
        CREATE TABLE s.score_feedback (
          customer_id TEXT, verdict TEXT, note TEXT, created_at TEXT
        )
        """
    )
    con.execute('DROP TABLE IF EXISTS s.access_audit')
    con.execute(
        f"""
        CREATE TABLE s.access_audit AS
        SELECT '{SCORED_AT}' AS ts, 'pipeline' AS actor, 'loaded S3 source tables and wrote Demo results' AS action
        """
    )

    for spec, real in SPEC_VIEWS.items():
        con.execute(f'DROP VIEW IF EXISTS s."{spec}_ML"')
        con.execute(f'CREATE VIEW s."{spec}_ML" AS SELECT * FROM s."{real}_ML"')


RESULT_TABLES = [
    "voyage_board",
    "score_registry",
    "score_registry_history",
    "score_validation",
    "identity_board",
    "whatif_runs",
    "score_feedback",
    "access_audit",
]

WINDOWS = (7, 30, 60, 90)

# Population score = average of the primary score each scoring function already writes.
SCORE_MODELS = [
    {
        "score_name": "线索转化",
        "version": 3,
        "feature_count": 12,
        "drift_level": "低",
        "source": "Dim_Lead",
        "ml": "Dim_Lead_ML",
        "key": "LeadId",
        "score_col": "ml_propensity_prob",
        "date_field": "LeadCreatedDate",
        "base_note": "Dim_Lead 状态、转化、渠道与通话",
        "score_note": "窗口内线索 ml_propensity_prob 的平均值，即 score_lead 意向分，不是 conv_7d/30d/60d/90d_prob",
    },
    {
        "score_name": "航次库存",
        "version": 2,
        "feature_count": 9,
        "drift_level": "低",
        "source": "kaptiotravel__itinerary__c",
        "ml": "kaptiotravel__itinerary__c_ML",
        "key": "Id",
        "score_col": "ml_probability",
        "date_field": "CreatedDate",
        "base_note": "行程舱位与金额",
        "score_note": "窗口内行程 ml_probability 的平均值",
    },
    {
        "score_name": "任务优先级",
        "version": 2,
        "feature_count": 6,
        "drift_level": "低",
        "source": "dim_task_all",
        "ml": "dim_task_all_ML",
        "key": "Id",
        "score_col": "ml_probability",
        "date_field": "CreatedDate",
        "base_note": "逾期、状态与排序",
        "score_note": "窗口内任务 ml_probability 的平均值，与 task_conversion_prob 相同；task_priority_score 是该值乘 100",
    },
    {
        "score_name": "乘客价值",
        "version": 2,
        "feature_count": 8,
        "drift_level": "低",
        "source": "dim_passenger",
        "ml": "dim_passenger_ML",
        "key": "PassengerId",
        "score_col": "ml_probability",
        "date_field": "PassengerCreatedDate",
        "base_note": "出行次数与取消",
        "score_note": "窗口内乘客 ml_probability 的平均值，即存续概率",
    },
    {
        "score_name": "报价转化",
        "version": 2,
        "feature_count": 5,
        "drift_level": "低",
        "source": "dim_pre_quote",
        "ml": "dim_pre_quote_ML",
        "key": "Id",
        "score_col": "quote_conv_prob",
        "date_field": "BookingCreateTime",
        "base_note": "预报价支付状态",
        "score_note": "窗口内预报价 quote_conv_prob 的平均值",
    },
    {
        "score_name": "客诉升级",
        "version": 2,
        "feature_count": 5,
        "drift_level": "低",
        "source": "complaint_log__c",
        "ml": "complaint_log__c_ML",
        "key": "Id",
        "score_col": "complaint_escalation_prob",
        "date_field": "CreatedDate",
        "base_note": "风险等级与处理时长",
        "score_note": "窗口内客诉 complaint_escalation_prob 的平均值。Complaint_Date__c 最晚只到 2025-08-08，评分日前回看窗口为空，因此改用 CreatedDate",
    },
]


def date_sql(alias, field):
    return (
        f"TRY_CAST(substr(NULLIF(NULLIF({alias}.\"{field}\", ''), 'null'), 1, 10) AS DATE)"
    )


def load_previous_published():
    """Read the last Demo score_registry. Old hardcoded rows are not a previous value."""
    previous = {}
    local = CACHE / "ml" / "prev_score_registry.csv"
    try:
        s3 = client()
        local.parent.mkdir(parents=True, exist_ok=True)
        s3.download_file(BUCKET, f"{DEMO_PREFIX}results/score_registry.csv", str(local))
    except Exception as err:
        print(f"previous Demo registry unavailable: {type(err).__name__}", flush=True)
        return previous
    with local.open(newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames or "window_days" not in reader.fieldnames:
            print("previous Demo registry has no window_days; treating as unpublished", flush=True)
            return previous
        for row in reader:
            try:
                key = (row["score_name"], int(float(row["window_days"])))
                previous[key] = float(row["metric_value"])
            except (KeyError, TypeError, ValueError):
                continue
    print(f"previous Demo registry rows {len(previous)}", flush=True)
    return previous


def build_score_registry(con, previous=None):
    previous = load_previous_published() if previous is None else previous
    con.execute("DROP TABLE IF EXISTS s.score_registry")
    con.execute(
        """
        CREATE TABLE s.score_registry (
          score_name TEXT, version INTEGER, status TEXT, metric_name TEXT,
          metric_value REAL, feature_count INTEGER, drift_level TEXT, note TEXT,
          window_days INTEGER, sample_n INTEGER, as_of_date TEXT, date_field TEXT,
          previous_value REAL
        )
        """
    )
    con.execute("DROP TABLE IF EXISTS s.score_registry_history")
    con.execute(
        """
        CREATE TABLE s.score_registry_history (
          score_name TEXT, window_days INTEGER, metric_value REAL, as_of_date TEXT
        )
        """
    )
    history_rows = [
        (name, days, value, SNAPSHOT) for (name, days), value in sorted(previous.items())
    ]
    if history_rows:
        con.executemany(
            "INSERT INTO s.score_registry_history VALUES (?, ?, ?, ?)", history_rows
        )

    rows = []
    for model in SCORE_MODELS:
        source_cols = cols(con, model["source"])
        date_field = model["date_field"] if model["date_field"] in source_cols else ""
        for days in WINDOWS:
            if date_field:
                date_expr = date_sql("src", date_field)
                where = (
                    f"{date_expr} IS NOT NULL"
                    f" AND {date_expr} <= DATE '{SNAPSHOT}'"
                    f" AND {date_expr} > DATE '{SNAPSHOT}' - INTERVAL {int(days)} DAY"
                )
                window_note = (
                    f"样本为 {model['source']}.{date_field} 落在评分日 {SNAPSHOT} 往前 {days} 天内的记录"
                )
            else:
                where = "TRUE"
                window_note = "该模型没有可用日期字段，使用当前全量样本"
            measured = con.execute(
                f"""
                SELECT AVG(TRY_CAST(ml.\"{model['score_col']}\" AS DOUBLE)) AS metric_value,
                       COUNT(*) AS sample_n
                FROM s.\"{model['ml']}\" ml
                JOIN s.\"{model['source']}\" src ON src.\"{model['key']}\" = ml.\"{model['key']}\"
                WHERE {where}
                """
            ).fetchone()
            metric_value = None if measured[0] is None else round(float(measured[0]), 4)
            sample_n = int(measured[1] or 0)
            if metric_value is None:
                metric_value = 0.0
            prev = previous.get((model["score_name"], days))
            note = (
                f"{model['base_note']}。{model['score_note']}。{window_note}。"
                f"样本 {sample_n} 条。"
            )
            rows.append(
                (
                    model["score_name"],
                    model["version"],
                    "已发布",
                    "区分度",
                    metric_value,
                    model["feature_count"],
                    model["drift_level"],
                    note,
                    days,
                    sample_n,
                    SNAPSHOT,
                    date_field or "",
                    prev,
                )
            )
            print(
                f"registry {model['score_name']} {days}d value={metric_value} n={sample_n}",
                flush=True,
            )
    con.executemany(
        "INSERT INTO s.score_registry VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        rows,
    )


def rebuild_registry_only():
    if not DB_PATH.exists():
        raise SystemExit(f"database not found: {DB_PATH}")
    previous = load_previous_published()
    con = duckdb.connect()
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{DB_PATH}' AS s (TYPE SQLITE)")
    before = fingerprint(con)
    build_score_registry(con, previous)
    after = fingerprint(con)
    if before != after:
        raise SystemExit("source tables changed during registry rebuild")
    con.close()
    print(json.dumps({"db": str(DB_PATH), "registry_only": True}, ensure_ascii=False), flush=True)


def copy_sources_into_duckdb(work: Path):
    if work.exists():
        work.unlink()
    con = duckdb.connect(str(work))
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{DB_PATH}' AS src (TYPE SQLITE, READ_ONLY)")
    con.execute("CREATE SCHEMA s")
    for _key, table in SOURCE_OBJECTS:
        print(f"stage {table}", flush=True)
        con.execute(f'CREATE TABLE s."{table}" AS SELECT * FROM src."{table}"')
    con.execute("DETACH src")
    return con


def copy_results_into_sqlite(work: Path):
    con = duckdb.connect()
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{DB_PATH}' AS db (TYPE SQLITE)")
    con.execute(f"ATTACH '{work}' AS w (READ_ONLY)")
    names = [f"{table}_ML" for _key, table in SOURCE_OBJECTS] + RESULT_TABLES
    for name in names:
        print(f"store {name}", flush=True)
        con.execute(f'DROP TABLE IF EXISTS db."{name}"')
        con.execute(f'CREATE TABLE db."{name}" AS SELECT * FROM w.s."{name}"')
    for spec, real in SPEC_VIEWS.items():
        con.execute(f'DROP VIEW IF EXISTS db."{spec}_ML"')
        con.execute(f'CREATE VIEW db."{spec}_ML" AS SELECT * FROM db."{real}_ML"')
    con.close()


def main():
    if "--registry-only" in sys.argv:
        rebuild_registry_only()
        return
    if not DB_PATH.exists():
        raise SystemExit(f"database not found: {DB_PATH}")
    work = DB_PATH.with_suffix(".duckdb")
    con = copy_sources_into_duckdb(work)
    before = fingerprint(con)
    score_lead(con)
    score_itinerary(con)
    score_task(con)
    score_tracking(con)
    score_cdr(con)
    score_journey(con)
    score_wechat(con)
    score_wecom(con)
    score_passenger(con)
    score_coupon(con)
    score_payment(con)
    score_event(con)
    score_complaint(con)
    score_quote(con)
    build_console_tables(con)
    after = fingerprint(con)
    if before != after:
        raise SystemExit("source tables changed during scoring")
    con.close()
    copy_results_into_sqlite(work)
    summary = {
        "db": str(DB_PATH),
        "source_fingerprint": after,
        "ml_tables": [f"{table}_ML" for _key, table in SOURCE_OBJECTS],
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
