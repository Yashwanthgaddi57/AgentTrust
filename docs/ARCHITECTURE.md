# Architecture

## Goals

1. **Enforcement, not observation.** A denied action must not reach the tool.
2. **Deterministic decisions.** The same request and policy version always produce the same outcome.
3. **Auditability.** Every decision records why it happened, which rules and policy version were used, and whether anything executed.
4. **Multi-tenancy by construction.** Organization identity comes from the authenticated principal, not from client-supplied parameters.
5. **A small, inspectable core.** No external policy dependency in the hot path for v1.

## Services

| Component | Responsibility | Deployable separately |
| --- | --- | --- |
| Web (`apps/web`) | Marketing site, dashboard, playground UI | Yes |
| Control plane (`apps/control-plane`) | Users, organizations, agents, tools, policies, approvals, budgets, audit queries, analytics | Yes |
| Gateway (`apps/gateway`) | Authenticates agents, authorizes, executes protected tools, writes decisions | Yes |
| Worker (`apps/worker`) | Releases expired reservations, creates expiry notifications, verifies audit chains | Yes |
| PostgreSQL | System of record | Managed |
| Redis | Revocation cache, rate limits, idempotency, circuit state | Managed |

The control plane and gateway share `packages/core`; there is no network call between them on the authorization path. The gateway reads policy versions and agent state directly from PostgreSQL, which keeps the decision path short and avoids a distributed transaction between services.

## Request path

```
Agent runtime
  │  Authorization: Bearer <RS256 agent credential>
  ▼
Gateway /api/v1/gateway/execute
  1. verify signature, issuer, audience, expiry, jti, revocation, agent status
  2. verify scopes cover the tool
  3. resolve the tool; deny if unknown/disabled/not assigned
  4. validate arguments against the tool JSON Schema
  5. build a typed context (agent, organization, project, environment, tool,
     resource, params, spending, time)
  6. run deterministic firewall controls; aggregate BLOCK > APPROVAL > REDACT > LOG
  7. check and (if executing) transactionally reserve budget
  8. evaluate the published policy bundle from PostgreSQL
  9. combine: deny wins; firewall block wins; approval if either requires it
 10. ALLOW → execute through the bounded executor, scan output, settle reservation
     DENY / REQUIRE_APPROVAL → never call the handler
 11. write authorization decision, execution record and hash-chained audit event
```

`/authorize` returns a decision without executing. It is not a reusable permission: `/execute` re-validates everything, including approvals and budget state.

## Data model (main entities)

- `users`, `user_sessions`, `organizations`, `organization_members`, `roles`, `permissions`
- `projects`, `environments`
- `agents`, `agent_credentials`, `agent_identity_certificates`, `agent_tool_assignments`
- `tools`, `tool_versions`, `tool_credentials`
- `policies`, `policy_versions`, `policy_assignments`
- `authorization_requests`, `authorization_decisions`
- `execution_records`, `approval_requests`, `approval_decisions`
- `budgets`, `budget_reservations`, `usage_records`
- `audit_events`, `security_incidents`, `security_alerts`, `notifications`
- `test_suites`, `test_cases`, `test_runs`, `test_results`
- `plans`, `subscriptions`, `billing_events`, `background_jobs`, `platform_settings`

Every tenant-scoped row carries `org_id`. API queries filter by the authenticated membership; cross-tenant ids return 404 rather than leaking existence.

## Policy engine

Policies are JSON arrays of rules:

```json
{
  "id": "approval-high-value-purchase",
  "effect": "REQUIRE_APPROVAL",
  "priority": 80,
  "reason_code": "SPENDING_LIMIT_EXCEEDED",
  "match": "all",
  "conditions": [
    { "field": "tool.name", "op": "eq", "value": "create_purchase_order" },
    { "field": "params.amount", "op": "gt", "value": 500 }
  ]
}
```

Semantics, in order:

1. Any matching `DENY` wins, regardless of priority.
2. Otherwise `REQUIRE_APPROVAL` wins over `ALLOW`.
3. Among rules with the same effect, highest priority decides the reported reason; rule id breaks ties deterministically.
4. No match → `DENY` (`DEFAULT_DENY`).
5. An empty bundle → `DENY`; the gateway does not fall back to allow.

Rules are validated before save and before publish. Malformed rules are skipped defensively at evaluation time, but a valid deny still wins.

**Why not OPA/Cedar?** Avoiding an external dependency in the hot path simplified the first release and keeps the decision reproducible. The document format is stable; an adapter is a future integration. The engine is the authoritative decision maker either way.

## Approvals

A `REQUIRE_APPROVAL` decision creates an `approval_requests` row containing:

- agent, tool, action, resource
- redacted parameters and a SHA-256 **digest** over the canonical request
- policy version that produced the decision
- expiry, required approvals, status

Approval verifies separation of duties, then issues an HS256 token whose claims bind approval id, org, agent, tool, digest and expiry. The token hash is stored; the raw token is returned once.

At execution the gateway recomputes the digest from the live request and compares it to the token. Tokens are consumed atomically, so replay fails. Changing any argument produces a digest mismatch and a denial.

## Budgets

Budgets are scoped to an organization, project, agent or tool and have a daily or monthly period. Amounts are integer minor units (cents).

`reserve_budget` locks the budget row (`SELECT … FOR UPDATE`), checks the per-request limit and available balance (limit − spent − active reservations), then inserts a reservation with a five-minute expiry. Settlement consumes the reservation and increments spend; failure or approval release marks it released. The worker releases abandoned reservations. See `docs/THREAT_MODEL.md` for the SQLite limitation (row locks are not enforced by SQLite; production uses PostgreSQL).

## Audit

Each event stores `sequence`, `prev_hash`, `event_hash` and a canonical payload. `event_hash = SHA256(prev_hash | canonical_json(payload))`. The first event links to a zero hash.

Verification recomputes the chain and reports the first divergence. It detects offline edits but not a privileged rewrite of the entire table. Anchoring the head hash in external WORM storage is documented as a hardening step, not implemented.

## Identity and keys

- Agent credentials: RS256 JWT, `typ=agent`, `aud=agenttrust-gateway`, short TTL, unique `jti`.
- Key source: explicit PEM env vars → `AGENT_KEYS_FILE` → generated dev key pair.
- Production startup refuses to run without explicit signing keys (`validate_for_startup`).
- Control plane and gateway must share the same key material. In Docker this is a named volume; see `docker-compose.yml`.
- Revocation: Redis deny-list for speed; database `revoked_at` is authoritative.

## Web

Next.js App Router with a marketing route group and an authenticated app route group. Server state is managed with TanStack Query; forms are local state with explicit validation. Authentication tokens are stored in `localStorage` — a deliberate tradeoff documented in the threat model. The backend enforces authorization independently of the UI.

## Known architectural limitations

- No database row-level security; isolation is enforced in application queries.
- No outbox/event bus; notifications are written in the same transaction as the decision.
- Billing is sandbox only; no payment provider is integrated.
- Webhook delivery, SSO and Kubernetes manifests are not implemented.
- The worker is a single polling loop with no leader election. Running multiple replicas is safe for its idempotent jobs but not currently coordinated.
