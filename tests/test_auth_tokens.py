"""Login tokens: valid ones work, bad ones get a 401."""

from datetime import UTC, datetime, timedelta

import aiosqlite
import jwt
import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from src.api.deps import ALGORITHM, SECRET_KEY, create_access_token, get_current_user


async def user_for(token: str) -> dict:
    async with aiosqlite.connect(":memory:") as db:
        await db.execute("CREATE TABLE users (id INTEGER, email TEXT, created_at TEXT)")
        await db.execute("INSERT INTO users VALUES (7, 'a@example.com', '2026-01-01')")
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
        return await get_current_user(creds, db)


def signed(key: str = SECRET_KEY, algorithm: str = ALGORITHM, **claims) -> str:
    exp = datetime.now(UTC) + timedelta(hours=1)
    return jwt.encode({"sub": "7", "exp": exp, **claims}, key, algorithm=algorithm)


@pytest.mark.asyncio
async def test_valid_token_returns_user():
    assert (await user_for(create_access_token(7, "a@example.com")))["id"] == 7


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "token",
    [
        "garbage",
        signed(key="some-other-key"),
        signed(key="", algorithm="none"),
        signed(exp=datetime.now(UTC) - timedelta(hours=1)),
    ],
    ids=["garbage", "wrong-key", "alg-none", "expired"],
)
async def test_bad_token_is_rejected(token):
    with pytest.raises(HTTPException) as err:
        await user_for(token)
    assert err.value.status_code == 401
