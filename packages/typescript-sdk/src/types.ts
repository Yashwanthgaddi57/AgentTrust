export type Decision = "ALLOW" | "DENY" | "REQUIRE_APPROVAL";

export type ExecutionStatus = "NOT_EXECUTED" | "EXECUTED" | "FAILED" | "PENDING_APPROVAL";

export interface FirewallAction {
  control: string;
  action: string;
  reason_code: string;
  description?: string;
  field?: string;
}

export interface DecisionResult {
  request_id: string;
  correlation_id: string;
  decision: Decision;
  reason_code: string;
  reason: string;
  policy_version?: string | null;
  policy_version_id?: string | null;
  matched_rule_id?: string | null;
  approval_id?: string | null;
  execution_status: ExecutionStatus;
  firewall_actions: FirewallAction[];
  latency_ms: number;
}

export interface ExecutionResult extends DecisionResult {
  result?: unknown;
  simulated?: boolean;
  executed_at?: string | null;
  error_code?: string | null;
  idempotent_replay?: boolean;
}

export interface ToolInfo {
  name: string;
  description: string;
  action: string;
  risk: string;
  data_classification: string;
  input_schema: Record<string, unknown>;
  required_scopes: string[];
}

export interface ExecuteParams {
  tool: string;
  arguments?: Record<string, unknown>;
  idempotencyKey?: string;
  approvalToken?: string;
  correlationId?: string;
  resource?: string;
  action?: string;
  requestedAmountCents?: number;
}

export interface AuthorizeParams {
  tool: string;
  arguments?: Record<string, unknown>;
  correlationId?: string;
  resource?: string;
  action?: string;
}

export interface AgentTrustOptions {
  gatewayUrl: string;
  apiKey: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}
