"""
Phase 1 — Build the full Commander-legal structured graph.

Reads Scryfall Oracle Cards and produces graph.json containing every
Commander-legal card with its color identity, types, subtypes, keywords,
and legality edges.  Cards eligible to be commanders are tagged as such.

Usage:
    python -m src.build_graph              # uses data/oracle-cards.json
    python -m src.build_graph --fetch      # download first, then build
"""

import json
import sys
import time
from collections import Counter
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
ORACLE_PATH = DATA_DIR / "oracle-cards.json"
GRAPH_PATH = DATA_DIR / "graph.json"

EXCLUDED_LAYOUTS = frozenset({
    "token", "double_faced_token", "emblem",
    "art_series", "planar", "scheme", "vanguard",
})

COMMANDER_BANLIST = frozenset({
    "Ancestral Recall", "Balance", "Biorhythm", "Black Lotus",
    "Braids, Cabal Minion", "Chaos Orb", "Coalition Victory", "Channel",
    "Dockside Extortionist", "Emrakul, the Aeons Torn",
    "Erayo, Soratami Ascendant", "Falling Star", "Fastbond", "Flash",
    "Gifts Ungiven", "Golos, Tireless Pilgrim", "Griselbrand",
    "Hullbreacher", "Iona, Shield of Emeria", "Jeweled Lotus", "Karakas",
    "Leovold, Emissary of Trest", "Library of Alexandria",
    "Limited Resources", "Lutri, the Spellchaser", "Mana Crypt",
    "Mox Emerald", "Mox Jet", "Mox Pearl", "Mox Ruby", "Mox Sapphire",
    "Nadu, Winged Wisdom", "Panoptic Mirror", "Paradox Engine",
    "Primeval Titan", "Prophet of Kruphix", "Recurring Nightmare",
    "Rofellos, Llanowar Emissary", "Shahrazad", "Sundering Titan",
    "Sway of the Stars", "Sylvan Primordial", "Time Vault", "Time Walk",
    "Timetwister", "Tinker", "Tolarian Academy", "Trade Secrets",
    "Upheaval", "Worldfire", "Yawgmoth's Bargain",
})

# Supertypes stripped before extracting card types
SUPERTYPES = frozenset({"Legendary", "Basic", "Snow", "World", "Ongoing"})


# ── Helpers ──────────────────────────────────────────────────────────────────

def is_playable(card: dict) -> bool:
    """True if the card is a real, paper-playable Commander-legal card."""
    if card.get("layout") in EXCLUDED_LAYOUTS:
        return False
    if "paper" not in card.get("games", []):
        return False
    if card.get("legalities", {}).get("commander") != "legal":
        return False
    if card.get("name") in COMMANDER_BANLIST:
        return False
    return True


def can_be_commander(card: dict) -> bool:
    """True if this card is eligible as a commander."""
    type_line = card.get("type_line", "")
    oracle = card.get("oracle_text", "")

    is_legendary_creature = "Legendary" in type_line and "Creature" in type_line
    has_commander_clause = "can be your commander" in oracle.lower()
    return is_legendary_creature or has_commander_clause


def parse_types(type_line: str) -> tuple[list[str], list[str]]:
    """Split a type line into (types, subtypes), stripping supertypes."""
    halves = type_line.split("—", 1)
    raw_types = halves[0].split()
    types = [t for t in raw_types if t not in SUPERTYPES and t != "//"]
    subtypes = halves[1].split() if len(halves) > 1 else []
    subtypes = [s for s in subtypes if s != "//"]
    return types, subtypes


def color_identity_key(identity: list[str]) -> str:
    """Canonical string for a color identity (e.g. 'BRG' or 'C' for colorless)."""
    return "".join(sorted(identity)) or "C"


# ── Graph builder ────────────────────────────────────────────────────────────

class GraphBuilder:
    def __init__(self):
        self.nodes: dict[str, dict] = {}
        self.edges: list[dict] = []

    def add_node(self, nid: str, ntype: str, **props):
        if nid not in self.nodes:
            self.nodes[nid] = {"type": ntype, "props": props}

    def add_edge(self, src: str, rel: str, dst: str, **props):
        self.edges.append({"src": src, "rel": rel, "dst": dst, "props": props})

    def ingest_card(self, card: dict):
        oid = card["oracle_id"]
        cid = f"card:{oid}"

        node_type = "Commander" if can_be_commander(card) else "Card"
        self.add_node(cid, node_type,
                      name=card["name"],
                      cmc=card.get("cmc"),
                      type_line=card.get("type_line"),
                      edhrec_rank=card.get("edhrec_rank"),
                      oracle_text=card.get("oracle_text", ""),
                      image=card.get("image_uris", {}).get("normal"))

        # Color identity
        ci = color_identity_key(card.get("color_identity", []))
        ci_id = f"ci:{ci}"
        self.add_node(ci_id, "ColorIdentity", symbol=ci)
        self.add_edge(cid, "HAS_COLOR_IDENTITY", ci_id)

        # Types and subtypes
        types, subtypes = parse_types(card.get("type_line", ""))
        for t in types:
            tid = f"type:{t}"
            self.add_node(tid, "Type", name=t)
            self.add_edge(cid, "IS_TYPE", tid)
        for st in subtypes:
            sid = f"sub:{st}"
            self.add_node(sid, "Subtype", name=st)
            self.add_edge(cid, "HAS_SUBTYPE", sid)

        # Keywords
        for kw in card.get("keywords", []):
            kwid = f"kw:{kw}"
            self.add_node(kwid, "Keyword", name=kw)
            self.add_edge(cid, "HAS_KEYWORD", kwid)

        # Set
        set_code = card.get("set")
        set_name = card.get("set_name")
        if set_code:
            setid = f"set:{set_code}"
            self.add_node(setid, "Set", code=set_code, name=set_name or set_code)
            self.add_edge(cid, "IN_SET", setid)

        # Commander legality
        self.add_node("fmt:commander", "Format", name="Commander")
        self.add_edge(cid, "LEGAL_IN", "fmt:commander")

    def to_dict(self) -> dict:
        return {"nodes": self.nodes, "edges": self.edges}


# ── Main ─────────────────────────────────────────────────────────────────────

def build(oracle_path: Path = ORACLE_PATH, graph_path: Path = GRAPH_PATH) -> dict:
    print(f"Loading {oracle_path} ...")
    cards = json.loads(oracle_path.read_text(encoding="utf-8"))
    print(f"  Total cards in Scryfall dump: {len(cards)}")

    pool = [c for c in cards if is_playable(c)]
    print(f"  Commander-legal pool (after banlist): {len(pool)}")

    g = GraphBuilder()
    t0 = time.perf_counter()
    for card in pool:
        g.ingest_card(card)
    elapsed = time.perf_counter() - t0

    graph = g.to_dict()
    graph_path.parent.mkdir(parents=True, exist_ok=True)
    graph_path.write_text(json.dumps(graph), encoding="utf-8")

    # Stats
    type_counts = Counter(n["type"] for n in g.nodes.values())
    print(f"\n  Built graph in {elapsed:.2f}s")
    print(f"  Nodes: {len(g.nodes):,}")
    print(f"  Edges: {len(g.edges):,}")
    print(f"  Node types: {dict(type_counts)}")
    commanders = sum(1 for n in g.nodes.values() if n["type"] == "Commander")
    print(f"  Commanders: {commanders:,}")
    print(f"\n  Saved -> {graph_path}")
    return graph


if __name__ == "__main__":
    if "--fetch" in sys.argv:
        from src.fetch_scryfall import download
        download()

    if not ORACLE_PATH.exists():
        print(f"ERROR: {ORACLE_PATH} not found. Run with --fetch or place the file manually.")
        sys.exit(1)

    build()
