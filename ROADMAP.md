# MagicGraph — Commander Deck-Builder Roadmap

A knowledge graph of Commander-legal Magic cards, powering a deck-builder app.

## The core decision: hybrid, not pure graphify

Graphify turns a folder of files into a graph by running an **LLM over each file** to extract
entities and relationships. That's the right tool for messy, unstructured input (codebases, PDFs,
docs). MTG card data is the opposite — it's already clean, structured JSON. Running an LLM over
~27k cards to re-derive facts they already publish would be slow, expensive, and less accurate than
just reading the fields.

So we split the graph into two layers:

- **Structured layer (no LLM, exact, free):** colors, color identity, types, subtypes, keywords,
  mana cost/value, set, Commander legality, EDHREC rank. Ingested directly from Scryfall.
- **Semantic layer (LLM, fuzzy, selective):** abstract *themes/archetypes* and *combo* edges that
  aren't in the raw data. This is the only place LLM extraction (graphify-style) earns its cost —
  and even here, EDHREC co-occurrence data gives us most synergy signal empirically, for free.

Graphify's best role here is the **query/serving interface** (its MCP server exposes
`query_graph`, `get_node`, `get_neighbors`, `shortest_path`) plus optional combo extraction on a
filtered subset — not bulk ingestion.

## Data sources

- **Scryfall bulk data** (free, refreshed every 12h). Use the **"Oracle Cards"** file — one record
  per unique card. Fields we need: `oracle_id`, `name`, `color_identity`, `type_line`,
  `oracle_text`, `mana_cost`, `cmc`, `keywords`, `legalities.commander`, `edhrec_rank`,
  `image_uris`. This is the spine of the structured layer.
- **EDHREC** (unofficial JSON endpoints, no key; `pyedhrec` library wraps them). Gives, per
  commander: average deck composition by category (ramp / draw / removal / etc.) with **inclusion %
  and synergy score**. Synergy score = (% of this commander's decks running the card) − (% of
  all decks in that color identity running it). This is aggregated from hundreds of thousands of
  real decks — it's the single most valuable synergy signal and it's empirical, not guessed.
- **LLM theme tagging (optional, later):** tag each card's `oracle_text` with archetype labels
  (tokens, sacrifice, +1/+1 counters, lifegain, mill, reanimator, group hug, etc.) and detect
  two-card combos. Run lazily or on a filtered subset, not the whole pool up front.

## Graph schema (Commander)

Nodes:
- `Card` (props: name, cmc, oracle_text, edhrec_rank, image)
- `Commander` (Cards that can be a commander — legendary creatures / "can be your commander")
- `Color`, `ColorIdentity`
- `Type`, `Subtype` (incl. creature types = tribes)
- `Keyword`, `Theme` (semantic layer)
- `Set`, `Combo`

Edges:
- `(Card)-[:HAS_COLOR_IDENTITY]->(ColorIdentity)` — the gatekeeper rule for Commander
- `(Card)-[:IS_TYPE]->(Type)`, `(Card)-[:HAS_SUBTYPE]->(Subtype)`, `(Card)-[:HAS_KEYWORD]->(Keyword)`
- `(Card)-[:LEGAL_IN_COMMANDER]->(:Format)` (honor the ~50-card banlist)
- `(Commander)-[:RECOMMENDED {synergy, inclusion}]->(Card)` — from EDHREC, weighted
- `(Card)-[:EXHIBITS_THEME]->(Theme)` — semantic layer
- `(Card)-[:COMBOS_WITH]->(Card)` — semantic layer

## Deck-builder logic (what makes it "ultimate")

1. **Pick commander** → derive its `ColorIdentity`.
2. **Filter the pool**: Commander-legal, color identity ⊆ commander's, minus banlist, singleton.
3. **Score each candidate**: weighted blend of EDHREC synergy + inclusion %, shared themes with the
   commander, combo membership, and `edhrec_rank` as a prior for raw power.
4. **Enforce deck shape**: ~99 cards + commander, and the Commander rule-of-thumb ratios
   (~10 ramp, ~10 card draw, ~8-12 removal/interaction, ~36-38 lands, rest payoffs). Balance the
   mana curve.
5. **Output** a 100-card list with reasons ("included because: high synergy with <commander>,
   part of <combo>").

## Phased build plan

- **Phase 0 — Prototype (validate the pipeline).** ✅ COMPLETE. Pull Scryfall Oracle Cards, filter
  to one commander's color identity, build the structured graph, pull that commander's EDHREC data,
  and generate a rough 100-card list. Artifacts: `build_graph.py`, `build_deck.py`, `verify.py`,
  `deck.json`, `Krenko_prototype_deck.txt`.
- **Phase 1 — Structured graph.** ✅ COMPLETE. Full Commander-legal pool (29,911 cards) into
  `data/graph.json`. Automated Scryfall download (`src/fetch_scryfall.py`), full graph builder
  (`src/build_graph.py`), and verification (`src/verify_graph.py`). Graph stats:
  - 31,310 nodes (27,023 Cards + 2,888 Commanders + 32 ColorIdentities + 10 Types + 432 Subtypes + 669 Keywords + 255 Sets + 1 Format)
  - 174,806 edges (HAS_COLOR_IDENTITY, IS_TYPE, HAS_SUBTYPE, HAS_KEYWORD, IN_SET, LEGAL_IN)
  - Banlist enforced at build time (50 cards excluded)
- **Phase 1.5 — Knowledge graph backend.** ✅ COMPLETE. The graph is now a real persisted,
  queryable store, not a static JSON file: generic `nodes`/`edges` property-graph tables in SQLite
  (`src/db/schema.sql`, loaded by `src/load_db.py`) plus a traversal engine
  (`src/graph/backend.py`, `KnowledgeGraph`) with `get_node`, `find_nodes`, `resolve_card` (FTS
  fallback), typed/directional `get_neighbors`, k-hop `neighborhood`, BFS `shortest_path` (with
  rel whitelisting; degenerate LEGAL_IN/IN_SET hubs excluded), `common_neighbors`,
  `subgraph_edges`/`density` cohesion scoring, and persistent `add_node`/`add_edge` for the
  semantic layer. Verified end-to-end by `src/verify_backend.py` (23 checks). Traversal perf on
  the full graph: 2-hop neighborhood ~220ms cold, shortest path ~1ms.
- **Phase 2 — Synergy layer.** ⏳ STARTED. `src/fetch_edhrec.py` now writes EDHREC data both to
  the relational `recommendations` table and into the graph as weighted `RECOMMENDED` edges
  (props: synergy, inclusion_rate, category) — fetched per-commander on demand. Remaining:
  combo ingestion (Commander Spellbook) and optional LLM `Theme` edges.
- **Phase 3 — Deck-builder engine.** Scoring + constraint logic above, exposed as an API.
- **Phase 4 — App.** UI to pick a commander, see suggestions, build/tune the list, view the curve.

## Suggested tech stack

- **Graph store:** Neo4j (graphify pushes Cypher to it directly), or start with a plain `graph.json`
  served by graphify's MCP server for the prototype.
- **Pipeline:** Python (`requests`/`pyedhrec`) for ingestion and scoring.
- **App:** lightweight API (FastAPI) + React/Next front end. Card images come straight from
  Scryfall's `image_uris`.

## Open questions for Phase 2+

- Neo4j vs. graph.json — Phase 1 uses graph.json (~175k edges). If the synergy layer pushes past
  ~1M edges or you want live Cypher queries, migrate to Neo4j.
- How much to invest in the LLM theme/combo layer vs. leaning entirely on EDHREC co-occurrence.
- Whether the app is local-only or hosted (affects the bulk-data refresh story).
