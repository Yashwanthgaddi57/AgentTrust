import type { Metadata } from "next";

import { Article } from "@/components/marketing/article";

export const metadata: Metadata = { title: "Approvals that cannot be replayed" };

export default function ApprovalBindingPost() {
  return (
    <Article
      title="Approvals that cannot be replayed"
      date="December 2, 2026"
      readingTime="7 min read"
      summary="A human clicking approve is not a security control if the approved request can be swapped afterwards. Binding approval to a request digest is the difference."
    >
      <p>
        Human-in-the-loop approval is often implemented as a status flag: the request is pending, someone clicks
        approve, the request becomes executable. This is easy to build and almost useless. The window between
        &quot;approved&quot; and &quot;executed&quot; is where the interesting attacks live.
      </p>

      <h2>Three ways an approval leaks</h2>
      <ul>
        <li><strong>Parameter swap.</strong> A $50 purchase is approved; the agent retries with $50,000 and the same approval id.</li>
        <li><strong>Replay.</strong> One approval is reused for many executions.</li>
        <li><strong>Substitution.</strong> The approval is for tool A; the request executes tool B with the same approval id.</li>
      </ul>
      <p>
        Each of these is a missing binding. The approval must be a statement about a specific, immutable
        request — not a statement about an agent or a session.
      </p>

      <h2>Bind to a digest</h2>
      <p>
        When the engine returns <code>REQUIRE_APPROVAL</code>, the gateway canonicalizes the request — agent id,
        tool id, resource, arguments, policy version — and hashes it. The approval record stores that digest. On
        approval, the approver signs off on the digest, and the issued token embeds it.
      </p>
      <p>
        At execution, the gateway recomputes the digest from the live request and compares. Any difference is a
        denial, not a warning. Canonicalization matters: key order, number formatting and null handling must be
        deterministic, or legitimate requests fail and the team disables the check.
      </p>

      <h2>Single use, short lived, separate authority</h2>
      <p>
        A digest alone is not enough. The token must also be single-use (consumed atomically at execution),
        short-lived (expire quickly after approval), and issued to a principal that is not the requester when
        separation of duties is required. Otherwise the agent can approve itself and the human is decorative.
      </p>
      <ul>
        <li>Consume the token in the same transaction that records execution.</li>
        <li>Reject expired approvals and approvals for expired requests.</li>
        <li>Re-evaluate policy at execution — the policy may have changed since approval.</li>
        <li>Record the approver, the digest and the policy version in the audit event.</li>
      </ul>

      <h2>Revalidation is not paranoia</h2>
      <p>
        Approval is a point-in-time judgment. Between approval and execution, an agent can be revoked, a budget
        can be exhausted, a policy version can be rolled back, or a tool can be disabled. Revalidating at
        execution is how the system stays consistent with its own state.
      </p>
      <p>
        This is also why an <code>/authorize</code> response must never be treated as a reusable grant. It is an
        answer about a moment. The execute path re-asks the question.
      </p>

      <h2>The observable behavior</h2>
      <p>
        In the demo, a $750 purchase produces <code>REQUIRE_APPROVAL</code> and the tool is not executed.
        Approving it once allows exactly one identical execution. Replaying the approval returns a denial.
        Changing the amount and reusing the token returns a denial. Revoking the agent makes both fail. These
        are assertions in the live proof script, not screenshots.
      </p>
      <p>
        Approval flows are a user experience problem and a cryptographic one. Treating the approval as a
        reference to an immutable request — rather than a mood — is what makes the human decision meaningful.
      </p>
    </Article>
  );
}
