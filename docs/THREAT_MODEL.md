# Threat model

This document describes what AgentTrust protects, against whom, and where the boundary ends. It is intentionally conservative. Nothing here is a certification or a claim of complete protection.

## Assets

1. Protected tool capabilities (payments, email, infrastructure, data access).
2. Downstream credentials held by the gateway.
3. Agent signing keys and user session secrets.
4. Policy definitions and their published versions.
5. Audit records and approval history.
6. Tenant data in PostgreSQL and cached revocation state in Redis.

## Trust boundaries

```
┌─────────────────────── untrusted ───────────────────────┐
│ Agent runtime, model output, tool arguments, tool output │
└──────────────────────────┬───────────────────────────────┘
                           │ credentials + request
┌──────────────────────────▼───────────────────────────────┐
│ Enforcement gateway (trusted computing base)             │
│  signature verification, policy, firewall, budget,       │
│  approval validation, executor                           │
└──────────────────────────┬───────────────────────────────┘
                           │ scoped downstream credentials
┌──────────────────────────▼───────────────────────────────┐
│ Protected tools / downstream APIs                        │
└──────────────────────────────────────────────────────────┘

Control plane (trusted): identity, policy authoring, approvals, audit query
PostgreSQL / Redis (trusted): system of record and caches
Browser (semi-trusted): displays data; never the authorization authority
```

The gateway and control plane are trusted. A compromise of either, or of the database and signing key, defeats the guarantees.

## Attacker capabilities considered

- **A manipulated agent**: prompt injection, malicious tool output, a compromised agent process, or an agent using its credential outside the intended runtime.
- **A malicious or careless tenant user**: another organization's member attempting cross-tenant access, or a low-privilege member attempting privileged operations.
- **A network attacker**: attempts to reach internal destinations through the HTTP tool executor (SSRF), replay captured approval tokens, or reuse stale credentials.
- **An operator error**: publishing an over-permissive policy, disabling a control, or misconfiguring a budget.
- **A database attacker with read/write access**: attempts to alter audit history. (Partially out of scope; see limitations.)

## Threats and mitigations

| # | Threat | Mitigation | Residual risk |
| --- | --- | --- | --- |
| T1 | Agent calls a tool it was never granted | Explicit per-agent tool allowlist; unassigned tools return an audited DENY | A tool reachable outside the gateway bypasses this |
| T2 | Policy accidentally allows a dangerous action | Default deny; deny overrides; versioning; simulation; validation; regression suites | Authors can still publish a bad rule; approvals should gate high-risk classes |
| T3 | Stolen agent credential | Short TTL; issuer/audience/expiry checks; revocation checked against Redis and DB; agent status | A stolen token works until expiry/revocation; bind agents to workloads and rotate |
| T4 | Replay of an approval | Single-use token consumed atomically; digest binding; expiry | An attacker who also possesses the token before first use can race the legitimate execution |
| T5 | Approval reuse for a modified request | SHA-256 digest over canonical agent/tool/resource/arguments/policy version; mismatch denies | None known within the gateway boundary |
| T6 | Concurrent requests exceed a budget | Transactional row lock and reservation; per-request limits; emergency stop | SQLite does not enforce row locks (tests only); production must use PostgreSQL |
| T7 | Cross-tenant data access | `org_id` derived from authenticated membership; foreign ids return 404; regression tests | No database row-level security; an application query bug could leak data |
| T8 | SSRF through HTTP tools | Destination allowlist; scheme/host checks; DNS resolution rejects private/loopback/link-local; no redirects; response size cap | DNS rebinding is mitigated by re-resolution but not formally proven; keep egress restricted |
| T9 | Secrets in agent parameters | Regex detection with configurable BLOCK/REDACT/LOG; field-name heuristics; output scanning | Encoded, split or novel secret formats can pass; regex is best-effort |
| T10 | Prompt injection | Heuristic patterns raise a signal; can be configured to block or require approval | High false-positive and false-negative rates; never treated as the authorization decision |
| T11 | Malicious tool output steering the agent | Output firewall scans secrets/PII; the next action still passes through authorization | The agent may act on content that passes the filter |
| T12 | Audit tampering | Hash chain; sequence numbers; verification endpoint; export | A privileged actor can recompute the whole chain; anchor the head hash externally |
| T13 | Approval fatigue / rubber-stamping | Full context, digest, reason, separation of duties; approval history | Social engineering remains possible |
| T14 | Token/credential leakage in logs | Parameters redacted before audit and logs; secrets not logged; token fingerprints only | Application bugs could still log unredacted values; review log pipelines |
| T15 | XSS stealing dashboard tokens | React escaping; defensive headers; short access-token TTL | Tokens live in `localStorage`; a successful XSS can exfiltrate them. HttpOnly cookies are the hardening path |
| T16 | CSRF | Bearer tokens in headers, not cookies; CORS restricted to configured origin | Not applicable to the current token model |
| T17 | Brute-force login | Password policy; bcrypt cost 12; generic errors | No account lockout or org-level MFA in this release |

## Things AgentTrust explicitly does not protect

- **Actions that bypass the gateway.** If an agent still holds a downstream API key, or can reach the tool's network endpoint directly, the gateway is not in the path. Removing those paths is an operational requirement.
- **A compromised host or runtime.** An attacker who controls the agent process can call the gateway with valid credentials until they are revoked.
- **A compromised control plane or key material.** Whoever can sign agent tokens or edit policy can authorize anything.
- **Model correctness or alignment.** A permitted action can still be a bad business decision. The gateway enforces rules, not intent.
- **Data loss after an allowed action.** ALLOW means the policy permitted the call, not that the call is reversible.
- **Denial-of-service at the network layer.** Rate limits and circuit breakers reduce blast radius but are not a DDoS defence.
- **Regulatory compliance.** No certification, DPIA, or legal sufficiency is claimed.

## Prompt injection position

Tool arguments and tool outputs are untrusted text. AgentTrust:

- scans arguments for known injection patterns and can block or escalate,
- scans tool output for secrets and sensitive data before returning it,
- never lets a classifier override a deny or justify an allow.

The heuristic list is public in `packages/core/agenttrust/core/firewall.py`. It is not exhaustive and should be expected to miss novel attacks. Do not describe it as "prompt-injection protection" in customer-facing material; call it a signal.

## Audit chain limitations

`event_hash = SHA256(prev_hash | canonical_json(payload))`. This detects:

- edits to an event's payload,
- deletion/reordering that breaks `prev_hash`,
- insertion of a forged event without recomputing later hashes.

It does **not** prevent an actor with full table write access from recomputing every subsequent hash. To strengthen evidence:

1. Export the head hash to append-only storage on a schedule.
2. Sign periodic checkpoints with a key the application cannot use.
3. Ship events to an external SIEM/WORM store.

None of these are implemented. The verification endpoint reports what it can prove from the local table only.

## Deployment assumptions

- TLS terminates in front of the web app, control plane and gateway.
- PostgreSQL and Redis are not exposed publicly.
- Agent signing keys are provided via secret management, not the dev key file.
- `DEMO_MODE=false` and every demo credential is replaced.
- Egress from the gateway is restricted to allowlisted destinations.
- Agents do not possess standing downstream credentials.
- Operators review policy diffs and approval queues.

If these assumptions do not hold, the effective security is lower than this document describes.

## Open security work

- Database row-level security as defence in depth.
- HttpOnly, same-site session cookies with CSRF protection.
- SSO/SAML, SCIM and mandatory MFA for organization owners.
- External audit anchoring and WORM export.
- Structured fuzzing of the policy evaluator and digest canonicalization.
- Independent penetration test.
- Formal review of the SSRF resolver against DNS rebinding.
