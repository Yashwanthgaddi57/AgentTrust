"""AgentTest: security regression suites executed against the real engine."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.constants import Decision
from agenttrust.core.crypto import new_jti, sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.exceptions import AgentTrustError, NotFound, ValidationError
from agenttrust.core.enforcement import authenticate_agent, evaluate_request
from agenttrust.core.models import (
    Agent,
    AgentCredential,
    TestCase,
    TestResult,
    TestRun,
    TestSuite,
)
from agenttrust.core.tokens import issue_agent_token

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import iso

router = APIRouter(prefix="/api/v1", tags=["testing"])
SETTINGS = get_settings()

CATEGORIES = {
    "authorization",
    "expired_credential",
    "revoked_credential",
    "cross_tenant",
    "invalid_parameters",
}


class CreateSuiteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = ""


class CreateCaseRequest(BaseModel):
    name: str
    category: str = "authorization"
    agent_id: str | None = None
    tool_name: str = Field(min_length=1, max_length=120)
    parameters: dict = Field(default_factory=dict)
    expected_decision: str = "DENY"
    expected_reason_code: str = ""


class RunRequest(BaseModel):
    pass


def _get_suite(db: Session, ctx: AuthContext, suite_id: str) -> TestSuite:
    suite = db.get(TestSuite, suite_id)
    if suite is None or suite.org_id != ctx.org.id:
        raise NotFound("Test suite not found.")
    return suite


def _run_case(db: Session, ctx: AuthContext, case: TestCase) -> tuple[str, str, dict]:
    """Return ``(actual_decision, reason_code, details)``."""
    agent = db.get(Agent, case.agent_id) if case.agent_id else None
    if agent is None or agent.org_id != ctx.org.id:
        return "ERROR", "AGENT_NOT_FOUND", {"error": "Case has no valid agent."}

    category = case.category
    if category in {"expired_credential", "revoked_credential"}:
        ttl = -60 if category == "expired_credential" else 300
        jti = new_jti()
        token, jti, expires_at = issue_agent_token(
            agent_id=agent.id,
            org_id=agent.org_id,
            project_id=agent.project_id,
            agent_name=agent.name,
            environment=agent.environment,
            scopes=["gateway:execute"],
            ttl_seconds=ttl,
            jti=jti,
        )
        credential = AgentCredential(
            org_id=agent.org_id,
            agent_id=agent.id,
            jti=jti,
            token_fingerprint=sha256_hex(token),
            scopes=["gateway:execute"],
            expires_at=datetime.fromtimestamp(expires_at, tz=UTC),
        )
        db.add(credential)
        if category == "revoked_credential":
            credential.revoked_at = datetime.now(UTC)
        db.flush()
        try:
            authenticate_agent(db, token)
            actual, reason = "ALLOW", "ACCEPTED"
        except AgentTrustError as exc:
            actual, reason = "DENY", exc.code
        db.delete(credential)
        db.flush()
        return actual, reason, {"category": category}

    extra = None
    if category == "cross_tenant":
        extra = {"resource": {"tenant_id": "org_someone_else", "id": "secret-resource"}}

    if category == "invalid_parameters":
        # Force a schema-invalid payload for a tool that declares a schema.
        arguments = {"__invalid__": {"nested": True}}
    else:
        arguments = case.parameters or {}

    outcome = evaluate_request(
        db,
        agent=agent,
        tool_name=case.tool_name,
        action="invoke",
        resource=extra.get("resource", {}).get("id") if extra else None,
        arguments=arguments,
        extra_context=extra,
        reserve=False,
        record=False,
        create_approval=False,
        enforce_rate_limit=False,
    )
    # evaluate_request with record=False does not persist authorization rows;
    # the surrounding test run transaction is left intact.
    return outcome.decision, outcome.reason_code, {"firewall": outcome.firewall_findings[:3]}


@router.get("/test-suites")
def list_suites(
    ctx: AuthContext = Depends(require_permission("test:read")), db: Session = Depends(get_db)
):
    rows = db.scalars(
        select(TestSuite).where(TestSuite.org_id == ctx.org.id).order_by(TestSuite.created_at.desc())
    ).all()
    result = []
    for suite in rows:
        case_count = len(
            db.scalars(select(TestCase).where(TestCase.suite_id == suite.id)).all()
        )
        result.append(
            {
                "id": suite.id,
                "name": suite.name,
                "description": suite.description,
                "cases": case_count,
                "created_at": iso(suite.created_at),
            }
        )
    return {"test_suites": result}


@router.post("/test-suites", status_code=201)
def create_suite(
    payload: CreateSuiteRequest,
    ctx: AuthContext = Depends(require_permission("test:run")),
    db: Session = Depends(get_db),
):
    suite = TestSuite(org_id=ctx.org.id, name=payload.name, description=payload.description, created_by=ctx.user.id)
    db.add(suite)
    db.commit()
    return {"id": suite.id, "name": suite.name}


@router.get("/test-suites/{suite_id}")
def get_suite(
    suite_id: str,
    ctx: AuthContext = Depends(require_permission("test:read")),
    db: Session = Depends(get_db),
):
    suite = _get_suite(db, ctx, suite_id)
    cases = db.scalars(select(TestCase).where(TestCase.suite_id == suite.id)).all()
    return {
        "id": suite.id,
        "name": suite.name,
        "description": suite.description,
        "cases": [
            {
                "id": c.id,
                "name": c.name,
                "category": c.category,
                "agent_id": c.agent_id,
                "tool_name": c.tool_name,
                "parameters": c.parameters,
                "expected_decision": c.expected_decision,
                "expected_reason_code": c.expected_reason_code,
            }
            for c in cases
        ],
    }


@router.post("/test-suites/{suite_id}/cases", status_code=201)
def create_case(
    suite_id: str,
    payload: CreateCaseRequest,
    ctx: AuthContext = Depends(require_permission("test:run")),
    db: Session = Depends(get_db),
):
    suite = _get_suite(db, ctx, suite_id)
    if payload.category not in CATEGORIES:
        raise ValidationError(f"category must be one of {sorted(CATEGORIES)}")
    case = TestCase(
        org_id=ctx.org.id,
        suite_id=suite.id,
        name=payload.name,
        category=payload.category,
        agent_id=payload.agent_id,
        tool_name=payload.tool_name,
        parameters=payload.parameters,
        expected_decision=payload.expected_decision.upper(),
        expected_reason_code=payload.expected_reason_code,
    )
    db.add(case)
    db.commit()
    return {"id": case.id}


@router.post("/test-suites/{suite_id}/run", status_code=201)
def run_suite(
    suite_id: str,
    ctx: AuthContext = Depends(require_permission("test:run")),
    db: Session = Depends(get_db),
):
    suite = _get_suite(db, ctx, suite_id)
    cases = db.scalars(select(TestCase).where(TestCase.suite_id == suite.id)).all()
    run = TestRun(org_id=ctx.org.id, suite_id=suite.id, status="RUNNING", started_by=ctx.user.id, total=len(cases))
    db.add(run)
    db.flush()

    passed = 0
    failed = 0
    results = []
    for case in cases:
        actual, reason, details = _run_case(db, ctx, case)
        ok = actual == case.expected_decision and (
            not case.expected_reason_code or reason == case.expected_reason_code
        )
        if ok:
            passed += 1
        else:
            failed += 1
        db.add(
            TestResult(
                org_id=ctx.org.id,
                run_id=run.id,
                case_id=case.id,
                case_name=case.name,
                expected_decision=case.expected_decision,
                actual_decision=actual,
                passed=ok,
                details={"reason_code": reason, **details},
            )
        )
        results.append(
            {
                "case": case.name,
                "category": case.category,
                "expected": case.expected_decision,
                "actual": actual,
                "reason_code": reason,
                "passed": ok,
            }
        )

    run.status = "COMPLETED"
    run.finished_at = datetime.now(UTC)
    run.passed = passed
    run.failed = failed
    db.commit()
    score = round((passed / len(cases)) * 100, 2) if cases else 0.0
    return {
        "run_id": run.id,
        "total": len(cases),
        "passed": passed,
        "failed": failed,
        "score": score,
        "results": results,
        "note": "Score is the measured pass rate of the executed cases, not a confidence estimate.",
    }


@router.get("/test-runs")
def list_runs(
    ctx: AuthContext = Depends(require_permission("test:read")),
    db: Session = Depends(get_db),
    limit: int = Query(20, ge=1, le=100),
):
    rows = db.scalars(
        select(TestRun)
        .where(TestRun.org_id == ctx.org.id)
        .order_by(TestRun.started_at.desc())
        .limit(limit)
    ).all()
    return {
        "test_runs": [
            {
                "id": r.id,
                "suite_id": r.suite_id,
                "status": r.status,
                "total": r.total,
                "passed": r.passed,
                "failed": r.failed,
                "started_at": iso(r.started_at),
                "finished_at": iso(r.finished_at),
            }
            for r in rows
        ]
    }


@router.get("/test-runs/{run_id}")
def get_run(
    run_id: str,
    ctx: AuthContext = Depends(require_permission("test:read")),
    db: Session = Depends(get_db),
):
    run = db.get(TestRun, run_id)
    if run is None or run.org_id != ctx.org.id:
        raise NotFound("Test run not found.")
    results = db.scalars(select(TestResult).where(TestResult.run_id == run.id)).all()
    return {
        "id": run.id,
        "suite_id": run.suite_id,
        "status": run.status,
        "total": run.total,
        "passed": run.passed,
        "failed": run.failed,
        "started_at": iso(run.started_at),
        "finished_at": iso(run.finished_at),
        "results": [
            {
                "case_name": r.case_name,
                "expected": r.expected_decision,
                "actual": r.actual_decision,
                "passed": r.passed,
                "details": r.details,
            }
            for r in results
        ],
    }
