"""Token issuance and verification.

Three distinct token families:

* **User access tokens** (HS256, short lived) — authenticate humans to the
  control-plane API. Always re-checked against organization membership.
* **Refresh tokens** (HS256) — paired with a ``user_sessions`` row so they can
  be revoked server-side.
* **Agent credentials** (RS256) — machine identity presented to the gateway.
  Signed by the control plane, verified by the gateway against the public key
  (JWKS). Short lived and revocable.
* **Approval tokens** (HS256) — single-use proof that a specific request digest
  was approved by a specific human. Bound to the digest, agent, tool, resource
  and expiry.
"""

from __future__ import annotations

import time
from typing import Any

import jwt

from agenttrust.core.config import Settings, get_settings
from agenttrust.core.crypto import get_key_manager, new_jti


def _now() -> int:
    return int(time.time())


# ---------------------------------------------------------------------------
# User sessions
# ---------------------------------------------------------------------------


def issue_access_token(
    *,
    user_id: str,
    email: str,
    org_id: str | None = None,
    role: str | None = None,
    is_super_admin: bool = False,
    settings: Settings | None = None,
) -> str:
    settings = settings or get_settings()
    now = _now()
    claims = {
        "sub": user_id,
        "email": email,
        "org_id": org_id,
        "role": role,
        "super_admin": is_super_admin,
        "typ": "access",
        "iss": settings.auth_issuer,
        "aud": "agenttrust-api",
        "iat": now,
        "nbf": now,
        "exp": now + settings.access_token_ttl_seconds,
        "jti": new_jti(),
    }
    return jwt.encode(claims, settings.app_secret_key, algorithm="HS256")


def verify_access_token(token: str, settings: Settings | None = None) -> dict[str, Any]:
    settings = settings or get_settings()
    claims = jwt.decode(
        token,
        settings.app_secret_key,
        algorithms=["HS256"],
        audience="agenttrust-api",
        issuer=settings.auth_issuer,
        options={"require": ["exp", "iat", "iss", "aud", "sub", "typ"]},
    )
    if claims.get("typ") != "access":
        raise jwt.InvalidTokenError("not an access token")
    return claims


def issue_refresh_token(*, user_id: str, session_id: str, settings: Settings | None = None) -> str:
    settings = settings or get_settings()
    now = _now()
    claims = {
        "sub": user_id,
        "sid": session_id,
        "typ": "refresh",
        "iss": settings.auth_issuer,
        "aud": "agenttrust-api",
        "iat": now,
        "exp": now + settings.refresh_token_ttl_seconds,
        "jti": new_jti(),
    }
    return jwt.encode(claims, settings.app_secret_key, algorithm="HS256")


def verify_refresh_token(token: str, settings: Settings | None = None) -> dict[str, Any]:
    settings = settings or get_settings()
    claims = jwt.decode(
        token,
        settings.app_secret_key,
        algorithms=["HS256"],
        audience="agenttrust-api",
        issuer=settings.auth_issuer,
        options={"require": ["exp", "iat", "iss", "aud", "sub", "sid", "typ"]},
    )
    if claims.get("typ") != "refresh":
        raise jwt.InvalidTokenError("not a refresh token")
    return claims


# ---------------------------------------------------------------------------
# Agent credentials (RS256)
# ---------------------------------------------------------------------------


def issue_agent_token(
    *,
    agent_id: str,
    org_id: str,
    project_id: str,
    agent_name: str,
    environment: str,
    scopes: list[str],
    ttl_seconds: int | None = None,
    settings: Settings | None = None,
    jti: str | None = None,
) -> tuple[str, str, int]:
    """Return ``(token, jti, expires_at_epoch)``."""
    settings = settings or get_settings()
    km = get_key_manager(settings)
    now = _now()
    ttl = ttl_seconds or settings.agent_token_ttl_seconds
    expires_at = now + ttl
    token_jti = jti or new_jti()
    claims = {
        "sub": agent_id,
        "org_id": org_id,
        "project_id": project_id,
        "agent_name": agent_name,
        "environment": environment,
        "scope": " ".join(sorted(scopes)),
        "typ": "agent",
        "iss": settings.auth_issuer,
        "aud": settings.auth_audience,
        "iat": now,
        "nbf": now,
        "exp": expires_at,
        "jti": token_jti,
    }
    return km.sign(claims), token_jti, expires_at


def verify_agent_token(token: str, settings: Settings | None = None) -> dict[str, Any]:
    settings = settings or get_settings()
    km = get_key_manager(settings)
    claims = km.verify(token, issuer=settings.auth_issuer, audience=settings.auth_audience)
    if claims.get("typ") != "agent":
        raise jwt.InvalidTokenError("not an agent token")
    return claims


# ---------------------------------------------------------------------------
# Approval tokens (HS256, single use, digest-bound)
# ---------------------------------------------------------------------------


def issue_approval_token(
    *,
    approval_id: str,
    org_id: str,
    agent_id: str,
    tool_id: str,
    request_digest: str,
    policy_version_id: str,
    approver_id: str,
    expires_at: int,
    settings: Settings | None = None,
) -> str:
    settings = settings or get_settings()
    now = _now()
    claims = {
        "sub": approval_id,
        "typ": "approval",
        "org_id": org_id,
        "agent_id": agent_id,
        "tool_id": tool_id,
        "digest": request_digest,
        "policy_version_id": policy_version_id,
        "approver_id": approver_id,
        "iss": settings.auth_issuer,
        "aud": "agenttrust-gateway",
        "iat": now,
        "exp": expires_at,
        "jti": new_jti(),
    }
    return jwt.encode(claims, settings.app_secret_key, algorithm="HS256")


def verify_approval_token(token: str, settings: Settings | None = None) -> dict[str, Any]:
    settings = settings or get_settings()
    claims = jwt.decode(
        token,
        settings.app_secret_key,
        algorithms=["HS256"],
        audience="agenttrust-gateway",
        issuer=settings.auth_issuer,
        options={"require": ["exp", "iat", "iss", "aud", "sub", "typ", "digest"]},
    )
    if claims.get("typ") != "approval":
        raise jwt.InvalidTokenError("not an approval token")
    return claims


def decode_unverified(token: str) -> dict[str, Any]:
    """Decode without verification. Only for logging/diagnostics, never trust it."""
    return jwt.decode(token, options={"verify_signature": False, "verify_aud": False, "verify_exp": False})
