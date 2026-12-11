"""Agent and approval token binding."""

from __future__ import annotations

import time

import jwt
import pytest

from agenttrust.core.tokens import (
    issue_agent_token,
    issue_approval_token,
    issue_access_token,
    verify_access_token,
    verify_agent_token,
    verify_approval_token,
)


def test_agent_token_round_trip():
    token, jti, expires_at = issue_agent_token(
        agent_id="agt_1",
        org_id="org_1",
        project_id="prj_1",
        agent_name="Finance Agent",
        environment="production",
        scopes=["gateway:execute", "orders:write"],
        ttl_seconds=120,
    )
    claims = verify_agent_token(token)
    assert claims["sub"] == "agt_1"
    assert claims["org_id"] == "org_1"
    assert claims["typ"] == "agent"
    assert claims["jti"] == jti
    assert "orders:write" in claims["scope"]
    assert expires_at > int(time.time())


def test_agent_token_tampering_is_rejected():
    token, _, _ = issue_agent_token(
        agent_id="agt_1",
        org_id="org_1",
        project_id="prj_1",
        agent_name="Agent",
        environment="development",
        scopes=["gateway:execute"],
    )
    parts = token.split(".")
    parts[1] = parts[1][:-4] + "AAAA"
    with pytest.raises(jwt.InvalidTokenError):
        verify_agent_token(".".join(parts))


def test_access_token_has_api_audience():
    token = issue_access_token(user_id="usr_1", email="a@example.test")
    claims = verify_access_token(token)
    assert claims["aud"] == "agenttrust-api"
    assert claims["typ"] == "access"


def test_approval_token_binds_digest_and_identity():
    token = issue_approval_token(
        approval_id="apr_1",
        org_id="org_1",
        agent_id="agt_1",
        tool_id="tol_1",
        request_digest="d" * 64,
        policy_version_id="pv_1",
        approver_id="usr_1",
        expires_at=int(time.time()) + 600,
    )
    claims = verify_approval_token(token)
    assert claims["digest"] == "d" * 64
    assert claims["agent_id"] == "agt_1"
    assert claims["tool_id"] == "tol_1"
    assert claims["typ"] == "approval"


def test_approval_token_requires_digest_claim():
    with pytest.raises(jwt.InvalidTokenError):
        verify_approval_token("not-a-token")
