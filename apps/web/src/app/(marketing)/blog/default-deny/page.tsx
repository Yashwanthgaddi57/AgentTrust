import type { Metadata } from "next";

import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Default deny is a design decision, not a config flag" };

export default function DefaultDenyPost() {
  return (
    <Article
      title="Default deny is a design decision, not a config flag"
      date="November 26, 2026"
      readingTime="5 min read"
      summary="Deny-overrides and empty-policy-denies sound simple. Getting conflict resolution, reason codes and audit records right is what makes them usable at 3am."
    >
      <p>
        Every policy engine advertises &quot;default deny.&quot; In practice, teams discover the difference
        between a checkbox and a property the first time an agent is denied in production and nobody can explain
        which rule fired or why.
      </p>

      <h2>Three decisions, not two</h2>
      <p>
        Binary allow/deny pushes human judgment into places it does not belong. A refund above a threshold is
        neither safe nor forbidden; it needs a person. So the engine returns one of three effects:{" "}
        <code>ALLOW</code>, <code>DENY</code> or <code>REQUIRE_APPROVAL</code>.
      </p>
      <p>
        The third outcome is the one that keeps policies small. Without it, teams write ever more elaborate
        allow rules to carve out exceptions, and the policy becomes a second application.
      </p>

      <h2>Conflict resolution must be boring</h2>
      <p>
        Rules overlap. A deny for production writes and an allow for read-only tools can both match a request
        that reads production metadata. The engine needs a total order that a human can predict:
      </p>
      <ul>
        <li>Any matching <code>DENY</code> wins, regardless of priority.</li>
        <li>Otherwise, the highest-priority matching rule decides between <code>REQUIRE_APPROVAL</code> and <code>ALLOW</code>.</li>
        <li>Ties are broken deterministically by rule id, never by insertion order.</li>
        <li>No match at all means <code>DENY</code>.</li>
      </ul>
      <p>
        Notice what is absent: no scoring, no weighting, no model confidence. A security decision that depends
        on a floating-point threshold is not reproducible, and an audit log you cannot reproduce is folklore.
      </p>

      <h2>The decision is only half the artifact</h2>
      <p>
        A decision without provenance is hard to operate. Every response carries the policy version, the
        matched rule id, a machine-stable reason code and a human-readable reason. The same fields land in the
        audit event.
      </p>
      <p>
        When an on-call engineer sees <code>SPENDING_LIMIT_EXCEEDED</code> and the rule id, the conversation
        moves from &quot;the agent is broken&quot; to &quot;this limit is wrong for this agent.&quot; That is the
        difference between a control that gets tuned and a control that gets disabled.
      </p>

      <h2>Empty policy denies everything</h2>
      <p>
        This is the least popular behavior in any demo and the most important property in production. If policy
        resolution fails, if no bundle is assigned, if a version is missing — the request is denied. An
        availability incident must not become an authorization incident.
      </p>
      <p>
        The cost is real: misconfiguration looks like an outage. The mitigation is not a permissive fallback; it
        is validation before publish, simulation, and tests that exercise the failure path. Systems that fail
        open trade a visible outage for an invisible breach.
      </p>

      <h2>Test the denials</h2>
      <p>
        A policy suite that only tests allowed calls proves almost nothing. The interesting cases are the ones
        that must not execute: the unassigned tool, the cross-tenant resource, the expired credential, the
        amount one cent over the limit. AgentTrust&apos;s demo proves these against a live gateway, and the
        regression suite asserts that the protected handler was never invoked.
      </p>
      <p>
        Default deny is not a setting. It is an ordering of defaults that determines what happens when nobody
        is watching — which is exactly when it matters.
      </p>
    </Article>
  );
}
