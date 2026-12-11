"""Typed application errors.

Every error carries a stable ``code`` so API responses and SDKs can branch on
it without parsing prose.
"""

from __future__ import annotations

from typing import Any


class AgentTrustError(Exception):
    """Base class for all AgentTrust errors."""

    code = "AGENTTRUST_ERROR"
    status_code = 500

    def __init__(self, message: str, *, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.details = details or {}

    def to_dict(self) -> dict[str, Any]:
        return {"code": self.code, "message": self.message, "details": self.details}


class ValidationError(AgentTrustError):
    code = "VALIDATION_ERROR"
    status_code = 422


class AuthenticationError(AgentTrustError):
    """Caller could not be authenticated."""

    code = "AUTHENTICATION_FAILED"
    status_code = 401


class PermissionDenied(AgentTrustError):
    """Authenticated caller lacks permission for this operation."""

    code = "PERMISSION_DENIED"
    status_code = 403


class NotFound(AgentTrustError):
    code = "NOT_FOUND"
    status_code = 404


class Conflict(AgentTrustError):
    code = "CONFLICT"
    status_code = 409


class TenantViolation(AgentTrustError):
    """A request tried to touch a resource owned by another organization.

    This is deliberately reported as ``NOT_FOUND`` to the caller so that the
    existence of cross-tenant resources is not leaked, while still being
    distinguishable in audit logs.
    """

    code = "TENANT_VIOLATION"
    status_code = 404


class CredentialError(AgentTrustError):
    code = "CREDENTIAL_INVALID"
    status_code = 401


class CredentialExpired(CredentialError):
    code = "CREDENTIAL_EXPIRED"


class CredentialRevoked(CredentialError):
    code = "CREDENTIAL_REVOKED"


class PolicyError(AgentTrustError):
    code = "POLICY_ERROR"
    status_code = 400


class PolicyEvaluationError(AgentTrustError):
    """Policy could not be evaluated. Callers must fail closed."""

    code = "POLICY_EVALUATION_FAILED"
    status_code = 503


class BudgetExceeded(AgentTrustError):
    code = "BUDGET_EXCEEDED"
    status_code = 402


class ApprovalError(AgentTrustError):
    code = "APPROVAL_ERROR"
    status_code = 400


class ApprovalExpired(ApprovalError):
    code = "APPROVAL_EXPIRED"


class ApprovalConsumed(ApprovalError):
    code = "APPROVAL_ALREADY_CONSUMED"


class ApprovalMismatch(ApprovalError):
    code = "APPROVAL_REQUEST_MISMATCH"


class RateLimited(AgentTrustError):
    code = "RATE_LIMITED"
    status_code = 429


class GatewayUnavailable(AgentTrustError):
    code = "GATEWAY_UNAVAILABLE"
    status_code = 503
