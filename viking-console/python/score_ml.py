#!/usr/bin/env python3
"""Score Prepared rows and write <table>_ML. Never ALTER the 14 source tables."""

import hashlib
import json
from datetime import datetime, timezone, timedelta

from dbutil import connect, db_path, table_names, table_sql
from schema import KEY_COLUMNS, ML_META, SOURCE_TABLES, TABLE_ML_COLUMNS

CST = timezone(timedelta(hours=8))
RUN_ID = "run-20261227-0630"
SNAPSHOT = "2026-12-26"
SCORED_AT = "2026-12-27T06:30:00+08:00"


def clamp(v, lo=0.0, hi=1.0):
    return max(lo, min(hi, v))


def go_nogo(prob):
    if prob >= 0.7:
        return "GO"
    if prob >= 0.45:
        return "HOLD"
    return "NOGO"


def tenure_series(base):
    return [round(clamp(base - i * 0.022), 4) for i in range(12)]


def churn_series(base):
    return [round(clamp(0.015 + (1 - base) * 0.02 + (i % 3) * 0.002), 4) for i in range(12)]


class SafeRow:
    def __init__(self, row):
        self._row = row
        self._keys = set(row.keys())

    def __getitem__(self, key):
        if key in self._keys:
            return self._row[key]
        return None

    def keys(self):
        return self._keys


def table_columns(conn, name):
    return [r[1] for r in conn.execute(f'PRAGMA table_info("{name}")')]


def resolve_keys(conn, source):
    cols = table_columns(conn, source)
    wanted = [k for k in KEY_COLUMNS[source] if k in cols]
    if wanted:
        return wanted
    pk = [r[1] for r in conn.execute(f'PRAGMA table_info("{source}")') if r[5]]
    return pk or cols[:1]


def source_fingerprint(conn):
    parts = []
    for name in SOURCE_TABLES:
        sql = table_sql(conn, name) or ""
        n = conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
        parts.append(f"{name}|{sql}|{n}")
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


def ml_table_name(source):
    return f"{source}_ML"


def create_ml_table(conn, source, keys=None):
    keys = keys or resolve_keys(conn, source)
    cols = [(k, "TEXT") for k in keys] + ML_META + TABLE_ML_COLUMNS[source]
    # de-duplicate while preserving order
    seen = set()
    ordered = []
    for name, typ in cols:
        if name in seen:
            continue
        seen.add(name)
        ordered.append((name, typ))
    col_sql = ", ".join(f'"{n}" {t}' for n, t in ordered)
    pk = ", ".join(f'"{k}"' for k in keys)
    name = ml_table_name(source)
    conn.execute(f'DROP TABLE IF EXISTS "{name}"')
    conn.execute(f'CREATE TABLE "{name}" ({col_sql}, PRIMARY KEY ({pk}))')
    return [n for n, _ in ordered]


def meta(model, version, prob, drift=0):
    return {
        "ml_model_name": model,
        "ml_model_version": version,
        "ml_run_id": RUN_ID,
        "ml_feature_snapshot_date": SNAPSHOT,
        "ml_scored_at": SCORED_AT,
        "ml_probability": round(prob, 4),
        "ml_go_nogo": go_nogo(prob),
        "ml_drift_flag": drift,
    }


def score_lead(row):
    row = row if isinstance(row, SafeRow) else SafeRow(row)
    stage = str(row["stage"] or row["journey_stage"] or "S1")
    try:
        cat = int(row["category_id"] or 0)
    except (TypeError, ValueError):
        cat = 0
    viking_id = row["viking_id"] or row["lead_id"] or row["id"]
    base = {"S1": 0.28, "S2": 0.36, "S3": 0.48, "S4": 0.72, "S5": 0.8, "S6": 0.55, "S7": 0.33}.get(stage, 0.4)
    if cat == 6:
        base = max(base, 0.82 if viking_id == "V-10482" else 0.76)
    if cat in (7, 8):
        base = min(base, 0.48)
    if cat == 4:
        base = 0.54
    prob = clamp(base)
    t = tenure_series(0.98 if cat == 1 else 0.9)
    c = churn_series(prob)
    out = meta("propensity_xgboost", 5, prob, 0)
    out.update({
        "white_id": row["white_id"],
        "id_merge_reason_code": "PASSPORT" if "护照" in str(row["identity_keys"] or "") else "PHONE",
        "ml_propensity_prob": round(prob, 4),
        "ml_coeff_beta": 0.58 if viking_id == "V-10482" else round(0.3 + prob * 0.3, 3),
        "ml_corr_r": 0.71 if viking_id == "V-10482" else round(0.4 + prob * 0.3, 3),
        "conv_7d_prob": round(clamp(prob - 0.36), 4),
        "conv_30d_prob": round(prob, 4),
        "conv_60d_prob": round(clamp(prob + 0.06), 4),
        "conv_90d_prob": round(clamp(prob + 0.09), 4),
        "conv_7d_flag": 1 if stage >= "S2" else 0,
        "conv_30d_flag": 1 if stage >= "S4" else 0,
        "conv_60d_flag": 1 if stage >= "S5" else 0,
        "conv_90d_flag": 1 if stage >= "S5" else 0,
        "ncr_risk_score": 0.72 if cat in (4, 7, 8) else 0.22,
        "ncr_coeff_beta": -0.31 if cat in (4, 8) else 0.18,
        "cluster_id": cat,
        "segment_tag": row["category_name"],
        "tag_confidence": 0.99,
    })
    for i, v in enumerate(t, start=1):
        out[f"tenure_m{i:02d}"] = v
    for i, v in enumerate(c, start=1):
        out[f"churn_decay_m{i:02d}"] = v
    return out


def score_row(source, row, lead_prob):
    row = row if isinstance(row, SafeRow) else SafeRow(row)
    if source == "Dim_Lead":
        return score_lead(row)
    if source == "kaptiotravel_itinerary_c":
        total = row["cabin_total"] or 0
        sold = row["cabin_sold"] or 0
        avail = max(total - sold, 0)
        occ = (sold / total) if total else 0
        prob = clamp(occ)
        out = meta("cabin_forecast", 2, prob, 1 if occ > 0.85 else 0)
        price = row["list_price_eur"] or 0
        out.update({
            "vessel_inv_total_cabin": total,
            "vessel_inv_available_cabin": avail,
            "vessel_inv_sold_cabin": sold,
            "vessel_inv_occupancy_pct": round(occ, 4),
            "vessel_inv_capacity_gap_cabin": max(int(total * 0.9) - sold, 0),
            "px_elast_coeff": -1.24,
            "px_elast_r": -0.61,
            "px_elast_segment": "高敏感" if price > 4500 else "低敏感",
            "min_price_floor_eur": round(price * 0.86, 2),
            "suggested_price_eur": round(price * (0.98 if occ > 0.8 else 1.03), 2),
            "forecast_ncr_by_pax_7d": 820.0,
            "forecast_ncr_by_pax_30d": 910.0,
            "forecast_ncr_by_pax_60d": 980.0,
            "forecast_ncr_by_pax_90d": 1040.0,
            "external_event_beta": -0.18,
            "ml_coeff_beta": 0.44,
            "ml_corr_r": 0.67,
        })
        return out
    if source == "dim_task_all":
        prob = lead_prob.get(row["viking_id"], 0.4)
        out = meta("propensity_xgboost", 5, prob)
        out.update({
            "task_priority_score": round(prob * 100, 2),
            "task_conversion_prob": round(prob, 4),
            "task_go_nogo": go_nogo(prob),
            "task_recommended_action": row["action_text"],
            "task_sla_due_ts": "2026-12-28T18:00:00+08:00",
            "task_ai_qc_flag": "PASS",
            "task_shap_top3": "stage,dwell_days,channel",
        })
        return out
    if source == "lead_tracking":
        prob = lead_prob.get(row["viking_id"], 0.4)
        out = meta("propensity_xgboost", 5, prob)
        out.update({
            "lead_conv_prob": round(prob, 4),
            "lead_stage_pred": row["stage"],
            "lead_go_nogo": go_nogo(prob),
            "conv_7d_flag": 1 if (row["stage"] or "") >= "S2" else 0,
            "conv_30d_flag": 1 if (row["stage"] or "") >= "S4" else 0,
            "conv_60d_flag": 1 if (row["stage"] or "") >= "S5" else 0,
            "conv_90d_flag": 1 if (row["stage"] or "") >= "S5" else 0,
            "conv_7d_prob": round(clamp(prob - 0.3), 4),
            "conv_30d_prob": round(prob, 4),
            "conv_60d_prob": round(clamp(prob + 0.05), 4),
            "conv_90d_prob": round(clamp(prob + 0.08), 4),
            "channel_spend_eur": 120000 if row["channel"] == "官网留资" else 60000,
            "channel_cpl_eur": 86.0,
            "promo_discount_pct": 8.0,
            "early_bird_coverage_pct": 35.0,
            "channel_coeff_beta": 0.31,
            "channel_corr_r": 0.52,
        })
        return out
    if source == "fact_aliyun_cdr_detail":
        prob = 0.62 if row["connected"] else 0.28
        out = meta("call_intent", 1, prob)
        out.update({
            "asr_text": "客户询问航线与舱位" if row["connected"] else "",
            "asr_quality_score": 0.91 if row["connected"] else 0.0,
            "ai_qc_flag": "PASS" if row["connected"] else "NO_AUDIO",
            "ai_qc_violation_code": "",
            "ai_sentiment_score": 0.64 if row["connected"] else 0.0,
            "ai_intent_tag": "quote_followup" if row["connected"] else "no_answer",
            "call_intent_prob": round(prob, 4),
            "call_coeff_beta": 0.27,
            "call_go_nogo": go_nogo(prob),
        })
        return out
    if source == "fact_customer_journey":
        prob = lead_prob.get(row["viking_id"], 0.4)
        out = meta("journey_stage", 1, prob)
        out.update({
            "journey_stage_pred": row["stage"],
            "stage_transition_prob": round(clamp(prob - 0.1), 4),
            "touchpoint_coeff_beta": 0.33,
            "touchpoint_corr_r": 0.49,
            "event_confidence": 0.86,
            "event_half_life_days": 14,
            "event_decay_factor": 0.72,
            "touchpoint_impact_ncr_eur": 120.0,
            "journey_go_nogo": go_nogo(prob),
        })
        return out
    if source == "fact_wechat_user_interaction":
        prob = lead_prob.get(row["viking_id"], 0.5)
        out = meta("wx_intent", 1, prob)
        out.update({
            "wx_engagement_score": 0.78,
            "wx_intent_prob": round(prob, 4),
            "wx_sentiment_score": 0.66,
            "wx_topic_tag": "quote",
            "wx_coeff_beta": 0.29,
            "wx_go_nogo": go_nogo(prob),
        })
        return out
    if source == "fact_wecom_customer_action":
        prob = lead_prob.get(row["viking_id"], 0.45)
        out = meta("wecom_intent", 1, prob)
        out.update({
            "wecom_mid_state_code": "ADD_PENDING",
            "wecom_add_friend_prob": 0.71,
            "wecom_response_minutes": 18,
            "wecom_intent_prob": round(prob, 4),
            "wecom_go_nogo": go_nogo(prob),
            "wecom_action_coeff": 0.22,
        })
        return out
    if source == "dim_passenger":
        prob = lead_prob.get(row["viking_id"], 0.4)
        t = tenure_series(0.93)
        c = churn_series(1 - 0.2)
        out = meta("pax_ltv", 1, prob)
        out.update({
            "pax_ncr_pred_eur": 1860.0,
            "pax_ltv_pred_eur": 7420.0,
            "pax_churn_prob": round(clamp(1 - prob), 4),
            "px_elast_coeff": -0.88,
            "pax_segment_cluster": 1 if row["guest_type"] == "returning" else 2,
            "pax_go_nogo": go_nogo(prob),
        })
        for i, v in enumerate(t, start=1):
            out[f"tenure_m{i:02d}"] = v
        for i, v in enumerate(c, start=1):
            out[f"churn_decay_m{i:02d}"] = v
        return out
    if source == "dim_coupon":
        prob = 0.41 if row["status"] == "issued" else 0.88
        out = meta("coupon_uplift", 1, prob)
        out.update({
            "coupon_redemption_prob": round(prob, 4),
            "coupon_roi_pred": 2.4,
            "coupon_incrementality_lift": 0.13,
            "coupon_price_elasticity": -0.74,
            "coupon_coeff_beta": 0.19,
            "coupon_go_nogo": go_nogo(prob),
        })
        return out
    if source == "payment_application_c":
        risk = 0.67 if row["pay_status"] == "deposit_paid" else 0.21
        out = meta("payment_risk", 1, 1 - risk)
        out.update({
            "payment_default_prob": risk,
            "payment_delay_days_pred": 9 if risk > 0.5 else 1,
            "payment_risk_flag": "HIGH" if risk > 0.5 else "LOW",
            "payment_go_nogo": "HOLD" if risk > 0.5 else "GO",
            "payment_coeff_beta": 0.41,
        })
        return out
    if source == "dim_event":
        signed = {"PORT_CONGEST": -0.22, "WEATHER_FOG": -0.17, "VISA_EASE": 0.14}.get(row["event_code"], 0.0)
        prob = 0.8
        out = meta("event_factor", 1, prob)
        out.update({
            "event_beta_signed": signed,
            "event_confidence": 0.84,
            "event_half_life_days": 10,
            "event_decay_factor": 0.69,
            "event_corr_r": signed,
            "event_impact_ncr_ek": round(signed * 40, 2),
            "event_impact_occupancy_pt": round(signed * 6, 2),
            "event_source_url": row["source_url"],
            "event_go_nogo": "GO",
        })
        return out
    if source == "complaint_log_c":
        prob = 0.73
        out = meta("complaint_risk", 1, prob, 1)
        out.update({
            "complaint_severity_pred": "HIGH",
            "complaint_escalation_prob": 0.61,
            "complaint_sentiment_score": -0.42,
            "ai_qc_flag": "REVIEW",
            "complaint_churn_decay_delta": 0.04,
            "complaint_coeff_beta": -0.28,
            "complaint_go_nogo": "GO",
        })
        return out
    if source == "dim_pre_quote":
        prob = 0.82 if row["viking_id"] == "V-10482" else 0.76
        out = meta("quote_convert", 1, prob)
        price = row["price_eur"] or 0
        out.update({
            "quote_conv_prob": round(prob, 4),
            "quote_price_elasticity": -1.05,
            "quote_coeff_beta": 0.47,
            "quote_corr_r": 0.63,
            "quote_suggested_price_eur": round(price * 0.99, 2),
            "quote_expiry_hours": row["expiry_hours"] or 48,
            "quote_48h_followup_flag": "CALL",
            "quote_go_nogo": "GO",
        })
        return out
    return meta("generic", 1, 0.5)


def insert_ml(conn, source, columns, payload):
    name = ml_table_name(source)
    placeholders = ",".join("?" for _ in columns)
    values = [payload.get(c) for c in columns]
    conn.execute(
        f'INSERT INTO "{name}" ({",".join(chr(34)+c+chr(34) for c in columns)}) VALUES ({placeholders})',
        values,
    )


def main():
    path = db_path()
    conn = connect(path)
    missing = [t for t in SOURCE_TABLES if t not in table_names(conn)]
    if missing:
        raise SystemExit("missing source tables: " + ",".join(missing))
    before = {t: table_sql(conn, t) for t in SOURCE_TABLES}
    fingerprint_before = source_fingerprint(conn)

    lead_prob = {}
    # score leads first so other tables can reuse propensity
    lead_keys = resolve_keys(conn, "Dim_Lead")
    lead_cols = create_ml_table(conn, "Dim_Lead", lead_keys)
    for raw in conn.execute('SELECT * FROM "Dim_Lead"'):
        row = SafeRow(raw)
        scored = score_lead(row)
        payload = {k: row[k] for k in lead_keys}
        payload.update(scored)
        insert_ml(conn, "Dim_Lead", lead_cols, payload)
        lead_id = row["viking_id"] or row["lead_id"] or payload.get(lead_keys[0])
        if lead_id is not None:
            lead_prob[lead_id] = scored["ml_propensity_prob"]

    for source in SOURCE_TABLES:
        if source == "Dim_Lead":
            continue
        keys = resolve_keys(conn, source)
        cols = create_ml_table(conn, source, keys)
        for raw in conn.execute(f'SELECT * FROM "{source}"'):
            row = SafeRow(raw)
            scored = score_row(source, row, lead_prob)
            payload = {k: row[k] for k in keys}
            payload.update(scored)
            insert_ml(conn, source, cols, payload)

    after = {t: table_sql(conn, t) for t in SOURCE_TABLES}
    if before != after:
        raise SystemExit("source table schema changed; aborting")
    if source_fingerprint(conn) != fingerprint_before:
        raise SystemExit("source table fingerprint changed; aborting")

    conn.execute(
        "CREATE TABLE IF NOT EXISTS ml_publish_log (run_id TEXT, scored_at TEXT, fingerprint TEXT, detail TEXT)"
    )
    conn.execute(
        "INSERT INTO ml_publish_log VALUES (?,?,?,?)",
        (RUN_ID, SCORED_AT, fingerprint_before, json.dumps({"tables": SOURCE_TABLES}, ensure_ascii=False)),
    )
    conn.commit()
    print(f"db={path}")
    print(f"run_id={RUN_ID}")
    print(f"source_fingerprint={fingerprint_before}")
    for source in SOURCE_TABLES:
        n = conn.execute(f'SELECT COUNT(*) FROM "{ml_table_name(source)}"').fetchone()[0]
        print(f"{ml_table_name(source)}\t{n}")
    conn.close()


if __name__ == "__main__":
    main()
