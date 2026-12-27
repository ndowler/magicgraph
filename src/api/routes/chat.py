"""
Natural-language deck-building chat endpoint.

Accepts user messages, uses Claude to parse intent into deck constraints
or card operations, then delegates to the existing build/tune engine.
Streams responses back as SSE for a conversational feel.
"""

from __future__ import annotations

import json
import os
from typing import Any

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse

from src.api.deps import DB
from src.api.models import ChatRequest, ChatResponse, DeckConstraints
from src.api.routes.deck import _to_build_constraints, _deck_result_to_response
from src.engine.builder import build_deck

router = APIRouter(tags=["chat"])

ANTHROPIC_API_KEY = os.environ.get("ANTHROPIC_API_KEY", "")

SYSTEM_PROMPT = """\
You are Tutor, an expert Magic: The Gathering Commander deck-building assistant.
You help users build, tune, and understand their Commander decks through natural conversation.

When the user describes what they want, you MUST extract structured actions as a JSON object.
Always respond with a JSON object containing TWO fields:
1. "message": A friendly, conversational response to the user (1-3 sentences).
2. "action": An action object, or null if no deck change is needed.

Action types:

BUILD — Build a new deck for a commander:
{"type": "build", "commander_name": "...", "constraints": {...}}

TUNE — Modify an existing deck's constraints:
{"type": "tune", "constraints": {...}}

PIN — Add specific cards the user wants to include:
{"type": "pin", "card_names": ["...", "..."]}

BAN — Remove specific cards the user wants excluded:
{"type": "ban", "card_names": ["...", "..."]}

INFO — Answer a question (no deck change needed):
null

The "constraints" object can include any of:
- "budget": number (dollar amount, null for unlimited)
- "power_bracket": number (1-5)
- "theme_weights": {"theme_name": weight_0_to_100, ...}
- "pinned_cards": ["card_name", ...] (merged with existing)
- "banned_cards": ["card_name", ...] (merged with existing)

Examples:

User: "Build me a Krenko goblin tribal deck under $100"
Response: {"message": "Let's build a Krenko goblin tribal deck on a budget! I'll focus on goblin synergies and keep it under $100.", "action": {"type": "build", "commander_name": "Krenko, Mob Boss", "constraints": {"budget": 100, "theme_weights": {"Goblin": 90}}}}

User: "Make it more aggressive, cut the budget to $50"
Response: {"message": "Tightening the budget to $50 and cranking up the aggro. Expect more low-curve creatures and less top-end.", "action": {"type": "tune", "constraints": {"budget": 50, "power_bracket": 4}}}

User: "I definitely want to include Sol Ring and Lightning Greaves"
Response: {"message": "Locking in Sol Ring and Lightning Greaves — both are staples that'll serve Krenko well.", "action": {"type": "pin", "card_names": ["Sol Ring", "Lightning Greaves"]}}

User: "What does the mana curve look like?"
Response: {"message": "Your current curve peaks at 3 CMC with 18 cards there. You have 22 cards at 1-2 CMC which is solid for an aggro strategy, and only 8 cards above 4 CMC. That's a healthy aggressive curve for Krenko.", "action": null}

IMPORTANT:
- Always output valid JSON with "message" and "action" keys. Nothing else.
- For commander names, use the full official name (e.g. "Krenko, Mob Boss" not just "Krenko").
- Be enthusiastic about Magic but concise. Keep messages to 1-3 sentences.
- If the user's request is ambiguous, make a reasonable interpretation and explain what you did.
- For tune actions, only include the constraints that are changing.
"""



async def _call_claude(messages: list[dict[str, str]]) -> dict:
    """Call Claude API to parse natural language into structured actions."""
    import httpx

    if not ANTHROPIC_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ANTHROPIC_API_KEY not configured",
        )

    api_messages = []
    for msg in messages:
        api_messages.append({"role": msg["role"], "content": msg["content"]})

    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": ANTHROPIC_API_KEY,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": "claude-sonnet-5-6",
                # Thinking is always on for this model and counts toward max_tokens.
                "max_tokens": 4096,
                "output_config": {"effort": "low"},
                "system": SYSTEM_PROMPT,
                "messages": api_messages,
            },
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Claude API error: {resp.status_code}",
        )

    data = resp.json()
    if data.get("stop_reason") in ("refusal", "max_tokens"):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Claude did not finish its answer: {data['stop_reason']}",
        )

    # A response can start with thinking blocks, so pick the text by type.
    text = "".join(b["text"] for b in data["content"] if b["type"] == "text")

    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1] if "\n" in text else text[3:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()

    return json.loads(text)


async def _resolve_commander(db, name: str) -> dict | None:
    """Find a commander by name (case-insensitive partial match)."""
    cursor = await db.execute(
        "SELECT oracle_id, name, color_identity, type_line, image_url, cmc "
        "FROM cards WHERE is_commander = 1 AND LOWER(name) = LOWER(?)",
        (name,),
    )
    row = await cursor.fetchone()
    if row:
        return {
            "oracle_id": row[0], "name": row[1], "color_identity": row[2],
            "type_line": row[3], "image_url": row[4], "cmc": row[5],
        }

    cursor = await db.execute(
        "SELECT oracle_id, name, color_identity, type_line, image_url, cmc "
        "FROM cards WHERE is_commander = 1 AND LOWER(name) LIKE LOWER(?)"
        " ORDER BY edhrec_rank ASC NULLS LAST LIMIT 1",
        (f"%{name}%",),
    )
    row = await cursor.fetchone()
    if row:
        return {
            "oracle_id": row[0], "name": row[1], "color_identity": row[2],
            "type_line": row[3], "image_url": row[4], "cmc": row[5],
        }
    return None


async def _resolve_card_names(db, names: list[str]) -> list[str]:
    """Resolve card names to oracle_ids."""
    oracle_ids = []
    for name in names:
        cursor = await db.execute(
            "SELECT oracle_id FROM cards WHERE LOWER(name) = LOWER(?)", (name,),
        )
        row = await cursor.fetchone()
        if row:
            oracle_ids.append(row[0])
        else:
            cursor = await db.execute(
                "SELECT oracle_id FROM cards WHERE LOWER(name) LIKE LOWER(?)"
                " ORDER BY edhrec_rank ASC NULLS LAST LIMIT 1",
                (f"%{name}%",),
            )
            row = await cursor.fetchone()
            if row:
                oracle_ids.append(row[0])
    return oracle_ids


def _merge_constraints(
    current: DeckConstraints | None,
    updates: dict[str, Any],
) -> DeckConstraints:
    """Merge new constraint values into existing constraints."""
    base = current.model_dump() if current else {}

    for key in ("budget", "power_bracket"):
        if key in updates and updates[key] is not None:
            base[key] = updates[key]

    if "theme_weights" in updates and updates["theme_weights"]:
        existing_tw = base.get("theme_weights") or {}
        existing_tw.update(updates["theme_weights"])
        base["theme_weights"] = existing_tw

    if "pinned_cards" in updates:
        existing = set(base.get("pinned_cards") or [])
        existing.update(updates["pinned_cards"])
        base["pinned_cards"] = list(existing)

    if "banned_cards" in updates:
        existing = set(base.get("banned_cards") or [])
        existing.update(updates["banned_cards"])
        base["banned_cards"] = list(existing)

    return DeckConstraints(**base)


@router.post("/deck/chat", response_model=ChatResponse)
async def chat(body: ChatRequest, db: DB):
    """Natural-language deck building: parse user intent and build/tune."""

    context_parts = []
    if body.commander_oracle_id:
        cursor = await db.execute(
            "SELECT name FROM cards WHERE oracle_id = ?", (body.commander_oracle_id,),
        )
        row = await cursor.fetchone()
        if row:
            context_parts.append(f"Current commander: {row[0]}")

    if body.current_constraints:
        c = body.current_constraints
        constraint_desc = []
        if c.budget:
            constraint_desc.append(f"budget=${c.budget}")
        if c.power_bracket:
            constraint_desc.append(f"power bracket {c.power_bracket}")
        if c.theme_weights:
            tw = ", ".join(f"{k}={v}" for k, v in c.theme_weights.items())
            constraint_desc.append(f"themes: {tw}")
        if c.pinned_cards:
            constraint_desc.append(f"{len(c.pinned_cards)} pinned cards")
        if c.banned_cards:
            constraint_desc.append(f"{len(c.banned_cards)} banned cards")
        if constraint_desc:
            context_parts.append(f"Current constraints: {', '.join(constraint_desc)}")

    if body.current_card_names:
        sample = body.current_card_names[:20]
        context_parts.append(
            f"Deck currently has {len(body.current_card_names)} cards, "
            f"including: {', '.join(sample)}"
        )

    api_messages = []
    for msg in body.messages:
        content = msg.content
        if msg.role == "user" and context_parts and msg == body.messages[-1]:
            context_block = "\n".join(context_parts)
            content = f"[Context: {context_block}]\n\n{content}"
        api_messages.append({"role": msg.role, "content": content})

    parsed = await _call_claude(api_messages)
    message = parsed.get("message", "I'm not sure how to help with that.")
    action = parsed.get("action")

    if action is None:
        return ChatResponse(message=message, action_type="info")

    action_type = action.get("type", "info")

    if action_type == "build":
        commander_name = action.get("commander_name", "")
        cmdr = await _resolve_commander(db, commander_name)
        if not cmdr:
            return ChatResponse(
                message=f"I couldn't find a commander named \"{commander_name}\". "
                        "Could you double-check the name?",
                action_type="error",
            )

        raw_constraints = action.get("constraints", {})
        constraints = _merge_constraints(None, raw_constraints)
        build_constraints = _to_build_constraints(constraints)

        result = await build_deck(db, cmdr["oracle_id"], build_constraints)
        deck_response = _deck_result_to_response(result)

        return ChatResponse(
            message=message,
            action_type="build",
            deck=deck_response,
        )

    elif action_type == "tune":
        if not body.commander_oracle_id:
            return ChatResponse(
                message="I need a commander selected before I can tune the deck. "
                        "Try telling me which commander you'd like to build around!",
                action_type="error",
            )

        raw_constraints = action.get("constraints", {})
        constraints = _merge_constraints(body.current_constraints, raw_constraints)
        build_constraints = _to_build_constraints(constraints)

        result = await build_deck(db, body.commander_oracle_id, build_constraints)
        deck_response = _deck_result_to_response(result)

        return ChatResponse(
            message=message,
            action_type="tune",
            deck=deck_response,
        )

    elif action_type == "pin":
        card_names = action.get("card_names", [])
        oracle_ids = await _resolve_card_names(db, card_names)

        if body.commander_oracle_id:
            constraints = _merge_constraints(
                body.current_constraints, {"pinned_cards": oracle_ids},
            )
            build_constraints = _to_build_constraints(constraints)
            result = await build_deck(db, body.commander_oracle_id, build_constraints)
            deck_response = _deck_result_to_response(result)
            return ChatResponse(
                message=message,
                action_type="pin",
                deck=deck_response,
                pinned=card_names,
            )

        return ChatResponse(
            message=message,
            action_type="pin",
            pinned=card_names,
        )

    elif action_type == "ban":
        card_names = action.get("card_names", [])
        oracle_ids = await _resolve_card_names(db, card_names)

        if body.commander_oracle_id:
            constraints = _merge_constraints(
                body.current_constraints, {"banned_cards": oracle_ids},
            )
            build_constraints = _to_build_constraints(constraints)
            result = await build_deck(db, body.commander_oracle_id, build_constraints)
            deck_response = _deck_result_to_response(result)
            return ChatResponse(
                message=message,
                action_type="ban",
                deck=deck_response,
                banned=card_names,
            )

        return ChatResponse(
            message=message,
            action_type="ban",
            banned=card_names,
        )

    return ChatResponse(message=message, action_type="info")


@router.post("/deck/chat/stream")
async def chat_stream(body: ChatRequest, db: DB):
    """SSE streaming version of the chat endpoint for real-time UX."""

    async def event_stream():
        try:
            yield f"data: {json.dumps({'type': 'thinking', 'content': 'Analyzing your request...'})}\n\n"

            context_parts = []
            if body.commander_oracle_id:
                cursor = await db.execute(
                    "SELECT name FROM cards WHERE oracle_id = ?",
                    (body.commander_oracle_id,),
                )
                row = await cursor.fetchone()
                if row:
                    context_parts.append(f"Current commander: {row[0]}")

            if body.current_constraints:
                c = body.current_constraints
                constraint_desc = []
                if c.budget:
                    constraint_desc.append(f"budget=${c.budget}")
                if c.power_bracket:
                    constraint_desc.append(f"power bracket {c.power_bracket}")
                if constraint_desc:
                    context_parts.append(f"Current constraints: {', '.join(constraint_desc)}")

            api_messages = []
            for msg in body.messages:
                content = msg.content
                if msg.role == "user" and context_parts and msg == body.messages[-1]:
                    context_block = "\n".join(context_parts)
                    content = f"[Context: {context_block}]\n\n{content}"
                api_messages.append({"role": msg.role, "content": content})

            parsed = await _call_claude(api_messages)
            message = parsed.get("message", "")
            action = parsed.get("action")

            yield f"data: {json.dumps({'type': 'message', 'content': message})}\n\n"

            if action and action.get("type") == "build":
                yield f"data: {json.dumps({'type': 'building', 'content': 'Building your deck...'})}\n\n"

                cmdr = await _resolve_commander(db, action.get("commander_name", ""))
                if cmdr:
                    raw = action.get("constraints", {})
                    constraints = _merge_constraints(None, raw)
                    bc = _to_build_constraints(constraints)
                    result = await build_deck(db, cmdr["oracle_id"], bc)
                    deck_response = _deck_result_to_response(result)
                    yield f"data: {json.dumps({'type': 'deck', 'content': deck_response.model_dump()})}\n\n"
                else:
                    yield f"data: {json.dumps({'type': 'error', 'content': 'Commander not found'})}\n\n"

            elif action and action.get("type") == "tune":
                if body.commander_oracle_id:
                    yield f"data: {json.dumps({'type': 'tuning', 'content': 'Tuning your deck...'})}\n\n"
                    raw = action.get("constraints", {})
                    constraints = _merge_constraints(body.current_constraints, raw)
                    bc = _to_build_constraints(constraints)
                    result = await build_deck(db, body.commander_oracle_id, bc)
                    deck_response = _deck_result_to_response(result)
                    yield f"data: {json.dumps({'type': 'deck', 'content': deck_response.model_dump()})}\n\n"

            elif action and action.get("type") in ("pin", "ban"):
                card_names = action.get("card_names", [])
                oracle_ids = await _resolve_card_names(db, card_names)
                key = "pinned_cards" if action["type"] == "pin" else "banned_cards"

                if body.commander_oracle_id:
                    yield f"data: {json.dumps({'type': 'tuning', 'content': 'Updating deck...'})}\n\n"
                    constraints = _merge_constraints(
                        body.current_constraints, {key: oracle_ids},
                    )
                    bc = _to_build_constraints(constraints)
                    result = await build_deck(db, body.commander_oracle_id, bc)
                    deck_response = _deck_result_to_response(result)
                    yield f"data: {json.dumps({'type': 'deck', 'content': deck_response.model_dump()})}\n\n"

                cards_key = "pinned" if action["type"] == "pin" else "banned"
                yield f"data: {json.dumps({'type': cards_key, 'content': card_names})}\n\n"

            yield f"data: {json.dumps({'type': 'done'})}\n\n"

        except Exception as exc:
            yield f"data: {json.dumps({'type': 'error', 'content': str(exc)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
