# Contributing

## Ground rules

- **Do not weaken the enforcement boundary.** Changes that add a fallback execution path, an implicit allow, or a way for an agent to receive downstream credentials will be rejected.
- **Denials must remain deterministic.** No LLM, classifier or random value may decide an authorization outcome.
- **State limits honestly.** Do not add customer logos, certifications, uptime claims or benchmark numbers that are not real and reproducible.
- **Tests prove behavior.** A security fix needs a test showing the denied action did not execute, not only that an error was returned.

## Development setup

```bash
python -m venv .venv
source .venv/bin/activate
pip install -e packages/core -e apps/control-plane -e apps/gateway -e apps/worker
pip install -e packages/python-sdk -e packages/cli -e integrations/mcp
pip install pytest pytest-asyncio ruff alembic

cd database && alembic upgrade head && cd ..
python database/seeds/seed.py

cd apps/web && npm install
```

## Checks before opening a pull request

```bash
ruff check --select E9,F63,F7,F82 packages apps/control-plane apps/gateway apps/worker integrations scripts tests
pytest
python scripts/e2e_proof.py          # with migrated + seeded services running
cd apps/web && npm run typecheck && npm run build
cd apps/web && npx playwright test   # with both APIs and the web app running
```

The end-to-end proof mutates the demo organization (it creates approvals and a disposable revocation probe). Re-run `python database/seeds/seed.py --reset` if you want a clean demo workspace.

## Code layout

- `packages/core/agenttrust/core/` — models, policy engine, enforcement, firewall, audit, crypto, tokens. This is the trusted core; keep it dependency-light and well tested.
- `apps/gateway/` — thin transport around the enforcement pipeline. No business logic that belongs in core.
- `apps/control-plane/` — management APIs. Enforce organization scoping in every query.
- `apps/web/` — UI. Never rely on the UI for authorization.

## Style

- Python 3.12, type hints, no wildcard imports.
- TypeScript strict mode; avoid `any`.
- Follow the existing naming and error shapes (`{code, message, details}`).
- Keep comments about *why*, not *what*.

## Policy changes

Policy semantics are security-sensitive. Any change to conflict resolution, default behavior or field resolution requires:

1. unit tests in `tests/unit/test_policy_engine.py`,
2. an integration assertion in `tests/integration/`,
3. an update to `docs/ARCHITECTURE.md` and the threat model if semantics change.

## Reporting security issues

See [SECURITY.md](SECURITY.md). Do not file a public issue for an unpatched vulnerability.

## License

By contributing you agree that your contribution is licensed under the Apache License 2.0.
