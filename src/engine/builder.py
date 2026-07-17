"""
Deck builder: assembles a 100-card Commander deck using the scoring engine.

Primary flow:
  1. Look up commander and its color identity / themes
  2. Pull EDHREC recommendations (trigger on-demand fetch if missing)
  3. Score all candidates
  4. Fill deck shape slots (Lands, Ramp, Draw, Removal, Creatures, …)
  5. Pad remaining land slots with basic lands
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

import aiosqlite

from src.engine.scorer import DEFAULT_WEIGHTS, ScoredCard, score_card

ALL_COLORS = set("WUBRG")

SLOT_TARGETS: dict[str, int] = {
    "Lands": 37,
    "Ramp": 10,
    "Draw": 10,
    "Removal": 8,
    "Creatures": 15,
    "Enchantments": 5,
    "Artifacts": 5,
    "Instants": 4,
    "Sorceries": 3,
    "Planeswalkers": 2,
}

BASIC_LANDS: dict[str, str] = {
    "W": "Plains",
    "U": "Island",
    "B": "Swamp",
    "R": "Mountain",
    "G": "Forest",
}


@dataclass
class BuildConstraints:
    budget: float | None = None
    power_bracket: int | None = None
    theme_weights: dict[str, float] = field(default_factory=dict)
    pinned_cards: list[str] = field(default_factory=list)
    banned_cards: list[str] = field(default_factory=list)
    weights: dict[str, float] = field(default_factory=lambda: dict(DEFAULT_WEIGHTS))


@dataclass
class DeckResult:
    commander: dict
    cards: list[dict]
    total_cards: int
    constraints: dict
    detected_themes: list[str] = field(default_factory=list)


def _excluded_colors(commander_ci: str) -> set[str]:
    if commander_ci == "C":
        return ALL_COLORS
    return ALL_COLORS - set(commander_ci)


def _ci_sql_filter(commander_ci: str) -> tuple[str, list]:
    """Return a (WHERE fragment, params) tuple for color-identity filtering."""
    if set(commander_ci) >= ALL_COLORS:
        return "1=1", []
    if commander_ci == "C":
        return "c.color_identity = 'C'", []
    excluded = _excluded_colors(commander_ci)
    clauses = [f"c.color_identity NOT LIKE '%' || ? || '%'" for _ in excluded]
    return " AND ".join(clauses), list(sorted(excluded))


def _categorize_card(type_line: str, edhrec_category: str) -> str:
    """Assign a deck slot category based on EDHREC category and card type."""
    cat = (edhrec_category or "").lower()
    if "land" in cat:
        return "Lands"
    if "ramp" in cat or "mana" in cat:
        return "Ramp"
    if "draw" in cat or "card advantage" in cat:
        return "Draw"
    if "removal" in cat or "interaction" in cat or "wipe" in cat or "board wipe" in cat:
        return "Removal"

    tl = (type_line or "").lower()
    if "land" in tl:
        return "Lands"
    if "creature" in tl:
        return "Creatures"
    if "enchantment" in tl:
        return "Enchantments"
    if "artifact" in tl:
        return "Artifacts"
    if "instant" in tl:
        return "Instants"
    if "sorcery" in tl:
        return "Sorceries"
    if "planeswalker" in tl:
        return "Planeswalkers"
    return "Other"


async def _get_commander(db: aiosqlite.Connection, oracle_id: str) -> dict | None:
    cursor = await db.execute(
        "SELECT oracle_id, name, color_identity, type_line, image_url, cmc "
        "FROM cards WHERE oracle_id = ? AND is_commander = 1",
        (oracle_id,),
    )
    row = await cursor.fetchone()
    if not row:
        return None
    return {
        "oracle_id": row[0],
        "name": row[1],
        "color_identity": row[2],
        "type_line": row[3],
        "image_url": row[4],
        "cmc": row[5],
    }


async def _get_commander_themes(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
) -> list[str]:
    """Return the commander's subtypes and keywords as theme names."""
    cur = await db.execute(
        "SELECT subtype_name FROM card_subtypes WHERE oracle_id = ?",
        (commander_oracle_id,),
    )
    themes = [r[0] for r in await cur.fetchall()]
    cur = await db.execute(
        "SELECT keyword_name FROM card_keywords WHERE oracle_id = ?",
        (commander_oracle_id,),
    )
    themes.extend(r[0] for r in await cur.fetchall())
    return themes


async def _ensure_edhrec(db: aiosqlite.Connection, commander_name: str) -> None:
    """Trigger an on-demand EDHREC fetch if no recommendations are cached."""
    cursor = await db.execute(
        "SELECT COUNT(*) FROM recommendations r "
        "JOIN cards c ON r.commander_oracle_id = c.oracle_id "
        "WHERE c.name = ?",
        (commander_name,),
    )
    count = (await cursor.fetchone())[0]
    if count > 0:
        return

    try:
        from src.fetch_edhrec import fetch_edhrec

        await asyncio.to_thread(fetch_edhrec, commander_name)
    except Exception:
        pass  # non-fatal; builder works without EDHREC data


async def _get_candidates(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    commander_ci: str,
    banned: set[str],
) -> list[dict]:
    """Get candidate cards: EDHREC recommendations + top cards by edhrec_rank."""
    ci_where, ci_params = _ci_sql_filter(commander_ci)

    # EDHREC-recommended cards (primary candidates)
    rec_query = f"""
        SELECT c.oracle_id, c.name, c.color_identity, c.type_line,
               c.cmc, c.image_url, r.synergy, r.inclusion_rate, r.category
        FROM recommendations r
        JOIN cards c ON r.card_oracle_id = c.oracle_id
        WHERE r.commander_oracle_id = ?
          AND c.is_commander = 0
          AND {ci_where}
    """
    cursor = await db.execute(rec_query, [commander_oracle_id] + ci_params)
    rec_rows = await cursor.fetchall()

    seen: set[str] = set()
    candidates: list[dict] = []
    for r in rec_rows:
        oid = r[0]
        if oid in banned:
            continue
        seen.add(oid)
        candidates.append({
            "oracle_id": oid,
            "name": r[1],
            "color_identity": r[2],
            "type_line": r[3] or "",
            "cmc": r[4],
            "image_url": r[5],
            "edhrec_synergy": r[6] or 0.0,
            "edhrec_inclusion": r[7] or 0.0,
            "edhrec_category": r[8] or "",
        })

    # Supplement with popular non-EDHREC cards if we have too few candidates
    if len(candidates) < 150:
        ph_seen = ",".join("?" * len(seen)) if seen else "''"
        fill_query = f"""
            SELECT oracle_id, name, color_identity, type_line, cmc, image_url
            FROM cards c
            WHERE c.is_commander = 0
              AND {ci_where}
              AND c.oracle_id NOT IN ({ph_seen})
            ORDER BY c.edhrec_rank ASC NULLS LAST
            LIMIT ?
        """
        fill_params = ci_params + list(seen) + [300 - len(candidates)]
        cursor = await db.execute(fill_query, fill_params)
        for r in await cursor.fetchall():
            oid = r[0]
            if oid in banned or oid in seen:
                continue
            candidates.append({
                "oracle_id": oid,
                "name": r[1],
                "color_identity": r[2],
                "type_line": r[3] or "",
                "cmc": r[4],
                "image_url": r[5],
                "edhrec_synergy": 0.0,
                "edhrec_inclusion": 0.0,
                "edhrec_category": "",
            })

    return candidates


async def _batch_theme_counts(
    db: aiosqlite.Connection,
    candidate_ids: list[str],
    commander_oracle_id: str,
) -> dict[str, int]:
    """Count shared subtypes + keywords between each candidate and the commander."""
    if not candidate_ids:
        return {}

    # Commander's subtypes and keywords
    cur = await db.execute(
        "SELECT subtype_name FROM card_subtypes WHERE oracle_id = ?",
        (commander_oracle_id,),
    )
    cmdr_subs = {r[0] for r in await cur.fetchall()}

    cur = await db.execute(
        "SELECT keyword_name FROM card_keywords WHERE oracle_id = ?",
        (commander_oracle_id,),
    )
    cmdr_kws = {r[0] for r in await cur.fetchall()}

    if not cmdr_subs and not cmdr_kws:
        return {}

    counts: dict[str, int] = {}
    ph = ",".join("?" * len(candidate_ids))

    if cmdr_subs:
        sub_ph = ",".join("?" * len(cmdr_subs))
        cur = await db.execute(
            f"SELECT oracle_id, COUNT(*) FROM card_subtypes "
            f"WHERE oracle_id IN ({ph}) AND subtype_name IN ({sub_ph}) "
            f"GROUP BY oracle_id",
            candidate_ids + list(cmdr_subs),
        )
        for r in await cur.fetchall():
            counts[r[0]] = counts.get(r[0], 0) + r[1]

    if cmdr_kws:
        kw_ph = ",".join("?" * len(cmdr_kws))
        cur = await db.execute(
            f"SELECT oracle_id, COUNT(*) FROM card_keywords "
            f"WHERE oracle_id IN ({ph}) AND keyword_name IN ({kw_ph}) "
            f"GROUP BY oracle_id",
            candidate_ids + list(cmdr_kws),
        )
        for r in await cur.fetchall():
            counts[r[0]] = counts.get(r[0], 0) + r[1]

    return counts


async def _batch_combo_counts(
    db: aiosqlite.Connection,
    candidate_ids: list[str],
) -> dict[str, int]:
    if not candidate_ids:
        return {}
    ph = ",".join("?" * len(candidate_ids))
    cur = await db.execute(
        f"SELECT oracle_id, COUNT(*) FROM combo_cards "
        f"WHERE oracle_id IN ({ph}) GROUP BY oracle_id",
        candidate_ids,
    )
    return {r[0]: r[1] for r in await cur.fetchall()}


async def _find_basic_land_ids(
    db: aiosqlite.Connection,
    commander_ci: str,
) -> list[dict]:
    """Look up oracle_ids for basic lands in the commander's colors."""
    if commander_ci == "C":
        names = ["Wastes"]
    else:
        names = [BASIC_LANDS[c] for c in commander_ci if c in BASIC_LANDS]
    if not names:
        return []

    ph = ",".join("?" * len(names))
    cur = await db.execute(
        f"SELECT oracle_id, name, image_url FROM cards WHERE name IN ({ph})",
        names,
    )
    return [{"oracle_id": r[0], "name": r[1], "image_url": r[2]} for r in await cur.fetchall()]


async def suggest_swaps(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    card_oracle_id: str,
    deck_oracle_ids: list[str],
    limit: int = 5,
) -> list[dict]:
    """Suggest the best replacement candidates for one card in a deck.

    Candidates share the outgoing card's slot category, respect color identity,
    and exclude everything already in the deck.
    """
    commander = await _get_commander(db, commander_oracle_id)
    if not commander:
        raise ValueError(f"Commander {commander_oracle_id} not found")

    cur = await db.execute(
        "SELECT name, type_line FROM cards WHERE oracle_id = ?",
        (card_oracle_id,),
    )
    card_row = await cur.fetchone()
    if not card_row:
        raise ValueError(f"Card {card_oracle_id} not found")

    rec_cur = await db.execute(
        "SELECT category FROM recommendations "
        "WHERE commander_oracle_id = ? AND card_oracle_id = ?",
        (commander_oracle_id, card_oracle_id),
    )
    rec_row = await rec_cur.fetchone()
    slot = _categorize_card(card_row[1] or "", (rec_row[0] if rec_row else "") or "")

    excluded = set(deck_oracle_ids) | {card_oracle_id, commander_oracle_id}
    candidates = await _get_candidates(
        db, commander_oracle_id, commander["color_identity"], excluded,
    )
    same_slot = [
        c for c in candidates
        if _categorize_card(c["type_line"], c.get("edhrec_category", "")) == slot
    ]

    cand_ids = [c["oracle_id"] for c in same_slot]
    theme_counts = await _batch_theme_counts(db, cand_ids, commander_oracle_id)
    combo_counts = await _batch_combo_counts(db, cand_ids)

    scored: list[tuple[ScoredCard, dict]] = []
    for card in same_slot:
        oid = card["oracle_id"]
        sc = score_card(
            oracle_id=oid,
            name=card["name"],
            edhrec_synergy=card["edhrec_synergy"],
            edhrec_inclusion=card["edhrec_inclusion"],
            shared_theme_count=theme_counts.get(oid, 0),
            combo_count=combo_counts.get(oid, 0),
            category=slot,
        )
        scored.append((sc, card))

    scored.sort(key=lambda pair: pair[0].score, reverse=True)

    return [
        {
            "oracle_id": sc.oracle_id,
            "name": sc.name,
            "score": sc.score,
            "slot_category": sc.slot_category,
            "explanation": sc.explanation,
            "type_line": card.get("type_line", ""),
            "cmc": card.get("cmc"),
            "image_url": card.get("image_url", ""),
            "color_identity": card.get("color_identity", ""),
        }
        for sc, card in scored[:limit]
    ]


async def suggest_additions(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    deck_oracle_ids: list[str],
    category: str | None = None,
    limit: int = 20,
) -> list[dict]:
    """Suggest the best cards to *add* to a partial deck.

    Scores every color-legal candidate not already in the deck, optionally
    restricts to a single slot category, and returns the top ``limit`` as
    fully-populated card dicts (same shape as :func:`suggest_swaps`), so a
    suggestion can be dropped straight into the deck.
    """
    commander = await _get_commander(db, commander_oracle_id)
    if not commander:
        raise ValueError(f"Commander {commander_oracle_id} not found")

    excluded = set(deck_oracle_ids) | {commander_oracle_id}
    candidates = await _get_candidates(
        db, commander_oracle_id, commander["color_identity"], excluded,
    )

    if category:
        candidates = [
            c for c in candidates
            if _categorize_card(c["type_line"], c.get("edhrec_category", "")) == category
        ]

    cand_ids = [c["oracle_id"] for c in candidates]
    theme_counts = await _batch_theme_counts(db, cand_ids, commander_oracle_id)
    combo_counts = await _batch_combo_counts(db, cand_ids)

    scored: list[tuple[ScoredCard, dict]] = []
    for card in candidates:
        oid = card["oracle_id"]
        slot = _categorize_card(card["type_line"], card.get("edhrec_category", ""))
        sc = score_card(
            oracle_id=oid,
            name=card["name"],
            edhrec_synergy=card["edhrec_synergy"],
            edhrec_inclusion=card["edhrec_inclusion"],
            shared_theme_count=theme_counts.get(oid, 0),
            combo_count=combo_counts.get(oid, 0),
            category=slot,
        )
        scored.append((sc, card))

    scored.sort(key=lambda pair: pair[0].score, reverse=True)

    return [
        {
            "oracle_id": sc.oracle_id,
            "name": sc.name,
            "score": sc.score,
            "slot_category": sc.slot_category,
            "explanation": sc.explanation,
            "type_line": card.get("type_line", ""),
            "cmc": card.get("cmc"),
            "image_url": card.get("image_url", ""),
            "color_identity": card.get("color_identity", ""),
        }
        for sc, card in scored[:limit]
    ]


async def build_deck(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    constraints: BuildConstraints | None = None,
) -> DeckResult:
    """Build a 100-card Commander deck."""
    if constraints is None:
        constraints = BuildConstraints()

    commander = await _get_commander(db, commander_oracle_id)
    if not commander:
        raise ValueError(f"Commander {commander_oracle_id} not found")

    detected_themes = await _get_commander_themes(db, commander_oracle_id)

    await _ensure_edhrec(db, commander["name"])

    banned = set(constraints.banned_cards)
    candidates = await _get_candidates(
        db, commander_oracle_id, commander["color_identity"], banned,
    )

    cand_ids = [c["oracle_id"] for c in candidates]
    theme_counts = await _batch_theme_counts(db, cand_ids, commander_oracle_id)
    combo_counts = await _batch_combo_counts(db, cand_ids)

    # Score every candidate
    scored: list[tuple[ScoredCard, dict]] = []
    pinned_set = set(constraints.pinned_cards)

    for card in candidates:
        oid = card["oracle_id"]
        slot = _categorize_card(card["type_line"], card.get("edhrec_category", ""))
        sc = score_card(
            oracle_id=oid,
            name=card["name"],
            edhrec_synergy=card["edhrec_synergy"],
            edhrec_inclusion=card["edhrec_inclusion"],
            shared_theme_count=theme_counts.get(oid, 0),
            combo_count=combo_counts.get(oid, 0),
            category=slot,
            weights=constraints.weights,
        )
        scored.append((sc, card))

    # Separate pinned cards
    pinned = [(sc, c) for sc, c in scored if sc.oracle_id in pinned_set]
    unpinned = [(sc, c) for sc, c in scored if sc.oracle_id not in pinned_set]
    unpinned.sort(key=lambda pair: pair[0].score, reverse=True)

    # Fill slots
    deck: list[tuple[ScoredCard, dict]] = list(pinned)
    slot_counts: dict[str, int] = {}
    for sc, _ in pinned:
        slot_counts[sc.slot_category] = slot_counts.get(sc.slot_category, 0) + 1

    target_total = 99
    for sc, card in unpinned:
        if len(deck) >= target_total:
            break
        cat = sc.slot_category
        target = SLOT_TARGETS.get(cat, 99)
        if slot_counts.get(cat, 0) < target:
            deck.append((sc, card))
            slot_counts[cat] = slot_counts.get(cat, 0) + 1

    # Backfill with highest-scoring remaining cards
    used_ids = {sc.oracle_id for sc, _ in deck}
    for sc, card in unpinned:
        if len(deck) >= target_total:
            break
        if sc.oracle_id not in used_ids:
            deck.append((sc, card))
            used_ids.add(sc.oracle_id)

    # Pad remaining land slots with basic lands
    land_count = slot_counts.get("Lands", 0)
    land_target = SLOT_TARGETS["Lands"]
    if land_count < land_target and len(deck) < target_total:
        basics = await _find_basic_land_ids(db, commander["color_identity"])
        bi = 0
        while len(deck) < target_total and land_count < land_target and basics:
            basic = basics[bi % len(basics)]
            if basic["oracle_id"] not in used_ids:
                sc_basic = ScoredCard(
                    oracle_id=basic["oracle_id"],
                    name=basic["name"],
                    score=0.0,
                    slot_category="Lands",
                    explanation="basic land",
                    edhrec_synergy=0.0,
                    edhrec_inclusion=0.0,
                    shared_themes=0,
                    combo_count=0,
                )
                deck.append((sc_basic, {
                    "oracle_id": basic["oracle_id"],
                    "name": basic["name"],
                    "type_line": "Basic Land",
                    "cmc": 0,
                    "image_url": basic.get("image_url", ""),
                    "color_identity": "C",
                }))
                used_ids.add(basic["oracle_id"])
                land_count += 1
            bi += 1
            if bi > len(basics) * 2:
                break

    result_cards = []
    for sc, card in deck:
        result_cards.append({
            "oracle_id": sc.oracle_id,
            "name": sc.name,
            "score": sc.score,
            "slot_category": sc.slot_category,
            "explanation": sc.explanation,
            "type_line": card.get("type_line", ""),
            "cmc": card.get("cmc"),
            "image_url": card.get("image_url", ""),
            "color_identity": card.get("color_identity", ""),
        })

    return DeckResult(
        commander=commander,
        cards=result_cards,
        total_cards=len(result_cards) + 1,
        constraints={
            "budget": constraints.budget,
            "power_bracket": constraints.power_bracket,
            "theme_weights": constraints.theme_weights,
            "pinned_cards": constraints.pinned_cards,
            "banned_cards": constraints.banned_cards,
        },
        detected_themes=detected_themes,
    )
