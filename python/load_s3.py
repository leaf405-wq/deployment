#!/usr/bin/env python3
"""Download the 14 S3 CSVs and load them into SQLite. Source objects are read-only."""

import json
import os
import sys
from pathlib import Path

import duckdb

from dbutil import DEFAULT_DB
from s3io import (
    BUCKET,
    SOURCE_DIR,
    SOURCE_OBJECTS,
    SPEC_VIEWS,
    client,
    head_sources,
)

ROOT = Path(__file__).resolve().parents[1]
DB_PATH = Path(os.environ.get("VIKING_DB_PATH", str(DEFAULT_DB)))


def download_sources():
    SOURCE_DIR.mkdir(parents=True, exist_ok=True)
    s3 = client()
    before = head_sources(s3)
    (SOURCE_DIR.parent / "source_etags.json").write_text(json.dumps(before, indent=2))
    for key, _table in SOURCE_OBJECTS:
        dest = SOURCE_DIR / key
        expected = before[key]["size"]
        if dest.exists() and dest.stat().st_size == expected:
            print(f"cached {key}", flush=True)
            continue
        print(f"download {key} {expected}", flush=True)
        s3.download_file(BUCKET, key, str(dest))
        if dest.stat().st_size != expected:
            raise RuntimeError(f"size mismatch for {key}")
    after = head_sources(s3)
    if after != before:
        raise RuntimeError("Source object metadata changed during download")
    return before


def load_sqlite(db_path: Path):
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()
    for suffix in ("-wal", "-shm"):
        extra = Path(str(db_path) + suffix)
        if extra.exists():
            extra.unlink()

    con = duckdb.connect()
    con.execute("INSTALL sqlite")
    con.execute("LOAD sqlite")
    con.execute(f"ATTACH '{db_path}' AS s (TYPE SQLITE)")
    counts = {}
    for key, table in SOURCE_OBJECTS:
        path = SOURCE_DIR / key
        print(f"load {table}", flush=True)
        con.execute(
            f'''
            CREATE TABLE s."{table}" AS
            SELECT * FROM read_csv(?, header=true, all_varchar=true, quote='"', escape='"',
                                   strict_mode=false, ignore_errors=false)
            ''',
            [str(path)],
        )
        n = con.execute(f'SELECT COUNT(*) FROM s."{table}"').fetchone()[0]
        counts[table] = n
        print(f"  rows {n}", flush=True)

    for view, source in SPEC_VIEWS.items():
        con.execute(f'CREATE VIEW s."{view}" AS SELECT * FROM s."{source}"')
        counts[view] = counts[source]

    con.execute(
        """
        CREATE TABLE s.source_catalog (
          table_name TEXT, s3_key TEXT, row_count INTEGER, loaded_at TEXT
        )
        """
    )
    for key, table in SOURCE_OBJECTS:
        con.execute(
            "INSERT INTO s.source_catalog VALUES (?, ?, ?, CURRENT_TIMESTAMP)",
            [table, key, counts[table]],
        )
    con.close()
    return counts


def main():
    download_sources()
    counts = load_sqlite(DB_PATH)
    print(json.dumps({"db": str(DB_PATH), "counts": counts}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"load failed: {exc}", file=sys.stderr)
        raise
