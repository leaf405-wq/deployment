#!/usr/bin/env python3
"""Create sample.db with the 14 Prepared tables when the user's DB is absent.

Existing source tables are never altered. If a table already exists, it is left untouched.
"""

from schema import SOURCE_DDL, SOURCE_TABLES
from dbutil import DEFAULT_DB, connect, db_path, table_names

CUSTOMERS = [
    ("V-10482", "W-10482", "138****6210", "l.***@mail.com", "上海 · 徐汇", "官网留资", "S4", 6, "高意向", "报价已读", "48 小时后失效", "营销 Lead", "手机+UnionID"),
    ("V-22811", "W-22811", "186****0933", "—", "北京 · 朝阳", "电话咨询", "S2", 7, "沉默", "31 天未接", "空窗超过 30 天", "营销 Lead", "手机"),
    ("V-08873", "W-08873", "159****4418", "c.***@mail.com", "广州 · 天河", "企微导流", "S5", 4, "付款风险", "订金已付", "尾款未付", "运营部", "手机+护照"),
    ("V-44190", "W-44190", "137****2201", "—", "成都 · 锦江", "外部采买", "S7", 8, "取消挽回", "已取消", "舱位已释放", "营销 Lead", "企微"),
    ("V-19004", "W-19004", "150****7782", "w.***@mail.com", "杭州 · 西湖", "官网留资", "S6", 3, "履约在途", "9 天后出发", "护照页未回", "运营部", "手机+设备"),
    ("V-05521", "W-05521", "131****9056", "a.***@mail.com", "南京 · 鼓楼", "展会名单", "S3", 2, "首航客人", "资格已过", "还没有报价", "营销 Lead", "手机"),
    ("V-07730", "W-07730", "139****1184", "h.***@mail.com", "上海 · 浦东", "官网留资", "S1", 1, "复购家庭", "今日留资", "老客问新航线", "个人 / 身份", "护照"),
    ("V-08620", "W-08620", "137****4471", "p.***@mail.com", "深圳 · 南山", "企微导流", "S4", 6, "高意向", "报价已读", "已读未回复", "营销 Lead", "手机+企微"),
]


def seed(conn):
    existing = table_names(conn)
    created = []
    for name in SOURCE_TABLES:
        if name in existing:
            continue
        conn.execute(SOURCE_DDL[name])
        created.append(name)

    if "Dim_Lead" in created:
        conn.executemany(
            "INSERT INTO Dim_Lead VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", CUSTOMERS
        )
    if "dim_task_all" in created:
        rows = []
        for i, c in enumerate(CUSTOMERS, start=1):
            rows.append((f"T-{i:03d}", c[0], c[2], c[6], c[9], c[10], "优先外呼" if c[7] == 6 else "按清单跟进", "高" if c[7] in (4, 7, 8) else "低"))
        conn.executemany("INSERT INTO dim_task_all VALUES (?,?,?,?,?,?,?,?)", rows)
    if "lead_tracking" in created:
        rows = [(f"L-{c[0]}", c[0], "2026-12-16T08:00:00+08:00", c[5], c[6]) for c in CUSTOMERS]
        conn.executemany("INSERT INTO lead_tracking VALUES (?,?,?,?,?)", rows)
    if "fact_customer_journey" in created:
        rows = []
        for c in CUSTOMERS:
            rows.append((c[0], "2026-12-10T09:00:00+08:00", "LEAD_IN", "S1", 2))
            rows.append((c[0], "2026-12-12T11:00:00+08:00", "ENGAGE", c[6], 6 if c[0] == "V-10482" else 4))
        conn.executemany("INSERT INTO fact_customer_journey VALUES (?,?,?,?,?)", rows)
    if "kaptiotravel_itinerary_c" in created:
        conn.executemany(
            "INSERT INTO kaptiotravel_itinerary_c VALUES (?,?,?,?,?,?,?)",
            [
                ("VY-RHINE-01", "2027-04-12", "Viking Gullveig", "莱茵河", 190, 156, 4280),
                ("VY-DANUBE-02", "2027-05-03", "Viking Vidar", "多瑙河", 190, 121, 3960),
                ("VY-SEINE-03", "2027-06-18", "Viking Radgrid", "塞纳河", 168, 149, 5120),
            ],
        )
    if "fact_aliyun_cdr_detail" in created:
        conn.executemany(
            "INSERT INTO fact_aliyun_cdr_detail VALUES (?,?,?,?,?,?)",
            [
                ("C-1001", "A-07", "V-10482", 246, 1, "2026-12-15T10:12:00+08:00"),
                ("C-1002", "A-03", "V-22811", 0, 0, "2026-12-15T11:02:00+08:00"),
                ("C-1003", "A-07", "V-08873", 188, 1, "2026-12-15T14:20:00+08:00"),
            ],
        )
    if "fact_wechat_user_interaction" in created:
        conn.executemany(
            "INSERT INTO fact_wechat_user_interaction VALUES (?,?,?,?)",
            [("oAb***9k", "V-10482", "2026-12-14T19:10:00+08:00", "read_quote")],
        )
    if "fact_wecom_customer_action" in created:
        conn.executemany(
            "INSERT INTO fact_wecom_customer_action VALUES (?,?,?,?)",
            [("wm***31", "V-22811", "2026-12-13T16:40:00+08:00", "add_pending")],
        )
    if "dim_passenger" in created:
        conn.executemany(
            "INSERT INTO dim_passenger VALUES (?,?,?,?,?)",
            [(f"P-{c[0]}", c[0], "客**", c[4], "returning" if c[7] == 1 else "new") for c in CUSTOMERS],
        )
    if "dim_coupon" in created:
        conn.executemany(
            "INSERT INTO dim_coupon VALUES (?,?,?,?)",
            [("CP-01", "CMP-EARLY", 200, "issued"), ("CP-02", "CMP-SPRING", 150, "redeemed")],
        )
    if "payment_application_c" in created:
        conn.executemany(
            "INSERT INTO payment_application_c VALUES (?,?,?,?)",
            [("PAY-08873", "V-08873", 8600, "deposit_paid"), ("PAY-10482", "V-10482", 0, "quoted")],
        )
    if "dim_event" in created:
        conn.executemany(
            "INSERT INTO dim_event VALUES (?,?,?,?,?)",
            [
                ("E-01", "PORT_CONGEST", "莱茵港口拥堵", "2026-12-12", "https://example.local/events/port"),
                ("E-02", "WEATHER_FOG", "多瑙河大雾停航预警", "2026-12-14", "https://example.local/events/fog"),
                ("E-03", "VISA_EASE", "申根签证预约提速", "2026-12-10", "https://example.local/events/visa"),
            ],
        )
    if "complaint_log_c" in created:
        conn.executemany(
            "INSERT INTO complaint_log_c VALUES (?,?,?,?,?)",
            [("CPLOG-01", "V-44190", "high", "open", "取消后舱位释放争议")],
        )
    if "dim_pre_quote" in created:
        conn.executemany(
            "INSERT INTO dim_pre_quote VALUES (?,?,?,?,?)",
            [
                ("Q-10482", "V-10482", 4280, "read", 48),
                ("Q-08620", "V-08620", 3960, "read", 48),
            ],
        )

    extras = {
        "dim_vikingid_mapping": """
            CREATE TABLE IF NOT EXISTS dim_vikingid_mapping (
              source_type TEXT, source_mask TEXT, viking_id TEXT, conflict_text TEXT,
              clean_action TEXT, tag_class TEXT, stage TEXT, merge_status TEXT
            )""",
        "ml_model_registry": """
            CREATE TABLE IF NOT EXISTS ml_model_registry (
              model_name TEXT PRIMARY KEY, model_version INTEGER, auc REAL, feature_count INTEGER,
              drift_level TEXT, status TEXT, algo TEXT, note TEXT
            )""",
        "ml_validation": """
            CREATE TABLE IF NOT EXISTS ml_validation (
              metric_group TEXT, tp INTEGER, fp INTEGER, fn INTEGER, tn INTEGER,
              precision REAL, recall REAL, accuracy REAL, f1 REAL
            )""",
        "access_audit": """
            CREATE TABLE IF NOT EXISTS access_audit (
              ts TEXT, actor TEXT, action TEXT
            )""",
        "ml_feedback": """
            CREATE TABLE IF NOT EXISTS ml_feedback (
              id INTEGER PRIMARY KEY AUTOINCREMENT, viking_id TEXT, verdict TEXT, note TEXT, created_at TEXT
            )""",
        "whatif_runs": """
            CREATE TABLE IF NOT EXISTS whatif_runs (
              id INTEGER PRIMARY KEY AUTOINCREMENT, horizon_days INTEGER, payload TEXT, result TEXT, created_at TEXT
            )""",
    }
    for ddl in extras.values():
        conn.execute(ddl)

    if conn.execute("SELECT COUNT(*) FROM dim_vikingid_mapping").fetchone()[0] == 0:
        conn.executemany(
            "INSERT INTO dim_vikingid_mapping VALUES (?,?,?,?,?,?,?,?)",
            [
                ("手机", "138****6210", "V-10482", "无", "直接并入", "营销 Lead", "S4", "merged"),
                ("UnionID", "oAb***9k", "V-10482", "与手机同一人", "并入，不新建", "营销 Lead", "S4", "merged"),
                ("护照", "E****8821", "V-07730", "对上已有家庭", "归入原 ID", "个人 / 身份", "S1", "merged"),
                ("企微", "wm***31", "V-22811", "无护照", "先挂在手机上", "营销 Lead", "S2", "merged"),
                ("设备", "d8***c2", "V-19004", "同一人三台设备", "只留最近一台", "运营部", "S6", "merged"),
                ("手机", "186****0933", None, "两个 ID 在抢", "挂起，不进模型", None, None, "hold"),
                ("企微", "wm***08", "V-44190", "取消后仍同一人", "不另开新人", "营销 Lead", "S7", "merged"),
            ],
        )
    if conn.execute("SELECT COUNT(*) FROM ml_model_registry").fetchone()[0] == 0:
        conn.executemany(
            "INSERT INTO ml_model_registry VALUES (?,?,?,?,?,?,?,?)",
            [
                ("propensity_xgboost", 5, 0.81, 28, "低", "生产", "XGBoost", "潜客转化打分"),
                ("ncr_churn", 3, 0.77, 21, "低", "生产", "回归+分类", "NCR 流失预测"),
                ("channel_attrib", 2, 0.72, 16, "中", "观察", "归因", "渠道质量归因"),
                ("cluster_8", 2, 0.99, 12, "低", "生产", "分类聚类", "8 类客群"),
                ("revenue_forecast", 2, 0.83, 18, "低", "观察", "Prophet+XGB", "收入预测"),
                ("cabin_forecast", 2, 0.79, 15, "中", "观察", "回归+库存", "船仓预测"),
            ],
        )
    if conn.execute("SELECT COUNT(*) FROM ml_validation").fetchone()[0] == 0:
        conn.executemany(
            "INSERT INTO ml_validation VALUES (?,?,?,?,?,?,?,?,?)",
            [
                ("revenue", 4200, 1100, 800, 3900, 0.792, 0.840, 0.810, 0.815),
                ("cabin", 3800, 900, 600, 4700, 0.809, 0.864, 0.850, 0.835),
            ],
        )
    if conn.execute("SELECT COUNT(*) FROM access_audit").fetchone()[0] == 0:
        conn.executemany(
            "INSERT INTO access_audit VALUES (?,?,?)",
            [
                ("06:31", "batch", "写回 8 页分类"),
                ("07:12", "营销部", "导出今日名单 · 已掩码"),
                ("08:04", "技术部", "确认特征表"),
                ("09:20", "坐席组", "打开任务清单"),
                ("09:46", "财务部", "查看 NCR 解释"),
            ],
        )
    conn.commit()
    return created


def main():
    path = db_path()
    generated = path.resolve() == DEFAULT_DB.resolve()
    if path.exists() and not generated:
        conn = connect(path)
        existing = table_names(conn)
        missing = [t for t in SOURCE_TABLES if t not in existing]
        print(f"db={path}")
        print("mode=existing-user-db")
        if missing:
            raise SystemExit("user db missing source tables: " + ",".join(missing))
        for name in SOURCE_TABLES:
            n = conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
            print(f"{name}\t{n}")
        conn.close()
        return
    conn = connect(path)
    created = seed(conn)
    print(f"db={path}")
    print("created_source_tables=" + (",".join(created) if created else "(none, existing tables kept)"))
    for name in SOURCE_TABLES:
        n = conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
        print(f"{name}\t{n}")
    conn.close()


if __name__ == "__main__":
    main()
