"""Test configuration.

The integration suite runs the real FastAPI application against a temporary
SQLite database. Redis is intentionally pointed at an unused port so the
in-process fallbacks are exercised. Nothing here contacts a production system.
"""

from __future__ import annotations

import os
import tempfile
import uuid
from pathlib import Path

import pytest


ROOT = Path(__file__).resolve().parents[1]
_TMP = Path(tempfile.mkdtemp(prefix="agenttrust-tests-"))

os.environ.update(
    {
        "APP_ENV": "development",
        "APP_NAME": "AgentTrust Test",
        "APP_SECRET_KEY": "test-only-secret-key-" + "x" * 40,
        "DEMO_MODE": "false",
        "DATABASE_URL": f"sqlite+pysqlite:///{(_TMP / 'test.db').as_posix()}",
        "REDIS_URL": "redis://127.0.0.1:6399/0",
        "AGENT_KEYS_FILE": (_TMP / "agent_keys.json").as_posix(),
        "POLICY_BUNDLE_PATH": str(ROOT / "policies" / "examples"),
    }
)


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from agenttrust.core.db import Base, get_engine, reset_engine_for_tests

    reset_engine_for_tests(os.environ["DATABASE_URL"])
    import agenttrust.core.models  # noqa: F401  (register mappers)

    Base.metadata.create_all(get_engine())

    from agenttrust_control_plane.main import app

    with TestClient(app) as test_client:
        yield test_client


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


def register(client, *, email: str | None = None, password: str = "TestPassw0rd!2026", name: str = "Test User"):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email or unique_email(), "password": password, "full_name": name},
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_org(client, token: str, name: str = "Test Workspace"):
    response = client.post(
        "/api/v1/organizations",
        json={"name": f"{name} {uuid.uuid4().hex[:6]}"},
        headers={"authorization": f"Bearer {token}"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def headers(token: str, org_id: str) -> dict[str, str]:
    return {"authorization": f"Bearer {token}", "x-organization-id": org_id}
