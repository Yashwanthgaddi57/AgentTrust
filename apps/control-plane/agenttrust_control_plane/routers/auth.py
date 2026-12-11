"""Authentication, sessions and machine-identity JWKS."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.auth import authenticate_user, hash_password, password_problems
from agenttrust.core.config import get_settings
from agenttrust.core.crypto import get_key_manager, sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import AuthenticationError, Conflict, NotFound, ValidationError
from agenttrust.core.mailer import email_configured, send_email
from agenttrust.core.models import User, UserSession
from agenttrust.core.tokens import (
    issue_access_token,
    issue_refresh_token,
    verify_refresh_token,
)
from agenttrust.core.auth import get_membership
from agenttrust.core.models import OrganizationMember

from agenttrust_control_plane.deps import get_current_user
from agenttrust_control_plane.presenters import user_dict

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
SETTINGS = get_settings()


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    full_name: str = Field(default="", max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(min_length=12, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=12, max_length=200)


def _token_response(db: Session, user: User, request: Request, org_id: str | None = None):
    role = None
    if org_id:
        member = db.scalar(
            select(OrganizationMember).where(
                OrganizationMember.org_id == org_id,
                OrganizationMember.user_id == user.id,
                OrganizationMember.status == "ACTIVE",
            )
        )
        role = member.role if member else None
    access = issue_access_token(
        user_id=user.id,
        email=user.email,
        org_id=org_id,
        role=role,
        is_super_admin=user.is_super_admin,
    )
    session_row = UserSession(
        user_id=user.id,
        refresh_jti="pending",
        user_agent=request.headers.get("user-agent", "")[:300],
        ip_address=(request.client.host if request.client else ""),
        expires_at=datetime.now(UTC) + timedelta(seconds=SETTINGS.refresh_token_ttl_seconds),
    )
    db.add(session_row)
    db.flush()
    refresh = issue_refresh_token(user_id=user.id, session_id=session_row.id)
    session_row.refresh_jti = jwt.decode(refresh, options={"verify_signature": False})["jti"]
    user.last_login_at = datetime.now(UTC)
    db.flush()
    return {
        "access_token": access,
        "refresh_token": refresh,
        "token_type": "bearer",
        "expires_in": SETTINGS.access_token_ttl_seconds,
        "user": user_dict(user),
    }


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.scalar(select(User).where(User.email == email)):
        raise Conflict("An account with this email already exists.")
    problems = password_problems(payload.password)
    if problems:
        raise ValidationError("Password does not meet the requirements: " + "; ".join(problems))

    user = User(
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        email_verified=SETTINGS.demo_mode,
    )
    verification_token: str | None = None
    if not SETTINGS.demo_mode or email_configured():
        verification_token = secrets.token_urlsafe(32)
        user.email_verification_token_hash = sha256_hex(verification_token)
        user.email_verification_expires_at = datetime.now(UTC) + timedelta(hours=24)
    db.add(user)
    db.commit()
    db.refresh(user)

    if verification_token:
        verify_url = f"{SETTINGS.frontend_url}/verify-email?token={verification_token}"
        send_email(
            user.email,
            "Verify your AgentTrust email address",
            (
                f"Welcome to AgentTrust, {user.full_name or user.email}.\n\n"
                f"Confirm your email address to finish setting up your account:\n{verify_url}\n\n"
                "This link expires in 24 hours. If you did not create this account, ignore this message."
            ),
        )
    return _token_response(db, user, request)


@router.post("/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = authenticate_user(db, payload.email, payload.password)
    db.commit()
    return _token_response(db, user, request)


@router.post("/demo-login")
def demo_login(request: Request, db: Session = Depends(get_db)):
    if not SETTINGS.demo_mode:
        raise NotFound("Demo mode is disabled.")
    user = db.scalar(select(User).where(User.email == SETTINGS.demo_email))
    if user is None:
        raise NotFound("Demo account is not seeded yet. Run the seed script.")
    db.commit()
    return _token_response(db, user, request)


@router.post("/refresh")
def refresh(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    try:
        claims = verify_refresh_token(payload.refresh_token)
    except jwt.ExpiredSignatureError as exc:
        raise AuthenticationError("Refresh token has expired.") from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationError("Refresh token is invalid.") from exc

    session_row = db.get(UserSession, claims["sid"])
    if session_row is None or session_row.revoked_at is not None:
        raise AuthenticationError("Session has been revoked.")
    if session_row.refresh_jti != claims["jti"]:
        # Token rotation: a replayed old refresh token is rejected.
        session_row.revoked_at = datetime.now(UTC)
        db.commit()
        raise AuthenticationError("Refresh token has already been used.")
    user = db.get(User, claims["sub"])
    if user is None or not user.is_active:
        raise AuthenticationError("Account not found or disabled.")

    # Rotate the refresh token in place.
    new_refresh = issue_refresh_token(user_id=user.id, session_id=session_row.id)
    session_row.refresh_jti = jwt.decode(new_refresh, options={"verify_signature": False})["jti"]
    session_row.expires_at = datetime.now(UTC) + timedelta(seconds=SETTINGS.refresh_token_ttl_seconds)
    access = issue_access_token(
        user_id=user.id,
        email=user.email,
        is_super_admin=user.is_super_admin,
    )
    db.commit()
    return {
        "access_token": access,
        "refresh_token": new_refresh,
        "token_type": "bearer",
        "expires_in": SETTINGS.access_token_ttl_seconds,
    }


@router.post("/logout")
def logout(payload: RefreshRequest, db: Session = Depends(get_db)):
    try:
        claims = verify_refresh_token(payload.refresh_token)
    except jwt.InvalidTokenError:
        return {"ok": True}
    session_row = db.get(UserSession, claims["sid"])
    if session_row is not None and session_row.refresh_jti == claims["jti"]:
        session_row.revoked_at = datetime.now(UTC)
        db.commit()
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    memberships = db.execute(
        select(OrganizationMember).where(
            OrganizationMember.user_id == user.id, OrganizationMember.status == "ACTIVE"
        )
    ).scalars().all()
    return {
        "user": user_dict(user),
        "memberships": [{"org_id": m.org_id, "role": m.role} for m in memberships],
    }


@router.post("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    token_hash = sha256_hex(token)
    user = db.scalar(select(User).where(User.email_verification_token_hash == token_hash))
    if user is None:
        raise ValidationError("Invalid or already-used verification token.")
    if user.email_verification_expires_at and user.email_verification_expires_at < datetime.now(UTC).replace(tzinfo=user.email_verification_expires_at.tzinfo):
        raise ValidationError("Verification token has expired.")
    user.email_verified = True
    user.email_verification_token_hash = None
    user.email_verification_expires_at = None
    db.commit()
    return {"ok": True}


@router.post("/request-password-reset")
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    response: dict = {"ok": True, "message": "If the account exists, a reset link has been issued."}
    if user is not None:
        raw = secrets.token_urlsafe(32)
        user.password_reset_token_hash = sha256_hex(raw)
        user.password_reset_expires_at = datetime.now(UTC) + timedelta(minutes=30)
        db.commit()
        reset_url = f"{SETTINGS.frontend_url}/reset-password?token={raw}"
        delivery = send_email(
            user.email,
            "Reset your AgentTrust password",
            (
                "A password reset was requested for your AgentTrust account.\n\n"
                f"Choose a new password here:\n{reset_url}\n\n"
                "This link expires in 30 minutes and can be used once. "
                "If you did not request it, no action is needed."
            ),
        )
        if SETTINGS.demo_mode and delivery.is_console:
            # No transport configured: the demo exposes the token so the flow
            # stays usable. A production deployment never does this.
            response["reset_token"] = raw
    return response


@router.post("/reset-password")
def reset_password(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    token_hash = sha256_hex(payload.token)
    user = db.scalar(select(User).where(User.password_reset_token_hash == token_hash))
    if user is None:
        raise ValidationError("Invalid or already-used reset token.")
    if user.password_reset_expires_at and user.password_reset_expires_at < datetime.now(UTC).replace(tzinfo=user.password_reset_expires_at.tzinfo):
        raise ValidationError("Reset token has expired.")
    problems = password_problems(payload.new_password)
    if problems:
        raise ValidationError("Password does not meet the requirements: " + "; ".join(problems))
    user.hashed_password = hash_password(payload.new_password)
    user.password_reset_token_hash = None
    user.password_reset_expires_at = None
    db.commit()
    return {"ok": True}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from agenttrust.core.auth import verify_password

    if not verify_password(payload.current_password, user.hashed_password):
        raise AuthenticationError("Current password is incorrect.")
    problems = password_problems(payload.new_password)
    if problems:
        raise ValidationError("Password does not meet the requirements: " + "; ".join(problems))
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"ok": True}


@router.get("/sessions")
def list_sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(UserSession).where(UserSession.user_id == user.id).order_by(UserSession.created_at.desc())
    ).all()
    return {
        "sessions": [
            {
                "id": s.id,
                "user_agent": s.user_agent,
                "ip_address": s.ip_address,
                "created_at": s.created_at.isoformat(),
                "expires_at": s.expires_at.isoformat(),
                "revoked": s.revoked_at is not None,
            }
            for s in rows
        ]
    }


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session_row = db.get(UserSession, session_id)
    if session_row is None or session_row.user_id != user.id:
        raise NotFound("Session not found.")
    session_row.revoked_at = datetime.now(UTC)
    db.commit()
    return {"ok": True}


@router.get("/jwks")
def jwks():
    """Public keys used to verify agent credentials (RS256)."""
    return get_key_manager().jwks()


@router.get("/oauth/{provider}/start")
def oauth_start(provider: str):
    if provider not in {"github", "google"}:
        raise NotFound("Unknown OAuth provider.")
    raise ValidationError(
        "OAuth sign-in is not configured in this deployment. Set the provider client id/secret "
        "and implement the callback before enabling it. Email/password authentication works."
    )
