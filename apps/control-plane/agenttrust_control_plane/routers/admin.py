"""Platform super-administration."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound
from agenttrust.core.models import (
    Agent,
    BackgroundJob,
    Organization,
    PlatformSetting,
    Subscription,
    User,
)
from agenttrust.core.redis_client import redis_available

from agenttrust_control_plane.deps import require_super_admin
from agenttrust_control_plane.presenters import iso

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])


class SettingRequest(BaseModel):
    value: dict


class SuspendRequest(BaseModel):
    reason: str = ""


@router.get("/organizations")
def admin_organizations(
    admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
    q: str | None = None,
    limit: int = Query(100, ge=1, le=500),
):
    stmt = select(Organization)
    if q:
        stmt = stmt.where(Organization.name.ilike(f"%{q}%"))
    rows = db.scalars(stmt.order_by(Organization.created_at.desc()).limit(limit)).all()
    agent_counts = dict(
        db.execute(
            select(Agent.org_id, func.count()).group_by(Agent.org_id)
        ).all()
    )
    return {
        "organizations": [
            {
                "id": o.id,
                "name": o.name,
                "slug": o.slug,
                "status": o.status,
                "is_demo": o.is_demo,
                "agents": int(agent_counts.get(o.id, 0)),
                "created_at": iso(o.created_at),
            }
            for o in rows
        ]
    }


@router.get("/users")
def admin_users(
    admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
    limit: int = Query(100, ge=1, le=500),
):
    rows = db.scalars(select(User).order_by(User.created_at.desc()).limit(limit)).all()
    return {
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "is_active": u.is_active,
                "is_super_admin": u.is_super_admin,
                "created_at": iso(u.created_at),
            }
            for u in rows
        ]
    }


@router.post("/organizations/{org_id}/suspend")
def suspend_organization(
    org_id: str,
    payload: SuspendRequest,
    admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    org = db.get(Organization, org_id)
    if org is None:
        raise NotFound("Organization not found.")
    org.status = "SUSPENDED"
    settings = dict(org.settings or {})
    settings["suspension"] = {"reason": payload.reason, "at": datetime.now(UTC).isoformat()}
    org.settings = settings
    db.commit()
    return {"ok": True, "status": org.status}


@router.post("/organizations/{org_id}/activate")
def activate_organization(
    org_id: str, admin: User = Depends(require_super_admin), db: Session = Depends(get_db)
):
    org = db.get(Organization, org_id)
    if org is None:
        raise NotFound("Organization not found.")
    org.status = "ACTIVE"
    db.commit()
    return {"ok": True, "status": org.status}


@router.get("/health")
def admin_health(admin: User = Depends(require_super_admin), db: Session = Depends(get_db)):
    db_status = "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_status = "unavailable"
    return {
        "database": db_status,
        "redis": "ok" if redis_available() else "unavailable",
        "checked_at": iso(datetime.now(UTC)),
    }


@router.get("/metrics")
def admin_metrics(admin: User = Depends(require_super_admin), db: Session = Depends(get_db)):
    since = datetime.now(UTC) - timedelta(days=30)
    return {
        "organizations": int(db.scalar(select(func.count()).select_from(Organization)) or 0),
        "users": int(db.scalar(select(func.count()).select_from(User)) or 0),
        "agents": int(db.scalar(select(func.count()).select_from(Agent)) or 0),
        "active_subscriptions": int(
            db.scalar(select(func.count()).select_from(Subscription).where(Subscription.status == "ACTIVE")) or 0
        ),
        "failed_jobs_30d": int(
            db.scalar(
                select(func.count()).select_from(BackgroundJob).where(
                    BackgroundJob.status == "FAILED", BackgroundJob.created_at >= since
                )
            )
            or 0
        ),
    }


@router.get("/jobs")
def admin_jobs(
    admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
    status: str | None = None,
    limit: int = Query(100, ge=1, le=500),
):
    stmt = select(BackgroundJob)
    if status:
        stmt = stmt.where(BackgroundJob.status == status.upper())
    rows = db.scalars(stmt.order_by(BackgroundJob.created_at.desc()).limit(limit)).all()
    return {
        "jobs": [
            {
                "id": j.id,
                "job_type": j.job_type,
                "status": j.status,
                "attempts": j.attempts,
                "last_error": j.last_error[:300],
                "created_at": iso(j.created_at),
            }
            for j in rows
        ]
    }


@router.get("/settings")
def list_settings(admin: User = Depends(require_super_admin), db: Session = Depends(get_db)):
    rows = db.scalars(select(PlatformSetting)).all()
    return {"settings": [{"key": s.key, "value": s.value} for s in rows]}


@router.put("/settings/{key}")
def set_setting(
    key: str,
    payload: SettingRequest,
    admin: User = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    setting = db.scalar(select(PlatformSetting).where(PlatformSetting.key == key))
    if setting is None:
        setting = PlatformSetting(key=key, value=payload.value)
        db.add(setting)
    else:
        setting.value = payload.value
    db.commit()
    return {"key": setting.key, "value": setting.value}
