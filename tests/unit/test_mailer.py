"""Delivery transport behaviour: console default, SMTP send, Slack POST, failure handling."""

from __future__ import annotations

import smtplib

import pytest

from agenttrust.core import mailer
from agenttrust.core.config import Settings


def _settings(**overrides) -> Settings:
    base = {
        "email_from": "no-reply@example.com",
        "email_from_name": "AgentTrust",
        "email_transport": "console",
    }
    base.update(overrides)
    return Settings(**base)


def test_console_transport_does_not_send(monkeypatch):
    monkeypatch.setattr(smtplib, "SMTP", lambda *a, **k: pytest.fail("SMTP must not be contacted"))

    result = mailer.send_email("user@example.com", "Subject", "Body", settings=_settings())

    assert result.delivered is False
    assert result.transport == "console"
    assert mailer.email_configured(_settings()) is False


def test_smtp_transport_delivers_message(monkeypatch):
    sent: list[object] = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=None):
            self.host = host
            self.port = port
            self.started_tls = False
            self.logged_in = None

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def ehlo(self):
            return None

        def starttls(self):
            self.started_tls = True

        def login(self, username, password):
            self.logged_in = (username, password)

        def send_message(self, message):
            sent.append((self.host, self.port, message["To"], message["Subject"], message.get_content()))

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    settings = _settings(
        email_transport="smtp",
        smtp_host="smtp.example.com",
        smtp_port=587,
        smtp_username="apikey",
        email_api_key="secret-key",
    )
    result = mailer.send_email("user@example.com", "Reset your password", "Click here", settings=settings)

    assert result.delivered is True
    assert result.transport == "smtp"
    assert sent and sent[0][0] == "smtp.example.com"
    assert sent[0][2] == "user@example.com"
    assert sent[0][3] == "Reset your password"
    assert "Click here" in sent[0][4]
    assert mailer.email_configured(settings) is True


def test_smtp_failure_returns_result_instead_of_raising(monkeypatch):
    class BrokenSMTP:
        def __init__(self, *a, **k):
            raise OSError("connection refused")

    monkeypatch.setattr(smtplib, "SMTP", BrokenSMTP)
    monkeypatch.setattr(mailer, "_backoff", lambda attempt: None)

    result = mailer.send_email(
        "user@example.com",
        "Subject",
        "Body",
        settings=_settings(email_transport="smtp", smtp_host="smtp.example.com"),
    )

    assert result.delivered is False
    assert "connection refused" in result.detail


def test_slack_posts_text_and_reports_errors(monkeypatch):
    calls: list[tuple[str, dict]] = []

    class Response:
        status_code = 200

    def fake_post(url, json, timeout):
        calls.append((url, json))
        return Response()

    monkeypatch.setattr(mailer.httpx, "post", fake_post)
    ok = mailer.send_slack("incident", settings=_settings(slack_webhook_url="https://hooks.example/x"))

    assert ok.delivered is True
    assert calls == [("https://hooks.example/x", {"text": "incident"})]

    unconfigured = mailer.send_slack("incident", settings=_settings())
    assert unconfigured.delivered is False
    assert "not configured" in unconfigured.detail
