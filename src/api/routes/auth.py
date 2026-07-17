"""Authentication routes: register, login, me."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from src.api.deps import (
    DB,
    CurrentUser,
    create_access_token,
    hash_password,
    verify_password,
)
from src.api.models import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, db: DB):
    cursor = await db.execute("SELECT id FROM users WHERE email = ?", (body.email,))
    if await cursor.fetchone():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email already registered",
        )

    pw_hash = hash_password(body.password)
    cursor = await db.execute(
        "INSERT INTO users (email, password_hash) VALUES (?, ?)",
        (body.email, pw_hash),
    )
    await db.commit()
    user_id = cursor.lastrowid
    token = create_access_token(user_id, body.email)
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: DB):
    cursor = await db.execute(
        "SELECT id, email, password_hash FROM users WHERE email = ?",
        (body.email,),
    )
    user = await cursor.fetchone()
    if not user or not verify_password(body.password, user[2]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token(user[0], user[1])
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserResponse)
async def me(user: CurrentUser):
    return UserResponse(id=user["id"], email=user["email"], created_at=user["created_at"])
