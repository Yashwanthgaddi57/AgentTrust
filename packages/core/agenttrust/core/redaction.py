"""Redaction helpers.

Audit records, notifications and logs must never contain full secrets or
unnecessary personal data. These helpers apply conservative, deterministic
redaction. They are best-effort data-loss prevention, not a guarantee: see
THREAT_MODEL.md for the limitations of regex-based secret detection.
"""

from __future__ import annotations

import re

SENSITIVE_KEY_PATTERNS = [
    re.compile(r"pass(word|wd)?", re.I),
    re.compile(r"secret", re.I),
    re.compile(r"token", re.I),
    re.compile(r"api[_-]?key", re.I),
    re.compile(r"authorization", re.I),
    re.compile(r"private[_-]?key", re.I),
    re.compile(r"credit[_-]?card|card[_-]?number|cvv|cvc", re.I),
    re.compile(r"ssn|social[_-]?security", re.I),
    re.compile(r"iban|account[_-]?number", re.I),
]

MAX_VALUE_LENGTH = 512

_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("openai_key", re.compile(r"\bsk-[A-Za-z0-9]{20,}\b")),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("github_token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b")),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z\-_]{30,}\b")),
    ("private_key_block", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("jwt", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")),
    ("slack_token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
    ("stripe_key", re.compile(r"\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]{10,}\b")),
]

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(r"\b\+?\d[\d\s().-]{7,}\d\b")


def is_sensitive_key(key: str) -> bool:
    return any(p.search(key) for p in SENSITIVE_KEY_PATTERNS)


def detect_secrets(text: str) -> list[str]:
    """Return the categories of secrets detected in ``text``."""
    if not text:
        return []
    return [name for name, pattern in _SECRET_PATTERNS if pattern.search(text)]


def redact_text(text: str) -> tuple[str, list[str]]:
    """Return ``(redacted_text, categories_detected)``."""
    if not text:
        return text, []
    detected = detect_secrets(text)
    redacted = text
    for name, pattern in _SECRET_PATTERNS:
        redacted = pattern.sub(f"[REDACTED:{name}]", redacted)
    return redacted, detected


def _redact_scalar(value):
    if isinstance(value, str):
        if len(value) > MAX_VALUE_LENGTH:
            redacted, _ = redact_text(value[:MAX_VALUE_LENGTH])
            return redacted + f"…[truncated {len(value) - MAX_VALUE_LENGTH} chars]"
        redacted, _ = redact_text(value)
        return redacted
    if isinstance(value, (int, float, bool)) or value is None:
        return value
    return "[REDACTED:unsupported-type]"


def redact_params(value, *, depth: int = 0):
    """Recursively redact a JSON-like structure."""
    if depth > 6:
        return "[REDACTED:depth]"
    if isinstance(value, dict):
        out: dict = {}
        for key, item in value.items():
            if is_sensitive_key(str(key)):
                out[str(key)] = "[REDACTED]"
            else:
                out[str(key)] = redact_params(item, depth=depth + 1)
        return out
    if isinstance(value, list):
        return [redact_params(item, depth=depth + 1) for item in value[:100]]
    return _redact_scalar(value)


def contains_sensitive_value(value, *, depth: int = 0) -> bool:
    """Deterministic check used by the firewall for outbound data controls."""
    if depth > 6:
        return False
    if isinstance(value, dict):
        for key, item in value.items():
            if is_sensitive_key(str(key)) and isinstance(item, str) and len(item) > 0:
                return True
            if contains_sensitive_value(item, depth=depth + 1):
                return True
        return False
    if isinstance(value, list):
        return any(contains_sensitive_value(item, depth=depth + 1) for item in value[:100])
    if isinstance(value, str):
        return bool(detect_secrets(value)) or bool(_EMAIL_RE.search(value))
    return False


def classify_sensitive_text(text: str) -> list[str]:
    """Return coarse categories present in text (secrets, email, phone, card)."""
    categories: list[str] = []
    if not text:
        return categories
    categories.extend(detect_secrets(text))
    if _EMAIL_RE.search(text):
        categories.append("email")
    if _PHONE_RE.search(text):
        categories.append("phone")
    if re.search(r"\b(?:\d[ -]*?){13,19}\b", text):
        categories.append("possible_card_number")
    return categories
