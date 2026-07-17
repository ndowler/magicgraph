"""Deck Doctor: diagnostics, mana curve analysis, category benchmarks."""

from __future__ import annotations

from fastapi import APIRouter

from src.api.deps import DB
from src.api.models import (
    CategoryCount,
    DiagnosticItem,
    DoctorRequest,
    DoctorResponse,
    ManaCurveEntry,
    SuggestedFix,
)
from src.engine.doctor import analyze_deck

router = APIRouter(tags=["doctor"])


@router.post("/deck/doctor", response_model=DoctorResponse)
async def deck_doctor(body: DoctorRequest, db: DB):
    """Run diagnostics on a deck and return structured results."""
    result = await analyze_deck(
        db,
        body.commander_oracle_id,
        body.deck_oracle_ids,
        slot_categories=body.slot_categories,
    )

    diagnostics = []
    for d in result["diagnostics"]:
        fix_data = d.get("suggested_fix")
        fix = SuggestedFix(**fix_data) if fix_data else None
        diagnostics.append(DiagnosticItem(
            category=d["category"],
            message=d["message"],
            severity=d["severity"],
            suggested_fix=fix,
        ))

    return DoctorResponse(
        diagnostics=diagnostics,
        mana_curve=[ManaCurveEntry(**m) for m in result["mana_curve"]],
        category_counts=[CategoryCount(**c) for c in result["category_counts"]],
    )
