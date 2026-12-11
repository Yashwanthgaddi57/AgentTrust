import type { Metadata } from "next";
import { Copy, FileJson, GitCompare, History, ListChecks, ShieldX, SlidersHorizontal, TestTube2 } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Policy Engine" };

const policy = `{
  "rules": [
    {
      "id": "deny-cross-tenant",
      "effect": "DENY",
      "priority": 100,
      "conditions": [{ "field": "resource.cross_tenant", "op": "is_true" }]
    },
    {
      "id": "approval-high-value-purchase",
      "effect": "REQUIRE_APPROVAL",
      "priority": 80,
      "reason_code": "SPENDING_LIMIT_EXCEEDED",
      "conditions": [
        { "field": "tool.name", "op": "eq", "value": "create_purchase_order" },
        { "field": "params.amount", "op": "gt", "value": 500 }
      ]
    }
  ]
}`;

export default function PolicyEnginePage() {
  return (
    <ProductPage
      eyebrow="Policy Engine"
      title="Deterministic authorization with deny-overrides and default deny."
      description="Policies are versioned JSON documents evaluated in-process. The same input and policy version always produce the same decision, which is what makes the audit trail meaningful."
      features={[
        { icon: ShieldX, title: "Default deny", detail: "No matching rule denies the request. An empty policy denies everything." },
        { icon: ListChecks, title: "Deny overrides", detail: "Any matching deny rule wins over allow and approval rules." },
        { icon: SlidersHorizontal, title: "Contextual conditions", detail: "Match on agent, organization, project, environment, tool, action, resource, parameters, time and spending." },
        { icon: History, title: "Versioning", detail: "Publish immutable versions, roll back, and compare changes." },
        { icon: TestTube2, title: "Simulation", detail: "Evaluate a hypothetical request without side effects or approvals." },
        { icon: GitCompare, title: "Diffing", detail: "Compare rule sets between versions and see added or removed rules." },
      ]}
      steps={[
        { title: "Resolve bundle", detail: "Load published policy versions assigned to the agent." },
        { title: "Match rules", detail: "Evaluate conditions against a typed context object." },
        { title: "Resolve conflicts", detail: "DENY beats REQUIRE_APPROVAL beats ALLOW; priority picks the reason." },
        { title: "Record version", detail: "Persist the exact policy version and matched rule with the decision." },
      ]}
      bullets={[
        "Visual builder and Monaco code editor in the dashboard",
        "Validation endpoint catches malformed rules before publishing",
        "Clone, publish, roll back and compare policies",
        "Policy simulation is isolated from real requests",
        "No LLM is consulted for the final decision",
      ]}
      code={{ code: policy, filename: "finance-policy.json", language: "json" }}
      sections={[
        { title: "Why not OPA or Cedar?", detail: "This release ships a built-in evaluator to avoid an external dependency in the hot path. The document format is stable; an OPA adapter is a planned integration." },
        { title: "Conflict semantics", detail: "Deny always wins. Among rules with the same effect, the highest priority determines the reported reason, with rule id as a deterministic tiebreaker." },
        { title: "Time and budget context", detail: "Policies can reference the hour of day, weekday and the request's monetary amount. Budget limits are additionally enforced transactionally." },
        { title: "Simulation is not execution", detail: "Simulating a policy never executes a tool, creates budget reservations or consumes approvals." },
      ]}
      note="Policy documents can express a lot, but they are not a general-purpose programming language. Complex business logic should be expressed as additional registered tools with their own controls."
    />
  );
}
