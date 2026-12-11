"""Authentication and authorization dependencies for the control plane."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.auth import has_permission
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import AuthenticationError, NotFound, PermissionDenied
from agenttrust.core.models import Organization, OrganizationMember, User
from agenttrust.core.tokens import verify_access_token


@dataclass
class AuthContext:
    user: User
    org: Organization
    member: OrganizationMember
    claims: dict


def _bearer(request: Request) -> str:
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        raise AuthenticationError("Missing Bearer access token.")
    token = header[7:].strip()
    if not token:
        raise AuthenticationError("Empty access token.")
    return token


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = _bearer(request)
    try:
        claims = verify_access_token(token)
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Access token has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Access token is invalid.") from exc
    user = db.get(User, claims["sub"])
    if user is None or not user.is_active:
        raise AuthenticationError("Account not found or disabled.")
    return user


def get_claims(request: Request) -> dict:
    token = _bearer(request)
    try:
        return verify_access_token(token)
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Access token is invalid.") from exc


def get_context(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthContext:
    claims = get_claims(request)
    org_id = request.headers.get("x-organization-id") or claims.get("org_id")
    member: OrganizationMember | None = None

    if org_id:
        member = db.scalar(
            select(OrganizationMember).where(
                OrganizationMember.org_id == org_id,
                OrganizationMember.user_id == user.id,
                OrganizationMember.status == "ACTIVE",
            )
        )
        # Never trust a client-provided organization id without membership.
        if member is None:
            raise NotFound("Organization not found.")
        org = db.get(Organization, org_id)
    else:
        member = db.scalar(
            select(OrganizationMember)
            .where(OrganizationMember.user_id == user.id, OrganizationMember.status == "ACTIVE")
            .order_by(OrganizationMember.created_at.asc())
        )
        org = db.get(Organization, member.org_id) if member else None

    if member is None or org is None or org.status != "ACTIVE":
        raise NotFound("No active organization for this account.")
    return AuthContext(user=user, org=org, member=member, claims=claims)


def require_permission(permission: str) -> Callable[..., AuthContext]:
    def dependency(ctx: AuthContext = Depends(get_context)) -> AuthContext:
        if not has_permission(ctx.member.role, permission):
            raise PermissionDenied(
                f"Role '{ctx.member.role}' is not permitted to perform '{permission}'."
            )
        return ctx

    return dependency


def require_super_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_super_admin:
        raise PermissionDenied("Platform administrator access required.")
    return user
