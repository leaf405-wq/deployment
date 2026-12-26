import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "data" / "sample.db"


def candidate_paths() -> list[Path]:
    home = Path.home()
    return [
        Path(os.environ["VIKING_DB_PATH"]) if os.environ.get("VIKING_DB_PATH", "").strip() else None,
        Path("/Users/a1234/Downloads/sample.db"),
        Path("/mnt/a1234/Downloads/sample.db"),
        home / "Downloads" / "sample.db",
        Path("/mnt/a1234/Documents/Viking/sample.db"),
        Path("/home/a1234/Documents/Viking/sample.db"),
        Path("C:/Users/a1234/Documents/Viking/sample.db"),
        home / "Documents" / "Viking" / "sample.db",
        Path("/Users/a1234/Documents/Viking/sample.db"),
        Path("/Users/a1234/Viking/sample.db"),
        DEFAULT_DB,
    ]


def db_path() -> Path:
    for item in candidate_paths():
        if item and item.exists():
            return item
    env = os.environ.get("VIKING_DB_PATH", "").strip()
    if env:
        return Path(env)
    return DEFAULT_DB


def connect(path: Path | None = None) -> sqlite3.Connection:
    target = path or db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def table_names(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    return {r[0] for r in rows}


def table_sql(conn: sqlite3.Connection, name: str) -> str | None:
    row = conn.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name=?", (name,)
    ).fetchone()
    return row[0] if row else None
