"""Organizations, membership, invitations and projects."""

from __future__ import annotations

import re
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from agenttrust.core.config import get_settings
from agenttrust.core.constants import PLAN_DEFINITIONS, ROLE_PERMISSIONS
from agenttrust.core.crypto import new_id, sha256_hex
from agenttrust.core.db import get_db
from agenttrust.core.mailer import send_email
from agenttrust.core.exceptions import Conflict, NotFound, PermissionDenied, ValidationError
from agenttrust.core.models import (
    Environment,
    Invitation,
    Organization,
    OrganizationMember,
    Project,
    Subscription,
    SubscriptionPlan,
    User,
)

from agenttrust_control_plane.deps import AuthContext, get_context, get_current_user, require_permission
from agenttrust_control_plane.presenters import iso, member_dict, org_dict, project_dict

router = APIRouter(prefix="/api/v1", tags=["organizations"])
SETTINGS = get_settings()

VALID_ROLES = set(ROLE_PERMISSIONS.keys())


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug[:60] or "workspace"


class CreateOrgRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class UpdateOrgRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)


class InviteRequest(BaseModel):
    email: EmailStr
    role: str = "VIEWER"


class UpdateMemberRequest(BaseModel):
    role: str


class AcceptInvitationRequest(BaseModel):
    token: str


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=1000)


class UpdateProjectRequest(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=1000)


# ---------------------------------------------------------------------------
# Organizations
# ---------------------------------------------------------------------------


@router.get("/organizations")
def list_organizations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.execute(
        select(OrganizationMember, Organization)
        .join(Organization, Organization.id == OrganizationMember.org_id)
        .where(OrganizationMember.user_id == user.id, OrganizationMember.status == "ACTIVE")
        .order_by(OrganizationMember.created_at.asc())
    ).all()
    return {"organizations": [org_dict(org, role=member.role) for member, org in rows]}


@router.post("/organizations", status_code=201)
def create_organization(
    payload: CreateOrgRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    base_slug = _slugify(payload.name)
    slug = base_slug
    while db.scalar(select(Organization).where(Organization.slug == slug)):
        slug = f"{base_slug}-{secrets.token_hex(2)}"

    org = Organization(name=payload.name.strip(), slug=slug, owner_id=user.id)
    db.add(org)
    db.flush()
    db.add(OrganizationMember(org_id=org.id, user_id=user.id, role="OWNER", status="ACTIVE"))
    project = Project(
        org_id=org.id,
        name="Default Project",
        slug="default",
        description="Created with the organization.",
        created_by=user.id,
    )
    db.add(project)
    db.flush()
    for env_name in ("development", "staging", "production"):
        db.add(
            Environment(
                org_id=org.id,
                project_id=project.id,
                name=env_name,
                risk_classification="HIGH" if env_name == "production" else "MEDIUM",
            )
        )

    plan = db.scalar(select(SubscriptionPlan).where(SubscriptionPlan.slug == "developer"))
    if plan is None:
        plan = SubscriptionPlan(
            slug="developer",
            name="Developer",
            price_monthly_cents=0,
            features=PLAN_DEFINITIONS[0]["features"],
            limits=PLAN_DEFINITIONS[0]["limits"],
        )
        db.add(plan)
        db.flush()
    db.add(Subscription(org_id=org.id, plan_id=plan.id, status="ACTIVE"))
    db.commit()
    return {"organization": org_dict(org, role="OWNER"), "default_project": project_dict(project)}


# ``/organizations/current`` must be registered before ``/organizations/{org_id}``,
# otherwise FastAPI matches "current" as an organization id and returns 404.
@router.patch("/organizations/current")
def update_current_organization(
    payload: UpdateOrgRequest,
    ctx: AuthContext = Depends(require_permission("org:manage")),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        ctx.org.name = payload.name.strip()
    db.commit()
    return org_dict(ctx.org, role=ctx.member.role)


@router.get("/organizations/current")
def current_organization(ctx: AuthContext = Depends(get_context)):
    return org_dict(ctx.org, role=ctx.member.role)


@router.get("/organizations/{org_id}")
def get_organization(org_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    member = db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.org_id == org_id,
            OrganizationMember.user_id == user.id,
            OrganizationMember.status == "ACTIVE",
        )
    )
    org = db.get(Organization, org_id)
    if member is None or org is None:
        raise NotFound("Organization not found.")
    return org_dict(org, role=member.role)


# ---------------------------------------------------------------------------
# Members & invitations
# ---------------------------------------------------------------------------


@router.get("/members")
def list_members(ctx: AuthContext = Depends(require_permission("member:read")), db: Session = Depends(get_db)):
    rows = db.execute(
        select(OrganizationMember, User)
        .join(User, User.id == OrganizationMember.user_id)
        .where(OrganizationMember.org_id == ctx.org.id)
        .order_by(OrganizationMember.created_at.asc())
    ).all()
    return {"members": [member_dict(member, user) for member, user in rows]}


@router.post("/members/invite", status_code=201)
def invite_member(
    payload: InviteRequest,
    ctx: AuthContext = Depends(require_permission("member:manage")),
    db: Session = Depends(get_db),
):
    role = payload.role.upper()
    if role not in VALID_ROLES:
        raise ValidationError(f"Role must be one of: {', '.join(sorted(VALID_ROLES))}")
    if role == "OWNER" and ctx.member.role != "OWNER":
        raise PermissionDenied("Only an owner can assign the OWNER role.")
    email = payload.email.lower().strip()
    existing_user = db.scalar(select(User).where(User.email == email))
    if existing_user is not None:
        member = db.scalar(
            select(OrganizationMember).where(
                OrganizationMember.org_id == ctx.org.id,
                OrganizationMember.user_id == existing_user.id,
            )
        )
        if member is not None:
            raise Conflict("This person is already a member of the organization.")

    token = secrets.token_urlsafe(32)
    invitation = Invitation(
        org_id=ctx.org.id,
        email=email,
        role=role,
        token_hash=sha256_hex(token),
        invited_by=ctx.user.id,
        expires_at=datetime.now(UTC) + timedelta(days=7),
    )
    db.add(invitation)
    db.commit()

    accept_url = f"{SETTINGS.frontend_url}/accept-invitation?token={token}"
    delivery = send_email(
        email,
        f"{ctx.user.full_name or ctx.user.email} invited you to {ctx.org.name} on AgentTrust",
        (
            f"You have been invited to join the workspace '{ctx.org.name}' "
            f"on AgentTrust with the {role} role.\n\n"
            f"Accept the invitation here:\n{accept_url}\n\n"
            "This link expires in 7 days. If you were not expecting it, ignore this message."
        ),
    )
    response = {
        "invitation": {
            "id": invitation.id,
            "email": invitation.email,
            "role": invitation.role,
            "status": invitation.status,
            "expires_at": iso(invitation.expires_at),
        }
    }
    if delivery.is_console:
        # No transport configured: return the token so a self-hosted admin can
        # deliver it out of band. Never returned when real mail is configured.
        response["invite_token"] = token
    return response


@router.get("/invitations")
def list_invitations(
    ctx: AuthContext = Depends(require_permission("member:manage")), db: Session = Depends(get_db)
):
    rows = db.scalars(
        select(Invitation).where(Invitation.org_id == ctx.org.id).order_by(Invitation.created_at.desc())
    ).all()
    return {
        "invitations": [
            {
                "id": i.id,
                "email": i.email,
                "role": i.role,
                "status": i.status,
                "expires_at": iso(i.expires_at),
                "accepted_at": iso(i.accepted_at),
            }
            for i in rows
        ]
    }


@router.post("/invitations/accept")
def accept_invitation(
    payload: AcceptInvitationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    token_hash = sha256_hex(payload.token)
    invitation = db.scalar(select(Invitation).where(Invitation.token_hash == token_hash))
    if invitation is None:
        raise ValidationError("Invalid or already-used invitation token.")
    if invitation.status != "PENDING":
        raise Conflict("This invitation has already been used.")
    if invitation.expires_at.replace(tzinfo=invitation.expires_at.tzinfo or UTC) < datetime.now(UTC):
        raise ValidationError("This invitation has expired.")
    if invitation.email != user.email.lower():
        raise PermissionDenied("This invitation was issued to a different email address.")
    if db.scalar(
        select(OrganizationMember).where(
            OrganizationMember.org_id == invitation.org_id, OrganizationMember.user_id == user.id
        )
    ):
        invitation.status = "ACCEPTED"
        invitation.accepted_at = datetime.now(UTC)
        db.commit()
        return {"ok": True, "org_id": invitation.org_id}
    db.add(
        OrganizationMember(
            org_id=invitation.org_id, user_id=user.id, role=invitation.role, status="ACTIVE"
        )
    )
    invitation.status = "ACCEPTED"
    invitation.accepted_at = datetime.now(UTC)
    db.commit()
    return {"ok": True, "org_id": invitation.org_id}


@router.patch("/members/{member_id}")
def update_member(
    member_id: str,
    payload: UpdateMemberRequest,
    ctx: AuthContext = Depends(require_permission("member:manage")),
    db: Session = Depends(get_db),
):
    role = payload.role.upper()
    if role not in VALID_ROLES:
        raise ValidationError(f"Role must be one of: {', '.join(sorted(VALID_ROLES))}")
    member = db.get(OrganizationMember, member_id)
    if member is None or member.org_id != ctx.org.id:
        raise NotFound("Member not found.")
    if member.role == "OWNER" and ctx.member.role != "OWNER":
        raise PermissionDenied("Only an owner can change another owner's role.")
    if role == "OWNER" and ctx.member.role != "OWNER":
        raise PermissionDenied("Only an owner can assign the OWNER role.")
    member.role = role
    db.commit()
    return {"ok": True}


@router.delete("/members/{member_id}")
def remove_member(
    member_id: str,
    ctx: AuthContext = Depends(require_permission("member:manage")),
    db: Session = Depends(get_db),
):
    member = db.get(OrganizationMember, member_id)
    if member is None or member.org_id != ctx.org.id:
        raise NotFound("Member not found.")
    if member.user_id == ctx.org.owner_id:
        raise PermissionDenied("The organization owner cannot be removed.")
    if member.user_id == ctx.user.id:
        raise ValidationError("You cannot remove yourself. Transfer ownership instead.")
    db.delete(member)
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Projects
# ---------------------------------------------------------------------------


@router.get("/projects")
def list_projects(ctx: AuthContext = Depends(require_permission("project:read")), db: Session = Depends(get_db)):
    rows = db.scalars(
        select(Project).where(Project.org_id == ctx.org.id).order_by(Project.created_at.asc())
    ).all()
    return {"projects": [project_dict(p) for p in rows]}


@router.post("/projects", status_code=201)
def create_project(
    payload: CreateProjectRequest,
    ctx: AuthContext = Depends(require_permission("project:manage")),
    db: Session = Depends(get_db),
):
    base_slug = _slugify(payload.name)
    slug = base_slug
    while db.scalar(select(Project).where(Project.org_id == ctx.org.id, Project.slug == slug)):
        slug = f"{base_slug}-{secrets.token_hex(2)}"
    project = Project(
        org_id=ctx.org.id,
        name=payload.name.strip(),
        slug=slug,
        description=payload.description,
        created_by=ctx.user.id,
    )
    db.add(project)
    db.flush()
    for env_name in ("development", "staging", "production"):
        db.add(
            Environment(
                org_id=ctx.org.id,
                project_id=project.id,
                name=env_name,
                risk_classification="HIGH" if env_name == "production" else "MEDIUM",
            )
        )
    db.commit()
    return project_dict(project)


@router.get("/projects/{project_id}")
def get_project(
    project_id: str,
    ctx: AuthContext = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)
    if project is None or project.org_id != ctx.org.id:
        raise NotFound("Project not found.")
    return project_dict(project)


@router.patch("/projects/{project_id}")
def update_project(
    project_id: str,
    payload: UpdateProjectRequest,
    ctx: AuthContext = Depends(require_permission("project:manage")),
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)
    if project is None or project.org_id != ctx.org.id:
        raise NotFound("Project not found.")
    if payload.name is not None:
        project.name = payload.name.strip()
    if payload.description is not None:
        project.description = payload.description
    db.commit()
    return project_dict(project)


@router.delete("/projects/{project_id}")
def delete_project(
    project_id: str,
    ctx: AuthContext = Depends(require_permission("project:manage")),
    db: Session = Depends(get_db),
):
    project = db.get(Project, project_id)
    if project is None or project.org_id != ctx.org.id:
        raise NotFound("Project not found.")
    remaining = db.scalars(select(Project).where(Project.org_id == ctx.org.id)).all()
    if len(remaining) <= 1:
        raise ValidationError("An organization must keep at least one project.")
    db.delete(project)
    db.commit()
    return {"ok": True}
