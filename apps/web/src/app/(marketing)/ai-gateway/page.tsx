import type { Metadata } from "next";
import { Ban, CircuitBoard, Clock, Gauge, KeyRound, RefreshCcw, Repeat, ServerCog, Timer } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "AI Gateway" };

export default function GatewayPage() {
  return (
    <ProductPage
      eyebrow="AI Gateway"
      title="The one place an agent's tool call is allowed to become a side effect."
      description="The gateway is a separate FastAPI service. It authenticates the agent, decides, and then executes through a controlled adapter using credentials the agent never sees."
      features={[
        { icon: KeyRound, title: "Agent authentication", detail: "RS256 verification with issuer, audience, expiry and revocation checks." },
        { icon: Ban, title: "Explicit allowlists", detail: "A tool must be registered and assigned to the agent before it can be called." },
        { icon: CircuitBoard, title: "Controlled executor", detail: "Synthetic tools and allowlisted HTTP proxies only. No shell execution." },
        { icon: ServerCog, title: "SSRF defences", detail: "Destination allowlists, DNS resolution checks and no redirect following." },
        { icon: Clock, title: "Timeouts & size limits", detail: "Per-tool timeouts, payload limits and response size caps." },
        { icon: Repeat, title: "Idempotency", detail: "Supply an idempotency key to make retries safe and return the original result." },
        { icon: RefreshCcw, title: "Circuit breakers", detail: "Repeated downstream failures open a circuit and fail fast." },
        { icon: Timer, title: "Rate limiting", detail: "Per-agent request limits backed by Redis with an in-process fallback." },
        { icon: Gauge, title: "Concurrency limits", detail: "Bounded execution concurrency keeps overload behaviour predictable." },
      ]}
      steps={[
        { title: "Verify", detail: "Credential signature, claims, expiry, revocation, agent status." },
        { title: "Authorize", detail: "Tool allowlist, schema, policy, firewall, budget." },
        { title: "Execute", detail: "Only on ALLOW. Scoped downstream credential, timeout, size cap." },
        { title: "Record", detail: "Execution record, usage and hash-chained audit event." },
      ]}
      bullets={[
        "Emergency kill switch denies every action for the organization",
        "Fail-closed when authoritative authorization is unavailable",
        "Structured decisions with reason codes and correlation ids",
        "Authorization latency reported separately from execution latency",
        "Denied actions return no tool result and are never executed",
      ]}
      sections={[
        { title: "Authorization is not a reusable permission", detail: "An /authorize response alone does not grant execution. The action must be performed through /execute, where the gateway re-checks state and performs the call." },
        { title: "Downstream credentials", detail: "Tool credentials are encrypted at rest and used only inside the gateway's executor. They are never returned to an agent." },
        { title: "What it cannot enforce", detail: "If an agent can reach a tool directly with its own credentials, the gateway is bypassed. Network policy and credential removal are required to complete the boundary." },
        { title: "Load behaviour", detail: "The gateway is asynchronous and bounded. Published latency figures are only valid for the measured environment; no benchmark is claimed here." },
      ]}
      note="The initial release executes synthetic (MOCK) tools and allowlisted HTTP destinations. Arbitrary agent-supplied URLs and shell commands are rejected by design."
    />
  );
}
