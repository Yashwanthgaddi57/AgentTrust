import { Badge } from "@/components/ui/badge";
import type { Decision } from "@/lib/types";

export function DecisionBadge({ decision }: { decision: string }) {
  const variant =
    decision === "ALLOW" || decision === "APPROVED"
      ? "success"
      : decision === "DENY" || decision === "REJECTED"
        ? "danger"
        : decision === "REQUIRE_APPROVAL" || decision === "PENDING"
          ? "warning"
          : decision === "ERROR" || decision === "FAILED"
            ? "danger"
            : "secondary";
  return (
    <Badge variant={variant} className="font-mono text-[10px]">
      {decision || "—"}
    </Badge>
  );
}

export function decisionToTone(decision: Decision | string): "success" | "danger" | "warning" | "secondary" {
  if (decision === "ALLOW") return "success";
  if (decision === "DENY") return "danger";
  if (decision === "REQUIRE_APPROVAL") return "warning";
  return "secondary";
}
