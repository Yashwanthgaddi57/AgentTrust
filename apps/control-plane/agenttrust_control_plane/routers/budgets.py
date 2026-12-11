"""Budgets, usage metering and emergency spending controls."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.db import get_db
from agenttrust.core.exceptions import NotFound, ValidationError
from agenttrust.core.models import Agent, Budget, BudgetReservation, Project, Tool, UsageRecord

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import budget_dict, iso

router = APIRouter(prefix="/api/v1", tags=["budgets"])

VALID_SCOPE = {"org", "project", "agent", "tool"}
VALID_PERIOD = {"daily", "monthly"}


class CreateBudgetRequest(BaseModel):
    scope_type: str = "agent"
    scope_id: str
    period: str = "monthly"
    limit_cents: int = Field(ge=0)
    currency: str = "USD"
    per_request_limit_cents: int = Field(default=0, ge=0)
    approval_threshold_cents: int = Field(default=0, ge=0)


class UpdateBudgetRequest(BaseModel):
    limit_cents: int | None = Field(default=None, ge=0)
    per_request_limit_cents: int | None = Field(default=None, ge=0)
    approval_threshold_cents: int | None = Field(default=None, ge=0)
    suspended: bool | None = None


def _validate_scope(db: Session, ctx: AuthContext, scope_type: str, scope_id: str) -> None:
    if scope_type not in VALID_SCOPE:
        raise ValidationError(f"scope_type must be one of {sorted(VALID_SCOPE)}")
    model = {"project": Project, "agent": Agent, "tool": Tool}.get(scope_type)
    if model is not None:
        obj = db.get(model, scope_id)
        if obj is None or getattr(obj, "org_id", None) != ctx.org.id:
            raise NotFound("Budget scope not found in this organization.")
    elif scope_id != ctx.org.id:
        raise ValidationError("Organization budgets must target the current organization.")


@router.get("/budgets")
def list_budgets(
    ctx: AuthContext = Depends(require_permission("budget:read")), db: Session = Depends(get_db)
):
    rows = db.scalars(
        select(Budget).where(Budget.org_id == ctx.org.id).order_by(Budget.created_at.desc())
    ).all()
    return {"budgets": [budget_dict(b) for b in rows]}


@router.post("/budgets", status_code=201)
def create_budget(
    payload: CreateBudgetRequest,
    ctx: AuthContext = Depends(require_permission("budget:manage")),
    db: Session = Depends(get_db),
):
    _validate_scope(db, ctx, payload.scope_type, payload.scope_id)
    if payload.period not in VALID_PERIOD:
        raise ValidationError(f"period must be one of {sorted(VALID_PERIOD)}")
    existing = db.scalar(
        select(Budget).where(
            Budget.org_id == ctx.org.id,
            Budget.scope_type == payload.scope_type,
            Budget.scope_id == payload.scope_id,
            Budget.period == payload.period,
        )
    )
    if existing is not None:
        raise ValidationError("A budget already exists for this scope and period.")
    budget = Budget(
        org_id=ctx.org.id,
        scope_type=payload.scope_type,
        scope_id=payload.scope_id,
        period=payload.period,
        limit_cents=payload.limit_cents,
        currency=payload.currency,
        per_request_limit_cents=payload.per_request_limit_cents,
        approval_threshold_cents=payload.approval_threshold_cents,
    )
    db.add(budget)
    db.commit()
    return budget_dict(budget)


@router.patch("/budgets/{budget_id}")
def update_budget(
    budget_id: str,
    payload: UpdateBudgetRequest,
    ctx: AuthContext = Depends(require_permission("budget:manage")),
    db: Session = Depends(get_db),
):
    budget = db.get(Budget, budget_id)
    if budget is None or budget.org_id != ctx.org.id:
        raise NotFound("Budget not found.")
    if payload.limit_cents is not None:
        budget.limit_cents = payload.limit_cents
    if payload.per_request_limit_cents is not None:
        budget.per_request_limit_cents = payload.per_request_limit_cents
    if payload.approval_threshold_cents is not None:
        budget.approval_threshold_cents = payload.approval_threshold_cents
    if payload.suspended is not None:
        budget.suspended = payload.suspended
    db.commit()
    return budget_dict(budget)


@router.post("/budgets/{budget_id}/suspend")
def suspend_budget(
    budget_id: str,
    ctx: AuthContext = Depends(require_permission("budget:manage")),
    db: Session = Depends(get_db),
):
    budget = db.get(Budget, budget_id)
    if budget is None or budget.org_id != ctx.org.id:
        raise NotFound("Budget not found.")
    budget.suspended = True
    db.commit()
    return budget_dict(budget)


@router.post("/budgets/{budget_id}/resume")
def resume_budget(
    budget_id: str,
    ctx: AuthContext = Depends(require_permission("budget:manage")),
    db: Session = Depends(get_db),
):
    budget = db.get(Budget, budget_id)
    if budget is None or budget.org_id != ctx.org.id:
        raise NotFound("Budget not found.")
    budget.suspended = False
    db.commit()
    return budget_dict(budget)


@router.post("/budgets/emergency-stop")
def emergency_stop(
    ctx: AuthContext = Depends(require_permission("budget:manage")),
    db: Session = Depends(get_db),
):
    budgets = db.scalars(select(Budget).where(Budget.org_id == ctx.org.id)).all()
    for budget in budgets:
        budget.suspended = True
    db.commit()
    return {"ok": True, "suspended_budgets": len(budgets)}


@router.get("/budgets/reservations")
def list_reservations(
    ctx: AuthContext = Depends(require_permission("budget:read")),
    db: Session = Depends(get_db),
    limit: int = Query(100, ge=1, le=500),
):
    rows = db.scalars(
        select(BudgetReservation)
        .where(BudgetReservation.org_id == ctx.org.id)
        .order_by(BudgetReservation.created_at.desc())
        .limit(limit)
    ).all()
    return {
        "reservations": [
            {
                "id": r.id,
                "budget_id": r.budget_id,
                "request_id": r.request_id,
                "amount_cents": r.amount_cents,
                "status": r.status,
                "created_at": iso(r.created_at),
                "expires_at": iso(r.expires_at),
                "settled_at": iso(r.settled_at),
            }
            for r in rows
        ]
    }


@router.get("/usage")
def usage(
    ctx: AuthContext = Depends(require_permission("budget:read")),
    db: Session = Depends(get_db),
    days: int = Query(30, ge=1, le=365),
):
    since = datetime.now(UTC) - timedelta(days=days)
    total = db.scalar(
        select(func.coalesce(func.sum(UsageRecord.amount_cents), 0)).where(
            UsageRecord.org_id == ctx.org.id, UsageRecord.created_at >= since
        )
    )
    by_kind = db.execute(
        select(UsageRecord.kind, func.sum(UsageRecord.amount_cents), func.count())
        .where(UsageRecord.org_id == ctx.org.id, UsageRecord.created_at >= since)
        .group_by(UsageRecord.kind)
    ).all()
    return {
        "window_days": days,
        "total_cents": int(total or 0),
        "by_kind": [
            {"kind": kind, "amount_cents": int(amount or 0), "count": int(count)} for kind, amount, count in by_kind
        ],
    }
