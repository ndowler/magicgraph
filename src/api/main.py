"""
FastAPI application entry point.

Run with:
    uvicorn src.api.main:app --reload
"""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.db.connection import DB_PATH, init_schema

from src.api.routes import auth, chat, combos, commanders, deck, doctor, export, synergy_map


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not DB_PATH.exists():
        init_schema(DB_PATH)
    yield


app = FastAPI(
    title="Tutor — Commander Deck Engine",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(chat.router)
app.include_router(commanders.router)
app.include_router(deck.router)
app.include_router(combos.router)
app.include_router(doctor.router)
app.include_router(export.router)
app.include_router(synergy_map.router)


@app.get("/health")
async def health():
    return {"status": "ok", "db_exists": DB_PATH.exists()}
