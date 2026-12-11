"""Simple in-process sliding-window rate limit for AI-backed endpoints (per user).
Single-process only; use a shared store (e.g. Redis) if running several workers."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import Depends

from .auth import current_user
from .config import get_settings
from .errors import AppError
from .models import User

_hits: dict[int, deque[float]] = defaultdict(deque)
_lock = Lock()


def reset() -> None:
    with _lock:
        _hits.clear()


def ai_rate_limit(user: User = Depends(current_user)) -> User:
    limit = get_settings().rate_limit_per_minute
    now = time.monotonic()
    with _lock:
        q = _hits[user.id]
        while q and now - q[0] > 60:
            q.popleft()
        if len(q) >= limit:
            retry = int(60 - (now - q[0])) + 1
            raise AppError(429, "RATE_LIMITED", "Too many analysis requests. Try again shortly.", retry_after=retry)
        q.append(now)
    return user
