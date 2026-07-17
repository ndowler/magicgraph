-- Tutor MVP — full database schema
-- All tables created up front; card/graph tables populated by load_db,
-- synergy + user tables filled by later milestones.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ============================================================================
-- Card / Graph Tables (populated from graph.json)
-- ============================================================================

CREATE TABLE IF NOT EXISTS cards (
    oracle_id       TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    cmc             REAL,
    type_line       TEXT,
    oracle_text     TEXT,
    edhrec_rank     INTEGER,
    image_url       TEXT,
    color_identity  TEXT NOT NULL DEFAULT 'C',   -- e.g. 'BRG', 'C' for colorless
    is_commander    INTEGER NOT NULL DEFAULT 0,  -- boolean
    keywords_json   TEXT                          -- JSON array of keyword strings
);

CREATE TABLE IF NOT EXISTS card_types (
    oracle_id   TEXT NOT NULL REFERENCES cards(oracle_id),
    type_name   TEXT NOT NULL,
    PRIMARY KEY (oracle_id, type_name)
);

CREATE TABLE IF NOT EXISTS card_subtypes (
    oracle_id       TEXT NOT NULL REFERENCES cards(oracle_id),
    subtype_name    TEXT NOT NULL,
    PRIMARY KEY (oracle_id, subtype_name)
);

CREATE TABLE IF NOT EXISTS card_keywords (
    oracle_id       TEXT NOT NULL REFERENCES cards(oracle_id),
    keyword_name    TEXT NOT NULL,
    PRIMARY KEY (oracle_id, keyword_name)
);

-- FTS5 virtual table for fast commander/card typeahead search
CREATE VIRTUAL TABLE IF NOT EXISTS cards_fts USING fts5(
    name,
    content='cards',
    content_rowid='rowid'
);

-- Triggers to keep FTS5 in sync with the cards table
CREATE TRIGGER IF NOT EXISTS cards_fts_insert AFTER INSERT ON cards BEGIN
    INSERT INTO cards_fts(rowid, name) VALUES (new.rowid, new.name);
END;

CREATE TRIGGER IF NOT EXISTS cards_fts_delete AFTER DELETE ON cards BEGIN
    INSERT INTO cards_fts(cards_fts, rowid, name) VALUES ('delete', old.rowid, old.name);
END;

CREATE TRIGGER IF NOT EXISTS cards_fts_update AFTER UPDATE ON cards BEGIN
    INSERT INTO cards_fts(cards_fts, rowid, name) VALUES ('delete', old.rowid, old.name);
    INSERT INTO cards_fts(cards_fts, rowid, name) VALUES (new.rowid, new.name);
END;

-- ============================================================================
-- Knowledge Graph Tables (generic property graph, populated from graph.json;
-- semantic-layer edges — RECOMMENDED, EXHIBITS_THEME, COMBOS_WITH — are added
-- incrementally by fetch_edhrec and later ingest jobs)
-- ============================================================================

CREATE TABLE IF NOT EXISTS nodes (
    id      TEXT PRIMARY KEY,   -- e.g. 'card:<oracle_id>', 'ci:BRG', 'kw:Haste'
    type    TEXT NOT NULL,      -- Card, Commander, ColorIdentity, Type, Subtype,
                                -- Keyword, Set, Format, Theme, Combo
    props   TEXT NOT NULL DEFAULT '{}'   -- JSON object of node properties
);

CREATE INDEX IF NOT EXISTS idx_nodes_type ON nodes(type);

CREATE TABLE IF NOT EXISTS edges (
    src     TEXT NOT NULL REFERENCES nodes(id),
    rel     TEXT NOT NULL,      -- HAS_COLOR_IDENTITY, IS_TYPE, HAS_SUBTYPE,
                                -- HAS_KEYWORD, IN_SET, LEGAL_IN, RECOMMENDED,
                                -- EXHIBITS_THEME, COMBOS_WITH
    dst     TEXT NOT NULL REFERENCES nodes(id),
    props   TEXT NOT NULL DEFAULT '{}',  -- JSON object of edge properties
    PRIMARY KEY (src, rel, dst)
) WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS idx_edges_src_rel ON edges(src, rel);
CREATE INDEX IF NOT EXISTS idx_edges_dst_rel ON edges(dst, rel);

-- ============================================================================
-- Synergy Tables (populated by fetch_edhrec + fetch_combos in M1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS recommendations (
    commander_oracle_id TEXT NOT NULL REFERENCES cards(oracle_id),
    card_oracle_id      TEXT NOT NULL REFERENCES cards(oracle_id),
    synergy             REAL,
    inclusion_rate      REAL,
    category            TEXT,
    fetched_at          TEXT NOT NULL,   -- ISO-8601 timestamp
    PRIMARY KEY (commander_oracle_id, card_oracle_id)
);

CREATE TABLE IF NOT EXISTS combos (
    combo_id    TEXT PRIMARY KEY,
    name        TEXT,
    description TEXT,
    result_text TEXT
);

CREATE TABLE IF NOT EXISTS combo_cards (
    combo_id    TEXT NOT NULL REFERENCES combos(combo_id),
    oracle_id   TEXT NOT NULL REFERENCES cards(oracle_id),
    PRIMARY KEY (combo_id, oracle_id)
);

-- ============================================================================
-- User / Deck Tables (populated by auth + deck save in M1)
-- ============================================================================

CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS decks (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id             INTEGER NOT NULL REFERENCES users(id),
    commander_oracle_id TEXT NOT NULL REFERENCES cards(oracle_id),
    name                TEXT NOT NULL,
    constraints_json    TEXT,           -- JSON blob of build constraints
    created_at          TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS deck_cards (
    deck_id         INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    oracle_id       TEXT NOT NULL REFERENCES cards(oracle_id),
    slot_category   TEXT,
    score           REAL,
    explanation     TEXT,
    PRIMARY KEY (deck_id, oracle_id)
);

-- ============================================================================
-- Indexes
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_cards_ci_commander
    ON cards(color_identity, is_commander);

CREATE INDEX IF NOT EXISTS idx_recommendations_commander
    ON recommendations(commander_oracle_id);

CREATE INDEX IF NOT EXISTS idx_combo_cards_oracle
    ON combo_cards(oracle_id);

CREATE INDEX IF NOT EXISTS idx_decks_user
    ON decks(user_id);
