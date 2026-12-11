"""SDK error types."""

from __future__ import annotations

from typing import Any


class AgentTrustError(Exception):
    def __init__(self, message: str, *, code: str = "AGENTTRUST_ERROR", status_code: int | None = None, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.status_code = status_code
        self.details = details or {}


class AuthenticationError(AgentTrustError):
    pass


class PermissionDeniedError(AgentTrustError):
    pass


class NotFoundError(AgentTrustError):
    pass


class ConflictError(AgentTrustError):
    pass


class ValidationError(AgentTrustError):
    pass


class BudgetError(AgentTrustError):
    pass


class RateLimitedError(AgentTrustError):
    pass


class ApprovalError(AgentTrustError):
    """Approval token/request problem surfaced by the gateway."""

    pass


class GatewayUnavailableError(AgentTrustError):
    pass


_STATUS_MAP = {
    400: AgentTrustError,
    401: AuthenticationError,
    402: BudgetError,
    403: PermissionDeniedError,
    404: NotFoundError,
    409: ConflictError,
    422: ValidationError,
    429: RateLimitedError,
    500: GatewayUnavailableError,
    502: GatewayUnavailableError,
    503: GatewayUnavailableError,
    504: GatewayUnavailableError,
}


def error_from_response(status_code: int, payload: dict[str, Any]) -> AgentTrustError:
    cls = _STATUS_MAP.get(status_code, AgentTrustError)
    return cls(
        payload.get("message", f"AgentTrust returned HTTP {status_code}"),
        code=payload.get("code", "HTTP_ERROR"),
        status_code=status_code,
        details=payload.get("details") or {},
    )
