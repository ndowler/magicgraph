---
name: Tutor MVP Implementation
overview: Implement the Tutor MVP deck-builder application with a local SQLite database (graph data + user decks), EDHREC synergy layer, FastAPI build/score engine, and a Next.js frontend with the full commander-to-deck core loop and intelligence features. Everything runs locally with zero external services.
todos:
  - id: m0-infra
    content: "M0: Project config (pyproject.toml), SQLite schema + init script, load graph.json into SQLite tables"
    status: pending
  - id: m1-edhrec
    content: "M1.1: Build EDHREC fetcher (`src/fetch_edhrec.py`) and write RECOMMENDED rows into SQLite"
    status: pending
  - id: m1-combos
    content: "M1.2: Build Commander Spellbook combo fetcher (`src/fetch_combos.py`) and write combo data into SQLite"
    status: completed
  - id: m1-engine
    content: "M1.3: Implement scoring engine (`src/engine/scorer.py`) and deck builder (`src/engine/builder.py`) with SQL-backed queries"
    status: completed
  - id: m1-api
    content: "M1.4: Create FastAPI backend with commander search, deck build/tune, explain, combos, doctor, export, and user/deck CRUD endpoints"
    status: completed
  - id: m2-frontend-setup
    content: "M2.1: Initialize Next.js project in `frontend/` with Tailwind + shadcn/ui + d3"
    status: completed
  - id: m2-onboarding
    content: "M2.2: Build commander search landing page with typeahead and 'Surprise me' button"
    status: completed
  - id: m2-deck-view
    content: "M2.3: Build deck view page - card grid grouped by role, card images, click-to-explain"
    status: completed
  - id: m2-tuning-rig
    content: "M2.4: Build tuning rig (budget slider, power dial, theme weights, pet cards, bans) with live rebuild"
    status: completed
  - id: m2-export
    content: "M2.5: Build export modal (plain text, Moxfield, Archidekt formats) + save deck"
    status: completed
  - id: m3-combo-radar
    content: "M3.1: Build Combo Radar panel (active combos + one-away detection)"
    status: completed
  - id: m3-deck-doctor
    content: "M3.2: Build Deck Doctor panel (curve analysis, category benchmarks, diagnostics with fixes)"
    status: completed
  - id: m3-explain
    content: "M3.3: Build Explain Everything panel (reason paths per card from scoring breakdown)"
    status: completed
  - id: m4-synergy-map
    content: "M4.1: Build Synergy Map (d3 force-directed graph of deck cards + synergy edges)"
    status: completed
  - id: m4-nl-chat
    content: "M4.2: Build 'Talk to your deck' NL interface (chat UI + Claude constraint parsing + MCP integration)"
    status: completed
isProject: false
---

# Tutor MVP Implementation Plan

## Current State

The project has Phase 0 and Phase 1 complete:
- [src/fetch_scryfall.py](src/fetch_scryfall.py) - downloads Scryfall Oracle Cards
- [src/build_graph.py](src/build_graph.py) - builds full Commander-legal structured graph (31,310 nodes, 174,806 edges)
- [src/verify_graph.py](src/verify_graph.py) - graph verification
- [build_deck.py](build_deck.py) - Phase 0 prototype: scores/builds a Krenko deck from EDHREC JSON
- `data/graph.json` - the built structured graph

**Missing:** No API, no frontend, no EDHREC pipeline integration, no scoring engine, no MCP server, no combo/theme data.

---

## Architecture

```mermaid
graph TD
    subgraph dataLayer [Data Sources]
        Scryfall[Scryfall Bulk JSON]
        EDHREC[EDHREC JSON endpoints]
        ComboSpellbook[Commander Spellbook API]
    end

    subgraph ingestLayer [Ingest Pipeline]
        FetchScryfall[fetch_scryfall.py]
        BuildGraph[build_graph.py]
        FetchEDHREC[fetch_edhrec.py]
        FetchCombos[fetch_combos.py]
        LoadDB[load_db.py]
    end

    subgraph dbLayer [Local SQLite]
        SQLite["tutor.db (single file)"]
    end

    subgraph apiLayer [FastAPI Backend]
        BuildEngine[Build/Score Engine]
        DeckAPI[Deck API endpoints]
        UserAPI[User/Auth API]
        ComboRadar[Combo Radar]
        DeckDoctor[Deck Doctor]
    end

    subgraph frontendLayer [Next.js Frontend]
        SearchBox[Commander Search]
        DeckView[Deck View with roles]
        TuningRig[Tuning Rig - sliders]
        ExplainPanel[Explain Everything]
        SynergyMap[Synergy Map - d3]
        ExportPanel[Export + Save]
    end

    Scryfall --> FetchScryfall --> BuildGraph
    BuildGraph --> LoadDB --> SQLite
    EDHREC --> FetchEDHREC --> SQLite
    ComboSpellbook --> FetchCombos --> SQLite
    SQLite --> BuildEngine
    SQLite --> UserAPI
    BuildEngine --> DeckAPI
    UserAPI --> DeckAPI
    DeckAPI --> SearchBox
    DeckAPI --> DeckView
    DeckAPI --> TuningRig
    DeckAPI --> ComboRadar
    DeckAPI --> DeckDoctor
    DeckAPI --> ExplainPanel
    DeckAPI --> SynergyMap
    DeckAPI --> ExportPanel
```

---

## Database Design — Single SQLite File (`data/tutor.db`)

Everything in one local file. No Docker, no external services. Just `python -m src.load_db` and the DB is ready.

### Card/Graph Tables (loaded from graph.json + Scryfall)

- **cards** - oracle_id (PK), name, cmc, type_line, oracle_text, edhrec_rank, image_url, color_identity, is_commander, keywords_json
- **card_types** - oracle_id (FK), type_name
- **card_subtypes** - oracle_id (FK), subtype_name
- **card_keywords** - oracle_id (FK), keyword_name
- **cards_fts** - FTS5 virtual table on cards.name for fast typeahead

### Synergy Tables (from EDHREC + Commander Spellbook)

- **recommendations** - commander_oracle_id, card_oracle_id, synergy, inclusion_rate, category, fetched_at
- **combos** - combo_id (PK), name, description, result_text
- **combo_cards** - combo_id (FK), oracle_id (FK)

### User/Deck Tables

- **users** - id (PK), email, password_hash, created_at
- **decks** - id (PK), user_id (FK), commander_oracle_id, name, constraints_json, created_at, updated_at
- **deck_cards** - deck_id (FK), oracle_id (FK), slot_category, score, explanation

### Key Indexes

- FTS5 on `cards.name` for typeahead search
- `cards(color_identity, is_commander)` for pool filtering
- `recommendations(commander_oracle_id)` for synergy lookups
- `combo_cards(oracle_id)` for combo membership checks
- `decks(user_id)` for listing user's decks

### Graph-Style Queries via SQL

Graph traversals are done via JOINs on the relational tables:
- **Shared themes/types:** cards sharing subtypes or keywords with the commander = JOIN on card_subtypes/card_keywords
- **Combo path-finding:** combo_cards self-join to find cards in the same combo group
- **One-away combos:** find combos where N-1 cards are in the deck (simple WHERE/HAVING)
- **Cohesion:** count shared edges between all pairs in the deck via self-joins

This trades graph DB expressiveness for zero-dependency local operation. For the MVP feature set, SQL JOINs cover all required queries.

---

## Milestone 0 — Infrastructure

### M0: Database + Project Setup

1. Create `pyproject.toml` with all Python deps (fastapi, uvicorn, aiosqlite, pydantic, python-jose, passlib, httpx)
2. Create `src/db/schema.sql` — full DDL for all tables + indexes + FTS5
3. Create `src/db/connection.py` — SQLite connection helper (WAL mode, foreign keys on)
4. Create `src/load_db.py` — reads `data/graph.json`, creates `data/tutor.db`, populates all card/graph tables with proper indexes
5. Startup: FastAPI app calls `load_db` if `tutor.db` doesn't exist, otherwise connects to existing file

---

## Milestone 1 — Synergy Layer + API

### M1.1: EDHREC Integration Pipeline

Create `src/fetch_edhrec.py` that, given a commander name:
1. Hits the unofficial EDHREC JSON endpoint (`https://json.edhrec.com/pages/commanders/{name}.json`)
2. Parses cardlists into recommendation records with synergy score + inclusion rate + category
3. Inserts rows into the `recommendations` table in SQLite
4. Skips re-fetch if existing rows have `fetched_at` < 7 days old

### M1.2: Combo Data from Commander Spellbook

Create `src/fetch_combos.py`:
1. Pull from Commander Spellbook API (`https://backend.commanderspellbook.com/variant-aliases/`)
2. Insert `combos` and `combo_cards` rows into SQLite
3. Store combo description/result text for display

### M1.3: Scoring Engine

Create `src/engine/scorer.py` implementing the scoring formula from the feature plan:

```python
score(card) = w1 * edhrec_synergy
            + w2 * edhrec_inclusion_rate
            + w3 * shared_theme_strength
            + w4 * combo_membership
            + w5 * role_fit
            - w6 * price_penalty
            - w7 * power_mismatch
```

Create `src/engine/builder.py`:
- Accepts commander + constraints (budget, power bracket, theme weights, pinned cards, banned cards)
- Queries SQLite for the legal pool filtered by color identity
- Fetches EDHREC data on-demand if not cached in DB
- Scores all candidates using SQL JOINs (theme overlap = shared subtypes/keywords, combo membership = combo_cards count)
- Fills deck shape slots (ramp/draw/removal/lands/payoffs) using EDHREC categories
- Returns a 100-card deck with per-card scores and explanation paths

### M1.4: FastAPI Backend

Create `src/api/` with:
- `main.py` - FastAPI app (opens SQLite on startup, creates DB if missing)
- `routes/auth.py` - `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `routes/commanders.py` - `GET /commanders/search?q=` (FTS5 on SQLite)
- `routes/deck.py`:
  - `POST /deck/build` - build a deck given commander + constraints
  - `POST /deck/tune` - rebuild with updated constraints
  - `GET /deck/explain/{card_id}` - explanation path for a card
  - `POST /deck/save` - persist deck to SQLite (requires auth)
  - `GET /decks` - list user's saved decks
  - `GET /decks/{id}` - load a saved deck
  - `DELETE /decks/{id}` - delete a saved deck
- `routes/combos.py` - `GET /deck/combos` - combo radar via combo_cards JOINs
- `routes/doctor.py` - `GET /deck/doctor` - diagnostics
- `routes/export.py` - `POST /deck/export` - text/moxfield/archidekt formats

---

## Milestone 2 — UI Core Loop

### M2.1: Next.js Project Setup

Initialize in `frontend/`:
- Next.js 14+ with App Router
- Tailwind CSS + shadcn/ui for components
- d3.js for the Synergy Map

### M2.2: Commander Search (Onboarding)

- Landing page: single search box "Who's your commander?"
- Typeahead hitting `GET /commanders/search`
- "Surprise me" button hitting a random under-played commander endpoint
- On selection, triggers the auto-build

### M2.3: Deck View

- Grid/list view of the 100 cards grouped by role (Ramp, Draw, Removal, Lands, Payoffs, etc.)
- Card images from Scryfall `image_uris`
- Animated build: cards appear grouped, with a brief stagger animation
- Click a card to see its explain path

### M2.4: Tuning Rig

Right rail with:
- Budget slider ($50 - unlimited), mapped to `w6` weight
- Power dial (brackets 1-5), mapped to `w7` weight + filter
- Theme weight sliders (derived from commander's detected themes)
- Pet cards input (search + pin)
- House bans input (search + ban)

Each change fires `POST /deck/tune` and animates the diff.

### M2.5: Export

- Modal with format selector (plain text / Moxfield / Archidekt)
- Copy to clipboard + download as file
- Moxfield format: `1 Card Name`
- Archidekt format: CSV with categories

---

## Milestone 3 — Intelligence Features

### M3.1: Combo Radar

Bottom dock panel showing:
- Active combos in the deck (from `COMBOS_WITH` edges between cards in the 99)
- One-away combos (cards one hop away that complete a combo)
- Each combo shows the cards involved + the line explained in English

### M3.2: Deck Doctor

Bottom dock panel with diagnostics:
- Mana curve analysis (bar chart, flags top-heavy above 4 CMC)
- Category count vs. benchmarks (ramp/draw/removal/interaction)
- Board wipe recovery check
- Each diagnosis links to a graph-sourced fix (the best card to add)

### M3.3: Explain Everything

On hover/click any card:
- Tooltip or side panel showing the reason path
- Format: "Included because: {synergy score} with {commander}, fills {category} slot, shares {theme} theme, enables {combo line}"
- The explanation is derived from the scoring breakdown

---

## Milestone 4 — Delight

### M4.1: Synergy Map

- d3 force-directed graph visualization
- Cards as nodes (with mini card art), synergy as edges
- Cluster detection (tight groups glow)
- Orphan cards visually obvious (no/few edges)
- Click a node to see its explain path

### M4.2: Talk to Your Deck (NL Building)

- Chat interface in the UI
- Sends natural language to a `/deck/nl-build` endpoint
- Backend parses into constraints (budget, themes, bans, etc.) using Claude
- Builds/rebuilds the deck using the same engine
- Returns deck + conversational explanation

---

## Directory Structure (target)

```
magicgraph/
  pyproject.toml            (all Python deps, replaces requirements.txt)
  src/
    fetch_scryfall.py       (exists)
    build_graph.py          (exists)
    load_db.py              (new - loads graph.json into SQLite)
    fetch_edhrec.py         (new - fetches + writes recommendations)
    fetch_combos.py         (new - fetches + writes combo data)
    db/
      __init__.py
      schema.sql            (full DDL)
      connection.py         (SQLite connection helper, WAL mode)
    engine/
      __init__.py
      scorer.py             (scoring formula)
      builder.py            (deck builder - SQL queries + slot filling)
      combos.py             (combo detection via JOINs)
      doctor.py             (diagnostics logic)
    api/
      __init__.py
      main.py               (FastAPI app)
      deps.py               (dependency injection - DB connection, auth)
      routes/
        auth.py             (register, login, me)
        commanders.py       (search via FTS5)
        deck.py             (build, tune, save, list, load, delete)
        combos.py           (combo radar)
        doctor.py           (deck doctor)
        export.py           (export formats)
  frontend/
    app/
      page.tsx              (landing - commander search)
      deck/[commander]/
        page.tsx            (deck view + tuning)
      my-decks/
        page.tsx            (saved decks list)
    components/
      CommanderSearch.tsx
      DeckGrid.tsx
      CardTile.tsx
      TuningRig.tsx
      ComboRadar.tsx
      DeckDoctor.tsx
      ExplainPanel.tsx
      SynergyMap.tsx
      ExportModal.tsx
      AuthModal.tsx
    lib/
      api.ts                (fetch wrappers)
      auth.ts               (JWT token handling)
  data/
    graph.json              (exists, seed for DB load)
    oracle-cards.json       (exists, Scryfall source)
    tutor.db                (generated, gitignored)
```

---

## Key Technical Decisions

- **SQLite for everything** — One file (`data/tutor.db`), zero external services. Card graph, synergy data, user accounts, and saved decks all in one place. WAL mode gives concurrent read performance. Rebuilds from `graph.json` in seconds. Can migrate to Postgres later if needed for multi-user hosting.
- **No Docker required** — `pip install -e .` then `python -m src.load_db` and the whole system is ready. Pure local dev with no infrastructure dependencies.
- **FTS5 for search** — SQLite's built-in full-text search handles commander typeahead with zero additional dependencies.
- **Graph queries as SQL JOINs** — Combo detection via self-joins on `combo_cards`, shared themes via joins on `card_subtypes`/`card_keywords`. Trades graph DB expressiveness for simplicity. Works well for the fixed query patterns the MVP needs.
- **EDHREC on-demand + cache in DB** — Fetch per-commander data when first requested, write to `recommendations` table. Re-fetch when stale (>7 days).
- **Commander Spellbook for combos** — Real, curated combo database with an API. Avoids unreliable LLM extraction for v1.
- **shadcn/ui + Tailwind** — Fast, beautiful component library. Consistent with "modern and a little magical" aesthetic.
- **JWT auth (simple)** — Email + password with JWT tokens stored client-side. No OAuth complexity for v1. Users can build without logging in; auth only required to save decks.
