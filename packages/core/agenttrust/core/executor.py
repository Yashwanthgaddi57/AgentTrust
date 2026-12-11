"""The only place downstream side effects happen.

The gateway calls into this module *after* an ALLOW decision. Agents never
receive downstream credentials and never choose an arbitrary URL.

Two executor families ship in this release:

* ``MOCK`` — deterministic synthetic tools used by the demo, the playground and
  the test suite. They are clearly labelled ``simulated``.
* ``HTTP`` — an outbound proxy restricted to a tool's pre-registered
  ``allowed_destinations``. It does not follow redirects and refuses to connect
  to private, loopback, link-local or metadata addresses (SSRF defence).

Arbitrary agent-supplied URLs and agent-generated shell commands are never
executed.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import socket
import uuid
from dataclasses import dataclass
from typing import Any, Callable
from urllib.parse import urlparse

import httpx

from agenttrust.core.exceptions import PermissionDenied, ValidationError

logger = logging.getLogger(__name__)

MAX_RESPONSE_BYTES = 1_000_000


@dataclass
class ToolExecutionResult:
    status: str
    simulated: bool
    result: Any
    duration_ms: int = 0
    error_code: str = ""
    metadata: dict[str, Any] | None = None


# ---------------------------------------------------------------------------
# Synthetic demo tools
# ---------------------------------------------------------------------------

_PRODUCTS = [
    {"sku": "AT-100", "name": "Edge Sensor", "price_cents": 12900},
    {"sku": "AT-200", "name": "Gateway Appliance", "price_cents": 49900},
    {"sku": "AT-300", "name": "Telemetry Pack", "price_cents": 3900},
]

_CUSTOMERS = [
    {"customer_id": "cus_synthetic_001", "name": "Avery Synthetic", "plan": "pro", "region": "eu"},
    {"customer_id": "cus_synthetic_002", "name": "Blake Synthetic", "plan": "team", "region": "us"},
    {"customer_id": "cus_synthetic_003", "name": "Casey Synthetic", "plan": "free", "region": "ap"},
]


def _mock_read_catalogue(params: dict, context: dict) -> dict:
    return {"simulated": True, "products": _PRODUCTS, "count": len(_PRODUCTS)}


def _mock_generate_report(params: dict, context: dict) -> dict:
    rows = int(params.get("rows", 10) or 10)
    rows = max(1, min(rows, 100))
    return {
        "simulated": True,
        "report_id": f"rpt_{uuid.uuid4().hex[:12]}",
        "rows": rows,
        "format": params.get("format", "pdf"),
        "note": "Synthetic report generated inside the gateway. No real data was read.",
    }


def _mock_create_purchase_order(params: dict, context: dict) -> dict:
    amount = params.get("amount", 0)
    return {
        "simulated": True,
        "order_id": f"po_{uuid.uuid4().hex[:12]}",
        "status": "SIMULATED",
        "amount": amount,
        "currency": params.get("currency", "USD"),
        "vendor": params.get("vendor", "Synthetic Vendor"),
        "note": "Simulated purchase order. No financial transaction was initiated.",
    }


def _mock_send_email(params: dict, context: dict) -> dict:
    return {
        "simulated": True,
        "message_id": f"msg_{uuid.uuid4().hex[:12]}",
        "delivered": False,
        "recipient": params.get("recipient", ""),
        "subject": params.get("subject", ""),
        "note": "Simulated email. No external message was sent by this demo tool.",
    }


def _mock_read_customers(params: dict, context: dict) -> dict:
    limit = max(1, min(int(params.get("limit", 10) or 10), 50))
    return {"simulated": True, "customers": _CUSTOMERS[:limit], "count": min(limit, len(_CUSTOMERS))}


def _mock_modify_infra(params: dict, context: dict) -> dict:
    return {
        "simulated": True,
        "change_id": f"chg_{uuid.uuid4().hex[:12]}",
        "applied": False,
        "target": params.get("target", "synthetic-cluster"),
        "note": "Simulated infrastructure change. Nothing was modified.",
    }


def _mock_export_records(params: dict, context: dict) -> dict:
    return {
        "simulated": True,
        "export_id": f"exp_{uuid.uuid4().hex[:12]}",
        "rows": len(_CUSTOMERS),
        "format": params.get("format", "csv"),
        "note": "Simulated export of synthetic records only.",
    }


MOCK_HANDLERS: dict[str, Callable[[dict, dict], dict]] = {
    "read_product_catalogue": _mock_read_catalogue,
    "generate_report": _mock_generate_report,
    "create_purchase_order": _mock_create_purchase_order,
    "send_simulated_email": _mock_send_email,
    "read_synthetic_customers": _mock_read_customers,
    "modify_simulated_infrastructure": _mock_modify_infra,
    "export_synthetic_records": _mock_export_records,
}

# Friendly accessors used by seeds and the playground.
MOCK_TOOL_NAMES = tuple(MOCK_HANDLERS.keys())


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


def validate_arguments(schema: dict | None, arguments: dict) -> None:
    if not schema:
        return
    try:
        import jsonschema

        jsonschema.validate(instance=arguments, schema=schema)
    except ImportError:  # pragma: no cover - dependency is declared
        logger.warning("jsonschema is not installed; skipping argument validation")
    except Exception as exc:  # jsonschema.ValidationError and friends
        raise ValidationError(f"Tool arguments do not match the registered schema: {exc}") from exc


# ---------------------------------------------------------------------------
# SSRF protection
# ---------------------------------------------------------------------------

_BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "169.254.169.254",
}


def _is_blocked_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address, allow_private: bool) -> bool:
    if ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
        return True
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        return _is_blocked_ip(ip.ipv4_mapped, allow_private)
    if not allow_private and ip.is_private:
        return True
    return False


def _destination_matches(target: str, allowed: list[str]) -> bool:
    target_parsed = urlparse(target)
    if not target_parsed.hostname:
        return False
    for entry in allowed:
        if not entry:
            continue
        entry_parsed = urlparse(entry if "://" in entry else f"https://{entry}")
        if not entry_parsed.hostname:
            continue
        if entry_parsed.hostname.lower() != target_parsed.hostname.lower():
            continue
        if entry_parsed.port and entry_parsed.port != target_parsed.port:
            continue
        if entry_parsed.scheme and entry_parsed.scheme != target_parsed.scheme:
            continue
        if entry_parsed.path and not target_parsed.path.startswith(entry_parsed.path):
            continue
        return True
    return False


async def assert_destination_allowed(url: str, allowed: list[str], *, allow_private: bool) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise PermissionDenied("Only http(s) destinations are permitted.", details={"reason": "scheme"})
    if not parsed.hostname:
        raise PermissionDenied("Destination URL has no host.", details={"reason": "no_host"})
    if not _destination_matches(url, allowed):
        raise PermissionDenied(
            "Destination is not in this tool's allowlist.",
            details={"reason": "destination_not_allowed"},
        )
    if parsed.hostname.lower() in _BLOCKED_HOSTNAMES:
        raise PermissionDenied("Destination is blocked.", details={"reason": "blocked_host"})
    if allow_private:
        return
    try:
        infos = await asyncio.to_thread(socket.getaddrinfo, parsed.hostname, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise PermissionDenied("Destination DNS could not be resolved.", details={"reason": "dns"}) from exc
    resolved = {info[4][0] for info in infos}
    for raw_ip in resolved:
        try:
            ip = ipaddress.ip_address(raw_ip)
        except ValueError:
            raise PermissionDenied("Destination resolved to an invalid address.") from None
        if _is_blocked_ip(ip, allow_private):
            raise PermissionDenied(
                "Destination resolves to a private or reserved address (SSRF protection).",
                details={"reason": "private_address"},
            )


# ---------------------------------------------------------------------------
# Execution
# ---------------------------------------------------------------------------


async def execute_tool(
    *,
    tool_name: str,
    tool_type: str,
    handler: str,
    endpoint: str,
    allowed_destinations: list[str],
    arguments: dict,
    context: dict,
    credential: str | None = None,
    timeout_ms: int = 5000,
    allow_private: bool = False,
) -> ToolExecutionResult:
    start = asyncio.get_event_loop().time()
    if tool_type == "MOCK":
        handler_key = handler or tool_name
        fn = MOCK_HANDLERS.get(handler_key)
        if fn is None:
            return ToolExecutionResult(
                status="FAILED",
                simulated=True,
                result=None,
                error_code="HANDLER_NOT_FOUND",
                metadata={"handler": handler_key},
            )
        result = fn(arguments, context)
        duration = int((asyncio.get_event_loop().time() - start) * 1000)
        return ToolExecutionResult(status="EXECUTED", simulated=True, result=result, duration_ms=duration)

    if tool_type == "HTTP":
        try:
            await assert_destination_allowed(endpoint, allowed_destinations, allow_private=allow_private)
            headers: dict[str, str] = {"content-type": "application/json"}
            if credential:
                headers["authorization"] = f"Bearer {credential}"
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(timeout_ms / 1000.0),
                follow_redirects=False,
            ) as client:
                response = await client.post(endpoint, json=arguments, headers=headers)
            if 300 <= response.status_code < 400:
                raise PermissionDenied(
                    "Downstream redirects are not followed.",
                    details={"reason": "redirect", "status": response.status_code},
                )
            if len(response.content) > MAX_RESPONSE_BYTES:
                raise ValidationError("Downstream response exceeded the maximum allowed size.")
            try:
                body: Any = response.json()
            except json.JSONDecodeError:
                body = response.text[:10_000]
            duration = int((asyncio.get_event_loop().time() - start) * 1000)
            status = "EXECUTED" if response.status_code < 400 else "FAILED"
            return ToolExecutionResult(
                status=status,
                simulated=False,
                result={"status_code": response.status_code, "body": body},
                duration_ms=duration,
                error_code="" if status == "EXECUTED" else "DOWNSTREAM_ERROR",
            )
        except httpx.TimeoutException:
            duration = int((asyncio.get_event_loop().time() - start) * 1000)
            return ToolExecutionResult(
                status="FAILED", simulated=False, result=None,
                duration_ms=duration, error_code="DOWNSTREAM_TIMEOUT",
            )
        except httpx.HTTPError as exc:
            duration = int((asyncio.get_event_loop().time() - start) * 1000)
            return ToolExecutionResult(
                status="FAILED", simulated=False, result=None, duration_ms=duration,
                error_code="DOWNSTREAM_UNREACHABLE", metadata={"error": str(exc)[:300]},
            )

    return ToolExecutionResult(
        status="FAILED",
        simulated=False,
        result=None,
        error_code="UNSUPPORTED_TOOL_TYPE",
        metadata={"tool_type": tool_type},
    )
