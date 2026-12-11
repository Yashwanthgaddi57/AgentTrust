import type { Metadata } from "next";

import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Your agent's API key is the vulnerability" };

export default function RuntimeAuthorizationPost() {
  return (
    <Article
      title="Your agent's API key is the vulnerability"
      date="November 18, 2026"
      readingTime="6 min read"
      summary="Most agent security focuses on the prompt. The durable control is the moment a plan becomes an API call — and that requires authorization, not classification."
    >
      <p>
        When a team deploys its first agent, the architecture usually looks like this: the agent runs in a
        container, it holds a service account token, and it can call the same internal APIs a human employee
        could call. The security review focuses on prompt injection, jailbreaks and output filters. Those matter.
        But none of them change the fact that the agent&apos;s credential is a bearer capability.
      </p>
      <p>
        If the token can delete a bucket, the model does not need to be manipulated to cause the deletion. It
        needs a plausible reason. And models are extremely good at finding plausible reasons.
      </p>

      <h2>Authentication answers the wrong question</h2>
      <p>
        An API gateway that authenticates the token tells you <em>who</em> is calling. It rarely tells you
        whether <em>this</em> action, on <em>this</em> resource, with <em>these</em> parameters, at <em>this</em>{" "}
        time is acceptable. That is a different question, and it needs context the credential does not carry.
      </p>
      <p>
        Two calls can share a token and differ enormously in risk: reading a product catalogue versus issuing a
        refund. A capability model that grants both because both are &quot;the support API&quot; has already lost.
      </p>

      <h2>Move the decision to the boundary</h2>
      <p>
        The pattern that survives contact with real agents is to remove standing capabilities from the agent and
        insert a boundary that decides per request. The agent holds one narrow credential that is only valid for
        the boundary. The boundary holds the downstream credentials, evaluates a deterministic policy, and
        executes only on an explicit allow.
      </p>
      <ul>
        <li>The agent cannot call the downstream API directly, because it has no credential for it.</li>
        <li>The decision is deterministic, so it can be audited and reproduced.</li>
        <li>The boundary can require human approval for a specific class of action.</li>
        <li>Every denial is a recorded fact, not a missing log line.</li>
      </ul>
      <p>
        This is not a new idea. It is how privileged access management works for humans. Agents made it urgent
        because the volume and variety of attempted actions exploded while the review surface stayed human-sized.
      </p>

      <h2>What the boundary must actually do</h2>
      <p>
        A proxy that forwards requests is not an enforcement boundary. To be one, it needs, in order:
      </p>
      <ul>
        <li><strong>Identity verification</strong> — signature, issuer, audience, expiry, revocation, agent status.</li>
        <li><strong>Tool resolution</strong> — the tool is registered and explicitly assigned to this agent.</li>
        <li><strong>Input validation</strong> — the arguments satisfy the tool&apos;s schema before any policy runs.</li>
        <li><strong>Deterministic policy</strong> — default deny, deny-overrides, versioned rules.</li>
        <li><strong>Security controls</strong> — secrets, PII, cross-tenant references, unsafe destinations.</li>
        <li><strong>Budget and rate limits</strong> — enforced transactionally, not best-effort.</li>
        <li><strong>Execution and audit</strong> — the side effect and its evidence are recorded together.</li>
      </ul>
      <p>
        If any step fails closed, the action does not happen. That is the whole property. Everything else —
        dashboards, charts, notifications — is downstream of it.
      </p>

      <h2>The uncomfortable part</h2>
      <p>
        The boundary only protects calls that cross it. If the agent still has a path to the database, the
        boundary is decoration. Removing that path is operational work: network policy, egress restrictions,
        deleting standing credentials, scoping service accounts. A product cannot do it for you, and any vendor
        claiming otherwise is describing a diagram rather than a deployment.
      </p>
      <p>
        That is why AgentTrust documents its trusted computing boundary instead of implying omniscience. The
        value is an honest, testable decision point — not a promise that no other path exists.
      </p>
    </Article>
  );
}
