"""Commander search via FTS5."""

from __future__ import annotations

import re

from fastapi import APIRouter, Query

from src.api.deps import DB
from src.api.models import CommanderResult

router = APIRouter(prefix="/commanders", tags=["commanders"])


@router.get("/search", response_model=list[CommanderResult])
async def search_commanders(
    db: DB,
    q: str = Query(..., min_length=1, description="Search term for commander name"),
    limit: int = Query(20, ge=1, le=100),
    commanders_only: bool = Query(True, description="Only return legendary creatures eligible as commanders"),
):
    """Typeahead search using FTS5 on the cards table."""
    sanitized = re.sub(r'[^\w\s]', ' ', q)
    tokens = sanitized.split()
    if tokens:
        fts_query = " ".join(f'"{t}"*' for t in tokens)
    else:
        fts_query = '""'

    if commanders_only:
        sql = """
            SELECT c.oracle_id, c.name, c.color_identity, c.type_line, c.image_url, c.cmc
            FROM cards_fts f
            JOIN cards c ON f.rowid = c.rowid
            WHERE cards_fts MATCH ?
              AND c.is_commander = 1
            ORDER BY rank
            LIMIT ?
        """
    else:
        sql = """
            SELECT c.oracle_id, c.name, c.color_identity, c.type_line, c.image_url, c.cmc
            FROM cards_fts f
            JOIN cards c ON f.rowid = c.rowid
            WHERE cards_fts MATCH ?
            ORDER BY rank
            LIMIT ?
        """

    cursor = await db.execute(sql, (fts_query, limit))
    rows = await cursor.fetchall()

    return [
        CommanderResult(
            oracle_id=r[0],
            name=r[1],
            color_identity=r[2],
            type_line=r[3],
            image_url=r[4],
            cmc=r[5],
        )
        for r in rows
    ]


@router.get("/random", response_model=CommanderResult)
async def random_commander(db: DB):
    """Return a random under-played commander (high edhrec_rank = less popular)."""
    sql = """
        SELECT oracle_id, name, color_identity, type_line, image_url, cmc
        FROM cards
        WHERE is_commander = 1
          AND edhrec_rank > 500
        ORDER BY RANDOM()
        LIMIT 1
    """
    cursor = await db.execute(sql)
    row = await cursor.fetchone()

    if row is None:
        sql_fallback = """
            SELECT oracle_id, name, color_identity, type_line, image_url, cmc
            FROM cards
            WHERE is_commander = 1
            ORDER BY RANDOM()
            LIMIT 1
        """
        cursor = await db.execute(sql_fallback)
        row = await cursor.fetchone()

    return CommanderResult(
        oracle_id=row[0],
        name=row[1],
        color_identity=row[2],
        type_line=row[3],
        image_url=row[4],
        cmc=row[5],
    )
