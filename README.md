# AgentTrust

**Your AI Agents Can Act. Make Sure They Act Safely.**

AgentTrust is an open-source security and authorization layer for autonomous AI agents. It gives agents a verifiable identity, enforces deterministic policy on every protected tool call, requires human approval for sensitive actions, and records a hash-chained audit trail.

The core property is simple: **a denied action never reaches the protected tool**. A model can propose anything; the gateway decides what may happen.

- Marketing site + dashboard: `apps/web`
- Control plane API: `apps/control-plane`
- Enforcement gateway: `apps/gateway`
- Background worker: `apps/worker`
- Shared core (models, policy engine, enforcement): `packages/core`

## Status

This is a working **0.1.0** implementation, not a certified product.

- Deterministic enforcement is implemented and exercised against a live gateway.
- The repository contains **39 Python tests** (unit + integration) and a **27-check live end-to-end proof** (`scripts/e2e_proof.py`).
- The Python SDK, TypeScript SDK, CLI and MCP server have their own tests.
- Three Playwright browser tests cover the homepage, the live playground and demo login.
- AgentTrust has **not** been independently audited, penetration-tested or certified (no SOC 2 / ISO 27001).
- No customers, funding, revenue, uptime or benchmark numbers are claimed anywhere in this repository.

## What it does

| Capability | Behavior |
| --- | --- |
| Agent identity | Short-lived RS256 credentials with issuer/audience/revocation checks and a JWKS endpoint |
| Runtime authorization | Separate gateway; default deny; deny overrides allow; three outcomes (ALLOW / DENY / REQUIRE_APPROVAL) |
| Policy engine | Versioned deterministic JSON rules; publish, roll back, simulate, diff |
| Tool control | Explicit per-agent tool allowlists, JSON Schema validation, bounded HTTP executor with SSRF checks |
| Human approval | Digest-bound, single-use approval tokens; argument changes invalidate the approval |
| Budgets | Transactional reservations in integer minor units; per-request limits; emergency stop |
| Firewall | Secrets, PII, cross-tenant markers, suspicious parameters, prompt-injection **signals** |
| Audit | Hash-chained events with verification, search and CSV/JSON export |
| Testing | Security regression suites executed against the real evaluator |
| Observability | Decision analytics and separately measured authorization/execution latency |
| Developers | Python + TypeScript SDKs, CLI, MCP server, OpenAI and LangGraph adapters |

## Quick start (Docker)

Requires Docker with Compose v2.

```bash
cp .env.example .env
# Change APP_SECRET_KEY and any other placeholder before sharing the stack.

docker compose up --build -d
docker compose --profile demo run --rm seed
```

Open <http://localhost:3000>.

- Demo login: `demo@agenttrust.dev` / `DemoPassw0rd!2026`
- Control plane: <http://localhost:8000/docs>
- Gateway: <http://localhost:8080/health>

The `seed` service creates a synthetic organization with five agents, seven simulated tools, five published policies, budgets, a test suite and one synthetic incident. No real payments, emails or customer data are involved.

## Quick start (local)

Requirements: Python 3.12, Node 20+, PostgreSQL 16, Redis 7.

```bash
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate

pip install -e packages/core -e apps/control-plane -e apps/gateway -e apps/worker
pip install -e packages/python-sdk -e packages/cli -e integrations/mcp
pip install alembic pytest pytest-asyncio

cp .env.example .env                 # edit DATABASE_URL / REDIS_URL if needed

cd database && alembic upgrade head && cd ..
python database/seeds/seed.py

uvicorn agenttrust_control_plane.main:app --host 127.0.0.1 --port 8000 &
uvicorn agenttrust_gateway.main:app --host 127.0.0.1 --port 8080 &
python -m agenttrust_worker.main &

cd apps/web && npm install && npm run dev
```

Run both API services **from the repository root** so they share `./data/agent_keys.json`. If you start them from different working directories, set `AGENT_KEYS_FILE` to the same absolute path for both; otherwise the gateway cannot verify credentials minted by the control plane.

## Verify it yourself

```bash
# Unit + integration (temporary SQLite; no external services)
python -m pytest

# Live enforcement proof (requires migrated, seeded services on :8000 / :8080)
python scripts/e2e_proof.py

# Web
cd apps/web && npm run typecheck && npm run build

# Browser smoke (requires the built web app and both APIs running)
cd apps/web && npx playwright test
```

The live proof verifies, among other things:

- ALLOW executes; production infrastructure changes are DENIED and never executed
- unassigned tools are denied; support exports are denied
- a $750 purchase returns REQUIRE_APPROVAL and does not execute
- approval issues a single-use token; replay is rejected
- modifying the request invalidates the approval
- a revoked credential is rejected immediately
- a foreign organization id returns 404
- the audit chain recomputes successfully

## Architecture

```
Agent ──credential──▶ Enforcement Gateway ──▶ decision ──▶ executor ──▶ protected tool
                          │  authn · tool allowlist · schema
                          │  firewall · budget · deterministic policy
                          ▼
                    PostgreSQL + Redis
                          ▲
Control plane ────────────┘   identity, policy, approvals, audit, analytics
Worker                          reservation cleanup, expiry alerts, chain checks
Web                             marketing site + dashboard
```

The platform is a modular monolith for the control plane, with the gateway as a separately deployable enforcement service. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Security boundary

AgentTrust protects actions that go **through the gateway**. It cannot protect:

- a tool that remains directly reachable by an agent with its own credentials,
- an agent host with unrestricted network egress,
- a compromised control plane or signing key,
- users who approve malicious requests.

Prompt-injection and PII detection are heuristics with false positives and false negatives. The gateway is one layer in a defence-in-depth program, not a replacement for network policy, secret management or code review.

The audit hash chain detects tampering but does not prevent a privileged attacker from rewriting the whole chain. See the threat model for the exact assumptions and limitations.

## Repository layout

```
apps/
  control-plane/   FastAPI management API
  gateway/         FastAPI enforcement service
  worker/          background maintenance jobs
  web/             Next.js marketing site + dashboard
packages/
  core/            models, policy engine, enforcement, audit, crypto
  python-sdk/      agenttrust-sdk
  typescript-sdk/  @agenttrust/sdk
  cli/             agenttrust CLI
integrations/
  mcp/             MCP stdio server
  openai/          OpenAI tool adapter
  langgraph/       LangGraph adapter
database/          Alembic migration + synthetic seed
docs/              architecture, threat model, deployment, market notes
tests/             pytest unit, integration and security suites
scripts/           live end-to-end proof
infrastructure/    container definitions
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Threat model](docs/THREAT_MODEL.md)
- [Security policy](docs/SECURITY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Market validation notes](docs/MARKET_VALIDATION.md)
- [Implementation progress](docs/IMPLEMENTATION_PROGRESS.md)
- [Contributing](docs/CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## License

Apache License 2.0. See [LICENSE](LICENSE). The software is provided without warranties; see the license for the full disclaimer.
