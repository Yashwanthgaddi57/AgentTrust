"""AgentTrust control plane (FastAPI)."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from agenttrust.core.config import get_settings
from agenttrust.core.db import get_session_factory
from agenttrust.core.exceptions import AgentTrustError
from agenttrust.core.logging_utils import configure_logging
from agenttrust.core.redis_client import redis_available

from agenttrust_control_plane import __version__
from agenttrust_control_plane.routers import (
    admin,
    agents,
    analytics,
    approvals,
    audit,
    auth,
    billing,
    budgets,
    demo,
    gateway_admin,
    incidents,
    notifications,
    orgs,
    playground,
    policies,
    testing,
    tools,
)

logger = logging.getLogger("agenttrust.control_plane")
SETTINGS = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    configure_logging()
    SETTINGS.validate_for_startup()
    logger.info("control_plane_started")
    yield
    logger.info("control_plane_stopped")


app = FastAPI(
    title="AgentTrust Control Plane",
    version=__version__,
    description=(
        "Identity, policy, approval, audit and analytics APIs for AgentTrust. "
        "Authorization decisions are enforced by the separate gateway service."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[SETTINGS.frontend_url],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["authorization", "content-type", "x-organization-id", "x-correlation-id"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["x-content-type-options"] = "nosniff"
    response.headers["x-frame-options"] = "DENY"
    response.headers["referrer-policy"] = "no-referrer"
    response.headers["permissions-policy"] = "geolocation=(), microphone=(), camera=()"
    return response


@app.exception_handler(AgentTrustError)
async def agenttrust_error_handler(request: Request, exc: AgentTrustError):
    return JSONResponse(status_code=exc.status_code, content=exc.to_dict())


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={
            "code": "VALIDATION_ERROR",
            "message": "Request validation failed.",
            "details": {"errors": exc.errors()[:20]},
        },
    )


@app.exception_handler(Exception)
async def unhandled_error_handler(request: Request, exc: Exception):
    logger.exception("unhandled_control_plane_error")
    return JSONResponse(
        status_code=500,
        content={"code": "INTERNAL_ERROR", "message": "An unexpected error occurred."},
    )


@app.get("/health")
def health():
    return {"status": "ok", "service": "agenttrust-control-plane", "version": __version__}


@app.get("/ready")
def ready():
    db_status = "ok"
    try:
        session = get_session_factory()()
        try:
            session.execute(text("SELECT 1"))
        finally:
            session.close()
    except Exception:
        db_status = "unavailable"
    redis_status = "ok" if redis_available() else "unavailable"
    ok = db_status == "ok"
    return JSONResponse(
        status_code=200 if ok else 503,
        content={
            "status": "ready" if ok else "degraded",
            "database": db_status,
            "redis": redis_status,
            "demo_mode": SETTINGS.demo_mode,
        },
    )


for module in (
    auth,
    orgs,
    agents,
    tools,
    policies,
    approvals,
    budgets,
    audit,
    analytics,
    incidents,
    testing,
    notifications,
    billing,
    admin,
    playground,
    gateway_admin,
    demo,
):
    app.include_router(module.router)
