"""
Combo detection via SQL JOINs on the combo_cards table.
"""

from __future__ import annotations

import aiosqlite


async def find_active_combos(
    db: aiosqlite.Connection,
    deck_oracle_ids: list[str],
) -> list[dict]:
    """Find combos where ALL component cards are present in the deck."""
    if not deck_oracle_ids:
        return []

    ph = ",".join("?" * len(deck_oracle_ids))

    # Find combo_ids where every card in the combo is in the deck
    query = f"""
        SELECT cc.combo_id
        FROM combo_cards cc
        GROUP BY cc.combo_id
        HAVING COUNT(*) = (
            SELECT COUNT(*) FROM combo_cards cc2
            WHERE cc2.combo_id = cc.combo_id
            AND cc2.oracle_id IN ({ph})
        )
        AND COUNT(*) >= 2
    """
    cursor = await db.execute(query, deck_oracle_ids)
    combo_ids = [row[0] for row in await cursor.fetchall()]

    if not combo_ids:
        return []

    results = []
    for combo_id in combo_ids:
        combo_cur = await db.execute(
            "SELECT combo_id, name, description, result_text FROM combos WHERE combo_id = ?",
            (combo_id,),
        )
        combo_row = await combo_cur.fetchone()
        if not combo_row:
            continue

        cards_cur = await db.execute(
            "SELECT cc.oracle_id, c.name "
            "FROM combo_cards cc JOIN cards c ON cc.oracle_id = c.oracle_id "
            "WHERE cc.combo_id = ?",
            (combo_id,),
        )
        cards = [{"oracle_id": r[0], "name": r[1]} for r in await cards_cur.fetchall()]

        results.append({
            "combo_id": combo_row[0],
            "name": combo_row[1],
            "description": combo_row[2],
            "result_text": combo_row[3],
            "cards": cards,
        })
    return results


async def find_one_away_combos(
    db: aiosqlite.Connection,
    deck_oracle_ids: list[str],
) -> list[dict]:
    """Find combos where exactly one card is missing from the deck."""
    if not deck_oracle_ids:
        return []

    ph = ",".join("?" * len(deck_oracle_ids))

    # Combos where (total_cards - 1) cards are in the deck
    query = f"""
        SELECT cc.combo_id, COUNT(*) as in_deck,
               (SELECT COUNT(*) FROM combo_cards cc2 WHERE cc2.combo_id = cc.combo_id) as total
        FROM combo_cards cc
        WHERE cc.oracle_id IN ({ph})
        GROUP BY cc.combo_id
        HAVING in_deck = total - 1
        AND total >= 2
    """
    cursor = await db.execute(query, deck_oracle_ids)
    near_combos = await cursor.fetchall()

    deck_set = set(deck_oracle_ids)
    results = []

    for row in near_combos:
        combo_id = row[0]

        combo_cur = await db.execute(
            "SELECT combo_id, name, description, result_text FROM combos WHERE combo_id = ?",
            (combo_id,),
        )
        combo_row = await combo_cur.fetchone()
        if not combo_row:
            continue

        # Find the missing card
        cards_cur = await db.execute(
            "SELECT cc.oracle_id, c.name "
            "FROM combo_cards cc JOIN cards c ON cc.oracle_id = c.oracle_id "
            "WHERE cc.combo_id = ?",
            (combo_id,),
        )
        all_cards = [{"oracle_id": r[0], "name": r[1]} for r in await cards_cur.fetchall()]
        missing = [c for c in all_cards if c["oracle_id"] not in deck_set]

        results.append({
            "combo_id": combo_row[0],
            "name": combo_row[1],
            "description": combo_row[2],
            "result_text": combo_row[3],
            "cards_in_deck": [c for c in all_cards if c["oracle_id"] in deck_set],
            "missing_card": missing[0] if missing else None,
        })

    return results
