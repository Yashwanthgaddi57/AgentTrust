export type Decision = "ALLOW" | "DENY" | "REQUIRE_APPROVAL";

export interface User {
  id: string;
  email: string;
  full_name: string;
  email_verified: boolean;
  is_super_admin: boolean;
  mfa_enabled: boolean;
  created_at: string;
  last_login_at?: string | null;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: string;
  is_demo: boolean;
  role?: string;
  created_at?: string;
}

export interface Project {
  id: string;
  org_id: string;
  name: string;
  slug: string;
  description: string;
  created_at: string;
}

export interface Agent {
  id: string;
  org_id: string;
  project_id: string;
  name: string;
  description: string;
  owner_id?: string | null;
  agent_type: string;
  framework: string;
  environment: string;
  version: string;
  risk_classification: string;
  status: string;
  allowed_tools: string[];
  assigned_policies: string[];
  created_at: string;
  last_active_at?: string | null;
}

export interface Tool {
  id: string;
  org_id: string;
  project_id: string;
  name: string;
  description: string;
  tool_type: string;
  action: string;
  handler: string;
  endpoint: string;
  input_schema: Record<string, unknown>;
  output_schema: Record<string, unknown>;
  required_scopes: string[];
  risk_classification: string;
  data_classification: string;
  allowed_destinations: string[];
  timeout_ms: number;
  rate_limit_per_minute: number;
  status: string;
  version: string;
  created_at: string;
}

export interface PolicyRule {
  id: string;
  effect: Decision;
  priority?: number;
  reason_code?: string;
  description?: string;
  match?: "all" | "any";
  conditions: { field: string; op: string; value?: unknown }[];
}

export interface PolicyVersion {
  id: string;
  policy_id: string;
  version: string;
  is_published: boolean;
  conflict_resolution: string;
  changelog: string;
  created_at: string;
  rules?: PolicyRule[];
}

export interface Policy {
  id: string;
  org_id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  latest_version?: PolicyVersion;
  versions?: PolicyVersion[];
}

export interface Approval {
  id: string;
  org_id: string;
  project_id: string;
  agent_id: string;
  tool_id: string;
  tool_name: string;
  action: string;
  resource: string;
  parameters_redacted: Record<string, unknown>;
  parameters_digest: string;
  policy_version_id?: string | null;
  reason: string;
  status: string;
  required_approvals: number;
  approvals_received: number;
  expires_at: string;
  consumed_at?: string | null;
  created_at: string;
  decisions?: { decided_by: string; decision: string; reason: string; decided_at: string }[];
}

export interface AuditEvent {
  id: string;
  org_id: string;
  sequence: number;
  project_id?: string | null;
  agent_id?: string | null;
  user_id?: string | null;
  tool_id?: string | null;
  event_type: string;
  action: string;
  resource: string;
  parameters_redacted: Record<string, unknown>;
  decision: string;
  policy_version_id?: string | null;
  decision_reason: string;
  approval_id?: string | null;
  execution_status: string;
  correlation_id: string;
  request_id?: string | null;
  latency_ms: number;
  prev_hash: string;
  event_hash: string;
  created_at: string;
}

export interface Budget {
  id: string;
  org_id: string;
  scope_type: string;
  scope_id: string;
  period: string;
  limit_cents: number;
  currency: string;
  per_request_limit_cents: number;
  approval_threshold_cents: number;
  spent_cents: number;
  suspended: boolean;
  created_at: string;
}

export interface ApprovalAction {
  approval: Approval;
  decision: string;
  approval_token: string | null;
  note?: string | null;
}

export interface Overview {
  window_days: number;
  registered_agents: number;
  active_agents: number;
  protected_tools: number;
  total_authorization_requests: number;
  allowed_actions: number;
  denied_actions: number;
  approval_required_actions: number;
  pending_approvals: number;
  policy_violations: number;
  open_security_incidents: number;
  executions: number;
  execution_failures: number;
  gateway_error_rate: number;
  authorization_latency_ms: { p50: number; p95: number; p99: number; count: number };
  execution_latency_ms: { p50: number; p95: number; p99: number; count: number };
  usage_estimated_cents: number;
  note: string;
}

export interface TimeseriesPoint {
  date: string;
  ALLOW: number;
  DENY: number;
  REQUIRE_APPROVAL: number;
  total: number;
}

export interface Incident {
  id: string;
  org_id: string;
  project_id?: string | null;
  agent_id?: string | null;
  title: string;
  incident_type: string;
  severity: string;
  status: string;
  details_redacted: Record<string, unknown>;
  created_at: string;
  resolved_at?: string | null;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: string;
  read: boolean;
  created_at: string;
}

export interface TestSuite {
  id: string;
  name: string;
  description: string;
  cases: number;
  created_at: string;
}

export interface TestRunSummary {
  id: string;
  suite_id: string;
  status: string;
  total: number;
  passed: number;
  failed: number;
  started_at: string;
  finished_at?: string | null;
}

export interface GatewayStatus {
  kill_switch: boolean;
  active_agents: number;
  protected_tools: number;
  decisions_recorded: number;
  enforcement: string;
}
