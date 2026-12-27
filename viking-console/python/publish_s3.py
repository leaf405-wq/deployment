#!/usr/bin/env python3
"""Export <table>_ML results and upload them under s3://viking-dbx-s3/Demo/ only."""

import json
import os
from datetime import datetime, timezone, timedelta
from pathlib import Path

import duckdb

from dbutil import DEFAULT_DB
from s3io import BUCKET, DEMO_PREFIX, ML_DIR, SOURCE_OBJECTS, assert_demo_key, client, head_sources

DB_PATH = Path(os.environ.get("VIKING_DB_PATH", str(DEFAULT_DB)))
CST = timezone(timedelta(hours=8))


def export_ml():
    ML_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{DB_PATH}' AS s (TYPE SQLITE)")
    files = []
    for _key, table in SOURCE_OBJECTS:
        ml = f"{table}_ML"
        dest = ML_DIR / f"{ml}.csv"
        print(f"export {ml}", flush=True)
        con.execute(
            f"""
            COPY (SELECT * FROM s."{ml}")
            TO '{dest}' (HEADER, DELIMITER ',', QUOTE '"')
            """
        )
        n = con.execute(f'SELECT COUNT(*) FROM s."{ml}"').fetchone()[0]
        files.append({"table": ml, "file": dest.name, "rows": n, "bytes": dest.stat().st_size})
    # console aggregates
    for extra in ("voyage_board", "score_registry", "score_validation", "identity_board"):
        dest = ML_DIR / f"{extra}.csv"
        con.execute(f"COPY (SELECT * FROM s.\"{extra}\") TO '{dest}' (HEADER, DELIMITER ',')")
        files.append({"table": extra, "file": dest.name, "rows": con.execute(f'SELECT COUNT(*) FROM s."{extra}"').fetchone()[0], "bytes": dest.stat().st_size})
    con.close()
    return files


def upload(files, source_before):
    s3 = client()
    uploaded = []
    for item in files:
        key = f"{DEMO_PREFIX}{item['table']}/{item['file']}" if item["table"].endswith("_ML") else f"{DEMO_PREFIX}results/{item['file']}"
        # User asked Demo/<14 tables>_ML. Keep one object per result table.
        if item["table"].endswith("_ML"):
            key = f"{DEMO_PREFIX}{item['table']}.csv"
        assert_demo_key(key)
        local = ML_DIR / item["file"]
        print(f"upload {key}", flush=True)
        s3.upload_file(str(local), BUCKET, key)
        uploaded.append({**item, "s3_key": key})
    manifest = {
        "bucket": BUCKET,
        "prefix": DEMO_PREFIX,
        "published_at": datetime.now(CST).isoformat(),
        "source_objects_unchanged": True,
        "source_etags": source_before,
        "results": uploaded,
    }
    manifest_path = ML_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    manifest_key = f"{DEMO_PREFIX}manifest.json"
    assert_demo_key(manifest_key)
    s3.upload_file(str(manifest_path), BUCKET, manifest_key)
    source_after = head_sources(s3)
    if source_after != source_before:
        raise RuntimeError("Source S3 objects changed during publish")
    return manifest


def main():
    etag_path = Path("/home/ubuntu/viking-s3-cache/source_etags.json")
    source_before = json.loads(etag_path.read_text()) if etag_path.exists() else head_sources()
    files = export_ml()
    manifest = upload(files, source_before)
    print(json.dumps({"uploaded": len(manifest["results"]), "prefix": DEMO_PREFIX}, ensure_ascii=False))


if __name__ == "__main__":
    main()
