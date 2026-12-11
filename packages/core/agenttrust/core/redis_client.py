"""Redis helpers.

Redis is an optimisation layer, never the source of truth:

* credential revocation deny-list (the database remains authoritative),
* rate-limit counters,
* idempotency keys,
* short-lived locks.

If Redis is unreachable the callers fall back to database checks where
security allows it, and fail closed where it does not.
"""

from __future__ import annotations

import logging

import redis

from agenttrust.core.config import get_settings

logger = logging.getLogger(__name__)

_client: redis.Redis | None = None


def get_redis() -> redis.Redis:
    global _client
    if _client is None:
        settings = get_settings()
        _client = redis.Redis.from_url(
            settings.redis_url,
            decode_responses=True,
            socket_connect_timeout=1.0,
            socket_timeout=1.0,
            retry_on_timeout=False,
        )
    return _client


def redis_available() -> bool:
    try:
        return bool(get_redis().ping())
    except Exception:  # pragma: no cover - depends on deployment
        return False


def try_get_redis() -> redis.Redis | None:
    """Return a usable client or ``None``. Never raises."""
    try:
        client = get_redis()
        client.ping()
        return client
    except Exception:  # pragma: no cover
        return None
