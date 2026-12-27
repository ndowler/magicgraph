# MagicGraph / Tutor

A Commander deck-building engine backed by a structured card knowledge graph. Pick a commander, generate a tuned 100-card list, explore synergies, and refine the deck with scoring grounded in real deck data—not guesswork.

The web app is branded **Tutor**. The repository name is **magicgraph**.

## Features

- **Deck builder** — Generate a Commander-legal 100-card list with ramp, draw, removal, lands, and payoffs balanced to common ratios.
- **Tuning rig** — Adjust budget, power bracket, theme weights, and pinned/banned cards; rebuild with constraints.
- **Explain** — See why a card was included (EDHREC synergy, themes, combos).
- **Deck doctor** — Diagnose ratio and curve issues and get swap suggestions.
- **Combo radar** — Surface known two-card combos from Commander Spellbook data.
- **Synergy map** — Interactive graph of how cards connect to your commander and each other.
- **AI chat** — Natural-language deck help (requires an Anthropic API key).
- **Export** — Export deck lists for Moxfield, Archidekt, and other tools.
- **Saved decks** — Register, log in, and persist decks (JWT auth).

## Architecture

MagicGraph uses a **hybrid graph** instead of LLM-extracting facts from card text:

| Layer | Source | What it captures |
|-------|--------|------------------|
| **Structured** | [Scryfall](https://scryfall.com/) Oracle Cards | Colors, types, keywords, CMC, Commander legality, banlist |
| **Synergy** | [EDHREC](https://edhrec.com/) | Inclusion % and synergy scores per commander |
| **Combos** | [Commander Spellbook](https://commanderspellbook.com/) | Known two-card (and larger) combos |

Card data is ingested into `data/graph.json`, loaded into SQLite (`data/tutor.db`), and served by a FastAPI backend. The Next.js frontend talks to the API at `http://localhost:8000` by default.

For the full roadmap, graph schema, and phased build plan, see [ROADMAP.md](ROADMAP.md).

## Prerequisites

- **Python 3.11+**
- **Node.js 20+** (for the frontend)
- ~500 MB disk space for Scryfall bulk data and the local database

## Quick start

### 1. Clone and install Python dependencies

```bash
git clone https://github.com/ndowler/magicgraph.git
cd magicgraph
python -m venv .venv

# Windows
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate

pip install -e .
```

### 2. Build the card graph and database

```bash
# Download Scryfall Oracle Cards (~160 MB) and build graph.json
python -m src.build_graph --fetch

# Load graph.json into SQLite
python -m src.load_db
```

`build_graph` without `--fetch` reuses `data/oracle-cards.json` if it already exists.

### 3. Optional data enrichment

```bash
# EDHREC recommendations for a commander (cached 7 days)
python -m src.fetch_edhrec "Krenko, Mob Boss"

# Commander Spellbook combos (bulk fetch)
python -m src.fetch_combos
```

EDHREC data is fetched per commander on demand; combo data is a one-time bulk import.

### 4. Start the API

```bash
uvicorn src.api.main:app --reload
```

Health check: [http://localhost:8000/health](http://localhost:8000/health)

### 5. Start the frontend

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Set `NEXT_PUBLIC_API_URL` if the API is not on port 8000:

```bash
# frontend/.env.local
NEXT_PUBLIC_API_URL=http://localhost:8000
```

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | For AI chat | Enables `/deck/chat` and streaming chat endpoints |
| `TUTOR_SECRET_KEY` | Production auth | JWT signing secret (defaults to a dev value) |
| `NEXT_PUBLIC_API_URL` | Frontend | API base URL (default `http://localhost:8000`) |

## Project layout

```
magicgraph/
├── data/                  # Generated: oracle-cards.json, graph.json, tutor.db (gitignored)
├── frontend/              # Next.js app (Tutor UI)
│   └── src/
│       ├── app/           # Pages: home, deck builder, my decks
│       ├── components/    # Deck view, synergy map, doctor, chat, etc.
│       └── lib/           # API client, types, auth helpers
├── src/
│   ├── api/               # FastAPI routes and models
│   ├── db/                # SQLite schema and connection helpers
│   ├── engine/            # Deck builder, scorer, doctor, synergy map
│   ├── build_graph.py     # Scryfall → graph.json
│   ├── load_db.py         # graph.json → tutor.db
│   ├── fetch_scryfall.py  # Download Oracle Cards bulk file
│   ├── fetch_edhrec.py    # Per-commander EDHREC cache
│   ├── fetch_combos.py    # Commander Spellbook import
│   ├── verify_graph.py    # Graph integrity checks
│   └── mcp_server.py      # MCP tools for agents (Cursor, Claude Desktop)
├── ROADMAP.md             # Architecture and phased plan
└── pyproject.toml
```

## API overview

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | API and database status |
| `GET` | `/search?q=` | Commander search |
| `POST` | `/deck/build` | Build a new deck |
| `POST` | `/deck/tune` | Rebuild with constraints |
| `GET` | `/deck/explain/{oracle_id}` | Why a card fits |
| `POST` | `/deck/doctor` | Deck health diagnosis |
| `POST` | `/deck/combos` | Combo radar for a list |
| `POST` | `/deck/synergy-map` | Synergy graph data |
| `POST` | `/deck/export` | Export to external formats |
| `POST` | `/deck/chat` | AI deck assistant |
| `POST` | `/auth/register`, `/auth/login` | User auth |
| `GET` | `/decks` | List saved decks (auth) |

Interactive docs: [http://localhost:8000/docs](http://localhost:8000/docs) when the API is running.

## MCP server

Expose deck-building tools to Cursor or Claude Desktop:

```bash
python -m src.mcp_server
```

Requires `data/tutor.db` to be populated first.

## Development

```bash
# Verify graph.json structure and stats
python -m src.verify_graph

# Rebuild database from scratch
python -m src.load_db --rebuild

# Python linting (optional dev deps)
pip install -e ".[dev]"
ruff check src/
```

## Data sources and attribution

- **Card data & images** — [Scryfall](https://scryfall.com/) (not affiliated with Wizards of the Coast)
- **Deck statistics** — [EDHREC](https://edhrec.com/) unofficial JSON API
- **Combos** — [Commander Spellbook](https://commanderspellbook.com/)

Magic: The Gathering is © Wizards of the Coast. This project is unofficial fan work.

## License

Code is [MIT](LICENSE). Card data, images and names belong to their owners, listed above.
