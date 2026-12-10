"""Authentication.

The original app had no auth (single-user demo). Two modes:
* dev   (default): every request acts as one local user, created on first use.
* token: requests must send "Authorization: Bearer <token>"; tokens are stored hashed.
         Create users with:  python -m app.cli create-user "Name"
Authorization is enforced per project in services (owner check -> 404 for other users' data).
"""
from __future__ import annotations

import hashlib
import secrets

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .errors import AppError
from .models import User

DEV_USER_NAME = "You"


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_token() -> str:
    return "br_" + secrets.token_urlsafe(32)


def _dev_user(db: Session) -> User:
    user = db.scalar(select(User).where(User.email == "local@briefready.dev"))
    if user is None:
        user = User(display_name=DEV_USER_NAME, email="local@briefready.dev")
        db.add(user)
        db.commit()
    return user


def current_user(db: Session = Depends(get_db), authorization: str | None = Header(default=None)) -> User:
    mode = get_settings().auth_mode
    if mode == "dev":
        return _dev_user(db)
    if not authorization or not authorization.lower().startswith("bearer "):
        raise AppError(401, "UNAUTHENTICATED", "Sign-in required.")
    token = authorization.split(" ", 1)[1].strip()
    user = db.scalar(select(User).where(User.api_token_hash == hash_token(token)))
    if user is None:
        raise AppError(401, "UNAUTHENTICATED", "Invalid token.")
    return user
