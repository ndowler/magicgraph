"""
MCP (Model Context Protocol) server exposing Tutor's deck-building tools.

Run standalone:
    python -m src.mcp_server

Or use as an MCP server in Claude Desktop / Cursor by pointing to this file.
"""

from __future__ import annotations

import asyncio
import json
import sqlite3
from pathlib import Path

from src.db.connection import DB_PATH

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def _get_db() -> sqlite3.Connection:
    db = sqlite3.connect(str(DB_PATH))
    db.execute("PRAGMA journal_mode = WAL")
    db.execute("PRAGMA foreign_keys = ON")
    return db


def search_commanders(query: str, limit: int = 10) -> list[dict]:
    """Search for commanders by name (case-insensitive partial match)."""
    db = _get_db()
    try:
        cursor = db.execute(
            "SELECT oracle_id, name, color_identity, type_line, cmc "
            "FROM cards WHERE is_commander = 1 AND LOWER(name) LIKE LOWER(?)"
            " ORDER BY edhrec_rank ASC NULLS LAST LIMIT ?",
            (f"%{query}%", limit),
        )
        return [
            {
                "oracle_id": r[0], "name": r[1], "color_identity": r[2],
                "type_line": r[3], "cmc": r[4],
            }
            for r in cursor.fetchall()
        ]
    finally:
        db.close()


def search_cards(query: str, limit: int = 20) -> list[dict]:
    """Search for any card by name."""
    db = _get_db()
    try:
        cursor = db.execute(
            "SELECT oracle_id, name, color_identity, type_line, cmc "
            "FROM cards WHERE LOWER(name) LIKE LOWER(?)"
            " ORDER BY edhrec_rank ASC NULLS LAST LIMIT ?",
            (f"%{query}%", limit),
        )
        return [
            {
                "oracle_id": r[0], "name": r[1], "color_identity": r[2],
                "type_line": r[3], "cmc": r[4],
            }
            for r in cursor.fetchall()
        ]
    finally:
        db.close()


def get_card_info(card_name: str) -> dict | None:
    """Get detailed info about a specific card."""
    db = _get_db()
    try:
        cursor = db.execute(
            "SELECT oracle_id, name, color_identity, type_line, oracle_text, "
            "cmc, edhrec_rank, image_url, is_commander "
            "FROM cards WHERE LOWER(name) = LOWER(?)",
            (card_name,),
        )
        row = cursor.fetchone()
        if not row:
            cursor = db.execute(
                "SELECT oracle_id, name, color_identity, type_line, oracle_text, "
                "cmc, edhrec_rank, image_url, is_commander "
                "FROM cards WHERE LOWER(name) LIKE LOWER(?)"
                " ORDER BY edhrec_rank ASC NULLS LAST LIMIT 1",
                (f"%{card_name}%",),
            )
            row = cursor.fetchone()
        if not row:
            return None

        subtypes_cur = db.execute(
            "SELECT subtype_name FROM card_subtypes WHERE oracle_id = ?", (row[0],),
        )
        subtypes = [r[0] for r in subtypes_cur.fetchall()]

        keywords_cur = db.execute(
            "SELECT keyword_name FROM card_keywords WHERE oracle_id = ?", (row[0],),
        )
        keywords = [r[0] for r in keywords_cur.fetchall()]

        return {
            "oracle_id": row[0], "name": row[1], "color_identity": row[2],
            "type_line": row[3], "oracle_text": row[4], "cmc": row[5],
            "edhrec_rank": row[6], "image_url": row[7],
            "is_commander": bool(row[8]),
            "subtypes": subtypes, "keywords": keywords,
        }
    finally:
        db.close()


def build_deck_sync(
    commander_name: str,
    budget: float | None = None,
    power_bracket: int | None = None,
    theme_weights: dict[str, float] | None = None,
    pinned_cards: list[str] | None = None,
    banned_cards: list[str] | None = None,
) -> dict:
    """Build a 100-card Commander deck. Returns commander + card list with scores."""
    import aiosqlite
    from src.engine.builder import BuildConstraints, build_deck

    async def _build():
        db = await aiosqlite.connect(str(DB_PATH))
        await db.execute("PRAGMA journal_mode = WAL")
        await db.execute("PRAGMA foreign_keys = ON")
        try:
            cmdr_cur = await db.execute(
                "SELECT oracle_id FROM cards WHERE is_commander = 1 "
                "AND LOWER(name) LIKE LOWER(?)"
                " ORDER BY edhrec_rank ASC NULLS LAST LIMIT 1",
                (f"%{commander_name}%",),
            )
            row = await cmdr_cur.fetchone()
            if not row:
                return {"error": f"Commander '{commander_name}' not found"}

            pin_ids = []
            ban_ids = []
            if pinned_cards:
                for name in pinned_cards:
                    cur = await db.execute(
                        "SELECT oracle_id FROM cards WHERE LOWER(name) = LOWER(?)",
                        (name,),
                    )
                    r = await cur.fetchone()
                    if r:
                        pin_ids.append(r[0])

            if banned_cards:
                for name in banned_cards:
                    cur = await db.execute(
                        "SELECT oracle_id FROM cards WHERE LOWER(name) = LOWER(?)",
                        (name,),
                    )
                    r = await cur.fetchone()
                    if r:
                        ban_ids.append(r[0])

            constraints = BuildConstraints(
                budget=budget,
                power_bracket=power_bracket,
                theme_weights=theme_weights or {},
                pinned_cards=pin_ids,
                banned_cards=ban_ids,
            )

            result = await build_deck(db, row[0], constraints)
            return {
                "commander": result.commander,
                "total_cards": result.total_cards,
                "cards": [
                    {"name": c["name"], "category": c["slot_category"],
                     "score": c["score"], "explanation": c["explanation"]}
                    for c in result.cards
                ],
                "constraints": result.constraints,
            }
        finally:
            await db.close()

    return asyncio.run(_build())


def get_combos_for_cards(card_names: list[str]) -> list[dict]:
    """Find combos involving the given cards."""
    db = _get_db()
    try:
        oracle_ids = []
        for name in card_names:
            cur = db.execute(
                "SELECT oracle_id FROM cards WHERE LOWER(name) = LOWER(?)", (name,),
            )
            row = cur.fetchone()
            if row:
                oracle_ids.append(row[0])

        if not oracle_ids:
            return []

        ph = ",".join("?" * len(oracle_ids))
        cursor = db.execute(
            f"SELECT DISTINCT cc.combo_id, co.name, co.description, co.result_text "
            f"FROM combo_cards cc "
            f"JOIN combos co ON cc.combo_id = co.combo_id "
            f"WHERE cc.oracle_id IN ({ph})",
            oracle_ids,
        )
        combos = []
        for r in cursor.fetchall():
            cards_cur = db.execute(
                "SELECT c.name FROM combo_cards cc "
                "JOIN cards c ON cc.oracle_id = c.oracle_id "
                "WHERE cc.combo_id = ?",
                (r[0],),
            )
            combo_cards = [cr[0] for cr in cards_cur.fetchall()]
            combos.append({
                "combo_id": r[0], "name": r[1],
                "description": r[2], "result": r[3],
                "cards": combo_cards,
            })
        return combos
    finally:
        db.close()


TOOLS = {
    "search_commanders": {
        "function": search_commanders,
        "description": "Search for Commander-eligible legendary creatures by name. "
                       "Returns matching commanders with color identity and stats.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search query (partial name match)"},
                "limit": {"type": "integer", "description": "Max results (default 10)", "default": 10},
            },
            "required": ["query"],
        },
    },
    "search_cards": {
        "function": search_cards,
        "description": "Search for any Magic card by name.",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search query (partial name match)"},
                "limit": {"type": "integer", "description": "Max results (default 20)", "default": 20},
            },
            "required": ["query"],
        },
    },
    "get_card_info": {
        "function": get_card_info,
        "description": "Get detailed information about a specific card including oracle text, "
                       "subtypes, keywords, and EDHREC ranking.",
        "parameters": {
            "type": "object",
            "properties": {
                "card_name": {"type": "string", "description": "Exact or partial card name"},
            },
            "required": ["card_name"],
        },
    },
    "build_deck": {
        "function": build_deck_sync,
        "description": "Build a complete 100-card Commander deck. Scores cards using EDHREC "
                       "synergy data, shared themes, and combo potential. Supports budget, "
                       "power bracket, theme weights, pinned and banned cards.",
        "parameters": {
            "type": "object",
            "properties": {
                "commander_name": {"type": "string", "description": "Commander name"},
                "budget": {"type": "number", "description": "Max budget in dollars (null=unlimited)"},
                "power_bracket": {"type": "integer", "description": "Power level 1-5"},
                "theme_weights": {
                    "type": "object",
                    "description": "Theme name to weight (0-100) mapping",
                    "additionalProperties": {"type": "number"},
                },
                "pinned_cards": {
                    "type": "array", "items": {"type": "string"},
                    "description": "Card names that must be included",
                },
                "banned_cards": {
                    "type": "array", "items": {"type": "string"},
                    "description": "Card names to exclude",
                },
            },
            "required": ["commander_name"],
        },
    },
    "get_combos": {
        "function": get_combos_for_cards,
        "description": "Find known infinite combos involving the given cards.",
        "parameters": {
            "type": "object",
            "properties": {
                "card_names": {
                    "type": "array", "items": {"type": "string"},
                    "description": "List of card names to check for combos",
                },
            },
            "required": ["card_names"],
        },
    },
}


def handle_tool_call(tool_name: str, arguments: dict) -> str:
    """Execute an MCP tool call and return the JSON result."""
    if tool_name not in TOOLS:
        return json.dumps({"error": f"Unknown tool: {tool_name}"})

    func = TOOLS[tool_name]["function"]
    try:
        result = func(**arguments)
        return json.dumps(result, default=str)
    except Exception as exc:
        return json.dumps({"error": str(exc)})


async def run_stdio_server():
    """Run as a JSON-RPC stdio MCP server."""
    import sys

    async def read_message():
        header = ""
        while True:
            line = await asyncio.get_event_loop().run_in_executor(
                None, sys.stdin.readline,
            )
            if not line:
                return None
            header += line
            if line.strip() == "":
                break

        content_length = 0
        for h in header.split("\n"):
            if h.lower().startswith("content-length:"):
                content_length = int(h.split(":")[1].strip())
                break

        if content_length == 0:
            return None

        body = await asyncio.get_event_loop().run_in_executor(
            None, lambda: sys.stdin.read(content_length),
        )
        return json.loads(body)

    def write_message(msg: dict):
        import sys
        body = json.dumps(msg)
        sys.stdout.write(f"Content-Length: {len(body)}\r\n\r\n{body}")
        sys.stdout.flush()

    while True:
        msg = await read_message()
        if msg is None:
            break

        method = msg.get("method", "")
        msg_id = msg.get("id")

        if method == "initialize":
            write_message({
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": "tutor-mcp", "version": "0.1.0"},
                },
            })

        elif method == "tools/list":
            tools_list = []
            for name, spec in TOOLS.items():
                tools_list.append({
                    "name": name,
                    "description": spec["description"],
                    "inputSchema": spec["parameters"],
                })
            write_message({
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {"tools": tools_list},
            })

        elif method == "tools/call":
            params = msg.get("params", {})
            tool_name = params.get("name", "")
            arguments = params.get("arguments", {})
            result_text = handle_tool_call(tool_name, arguments)
            write_message({
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": {
                    "content": [{"type": "text", "text": result_text}],
                },
            })

        elif method == "notifications/initialized":
            pass

        else:
            if msg_id is not None:
                write_message({
                    "jsonrpc": "2.0",
                    "id": msg_id,
                    "error": {"code": -32601, "message": f"Method not found: {method}"},
                })


if __name__ == "__main__":
    asyncio.run(run_stdio_server())
