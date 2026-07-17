"""
Phase 1 — Verify the full structured graph against the Scryfall source data.

Checks:
  - All Commander-legal cards present
  - Every card has color identity, at least one type, and legality edge
  - Commander nodes are actually legendary creatures or 'can be your commander'
  - No banned cards slipped in
  - Node/edge counts are plausible
"""

import json
import sys
from collections import Counter
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
ORACLE_PATH = DATA_DIR / "oracle-cards.json"
GRAPH_PATH = DATA_DIR / "graph.json"


def verify(oracle_path: Path = ORACLE_PATH, graph_path: Path = GRAPH_PATH):
    from src.build_graph import COMMANDER_BANLIST, is_playable, can_be_commander

    print("Loading source data ...")
    cards = json.loads(oracle_path.read_text(encoding="utf-8"))
    graph = json.loads(graph_path.read_text(encoding="utf-8"))

    nodes = graph["nodes"]
    edges = graph["edges"]
    errors: list[str] = []

    expected_pool = {c["oracle_id"] for c in cards if is_playable(c)}
    card_nodes = {
        nid: n for nid, n in nodes.items()
        if n["type"] in ("Card", "Commander")
    }
    actual_ids = {nid.removeprefix("card:") for nid in card_nodes}

    # 1. Coverage
    missing = expected_pool - actual_ids
    extra = actual_ids - expected_pool
    if missing:
        errors.append(f"{len(missing)} cards missing from graph")
    if extra:
        errors.append(f"{len(extra)} unexpected cards in graph")

    # 2. Banlist check
    card_names = {n["props"]["name"] for n in card_nodes.values()}
    banned_present = card_names & COMMANDER_BANLIST
    if banned_present:
        errors.append(f"Banned cards in graph: {banned_present}")

    # 3. Edge coverage — every card should have at least CI + type + legality
    edge_by_src: dict[str, set[str]] = {}
    for e in edges:
        edge_by_src.setdefault(e["src"], set()).add(e["rel"])

    cards_missing_ci = []
    cards_missing_type = []
    cards_missing_legality = []
    for cid in card_nodes:
        rels = edge_by_src.get(cid, set())
        if "HAS_COLOR_IDENTITY" not in rels:
            cards_missing_ci.append(cid)
        if "IS_TYPE" not in rels:
            cards_missing_type.append(cid)
        if "LEGAL_IN" not in rels:
            cards_missing_legality.append(cid)

    if cards_missing_ci:
        errors.append(f"{len(cards_missing_ci)} cards missing HAS_COLOR_IDENTITY")
    if cards_missing_type:
        errors.append(f"{len(cards_missing_type)} cards missing IS_TYPE")
    if cards_missing_legality:
        errors.append(f"{len(cards_missing_legality)} cards missing LEGAL_IN")

    # 4. Commander correctness — use oracle_id to avoid token/reprint collisions
    cards_by_oid = {c["oracle_id"]: c for c in cards if is_playable(c)}
    commander_nodes = {nid: n for nid, n in card_nodes.items() if n["type"] == "Commander"}
    bad_commanders = []
    for nid, n in commander_nodes.items():
        oid = nid.removeprefix("card:")
        match = cards_by_oid.get(oid)
        if match and not can_be_commander(match):
            bad_commanders.append(n["props"]["name"])
    if bad_commanders:
        errors.append(f"{len(bad_commanders)} false commanders: {bad_commanders[:5]}")

    # Stats
    type_counts = Counter(n["type"] for n in nodes.values())
    rel_counts = Counter(e["rel"] for e in edges)
    print("\n=== GRAPH VERIFICATION ===")
    print(f"  Nodes: {len(nodes):,}")
    print(f"  Edges: {len(edges):,}")
    print(f"  Node types: {dict(type_counts)}")
    print(f"  Edge types: {dict(rel_counts)}")
    print(f"  Expected pool size: {len(expected_pool):,}")
    print(f"  Actual card nodes:  {len(card_nodes):,}")
    print()

    if errors:
        print("FAILURES:")
        for e in errors:
            print(f"  X {e}")
        return False
    else:
        print("ALL CHECKS PASSED")
        return True


if __name__ == "__main__":
    if not GRAPH_PATH.exists():
        print(f"ERROR: {GRAPH_PATH} not found. Run src.build_graph first.")
        sys.exit(1)
    ok = verify()
    sys.exit(0 if ok else 1)
