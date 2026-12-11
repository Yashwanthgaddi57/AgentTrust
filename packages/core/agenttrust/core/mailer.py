"""Outbound delivery for email and chat notifications.

Transports are deliberately boring and dependency-free:

* ``console`` — log the message and deliver nothing. This is the default so a
  development deployment never silently emails real people.
* ``smtp`` — deliver over SMTP, which every transactional provider (SES,
  Postmark, Mailgun, Resend, Fastmail, corporate relay) exposes as an endpoint.
* ``api`` — reserved. No provider-specific HTTP client is shipped.

Every call returns a :class:`DeliveryResult` instead of raising on a transport
failure. Callers decide whether a failed delivery should fail their request:
for password reset and invitations the token must still be stored, and a dead
mail server must not turn a valid signup into a 500.
"""

from __future__ import annotations

import logging
import smtplib
import time
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr

import httpx

from agenttrust.core.config import Settings, get_settings

logger = logging.getLogger("agenttrust.mailer")

DEFAULT_TIMEOUT_SECONDS = 10
MAX_ATTEMPTS = 3


@dataclass(frozen=True)
class DeliveryResult:
    """Outcome of one delivery attempt chain."""

    delivered: bool
    transport: str
    detail: str = ""

    @property
    def is_console(self) -> bool:
        return self.transport == "console"


def email_configured(settings: Settings | None = None) -> bool:
    """True when mail will actually leave the process."""

    settings = settings or get_settings()
    return settings.email_transport == "smtp" and bool(settings.smtp_host)


def slack_configured(settings: Settings | None = None) -> bool:
    settings = settings or get_settings()
    return bool(settings.slack_webhook_url)


def _backoff(attempt: int) -> None:
    if attempt < MAX_ATTEMPTS - 1:
        time.sleep(min(2**attempt * 0.25, 2.0))


def _build_message(
    *,
    to: str,
    subject: str,
    text: str,
    html: str | None,
    settings: Settings,
) -> EmailMessage:
    message = EmailMessage()
    sender = formataddr((settings.email_from_name, settings.email_from)) if settings.email_from_name else settings.email_from
    message["From"] = sender
    message["To"] = to
    message["Subject"] = subject
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")
    return message


def _smtp_password(settings: Settings) -> str:
    """Accept ``SMTP_PASSWORD`` or, as most providers hand out an API key,
    fall back to ``EMAIL_API_KEY`` when no password is set."""

    return settings.smtp_password or settings.email_api_key


def _smtp_deliver(message: EmailMessage, settings: Settings) -> DeliveryResult:
    last_error = ""
    for attempt in range(MAX_ATTEMPTS):
        try:
            if settings.smtp_ssl:
                client: smtplib.SMTP = smtplib.SMTP_SSL(
                    settings.smtp_host, settings.smtp_port, timeout=DEFAULT_TIMEOUT_SECONDS
                )
            else:
                client = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=DEFAULT_TIMEOUT_SECONDS)
            with client:
                client.ehlo()
                if settings.smtp_starttls and not settings.smtp_ssl:
                    client.starttls()
                    client.ehlo()
                username = settings.smtp_username
                password = _smtp_password(settings)
                if username and password:
                    client.login(username, password)
                client.send_message(message)
            return DeliveryResult(delivered=True, transport="smtp", detail="accepted")
        except (smtplib.SMTPException, OSError) as exc:  # pragma: no cover - transport dependent
            last_error = f"{type(exc).__name__}: {exc}"
            logger.warning(
                "email_delivery_failed",
                extra={"attempt": attempt + 1, "to": message["To"], "error": last_error},
            )
            _backoff(attempt)
    return DeliveryResult(delivered=False, transport="smtp", detail=last_error or "unknown transport error")


def send_email(
    to: str,
    subject: str,
    text: str,
    *,
    html: str | None = None,
    settings: Settings | None = None,
) -> DeliveryResult:
    """Send one transactional email and report what happened.

    Never raises for transport problems; a caller that needs certainty can
    inspect ``delivered``.
    """

    settings = settings or get_settings()
    recipient = (to or "").strip()
    if not recipient:
        return DeliveryResult(delivered=False, transport=settings.email_transport, detail="missing recipient")

    message = _build_message(to=recipient, subject=subject, text=text, html=html, settings=settings)

    if settings.email_transport == "smtp" and settings.smtp_host:
        result = _smtp_deliver(message, settings)
        if result.delivered:
            logger.info("email_delivered", extra={"to": recipient, "subject": subject})
        return result

    # Console transport: make the message visible to the operator and stop.
    # The structured formatter drops ``extra``, so embed the body in the line.
    logger.info(
        "email_not_sent_console_transport to=%s subject=%s\n%s", recipient, subject, text
    )
    return DeliveryResult(delivered=False, transport="console", detail="console transport: message logged only")


def send_slack(text: str, *, settings: Settings | None = None) -> DeliveryResult:
    """Post a plain-text alert to an incoming webhook."""

    settings = settings or get_settings()
    url = settings.slack_webhook_url
    if not url:
        return DeliveryResult(delivered=False, transport="slack", detail="SLACK_WEBHOOK_URL is not configured")

    last_error = ""
    for attempt in range(MAX_ATTEMPTS):
        try:
            response = httpx.post(url, json={"text": text}, timeout=DEFAULT_TIMEOUT_SECONDS)
            if response.status_code < 400:
                return DeliveryResult(delivered=True, transport="slack", detail="accepted")
            last_error = f"HTTP {response.status_code}"
        except httpx.HTTPError as exc:  # pragma: no cover - network dependent
            last_error = f"{type(exc).__name__}: {exc}"
        logger.warning("slack_delivery_failed", extra={"attempt": attempt + 1, "error": last_error})
        _backoff(attempt)
    return DeliveryResult(delivered=False, transport="slack", detail=last_error or "unknown error")


def deliver_alert(subject: str, body: str, *, to: str | None = None) -> dict[str, DeliveryResult]:
    """Fan an operational alert out to every configured channel."""

    results: dict[str, DeliveryResult] = {}
    if to:
        results["email"] = send_email(to, subject, body)
    results["slack"] = send_slack(f"*{subject}*\n{body}")
    return results
