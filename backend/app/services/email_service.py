from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import Settings

logger = logging.getLogger("buzzflow.email")


class EmailService:
    """
    SMTP email delivery adapter.

    Integration contract for Developer 2:
    When Celery/ActivePieces notification workers are ready, dispatch
    `send_verification_otp` and `send_password_reset` through that queue
    instead of sending inline.

    Never claims delivery succeeded when SMTP is unconfigured.
    """

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def is_configured(self) -> bool:
        return bool(self.settings.smtp_host)

    def send_verification_otp(self, recipient: str, full_name: str, otp_code: str) -> str:
        subject = "Your BuzzFlow verification code"
        body = (
            f"Hi {full_name},\n\n"
            f"Your BuzzFlow email verification code is: {otp_code}\n\n"
            f"This code expires in {self.settings.otp_ttl_minutes} minutes and can only be used once.\n"
            "If you did not create a BuzzFlow account, you can safely ignore this email.\n"
        )
        return self._dispatch(recipient, subject, body, dev_hint=f"OTP={otp_code}")

    def send_password_reset(self, recipient: str, full_name: str, reset_url: str) -> str:
        subject = "Reset your BuzzFlow password"
        body = (
            f"Hi {full_name},\n\n"
            "We received a request to reset your BuzzFlow password.\n"
            f"Use this single-use link within {self.settings.reset_token_ttl_minutes} minutes:\n\n"
            f"{reset_url}\n\n"
            "If you did not request a password reset, you can safely ignore this email.\n"
        )
        return self._dispatch(recipient, subject, body, dev_hint=f"RESET_URL={reset_url}")

    def _dispatch(self, recipient: str, subject: str, body: str, *, dev_hint: str) -> str:
        if not self.is_configured:
            if self.settings.dev_log_codes and self.settings.environment != "production":
                # Local development only — never log secrets in production.
                logger.warning(
                    "[DEV EMAIL NOT SENT - SMTP UNCONFIGURED] to=%s subject=%r %s",
                    recipient,
                    subject,
                    dev_hint,
                )
            else:
                logger.warning(
                    "SMTP is not configured; email could not be delivered (subject=%r).",
                    subject,
                )
            return "unconfigured"

        msg = EmailMessage()
        msg["From"] = self.settings.email_from
        msg["To"] = recipient
        msg["Subject"] = subject
        msg.set_content(body)

        try:
            if self.settings.smtp_port == 465:
                with smtplib.SMTP_SSL(
                    self.settings.smtp_host, self.settings.smtp_port, timeout=10
                ) as client:
                    if self.settings.smtp_user:
                        client.login(self.settings.smtp_user, self.settings.smtp_password)
                    client.send_message(msg)
            else:
                with smtplib.SMTP(
                    self.settings.smtp_host, self.settings.smtp_port, timeout=10
                ) as client:
                    if self.settings.smtp_use_tls:
                        client.starttls()
                    if self.settings.smtp_user:
                        client.login(self.settings.smtp_user, self.settings.smtp_password)
                    client.send_message(msg)
            return "sent"
        except (smtplib.SMTPException, OSError) as exc:
            # Never log OTP codes, reset links, or SMTP credentials on failure.
            logger.error(
                "SMTP email delivery failed (subject=%r, host=%s, port=%s, error=%s).",
                subject,
                self.settings.smtp_host,
                self.settings.smtp_port,
                type(exc).__name__,
            )
            return "failed"
