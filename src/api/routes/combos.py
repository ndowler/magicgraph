"""Combo Radar: active combos in the deck + one-away combos."""

from __future__ import annotations

from fastapi import APIRouter

from src.api.deps import DB
from src.api.models import (
    ComboCardInfo,
    ComboRadarRequest,
    ComboRadarResponse,
    ComboResult,
    OneAwayCombo,
)
from src.engine.combos import find_active_combos, find_one_away_combos

router = APIRouter(tags=["combos"])


@router.post("/deck/combos", response_model=ComboRadarResponse)
async def combo_radar(body: ComboRadarRequest, db: DB):
    """Find active and one-away combos for the given deck cards."""
    active_raw = await find_active_combos(db, body.deck_oracle_ids)
    one_away_raw = await find_one_away_combos(db, body.deck_oracle_ids)

    active = [
        ComboResult(
            combo_id=c["combo_id"],
            name=c.get("name"),
            description=c.get("description"),
            result_text=c.get("result_text"),
            cards=[ComboCardInfo(**card) for card in c["cards"]],
        )
        for c in active_raw
    ]

    one_away = [
        OneAwayCombo(
            combo_id=c["combo_id"],
            name=c.get("name"),
            description=c.get("description"),
            result_text=c.get("result_text"),
            cards_in_deck=[ComboCardInfo(**card) for card in c.get("cards_in_deck", [])],
            missing_card=ComboCardInfo(**c["missing_card"]) if c.get("missing_card") else None,
        )
        for c in one_away_raw
    ]

    return ComboRadarResponse(active_combos=active, one_away_combos=one_away)
