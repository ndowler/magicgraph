"""
SQLite connection helpers for both sync (load_db) and async (FastAPI) use.

Sync usage (scripts):
    with get_sync_connection() as conn:
        conn.execute(...)

Async usage (FastAPI):
    async with get_async_connection() as db:
        await db.execute(...)
"""

import sqlite3
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

import aiosqlite

DATA_DIR = Path(__file__).resolve().parent.parent.parent / "data"
DB_PATH = DATA_DIR / "tutor.db"
SCHEMA_PATH = Path(__file__).resolve().parent / "schema.sql"


def _configure_sync(conn: sqlite3.Connection) -> None:
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA synchronous = NORMAL")


async def _configure_async(db: aiosqlite.Connection) -> None:
    await db.execute("PRAGMA journal_mode = WAL")
    await db.execute("PRAGMA foreign_keys = ON")
    await db.execute("PRAGMA synchronous = NORMAL")


@contextmanager
def get_sync_connection(db_path: Path = DB_PATH):
    """Yield a configured sqlite3 connection (auto-commits on clean exit)."""
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    _configure_sync(conn)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@asynccontextmanager
async def get_async_connection(db_path: Path = DB_PATH):
    """Yield a configured aiosqlite connection for async FastAPI handlers."""
    db = await aiosqlite.connect(str(db_path))
    db.row_factory = aiosqlite.Row
    await _configure_async(db)
    try:
        yield db
    finally:
        await db.close()


def init_schema(db_path: Path = DB_PATH) -> None:
    """Create all tables from schema.sql if they don't already exist."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    conn = sqlite3.connect(str(db_path))
    _configure_sync(conn)
    conn.executescript(schema_sql)
    conn.close()
