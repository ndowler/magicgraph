"""
Fetch combo data from Commander Spellbook and store in SQLite.

Paginates through the Commander Spellbook /variants/ API, filters for
commander-legal combos, resolves card oracle IDs against our cards table,
and bulk-inserts into the combos + combo_cards tables.

Usage:
    python -m src.fetch_combos              # fetch all commander-legal combos
    python -m src.fetch_combos --force      # delete existing and re-fetch
"""

import sys
import time
from pathlib import Path

import requests

from src.db.connection import DB_PATH, get_sync_connection, init_schema

API_BASE = "https://backend.commanderspellbook.com"
VARIANTS_URL = f"{API_BASE}/variants/"
PAGE_SIZE = 100
REQUEST_TIMEOUT = 60
BATCH_SIZE = 5000
PAGE_DELAY = 0.5  # polite pause between page requests
MAX_RETRIES = 12
MAX_BACKOFF = 120.0  # rate-limit cooldowns can run several minutes


def _build_oracle_id_set(conn) -> set[str]:
    """Load all oracle_ids from the cards table for fast membership checks."""
    rows = conn.execute("SELECT oracle_id FROM cards").fetchall()
    return {row[0] for row in rows}


def _combo_name_from_cards(card_names: list[str]) -> str:
    """Build a human-readable combo name from card names."""
    if len(card_names) <= 3:
        return " + ".join(card_names)
    return " + ".join(card_names[:3]) + f" (+{len(card_names) - 3})"


def _result_text_from_produces(produces: list[dict]) -> str:
    """Join produced feature names into a result summary."""
    features = [p["feature"]["name"] for p in produces if p.get("feature")]
    return ". ".join(features) if features else ""


def _fetch_page(session: requests.Session, url: str) -> dict:
    """GET a page, retrying on 429/5xx with Retry-After or exponential backoff."""
    for attempt in range(MAX_RETRIES + 1):
        try:
            resp = session.get(url, timeout=REQUEST_TIMEOUT)
        except requests.ConnectionError:
            if attempt == MAX_RETRIES:
                raise
            time.sleep(min(float(2**attempt), MAX_BACKOFF))
            continue

        if resp.status_code == 429 or resp.status_code >= 500:
            if attempt == MAX_RETRIES:
                resp.raise_for_status()
            retry_after = resp.headers.get("Retry-After", "")
            try:
                wait = float(retry_after)
            except ValueError:
                wait = min(float(2**attempt), MAX_BACKOFF)
            print(f"  HTTP {resp.status_code}, retrying in {wait:.0f}s ...")
            time.sleep(wait)
            continue

        resp.raise_for_status()
        return resp.json()

    raise RuntimeError(f"Exhausted retries fetching {url}")


def fetch_combos(*, force: bool = False, db_path: Path = DB_PATH) -> dict:
    """Fetch all commander-legal combos and write to the combos/combo_cards tables.

    Returns a summary dict with counts.
    """
    init_schema(db_path)

    with get_sync_connection(db_path) as conn:
        existing = conn.execute("SELECT COUNT(*) FROM combos").fetchone()[0]
        if existing > 0 and not force:
            print(f"  {existing:,} combos already loaded. Use --force to re-fetch.")
            return {"status": "cached", "combos": existing}

        if force and existing > 0:
            print(f"  Clearing {existing:,} existing combos ...")
            conn.execute("DELETE FROM combo_cards")
            conn.execute("DELETE FROM combos")

        known_ids = _build_oracle_id_set(conn)
        print(f"  {len(known_ids):,} cards in DB for oracle_id matching")

        session = requests.Session()
        session.headers["Accept"] = "application/json"

        combo_rows: list[tuple] = []
        card_rows: list[tuple] = []
        skipped_partial = 0
        skipped_empty = 0
        total_fetched = 0

        url = f"{VARIANTS_URL}?q=legal%3Acommander&limit={PAGE_SIZE}&format=json"
        page_num = 0
        t0 = time.perf_counter()

        while url:
            page_num += 1
            page = _fetch_page(session, url)
            results = page.get("results", [])
            total_fetched += len(results)

            for variant in results:
                if variant.get("status") != "OK":
                    continue

                combo_id = variant["id"]
                uses = variant.get("uses", [])

                card_names = []
                card_oracle_ids = []
                all_resolved = True

                for use in uses:
                    card = use.get("card", {})
                    oracle_id = card.get("oracleId")
                    name = card.get("name", "")
                    if not oracle_id or oracle_id not in known_ids:
                        all_resolved = False
                        break
                    card_names.append(name)
                    card_oracle_ids.append(oracle_id)

                if not card_oracle_ids:
                    skipped_empty += 1
                    continue

                if not all_resolved:
                    skipped_partial += 1
                    continue

                name = _combo_name_from_cards(card_names)
                description = variant.get("description", "")
                result_text = _result_text_from_produces(variant.get("produces", []))

                combo_rows.append((combo_id, name, description, result_text))
                for oid in card_oracle_ids:
                    card_rows.append((combo_id, oid))

            if page_num % 10 == 0:
                elapsed = time.perf_counter() - t0
                print(
                    f"  Page {page_num}: {total_fetched:,} variants fetched, "
                    f"{len(combo_rows):,} combos kept ({elapsed:.1f}s)"
                )

            url = page.get("next")
            if url:
                time.sleep(PAGE_DELAY)

        elapsed = time.perf_counter() - t0
        print(
            f"  Fetched {total_fetched:,} variants in {page_num} pages ({elapsed:.1f}s)"
        )
        print(
            f"  Kept {len(combo_rows):,} combos, "
            f"skipped {skipped_partial:,} (unresolved cards), "
            f"{skipped_empty:,} (no cards)"
        )

        t_insert = time.perf_counter()

        for i in range(0, len(combo_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO combos (combo_id, name, description, result_text) "
                "VALUES (?, ?, ?, ?)",
                combo_rows[i : i + BATCH_SIZE],
            )

        for i in range(0, len(card_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO combo_cards (combo_id, oracle_id) "
                "VALUES (?, ?)",
                card_rows[i : i + BATCH_SIZE],
            )

        insert_elapsed = time.perf_counter() - t_insert

        combo_count = conn.execute("SELECT COUNT(*) FROM combos").fetchone()[0]
        card_link_count = conn.execute("SELECT COUNT(*) FROM combo_cards").fetchone()[0]

        print(f"  Inserted in {insert_elapsed:.2f}s")
        print(f"  Database: {combo_count:,} combos, {card_link_count:,} combo-card links")

        return {
            "status": "fetched",
            "combos": combo_count,
            "combo_cards": card_link_count,
            "skipped_partial": skipped_partial,
            "skipped_empty": skipped_empty,
            "pages": page_num,
            "elapsed": round(elapsed, 1),
        }


if __name__ == "__main__":
    force = "--force" in sys.argv

    if not DB_PATH.exists():
        print(f"ERROR: {DB_PATH} not found.")
        print("Run 'python -m src.load_db' first to create the database.")
        sys.exit(1)

    print("Fetching Commander Spellbook combo data ...")
    result = fetch_combos(force=force)
    print(f"\nDone: {result}")
