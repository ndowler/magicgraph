"""Deck export in multiple formats: plain text, Moxfield, Archidekt."""

from __future__ import annotations

import re

from fastapi import APIRouter

from src.api.models import ExportRequest, ExportResponse

router = APIRouter(tags=["export"])


def _slugify(name: str) -> str:
    slug = name.lower()
    slug = re.sub(r"[^a-z0-9]+", "_", slug)
    return slug.strip("_")


def _export_text(commander: str, cards: list) -> str:
    lines = [f"// Commander: {commander}", ""]
    grouped: dict[str, list[str]] = {}
    for c in cards:
        cat = c.slot_category or "Other"
        grouped.setdefault(cat, []).append(c.name)
    for cat in sorted(grouped):
        lines.append(f"// {cat}")
        for name in sorted(grouped[cat]):
            lines.append(f"1 {name}")
        lines.append("")
    return "\n".join(lines)


def _export_moxfield(commander: str, cards: list) -> str:
    lines = [f"1 {commander} *CMDR*"]
    for c in sorted(cards, key=lambda x: x.name):
        lines.append(f"1 {c.name}")
    return "\n".join(lines)


def _export_archidekt(commander: str, cards: list) -> str:
    lines = ["Quantity,Name,Categories"]
    lines.append(f'1,"{commander}","Commander"')
    for c in sorted(cards, key=lambda x: x.name):
        cat = c.slot_category or "Other"
        lines.append(f'1,"{c.name}","{cat}"')
    return "\n".join(lines)


@router.post("/deck/export", response_model=ExportResponse)
async def export_deck(body: ExportRequest):
    """Export a deck in the requested format."""
    fmt = body.format
    slug = _slugify(body.commander_name)

    if fmt == "moxfield":
        content = _export_moxfield(body.commander_name, body.cards)
        filename = f"{slug}_moxfield.txt"
    elif fmt == "archidekt":
        content = _export_archidekt(body.commander_name, body.cards)
        filename = f"{slug}_archidekt.csv"
    else:
        content = _export_text(body.commander_name, body.cards)
        filename = f"{slug}_deck.txt"

    return ExportResponse(content=content, filename=filename, format=fmt)
