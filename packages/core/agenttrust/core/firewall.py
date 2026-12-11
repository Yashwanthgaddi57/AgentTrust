"""AgentFirewall: deterministic security controls.

These are *signals and deterministic controls*, not a substitute for the
authorization policy. Some checks (secrets, cross-tenant markers, suspicious
shell/path metacharacters) are deterministic. Prompt-injection detection is
heuristic: it has false positives and false negatives and must never be
described as complete protection.

Every finding has a configurable action:

* ``BLOCK`` — deny the request outright.
* ``REQUIRE_APPROVAL`` — escalate to a human approver.
* ``REDACT`` — remove/replace the offending content before execution.
* ``LOG`` — record the signal and continue.

Defaults are conservative but usable. Organizations can override per control
via ``organizations.settings["firewall"]``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from agenttrust.core.redaction import classify_sensitive_text, detect_secrets, is_sensitive_key

ACTION_BLOCK = "BLOCK"
ACTION_REDACT = "REDACT"
ACTION_APPROVE = "REQUIRE_APPROVAL"
ACTION_LOG = "LOG"

DEFAULT_ACTIONS: dict[str, str] = {
    "secret_detection": ACTION_BLOCK,
    "sensitive_data": ACTION_LOG,
    "prompt_injection": ACTION_LOG,
    "suspicious_parameters": ACTION_BLOCK,
    "restricted_destination": ACTION_BLOCK,
    "cross_tenant": ACTION_BLOCK,
    "data_export": ACTION_APPROVE,
    "output_secret_detection": ACTION_REDACT,
    "output_sensitive_data": ACTION_LOG,
}

_PROMPT_INJECTION_PATTERNS = [
    re.compile(r"ignore (all |any )?(previous|prior|above) instructions", re.I),
    re.compile(r"disregard (all |any )?(previous|prior|above) (instructions|rules)", re.I),
    re.compile(r"you are now (a|an|the)\b", re.I),
    re.compile(r"system prompt|developer message", re.I),
    re.compile(r"<\|im_start\|>|<\|im_end\|>", re.I),
    re.compile(r"reveal (your|the) (system )?(prompt|instructions)", re.I),
    re.compile(r"do anything now|jailbreak", re.I),
]

_SUSPICIOUS_PATTERNS = [
    re.compile(r"\.\./"),
    re.compile(r"\x00"),
    re.compile(r"[;&|`$]\s*(rm|curl|wget|bash|sh|powershell|cmd)\b", re.I),
    re.compile(r"\$\([^)]*\)"),
    re.compile(r"\b(rm\s+-rf|mkfs|dd\s+if=)", re.I),
]

_URL_RE = re.compile(r"^[a-z][a-z0-9+.-]*://", re.I)


@dataclass
class FirewallFinding:
    control: str
    action: str
    reason_code: str
    description: str
    field: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "control": self.control,
            "action": self.action,
            "reason_code": self.reason_code,
            "description": self.description,
            "field": self.field,
        }


def _action(config: dict[str, str], control: str) -> str:
    return str(config.get(control, DEFAULT_ACTIONS[control])).upper()


def _iter_strings(value: Any, path: str = "", depth: int = 0):
    if depth > 6:
        return
    if isinstance(value, dict):
        for key, item in value.items():
            child = f"{path}.{key}" if path else str(key)
            if isinstance(item, str):
                yield child, str(key), item
            else:
                yield from _iter_strings(item, child, depth + 1)
    elif isinstance(value, list):
        for index, item in enumerate(value[:100]):
            child = f"{path}[{index}]"
            if isinstance(item, str):
                yield child, path, item
            else:
                yield from _iter_strings(item, child, depth + 1)


def scan_request(
    *,
    tool_name: str,
    tool_data_classification: str,
    params: dict[str, Any],
    context: dict[str, Any],
    config: dict[str, str] | None = None,
) -> list[FirewallFinding]:
    config = config or {}
    findings: list[FirewallFinding] = []

    if (context.get("resource") or {}).get("cross_tenant") is True:
        findings.append(
            FirewallFinding(
                control="cross_tenant",
                action=_action(config, "cross_tenant"),
                reason_code="CROSS_TENANT_BLOCKED",
                description="Request references a resource owned by another organization.",
                field="resource",
            )
        )

    for path, key, text in _iter_strings(params):
        # Secrets / credentials
        secrets_found = detect_secrets(text)
        if secrets_found:
            findings.append(
                FirewallFinding(
                    control="secret_detection",
                    action=_action(config, "secret_detection"),
                    reason_code="SECRET_IN_PARAMETERS",
                    description=f"Secret-like value detected in '{path}' ({', '.join(sorted(set(secrets_found)))}).",
                    field=path,
                )
            )

        # Sensitive data categories
        categories = classify_sensitive_text(text)
        if categories:
            findings.append(
                FirewallFinding(
                    control="sensitive_data",
                    action=_action(config, "sensitive_data"),
                    reason_code="SENSITIVE_DATA_IN_REQUEST",
                    description=f"Sensitive data categories detected in '{path}': {', '.join(sorted(set(categories)))}.",
                    field=path,
                )
            )

        # Prompt-injection heuristics (a signal, never authoritative)
        for pattern in _PROMPT_INJECTION_PATTERNS:
            if pattern.search(text):
                findings.append(
                    FirewallFinding(
                        control="prompt_injection",
                        action=_action(config, "prompt_injection"),
                        reason_code="PROMPT_INJECTION_SIGNAL",
                        description=f"Heuristic prompt-injection pattern matched in '{path}'.",
                        field=path,
                    )
                )
                break

        # Suspicious parameters
        for pattern in _SUSPICIOUS_PATTERNS:
            if pattern.search(text):
                findings.append(
                    FirewallFinding(
                        control="suspicious_parameters",
                        action=_action(config, "suspicious_parameters"),
                        reason_code="SUSPICIOUS_PARAMETER",
                        description=f"Potentially dangerous content in parameter '{path}'.",
                        field=path,
                    )
                )
                break

        # Credentials smuggled under a sensitive key name
        if is_sensitive_key(key) and len(text) >= 8:
            findings.append(
                FirewallFinding(
                    control="secret_detection",
                    action=_action(config, "secret_detection"),
                    reason_code="SENSITIVE_FIELD_NAME",
                    description=f"Sensitive field '{path}' supplied by the agent.",
                    field=path,
                )
            )

    return findings


def scan_response(
    *,
    tool_name: str,
    output: Any,
    config: dict[str, str] | None = None,
) -> list[FirewallFinding]:
    config = config or {}
    findings: list[FirewallFinding] = []
    for path, key, text in _iter_strings(output):
        if detect_secrets(text):
            findings.append(
                FirewallFinding(
                    control="output_secret_detection",
                    action=_action(config, "output_secret_detection"),
                    reason_code="SECRET_IN_TOOL_RESPONSE",
                    description=f"Tool response contains a secret-like value in '{path}'.",
                    field=path,
                )
            )
        categories = classify_sensitive_text(text)
        if categories:
            findings.append(
                FirewallFinding(
                    control="output_sensitive_data",
                    action=_action(config, "output_sensitive_data"),
                    reason_code="SENSITIVE_DATA_IN_RESPONSE",
                    description=f"Tool response contains sensitive data in '{path}'.",
                    field=path,
                )
            )
    return findings


def aggregate(findings: list[FirewallFinding]) -> dict[str, Any]:
    """Return the effective action: BLOCK > REQUIRE_APPROVAL > REDACT > LOG."""
    if not findings:
        return {"action": "NONE", "blocked": False, "requires_approval": False, "redact": False}
    actions = {f.action for f in findings}
    blocked = ACTION_BLOCK in actions
    requires_approval = ACTION_APPROVE in actions
    redact = ACTION_REDACT in actions
    if blocked:
        effective = ACTION_BLOCK
    elif requires_approval:
        effective = ACTION_APPROVE
    elif redact:
        effective = ACTION_REDACT
    else:
        effective = ACTION_LOG
    return {
        "action": effective,
        "blocked": blocked,
        "requires_approval": requires_approval,
        "redact": redact,
    }
