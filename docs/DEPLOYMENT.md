# Deployment

## Recommended topology

```
Internet
   │ TLS
   ▼
Reverse proxy ──▶ web (Next.js, :3000)
   │
   ├──────────▶ control plane (FastAPI, :8000)
   └──────────▶ gateway (FastAPI, :8080)  ◀── agent runtimes (private network)

control plane / gateway ──▶ PostgreSQL (private)
                        └─▶ Redis (private)
worker ──▶ PostgreSQL, Redis
```

The gateway must be reachable by agents and able to reach allowlisted tool destinations. It should not be reachable from the public internet.

## Environment variables

See `.env.example` for the full list. The important ones:

| Variable | Purpose | Production requirement |
| --- | --- | --- |
| `APP_ENV` | `development` or `production` | `production` |
| `APP_SECRET_KEY` | Signs user/refresh/approval tokens | Random, ≥ 32 chars, unique per deployment |
| `DATABASE_URL` | PostgreSQL DSN | Managed credentials, TLS if remote |
| `REDIS_URL` | Revocation/rate-limit/idempotency cache | Private network |
| `AGENT_TOKEN_PRIVATE_KEY_PEM` / `AGENT_TOKEN_PUBLIC_KEY_PEM` | RS256 agent signing key | Required directly or via reference |
| `AGENT_KEYS_FILE` | Dev key file fallback | Must be shared by control plane and gateway |
| `CREDENTIAL_ENCRYPTION_KEY` | Fernet key for tool credentials | Required |
| `DEMO_MODE` | Enables public demo endpoints and demo login | `false` |
| `FRONTEND_URL` | CORS allowed origin | Exact production origin |
| `GATEWAY_URL` | Gateway base URL used by the control plane | Internal URL |
| `GATEWAY_ALLOW_PRIVATE_EGRESS` | Allow private destinations in HTTP tools | Keep `false` |
| `WORKER_INTERVAL_SECONDS` | Worker poll interval | Default 60 |

`Settings.validate_for_startup()` refuses to boot in production when secrets are missing, demo mode is on, the default database credentials are present, or signing keys are absent.

**Key sharing:** control plane and gateway must use the same agent signing key. In Compose this is the `agent_keys` volume initialised by the `keys` service. In a manual deployment, set the PEM environment variables on both services. If they generate separate dev keys, every credential will be rejected with `CREDENTIAL_INVALID`.

## Docker Compose

```bash
cp .env.example .env      # replace secrets
docker compose up --build -d
docker compose --profile demo run --rm seed
```

Services:

- `postgres`, `redis` — stateful dependencies with health checks
- `migrate` — runs `alembic upgrade head` once
- `keys` — generates the shared RSA key pair into the `agent_keys` volume
- `seed` — optional demo data (`--profile demo`)
- `control-plane`, `gateway`, `worker`, `web`

For production, do not use the Compose defaults. Use your orchestrator's secret injection and set `APP_ENV=production`, `DEMO_MODE=false`, and real key material.

## Kubernetes

Manifests and Helm charts are **not included**. The services are stateless apart from the shared key file; a production deployment needs:

- a Secret for signing keys and `APP_SECRET_KEY`,
- a migration Job running Alembic,
- Deployments for web, control plane, gateway and worker,
- a Service + NetworkPolicy for the gateway,
- managed PostgreSQL and Redis,
- liveness/readiness probes using `/health` and `/ready`.

## Scaling

- **Gateway**: stateless; scale horizontally. Redis-backed rate limits and idempotency are shared across replicas. The in-process fallback is not shared — always configure Redis.
- **Control plane**: stateless; scale horizontally behind a load balancer.
- **Worker**: jobs are idempotent but there is no leader election. Run one replica, or accept duplicated (deduplicated) notifications.
- **Database**: size for audit and authorization tables; add retention/archival jobs. Automatic archival is not implemented.

## Backups and retention

Back up PostgreSQL on a schedule and test restores. Redis is a cache and can be lost without losing authoritative state.

Audit retention is configured per plan (7/90/365 days or custom), but this release does not run automatic deletion or cold-storage archival. Implement a scheduled job appropriate to your obligations.

## TLS and headers

Terminate TLS at the proxy. The APIs set `x-content-type-options`, `x-frame-options`, `referrer-policy` and `permissions-policy`. CORS is restricted to `FRONTEND_URL`. The web app should also receive HSTS at the proxy; it is not set by the app.

## Health checks

- Control plane: `GET /health`, `GET /ready` (database required, Redis reported)
- Gateway: `GET /health`, `GET /ready`
- Web: `GET /` (static) — use a real HTTP check

A gateway that cannot reach the database fails closed: it does not evaluate policy from stale cache and allow requests.

## Observability

- JSON logs include request/correlation ids and redacted parameters.
- Authorization and execution latency are stored separately.
- `OTEL_EXPORTER_OTLP_ENDPOINT` is configurable; full trace export requires an OTLP collector.
- Admin endpoints expose database/Redis health and job status for super administrators.

## Demo mode

`DEMO_MODE=true` enables:

- `POST /api/v1/auth/demo-login`
- public `/api/v1/demo/scenario` and `/api/v1/demo/evaluate` with a per-IP rate limit
- returning password-reset tokens in API responses (no email provider is configured)

Never enable demo mode on a network you do not control.

## Manual production checklist

- [ ] `APP_ENV=production`, `DEMO_MODE=false`
- [ ] Secrets injected from a secret manager, not files in the image
- [ ] Signing PEM identical on control plane and gateway
- [ ] TLS and HSTS at the proxy
- [ ] PostgreSQL/Redis private, backed up, monitored
- [ ] Gateway egress restricted; `GATEWAY_ALLOW_PRIVATE_EGRESS=false`
- [ ] Demo data removed (`python database/seeds/seed.py --reset` only affects the demo org)
- [ ] Alerting on `CREDENTIAL_INVALID`, DENY spikes and audit verification failures
- [ ] Audit export/anchoring configured externally
- [ ] Security suites and the live proof run against the deployed version
