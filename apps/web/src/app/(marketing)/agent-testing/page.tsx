import type { Metadata } from "next";
import { CheckCircle2, FileDown, FlaskConical, GitBranch, ListChecks, Repeat2, ShieldOff, Timer, Users } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Agent Testing" };

export default function AgentTestingPage() {
  return (
    <ProductPage
      eyebrow="Agent Testing"
      title="Prove the denial before you trust the deployment."
      description="AgentTest runs security regression cases against the real decision engine and records the actual decision next to the expected one. The score is a measured pass rate, not a confidence percentage."
      features={[
        { icon: ShieldOff, title: "Unauthorized tool requests", detail: "Verify that tools outside the allowlist are denied and never executed." },
        { icon: Timer, title: "Expired credentials", detail: "Mint a token that is already expired and confirm the gateway refuses it." },
        { icon: Repeat2, title: "Revoked credentials", detail: "Revoke mid-flight and confirm the next request is rejected." },
        { icon: Users, title: "Cross-tenant attempts", detail: "Reference another tenant's resource and confirm the firewall blocks it." },
        { icon: ListChecks, title: "Invalid parameters", detail: "Send schema-invalid payloads and confirm validation denies them." },
        { icon: GitBranch, title: "Regression suites", detail: "Re-run the same suite after a policy change and diff the results." },
        { icon: FlaskConical, title: "Synthetic targets", detail: "All demo tools are simulators; no external side effects occur." },
        { icon: FileDown, title: "Exportable reports", detail: "Download run results from the API for CI pipelines and reviews." },
        { icon: CheckCircle2, title: "Explicit scoring", detail: "passed / total from executed cases, with every mismatch visible." },
      ]}
      bullets={[
        "Suite and case editor in the dashboard",
        "Per-case expected decision and reason code",
        "Run history with pass/fail details",
        "CLI: agenttrust test run --suite <id> --json",
        "Safe by construction: no offensive scanning",
      ]}
      sections={[
        { title: "Test the engine, not a mock", detail: "Cases execute against the same evaluate_request pipeline the gateway uses. A passing test is evidence about the real decision path." },
        { title: "What is not covered", detail: "Approval replay, concurrent budget exhaustion and SSRF are covered by the automated pytest security suite, not by the generic case runner." },
        { title: "Scope", detail: "Tests run only against your own organization's synthetic tools and agents. AgentTrust does not provide unrestricted offensive scanning." },
        { title: "CI integration", detail: "Use JSON output and a non-zero exit code on failure to gate deployments on policy regressions." },
      ]}
      note="A high pass rate means the cases you wrote passed. It does not prove the absence of vulnerabilities."
    />
  );
}
