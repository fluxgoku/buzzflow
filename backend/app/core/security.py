from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
    hash_len=32,
    salt_len=16,
)

# Precomputed dummy hash used to equalize login timing when an email is not found.
_DUMMY_PASSWORD_HASH = _password_hasher.hash(secrets.token_urlsafe(24))

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
OTP_RE = re.compile(r"^\d{6}$")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_now_iso() -> str:
    return utc_now().isoformat()


def utc_after_iso(*, seconds: int = 0, minutes: int = 0, hours: int = 0, days: int = 0) -> str:
    return (utc_now() + timedelta(seconds=seconds, minutes=minutes, hours=hours, days=days)).isoformat()


def is_expired(iso_timestamp: str) -> bool:
    parsed = datetime.fromisoformat(iso_timestamp)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return utc_now() >= parsed


def normalize_email(email: str) -> str:
    return email.strip().lower()


def validate_password_policy(password: str) -> list[str]:
    """Return a list of unmet password policy requirements (empty when valid)."""
    errors: list[str] = []
    if len(password) < 8:
        errors.append("at least 8 characters")
    if len(password) > 128:
        errors.append("no more than 128 characters")
    if not re.search(r"[A-Z]", password):
        errors.append("one uppercase letter")
    if not re.search(r"[a-z]", password):
        errors.append("one lowercase letter")
    if not re.search(r"\d", password):
        errors.append("one number")
    if not re.search(r"[^A-Za-z0-9]", password):
        errors.append("one special character")
    return errors


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError, ValueError):
        return False


def verify_dummy_password(password: str) -> None:
    """Spend comparable Argon2id time when an account does not exist."""
    verify_password(password, _DUMMY_PASSWORD_HASH)


def needs_password_rehash(password_hash: str) -> bool:
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except (InvalidHashError, ValueError):
        return False


def generate_opaque_token() -> str:
    """Generate a 256-bit URL-safe opaque token for sessions or password resets."""
    return secrets.token_urlsafe(32)


def hash_opaque_token(token: str) -> str:
    """Store only the SHA-256 digest of high-entropy opaque tokens."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_otp_code() -> str:
    """Generate a cryptographically random 6-digit OTP code."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp_code(code: str, secret_key: str, user_id: str) -> str:
    """HMAC-SHA256 hash binding the OTP to the server secret and owning user."""
    payload = f"{user_id}:{code}".encode("utf-8")
    return hmac.new(secret_key.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))
