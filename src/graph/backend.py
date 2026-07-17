"""
Knowledge graph backend for Tutor.

A property graph persisted in SQLite (nodes/edges tables, loaded by
src.load_db) with an in-memory adjacency index for fast traversal. This is
the query layer every intelligence feature sits on: recommendations,
combo path-finding, bridge cards, cohesion scoring, and explanations are
all traversals over this graph.

Node IDs follow the graph.json convention:
    card:<oracle_id>   ci:<SYMBOL>   type:<Name>   sub:<Name>
    kw:<Name>          set:<code>    fmt:commander
    theme:<slug>       combo:<id>            (semantic layer)

Usage:
    from src.graph import KnowledgeGraph

    kg = KnowledgeGraph()
    krenko = kg.resolve_card("Krenko, Mob Boss")
    kg.get_neighbors(krenko["id"], rel="HAS_SUBTYPE")
    kg.shortest_path(krenko["id"], other["id"])
    kg.density([...deck card node ids...])
"""

import json
import sqlite3
from collections import deque
from pathlib import Path

from src.db.connection import DB_PATH

# Every card is 1 hop from fmt:commander and its set node, so paths through
# these relations are structurally degenerate — excluded from traversal
# unless explicitly whitelisted via `rels`.
DEGENERATE_RELS = frozenset({"LEGAL_IN", "IN_SET"})


class KnowledgeGraph:
    """SQLite-persisted property graph with in-memory traversal index."""

    def __init__(self, db_path: Path = DB_PATH):
        self.db_path = db_path
        self._conn = sqlite3.connect(str(db_path))
        self._conn.row_factory = sqlite3.Row
        # Adjacency index, built lazily on first traversal:
        #   _out[src] = [(rel, dst), ...]     _in[dst] = [(rel, src), ...]
        self._out: dict[str, list[tuple[str, str]]] | None = None
        self._in: dict[str, list[tuple[str, str]]] | None = None
        self._node_types: dict[str, str] | None = None

    def close(self) -> None:
        self._conn.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    # ── Index ─────────────────────────────────────────────────────────────

    def _ensure_index(self) -> None:
        if self._out is not None:
            return
        out: dict[str, list[tuple[str, str]]] = {}
        inc: dict[str, list[tuple[str, str]]] = {}
        for src, rel, dst in self._conn.execute("SELECT src, rel, dst FROM edges"):
            out.setdefault(src, []).append((rel, dst))
            inc.setdefault(dst, []).append((rel, src))
        self._out, self._in = out, inc
        self._node_types = dict(self._conn.execute("SELECT id, type FROM nodes"))

    def _invalidate_index(self) -> None:
        self._out = self._in = self._node_types = None

    # ── Node access ───────────────────────────────────────────────────────

    def get_node(self, node_id: str) -> dict | None:
        """Return {id, type, props} or None."""
        row = self._conn.execute(
            "SELECT id, type, props FROM nodes WHERE id = ?", (node_id,)
        ).fetchone()
        if row is None:
            return None
        return {"id": row["id"], "type": row["type"], "props": json.loads(row["props"])}

    def find_nodes(self, node_type: str | None = None, name: str | None = None,
                   limit: int = 25) -> list[dict]:
        """Find nodes by type and/or (case-insensitive substring) name."""
        clauses, params = [], []
        if node_type:
            clauses.append("type = ?")
            params.append(node_type)
        if name:
            clauses.append("json_extract(props, '$.name') LIKE ?")
            params.append(f"%{name}%")
        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        rows = self._conn.execute(
            f"SELECT id, type, props FROM nodes {where} LIMIT ?", (*params, limit)
        ).fetchall()
        return [{"id": r["id"], "type": r["type"], "props": json.loads(r["props"])}
                for r in rows]

    def resolve_card(self, name: str) -> dict | None:
        """Resolve a card name to its graph node (exact match, then FTS prefix)."""
        row = self._conn.execute(
            "SELECT oracle_id FROM cards WHERE name = ?", (name,)
        ).fetchone()
        if row is None:
            # FTS5 typeahead fallback; quote each term to survive punctuation.
            terms = " ".join(f'"{t}"' for t in name.replace('"', "").split())
            if not terms:
                return None
            row = self._conn.execute(
                "SELECT c.oracle_id FROM cards_fts f "
                "JOIN cards c ON c.rowid = f.rowid "
                "WHERE cards_fts MATCH ? ORDER BY rank LIMIT 1",
                (terms + "*",),
            ).fetchone()
        return self.get_node(f"card:{row['oracle_id']}") if row else None

    # ── Traversal ─────────────────────────────────────────────────────────

    def get_neighbors(self, node_id: str, rel: str | None = None,
                      direction: str = "both", node_type: str | None = None,
                      limit: int | None = None) -> list[dict]:
        """Adjacent nodes with the connecting relation and edge properties.

        Returns [{rel, direction, node: {id, type, props}, props}, ...] where
        `props` are the edge properties and direction is 'out' or 'in'
        relative to node_id.
        """
        if direction not in ("out", "in", "both"):
            raise ValueError(f"direction must be out/in/both, got {direction!r}")
        results = []
        if direction in ("out", "both"):
            q = "SELECT rel, dst AS other, props FROM edges WHERE src = ?"
            params: list = [node_id]
            if rel:
                q += " AND rel = ?"
                params.append(rel)
            for r in self._conn.execute(q, params):
                results.append((r["rel"], "out", r["other"], r["props"]))
        if direction in ("in", "both"):
            q = "SELECT rel, src AS other, props FROM edges WHERE dst = ?"
            params = [node_id]
            if rel:
                q += " AND rel = ?"
                params.append(rel)
            for r in self._conn.execute(q, params):
                results.append((r["rel"], "in", r["other"], r["props"]))

        out = []
        for erel, edir, other, eprops in results:
            node = self.get_node(other)
            if node is None:
                continue
            if node_type and node["type"] != node_type:
                continue
            out.append({"rel": erel, "direction": edir, "node": node,
                        "props": json.loads(eprops)})
            if limit and len(out) >= limit:
                break
        return out

    def _expand(self, node_id: str, rels: frozenset | None) -> list[tuple[str, str]]:
        """Undirected expansion honoring the rel whitelist / degenerate blacklist."""
        steps = []
        for rel, other in self._out.get(node_id, ()):
            if (rels and rel not in rels) or (not rels and rel in DEGENERATE_RELS):
                continue
            steps.append((rel, other))
        for rel, other in self._in.get(node_id, ()):
            if (rels and rel not in rels) or (not rels and rel in DEGENERATE_RELS):
                continue
            steps.append((rel, other))
        return steps

    def neighborhood(self, node_id: str, hops: int = 2,
                     rels: set[str] | None = None,
                     node_type: str | None = None) -> dict[str, int]:
        """All nodes within `hops` undirected steps, mapped to their distance.

        The multi-hop discovery primitive: 'cards two hops from my commander
        through a shared theme' is neighborhood(commander, 2, rels={...}).
        """
        self._ensure_index()
        rels_f = frozenset(rels) if rels else None
        seen = {node_id: 0}
        frontier = deque([(node_id, 0)])
        while frontier:
            cur, d = frontier.popleft()
            if d >= hops:
                continue
            for _rel, other in self._expand(cur, rels_f):
                if other not in seen:
                    seen[other] = d + 1
                    frontier.append((other, d + 1))
        del seen[node_id]
        if node_type:
            seen = {nid: d for nid, d in seen.items()
                    if self._node_types.get(nid) == node_type}
        return seen

    def shortest_path(self, src: str, dst: str, rels: set[str] | None = None,
                      max_depth: int = 8) -> list[dict] | None:
        """Shortest undirected path as [{src, rel, dst}, ...], or None.

        BFS over the in-memory index. LEGAL_IN / IN_SET edges are skipped
        unless whitelisted, so paths go through *meaningful* shared structure
        (subtypes, keywords, themes, combos, recommendations).
        """
        self._ensure_index()
        if src == dst:
            return []
        if self.get_node(src) is None or self.get_node(dst) is None:
            return None
        rels_f = frozenset(rels) if rels else None

        # parents[node] = (prev_node, rel) back toward src
        parents: dict[str, tuple[str, str] | None] = {src: None}
        frontier = deque([(src, 0)])
        while frontier:
            cur, depth = frontier.popleft()
            if depth >= max_depth:
                continue
            for rel, other in self._expand(cur, rels_f):
                if other in parents:
                    continue
                parents[other] = (cur, rel)
                if other == dst:
                    path = []
                    node = dst
                    while parents[node] is not None:
                        prev, prel = parents[node]
                        path.append({"src": prev, "rel": prel, "dst": node})
                        node = prev
                    path.reverse()
                    return path
                frontier.append((other, depth + 1))
        return None

    def common_neighbors(self, a: str, b: str, rels: set[str] | None = None,
                         node_type: str | None = None) -> list[dict]:
        """Nodes adjacent to both a and b — the 'why do these belong together'
        primitive (shared tribes, keywords, themes, combos)."""
        self._ensure_index()
        rels_f = frozenset(rels) if rels else None
        na = {other for _rel, other in self._expand(a, rels_f)}
        nb = {other for _rel, other in self._expand(b, rels_f)}
        shared = na & nb
        nodes = [self.get_node(nid) for nid in shared]
        return [n for n in nodes if n and (not node_type or n["type"] == node_type)]

    # ── Subgraph metrics ──────────────────────────────────────────────────

    def subgraph_edges(self, node_ids: set[str] | list[str],
                       rels: set[str] | None = None) -> list[dict]:
        """Edges whose endpoints are both inside node_ids."""
        self._ensure_index()
        ids = set(node_ids)
        rels_f = frozenset(rels) if rels else None
        found = []
        for src in ids:
            for rel, dst in self._out.get(src, ()):
                if dst not in ids:
                    continue
                if (rels_f and rel not in rels_f) or \
                        (not rels_f and rel in DEGENERATE_RELS):
                    continue
                found.append({"src": src, "rel": rel, "dst": dst})
        return found

    def density(self, node_ids: set[str] | list[str],
                rels: set[str] | None = None) -> float:
        """Cohesion score: internal edges / possible pairs (0..1+).

        A tight deck is a dense subgraph; a pile of good-stuff is sparse.
        Direct card↔card edges (RECOMMENDED, COMBOS_WITH) count 1x; pairs
        that only share hub nodes should be scored via shared_structure().
        """
        ids = set(node_ids)
        n = len(ids)
        if n < 2:
            return 0.0
        return len(self.subgraph_edges(ids, rels)) / (n * (n - 1) / 2)

    # ── Mutation (semantic layer lands through these) ─────────────────────

    def add_node(self, node_id: str, node_type: str, **props) -> dict:
        self._conn.execute(
            "INSERT OR REPLACE INTO nodes (id, type, props) VALUES (?, ?, ?)",
            (node_id, node_type, json.dumps(props)),
        )
        self._conn.commit()
        if self._node_types is not None:
            self._node_types[node_id] = node_type
        return {"id": node_id, "type": node_type, "props": props}

    def add_edge(self, src: str, rel: str, dst: str, **props) -> None:
        for endpoint in (src, dst):
            if self.get_node(endpoint) is None:
                raise ValueError(f"add_edge: node {endpoint!r} does not exist")
        existed = self._conn.execute(
            "SELECT 1 FROM edges WHERE src = ? AND rel = ? AND dst = ?",
            (src, rel, dst),
        ).fetchone()
        self._conn.execute(
            "INSERT OR REPLACE INTO edges (src, rel, dst, props) VALUES (?, ?, ?, ?)",
            (src, rel, dst, json.dumps(props)),
        )
        self._conn.commit()
        if self._out is not None and not existed:
            self._out.setdefault(src, []).append((rel, dst))
            self._in.setdefault(dst, []).append((rel, src))

    # ── Stats ─────────────────────────────────────────────────────────────

    def stats(self) -> dict:
        node_counts = dict(self._conn.execute(
            "SELECT type, COUNT(*) FROM nodes GROUP BY type"))
        edge_counts = dict(self._conn.execute(
            "SELECT rel, COUNT(*) FROM edges GROUP BY rel"))
        return {
            "nodes": sum(node_counts.values()),
            "edges": sum(edge_counts.values()),
            "node_types": node_counts,
            "edge_rels": edge_counts,
        }
