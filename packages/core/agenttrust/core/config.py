"""Configuration loading and startup validation.

Settings are read from the process environment (and an optional ``.env`` file
next to the working directory). Production startup fails closed when required
secrets are missing or obviously insecure.
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic import BaseModel, Field

# Load .env once at import time. Real deployments inject env vars directly.
load_dotenv(override=False)

_INSECURE_SECRETS = {
    "",
    "change-me",
    "change-me-to-a-random-64-char-string",
    "secret",
    "dev",
}


class Settings(BaseModel):
    app_name: str = "AgentTrust"
    app_env: str = "development"
    app_secret_key: str = "dev-only-insecure-secret-key-change-me"

    frontend_url: str = "http://localhost:3000"
    backend_url: str = "http://localhost:8000"
    gateway_url: str = "http://localhost:8080"
    control_plane_url: str = "http://localhost:8000"

    database_url: str = "postgresql+psycopg://agenttrust:agenttrust@localhost:5432/agenttrust"
    redis_url: str = "redis://localhost:6379/0"

    auth_issuer: str = "agenttrust-control-plane"
    auth_audience: str = "agenttrust-gateway"
    jwks_url: str = "http://localhost:8000/api/v1/auth/jwks"
    token_signing_key_reference: str = ""
    agent_token_private_key_pem: str = ""
    agent_token_public_key_pem: str = ""
    agent_keys_file: str = "./data/agent_keys.json"

    policy_engine: str = "builtin"
    policy_engine_url: str = ""
    policy_bundle_path: str = "./policies/examples"

    credential_encryption_key: str = ""
    audit_integrity_key_reference: str = ""

    openai_api_key: str = ""
    openai_model: str = ""

    billing_provider: str = "sandbox"
    billing_api_key: str = ""
    billing_webhook_secret: str = ""

    email_api_key: str = ""
    email_from: str = "no-reply@example.com"
    email_from_name: str = "AgentTrust"
    # "console" logs messages without sending; "smtp" delivers for real.
    email_transport: str = "console"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True
    smtp_ssl: bool = False

    slack_webhook_url: str = ""
    
    # ServiceNow integration
    servicenow_enabled: bool = False
    servicenow_webhook_url: str = ""
    servicenow_username: str = ""
    servicenow_password: str = ""
    
    audit_retention_days: int = Field(default=365, ge=0)
    audit_archive_path: str = "./data/audit-archive"

    otel_exporter_otlp_endpoint: str = ""
    log_level: str = "INFO"

    demo_mode: bool = True
    demo_email: str = "demo@agenttrust.dev"
    demo_password: str = "DemoPassw0rd!2026"

    gateway_request_timeout_ms: int = Field(default=5000, gt=0)
    gateway_max_payload_bytes: int = Field(default=65536, gt=0)
    gateway_rate_limit_per_minute: int = Field(default=120, gt=0)
    gateway_allow_private_egress: bool = False

    # Session tokens
    access_token_ttl_seconds: int = 900
    refresh_token_ttl_seconds: int = 604800
    agent_token_ttl_seconds: int = 3600

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() in {"production", "prod"}

    def validate_for_startup(self) -> None:
        """Raise ``RuntimeError`` when the configuration is unsafe to boot."""
        problems: list[str] = []
        if self.is_production:
            if self.app_secret_key in _INSECURE_SECRETS or len(self.app_secret_key) < 32:
                problems.append("APP_SECRET_KEY must be a random value of at least 32 characters")
            if not self.credential_encryption_key:
                problems.append(
                    "CREDENTIAL_ENCRYPTION_KEY is required in production "
                    "(Fernet key) to encrypt downstream tool credentials"
                )
            if self.demo_mode:
                problems.append("DEMO_MODE must be false in production")
            if "agenttrust:agenttrust@" in self.database_url:
                problems.append("DATABASE_URL still contains the default development credentials")
            if not self.agent_token_private_key_pem and not self.token_signing_key_reference:
                problems.append(
                    "TOKEN_SIGNING_KEY_REFERENCE (or AGENT_TOKEN_PRIVATE_KEY_PEM) is required "
                    "in production so agent credentials survive restarts"
                )
        if problems:
            raise RuntimeError("Invalid AgentTrust configuration: " + "; ".join(problems))

    def ensure_data_dir(self) -> Path:
        path = Path("./data")
        path.mkdir(parents=True, exist_ok=True)
        return path


def _as_bool(value: str | None, default: bool) -> bool:
    if value is None or value == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    env = os.environ
    settings = Settings(
        app_name=env.get("APP_NAME", "AgentTrust"),
        app_env=env.get("APP_ENV", "development"),
        app_secret_key=env.get("APP_SECRET_KEY", "dev-only-insecure-secret-key-change-me"),
        frontend_url=env.get("FRONTEND_URL", "http://localhost:3000"),
        backend_url=env.get("BACKEND_URL", "http://localhost:8000"),
        gateway_url=env.get("GATEWAY_URL", "http://localhost:8080"),
        control_plane_url=env.get("CONTROL_PLANE_URL", "http://localhost:8000"),
        database_url=env.get(
            "DATABASE_URL",
            "postgresql+psycopg://agenttrust:agenttrust@localhost:5432/agenttrust",
        ),
        redis_url=env.get("REDIS_URL", "redis://localhost:6379/0"),
        auth_issuer=env.get("AUTH_ISSUER", "agenttrust-control-plane"),
        auth_audience=env.get("AUTH_AUDIENCE", "agenttrust-gateway"),
        jwks_url=env.get("JWKS_URL", "http://localhost:8000/api/v1/auth/jwks"),
        token_signing_key_reference=env.get("TOKEN_SIGNING_KEY_REFERENCE", ""),
        agent_token_private_key_pem=env.get("AGENT_TOKEN_PRIVATE_KEY_PEM", ""),
        agent_token_public_key_pem=env.get("AGENT_TOKEN_PUBLIC_KEY_PEM", ""),
        agent_keys_file=env.get("AGENT_KEYS_FILE", "./data/agent_keys.json"),
        policy_engine=env.get("POLICY_ENGINE", "builtin"),
        policy_engine_url=env.get("POLICY_ENGINE_URL", ""),
        policy_bundle_path=env.get("POLICY_BUNDLE_PATH", "./policies/examples"),
        credential_encryption_key=env.get("CREDENTIAL_ENCRYPTION_KEY", ""),
        audit_integrity_key_reference=env.get("AUDIT_INTEGRITY_KEY_REFERENCE", ""),
        openai_api_key=env.get("OPENAI_API_KEY", ""),
        openai_model=env.get("OPENAI_MODEL", ""),
        billing_provider=env.get("BILLING_PROVIDER", "sandbox"),
        billing_api_key=env.get("BILLING_API_KEY", ""),
        billing_webhook_secret=env.get("BILLING_WEBHOOK_SECRET", ""),
        email_api_key=env.get("EMAIL_API_KEY", ""),
        email_from=env.get("EMAIL_FROM", "no-reply@example.com"),
        email_from_name=env.get("EMAIL_FROM_NAME", "AgentTrust"),
        email_transport=env.get("EMAIL_TRANSPORT", "console"),
        smtp_host=env.get("SMTP_HOST", ""),
        smtp_port=int(env.get("SMTP_PORT", "587")),
        smtp_username=env.get("SMTP_USERNAME", ""),
        smtp_password=env.get("SMTP_PASSWORD", ""),
        smtp_starttls=_as_bool(env.get("SMTP_STARTTLS"), True),
        smtp_ssl=_as_bool(env.get("SMTP_SSL"), False),
        slack_webhook_url=env.get("SLACK_WEBHOOK_URL", ""),
        servicenow_enabled=_as_bool(env.get("SERVICENOW_ENABLED"), False),
        servicenow_webhook_url=env.get("SERVICENOW_WEBHOOK_URL", ""),
        servicenow_username=env.get("SERVICENOW_USERNAME", ""),
        servicenow_password=env.get("SERVICENOW_PASSWORD", ""),
        audit_retention_days=int(env.get("AUDIT_RETENTION_DAYS", "365")),
        audit_archive_path=env.get("AUDIT_ARCHIVE_PATH", "./data/audit-archive"),
        otel_exporter_otlp_endpoint=env.get("OTEL_EXPORTER_OTLP_ENDPOINT", ""),
        log_level=env.get("LOG_LEVEL", "INFO"),
        demo_mode=_as_bool(env.get("DEMO_MODE"), True),
        demo_email=env.get("DEMO_EMAIL", "demo@agenttrust.dev"),
        demo_password=env.get("DEMO_PASSWORD", "DemoPassw0rd!2026"),
        gateway_request_timeout_ms=int(env.get("GATEWAY_REQUEST_TIMEOUT_MS", "5000")),
        gateway_max_payload_bytes=int(env.get("GATEWAY_MAX_PAYLOAD_BYTES", "65536")),
        gateway_rate_limit_per_minute=int(env.get("GATEWAY_RATE_LIMIT_PER_MINUTE", "120")),
        gateway_allow_private_egress=_as_bool(env.get("GATEWAY_ALLOW_PRIVATE_EGRESS"), False),
        access_token_ttl_seconds=int(env.get("ACCESS_TOKEN_TTL_SECONDS", "900")),
        refresh_token_ttl_seconds=int(env.get("REFRESH_TOKEN_TTL_SECONDS", "604800")),
        agent_token_ttl_seconds=int(env.get("AGENT_TOKEN_TTL_SECONDS", "3600")),
    )
    return settings
