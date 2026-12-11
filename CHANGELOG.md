# Changelog

All notable changes to this project are documented here. This project follows semantic versioning once it reaches a stable release; until then, minor versions may include breaking changes.

## 0.1.0 — 2026-12-04

First working release. Everything listed was implemented and, where noted, exercised by tests.

### Enforcement

- Separate FastAPI gateway with `/authorize` and `/execute`; execution only after ALLOW.
- Deterministic policy engine: default deny, deny-overrides, ALLOW/DENY/REQUIRE_APPROVAL.
- Versioned JSON policy bundles with validation, publish, rollback, simulation and comparison endpoints.
- Explicit per-agent tool allowlists; unassigned tools return an audited DENY.
- JSON Schema validation for tool arguments.
- Deterministic firewall controls for secrets, PII, cross-tenant markers, suspicious parameters and output scanning.
- Heuristic prompt-injection signals with configurable actions.
- Bounded HTTP executor with destination allowlists, DNS/SSRF checks, no redirects and response size limits.
- Idempotency keys, per-agent rate limits, bounded concurrency and circuit breakers.

### Identity and approvals

- Short-lived RS256 agent credentials with issuer, audience, expiry and jti validation.
- JWKS endpoint; immediate revocation via Redis and authoritative database state.
- Credential rotation and agent passports (signed internal identity documents).
- Digest-bound, single-use approval tokens; separation of duties for approvers.
- Revalidation of policy, budget and agent state at execution time.

### Budgets and audit

- Transactional budget reservations in integer minor units with per-request limits.
- Emergency spending stop and per-budget suspend/resume.
- Hash-chained audit events with sequence numbers, verification, search and CSV/JSON export.
- Security incidents, notifications and credential-expiry alerts.

### Platform

- Multi-tenant control plane: organizations, projects, environments, members, invitations and RBAC.
- Agent testing suites executed against the real evaluator with per-case results.
- Analytics computed from persisted records, with authorization and execution latency reported separately.
- Sandbox billing plans and plan changes (no payment processing).
- Admin endpoints for super administrators.
- Background worker for reservation cleanup, expiry notifications and audit-chain verification.

### Developers

- Python SDK with sync/async clients and OpenAI, LangGraph and generic adapters.
- TypeScript SDK for Node 18+.
- `agenttrust` CLI: login, agents, credentials, tools, policies, execute, approvals, audit and test runs.
- MCP stdio server exposing only authorized tools.
- Live enforcement proof: 27 checks covering allow, deny, approval, replay, revocation, tenant isolation and audit integrity.
- Playwright smoke tests for the homepage, live playground and demo login.

### Web

- Next.js marketing site with home, platform, agent security, identity, policy engine, AI gateway, testing, observability, SDK, integrations, docs, pricing, open source, security, about, contact, blog, changelog, status, privacy and terms pages.
- Public playground that calls the real deterministic evaluator.
- Dashboard with overview, agents, tools, policies, approvals, audit, playground, budgets, testing, incidents, settings and admin.
- Light/dark themes, collapsible sidebar, command palette, workspace switcher, notifications.

### Infrastructure

- Dockerfiles for web, control plane, gateway and worker.
- Docker Compose stack with PostgreSQL, Redis, migrations, key bootstrap and optional demo seed.
- GitHub Actions: Python unit/integration tests, live enforcement proof, web typecheck/build, container builds.

### Known gaps

- No SSO/SAML, SCIM or enforced MFA.
- No Kubernetes manifests or Helm chart.
- Webhook delivery to Slack/email is not implemented; notifications are in-app only.
- Audit retention is configured but archival/deletion jobs are not included.
- Tenant isolation is application-enforced; no database row-level security.
- No independent security audit or certification.
