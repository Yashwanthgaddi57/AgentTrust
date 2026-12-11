"""ServiceNow integration for approval workflows and incident management."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from agenttrust.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


class ServiceNowIntegration:
    """ServiceNow REST API integration."""

    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()
        self.webhook_url = self.settings.servicenow_webhook_url
        self.username = self.settings.servicenow_username
        self.password = self.settings.servicenow_password
        self.enabled = self.settings.servicenow_enabled
        self.timeout = 30.0

    def is_configured(self) -> bool:
        """Check if ServiceNow integration is properly configured."""
        return bool(
            self.enabled
            and self.webhook_url
            and self.username
            and self.password
        )

    def send_approval_request(
        self,
        approval_id: str,
        agent_name: str,
        tool_name: str,
        action: str,
        reason: str,
        parameters: dict[str, Any],
        risk_level: str = "MEDIUM",
        org_id: str = "",
    ) -> dict[str, Any]:
        """
        Send approval request to ServiceNow to create a Change Request.

        Args:
            approval_id: AgentTrust approval ID
            agent_name: Name of the agent requesting approval
            tool_name: Name of the tool to execute
            action: Action being requested
            reason: Reason for the action
            parameters: Redacted parameters for the action
            risk_level: Risk level (LOW, MEDIUM, HIGH, CRITICAL)
            org_id: Organization ID

        Returns:
            Response from ServiceNow including change_request ID

        Raises:
            Exception: If ServiceNow request fails
        """
        if not self.is_configured():
            logger.warning("ServiceNow integration not configured, skipping approval request")
            return {"success": False, "error": "ServiceNow not configured"}

        payload = {
            "approval_id": approval_id,
            "agent_name": agent_name,
            "tool_name": tool_name,
            "action": action,
            "reason": reason,
            "parameters": parameters,
            "risk_level": risk_level,
            "org_id": org_id,
        }

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(
                    self.webhook_url,
                    json=payload,
                    auth=(self.username, self.password),
                    headers={"Content-Type": "application/json"},
                )
                response.raise_for_status()
                result = response.json()
                logger.info(
                    "ServiceNow approval request sent",
                    extra={
                        "approval_id": approval_id,
                        "change_request": result.get("change_request"),
                    },
                )
                return result

        except httpx.HTTPError as exc:
            logger.error(
                "Failed to send approval request to ServiceNow",
                extra={"approval_id": approval_id, "error": str(exc)},
            )
            return {"success": False, "error": str(exc)}

    def send_incident(
        self,
        incident_id: str,
        incident_type: str,
        severity: str,
        description: str,
        agent_id: str | None = None,
        tool_name: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """
        Create a security incident in ServiceNow.

        Args:
            incident_id: AgentTrust incident ID
            incident_type: Type of security incident
            severity: Incident severity (CRITICAL, HIGH, MEDIUM, LOW)
            description: Human-readable description
            agent_id: ID of involved agent
            tool_name: Name of involved tool
            details: Additional incident details

        Returns:
            Response from ServiceNow including incident ID
        """
        if not self.is_configured():
            logger.warning("ServiceNow integration not configured, skipping incident")
            return {"success": False, "error": "ServiceNow not configured"}

        # ServiceNow incident endpoint (modify URL path as needed)
        incident_url = self.webhook_url.replace("/approval", "/incident")

        payload = {
            "incident_id": incident_id,
            "incident_type": incident_type,
            "severity": severity,
            "description": description,
            "agent_id": agent_id,
            "tool_name": tool_name,
            "details": details or {},
        }

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(
                    incident_url,
                    json=payload,
                    auth=(self.username, self.password),
                    headers={"Content-Type": "application/json"},
                )
                response.raise_for_status()
                result = response.json()
                logger.info(
                    "ServiceNow incident created",
                    extra={
                        "incident_id": incident_id,
                        "snow_incident": result.get("incident_number"),
                    },
                )
                return result

        except httpx.HTTPError as exc:
            logger.error(
                "Failed to create incident in ServiceNow",
                extra={"incident_id": incident_id, "error": str(exc)},
            )
            return {"success": False, "error": str(exc)}

    def sync_approval_status(self, approval_id: str) -> dict[str, Any]:
        """
        Query ServiceNow for approval status (polling mode).

        Args:
            approval_id: AgentTrust approval ID

        Returns:
            Approval status from ServiceNow
        """
        if not self.is_configured():
            return {"success": False, "error": "ServiceNow not configured"}

        # ServiceNow query endpoint
        query_url = self.webhook_url.replace("/approval", "/query")

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.get(
                    query_url,
                    params={"approval_id": approval_id},
                    auth=(self.username, self.password),
                )
                response.raise_for_status()
                return response.json()

        except httpx.HTTPError as exc:
            logger.error(
                "Failed to query ServiceNow approval status",
                extra={"approval_id": approval_id, "error": str(exc)},
            )
            return {"success": False, "error": str(exc)}


# Singleton instance
_servicenow: ServiceNowIntegration | None = None


def get_servicenow(settings: Settings | None = None) -> ServiceNowIntegration:
    """Get or create ServiceNow integration instance."""
    global _servicenow
    if _servicenow is None:
        _servicenow = ServiceNowIntegration(settings)
    return _servicenow


def send_approval_to_servicenow(
    approval_id: str,
    agent_name: str,
    tool_name: str,
    action: str,
    reason: str,
    parameters: dict[str, Any],
    risk_level: str = "MEDIUM",
    org_id: str = "",
) -> bool:
    """
    Helper function to send approval request to ServiceNow.

    Returns:
        True if successfully sent, False otherwise
    """
    snow = get_servicenow()
    if not snow.is_configured():
        logger.debug("ServiceNow not configured, skipping")
        return False

    result = snow.send_approval_request(
        approval_id=approval_id,
        agent_name=agent_name,
        tool_name=tool_name,
        action=action,
        reason=reason,
        parameters=parameters,
        risk_level=risk_level,
        org_id=org_id,
    )
    return result.get("success", False)


def send_incident_to_servicenow(
    incident_id: str,
    incident_type: str,
    severity: str,
    description: str,
    **kwargs: Any,
) -> bool:
    """
    Helper function to send security incident to ServiceNow.

    Returns:
        True if successfully sent, False otherwise
    """
    snow = get_servicenow()
    if not snow.is_configured():
        logger.debug("ServiceNow not configured, skipping")
        return False

    result = snow.send_incident(
        incident_id=incident_id,
        incident_type=incident_type,
        severity=severity,
        description=description,
        **kwargs,
    )
    return result.get("success", False)
