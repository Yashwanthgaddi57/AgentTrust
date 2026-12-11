"""AgentTrust CLI.

Credential storage
------------------
Access/refresh tokens are stored in the OS keyring when ``keyring`` is
installed. Otherwise the CLI falls back to ``~/.agenttrust/credentials.json``
with owner-only permissions (0600). Agent credentials used for ``execute`` are
stored separately and never printed unless explicitly requested.
"""

from __future__ import annotations

import argparse
import json
import os
import stat
import sys
from pathlib import Path
from typing import Any

import httpx

CONFIG_DIR = Path.home() / ".agenttrust"
CREDENTIALS_FILE = CONFIG_DIR / "credentials.json"
PROJECT_FILE = ".agenttrust.json"
KEYRING_SERVICE = "agenttrust-cli"


# ---------------------------------------------------------------------------
# Storage
# ---------------------------------------------------------------------------


def _use_keyring() -> bool:
    try:
        import keyring  # noqa: F401

        return True
    except ImportError:
        return False


def _read_store() -> dict[str, Any]:
    if _use_keyring():
        import keyring

        try:
            raw = keyring.get_password(KEYRING_SERVICE, "credentials")
            return json.loads(raw) if raw else {}
        except Exception:
            return {}
    if CREDENTIALS_FILE.exists():
        return json.loads(CREDENTIALS_FILE.read_text(encoding="utf-8"))
    return {}


def _write_store(data: dict[str, Any]) -> None:
    if _use_keyring():
        import keyring

        try:
            keyring.set_password(KEYRING_SERVICE, "credentials", json.dumps(data))
            return
        except Exception:
            pass
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    CREDENTIALS_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(CREDENTIALS_FILE, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass


def _load_project() -> dict[str, Any]:
    if Path(PROJECT_FILE).exists():
        return json.loads(Path(PROJECT_FILE).read_text(encoding="utf-8"))
    return {}


def _endpoints(args) -> tuple[str, str]:
    project = _load_project()
    store = _read_store()
    control = (
        getattr(args, "control_plane", None)
        or project.get("control_plane_url")
        or store.get("control_plane_url")
        or os.getenv("CONTROL_PLANE_URL")
        or "http://localhost:8000"
    )
    gateway = (
        getattr(args, "gateway", None)
        or project.get("gateway_url")
        or store.get("gateway_url")
        or os.getenv("GATEWAY_URL")
        or "http://localhost:8080"
    )
    return control.rstrip("/"), gateway.rstrip("/")


def _require_login() -> dict[str, Any]:
    store = _read_store()
    if not store.get("access_token"):
        _fail("Not logged in. Run `agenttrust login` first.")
    return store


def _headers(store: dict[str, Any]) -> dict[str, str]:
    headers = {"authorization": f"Bearer {store['access_token']}"}
    if store.get("org_id"):
        headers["x-organization-id"] = store["org_id"]
    return headers


def _out(args, payload: Any, fallback: str) -> None:
    if getattr(args, "json", False):
        print(json.dumps(payload, indent=2, default=str))
    else:
        print(fallback if isinstance(payload, str) else json.dumps(payload, indent=2, default=str))


def _fail(message: str, code: int = 1) -> None:
    print(f"error: {message}", file=sys.stderr)
    raise SystemExit(code)


def _request(args, method: str, url: str, *, headers=None, json_body=None) -> Any:
    try:
        response = httpx.request(method, url, headers=headers, json=json_body, timeout=20.0)
    except httpx.HTTPError as exc:
        _fail(f"network error: {exc}")
    if response.status_code >= 400:
        try:
            body = response.json()
        except Exception:
            body = {"message": response.text[:500]}
        _fail(f"{response.status_code} {body.get('code', '')}: {body.get('message', '')}")
    if response.headers.get("content-type", "").startswith("application/json"):
        return response.json()
    return response.text


# ---------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------


def cmd_init(args) -> None:
    project = {
        "control_plane_url": args.control_plane or "http://localhost:8000",
        "gateway_url": args.gateway or "http://localhost:8080",
        "organization_id": args.org or None,
    }
    Path(PROJECT_FILE).write_text(json.dumps(project, indent=2), encoding="utf-8")
    _out(args, project, f"Wrote {PROJECT_FILE}")


def cmd_login(args) -> None:
    control, gateway = _endpoints(args)
    email = args.email or input("Email: ").strip()
    password = args.password or input("Password: ")
    payload = _request(
        args,
        "POST",
        f"{control}/api/v1/auth/login",
        json_body={"email": email, "password": password},
    )
    org_id = args.org
    if not org_id:
        orgs = _request(
            args,
            "GET",
            f"{control}/api/v1/organizations",
            headers={"authorization": f"Bearer {payload['access_token']}"},
        )
        org_id = orgs["organizations"][0]["id"] if orgs.get("organizations") else None
    store = _read_store()
    store.update(
        {
            "control_plane_url": control,
            "gateway_url": gateway,
            "access_token": payload["access_token"],
            "refresh_token": payload.get("refresh_token"),
            "org_id": org_id,
        }
    )
    _write_store(store)
    _out(args, {"ok": True, "org_id": org_id}, f"Logged in. Organization: {org_id}")


def cmd_logout(args) -> None:
    store = _read_store()
    store.pop("access_token", None)
    store.pop("refresh_token", None)
    _write_store(store)
    _out(args, {"ok": True}, "Logged out.")


def cmd_whoami(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(args, "GET", f"{control}/api/v1/auth/me", headers=_headers(store))
    _out(args, payload, f"{payload['user']['email']} (org {store.get('org_id')})")


def cmd_agents_list(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(args, "GET", f"{control}/api/v1/agents", headers=_headers(store))
    if getattr(args, "json", False):
        _out(args, payload, "")
        return
    for agent in payload.get("agents", []):
        print(f"{agent['id']}  {agent['name']:<28} {agent['status']:<10} {agent['environment']}")


def cmd_agents_register(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    body = {
        "name": args.name,
        "project_id": args.project,
        "environment": args.environment,
        "risk_classification": args.risk,
        "allowed_tools": args.tool or [],
        "assigned_policies": args.policy or [],
    }
    payload = _request(args, "POST", f"{control}/api/v1/agents", headers=_headers(store), json_body=body)
    _out(args, payload, f"Registered agent {payload['id']}")


def cmd_agents_credential(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(
        args,
        "POST",
        f"{control}/api/v1/agents/{args.agent}/credentials",
        headers=_headers(store),
        json_body={},
    )
    store["agent_token"] = payload["token"]
    store["agent_id"] = args.agent
    _write_store(store)
    if getattr(args, "show", False):
        _out(args, payload, payload["token"])
    else:
        _out(
            args,
            {"agent_id": args.agent, "expires_at": payload["expires_at"]},
            f"Stored agent credential for {args.agent} (expires {payload['expires_at']}).",
        )


def cmd_tools_list(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(args, "GET", f"{control}/api/v1/tools", headers=_headers(store))
    if getattr(args, "json", False):
        _out(args, payload, "")
        return
    for tool in payload.get("tools", []):
        print(f"{tool['id']}  {tool['name']:<32} {tool['tool_type']:<6} {tool['status']:<8} {tool['risk_classification']}")


def cmd_tools_register(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    body = {
        "name": args.name,
        "project_id": args.project,
        "tool_type": args.type,
        "description": args.description or "",
        "handler": args.handler or args.name,
        "endpoint": args.endpoint or "",
        "input_schema": json.loads(args.schema) if args.schema else {"type": "object", "properties": {}},
        "risk_classification": args.risk,
        "allowed_destinations": args.destination or [],
    }
    payload = _request(args, "POST", f"{control}/api/v1/tools", headers=_headers(store), json_body=body)
    _out(args, payload, f"Registered tool {payload['id']}")


def cmd_policies_list(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(args, "GET", f"{control}/api/v1/policies", headers=_headers(store))
    if getattr(args, "json", False):
        _out(args, payload, "")
        return
    for policy in payload.get("policies", []):
        version = policy.get("latest_version", {}).get("version", "-")
        print(f"{policy['id']}  {policy['name']:<40} {policy['status']:<10} v{version}")


def cmd_policies_validate(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    rules = json.loads(Path(args.file).read_text(encoding="utf-8"))
    if isinstance(rules, dict):
        rules = rules.get("rules", [])
    payload = _request(args, "POST", f"{control}/api/v1/policies/validate", headers=_headers(store), json_body={"rules": rules})
    if payload.get("valid"):
        _out(args, payload, "Policy is valid.")
    else:
        _out(args, payload, "Policy is invalid:\n  - " + "\n  - ".join(payload.get("errors", [])))
        raise SystemExit(2)


def cmd_policies_test(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    body = {
        "agent_id": args.agent,
        "tool": args.tool,
        "arguments": json.loads(args.args or "{}"),
    }
    payload = _request(args, "POST", f"{control}/api/v1/policies/simulate", headers=_headers(store), json_body=body)
    if getattr(args, "json", False):
        _out(args, payload, "")
    else:
        print(f"decision: {payload['decision']}")
        print(f"reason:   {payload['reason_code']} — {payload['reason']}")


def cmd_policies_publish(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(
        args, "POST", f"{control}/api/v1/policies/versions/{args.version}/publish", headers=_headers(store), json_body={}
    )
    _out(args, payload, f"Published policy version {payload['version']}")


def cmd_execute(args) -> None:
    store = _read_store()
    _, gateway = _endpoints(args)
    token = args.token or store.get("agent_token")
    if not token:
        _fail("No agent credential. Run `agenttrust agents credential --agent <id>` first.")
    body: dict[str, Any] = {"tool": args.tool, "arguments": json.loads(args.args or "{}")}
    if args.idempotency_key:
        body["idempotency_key"] = args.idempotency_key
    if args.approval_token:
        body["approval_token"] = args.approval_token
    payload = _request(
        args,
        "POST",
        f"{gateway}/api/v1/gateway/execute",
        headers={"authorization": f"Bearer {token}"},
        json_body=body,
    )
    _out(args, payload, f"{payload['decision']} ({payload['reason_code']}) — {payload['execution_status']}")


def cmd_approvals_list(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    params = {"status": args.status} if args.status else None
    url = f"{control}/api/v1/approvals"
    response = httpx.get(url, headers=_headers(store), params=params, timeout=20.0)
    payload = response.json()
    if getattr(args, "json", False):
        _out(args, payload, "")
        return
    for approval in payload.get("approvals", []):
        print(f"{approval['id']}  {approval['status']:<10} {approval['tool_name']:<32} {approval['resource']}")


def cmd_approvals_approve(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(
        args,
        "POST",
        f"{control}/api/v1/approvals/{args.approval}/approve",
        headers=_headers(store),
        json_body={"reason": args.reason or ""},
    )
    _out(args, payload, f"Approved. Single-use token: {payload.get('approval_token')}")


def cmd_audit_search(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    params = {}
    if args.agent:
        params["agent_id"] = args.agent
    if args.decision:
        params["decision"] = args.decision
    response = httpx.get(f"{control}/api/v1/audit", headers=_headers(store), params=params, timeout=20.0)
    payload = response.json()
    if getattr(args, "json", False):
        _out(args, payload, "")
        return
    for event in payload.get("events", []):
        print(f"{event['created_at']}  {event['decision']:<18} {event['action']:<10} {event['resource']}")


def cmd_test_run(args) -> None:
    store = _require_login()
    control, _ = _endpoints(args)
    payload = _request(
        args,
        "POST",
        f"{control}/api/v1/test-suites/{args.suite}/run",
        headers=_headers(store),
        json_body={},
    )
    if getattr(args, "json", False):
        _out(args, payload, "")
    else:
        print(f"score: {payload['score']}%  passed: {payload['passed']}  failed: {payload['failed']}")
        for result in payload["results"]:
            mark = "PASS" if result["passed"] else "FAIL"
            print(f"  {mark}  {result['case']} (expected {result['expected']}, got {result['actual']})")


def cmd_status(args) -> None:
    control, gateway = _endpoints(args)
    cp = _request(args, "GET", f"{control}/ready")
    try:
        gw = _request(args, "GET", f"{gateway}/ready")
    except SystemExit:
        gw = {"status": "unreachable"}
    _out(args, {"control_plane": cp, "gateway": gw}, f"Control plane: {cp.get('status')}\nGateway: {gw.get('status')}")


# ---------------------------------------------------------------------------
# Parser
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="agenttrust", description="AgentTrust CLI")
    parser.add_argument("--json", action="store_true", help="Output JSON for automation")
    parser.add_argument("--control-plane", help="Control plane URL")
    parser.add_argument("--gateway", help="Gateway URL")
    sub = parser.add_subparsers(dest="command", required=True)

    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--json", action="store_true", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    common.add_argument("--control-plane", default=argparse.SUPPRESS, help=argparse.SUPPRESS)
    common.add_argument("--gateway", default=argparse.SUPPRESS, help=argparse.SUPPRESS)

    p = sub.add_parser("init", parents=[common], help="Write a project config file")
    p.add_argument("--org")
    p.set_defaults(func=cmd_init)

    p = sub.add_parser("login", parents=[common], help="Log in and store a token")
    p.add_argument("--email")
    p.add_argument("--password")
    p.add_argument("--org")
    p.set_defaults(func=cmd_login)

    p = sub.add_parser("logout", parents=[common], help="Remove stored tokens")
    p.set_defaults(func=cmd_logout)

    p = sub.add_parser("whoami", parents=[common], help="Show the current account")
    p.set_defaults(func=cmd_whoami)

    agents = sub.add_parser("agents", parents=[common], help="Manage agents").add_subparsers(dest="agents_cmd", required=True)
    p = agents.add_parser("list", parents=[common])
    p.set_defaults(func=cmd_agents_list)
    p = agents.add_parser("register", parents=[common])
    p.add_argument("--name", required=True)
    p.add_argument("--project", required=True)
    p.add_argument("--environment", default="development")
    p.add_argument("--risk", default="MEDIUM")
    p.add_argument("--tool", action="append")
    p.add_argument("--policy", action="append")
    p.set_defaults(func=cmd_agents_register)
    p = agents.add_parser("credential", parents=[common])
    p.add_argument("--agent", required=True)
    p.add_argument("--show", action="store_true", help="Print the raw credential")
    p.set_defaults(func=cmd_agents_credential)

    tools = sub.add_parser("tools", parents=[common], help="Manage tools").add_subparsers(dest="tools_cmd", required=True)
    p = tools.add_parser("list", parents=[common])
    p.set_defaults(func=cmd_tools_list)
    p = tools.add_parser("register", parents=[common])
    p.add_argument("--name", required=True)
    p.add_argument("--project", required=True)
    p.add_argument("--type", default="MOCK", choices=["MOCK", "HTTP", "MCP", "PYTHON"])
    p.add_argument("--description", default="")
    p.add_argument("--handler", default="")
    p.add_argument("--endpoint", default="")
    p.add_argument("--schema", default="")
    p.add_argument("--risk", default="MEDIUM")
    p.add_argument("--destination", action="append")
    p.set_defaults(func=cmd_tools_register)

    policies = sub.add_parser("policies", parents=[common], help="Manage policies").add_subparsers(dest="policies_cmd", required=True)
    p = policies.add_parser("list", parents=[common])
    p.set_defaults(func=cmd_policies_list)
    p = policies.add_parser("validate", parents=[common])
    p.add_argument("--file", required=True)
    p.set_defaults(func=cmd_policies_validate)
    p = policies.add_parser("test", parents=[common])
    p.add_argument("--agent", required=True)
    p.add_argument("--tool", required=True)
    p.add_argument("--args", default="{}")
    p.set_defaults(func=cmd_policies_test)
    p = policies.add_parser("publish", parents=[common])
    p.add_argument("--version", required=True)
    p.set_defaults(func=cmd_policies_publish)

    p = sub.add_parser("execute", parents=[common], help="Execute a tool through the gateway")
    p.add_argument("--tool", required=True)
    p.add_argument("--args", default="{}")
    p.add_argument("--idempotency-key")
    p.add_argument("--approval-token")
    p.add_argument("--token", help="Agent credential override")
    p.set_defaults(func=cmd_execute)

    approvals = sub.add_parser("approvals", parents=[common], help="Approval queue").add_subparsers(dest="approvals_cmd", required=True)
    p = approvals.add_parser("list", parents=[common])
    p.add_argument("--status")
    p.set_defaults(func=cmd_approvals_list)
    p = approvals.add_parser("approve", parents=[common])
    p.add_argument("--approval", required=True)
    p.add_argument("--reason", default="")
    p.set_defaults(func=cmd_approvals_approve)

    audit = sub.add_parser("audit", parents=[common], help="Audit log").add_subparsers(dest="audit_cmd", required=True)
    p = audit.add_parser("search", parents=[common])
    p.add_argument("--agent")
    p.add_argument("--decision")
    p.set_defaults(func=cmd_audit_search)

    tests = sub.add_parser("test", parents=[common], help="Security test suites").add_subparsers(dest="test_cmd", required=True)
    p = tests.add_parser("run", parents=[common])
    p.add_argument("--suite", required=True)
    p.set_defaults(func=cmd_test_run)

    p = sub.add_parser("status", parents=[common], help="Service health")
    p.set_defaults(func=cmd_status)

    return parser


def main(argv: list[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    main()
