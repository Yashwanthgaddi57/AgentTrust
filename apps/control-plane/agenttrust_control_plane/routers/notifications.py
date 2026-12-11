"""In-app notifications."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound
from agenttrust.core.models import Notification

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import iso

router = APIRouter(prefix="/api/v1/notifications", tags=["notifications"])


@router.get("")
def list_notifications(
    ctx: AuthContext = Depends(require_permission("org:read")),
    db: Session = Depends(get_db),
    unread_only: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
):
    stmt = select(Notification).where(Notification.org_id == ctx.org.id)
    if unread_only:
        stmt = stmt.where(Notification.read.is_(False))
    rows = db.scalars(stmt.order_by(Notification.created_at.desc()).limit(limit)).all()
    unread = len([n for n in rows if not n.read])
    return {
        "notifications": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "message": n.message,
                "severity": n.severity,
                "read": n.read,
                "created_at": iso(n.created_at),
            }
            for n in rows
        ],
        "unread": unread,
    }


@router.post("/{notification_id}/read")
def mark_read(
    notification_id: str,
    ctx: AuthContext = Depends(require_permission("org:read")),
    db: Session = Depends(get_db),
):
    notification = db.get(Notification, notification_id)
    if notification is None or notification.org_id != ctx.org.id:
        raise NotFound("Notification not found.")
    notification.read = True
    db.commit()
    return {"ok": True}


@router.post("/read-all")
def mark_all_read(
    ctx: AuthContext = Depends(require_permission("org:read")), db: Session = Depends(get_db)
):
    db.execute(
        update(Notification).where(Notification.org_id == ctx.org.id).values(read=True)
    )
    db.commit()
    return {"ok": True}
