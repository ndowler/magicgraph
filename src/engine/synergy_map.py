"""
Synergy Map: compute a node-edge graph for the d3 force-directed visualization.

Edges are derived from three synergy signals between cards in the deck:
  1. Combo co-membership  – cards that appear together in a Commander Spellbook combo
  2. Shared subtypes       – tribal/creature-type overlap (e.g. both are Goblins)
  3. Shared keywords       – mechanical overlap (e.g. both have Haste)
"""

from __future__ import annotations

from collections import defaultdict

import aiosqlite


async def build_synergy_graph(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    deck_oracle_ids: list[str],
    slot_categories: dict[str, str] | None = None,
) -> dict:
    """Return ``{"nodes": [...], "edges": [...]}`` for the synergy map."""

    all_ids = [commander_oracle_id] + [
        oid for oid in deck_oracle_ids if oid != commander_oracle_id
    ]
    id_set = set(all_ids)

    nodes = await _build_nodes(db, all_ids, commander_oracle_id, slot_categories)
    combo_edges = await _combo_edges(db, id_set)
    subtype_edges = await _subtype_edges(db, id_set)
    keyword_edges = await _keyword_edges(db, id_set)

    merged = _merge_edges(combo_edges, subtype_edges, keyword_edges)

    return {"nodes": nodes, "edges": merged}


async def _build_nodes(
    db: aiosqlite.Connection,
    oracle_ids: list[str],
    commander_id: str,
    slot_categories: dict[str, str] | None,
) -> list[dict]:
    if not oracle_ids:
        return []

    ph = ",".join("?" * len(oracle_ids))
    cursor = await db.execute(
        f"SELECT oracle_id, name, image_url, cmc, slot_category "
        f"FROM ("
        f"  SELECT c.oracle_id, c.name, c.image_url, c.cmc, '' AS slot_category "
        f"  FROM cards c WHERE c.oracle_id IN ({ph})"
        f")",
        oracle_ids,
    )
    rows = await cursor.fetchall()

    nodes = []
    for r in rows:
        oid = r[0]
        group = "Commander" if oid == commander_id else (
            (slot_categories or {}).get(oid, "Other")
        )
        nodes.append({
            "id": oid,
            "name": r[1],
            "image_url": r[2],
            "cmc": r[3],
            "group": group,
            "is_commander": oid == commander_id,
        })
    return nodes


async def _combo_edges(
    db: aiosqlite.Connection,
    id_set: set[str],
) -> dict[tuple[str, str], dict]:
    """Edges between cards that co-occur in at least one combo."""
    if not id_set:
        return {}

    ids = list(id_set)
    ph = ",".join("?" * len(ids))

    query = f"""
        SELECT cc1.oracle_id, cc2.oracle_id, COUNT(DISTINCT cc1.combo_id) AS cnt
        FROM combo_cards cc1
        JOIN combo_cards cc2
          ON cc1.combo_id = cc2.combo_id
         AND cc1.oracle_id < cc2.oracle_id
        WHERE cc1.oracle_id IN ({ph})
          AND cc2.oracle_id IN ({ph})
        GROUP BY cc1.oracle_id, cc2.oracle_id
    """
    cursor = await db.execute(query, ids + ids)
    rows = await cursor.fetchall()

    edges: dict[tuple[str, str], dict] = {}
    for r in rows:
        key = (r[0], r[1])
        edges[key] = {"combo_count": r[2]}
    return edges


async def _subtype_edges(
    db: aiosqlite.Connection,
    id_set: set[str],
) -> dict[tuple[str, str], dict]:
    """Edges between cards sharing creature subtypes."""
    if not id_set:
        return {}

    ids = list(id_set)
    ph = ",".join("?" * len(ids))

    query = f"""
        SELECT s1.oracle_id, s2.oracle_id,
               COUNT(*) AS cnt,
               GROUP_CONCAT(s1.subtype_name) AS names
        FROM card_subtypes s1
        JOIN card_subtypes s2
          ON s1.subtype_name = s2.subtype_name
         AND s1.oracle_id < s2.oracle_id
        WHERE s1.oracle_id IN ({ph})
          AND s2.oracle_id IN ({ph})
        GROUP BY s1.oracle_id, s2.oracle_id
    """
    cursor = await db.execute(query, ids + ids)
    rows = await cursor.fetchall()

    edges: dict[tuple[str, str], dict] = {}
    for r in rows:
        key = (r[0], r[1])
        edges[key] = {
            "shared_subtypes": r[2],
            "subtype_names": r[3].split(",") if r[3] else [],
        }
    return edges


async def _keyword_edges(
    db: aiosqlite.Connection,
    id_set: set[str],
) -> dict[tuple[str, str], dict]:
    """Edges between cards sharing keywords."""
    if not id_set:
        return {}

    ids = list(id_set)
    ph = ",".join("?" * len(ids))

    query = f"""
        SELECT k1.oracle_id, k2.oracle_id,
               COUNT(*) AS cnt,
               GROUP_CONCAT(k1.keyword_name) AS names
        FROM card_keywords k1
        JOIN card_keywords k2
          ON k1.keyword_name = k2.keyword_name
         AND k1.oracle_id < k2.oracle_id
        WHERE k1.oracle_id IN ({ph})
          AND k2.oracle_id IN ({ph})
        GROUP BY k1.oracle_id, k2.oracle_id
    """
    cursor = await db.execute(query, ids + ids)
    rows = await cursor.fetchall()

    edges: dict[tuple[str, str], dict] = {}
    for r in rows:
        key = (r[0], r[1])
        edges[key] = {
            "shared_keywords": r[2],
            "keyword_names": r[3].split(",") if r[3] else [],
        }
    return edges


def _merge_edges(
    combo: dict[tuple[str, str], dict],
    subtype: dict[tuple[str, str], dict],
    keyword: dict[tuple[str, str], dict],
) -> list[dict]:
    """Combine the three edge sources into a single weighted edge list.

    Weight formula:
      combo_count * 4.0   (combos are the strongest signal)
      shared_subtypes * 2.0
      shared_keywords * 1.0

    Edges below a minimum weight threshold are dropped to keep the graph readable.
    """
    all_keys = set(combo) | set(subtype) | set(keyword)

    edges: list[dict] = []
    for key in all_keys:
        c = combo.get(key, {})
        s = subtype.get(key, {})
        k = keyword.get(key, {})

        combo_count = c.get("combo_count", 0)
        sub_count = s.get("shared_subtypes", 0)
        kw_count = k.get("shared_keywords", 0)

        weight = combo_count * 4.0 + sub_count * 2.0 + kw_count * 1.0

        if weight < 1.0:
            continue

        types: list[str] = []
        if combo_count:
            types.append("combo")
        if sub_count:
            for name in s.get("subtype_names", []):
                types.append(f"subtype:{name}")
        if kw_count:
            for name in k.get("keyword_names", []):
                types.append(f"keyword:{name}")

        edges.append({
            "source": key[0],
            "target": key[1],
            "weight": round(weight, 2),
            "types": types,
        })

    edges.sort(key=lambda e: e["weight"], reverse=True)
    return edges
