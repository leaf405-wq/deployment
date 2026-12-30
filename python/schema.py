"""Prepared 14 source tables and ML column contracts from the Viking spec."""

SOURCE_TABLES = [
    "kaptiotravel_itinerary_c",
    "Dim_Lead",
    "dim_task_all",
    "lead_tracking",
    "fact_aliyun_cdr_detail",
    "fact_customer_journey",
    "fact_wechat_user_interaction",
    "fact_wecom_customer_action",
    "dim_passenger",
    "dim_coupon",
    "payment_application_c",
    "dim_event",
    "complaint_log_c",
    "dim_pre_quote",
]

ML_META = [
    ("ml_model_name", "TEXT"),
    ("ml_model_version", "INTEGER"),
    ("ml_run_id", "TEXT"),
    ("ml_feature_snapshot_date", "TEXT"),
    ("ml_scored_at", "TEXT"),
    ("ml_probability", "REAL"),
    ("ml_go_nogo", "TEXT"),
    ("ml_drift_flag", "INTEGER"),
]

TENURE = [(f"tenure_m{i:02d}", "REAL") for i in range(1, 13)]
CHURN = [(f"churn_decay_m{i:02d}", "REAL") for i in range(1, 13)]

TABLE_ML_COLUMNS = {
    "kaptiotravel_itinerary_c": [
        ("vessel_inv_total_cabin", "INTEGER"),
        ("vessel_inv_available_cabin", "INTEGER"),
        ("vessel_inv_sold_cabin", "INTEGER"),
        ("vessel_inv_occupancy_pct", "REAL"),
        ("vessel_inv_capacity_gap_cabin", "INTEGER"),
        ("px_elast_coeff", "REAL"),
        ("px_elast_r", "REAL"),
        ("px_elast_segment", "TEXT"),
        ("min_price_floor_eur", "REAL"),
        ("suggested_price_eur", "REAL"),
        ("forecast_ncr_by_pax_7d", "REAL"),
        ("forecast_ncr_by_pax_30d", "REAL"),
        ("forecast_ncr_by_pax_60d", "REAL"),
        ("forecast_ncr_by_pax_90d", "REAL"),
        ("external_event_beta", "REAL"),
        ("ml_coeff_beta", "REAL"),
        ("ml_corr_r", "REAL"),
    ],
    "Dim_Lead": [
        ("white_id", "TEXT"),
        ("id_merge_reason_code", "TEXT"),
        ("ml_propensity_prob", "REAL"),
        ("ml_coeff_beta", "REAL"),
        ("ml_corr_r", "REAL"),
        ("conv_7d_prob", "REAL"),
        ("conv_30d_prob", "REAL"),
        ("conv_60d_prob", "REAL"),
        ("conv_90d_prob", "REAL"),
        ("conv_7d_flag", "INTEGER"),
        ("conv_30d_flag", "INTEGER"),
        ("conv_60d_flag", "INTEGER"),
        ("conv_90d_flag", "INTEGER"),
        *TENURE,
        *CHURN,
        ("ncr_risk_score", "REAL"),
        ("ncr_coeff_beta", "REAL"),
        ("cluster_id", "INTEGER"),
        ("segment_tag", "TEXT"),
        ("tag_confidence", "REAL"),
    ],
    "dim_task_all": [
        ("task_priority_score", "REAL"),
        ("task_conversion_prob", "REAL"),
        ("task_go_nogo", "TEXT"),
        ("task_recommended_action", "TEXT"),
        ("task_sla_due_ts", "TEXT"),
        ("task_ai_qc_flag", "TEXT"),
        ("task_shap_top3", "TEXT"),
    ],
    "lead_tracking": [
        ("lead_conv_prob", "REAL"),
        ("lead_stage_pred", "TEXT"),
        ("lead_go_nogo", "TEXT"),
        ("conv_7d_flag", "INTEGER"),
        ("conv_30d_flag", "INTEGER"),
        ("conv_60d_flag", "INTEGER"),
        ("conv_90d_flag", "INTEGER"),
        ("conv_7d_prob", "REAL"),
        ("conv_30d_prob", "REAL"),
        ("conv_60d_prob", "REAL"),
        ("conv_90d_prob", "REAL"),
        ("channel_spend_eur", "REAL"),
        ("channel_cpl_eur", "REAL"),
        ("promo_discount_pct", "REAL"),
        ("early_bird_coverage_pct", "REAL"),
        ("channel_coeff_beta", "REAL"),
        ("channel_corr_r", "REAL"),
    ],
    "fact_aliyun_cdr_detail": [
        ("asr_text", "TEXT"),
        ("asr_quality_score", "REAL"),
        ("ai_qc_flag", "TEXT"),
        ("ai_qc_violation_code", "TEXT"),
        ("ai_sentiment_score", "REAL"),
        ("ai_intent_tag", "TEXT"),
        ("call_intent_prob", "REAL"),
        ("call_coeff_beta", "REAL"),
        ("call_go_nogo", "TEXT"),
    ],
    "fact_customer_journey": [
        ("journey_stage_pred", "TEXT"),
        ("stage_transition_prob", "REAL"),
        ("touchpoint_coeff_beta", "REAL"),
        ("touchpoint_corr_r", "REAL"),
        ("event_confidence", "REAL"),
        ("event_half_life_days", "INTEGER"),
        ("event_decay_factor", "REAL"),
        ("touchpoint_impact_ncr_eur", "REAL"),
        ("journey_go_nogo", "TEXT"),
    ],
    "fact_wechat_user_interaction": [
        ("wx_engagement_score", "REAL"),
        ("wx_intent_prob", "REAL"),
        ("wx_sentiment_score", "REAL"),
        ("wx_topic_tag", "TEXT"),
        ("wx_coeff_beta", "REAL"),
        ("wx_go_nogo", "TEXT"),
    ],
    "fact_wecom_customer_action": [
        ("wecom_mid_state_code", "TEXT"),
        ("wecom_add_friend_prob", "REAL"),
        ("wecom_response_minutes", "INTEGER"),
        ("wecom_intent_prob", "REAL"),
        ("wecom_go_nogo", "TEXT"),
        ("wecom_action_coeff", "REAL"),
    ],
    "dim_passenger": [
        ("pax_ncr_pred_eur", "REAL"),
        ("pax_ltv_pred_eur", "REAL"),
        ("pax_churn_prob", "REAL"),
        *TENURE,
        *CHURN,
        ("px_elast_coeff", "REAL"),
        ("pax_segment_cluster", "INTEGER"),
        ("pax_go_nogo", "TEXT"),
    ],
    "dim_coupon": [
        ("coupon_redemption_prob", "REAL"),
        ("coupon_roi_pred", "REAL"),
        ("coupon_incrementality_lift", "REAL"),
        ("coupon_price_elasticity", "REAL"),
        ("coupon_coeff_beta", "REAL"),
        ("coupon_go_nogo", "TEXT"),
    ],
    "payment_application_c": [
        ("payment_default_prob", "REAL"),
        ("payment_delay_days_pred", "INTEGER"),
        ("payment_risk_flag", "TEXT"),
        ("payment_go_nogo", "TEXT"),
        ("payment_coeff_beta", "REAL"),
    ],
    "dim_event": [
        ("event_beta_signed", "REAL"),
        ("event_confidence", "REAL"),
        ("event_half_life_days", "INTEGER"),
        ("event_decay_factor", "REAL"),
        ("event_corr_r", "REAL"),
        ("event_impact_ncr_ek", "REAL"),
        ("event_impact_occupancy_pt", "REAL"),
        ("event_source_url", "TEXT"),
        ("event_go_nogo", "TEXT"),
    ],
    "complaint_log_c": [
        ("complaint_severity_pred", "TEXT"),
        ("complaint_escalation_prob", "REAL"),
        ("complaint_sentiment_score", "REAL"),
        ("ai_qc_flag", "TEXT"),
        ("complaint_churn_decay_delta", "REAL"),
        ("complaint_coeff_beta", "REAL"),
        ("complaint_go_nogo", "TEXT"),
    ],
    "dim_pre_quote": [
        ("quote_conv_prob", "REAL"),
        ("quote_price_elasticity", "REAL"),
        ("quote_coeff_beta", "REAL"),
        ("quote_corr_r", "REAL"),
        ("quote_suggested_price_eur", "REAL"),
        ("quote_expiry_hours", "INTEGER"),
        ("quote_48h_followup_flag", "TEXT"),
        ("quote_go_nogo", "TEXT"),
    ],
}

SOURCE_DDL = {
    "kaptiotravel_itinerary_c": """
        CREATE TABLE IF NOT EXISTS kaptiotravel_itinerary_c (
          voyage_id TEXT, sailing_date TEXT, vessel_name TEXT, route_name TEXT,
          cabin_total INTEGER, cabin_sold INTEGER, list_price_eur REAL,
          PRIMARY KEY (voyage_id, sailing_date)
        )""",
    "Dim_Lead": """
        CREATE TABLE IF NOT EXISTS Dim_Lead (
          viking_id TEXT PRIMARY KEY, white_id TEXT, phone_mask TEXT, email_mask TEXT,
          city TEXT, channel TEXT, stage TEXT, category_id INTEGER, category_name TEXT,
          status_text TEXT, alert_text TEXT, tag_class TEXT, identity_keys TEXT
        )""",
    "dim_task_all": """
        CREATE TABLE IF NOT EXISTS dim_task_all (
          task_id TEXT PRIMARY KEY, viking_id TEXT, phone_mask TEXT, stage TEXT,
          status_text TEXT, alert_text TEXT, action_text TEXT, ncr_risk TEXT
        )""",
    "lead_tracking": """
        CREATE TABLE IF NOT EXISTS lead_tracking (
          lead_id TEXT, viking_id TEXT, event_ts TEXT, channel TEXT, stage TEXT,
          PRIMARY KEY (lead_id, event_ts)
        )""",
    "fact_aliyun_cdr_detail": """
        CREATE TABLE IF NOT EXISTS fact_aliyun_cdr_detail (
          call_id TEXT, agent_id TEXT, viking_id TEXT, duration_sec INTEGER,
          connected INTEGER, call_ts TEXT, PRIMARY KEY (call_id, agent_id)
        )""",
    "fact_customer_journey": """
        CREATE TABLE IF NOT EXISTS fact_customer_journey (
          viking_id TEXT, event_ts TEXT, event_code TEXT, stage TEXT, dwell_days INTEGER,
          PRIMARY KEY (viking_id, event_ts, event_code)
        )""",
    "fact_wechat_user_interaction": """
        CREATE TABLE IF NOT EXISTS fact_wechat_user_interaction (
          unionid TEXT, viking_id TEXT, event_ts TEXT, action_name TEXT,
          PRIMARY KEY (unionid, event_ts)
        )""",
    "fact_wecom_customer_action": """
        CREATE TABLE IF NOT EXISTS fact_wecom_customer_action (
          wecom_id TEXT, viking_id TEXT, action_ts TEXT, action_name TEXT,
          PRIMARY KEY (wecom_id, action_ts)
        )""",
    "dim_passenger": """
        CREATE TABLE IF NOT EXISTS dim_passenger (
          passenger_id TEXT PRIMARY KEY, viking_id TEXT, name_mask TEXT, city TEXT, guest_type TEXT
        )""",
    "dim_coupon": """
        CREATE TABLE IF NOT EXISTS dim_coupon (
          coupon_id TEXT, campaign_id TEXT, face_value_eur REAL, status TEXT,
          PRIMARY KEY (coupon_id, campaign_id)
        )""",
    "payment_application_c": """
        CREATE TABLE IF NOT EXISTS payment_application_c (
          payment_id TEXT, viking_id TEXT, amount_eur REAL, pay_status TEXT,
          PRIMARY KEY (payment_id, viking_id)
        )""",
    "dim_event": """
        CREATE TABLE IF NOT EXISTS dim_event (
          event_id TEXT PRIMARY KEY, event_code TEXT, title TEXT, event_date TEXT, source_url TEXT
        )""",
    "complaint_log_c": """
        CREATE TABLE IF NOT EXISTS complaint_log_c (
          complaint_id TEXT, viking_id TEXT, severity TEXT, status TEXT, summary TEXT,
          PRIMARY KEY (complaint_id, viking_id)
        )""",
    "dim_pre_quote": """
        CREATE TABLE IF NOT EXISTS dim_pre_quote (
          quote_id TEXT, viking_id TEXT, price_eur REAL, quote_status TEXT, expiry_hours INTEGER,
          PRIMARY KEY (quote_id, viking_id)
        )""",
}

KEY_COLUMNS = {
    "kaptiotravel_itinerary_c": ["voyage_id", "sailing_date"],
    "Dim_Lead": ["viking_id"],
    "dim_task_all": ["task_id", "viking_id"],
    "lead_tracking": ["lead_id", "event_ts"],
    "fact_aliyun_cdr_detail": ["call_id", "agent_id"],
    "fact_customer_journey": ["viking_id", "event_ts", "event_code"],
    "fact_wechat_user_interaction": ["unionid", "event_ts"],
    "fact_wecom_customer_action": ["wecom_id", "action_ts"],
    "dim_passenger": ["passenger_id", "viking_id"],
    "dim_coupon": ["coupon_id", "campaign_id"],
    "payment_application_c": ["payment_id", "viking_id"],
    "dim_event": ["event_code", "event_id"],
    "complaint_log_c": ["complaint_id", "viking_id"],
    "dim_pre_quote": ["quote_id", "viking_id"],
}
