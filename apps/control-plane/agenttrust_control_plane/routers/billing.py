"""Subscription plans and sandbox billing."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.constants import PLAN_DEFINITIONS
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound, ValidationError
from agenttrust.core.models import BillingEvent, Subscription, SubscriptionPlan

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import iso

router = APIRouter(prefix="/api/v1", tags=["billing"])


class ChangePlanRequest(BaseModel):
    plan_slug: str


def _ensure_plans(db: Session) -> list[SubscriptionPlan]:
    plans = db.scalars(select(SubscriptionPlan)).all()
    if not plans:
        for definition in PLAN_DEFINITIONS:
            db.add(
                SubscriptionPlan(
                    slug=definition["slug"],
                    name=definition["name"],
                    price_monthly_cents=definition["price_monthly_cents"],
                    currency=definition["currency"],
                    features=definition["features"],
                    limits=definition["limits"],
                )
            )
        db.commit()
        plans = db.scalars(select(SubscriptionPlan)).all()
    return plans


@router.get("/subscriptions/plans")
def list_plans(db: Session = Depends(get_db)):
    plans = _ensure_plans(db)
    return {
        "plans": [
            {
                "slug": p.slug,
                "name": p.name,
                "price_monthly_cents": p.price_monthly_cents,
                "currency": p.currency,
                "features": p.features,
                "limits": p.limits,
            }
            for p in sorted(plans, key=lambda p: (p.price_monthly_cents is None, p.price_monthly_cents or 0))
        ],
        "note": "Pricing is a configurable business hypothesis. Billing runs in sandbox mode.",
    }


@router.get("/subscriptions/current")
def current_subscription(
    ctx: AuthContext = Depends(require_permission("org:read")), db: Session = Depends(get_db)
):
    subscription = db.scalar(select(Subscription).where(Subscription.org_id == ctx.org.id))
    if subscription is None:
        raise NotFound("No subscription for this organization.")
    plan = db.get(SubscriptionPlan, subscription.plan_id)
    return {
        "status": subscription.status,
        "provider": subscription.provider,
        "trial_until": iso(subscription.trial_until),
        "current_period_end": iso(subscription.current_period_end),
        "plan": {
            "slug": plan.slug,
            "name": plan.name,
            "price_monthly_cents": plan.price_monthly_cents,
            "features": plan.features,
            "limits": plan.limits,
        }
        if plan
        else None,
    }


@router.post("/subscriptions/change")
def change_plan(
    payload: ChangePlanRequest,
    ctx: AuthContext = Depends(require_permission("org:manage")),
    db: Session = Depends(get_db),
):
    plan = db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.slug == payload.plan_slug))
    if plan is None:
        raise ValidationError("Unknown plan.")
    if plan.slug == "enterprise":
        raise ValidationError("Enterprise plans require a custom agreement. Contact the team.")
    subscription = db.scalar(select(Subscription).where(Subscription.org_id == ctx.org.id))
    if subscription is None:
        raise NotFound("No subscription for this organization.")
    if subscription.provider != "sandbox":
        raise ValidationError("Live billing changes are not enabled in this deployment.")
    subscription.plan_id = plan.id
    subscription.status = "ACTIVE"
    db.add(
        BillingEvent(
            org_id=ctx.org.id,
            subscription_id=subscription.id,
            kind="plan_change",
            amount_cents=plan.price_monthly_cents or 0,
            currency=plan.currency,
            status="SANDBOX",
            details_redacted={"plan": plan.slug},
        )
    )
    db.commit()
    return {"ok": True, "plan": plan.slug, "sandbox": True}


@router.post("/subscriptions/cancel")
def cancel_subscription(
    ctx: AuthContext = Depends(require_permission("org:manage")), db: Session = Depends(get_db)
):
    subscription = db.scalar(select(Subscription).where(Subscription.org_id == ctx.org.id))
    if subscription is None:
        raise NotFound("No subscription for this organization.")
    subscription.status = "CANCELED"
    subscription.current_period_end = datetime.now(UTC)
    db.add(
        BillingEvent(
            org_id=ctx.org.id,
            subscription_id=subscription.id,
            kind="cancellation",
            status="SANDBOX",
        )
    )
    db.commit()
    return {"ok": True, "status": subscription.status}


@router.get("/billing/events")
def billing_events(
    ctx: AuthContext = Depends(require_permission("org:manage")),
    db: Session = Depends(get_db),
):
    rows = db.scalars(
        select(BillingEvent)
        .where(BillingEvent.org_id == ctx.org.id)
        .order_by(BillingEvent.created_at.desc())
        .limit(100)
    ).all()
    return {
        "events": [
            {
                "id": e.id,
                "kind": e.kind,
                "amount_cents": e.amount_cents,
                "currency": e.currency,
                "status": e.status,
                "created_at": iso(e.created_at),
            }
            for e in rows
        ]
    }
