import type { Metadata } from "next";
import { AlertTriangle, Ban, Fingerprint, Lock, ScanEye, ShieldAlert, Sparkles, Users } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Agent Security" };

export default function AgentSecurityPage() {
  return (
    <ProductPage
      eyebrow="Agent Security"
      title="Security controls that run before the side effect."
      description="Secrets scanning is not enough when the agent itself holds the capability. AgentTrust evaluates the request, the resource and the context before a protected tool runs."
      features={[
        { icon: Ban, title: "Default deny", detail: "An unmatched request is denied. There is no implicit allow path." },
        { icon: ShieldAlert, title: "Deterministic firewall", detail: "Secrets, PII, path traversal, shell metacharacters and cross-tenant markers are detected deterministically." },
        { icon: ScanEye, title: "Prompt-injection signals", detail: "Heuristics raise a signal and can block or escalate. They are not treated as a complete defence." },
        { icon: Lock, title: "SSRF protection", detail: "HTTP tools may only call pre-registered destinations; resolved private, loopback and metadata addresses are refused." },
        { icon: Fingerprint, title: "Credential checks", detail: "Expiry, revocation, issuer, audience and agent status are verified on every call." },
        { icon: Users, title: "Cross-tenant prevention", detail: "Tenant identity is derived from the authenticated agent and organization, never from client input." },
      ]}
      steps={[
        { title: "Authenticate", detail: "Verify the agent credential and its revocation status." },
        { title: "Resolve", detail: "Load the registered tool and confirm the explicit allowlist." },
        { title: "Inspect", detail: "Validate parameters and run deterministic security controls." },
        { title: "Decide", detail: "Evaluate the policy; deny wins; otherwise record and enforce." },
      ]}
      bullets={[
        "Configurable response per control: allow, block, redact, require approval or log",
        "Tool output is re-scanned before it is returned to the agent",
        "Denied requests are recorded with a reason code and correlation id",
        "Emergency kill switch denies every request for an organization",
      ]}
      sections={[
        { title: "False positives are real", detail: "PII and secret regexes can misfire on legitimate payloads. Every control has a configurable action so teams can tune it rather than disable the gateway." },
        { title: "Prompt injection is unsolved", detail: "Heuristic detection has false negatives. Authorization stays deterministic and independent of any classifier." },
        { title: "No security claims without evidence", detail: "AgentTrust does not claim complete attack prevention or certification. The threat model lists residual risks and open gaps." },
        { title: "Secure transport", detail: "Deploy behind TLS. The API restricts CORS to the configured frontend origin and sets defensive headers." },
      ]}
      note="Regex-based secret detection is best-effort. Encoded or split secrets may pass. Treat the gateway as one layer of a defence-in-depth program."
    />
  );
}
