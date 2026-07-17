"""Synergy Map: node-edge graph for d3 force-directed visualization."""

from __future__ import annotations

from fastapi import APIRouter

from src.api.deps import DB
from src.api.models import (
    SynergyEdge,
    SynergyMapRequest,
    SynergyMapResponse,
    SynergyNode,
)
from src.engine.synergy_map import build_synergy_graph

router = APIRouter(tags=["synergy-map"])


@router.post("/deck/synergy-map", response_model=SynergyMapResponse)
async def synergy_map(body: SynergyMapRequest, db: DB):
    """Build the synergy graph for the given deck cards."""
    graph = await build_synergy_graph(
        db,
        body.commander_oracle_id,
        body.deck_oracle_ids,
        body.slot_categories,
    )

    nodes = [SynergyNode(**n) for n in graph["nodes"]]
    edges = [SynergyEdge(**e) for e in graph["edges"]]

    return SynergyMapResponse(nodes=nodes, edges=edges)
