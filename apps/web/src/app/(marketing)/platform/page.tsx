import type { Metadata } from "next";
import { Activity, Boxes, ClipboardCheck, Cloud, Code2, Fingerprint, Layers, Network, ScrollText, ShieldAlert, TestTube2, Wallet } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Platform" };

const modules = [
  { icon: Network, title: "AgentGateway", detail: "The enforcement boundary. Authenticates agents, evaluates policy and executes only allowed actions." },
  { icon: Fingerprint, title: "AgentIdentity", detail: "Machine identity with short-lived RS256 credentials and immediate revocation." },
  { icon: Layers, title: "AgentPolicy", detail: "Deterministic contextual authorization with versioned bundles and deny-overrides." },
  { icon: ShieldAlert, title: "AgentFirewall", detail: "Secrets, PII, suspicious parameters, SSRF and prompt-injection signals." },
  { icon: ClipboardCheck, title: "AgentApproval", detail: "Digest-bound human approvals with single-use tokens and separation of duties." },
  { icon: ScrollText, title: "AgentLedger", detail: "Hash-chained audit events, search, export and integrity verification." },
  { icon: TestTube2, title: "AgentTest", detail: "Security regression suites that run against the real decision engine." },
  { icon: Activity, title: "AgentObserve", detail: "Authorization and execution latency separately, plus decision analytics." },
  { icon: Wallet, title: "AgentBudget", detail: "Transactional reservations that stop concurrent requests from overspending." },
  { icon: Boxes, title: "AgentRegistry", detail: "Tool schemas, risk classification, destinations and versions." },
  { icon: Code2, title: "AgentSDK", detail: "Python, TypeScript, CLI and MCP adapters that cannot bypass the gateway." },
  { icon: Cloud, title: "AgentCloud", detail: "The hosted management surface. Self-hosting is supported first-class." },
];

export default function PlatformPage() {
  return (
    <>
      <ProductPage
        eyebrow="Platform"
        title="A control plane for agent identity, policy and accountability."
        description="AgentTrust is a modular monolith with a separately deployable enforcement gateway. One data model, one audit trail, one deterministic decision path."
        features={modules}
        bullets={[
          "One PostgreSQL schema with organization-scoped rows",
          "Gateway can be deployed next to your workloads",
          "Control plane owns identity, policy and approvals",
          "Background worker handles notifications and integrity checks",
          "OpenAPI documentation for every endpoint",
          "No paid AI provider required to run the demo",
        ]}
        sections={[
          { title: "Modular monolith", detail: "Twelve logical modules share one database and one transaction boundary. This avoids distributed-consistency bugs while keeping the gateway separately deployable." },
          { title: "Separate gateway", detail: "The gateway is the only component that executes protected tools. It fails closed when it cannot reach authoritative state." },
          { title: "Deterministic policy", detail: "Policy documents are versioned JSON evaluated by a deterministic engine. An LLM never makes the final authorization decision." },
          { title: "Honest boundaries", detail: "If a protected tool is directly reachable with its own credentials, the gateway cannot stop that path. The threat model documents this explicitly." },
        ]}
        note="Kubernetes manifests, SSO and a hosted multi-region control plane are planned, not implemented in this release."
      />
    </>
  );
}
