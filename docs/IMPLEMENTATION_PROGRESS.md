# Implementation progress

Last updated: 2026-12-04. This file separates what is verified from what is merely present in the repository.

## Verified by automated tests or a live run

| Area | Evidence |
| --- | --- |
| Default deny, deny-overrides, approval precedence, operators, validation | `tests/unit/test_policy_engine.py` |
| Firewall signals, aggregation and redaction | `tests/unit/test_firewall_and_redaction.py` |
| Agent/access/approval token binding and tampering rejection | `tests/unit/test_tokens.py` |
| Tenant isolation, policy simulation, approvals, budgets, audit chain, revocation | `tests/integration/test_control_plane.py` (against the real FastAPI app on SQLite) |
| Live enforcement: deny never executes, approval replay, modified request, revocation, isolation | `scripts/e2e_proof.py` — **27/27 passed** against running services |
| Web typecheck and production build | `npm run typecheck`, `npm run build` — 42 routes built |
| Web pages return 200 | `/`, `/platform`, `/pricing`, `/docs`, `/login`, `/register`, `/status`, `/security`, blog post, `/dashboard` |
| Dashboard API integration | demo session returned 200 for overview, timeseries, agents, tools, policies, approvals, audit, budgets, test suites, incidents |
| Python SDK | 6 pytest tests |
| TypeScript SDK | 3 node tests |
| MCP server | 4 tests; live `tools/list` and `tools/call` through the gateway |
| CLI | login, agents, credentials, tools, policies, execute, approvals, audit, test run verified manually |
| Worker | one cycle executed against the seeded database (0 actions needed) |
| Browser smoke | Playwright — **3/3 passed** (homepage, live playground decision, demo login to dashboard) |

## Implemented, not independently verified

- Docker Compose stack builds and runs (compose configuration validates; images are built in CI, not yet deployed end to end).
- HTTP tool executor with SSRF controls: unit-level destination checks exist; no live external HTTP tool is exercised in the demo.
- Circuit breaker and per-agent rate limiting: code paths exist; behaviour under sustained failure was not load-tested.
- OpenTelemetry export: configurable endpoint, no collector tested.
- Audit CSV/JSON export: endpoint implemented; download path exercised manually in the dashboard code, not covered by an automated test.
- Agent passport issuance and signature verification: endpoint implemented; no automated test.
- Invitations and role changes: implemented; covered indirectly by permission checks, not a dedicated test.
- Admin endpoints: implemented; require a super-admin account not present in the demo seed.

## Partial

| Area | What is missing |
| --- | --- |
| Notifications | In-app only; email and Slack webhook delivery are stubs |
| Billing | Sandbox plan changes only; no payment provider, invoices or tax |
| Audit retention | Configured per plan; no archival or deletion job |
| SSO / MFA | OAuth start returns a clear "not configured" error; no SAML/SCIM |
| Audit anchoring | Chain verification only; no external WORM checkpoint |
| Tenant isolation | Application-enforced; no PostgreSQL row-level security |
| Dashboard auth | Access tokens in `localStorage`; no HttpOnly cookie flow |
| Password reset | Token generation exists; no email delivery (demo returns the token) |

## Not implemented

- Kubernetes manifests or Helm chart
- SSO/SAML, SCIM provisioning, enforced MFA
- Real payment processing or invoicing
- Slack/email webhook delivery
- Automatic audit archival to cold storage
- OPA/Cedar adapter
- Multi-region or HA control plane
- Independent security audit, penetration test or certification
- Public package publication (SDKs are installed from source)

## Design decisions that limit scope

- **No LLM in the decision path.** This is intentional and will not change.
- **Built-in policy evaluator.** Keeps the gateway self-contained; external policy engines remain a future adapter.
- **Modular monolith.** The control plane is one deployable service; the gateway is separate because it is on the enforcement path.
- **Demo tools are simulators.** No real payments, messages or infrastructure changes occur. The HTTP executor exists but is not used by the demo.

## Next engineering work

1. Extend the Playwright suite to agent creation and the full approval flow.
2. Dedicated tests for approval digest edge cases and budget concurrency on PostgreSQL.
3. External audit checkpointing (signed head hash export).
4. HttpOnly cookie sessions and CSRF protection for the dashboard.
5. Database row-level security as defence in depth.
6. Helm chart and Kubernetes network policies.
7. SSO and organization-level MFA enforcement.
8. Real notification transport with retry/backoff.
