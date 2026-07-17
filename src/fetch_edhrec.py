"""
Fetch EDHREC recommendation data for a commander and store in SQLite.

Hits the unofficial EDHREC JSON endpoint, parses card synergy/inclusion data,
resolves card names to oracle IDs via the cards table, and upserts into the
recommendations table. Skips re-fetch if cached data is less than 7 days old.

Usage:
    python -m src.fetch_edhrec "Krenko, Mob Boss"
    python -m src.fetch_edhrec "Atraxa, Praetors' Voice" --force
"""

import json
import re
import sqlite3
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

from src.db.connection import DB_PATH, get_sync_connection

EDHREC_BASE = "https://json.edhrec.com/pages/commanders"
STALE_DAYS = 7


def _slugify(commander_name: str) -> str:
    """Convert a commander name to an EDHREC URL slug.

    "Krenko, Mob Boss"  -> "krenko-mob-boss"
    "Atraxa, Praetors' Voice" -> "atraxa-praetors-voice"
    """
    slug = commander_name.lower()
    slug = slug.replace("'", "").replace(",", "")
    slug = re.sub(r"[^a-z0-9]+", "-", slug)
    return slug.strip("-")


def _is_fresh(conn: sqlite3.Connection, commander_oracle_id: str) -> bool:
    """Return True if we have recommendation rows fetched within STALE_DAYS."""
    row = conn.execute(
        "SELECT MIN(fetched_at) FROM recommendations "
        "WHERE commander_oracle_id = ?",
        (commander_oracle_id,),
    ).fetchone()
    if row is None or row[0] is None:
        return False
    try:
        fetched = datetime.fromisoformat(row[0])
    except ValueError:
        return False
    cutoff = datetime.now(timezone.utc) - timedelta(days=STALE_DAYS)
    if fetched.tzinfo is None:
        fetched = fetched.replace(tzinfo=timezone.utc)
    return fetched > cutoff


def _resolve_commander(conn: sqlite3.Connection, name: str) -> str | None:
    """Look up a commander's oracle_id by exact name match."""
    row = conn.execute(
        "SELECT oracle_id FROM cards WHERE name = ? AND is_commander = 1",
        (name,),
    ).fetchone()
    return row[0] if row else None


def _build_name_to_oracle_id(conn: sqlite3.Connection) -> dict[str, str]:
    """Build a full card name -> oracle_id lookup from the cards table."""
    rows = conn.execute("SELECT oracle_id, name FROM cards").fetchall()
    return {row[1]: row[0] for row in rows}


def fetch_edhrec(
    commander_name: str,
    *,
    force: bool = False,
    db_path: Path = DB_PATH,
) -> dict:
    """Fetch EDHREC data for a commander and write to the recommendations table.

    Returns a summary dict with counts of resolved/skipped cards.
    """
    with get_sync_connection(db_path) as conn:
        commander_id = _resolve_commander(conn, commander_name)
        if not commander_id:
            raise ValueError(
                f"Commander '{commander_name}' not found in the cards table. "
                f"Make sure the DB is loaded (python -m src.load_db)."
            )

        if not force and _is_fresh(conn, commander_id):
            row = conn.execute(
                "SELECT COUNT(*) FROM recommendations WHERE commander_oracle_id = ?",
                (commander_id,),
            ).fetchone()
            print(f"  Cache hit: {row[0]} recommendations for '{commander_name}' (< {STALE_DAYS}d old)")
            return {"status": "cached", "commander": commander_name, "count": row[0]}

        slug = _slugify(commander_name)
        url = f"{EDHREC_BASE}/{slug}.json"
        print(f"  Fetching {url} ...")
        t0 = time.perf_counter()

        resp = requests.get(url, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        elapsed = time.perf_counter() - t0
        print(f"  Downloaded in {elapsed:.2f}s")

        cardlists = data.get("container", {}).get("json_dict", {}).get("cardlists", [])
        if not cardlists:
            print(f"  WARNING: No cardlists found in EDHREC response for '{commander_name}'")
            return {"status": "empty", "commander": commander_name, "count": 0}

        name_to_id = _build_name_to_oracle_id(conn)
        now = datetime.now(timezone.utc).isoformat()

        # Cards appear in multiple lists (e.g. "High Synergy Cards" AND "Creatures").
        # Prefer the type-based category over highlight/meta categories.
        META_CATEGORIES = {"New Cards", "High Synergy Cards", "Top Cards", "Game Changers"}

        best: dict[str, tuple] = {}  # card_oracle_id -> best row tuple
        skipped: set[str] = set()

        for cardlist in cardlists:
            category = cardlist.get("header", "")
            for cv in cardlist.get("cardviews", []):
                card_name = cv.get("name", "")
                if card_name == commander_name:
                    continue

                card_oracle_id = name_to_id.get(card_name)
                if not card_oracle_id:
                    skipped.add(card_name)
                    continue

                synergy = cv.get("synergy", 0.0) or 0.0
                inclusion = cv.get("inclusion", 0) or 0
                potential = cv.get("potential_decks", 1) or 1
                inclusion_rate = inclusion / potential

                row = (
                    commander_id,
                    card_oracle_id,
                    synergy,
                    inclusion_rate,
                    category,
                    now,
                )

                existing = best.get(card_oracle_id)
                if existing is None:
                    best[card_oracle_id] = row
                elif category not in META_CATEGORIES:
                    best[card_oracle_id] = row

        rows = list(best.values())

        if force:
            conn.execute(
                "DELETE FROM recommendations WHERE commander_oracle_id = ?",
                (commander_id,),
            )
            conn.execute(
                "DELETE FROM edges WHERE src = ? AND rel = 'RECOMMENDED'",
                (f"card:{commander_id}",),
            )

        conn.executemany(
            "INSERT OR REPLACE INTO recommendations "
            "(commander_oracle_id, card_oracle_id, synergy, inclusion_rate, category, fetched_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            rows,
        )

        # Mirror into the knowledge graph as weighted RECOMMENDED edges so
        # traversals (neighbors, paths, density) see the synergy layer.
        edge_rows = [
            (
                f"card:{commander_id}",
                "RECOMMENDED",
                f"card:{card_id}",
                json.dumps({"synergy": syn, "inclusion_rate": inc, "category": cat}),
            )
            for (_cmd, card_id, syn, inc, cat, _ts) in rows
        ]
        conn.executemany(
            "INSERT OR REPLACE INTO edges (src, rel, dst, props) VALUES (?, ?, ?, ?)",
            edge_rows,
        )

        print(f"  Wrote {len(rows)} recommendations + graph edges ({len(skipped)} cards not in DB)")
        if skipped and len(skipped) <= 10:
            print(f"  Skipped: {', '.join(skipped)}")
        elif skipped:
            print(f"  Skipped (first 10): {', '.join(sorted(skipped)[:10])}")

        return {
            "status": "fetched",
            "commander": commander_name,
            "count": len(rows),
            "skipped": len(skipped),
        }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python -m src.fetch_edhrec <commander_name> [--force]")
        print('Example: python -m src.fetch_edhrec "Krenko, Mob Boss"')
        sys.exit(1)

    name = sys.argv[1]
    force = "--force" in sys.argv

    if not DB_PATH.exists():
        print(f"ERROR: {DB_PATH} not found.")
        print("Run 'python -m src.load_db' first to create the database.")
        sys.exit(1)

    print(f"Fetching EDHREC data for '{name}' ...")
    result = fetch_edhrec(name, force=force)
    print(f"\nDone: {result}")
