# Security policy

## Supported versions

Only the latest commit on the `main` branch receives security fixes. There are no LTS branches or backports at this stage.

## Reporting a vulnerability

**Do not open a public issue for an unpatched vulnerability.**

Send a private report to the maintainers with:

- affected component and version/commit,
- a minimal reproduction or proof of concept,
- impact and the preconditions required,
- any suggested remediation.

The repository contains a placeholder address (`security@example.com`) in the marketing pages. Replace it with a monitored address before publishing a deployment. This project does not currently offer a bug bounty or a guaranteed response SLA; reports are handled on a best-effort basis.

Please do not include production credentials, customer data or third-party systems in a report.

## Scope

In scope:

- the enforcement gateway and authorization pipeline,
- policy evaluation semantics,
- approval digest binding and token handling,
- tenant isolation in the control plane,
- credential issuance, verification and revocation,
- audit chain verification,
- the HTTP tool executor and SSRF controls,
- the web application's authentication handling.

Out of scope for this repository's security process:

- vulnerabilities in PostgreSQL, Redis, the operating system or a reverse proxy,
- deployments that expose the services without TLS,
- attacks that require an already-compromised control plane or signing key,
- destructive testing against systems you do not own.

## Security properties with tests

The following are covered by automated tests or the live end-to-end proof:

- default deny and deny-overrides,
- unassigned tools never execute,
- approval replay rejection,
- modified requests cannot reuse an approval,
- revoked credentials are rejected on the next request,
- foreign organization ids are rejected,
- audit chain recomputation,
- budget per-request denial.

See `tests/` and `scripts/e2e_proof.py`.

## Hardening checklist

Before exposing an AgentTrust deployment:

1. Replace `APP_SECRET_KEY`, `CREDENTIAL_ENCRYPTION_KEY` and every demo password.
2. Set `APP_ENV=production` and `DEMO_MODE=false`; startup will then require explicit signing keys.
3. Terminate TLS in front of the web app and both APIs.
4. Restrict egress so tools are reachable only through the gateway.
5. Remove standing downstream credentials from agent runtimes.
6. Do not expose PostgreSQL or Redis to untrusted networks.
7. Enable database backups and test a restore.
8. Put the audit head hash in external append-only storage (not implemented in-app).
9. Review the firewall actions and approval thresholds for your risk tolerance.
10. Run the security regression suites after every policy change.

## Known limitations

See [THREAT_MODEL.md](THREAT_MODEL.md). The most important:

- the gateway only protects actions routed through it,
- prompt-injection detection is heuristic,
- the audit chain is not externally anchored,
- tenant isolation is application-enforced (no row-level security),
- the dashboard stores tokens in `localStorage`,
- this project has not been independently audited or certified.
