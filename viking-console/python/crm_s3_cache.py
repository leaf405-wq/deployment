#!/usr/bin/env python3
"""Load CRM profile inputs from s3://viking-dbx-s3/Demo/ into a local query cache.

The cache is rebuilt from the Demo result objects. Source objects at the bucket
root stay read-only. LeadCreatedDate and IsConverted are read from Dim_Lead.csv
only so the M1–M12 cohort can keep the existing month-age filter and count
closed deals.
"""

import json
import os
import sys
from pathlib import Path

import duckdb

from s3io import BUCKET, DEMO_PREFIX, client

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
DOWNLOAD_DIR = DATA / "s3" / "crm-demo"
DB_PATH = Path(os.environ.get("VIKING_CRM_DB_PATH", str(DATA / "crm_s3_demo.db")))
STAMP_PATH = Path(str(DB_PATH) + ".stamp")

DEMO_OBJECTS = [
    ("Demo/Dim_Lead_ML.csv", "Dim_Lead_ML.csv"),
    ("Demo/dim_passenger_ML.csv", "dim_passenger_ML.csv"),
]
# Cohort month-age uses LeadCreatedDate, and closed-deal conversion uses
# IsConverted. Neither field is on the Demo _ML tables.
SOURCE_DATE_OBJECT = ("Dim_Lead.csv", "Dim_Lead.csv")

LEAD_ML_COLUMNS = [
    "LeadId",
    "white_id",
    "mobile_phone",
    "city",
    "segment_tag",
    "stage_pred",
    "status_text",
    "channel",
    "ml_propensity_prob",
    "ncr_risk_score",
    "conv_90d_prob",
    *[f"tenure_m{i:02d}" for i in range(1, 13)],
]


def cache_has_converted():
    if not DB_PATH.exists():
        return False
    import sqlite3
    con = sqlite3.connect(DB_PATH)
    try:
        cols = [row[1] for row in con.execute("PRAGMA table_info(Dim_Lead)")]
    finally:
        con.close()
    return "IsConverted" in cols and "LeadCreatedDate" in cols


def fingerprint(s3):
    parts = []
    for key, _name in [*DEMO_OBJECTS, SOURCE_DATE_OBJECT]:
        meta = s3.head_object(Bucket=BUCKET, Key=key)
        parts.append(f"{key}:{meta['ETag'].strip('\"')}:{meta['ContentLength']}")
    return "|".join(parts)


def download(s3, key, dest: Path):
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"download s3://{BUCKET}/{key}", file=sys.stderr, flush=True)
    s3.download_file(BUCKET, key, str(tmp))
    tmp.replace(dest)


def csv_sql(path: Path) -> str:
    return f"read_csv('{path.as_posix()}', header=true, all_varchar=true, ignore_errors=true)"


def build_db(lead_csv: Path, passenger_csv: Path, dim_lead_csv: Path):
    DATA.mkdir(parents=True, exist_ok=True)
    tmp_db = DB_PATH.with_suffix(".db.tmp")
    if tmp_db.exists():
        tmp_db.unlink()
    con = duckdb.connect()
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{tmp_db.as_posix()}' AS cache (TYPE SQLITE)")
    lead_cols = ", ".join(LEAD_ML_COLUMNS)
    con.execute(
        f"""
        CREATE TABLE cache.Dim_Lead_ML AS
        SELECT {lead_cols}
        FROM {csv_sql(lead_csv)}
        """
    )
    con.execute(
        f"""
        CREATE TABLE cache.dim_passenger_ML AS
        SELECT LeadId, market
        FROM {csv_sql(passenger_csv)}
        """
    )
    con.execute(
        f"""
        CREATE TABLE cache.Dim_Lead AS
        SELECT LeadId, LeadCreatedDate, IsConverted
        FROM {csv_sql(dim_lead_csv)}
        """
    )
    leads = con.execute("SELECT COUNT(*) FROM cache.Dim_Lead_ML").fetchone()[0]
    passengers = con.execute("SELECT COUNT(*) FROM cache.dim_passenger_ML").fetchone()[0]
    dates = con.execute("SELECT COUNT(*) FROM cache.Dim_Lead").fetchone()[0]
    con.execute("DETACH cache")
    con.close()
    import sqlite3
    sql = sqlite3.connect(tmp_db)
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_lead_ml_id ON Dim_Lead_ML(LeadId)")
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_pax_lead ON dim_passenger_ML(LeadId)")
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_lead_id ON Dim_Lead(LeadId)")
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_lead_ml_stage_id ON Dim_Lead_ML(stage_pred, LeadId)")
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_lead_created ON Dim_Lead(LeadCreatedDate)")
    sql.execute("CREATE INDEX IF NOT EXISTS idx_crm_lead_converted ON Dim_Lead(IsConverted)")
    sql.commit()
    sql.close()
    if not leads:
        tmp_db.unlink(missing_ok=True)
        raise RuntimeError("Demo/Dim_Lead_ML.csv has no rows")
    tmp_db.replace(DB_PATH)
    return {"leads": int(leads), "passengers": int(passengers), "lead_dates": int(dates)}


def main():
    refresh = "--refresh" in sys.argv
    s3 = client()
    stamp = fingerprint(s3)
    ready = (
        not refresh
        and DB_PATH.exists()
        and STAMP_PATH.exists()
        and STAMP_PATH.read_text(encoding="utf-8") == stamp
        and cache_has_converted()
    )
    cache_state = "hit"
    counts = {}
    if not ready:
        DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
        local = {}
        for key, name in [*DEMO_OBJECTS, SOURCE_DATE_OBJECT]:
            dest = DOWNLOAD_DIR / name
            download(s3, key, dest)
            local[name] = dest
        counts = build_db(local["Dim_Lead_ML.csv"], local["dim_passenger_ML.csv"], local["Dim_Lead.csv"])
        STAMP_PATH.write_text(stamp, encoding="utf-8")
        cache_state = "miss"
    print(
        json.dumps(
            {
                "ok": True,
                "source": f"s3://{BUCKET}/{DEMO_PREFIX}Dim_Lead_ML.csv",
                "source_label": "S3 Demo",
                "result_prefix": f"s3://{BUCKET}/{DEMO_PREFIX}",
                "cache": cache_state,
                "db_path": str(DB_PATH),
                "fingerprint": stamp,
                **counts,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
