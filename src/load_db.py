"""
Load graph.json into SQLite (data/tutor.db).

Reads the structured graph built by build_graph.py, creates all tables via
schema.sql, and bulk-inserts cards with their types, subtypes, and keywords.

Usage:
    python -m src.load_db              # load from data/graph.json
    python -m src.load_db --rebuild    # delete existing DB and rebuild
"""

import json
import sys
import time
from pathlib import Path

from src.db.connection import DB_PATH, get_sync_connection, init_schema

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
GRAPH_PATH = DATA_DIR / "graph.json"

BATCH_SIZE = 5000


def load(graph_path: Path = GRAPH_PATH, db_path: Path = DB_PATH) -> None:
    print(f"Loading graph from {graph_path} ...")
    t0 = time.perf_counter()

    raw = json.loads(graph_path.read_text(encoding="utf-8"))
    nodes = raw["nodes"]
    edges = raw["edges"]
    t_parse = time.perf_counter() - t0
    print(f"  Parsed {len(nodes):,} nodes, {len(edges):,} edges in {t_parse:.2f}s")

    print(f"Creating schema in {db_path} ...")
    init_schema(db_path)

    # -- Pre-process: build edge lookup tables keyed by source node ID --------
    ci_map: dict[str, str] = {}         # card_id -> color identity symbol
    type_map: dict[str, list[str]] = {} # card_id -> [type_names]
    sub_map: dict[str, list[str]] = {}  # card_id -> [subtype_names]
    kw_map: dict[str, list[str]] = {}   # card_id -> [keyword_names]

    for edge in edges:
        src = edge["src"]
        rel = edge["rel"]
        dst = edge["dst"]

        if rel == "HAS_COLOR_IDENTITY":
            dst_node = nodes.get(dst, {})
            ci_map[src] = dst_node.get("props", {}).get("symbol", "C")
        elif rel == "IS_TYPE":
            type_map.setdefault(src, []).append(nodes[dst]["props"]["name"])
        elif rel == "HAS_SUBTYPE":
            sub_map.setdefault(src, []).append(nodes[dst]["props"]["name"])
        elif rel == "HAS_KEYWORD":
            kw_map.setdefault(src, []).append(nodes[dst]["props"]["name"])

    # -- Collect card rows ----------------------------------------------------
    card_rows = []
    type_rows = []
    sub_rows = []
    kw_rows = []

    for nid, node in nodes.items():
        ntype = node["type"]
        if ntype not in ("Card", "Commander"):
            continue

        oracle_id = nid.removeprefix("card:")
        props = node["props"]
        ci = ci_map.get(nid, "C")
        keywords = kw_map.get(nid, [])

        card_rows.append((
            oracle_id,
            props.get("name"),
            props.get("cmc"),
            props.get("type_line"),
            props.get("oracle_text", ""),
            props.get("edhrec_rank"),
            props.get("image"),
            ci,
            1 if ntype == "Commander" else 0,
            json.dumps(keywords) if keywords else "[]",
        ))

        for t in type_map.get(nid, []):
            type_rows.append((oracle_id, t))
        for s in sub_map.get(nid, []):
            sub_rows.append((oracle_id, s))
        for k in keywords:
            kw_rows.append((oracle_id, k))

    print(f"  Cards: {len(card_rows):,}")
    print(f"  Type relations: {len(type_rows):,}")
    print(f"  Subtype relations: {len(sub_rows):,}")
    print(f"  Keyword relations: {len(kw_rows):,}")

    # -- Graph rows (generic property graph: every node and edge) -------------
    node_rows = [
        (nid, node["type"], json.dumps(node.get("props", {})))
        for nid, node in nodes.items()
    ]
    edge_rows = [
        (e["src"], e["rel"], e["dst"], json.dumps(e.get("props", {})))
        for e in edges
    ]
    print(f"  Graph nodes: {len(node_rows):,}")
    print(f"  Graph edges: {len(edge_rows):,}")

    # -- Bulk insert ----------------------------------------------------------
    with get_sync_connection(db_path) as conn:
        t_insert = time.perf_counter()

        for i in range(0, len(node_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR REPLACE INTO nodes (id, type, props) VALUES (?, ?, ?)",
                node_rows[i:i + BATCH_SIZE],
            )

        for i in range(0, len(edge_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR REPLACE INTO edges (src, rel, dst, props) VALUES (?, ?, ?, ?)",
                edge_rows[i:i + BATCH_SIZE],
            )

        for i in range(0, len(card_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO cards "
                "(oracle_id, name, cmc, type_line, oracle_text, edhrec_rank, "
                "image_url, color_identity, is_commander, keywords_json) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                card_rows[i:i + BATCH_SIZE],
            )

        for i in range(0, len(type_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO card_types (oracle_id, type_name) VALUES (?, ?)",
                type_rows[i:i + BATCH_SIZE],
            )

        for i in range(0, len(sub_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO card_subtypes (oracle_id, subtype_name) VALUES (?, ?)",
                sub_rows[i:i + BATCH_SIZE],
            )

        for i in range(0, len(kw_rows), BATCH_SIZE):
            conn.executemany(
                "INSERT OR IGNORE INTO card_keywords (oracle_id, keyword_name) VALUES (?, ?)",
                kw_rows[i:i + BATCH_SIZE],
            )

        elapsed_insert = time.perf_counter() - t_insert
        print(f"  Inserted in {elapsed_insert:.2f}s")

        # -- Verify -----------------------------------------------------------
        card_count = conn.execute("SELECT COUNT(*) FROM cards").fetchone()[0]
        commander_count = conn.execute(
            "SELECT COUNT(*) FROM cards WHERE is_commander = 1"
        ).fetchone()[0]
        fts_count = conn.execute("SELECT COUNT(*) FROM cards_fts").fetchone()[0]
        node_count = conn.execute("SELECT COUNT(*) FROM nodes").fetchone()[0]
        edge_count = conn.execute("SELECT COUNT(*) FROM edges").fetchone()[0]

    total = time.perf_counter() - t0
    print(f"\n  Database ready: {db_path}")
    print(f"  {card_count:,} cards ({commander_count:,} commanders)")
    print(f"  Graph: {node_count:,} nodes, {edge_count:,} edges")
    print(f"  FTS5 index: {fts_count:,} entries")
    print(f"  Total time: {total:.2f}s")


if __name__ == "__main__":
    if "--rebuild" in sys.argv and DB_PATH.exists():
        print(f"Removing existing {DB_PATH} ...")
        DB_PATH.unlink()

    if DB_PATH.exists() and "--rebuild" not in sys.argv:
        print(f"{DB_PATH} already exists. Use --rebuild to recreate.")
        sys.exit(0)

    if not GRAPH_PATH.exists():
        print(f"ERROR: {GRAPH_PATH} not found.")
        print("Run 'python -m src.build_graph' first to generate it.")
        sys.exit(1)

    load()
