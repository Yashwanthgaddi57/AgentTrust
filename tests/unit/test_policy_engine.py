"""Deterministic policy semantics: default deny, deny overrides, approvals."""

from __future__ import annotations

from agenttrust.core.policy_engine import (
    EXAMPLE_POLICIES,
    PolicyBundle,
    bundle_from_versions,
    evaluate_policy,
    rule_matches,
    parse_rules,
    validate_rules,
)


def finance_bundle() -> PolicyBundle:
    return bundle_from_versions(
        [("pv_1", "Finance Agent Policy@1.0.0", EXAMPLE_POLICIES["finance"]["rules"])]
    )


def context(tool: str = "create_purchase_order", amount: float = 250, **overrides):
    base = {
        "agent": {"environment": "development", "risk": "MEDIUM"},
        "environment": "development",
        "action": "write",
        "tool": {"name": tool},
        "params": {"amount": amount, "currency": "USD"},
        "resource": {"id": tool, "tenant_id": "org_a", "cross_tenant": False},
        "spending": {"amount_cents": int(amount * 100)},
    }
    base.update(overrides)
    return base


def test_small_purchase_is_allowed():
    result = evaluate_policy(finance_bundle(), context(amount=250))
    assert result.decision == "ALLOW"
    assert result.matched_rule_id == "allow-small-purchase"
    assert result.reason_code == "PURCHASE_WITHIN_LIMIT"


def test_large_purchase_requires_approval():
    result = evaluate_policy(finance_bundle(), context(amount=750))
    assert result.decision == "REQUIRE_APPROVAL"
    assert result.matched_rule_id == "approval-high-value-purchase"
    assert result.reason_code == "SPENDING_LIMIT_EXCEEDED"


def test_empty_bundle_denies_by_default():
    result = evaluate_policy(PolicyBundle(), context())
    assert result.decision == "DENY"
    assert result.reason_code == "DEFAULT_DENY"
    assert result.matched_rule_id is None


def test_unmatched_tool_denies_by_default():
    result = evaluate_policy(finance_bundle(), context(tool="delete_everything", amount=0))
    assert result.decision == "DENY"
    assert result.reason_code == "DEFAULT_DENY"


def test_deny_overrides_allow_regardless_of_priority():
    rules = [
        {"id": "allow-all", "effect": "ALLOW", "priority": 1000, "conditions": []},
        {
            "id": "deny-expensive",
            "effect": "DENY",
            "priority": 1,
            "reason_code": "TOO_EXPENSIVE",
            "conditions": [{"field": "params.amount", "op": "gt", "value": 1000}],
        },
    ]
    result = evaluate_policy(bundle_from_versions([("pv", "test@1", rules)]), context(amount=5000))
    assert result.decision == "DENY"
    assert result.matched_rule_id == "deny-expensive"
    assert result.reason_code == "TOO_EXPENSIVE"


def test_approval_overrides_allow():
    rules = [
        {"id": "allow", "effect": "ALLOW", "priority": 90, "conditions": []},
        {"id": "approve", "effect": "REQUIRE_APPROVAL", "priority": 10, "conditions": []},
    ]
    result = evaluate_policy(bundle_from_versions([("pv", "test@1", rules)]), context())
    assert result.decision == "REQUIRE_APPROVAL"


def test_priority_breaks_ties_deterministically():
    rules = [
        {"id": "allow-b", "effect": "ALLOW", "priority": 5, "conditions": []},
        {"id": "allow-a", "effect": "ALLOW", "priority": 5, "conditions": []},
        {"id": "allow-c", "effect": "ALLOW", "priority": 9, "conditions": []},
    ]
    result = evaluate_policy(bundle_from_versions([("pv", "test@1", rules)]), context())
    assert result.matched_rule_id == "allow-c"
    # Bundle ordering is deterministic: priority descending, then rule id.
    assert result.matched_rule_ids == ["allow-c", "allow-a", "allow-b"]


def test_cross_tenant_resource_is_denied():
    result = evaluate_policy(
        finance_bundle(),
        context(amount=10, resource={"id": "secret", "tenant_id": "org_other", "cross_tenant": True}),
    )
    assert result.decision == "DENY"
    assert result.reason_code == "CROSS_TENANT_DENIED"


def test_match_any_and_operators():
    rules = parse_rules(
        [
            {
                "id": "any-rule",
                "effect": "ALLOW",
                "match": "any",
                "conditions": [
                    {"field": "tool.name", "op": "eq", "value": "never"},
                    {"field": "params.amount", "op": "between", "value": [100, 300]},
                ],
            }
        ]
    )
    assert rule_matches(rules[0], context(amount=200))
    assert not rule_matches(rules[0], context(amount=500))


def test_loose_numeric_comparison_accepts_strings():
    rules = parse_rules(
        [{"id": "gt", "effect": "DENY", "conditions": [{"field": "params.amount", "op": "gt", "value": "500"}]}]
    )
    assert rule_matches(rules[0], {"params": {"amount": "750.5"}})
    assert not rule_matches(rules[0], {"params": {"amount": "499"}})


def test_validation_rejects_malformed_rules():
    assert validate_rules("nope") == ["policy rules must be a JSON array"]
    assert validate_rules([]) != []

    errors = validate_rules(
        [
            {"id": "dup", "effect": "ALLOW"},
            {"id": "dup", "effect": "ALLOW"},
            {"id": "bad effect", "effect": "MAYBE", "conditions": [{"field": "x", "op": "unknown"}]},
        ]
    )
    joined = " | ".join(errors)
    assert "duplicated" in joined
    assert "effect must be one of" in joined
    assert "not supported" in joined


def test_validation_accepts_example_policies():
    for definition in EXAMPLE_POLICIES.values():
        assert validate_rules(definition["rules"]) == []
