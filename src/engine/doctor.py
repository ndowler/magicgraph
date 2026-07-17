"""
Deck diagnostics engine — mana curve analysis, category benchmarks, warnings,
and suggested fixes sourced from the card pool.
"""

from __future__ import annotations

from collections import Counter

import aiosqlite

SLOT_BENCHMARKS: dict[str, tuple[int, int]] = {
    "Lands": (35, 38),
    "Ramp": (8, 12),
    "Draw": (8, 12),
    "Removal": (6, 10),
    "Creatures": (15, 30),
}

MAX_RECOMMENDED_AVG_CMC = 3.5

CATEGORY_TYPE_MAP: dict[str, str] = {
    "Lands": "land",
    "Creatures": "creature",
    "Ramp": "artifact",
    "Draw": "instant",
    "Removal": "instant",
}


async def _suggest_fix_for_category(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    category: str,
    deck_oracle_ids: list[str],
) -> dict | None:
    """Find the best card to add for a deficient category using EDHREC data."""
    ph = ",".join("?" * len(deck_oracle_ids)) if deck_oracle_ids else "''"

    edhrec_cat = category.lower()
    query = f"""
        SELECT c.oracle_id, c.name, r.synergy, r.category
        FROM recommendations r
        JOIN cards c ON r.card_oracle_id = c.oracle_id
        WHERE r.commander_oracle_id = ?
          AND c.oracle_id NOT IN ({ph})
          AND LOWER(r.category) LIKE ?
        ORDER BY r.synergy DESC
        LIMIT 1
    """
    cursor = await db.execute(
        query, [commander_oracle_id] + deck_oracle_ids + [f"%{edhrec_cat}%"],
    )
    row = await cursor.fetchone()
    if row:
        return {
            "oracle_id": row[0],
            "name": row[1],
            "reason": f"High synergy ({row[2]:+.2f}) in {category} category",
        }

    type_hint = CATEGORY_TYPE_MAP.get(category, "")
    if type_hint:
        fallback_query = f"""
            SELECT c.oracle_id, c.name
            FROM recommendations r
            JOIN cards c ON r.card_oracle_id = c.oracle_id
            WHERE r.commander_oracle_id = ?
              AND c.oracle_id NOT IN ({ph})
              AND LOWER(c.type_line) LIKE ?
            ORDER BY r.synergy DESC
            LIMIT 1
        """
        cursor = await db.execute(
            fallback_query,
            [commander_oracle_id] + deck_oracle_ids + [f"%{type_hint}%"],
        )
        row = await cursor.fetchone()
        if row:
            return {
                "oracle_id": row[0],
                "name": row[1],
                "reason": f"Recommended {type_hint} with synergy to your commander",
            }

    return None


async def _suggest_low_cmc_card(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    deck_oracle_ids: list[str],
) -> dict | None:
    """Find a good low-CMC card for board-wipe recovery."""
    ph = ",".join("?" * len(deck_oracle_ids)) if deck_oracle_ids else "''"
    query = f"""
        SELECT c.oracle_id, c.name, r.synergy
        FROM recommendations r
        JOIN cards c ON r.card_oracle_id = c.oracle_id
        WHERE r.commander_oracle_id = ?
          AND c.oracle_id NOT IN ({ph})
          AND c.cmc <= 2
          AND LOWER(c.type_line) NOT LIKE '%land%'
        ORDER BY r.synergy DESC
        LIMIT 1
    """
    cursor = await db.execute(
        query, [commander_oracle_id] + deck_oracle_ids,
    )
    row = await cursor.fetchone()
    if row:
        return {
            "oracle_id": row[0],
            "name": row[1],
            "reason": f"Low-cost ({row[2]:+.2f} synergy) for faster recovery",
        }
    return None


async def analyze_deck(
    db: aiosqlite.Connection,
    commander_oracle_id: str,
    deck_oracle_ids: list[str],
    slot_categories: dict[str, str] | None = None,
) -> dict:
    """Run diagnostics on a deck and return structured results with fixes."""
    if not deck_oracle_ids:
        return {"diagnostics": [], "mana_curve": [], "category_counts": []}

    ph = ",".join("?" * len(deck_oracle_ids))
    cursor = await db.execute(
        f"SELECT oracle_id, name, cmc, type_line FROM cards WHERE oracle_id IN ({ph})",
        deck_oracle_ids,
    )
    cards = await cursor.fetchall()

    diagnostics: list[dict] = []

    # --- Total card count ---------------------------------------------------
    total = len(deck_oracle_ids) + 1  # +1 for commander
    if total != 100:
        diagnostics.append({
            "category": "Deck Size",
            "message": f"Deck has {total} cards (should be exactly 100).",
            "severity": "critical" if abs(total - 100) > 5 else "warning",
            "suggested_fix": None,
        })

    # --- Mana curve ---------------------------------------------------------
    cmc_counter: Counter[int] = Counter()
    nonland_cmcs: list[float] = []
    for card in cards:
        cmc = card[2] or 0.0
        tl = (card[3] or "").lower()
        bucket = min(int(cmc), 7)  # 7+ grouped together
        cmc_counter[bucket] += 1
        if "land" not in tl:
            nonland_cmcs.append(cmc)

    mana_curve = [{"cmc": i, "count": cmc_counter.get(i, 0)} for i in range(8)]

    if nonland_cmcs:
        avg_cmc = sum(nonland_cmcs) / len(nonland_cmcs)
        if avg_cmc > MAX_RECOMMENDED_AVG_CMC:
            fix = await _suggest_low_cmc_card(db, commander_oracle_id, deck_oracle_ids)
            diagnostics.append({
                "category": "Mana Curve",
                "message": (
                    f"Average CMC of non-land cards is {avg_cmc:.2f} "
                    f"(recommended ≤ {MAX_RECOMMENDED_AVG_CMC})."
                ),
                "severity": "warning",
                "suggested_fix": fix,
            })
        high_cmc_count = sum(1 for c in nonland_cmcs if c >= 5)
        if high_cmc_count > 10:
            diagnostics.append({
                "category": "Mana Curve",
                "message": f"{high_cmc_count} cards cost 5+ mana — deck may be too top-heavy.",
                "severity": "warning",
                "suggested_fix": None,
            })

    # --- Category counts vs benchmarks --------------------------------------
    cat_counter: Counter[str] = Counter()
    if slot_categories:
        for oid in deck_oracle_ids:
            cat = slot_categories.get(oid, "Other")
            cat_counter[cat] += 1
    else:
        for card in cards:
            tl = (card[3] or "").lower()
            if "land" in tl:
                cat_counter["Lands"] += 1
            elif "creature" in tl:
                cat_counter["Creatures"] += 1
            elif "instant" in tl:
                cat_counter["Instants"] += 1
            elif "sorcery" in tl:
                cat_counter["Sorceries"] += 1
            elif "enchantment" in tl:
                cat_counter["Enchantments"] += 1
            elif "artifact" in tl:
                cat_counter["Artifacts"] += 1
            elif "planeswalker" in tl:
                cat_counter["Planeswalkers"] += 1
            else:
                cat_counter["Other"] += 1

    category_counts = []
    for cat, (low, high) in SLOT_BENCHMARKS.items():
        count = cat_counter.get(cat, 0)
        target = (low + high) // 2
        category_counts.append({"category": cat, "count": count, "target": target})

        if count < low:
            fix = await _suggest_fix_for_category(
                db, commander_oracle_id, cat, deck_oracle_ids,
            )
            diagnostics.append({
                "category": cat,
                "message": f"Only {count} {cat.lower()} (recommended {low}–{high}).",
                "severity": "warning" if count >= low - 3 else "critical",
                "suggested_fix": fix,
            })
        elif count > high:
            diagnostics.append({
                "category": cat,
                "message": f"{count} {cat.lower()} is above the typical range ({low}–{high}).",
                "severity": "info",
                "suggested_fix": None,
            })

    # --- Board wipe resilience ----------------------------------------------
    low_cmc_count = sum(1 for c in nonland_cmcs if c <= 2)
    if low_cmc_count < 10:
        fix = await _suggest_low_cmc_card(db, commander_oracle_id, deck_oracle_ids)
        diagnostics.append({
            "category": "Recovery",
            "message": (
                f"Only {low_cmc_count} cards at 2 CMC or less — "
                "deck may struggle to recover after a board wipe."
            ),
            "severity": "info",
            "suggested_fix": fix,
        })

    if not diagnostics:
        diagnostics.append({
            "category": "Overall",
            "message": "Deck looks healthy — no issues detected.",
            "severity": "info",
            "suggested_fix": None,
        })

    return {
        "diagnostics": diagnostics,
        "mana_curve": mana_curve,
        "category_counts": category_counts,
    }
