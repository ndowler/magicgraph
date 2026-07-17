"""Deck build, tune, explain, and CRUD routes."""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException, status

from src.api.deps import DB, CurrentUser
from src.api.models import (
    BuildRequest,
    CommanderResult,
    DeckCardResponse,
    DeckConstraints,
    DeckResponse,
    DeckSummary,
    ExplainResponse,
    SaveDeckRequest,
    SavedDeckResponse,
    SuggestRequest,
    SwapRequest,
    SwapResponse,
    TuneRequest,
)
from src.engine.builder import (
    BuildConstraints,
    build_deck,
    suggest_additions,
    suggest_swaps,
)
from src.engine.scorer import score_card

router = APIRouter(tags=["deck"])


def _to_build_constraints(dc: DeckConstraints) -> BuildConstraints:
    return BuildConstraints(
        budget=dc.budget,
        power_bracket=dc.power_bracket,
        theme_weights=dc.theme_weights,
        pinned_cards=dc.pinned_cards,
        banned_cards=dc.banned_cards,
    )


def _deck_result_to_response(result) -> DeckResponse:
    cmdr = result.commander
    return DeckResponse(
        commander=CommanderResult(
            oracle_id=cmdr["oracle_id"],
            name=cmdr["name"],
            color_identity=cmdr["color_identity"],
            type_line=cmdr.get("type_line"),
            image_url=cmdr.get("image_url"),
            cmc=cmdr.get("cmc"),
        ),
        cards=[DeckCardResponse(**c) for c in result.cards],
        total_cards=result.total_cards,
        constraints=DeckConstraints(**result.constraints) if result.constraints else None,
        detected_themes=result.detected_themes,
    )


# -- Build / Tune -----------------------------------------------------------

@router.post("/deck/build", response_model=DeckResponse)
async def build(body: BuildRequest, db: DB):
    """Build a 100-card Commander deck from scratch."""
    try:
        result = await build_deck(
            db,
            body.commander_oracle_id,
            _to_build_constraints(body.constraints),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _deck_result_to_response(result)


@router.post("/deck/tune", response_model=DeckResponse)
async def tune(body: TuneRequest, db: DB):
    """Rebuild the deck with updated constraints (same engine, new weights)."""
    try:
        result = await build_deck(
            db,
            body.commander_oracle_id,
            _to_build_constraints(body.constraints),
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return _deck_result_to_response(result)


@router.post("/deck/swap", response_model=SwapResponse)
async def swap_suggestions(body: SwapRequest, db: DB):
    """Suggest replacement cards for one card in the deck (same slot, in color)."""
    try:
        suggestions = await suggest_swaps(
            db,
            body.commander_oracle_id,
            body.card_oracle_id,
            body.deck_oracle_ids,
            limit=body.limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return SwapResponse(suggestions=[DeckCardResponse(**s) for s in suggestions])


@router.post("/deck/suggest", response_model=SwapResponse)
async def suggest_cards(body: SuggestRequest, db: DB):
    """Suggest the best cards to add to a partial deck (for manual building)."""
    try:
        suggestions = await suggest_additions(
            db,
            body.commander_oracle_id,
            body.deck_oracle_ids,
            category=body.category,
            limit=body.limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return SwapResponse(suggestions=[DeckCardResponse(**s) for s in suggestions])


# -- Explain -----------------------------------------------------------------

@router.get("/deck/explain/{card_oracle_id}", response_model=ExplainResponse)
async def explain(card_oracle_id: str, commander_oracle_id: str, db: DB):
    """Return the full scoring breakdown and reason path for a card."""
    from src.api.models import ComboInfo, ScoreComponent
    from src.engine.scorer import DEFAULT_WEIGHTS

    cursor = await db.execute(
        "SELECT oracle_id, name, type_line, image_url FROM cards WHERE oracle_id = ?",
        (card_oracle_id,),
    )
    card = await cursor.fetchone()
    if not card:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Card not found")

    # Commander name for display
    cmdr_cur = await db.execute(
        "SELECT name FROM cards WHERE oracle_id = ?",
        (commander_oracle_id,),
    )
    cmdr_row = await cmdr_cur.fetchone()
    commander_name = cmdr_row[0] if cmdr_row else ""

    # EDHREC synergy data
    rec_cur = await db.execute(
        "SELECT synergy, inclusion_rate, category FROM recommendations "
        "WHERE commander_oracle_id = ? AND card_oracle_id = ?",
        (commander_oracle_id, card_oracle_id),
    )
    rec = await rec_cur.fetchone()
    synergy = rec[0] if rec else 0.0
    inclusion = rec[1] if rec else 0.0
    edhrec_category = rec[2] if rec else ""

    # Shared subtypes with commander (names)
    sub_cur = await db.execute(
        "SELECT subtype_name FROM card_subtypes "
        "WHERE oracle_id = ? AND subtype_name IN "
        "(SELECT subtype_name FROM card_subtypes WHERE oracle_id = ?)",
        (card_oracle_id, commander_oracle_id),
    )
    shared_sub_names = [r[0] for r in await sub_cur.fetchall()]

    # Shared keywords with commander (names)
    kw_cur = await db.execute(
        "SELECT keyword_name FROM card_keywords "
        "WHERE oracle_id = ? AND keyword_name IN "
        "(SELECT keyword_name FROM card_keywords WHERE oracle_id = ?)",
        (card_oracle_id, commander_oracle_id),
    )
    shared_kw_names = [r[0] for r in await kw_cur.fetchall()]

    shared_theme_names = shared_sub_names + shared_kw_names
    shared_total = len(shared_theme_names)

    # Combo membership (with details)
    combo_cur = await db.execute(
        "SELECT cc.combo_id, co.name, co.result_text "
        "FROM combo_cards cc "
        "JOIN combos co ON cc.combo_id = co.combo_id "
        "WHERE cc.oracle_id = ?",
        (card_oracle_id,),
    )
    combo_rows = await combo_cur.fetchall()
    combo_count = len(combo_rows)

    combos_detail: list[ComboInfo] = []
    for crow in combo_rows[:5]:
        cards_cur = await db.execute(
            "SELECT c.name FROM combo_cards cc "
            "JOIN cards c ON cc.oracle_id = c.oracle_id "
            "WHERE cc.combo_id = ?",
            (crow[0],),
        )
        card_names = [r[0] for r in await cards_cur.fetchall()]
        combos_detail.append(ComboInfo(
            combo_id=crow[0],
            name=crow[1],
            result_text=crow[2],
            cards=card_names,
        ))

    sc = score_card(
        oracle_id=card[0],
        name=card[1],
        edhrec_synergy=synergy or 0.0,
        edhrec_inclusion=inclusion or 0.0,
        shared_theme_count=shared_total,
        combo_count=combo_count,
    )

    # Build detailed score components
    w = DEFAULT_WEIGHTS
    theme_strength = min(shared_total / 5.0, 1.0)
    combo_signal = min(combo_count / 3.0, 1.0)

    score_components = [
        ScoreComponent(
            factor="edhrec_synergy",
            raw_value=synergy or 0.0,
            weight=w["edhrec_synergy"],
            weighted_value=round(w["edhrec_synergy"] * (synergy or 0.0), 4),
            label="EDHREC Synergy",
        ),
        ScoreComponent(
            factor="edhrec_inclusion",
            raw_value=inclusion or 0.0,
            weight=w["edhrec_inclusion"],
            weighted_value=round(w["edhrec_inclusion"] * (inclusion or 0.0), 4),
            label="Inclusion Rate",
        ),
        ScoreComponent(
            factor="shared_theme",
            raw_value=theme_strength,
            weight=w["shared_theme"],
            weighted_value=round(w["shared_theme"] * theme_strength, 4),
            label="Shared Themes",
        ),
        ScoreComponent(
            factor="combo_membership",
            raw_value=combo_signal,
            weight=w["combo_membership"],
            weighted_value=round(w["combo_membership"] * combo_signal, 4),
            label="Combo Potential",
        ),
    ]

    # Build human-readable reason path
    reason_path: list[str] = []
    if synergy and synergy > 0:
        reason_path.append(f"Synergy score of {synergy:+.2f} with {commander_name}")
    if inclusion and inclusion > 0:
        reason_path.append(f"Included in {inclusion:.0%} of {commander_name} decks on EDHREC")
    if shared_theme_names:
        reason_path.append(f"Shares {', '.join(shared_theme_names)} with {commander_name}")
    if combos_detail:
        combo_names = [c.name or "unnamed combo" for c in combos_detail]
        reason_path.append(f"Enables combo: {', '.join(combo_names[:3])}")
    if edhrec_category:
        reason_path.append(f"Fills the {edhrec_category} role")

    if not reason_path:
        reason_path.append("Baseline candidate — fills deck slot by type")

    # Determine slot category from the card's type
    from src.engine.builder import _categorize_card
    slot_category = _categorize_card(card[2] or "", edhrec_category or "")

    return ExplainResponse(
        oracle_id=sc.oracle_id,
        name=sc.name,
        score=sc.score,
        breakdown={
            "edhrec_synergy": sc.edhrec_synergy,
            "edhrec_inclusion": sc.edhrec_inclusion,
            "shared_themes": sc.shared_themes,
            "combo_count": sc.combo_count,
        },
        explanation=sc.explanation,
        reason_path=reason_path,
        score_components=score_components,
        shared_theme_names=shared_theme_names,
        combos=combos_detail,
        slot_category=slot_category,
        commander_name=commander_name,
        image_url=card[3],
    )


# -- Deck CRUD (requires auth) ----------------------------------------------

@router.post("/deck/save", response_model=SavedDeckResponse, status_code=status.HTTP_201_CREATED)
async def save_deck(body: SaveDeckRequest, user: CurrentUser, db: DB):
    """Persist a built deck to the database."""
    # Verify commander exists
    cmdr_cur = await db.execute(
        "SELECT oracle_id, name, color_identity, type_line, image_url, cmc "
        "FROM cards WHERE oracle_id = ?",
        (body.commander_oracle_id,),
    )
    cmdr = await cmdr_cur.fetchone()
    if not cmdr:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Commander not found")

    constraints_json = json.dumps(body.constraints.model_dump()) if body.constraints else None

    cursor = await db.execute(
        "INSERT INTO decks (user_id, commander_oracle_id, name, constraints_json) "
        "VALUES (?, ?, ?, ?)",
        (user["id"], body.commander_oracle_id, body.name, constraints_json),
    )
    deck_id = cursor.lastrowid

    card_rows = [
        (deck_id, c.oracle_id, c.slot_category, c.score, c.explanation)
        for c in body.cards
    ]
    await db.executemany(
        "INSERT INTO deck_cards (deck_id, oracle_id, slot_category, score, explanation) "
        "VALUES (?, ?, ?, ?, ?)",
        card_rows,
    )
    await db.commit()

    return SavedDeckResponse(
        id=deck_id,
        name=body.name,
        commander=CommanderResult(
            oracle_id=cmdr[0], name=cmdr[1], color_identity=cmdr[2],
            type_line=cmdr[3], image_url=cmdr[4], cmc=cmdr[5],
        ),
        cards=body.cards,
        constraints=body.constraints.model_dump() if body.constraints else None,
        created_at="now",
        updated_at="now",
    )


@router.get("/decks", response_model=list[DeckSummary])
async def list_decks(user: CurrentUser, db: DB):
    """List the authenticated user's saved decks."""
    cursor = await db.execute(
        "SELECT d.id, d.name, c.name, d.commander_oracle_id, c.image_url, "
        "(SELECT COUNT(*) FROM deck_cards dc WHERE dc.deck_id = d.id), "
        "d.created_at, d.updated_at "
        "FROM decks d JOIN cards c ON d.commander_oracle_id = c.oracle_id "
        "WHERE d.user_id = ? "
        "ORDER BY d.updated_at DESC",
        (user["id"],),
    )
    rows = await cursor.fetchall()
    return [
        DeckSummary(
            id=r[0], name=r[1], commander_name=r[2],
            commander_oracle_id=r[3], commander_image_url=r[4],
            card_count=r[5], created_at=r[6], updated_at=r[7],
        )
        for r in rows
    ]


@router.get("/decks/{deck_id}", response_model=SavedDeckResponse)
async def get_deck(deck_id: int, user: CurrentUser, db: DB):
    """Load a saved deck by ID."""
    cursor = await db.execute(
        "SELECT d.id, d.name, d.commander_oracle_id, d.constraints_json, "
        "d.created_at, d.updated_at, d.user_id "
        "FROM decks d WHERE d.id = ?",
        (deck_id,),
    )
    deck_row = await cursor.fetchone()
    if not deck_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deck not found")
    if deck_row[6] != user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your deck")

    # Commander info
    cmdr_cur = await db.execute(
        "SELECT oracle_id, name, color_identity, type_line, image_url, cmc "
        "FROM cards WHERE oracle_id = ?",
        (deck_row[2],),
    )
    cmdr = await cmdr_cur.fetchone()

    # Deck cards with card details
    cards_cur = await db.execute(
        "SELECT dc.oracle_id, c.name, dc.score, dc.slot_category, dc.explanation, "
        "c.type_line, c.cmc, c.image_url, c.color_identity "
        "FROM deck_cards dc JOIN cards c ON dc.oracle_id = c.oracle_id "
        "WHERE dc.deck_id = ?",
        (deck_id,),
    )
    card_rows = await cards_cur.fetchall()

    constraints = json.loads(deck_row[3]) if deck_row[3] else None

    return SavedDeckResponse(
        id=deck_row[0],
        name=deck_row[1],
        commander=CommanderResult(
            oracle_id=cmdr[0], name=cmdr[1], color_identity=cmdr[2],
            type_line=cmdr[3], image_url=cmdr[4], cmc=cmdr[5],
        ),
        cards=[
            DeckCardResponse(
                oracle_id=r[0], name=r[1], score=r[2] or 0.0,
                slot_category=r[3] or "", explanation=r[4] or "",
                type_line=r[5], cmc=r[6], image_url=r[7], color_identity=r[8],
            )
            for r in card_rows
        ],
        constraints=constraints,
        created_at=deck_row[4],
        updated_at=deck_row[5],
    )


@router.delete("/decks/{deck_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_deck(deck_id: int, user: CurrentUser, db: DB):
    """Delete a saved deck (cascade deletes deck_cards)."""
    cursor = await db.execute(
        "SELECT user_id FROM decks WHERE id = ?", (deck_id,),
    )
    row = await cursor.fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deck not found")
    if row[0] != user["id"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your deck")

    await db.execute("DELETE FROM decks WHERE id = ?", (deck_id,))
    await db.commit()
