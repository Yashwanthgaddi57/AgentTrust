import type { Metadata } from "next";
import { Activity, AlertTriangle, BarChart3, Clock, FileSearch, LineChart, Radio, Search, Timer, Zap } from "lucide-react";

import { ProductPage } from "@/components/marketing/product-page";

export const metadata: Metadata = { title: "Observability" };

export default function ObservabilityPage() {
  return (
    <ProductPage
      eyebrow="Observability"
      title="See the decision, not just the request."
      description="Every authorization and execution is recorded with a correlation id, a policy version and separate latency measurements. Dashboard metrics are computed from those records."
      features={[
        { icon: Activity, title: "Request volume", detail: "Authorization decisions over time, split by ALLOW, DENY and REQUIRE_APPROVAL." },
        { icon: Timer, title: "Two latencies", detail: "Authorization latency and downstream execution latency are measured independently." },
        { icon: LineChart, title: "Percentiles", detail: "p50, p95 and p99 from observed values, with the sample count shown." },
        { icon: BarChart3, title: "Tool and rule rankings", detail: "Which tools are invoked most and which rules decide most often." },
        { icon: FileSearch, title: "Trace explorer", detail: "Follow a correlation id through request, decision, approval and execution." },
        { icon: AlertTriangle, title: "Incident signals", detail: "Security incidents are created from blocked high-risk controls." },
        { icon: Search, title: "Audit search", detail: "Filter by agent, decision, tool and time window." },
        { icon: Radio, title: "Live activity", detail: "The dashboard polls recent events and shows them as they land." },
        { icon: Zap, title: "OpenTelemetry", detail: "Structured JSON logs include correlation fields; OTLP export is configurable." },
      ]}
      bullets={[
        "Every KPI on the dashboard comes from persisted records",
        "No hardcoded statistics or placeholder charts",
        "Export audit data as CSV or JSON",
        "Credential-expiry alerts surface upcoming expirations",
        "Gateway error rate separated from policy denials",
      ]}
      sections={[
        { title: "Metrics are not benchmarks", detail: "Latency shown in the product is your environment's observed latency. AgentTrust does not claim a performance benchmark in this release." },
        { title: "Log hygiene", detail: "Logs contain correlation ids and redacted parameters. Secrets and full payloads are not logged." },
        { title: "Tracing", detail: "Correlation ids propagate from the SDK through the gateway to audit records. Full distributed trace export requires an OTLP collector." },
        { title: "Retention", detail: "Retention is configurable per plan. This release does not include automatic archival to cold storage." },
      ]}
      note="Dashboards show what was recorded. If a tool is called outside the gateway, it will not appear here — that is a property of the enforcement boundary, not a monitoring bug."
    />
  );
}
