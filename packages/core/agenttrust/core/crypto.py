"""Cryptographic primitives.

Only established libraries are used (``cryptography`` and ``PyJWT``). No
custom cryptographic algorithms are implemented here.

Key management
--------------
Agent credentials are RS256 JWTs. The signing key is loaded from, in order:

1. ``AGENT_TOKEN_PRIVATE_KEY_PEM`` / ``AGENT_TOKEN_PUBLIC_KEY_PEM`` env vars,
2. the JSON key file at ``AGENT_KEYS_FILE`` (default ``./data/agent_keys.json``),
3. a freshly generated key pair persisted to that file (development only).

In production ``validate_for_startup`` refuses to boot without an explicit key
reference, so ephemeral keys can never silently protect production traffic.
"""

from __future__ import annotations

import base64
import hashlib
import json
import logging
import time
import uuid
from pathlib import Path

import jwt
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPrivateKey, RSAPublicKey

from agenttrust.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


def _b64url_uint(value: int) -> str:
    raw = value.to_bytes((value.bit_length() + 7) // 8, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


class KeyManager:
    """Holds the RSA key pair used to sign and verify agent credentials."""

    def __init__(self, private_key: RSAPrivateKey, public_key: RSAPublicKey):
        self._private_key = private_key
        self._public_key = public_key
        numbers = public_key.public_numbers()
        thumb = hashlib.sha256(f"{numbers.n}:{numbers.e}".encode()).hexdigest()[:16]
        self.kid = f"at-{thumb}"

    # -- construction -----------------------------------------------------
    @classmethod
    def from_pem(cls, private_pem: str, public_pem: str) -> KeyManager:
        private_key = serialization.load_pem_private_key(private_pem.encode(), password=None)
        public_key = serialization.load_pem_public_key(public_pem.encode())
        if not isinstance(private_key, RSAPrivateKey) or not isinstance(public_key, RSAPublicKey):
            raise TypeError("AgentTrust requires an RSA key pair")
        return cls(private_key, public_key)

    @classmethod
    def generate(cls) -> KeyManager:
        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        return cls(private_key, private_key.public_key())

    # -- serialisation ----------------------------------------------------
    def private_pem(self) -> str:
        return self._private_key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode()

    def public_pem(self) -> str:
        return self._public_key.public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        ).decode()

    # -- operations -------------------------------------------------------
    def sign(self, claims: dict) -> str:
        return jwt.encode(claims, self.private_pem(), algorithm="RS256", headers={"kid": self.kid})

    def verify(self, token: str, *, issuer: str, audience: str) -> dict:
        return jwt.decode(
            token,
            self.public_pem(),
            algorithms=["RS256"],
            issuer=issuer,
            audience=audience,
            options={"require": ["exp", "iat", "iss", "aud", "sub"]},
        )

    def jwks(self) -> dict:
        numbers = self._public_key.public_numbers()
        return {
            "keys": [
                {
                    "kty": "RSA",
                    "use": "sig",
                    "alg": "RS256",
                    "kid": self.kid,
                    "n": _b64url_uint(numbers.n),
                    "e": _b64url_uint(numbers.e),
                }
            ]
        }

    def sign_bytes(self, payload: bytes) -> str:
        """Detached RS256 signature used for agent passports."""
        signature = self._private_key.sign(payload, padding.PKCS1v15(), hashes.SHA256())
        return base64.urlsafe_b64encode(signature).decode("ascii")

    def verify_bytes(self, payload: bytes, signature_b64: str) -> bool:
        try:
            signature = base64.urlsafe_b64decode(signature_b64.encode())
            self._public_key.verify(signature, payload, padding.PKCS1v15(), hashes.SHA256())
            return True
        except Exception:
            return False


_key_manager: KeyManager | None = None


def _keys_path(settings: Settings) -> Path:
    return Path(settings.agent_keys_file)


def get_key_manager(settings: Settings | None = None) -> KeyManager:
    global _key_manager
    if _key_manager is not None:
        return _key_manager

    settings = settings or get_settings()

    if settings.agent_token_private_key_pem and settings.agent_token_public_key_pem:
        _key_manager = KeyManager.from_pem(
            settings.agent_token_private_key_pem, settings.agent_token_public_key_pem
        )
        return _key_manager

    path = _keys_path(settings)
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            _key_manager = KeyManager.from_pem(data["private_pem"], data["public_pem"])
            return _key_manager
        except Exception as exc:  # pragma: no cover - corrupt dev file
            logger.warning("Could not load agent key file %s: %s", path, exc)

    if settings.is_production:
        raise RuntimeError(
            "No agent signing key configured in production. Set "
            "AGENT_TOKEN_PRIVATE_KEY_PEM/AGENT_TOKEN_PUBLIC_KEY_PEM or TOKEN_SIGNING_KEY_REFERENCE."
        )

    _key_manager = KeyManager.generate()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"private_pem": _key_manager.private_pem(), "public_pem": _key_manager.public_pem()}),
        encoding="utf-8",
    )
    logger.warning("Generated ephemeral agent signing key at %s (development only)", path)
    return _key_manager


def reset_key_manager_for_tests() -> None:
    global _key_manager
    _key_manager = None


# ---------------------------------------------------------------------------
# Hashing / identifiers
# ---------------------------------------------------------------------------


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex}"


def new_jti() -> str:
    return uuid.uuid4().hex


def sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def canonical_json(value: object) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), default=str)


def request_digest(payload: dict) -> str:
    """Stable digest binding an approval to the exact request it approved."""
    return sha256_hex(canonical_json(payload))


# ---------------------------------------------------------------------------
# Credential encryption (tool downstream secrets)
# ---------------------------------------------------------------------------

_fernet: Fernet | None = None


def get_fernet(settings: Settings | None = None) -> Fernet:
    global _fernet
    if _fernet is not None:
        return _fernet
    settings = settings or get_settings()
    key = settings.credential_encryption_key
    if key:
        _fernet = Fernet(key.encode() if isinstance(key, str) else key)
        return _fernet
    if settings.is_production:
        raise RuntimeError("CREDENTIAL_ENCRYPTION_KEY is required in production")
    dev_file = Path("./data/dev_fernet.key")
    dev_file.parent.mkdir(parents=True, exist_ok=True)
    if dev_file.exists():
        key_bytes = dev_file.read_bytes().strip()
    else:
        key_bytes = Fernet.generate_key()
        dev_file.write_bytes(key_bytes)
    _fernet = Fernet(key_bytes)
    return _fernet


def encrypt_secret(value: str) -> str:
    return get_fernet().encrypt(value.encode()).decode()


def decrypt_secret(value: str) -> str:
    return get_fernet().decrypt(value.encode()).decode()


def mask_secret(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}…{value[-4:]}"


# ---------------------------------------------------------------------------
# Hash-chained audit log
# ---------------------------------------------------------------------------


def audit_hash(prev_hash: str, event_payload: dict) -> str:
    """Compute the next link of the audit hash chain.

    ``prev_hash`` is the ``event_hash`` of the previous event in the same
    organization (or the zero hash for the first event). This detects offline
    tampering of individual rows, but it is not a substitute for an external
    anchor / WORM storage: an actor with write access to the whole table can
    recompute the chain. See THREAT_MODEL.md.
    """
    material = f"{prev_hash}|{canonical_json(event_payload)}"
    return sha256_hex(material)


ZERO_HASH = "0" * 64


def utc_timestamp() -> float:
    return time.time()
