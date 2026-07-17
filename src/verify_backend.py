"""
Verify the knowledge graph backend end-to-end against the real database.

Exercises every KnowledgeGraph operation on live data and asserts sane
results. Exits non-zero on any failure.

Usage:
    python -m src.verify_backend
"""

import sys
import time

from src.db.connection import DB_PATH
from src.graph import KnowledgeGraph

FAILURES: list[str] = []


def check(label: str, ok: bool, detail: str = ""):
    mark = "PASS" if ok else "FAIL"
    print(f"  [{mark}] {label}" + (f" — {detail}" if detail else ""))
    if not ok:
        FAILURES.append(label)


def main() -> int:
    if not DB_PATH.exists():
        print(f"ERROR: {DB_PATH} not found. Run 'python -m src.load_db --rebuild'.")
        return 1

    kg = KnowledgeGraph()

    # ── Stats ──────────────────────────────────────────────────────────────
    print("\n1. Graph stats")
    stats = kg.stats()
    print(f"  {stats['nodes']:,} nodes, {stats['edges']:,} edges")
    print(f"  Node types: {stats['node_types']}")
    print(f"  Edge rels:  {stats['edge_rels']}")
    check("nodes loaded", stats["nodes"] > 30_000, f"{stats['nodes']:,}")
    check("edges loaded", stats["edges"] > 170_000, f"{stats['edges']:,}")
    check("commanders present", stats["node_types"].get("Commander", 0) > 2_000)

    # ── Node lookup ────────────────────────────────────────────────────────
    print("\n2. Node lookup")
    krenko = kg.resolve_card("Krenko, Mob Boss")
    check("resolve_card exact", krenko is not None
          and krenko["props"]["name"] == "Krenko, Mob Boss",
          krenko["id"] if krenko else "not found")
    check("resolve_card is Commander", krenko["type"] == "Commander")

    fuzzy = kg.resolve_card("Skirk Prospector")
    check("resolve_card second card", fuzzy is not None)

    missing = kg.get_node("card:no-such-id")
    check("get_node missing -> None", missing is None)

    found = kg.find_nodes(node_type="Subtype", name="Goblin")
    check("find_nodes Subtype 'Goblin'", any(
        n["props"].get("name") == "Goblin" for n in found))

    # ── Neighbors ──────────────────────────────────────────────────────────
    print("\n3. Neighbors")
    kid = krenko["id"]
    subs = kg.get_neighbors(kid, rel="HAS_SUBTYPE")
    sub_names = {n["node"]["props"]["name"] for n in subs}
    check("Krenko HAS_SUBTYPE Goblin", "Goblin" in sub_names, str(sub_names))

    ci = kg.get_neighbors(kid, rel="HAS_COLOR_IDENTITY")
    check("Krenko color identity R", ci and ci[0]["node"]["props"]["symbol"] == "R")

    goblin = kg.find_nodes(node_type="Subtype", name="Goblin")
    goblin_id = next(n["id"] for n in goblin if n["props"]["name"] == "Goblin")
    tribe = kg.get_neighbors(goblin_id, rel="HAS_SUBTYPE", direction="in")
    check("Goblin tribe has many members (incoming edges)", len(tribe) > 300,
          f"{len(tribe)} goblins")

    # ── Multi-hop neighborhood ─────────────────────────────────────────────
    print("\n4. Multi-hop neighborhood")
    t0 = time.perf_counter()
    hood = kg.neighborhood(kid, hops=2, rels={"HAS_SUBTYPE"}, node_type="Card")
    dt = (time.perf_counter() - t0) * 1000
    check("2-hop via HAS_SUBTYPE finds tribe-mates", len(hood) > 200,
          f"{len(hood)} cards in {dt:.0f}ms")
    check("all results at distance 2", all(d == 2 for d in hood.values()))

    # ── Shortest path ──────────────────────────────────────────────────────
    print("\n5. Shortest path")
    prospector = kg.resolve_card("Skirk Prospector")
    t0 = time.perf_counter()
    path = kg.shortest_path(kid, prospector["id"])
    dt = (time.perf_counter() - t0) * 1000
    check("path Krenko -> Skirk Prospector exists", path is not None,
          f"{len(path) if path else 0} hops in {dt:.0f}ms")
    # 1 hop once RECOMMENDED edges are loaded (direct synergy edge);
    # 2 hops on a structured-only DB (via a shared hub like ci:R or Goblin).
    check("path is 1-2 hops", path is not None and 1 <= len(path) <= 2)
    if path:
        rendered = " -> ".join(
            f"{kg.get_node(s['dst'])['props'].get('name', s['dst'])}" for s in path)
        print(f"  Path: {krenko['props']['name']} -> {rendered}")

    # Unrelated colors should still connect via generic hubs (e.g. IS_TYPE
    # Creature) but NOT via LEGAL_IN/IN_SET, which are excluded.
    island = kg.resolve_card("Island")
    mountain = kg.resolve_card("Mountain")
    path2 = kg.shortest_path(island["id"], mountain["id"])
    check("degenerate rels excluded from paths", path2 is None or all(
        s["rel"] not in ("LEGAL_IN", "IN_SET") for s in path2))

    check("path with impossible rel filter -> None",
          kg.shortest_path(kid, island["id"], rels={"COMBOS_WITH"}) is None)
    check("path to self -> []", kg.shortest_path(kid, kid) == [])

    # ── Common neighbors ───────────────────────────────────────────────────
    print("\n6. Common neighbors")
    shared = kg.common_neighbors(kid, prospector["id"])
    shared_names = {n["props"].get("name") for n in shared}
    check("Krenko & Prospector share Goblin", "Goblin" in shared_names,
          str(sorted(x for x in shared_names if x)))

    # ── Subgraph density ───────────────────────────────────────────────────
    print("\n7. Subgraph metrics")
    goblins = list(kg.neighborhood(goblin_id, hops=1, node_type="Card"))[:30]
    goblins.append(kid)
    edges_in = kg.subgraph_edges(goblins)
    # Card->Card edges only exist once the synergy layer is fetched, so a
    # structured-only DB legitimately has 0 internal card-card edges.
    check("subgraph_edges runs", isinstance(edges_in, list),
          f"{len(edges_in)} internal edges among {len(goblins)} goblins")
    d = kg.density(goblins)
    check("density in range", 0.0 <= d <= 1.5, f"{d:.4f}")
    check("density of <2 nodes is 0", kg.density([kid]) == 0.0)

    # ── Mutation (semantic layer) ──────────────────────────────────────────
    print("\n8. Mutation")
    kg.add_node("theme:_verify_test", "Theme", name="_verify_test")
    kg.add_edge(kid, "EXHIBITS_THEME", "theme:_verify_test", weight=0.9)
    themes = kg.get_neighbors(kid, rel="EXHIBITS_THEME")
    check("add_node/add_edge visible in traversal",
          any(t["node"]["id"] == "theme:_verify_test" for t in themes))
    check("edge props persisted",
          any(t["props"].get("weight") == 0.9 for t in themes))
    try:
        kg.add_edge(kid, "COMBOS_WITH", "card:nonexistent")
        check("add_edge rejects missing node", False)
    except ValueError:
        check("add_edge rejects missing node", True)
    # Clean up test artifacts.
    kg._conn.execute("DELETE FROM edges WHERE dst = 'theme:_verify_test'")
    kg._conn.execute("DELETE FROM nodes WHERE id = 'theme:_verify_test'")
    kg._conn.commit()

    # ── RECOMMENDED edges (present only if fetch_edhrec has run) ───────────
    print("\n9. Synergy layer")
    rec_count = stats["edge_rels"].get("RECOMMENDED", 0)
    if rec_count:
        recs = kg.get_neighbors(kid, rel="RECOMMENDED", direction="out")
        print(f"  {rec_count:,} RECOMMENDED edges total; "
              f"{len(recs)} for Krenko")
        if recs:
            top = max(recs, key=lambda r: r["props"].get("synergy", 0))
            print(f"  Top synergy: {top['node']['props']['name']} "
                  f"({top['props'].get('synergy')})")
            check("RECOMMENDED edges carry synergy props",
                  "synergy" in top["props"])
    else:
        print("  (none yet — run 'python -m src.fetch_edhrec \"Krenko, Mob Boss\"' to add)")

    kg.close()

    print(f"\n{'=' * 60}")
    if FAILURES:
        print(f"FAILED: {len(FAILURES)} check(s): {FAILURES}")
        return 1
    print("All checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
