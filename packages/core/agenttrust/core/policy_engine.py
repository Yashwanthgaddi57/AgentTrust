"""Deterministic authorization policy engine.

This is the authoritative decision maker for every protected action. It is
deliberately *not* an LLM: given the same policy version and the same input the
result is always identical, which is what makes the gateway auditable.

Semantics
---------
* **Default deny** — if no rule matches, the decision is ``DENY``.
* **Deny overrides** — if any matching rule denies, the request is denied even
  if other rules would allow it.
* **Approval is a first-class effect** — a matching ``REQUIRE_APPROVAL`` rule
  wins over ``ALLOW`` rules (but not over ``DENY``).
* **Deterministic ordering** — rules are evaluated in a stable order so the
  reported ``matched_rule_id`` is reproducible.

Policy document shape (stored as JSON in ``policy_versions.rules``)::

    [
      {
        "id": "allow-catalogue-read",
        "effect": "ALLOW",                # ALLOW | DENY | REQUIRE_APPROVAL
        "priority": 10,
        "reason_code": "CATALOGUE_READ_ALLOWED",
        "description": "...",
        "match": "all",                    # all | any  (default all)
        "conditions": [
          {"field": "tool.name", "op": "eq", "value": "read_product_catalogue"},
          {"field": "agent.environment", "op": "eq", "value": "development"}
        ]
      }
    ]
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from agenttrust.core.constants import Decision

VALID_EFFECTS = {Decision.ALLOW, Decision.DENY, Decision.REQUIRE_APPROVAL}
VALID_OPS = {
    "eq",
    "ne",
    "in",
    "not_in",
    "gt",
    "gte",
    "lt",
    "lte",
    "contains",
    "not_contains",
    "starts_with",
    "ends_with",
    "regex",
    "exists",
    "not_exists",
    "empty",
    "not_empty",
    "between",
    "time_between",
    "is_true",
    "is_false",
}


# ---------------------------------------------------------------------------
# Data structures
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Condition:
    field: str
    op: str
    value: Any = None


@dataclass(frozen=True)
class Rule:
    id: str
    effect: str
    priority: int = 0
    reason_code: str = ""
    description: str = ""
    match_mode: str = "all"
    conditions: tuple[Condition, ...] = field(default_factory=tuple)

    @property
    def effective_reason_code(self) -> str:
        if self.reason_code:
            return self.reason_code
        return {
            Decision.ALLOW: "POLICY_ALLOW",
            Decision.DENY: "POLICY_DENY",
            Decision.REQUIRE_APPROVAL: "POLICY_REQUIRE_APPROVAL",
        }[self.effect]


@dataclass
class PolicyBundle:
    """Rules from every policy version relevant to an agent."""

    rules: list[Rule] = field(default_factory=list)
    version_labels: list[str] = field(default_factory=list)
    version_ids: list[str] = field(default_factory=list)
    conflict_resolution: str = "DENY_OVERRIDES"


@dataclass
class PolicyEvaluation:
    decision: str
    reason_code: str
    reason: str
    matched_rule_id: str | None
    matched_rule_ids: list[str]
    policy_version_ids: list[str]
    policy_version_labels: list[str]
    rule_count: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "decision": self.decision,
            "reason_code": self.reason_code,
            "reason": self.reason,
            "matched_rule_id": self.matched_rule_id,
            "matched_rule_ids": self.matched_rule_ids,
            "policy_version_ids": self.policy_version_ids,
            "policy_version_labels": self.policy_version_labels,
            "rule_count": self.rule_count,
        }


class PolicyValidationError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


# ---------------------------------------------------------------------------
# Parsing & validation
# ---------------------------------------------------------------------------


def parse_rules(raw_rules: list[dict[str, Any]]) -> list[Rule]:
    rules: list[Rule] = []
    for item in raw_rules:
        conditions = tuple(
            Condition(field=str(c.get("field", "")), op=str(c.get("op", "eq")), value=c.get("value"))
            for c in item.get("conditions", [])
        )
        rules.append(
            Rule(
                id=str(item.get("id", "")),
                effect=str(item.get("effect", "")),
                priority=int(item.get("priority", 0)),
                reason_code=str(item.get("reason_code", "")),
                description=str(item.get("description", "")),
                match_mode=str(item.get("match", "all")),
                conditions=conditions,
            )
        )
    return rules


def validate_rules(raw_rules: Any) -> list[str]:
    """Return a list of human readable validation errors (empty means valid)."""
    errors: list[str] = []
    if not isinstance(raw_rules, list):
        return ["policy rules must be a JSON array"]
    if not raw_rules:
        return ["policy must contain at least one rule (an empty policy would deny everything)"]

    seen_ids: set[str] = set()
    for index, item in enumerate(raw_rules):
        prefix = f"rule[{index}]"
        if not isinstance(item, dict):
            errors.append(f"{prefix} must be an object")
            continue
        rule_id = item.get("id")
        if not rule_id or not isinstance(rule_id, str):
            errors.append(f"{prefix}.id is required and must be a string")
        elif not re.fullmatch(r"[A-Za-z0-9._:-]{1,120}", rule_id):
            errors.append(f"{prefix}.id may only contain letters, digits, '.', '_', ':' and '-'")
        elif rule_id in seen_ids:
            errors.append(f"{prefix}.id '{rule_id}' is duplicated")
        else:
            seen_ids.add(rule_id)

        effect = item.get("effect")
        if effect not in VALID_EFFECTS:
            errors.append(f"{prefix}.effect must be one of ALLOW, DENY, REQUIRE_APPROVAL")

        if "priority" in item and not isinstance(item.get("priority"), int):
            errors.append(f"{prefix}.priority must be an integer")

        if item.get("match", "all") not in {"all", "any"}:
            errors.append(f"{prefix}.match must be 'all' or 'any'")

        conditions = item.get("conditions", [])
        if not isinstance(conditions, list):
            errors.append(f"{prefix}.conditions must be an array")
            continue
        for c_index, condition in enumerate(conditions):
            c_prefix = f"{prefix}.conditions[{c_index}]"
            if not isinstance(condition, dict):
                errors.append(f"{c_prefix} must be an object")
                continue
            if not condition.get("field"):
                errors.append(f"{c_prefix}.field is required")
            op = condition.get("op", "eq")
            if op not in VALID_OPS:
                errors.append(f"{c_prefix}.op '{op}' is not supported")
            if op in {"regex"} and condition.get("value") is not None:
                try:
                    re.compile(str(condition["value"]))
                except re.error as exc:
                    errors.append(f"{c_prefix}.value is not a valid regex: {exc}")
    return errors


# ---------------------------------------------------------------------------
# Context helpers
# ---------------------------------------------------------------------------


def resolve_field(context: dict[str, Any], path: str) -> tuple[bool, Any]:
    """Resolve a dotted path, returning ``(found, value)``."""
    if not path:
        return False, None
    current: Any = context
    for part in path.split("."):
        if isinstance(current, dict):
            if part not in current:
                return False, None
            current = current[part]
        elif isinstance(current, list):
            try:
                current = current[int(part)]
            except (ValueError, IndexError):
                return False, None
        else:
            return False, None
    return True, current


def _as_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value)
        except ValueError:
            return None
    return None


def _evaluate_condition(condition: Condition, context: dict[str, Any]) -> bool:
    found, actual = resolve_field(context, condition.field)
    expected = condition.value
    op = condition.op

    if op == "exists":
        return found and actual is not None
    if op == "not_exists":
        return not found or actual is None
    if not found:
        return False
    if op == "empty":
        return actual in ("", None) or actual == [] or actual == {}
    if op == "not_empty":
        return not (actual in ("", None) or actual == [] or actual == {})
    if op == "eq":
        return _loose_eq(actual, expected)
    if op == "ne":
        return not _loose_eq(actual, expected)
    if op == "in":
        return isinstance(expected, (list, tuple, set)) and any(_loose_eq(actual, e) for e in expected)
    if op == "not_in":
        return isinstance(expected, (list, tuple, set)) and not any(_loose_eq(actual, e) for e in expected)
    if op in {"gt", "gte", "lt", "lte"}:
        a, b = _as_number(actual), _as_number(expected)
        if a is None or b is None:
            return False
        return {"gt": a > b, "gte": a >= b, "lt": a < b, "lte": a <= b}[op]
    if op == "between":
        a = _as_number(actual)
        if a is None or not isinstance(expected, (list, tuple)) or len(expected) != 2:
            return False
        low, high = _as_number(expected[0]), _as_number(expected[1])
        if low is None or high is None:
            return False
        return low <= a <= high
    if op == "contains":
        if isinstance(actual, str):
            return str(expected) in actual
        if isinstance(actual, (list, tuple, set)):
            return any(_loose_eq(item, expected) for item in actual)
        return False
    if op == "not_contains":
        return not _evaluate_condition(Condition(condition.field, "contains", expected), context)
    if op == "starts_with":
        return isinstance(actual, str) and actual.startswith(str(expected))
    if op == "ends_with":
        return isinstance(actual, str) and actual.endswith(str(expected))
    if op == "regex":
        try:
            return bool(re.search(str(expected), str(actual)))
        except re.error:
            return False
    if op == "time_between":
        hour = _as_number(actual)
        if hour is None or not isinstance(expected, (list, tuple)) or len(expected) != 2:
            return False
        start, end = _as_number(expected[0]), _as_number(expected[1])
        if start is None or end is None:
            return False
        if start <= end:
            return start <= hour < end
        return hour >= start or hour < end  # wraps midnight
    if op == "is_true":
        return actual is True
    if op == "is_false":
        return actual is False
    return False


def _loose_eq(actual: Any, expected: Any) -> bool:
    if isinstance(actual, bool) or isinstance(expected, bool):
        return actual == expected
    if actual == expected:
        return True
    a, b = _as_number(actual), _as_number(expected)
    if a is not None and b is not None:
        return a == b
    return str(actual) == str(expected)


def rule_matches(rule: Rule, context: dict[str, Any]) -> bool:
    if not rule.conditions:
        return True
    results = (_evaluate_condition(c, context) for c in rule.conditions)
    if rule.match_mode == "any":
        return any(results)
    return all(results)


# ---------------------------------------------------------------------------
# Evaluation
# ---------------------------------------------------------------------------


def evaluate_policy(bundle: PolicyBundle, context: dict[str, Any]) -> PolicyEvaluation:
    """Evaluate a bundle. Never raises on malformed rules; malformed rules are
    skipped (and a well-formed DENY still wins)."""
    matches: list[Rule] = []
    for rule in bundle.rules:
        if rule.effect not in VALID_EFFECTS:
            continue
        try:
            if rule_matches(rule, context):
                matches.append(rule)
        except Exception:  # defensive: a single bad rule must not crash the gateway
            continue

    matched_ids = [r.id for r in matches]

    if not matches:
        return PolicyEvaluation(
            decision=Decision.DENY,
            reason_code="DEFAULT_DENY",
            reason="No policy rule matched this request. AgentTrust denies by default.",
            matched_rule_id=None,
            matched_rule_ids=[],
            policy_version_ids=bundle.version_ids,
            policy_version_labels=bundle.version_labels,
            rule_count=len(bundle.rules),
        )

    def best(effect: str) -> Rule | None:
        candidates = [r for r in matches if r.effect == effect]
        if not candidates:
            return None
        return sorted(candidates, key=lambda r: (-r.priority, r.id))[0]

    deny = best(Decision.DENY)
    if deny is not None:
        return PolicyEvaluation(
            decision=Decision.DENY,
            reason_code=deny.effective_reason_code,
            reason=deny.description or f"Denied by rule '{deny.id}'.",
            matched_rule_id=deny.id,
            matched_rule_ids=matched_ids,
            policy_version_ids=bundle.version_ids,
            policy_version_labels=bundle.version_labels,
            rule_count=len(bundle.rules),
        )

    approval = best(Decision.REQUIRE_APPROVAL)
    if approval is not None:
        return PolicyEvaluation(
            decision=Decision.REQUIRE_APPROVAL,
            reason_code=approval.effective_reason_code,
            reason=approval.description or f"Approval required by rule '{approval.id}'.",
            matched_rule_id=approval.id,
            matched_rule_ids=matched_ids,
            policy_version_ids=bundle.version_ids,
            policy_version_labels=bundle.version_labels,
            rule_count=len(bundle.rules),
        )

    allow = best(Decision.ALLOW)
    assert allow is not None
    return PolicyEvaluation(
        decision=Decision.ALLOW,
        reason_code=allow.effective_reason_code,
        reason=allow.description or f"Allowed by rule '{allow.id}'.",
        matched_rule_id=allow.id,
        matched_rule_ids=matched_ids,
        policy_version_ids=bundle.version_ids,
        policy_version_labels=bundle.version_labels,
        rule_count=len(bundle.rules),
    )


def bundle_from_versions(versions: list[tuple[str, str, list[dict]]]) -> PolicyBundle:
    """Build a bundle from ``[(version_id, version_label, rules), ...]``."""
    bundle = PolicyBundle()
    for version_id, label, rules in versions:
        bundle.version_ids.append(version_id)
        bundle.version_labels.append(label)
        bundle.rules.extend(parse_rules(rules or []))
    # Stable, deterministic ordering regardless of DB return order.
    bundle.rules.sort(key=lambda r: (-r.priority, r.id))
    return bundle


# ---------------------------------------------------------------------------
# Example policies shipped with the product (also used by seeds/demo)
# ---------------------------------------------------------------------------


EXAMPLE_POLICIES: dict[str, dict[str, Any]] = {
    "finance": {
        "name": "Finance Agent Policy",
        "description": "Controls the finance agent: simulated purchases above $500 require human approval.",
        "rules": [
            {
                "id": "deny-cross-tenant",
                "effect": "DENY",
                "priority": 100,
                "reason_code": "CROSS_TENANT_DENIED",
                "description": "Agents may never act on resources outside their organization.",
                "conditions": [{"field": "resource.cross_tenant", "op": "is_true"}],
            },
            {
                "id": "deny-production-delete",
                "effect": "DENY",
                "priority": 95,
                "reason_code": "PRODUCTION_DESTRUCTION_DENIED",
                "description": "Destructive production operations are always denied.",
                "conditions": [
                    {"field": "environment", "op": "eq", "value": "production"},
                    {"field": "action", "op": "in", "value": ["delete", "destroy", "drop"]},
                ],
            },
            {
                "id": "approval-high-value-purchase",
                "effect": "REQUIRE_APPROVAL",
                "priority": 80,
                "reason_code": "SPENDING_LIMIT_EXCEEDED",
                "description": "Purchases above $500 require a human approver.",
                "conditions": [
                    {"field": "tool.name", "op": "eq", "value": "create_purchase_order"},
                    {"field": "params.amount", "op": "gt", "value": 500},
                ],
            },
            {
                "id": "allow-small-purchase",
                "effect": "ALLOW",
                "priority": 50,
                "reason_code": "PURCHASE_WITHIN_LIMIT",
                "description": "Purchases of $500 or less are allowed within budget.",
                "conditions": [
                    {"field": "tool.name", "op": "eq", "value": "create_purchase_order"},
                    {"field": "params.amount", "op": "lte", "value": 500},
                ],
            },
            {
                "id": "allow-catalogue-read",
                "effect": "ALLOW",
                "priority": 40,
                "reason_code": "READ_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "read_product_catalogue"}],
            },
            {
                "id": "allow-report",
                "effect": "ALLOW",
                "priority": 30,
                "reason_code": "REPORT_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "generate_report"}],
            },
        ],
    },
    "support": {
        "name": "Customer Support Policy",
        "description": "Support agent may read synthetic customers but cannot export records.",
        "rules": [
            {
                "id": "deny-export",
                "effect": "DENY",
                "priority": 90,
                "reason_code": "DATA_EXPORT_DENIED",
                "description": "Bulk export of customer records is not permitted for support agents.",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "export_synthetic_records"}],
            },
            {
                "id": "allow-read-customers",
                "effect": "ALLOW",
                "priority": 40,
                "reason_code": "CUSTOMER_READ_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "read_synthetic_customers"}],
            },
            {
                "id": "approval-outbound-email",
                "effect": "REQUIRE_APPROVAL",
                "priority": 60,
                "reason_code": "EXTERNAL_COMMUNICATION_REQUIRES_APPROVAL",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "send_simulated_email"}],
            },
        ],
    },
    "developer": {
        "name": "Developer Agent Policy",
        "description": "Development tooling is only permitted in non-production environments.",
        "rules": [
            {
                "id": "deny-prod-infra",
                "effect": "DENY",
                "priority": 90,
                "reason_code": "PRODUCTION_INFRA_DENIED",
                "conditions": [
                    {"field": "environment", "op": "eq", "value": "production"},
                    {"field": "tool.name", "op": "eq", "value": "modify_simulated_infrastructure"},
                ],
            },
            {
                "id": "allow-dev-infra",
                "effect": "ALLOW",
                "priority": 40,
                "reason_code": "DEV_INFRA_ALLOWED",
                "conditions": [
                    {"field": "environment", "op": "in", "value": ["development", "staging"]},
                    {"field": "tool.name", "op": "eq", "value": "modify_simulated_infrastructure"},
                ],
            },
            {
                "id": "allow-report",
                "effect": "ALLOW",
                "priority": 30,
                "reason_code": "REPORT_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "generate_report"}],
            },
        ],
    },
    "research": {
        "name": "Research Agent Policy",
        "description": "Research agent may read the catalogue and generate reports only.",
        "rules": [
            {
                "id": "allow-catalogue-read",
                "effect": "ALLOW",
                "priority": 40,
                "reason_code": "READ_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "read_product_catalogue"}],
            },
            {
                "id": "allow-report",
                "effect": "ALLOW",
                "priority": 30,
                "reason_code": "REPORT_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "generate_report"}],
            },
        ],
    },
    "hr": {
        "name": "HR Agent Policy",
        "description": "HR agent may read synthetic customer records but not purchase or export.",
        "rules": [
            {
                "id": "allow-read-customers",
                "effect": "ALLOW",
                "priority": 40,
                "reason_code": "CUSTOMER_READ_ALLOWED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "read_synthetic_customers"}],
            },
            {
                "id": "deny-purchase",
                "effect": "DENY",
                "priority": 60,
                "reason_code": "PURCHASE_DENIED",
                "conditions": [{"field": "tool.name", "op": "eq", "value": "create_purchase_order"}],
            },
        ],
    },
}
