"""Authentication and authorization primitives."""

from __future__ import annotations

import bcrypt
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.constants import ROLE_PERMISSIONS
from agenttrust.core.exceptions import AuthenticationError, PermissionDenied, TenantViolation
from agenttrust.core.models import OrganizationMember, User


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("ascii"))
    except (ValueError, TypeError):
        return False


def password_problems(password: str) -> list[str]:
    problems: list[str] = []
    if len(password) < 12:
        problems.append("password must be at least 12 characters")
    if not any(c.isupper() for c in password):
        problems.append("password must contain an uppercase letter")
    if not any(c.islower() for c in password):
        problems.append("password must contain a lowercase letter")
    if not any(c.isdigit() for c in password):
        problems.append("password must contain a digit")
    return problems


def permissions_for_role(role: str) -> set[str]:
    return set(ROLE_PERMISSIONS.get(role.upper(), set()))


def has_permission(role: str | None, permission: str) -> bool:
    if not role:
        return False
    return permission in permissions_for_role(role)


def require_permission(role: str | None, permission: str) -> None:
    if not has_permission(role, permission):
        raise PermissionDenied(
            f"Role '{role or 'anonymous'}' is not permitted to perform '{permission}'."
        )


def authenticate_user(session: Session, email: str, password: str) -> User:
    user = session.scalar(select(User).where(User.email == email.lower().strip()))
    if user is None or not verify_password(password, user.hashed_password):
        # Constant-ish response; do not reveal whether the email exists.
        raise AuthenticationError("Invalid email or password.")
    if not user.is_active:
        raise AuthenticationError("This account is disabled.")
    return user


def get_membership(session: Session, *, user_id: str, org_id: str) -> OrganizationMember:
    member = session.scalar(
        select(OrganizationMember).where(
            OrganizationMember.user_id == user_id,
            OrganizationMember.org_id == org_id,
            OrganizationMember.status == "ACTIVE",
        )
    )
    if member is None:
        raise TenantViolation("You are not a member of this organization.")
    return member


def ensure_same_org(resource_org_id: str | None, actor_org_id: str) -> None:
    """Raise ``TenantViolation`` when a resource belongs to another tenant."""
    if resource_org_id != actor_org_id:
        raise TenantViolation("Resource not found in the current organization.")
