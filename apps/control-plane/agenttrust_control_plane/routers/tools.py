"""Tool registry."""

from __future__ import annotations

import re
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from agenttrust.core.crypto import encrypt_secret, mask_secret
from agenttrust.core.db import get_db
from agenttrust.core.enforcement import circuit_is_open
from agenttrust.core.exceptions import Conflict, NotFound, ValidationError
from agenttrust.core.executor import MOCK_HANDLERS, validate_arguments
from agenttrust.core.models import (
    AgentToolAssignment,
    AuthorizationRequest,
    Project,
    Tool,
    ToolCredential,
    ToolVersion,
)

from agenttrust_control_plane.deps import AuthContext, require_permission
from agenttrust_control_plane.presenters import iso, tool_dict

router = APIRouter(prefix="/api/v1/tools", tags=["tools"])

VALID_TYPES = {"MOCK", "HTTP", "MCP", "PYTHON"}
VALID_RISK = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
NAME_RE = re.compile(r"^[a-z][a-z0-9_]{1,63}$")


class CreateToolRequest(BaseModel):
    name: str
    description: str = ""
    project_id: str
    tool_type: str = "MOCK"
    action: str = "invoke"
    handler: str = ""
    endpoint: str = ""
    input_schema: dict = Field(default_factory=dict)
    output_schema: dict = Field(default_factory=dict)
    required_scopes: list[str] = Field(default_factory=list)
    risk_classification: str = "MEDIUM"
    data_classification: str = "internal"
    allowed_destinations: list[str] = Field(default_factory=list)
    timeout_ms: int = Field(default=5000, ge=100, le=60000)
    rate_limit_per_minute: int = Field(default=120, ge=1, le=100000)


class UpdateToolRequest(BaseModel):
    description: str | None = None
    input_schema: dict | None = None
    output_schema: dict | None = None
    required_scopes: list[str] | None = None
    risk_classification: str | None = None
    data_classification: str | None = None
    allowed_destinations: list[str] | None = None
    timeout_ms: int | None = Field(default=None, ge=100, le=60000)
    rate_limit_per_minute: int | None = Field(default=None, ge=1, le=100000)
    status: str | None = None


class ToolCredentialRequest(BaseModel):
    name: str = "default"
    credential_type: str = "bearer"
    value: str = Field(min_length=1, max_length=8000)


class NewVersionRequest(BaseModel):
    version: str = Field(min_length=1, max_length=32)
    changelog: str = ""


def _validate_schema(schema: dict, label: str) -> None:
    if not isinstance(schema, dict):
        raise ValidationError(f"{label} must be a JSON object")
    if schema and schema.get("type") not in (None, "object"):
        raise ValidationError(f"{label} must be an object schema (type: object)")
    if schema and "properties" in schema and not isinstance(schema["properties"], dict):
        raise ValidationError(f"{label}.properties must be an object")


def _get_tool(db: Session, ctx: AuthContext, tool_id: str) -> Tool:
    tool = db.get(Tool, tool_id)
    if tool is None or tool.org_id != ctx.org.id:
        raise NotFound("Tool not found.")
    return tool


@router.get("")
def list_tools(
    ctx: AuthContext = Depends(require_permission("tool:read")),
    db: Session = Depends(get_db),
    q: str | None = None,
    project_id: str | None = None,
    status: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
):
    stmt = select(Tool).where(Tool.org_id == ctx.org.id)
    if q:
        stmt = stmt.where(Tool.name.ilike(f"%{q}%"))
    if project_id:
        stmt = stmt.where(Tool.project_id == project_id)
    if status:
        stmt = stmt.where(Tool.status == status.upper())
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Tool.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return {"tools": [tool_dict(t) for t in rows], "page": page, "page_size": page_size, "total": total}


@router.post("", status_code=201)
def create_tool(
    payload: CreateToolRequest,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    project = db.get(Project, payload.project_id)
    if project is None or project.org_id != ctx.org.id:
        raise NotFound("Project not found.")
    if not NAME_RE.match(payload.name):
        raise ValidationError("Tool name must be lowercase snake_case, 2-64 characters.")
    if payload.tool_type.upper() not in VALID_TYPES:
        raise ValidationError(f"tool_type must be one of {sorted(VALID_TYPES)}")
    tool_type = payload.tool_type.upper()
    if tool_type == "MOCK" and (payload.handler or payload.name) not in MOCK_HANDLERS:
        raise ValidationError(
            f"No mock handler registered for '{(payload.handler or payload.name)}'. Available: {sorted(MOCK_HANDLERS)}"
        )
    if tool_type == "HTTP":
        if not payload.endpoint.startswith(("http://", "https://")):
            raise ValidationError("HTTP tools require an http(s) endpoint.")
        if not payload.allowed_destinations:
            raise ValidationError("HTTP tools require at least one allowed destination.")
    if payload.risk_classification.upper() not in VALID_RISK:
        raise ValidationError(f"risk_classification must be one of {sorted(VALID_RISK)}")
    _validate_schema(payload.input_schema, "input_schema")
    _validate_schema(payload.output_schema, "output_schema")

    if db.scalar(
        select(Tool).where(
            Tool.org_id == ctx.org.id,
            Tool.project_id == payload.project_id,
            Tool.name == payload.name,
        )
    ):
        raise Conflict("A tool with this name already exists in the project.")

    tool = Tool(
        org_id=ctx.org.id,
        project_id=payload.project_id,
        name=payload.name,
        description=payload.description,
        tool_type=tool_type,
        action=payload.action,
        handler=payload.handler or (payload.name if tool_type == "MOCK" else ""),
        endpoint=payload.endpoint,
        input_schema=payload.input_schema,
        output_schema=payload.output_schema,
        required_scopes=payload.required_scopes,
        risk_classification=payload.risk_classification.upper(),
        data_classification=payload.data_classification,
        allowed_destinations=payload.allowed_destinations,
        timeout_ms=payload.timeout_ms,
        rate_limit_per_minute=payload.rate_limit_per_minute,
        created_by=ctx.user.id,
    )
    db.add(tool)
    db.flush()
    db.add(
        ToolVersion(
            org_id=ctx.org.id,
            tool_id=tool.id,
            version=tool.version,
            input_schema=tool.input_schema,
            output_schema=tool.output_schema,
            created_by=ctx.user.id,
        )
    )
    db.commit()
    return tool_dict(tool)


@router.get("/{tool_id}")
def get_tool(
    tool_id: str,
    ctx: AuthContext = Depends(require_permission("tool:read")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    data = tool_dict(tool)
    data["circuit_open"] = circuit_is_open(tool)
    credential = db.scalar(
        select(ToolCredential).where(
            ToolCredential.tool_id == tool.id, ToolCredential.revoked_at.is_(None)
        )
    )
    if credential is not None:
        data["credential"] = {
            "id": credential.id,
            "name": credential.name,
            "type": credential.credential_type,
            "value": mask_secret(credential.encrypted_value),
        }
    return data


@router.patch("/{tool_id}")
def update_tool(
    tool_id: str,
    payload: UpdateToolRequest,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    if payload.input_schema is not None:
        _validate_schema(payload.input_schema, "input_schema")
        tool.input_schema = payload.input_schema
    if payload.output_schema is not None:
        _validate_schema(payload.output_schema, "output_schema")
        tool.output_schema = payload.output_schema
    if payload.description is not None:
        tool.description = payload.description
    if payload.required_scopes is not None:
        tool.required_scopes = payload.required_scopes
    if payload.risk_classification is not None:
        if payload.risk_classification.upper() not in VALID_RISK:
            raise ValidationError(f"risk_classification must be one of {sorted(VALID_RISK)}")
        tool.risk_classification = payload.risk_classification.upper()
    if payload.data_classification is not None:
        tool.data_classification = payload.data_classification
    if payload.allowed_destinations is not None:
        tool.allowed_destinations = payload.allowed_destinations
    if payload.timeout_ms is not None:
        tool.timeout_ms = payload.timeout_ms
    if payload.rate_limit_per_minute is not None:
        tool.rate_limit_per_minute = payload.rate_limit_per_minute
    if payload.status is not None:
        if payload.status.upper() not in {"ACTIVE", "DISABLED"}:
            raise ValidationError("status must be ACTIVE or DISABLED")
        tool.status = payload.status.upper()
    db.commit()
    return tool_dict(tool)


@router.delete("/{tool_id}")
def disable_tool(
    tool_id: str,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    tool.status = "DISABLED"
    db.commit()
    return {"ok": True}


@router.post("/{tool_id}/test")
async def test_tool(
    tool_id: str,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    if tool.tool_type == "MOCK":
        if (tool.handler or tool.name) not in MOCK_HANDLERS:
            return {"ok": False, "detail": "No mock handler is registered for this tool."}
        return {"ok": True, "detail": "Mock handler is registered and ready.", "simulated": True}
    if tool.tool_type == "HTTP":
        from agenttrust.core.executor import assert_destination_allowed

        try:
            await assert_destination_allowed(
                tool.endpoint, tool.allowed_destinations or [], allow_private=False
            )
        except Exception as exc:
            return {"ok": False, "detail": f"Connectivity check failed: {exc}"}
        return {"ok": True, "detail": "Endpoint passes destination and SSRF checks."}
    return {"ok": False, "detail": f"Connectivity testing is not implemented for {tool.tool_type}."}


@router.post("/{tool_id}/credentials")
def set_tool_credential(
    tool_id: str,
    payload: ToolCredentialRequest,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    existing = db.scalars(
        select(ToolCredential).where(
            ToolCredential.tool_id == tool.id, ToolCredential.revoked_at.is_(None)
        )
    ).all()
    for credential in existing:
        credential.revoked_at = datetime.now(UTC)
    new_credential = ToolCredential(
        org_id=ctx.org.id,
        tool_id=tool.id,
        name=payload.name,
        credential_type=payload.credential_type,
        encrypted_value=encrypt_secret(payload.value),
    )
    db.add(new_credential)
    db.commit()
    return {
        "id": new_credential.id,
        "name": new_credential.name,
        "type": new_credential.credential_type,
        "value": mask_secret(payload.value),
        "note": "Downstream credentials are encrypted at rest and never returned to agents.",
    }


@router.post("/{tool_id}/versions", status_code=201)
def create_tool_version(
    tool_id: str,
    payload: NewVersionRequest,
    ctx: AuthContext = Depends(require_permission("tool:manage")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    if db.scalar(select(ToolVersion).where(ToolVersion.tool_id == tool.id, ToolVersion.version == payload.version)):
        raise Conflict("This tool version already exists.")
    version = ToolVersion(
        org_id=ctx.org.id,
        tool_id=tool.id,
        version=payload.version,
        input_schema=tool.input_schema,
        output_schema=tool.output_schema,
        created_by=ctx.user.id,
    )
    db.add(version)
    tool.version = payload.version
    db.commit()
    return {"id": version.id, "version": version.version, "changelog": payload.changelog}


@router.get("/{tool_id}/usage")
def tool_usage(
    tool_id: str,
    ctx: AuthContext = Depends(require_permission("tool:read")),
    db: Session = Depends(get_db),
):
    tool = _get_tool(db, ctx, tool_id)
    total = db.scalar(
        select(func.count()).select_from(AuthorizationRequest).where(
            AuthorizationRequest.org_id == ctx.org.id, AuthorizationRequest.tool_id == tool.id
        )
    ) or 0
    agents = db.scalar(
        select(func.count(func.distinct(AgentToolAssignment.agent_id))).where(
            AgentToolAssignment.tool_id == tool.id, AgentToolAssignment.org_id == ctx.org.id
        )
    ) or 0
    return {"tool_id": tool.id, "requests": total, "assigned_agents": agents}
