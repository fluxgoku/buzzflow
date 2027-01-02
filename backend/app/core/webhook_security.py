from __future__ import annotations

import hashlib
import hmac
import time


class WebhookAuthError(Exception):
    """Raised when an inbound webhook fails authentication or replay checks."""

    def __init__(self, message: str, status_code: int = 401) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def compute_webhook_signature(secret: str, raw_body: bytes, timestamp: str) -> str:
    """Compute hex HMAC-SHA256 signature over `<timestamp>.<raw_body>`."""
    signed_payload = timestamp.encode("utf-8") + b"." + raw_body
    return hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()


def verify_webhook_signature(
    *,
    secret: str,
    raw_body: bytes,
    signature_header: str | None,
    timestamp_header: str | None,
    replay_window_seconds: int = 300,
    now_epoch: float | None = None,
) -> None:
    """
    Constant-time HMAC-SHA256 verification with replay-window enforcement.
    Fails closed (503) if the server webhook secret is unconfigured.
    """
    if not secret:
        raise WebhookAuthError("Inbound webhook secret is not configured.", status_code=503)
    if not signature_header or not timestamp_header:
        raise WebhookAuthError("Missing webhook signature or timestamp header.", status_code=401)

    ts_raw = timestamp_header.strip()
    try:
        ts_val = int(ts_raw)
    except ValueError as exc:
        raise WebhookAuthError("Invalid webhook timestamp header.", status_code=401) from exc

    current = time.time() if now_epoch is None else now_epoch
    if abs(current - ts_val) > max(30, int(replay_window_seconds)):
        raise WebhookAuthError("Webhook timestamp is outside the allowed replay window.", status_code=401)

    provided = signature_header.strip()
    if provided.lower().startswith("sha256="):
        provided = provided[7:].strip()

    expected = compute_webhook_signature(secret, raw_body, ts_raw)
    if not hmac.compare_digest(expected.lower(), provided.lower()):
        raise WebhookAuthError("Invalid webhook signature.", status_code=401)
