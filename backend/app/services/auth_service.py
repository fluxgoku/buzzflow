from __future__ import annotations

import re
import sqlite3
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from app.core.config import Settings
from app.core.security import (
    constant_time_equals,
    generate_opaque_token,
    generate_otp_code,
    hash_opaque_token,
    hash_otp_code,
    hash_password,
    is_expired,
    needs_password_rehash,
    normalize_email,
    utc_after_iso,
    utc_now,
    utc_now_iso,
    verify_dummy_password,
    verify_password,
)
from app.db.connection import Database
from app.services.email_service import EmailService


class AuthServiceError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


@dataclass(frozen=True)
class SessionIssueResult:
    raw_token: str
    max_age_seconds: int
    user: dict
    workspaces: list[dict]


def _slugify(value: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-") or "workspace"
    return f"{base[:40]}-{uuid.uuid4().hex[:6]}"


def _serialize_user(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "is_active": bool(row["is_active"]),
        "is_email_verified": bool(row["is_email_verified"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


class AuthService:
    def __init__(self, db: Database, settings: Settings, email_service: EmailService) -> None:
        self.db = db
        self.settings = settings
        self.email_service = email_service

    def _conn(self) -> sqlite3.Connection:
        return self.db.connect()

    def _close_if_needed(self, conn: sqlite3.Connection) -> None:
        if self.db._memory_conn is None:
            conn.close()

    def _list_workspaces(self, conn: sqlite3.Connection, user_id: str) -> list[dict]:
        rows = conn.execute(
            """
            SELECT w.id, w.name, w.slug, w.plan, m.role
            FROM workspaces w
            INNER JOIN workspace_members m ON m.workspace_id = w.id
            WHERE m.user_id = ?
            ORDER BY w.created_at ASC
            """,
            (user_id,),
        ).fetchall()
        return [
            {
                "id": row["id"],
                "name": row["name"],
                "slug": row["slug"],
                "plan": row["plan"],
                "role": row["role"],
            }
            for row in rows
        ]

    def _issue_otp(self, conn: sqlite3.Connection, *, user_id: str, email: str) -> str:
        now = utc_now_iso()
        # Invalidate previous unused OTPs for this user so only the latest code works.
        conn.execute(
            "UPDATE email_otps SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
            (now, user_id),
        )
        code = generate_otp_code()
        code_hash = hash_otp_code(code, self.settings.auth_secret_key, user_id)
        conn.execute(
            """
            INSERT INTO email_otps (id, user_id, email, code_hash, attempts, expires_at, used_at, created_at)
            VALUES (?, ?, ?, ?, 0, ?, NULL, ?)
            """,
            (
                str(uuid.uuid4()),
                user_id,
                email,
                code_hash,
                utc_after_iso(minutes=self.settings.otp_ttl_minutes),
                now,
            ),
        )
        return code

    def register(
        self,
        *,
        full_name: str,
        email: str,
        password: str,
        confirm_password: str,
    ) -> dict:
        if password != confirm_password:
            raise AuthServiceError("Passwords do not match.", 400)

        normalized_email = normalize_email(email)
        now = utc_now_iso()
        conn = self._conn()
        try:
            existing = conn.execute(
                "SELECT id FROM users WHERE email = ?", (normalized_email,)
            ).fetchone()
            if existing is not None:
                raise AuthServiceError(
                    "An account with this email address already exists.", 409
                )

            user_id = str(uuid.uuid4())
            workspace_id = str(uuid.uuid4())
            pw_hash = hash_password(password)
            first_name = full_name.split()[0]
            workspace_name = f"{first_name}'s Workspace"

            conn.execute(
                """
                INSERT INTO users (id, full_name, email, password_hash, is_active, is_email_verified, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, 0, ?, ?)
                """,
                (user_id, full_name, normalized_email, pw_hash, now, now),
            )
            conn.execute(
                """
                INSERT INTO workspaces (id, name, slug, plan, created_by_user_id, created_at, updated_at)
                VALUES (?, ?, ?, 'Free workspace', ?, ?, ?)
                """,
                (workspace_id, workspace_name, _slugify(workspace_name), user_id, now, now),
            )
            conn.execute(
                """
                INSERT INTO workspace_members (id, workspace_id, user_id, role, created_at)
                VALUES (?, ?, ?, 'owner', ?)
                """,
                (str(uuid.uuid4()), workspace_id, user_id, now),
            )
            otp_code = self._issue_otp(conn, user_id=user_id, email=normalized_email)
            conn.commit()
        except sqlite3.IntegrityError as exc:
            conn.rollback()
            raise AuthServiceError(
                "An account with this email address already exists.", 409
            ) from exc
        finally:
            self._close_if_needed(conn)

        delivery = self.email_service.send_verification_otp(
            normalized_email, full_name, otp_code
        )
        return {
            "message": (
                "Account created. Please enter the 6-digit verification code sent to your email."
                if delivery == "sent"
                else "Account created. Email delivery is not configured in this environment yet — contact your administrator or check local dev logs."
            ),
            "email_delivery": delivery,
            "requires_verification": True,
            "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
        }

    def verify_email(self, *, email: str, code: str) -> dict:
        normalized_email = normalize_email(email)
        conn = self._conn()
        try:
            user = conn.execute(
                "SELECT * FROM users WHERE email = ?", (normalized_email,)
            ).fetchone()
            if user is None:
                raise AuthServiceError("Invalid or expired verification code.", 400)
            if bool(user["is_email_verified"]):
                return {"message": "Email address is already verified."}

            otp_row = conn.execute(
                """
                SELECT * FROM email_otps
                WHERE user_id = ? AND used_at IS NULL
                ORDER BY created_at DESC
                LIMIT 1
                """,
                (user["id"],),
            ).fetchone()
            if otp_row is None:
                raise AuthServiceError("Invalid or expired verification code.", 400)

            if is_expired(otp_row["expires_at"]):
                conn.execute(
                    "UPDATE email_otps SET used_at = ? WHERE id = ?",
                    (utc_now_iso(), otp_row["id"]),
                )
                conn.commit()
                raise AuthServiceError("Verification code has expired. Please request a new code.", 400)

            if otp_row["attempts"] >= self.settings.otp_max_attempts:
                conn.execute(
                    "UPDATE email_otps SET used_at = ? WHERE id = ?",
                    (utc_now_iso(), otp_row["id"]),
                )
                conn.commit()
                raise AuthServiceError("Too many invalid attempts. Please request a new code.", 429)

            expected_hash = hash_otp_code(
                code.strip(), self.settings.auth_secret_key, user["id"]
            )
            if not constant_time_equals(expected_hash, otp_row["code_hash"]):
                conn.execute(
                    "UPDATE email_otps SET attempts = attempts + 1 WHERE id = ?",
                    (otp_row["id"],),
                )
                conn.commit()
                raise AuthServiceError("Invalid or expired verification code.", 400)

            now = utc_now_iso()
            conn.execute(
                "UPDATE email_otps SET used_at = ? WHERE id = ?",
                (now, otp_row["id"]),
            )
            conn.execute(
                "UPDATE users SET is_email_verified = 1, updated_at = ? WHERE id = ?",
                (now, user["id"]),
            )
            conn.commit()
            return {"message": "Email verified successfully. You can now sign in."}
        finally:
            self._close_if_needed(conn)

    def resend_otp(self, *, email: str) -> dict:
        normalized_email = normalize_email(email)
        generic_msg = "If an unverified account matches that email, a new verification code has been generated."
        conn = self._conn()
        otp_code: str | None = None
        full_name = ""
        try:
            user = conn.execute(
                "SELECT * FROM users WHERE email = ?", (normalized_email,)
            ).fetchone()
            if user is None or bool(user["is_email_verified"]):
                return {
                    "message": generic_msg,
                    "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
                }

            latest = conn.execute(
                "SELECT created_at FROM email_otps WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
                (user["id"],),
            ).fetchone()
            if latest is not None:
                created_at = datetime.fromisoformat(latest["created_at"])
                if created_at.tzinfo is None:
                    created_at = created_at.replace(tzinfo=timezone.utc)
                elapsed = (utc_now() - created_at).total_seconds()
                if elapsed < self.settings.otp_resend_cooldown_seconds:
                    remaining = max(1, int(self.settings.otp_resend_cooldown_seconds - elapsed))
                    raise AuthServiceError(
                        f"Please wait {remaining} seconds before requesting another code.",
                        429,
                    )

            otp_code = self._issue_otp(conn, user_id=user["id"], email=normalized_email)
            full_name = user["full_name"]
            conn.commit()
        finally:
            self._close_if_needed(conn)

        delivery = "unconfigured"
        if otp_code is not None:
            delivery = self.email_service.send_verification_otp(
                normalized_email, full_name, otp_code
            )
        return {
            "message": generic_msg,
            "email_delivery": delivery,
            "cooldown_seconds": self.settings.otp_resend_cooldown_seconds,
        }

    def login(
        self,
        *,
        email: str,
        password: str,
        remember_me: bool = False,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> SessionIssueResult:
        normalized_email = normalize_email(email)
        generic_error = AuthServiceError("Incorrect email or password.", 401)
        conn = self._conn()
        try:
            user = conn.execute(
                "SELECT * FROM users WHERE email = ?", (normalized_email,)
            ).fetchone()
            if user is None:
                verify_dummy_password(password)
                raise generic_error

            if not verify_password(password, user["password_hash"]):
                raise generic_error

            if not bool(user["is_active"]):
                raise AuthServiceError("Your account has been deactivated. Contact support.", 403)

            if not bool(user["is_email_verified"]):
                raise AuthServiceError(
                    "Please verify your email address before signing in.", 403
                )

            now = utc_now_iso()
            if needs_password_rehash(user["password_hash"]):
                conn.execute(
                    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                    (hash_password(password), now, user["id"]),
                )

            raw_token = generate_opaque_token()
            token_hash = hash_opaque_token(raw_token)
            if remember_me:
                expires_at = utc_after_iso(days=self.settings.session_remember_ttl_days)
                max_age = self.settings.session_remember_ttl_days * 86400
            else:
                expires_at = utc_after_iso(hours=self.settings.session_ttl_hours)
                max_age = self.settings.session_ttl_hours * 3600

            conn.execute(
                """
                INSERT INTO auth_sessions (id, user_id, token_hash, remember_me, expires_at, revoked_at, user_agent, ip_address, created_at)
                VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    user["id"],
                    token_hash,
                    1 if remember_me else 0,
                    expires_at,
                    (user_agent or "")[:255],
                    (ip_address or "")[:64],
                    now,
                ),
            )
            workspaces = self._list_workspaces(conn, user["id"])
            conn.commit()
            return SessionIssueResult(
                raw_token=raw_token,
                max_age_seconds=max_age,
                user=_serialize_user(user),
                workspaces=workspaces,
            )
        finally:
            self._close_if_needed(conn)

    def get_session_context(self, raw_token: str | None) -> dict | None:
        if not raw_token:
            return None
        token_hash = hash_opaque_token(raw_token)
        conn = self._conn()
        try:
            row = conn.execute(
                """
                SELECT s.id AS session_id, s.expires_at, s.revoked_at, u.*
                FROM auth_sessions s
                INNER JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                """,
                (token_hash,),
            ).fetchone()
            if row is None:
                return None
            if row["revoked_at"] is not None or is_expired(row["expires_at"]):
                return None
            if not bool(row["is_active"]) or not bool(row["is_email_verified"]):
                return None
            workspaces = self._list_workspaces(conn, row["id"])
            return {
                "session_id": row["session_id"],
                "user": _serialize_user(row),
                "workspaces": workspaces,
            }
        finally:
            self._close_if_needed(conn)

    def logout(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        token_hash = hash_opaque_token(raw_token)
        conn = self._conn()
        try:
            conn.execute(
                "UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL",
                (utc_now_iso(), token_hash),
            )
            conn.commit()
        finally:
            self._close_if_needed(conn)

    def forgot_password(self, *, email: str) -> dict:
        normalized_email = normalize_email(email)
        generic_msg = (
            "If an account with that email exists, we have sent instructions to reset your password."
        )
        conn = self._conn()
        raw_reset_token: str | None = None
        full_name = ""
        try:
            user = conn.execute(
                "SELECT * FROM users WHERE email = ? AND is_active = 1",
                (normalized_email,),
            ).fetchone()
            if user is None:
                return {"message": generic_msg}

            now = utc_now_iso()
            # Invalidate prior unused reset tokens.
            conn.execute(
                "UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL",
                (now, user["id"]),
            )
            raw_reset_token = generate_opaque_token()
            conn.execute(
                """
                INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
                VALUES (?, ?, ?, ?, NULL, ?)
                """,
                (
                    str(uuid.uuid4()),
                    user["id"],
                    hash_opaque_token(raw_reset_token),
                    utc_after_iso(minutes=self.settings.reset_token_ttl_minutes),
                    now,
                ),
            )
            full_name = user["full_name"]
            conn.commit()
        finally:
            self._close_if_needed(conn)

        reset_url = f"{self.settings.frontend_url}/reset-password?token={raw_reset_token}"
        delivery = self.email_service.send_password_reset(
            normalized_email, full_name, reset_url
        )
        return {"message": generic_msg, "email_delivery": delivery}

    def reset_password(
        self,
        *,
        token: str,
        new_password: str,
        confirm_password: str,
    ) -> dict:
        if new_password != confirm_password:
            raise AuthServiceError("Passwords do not match.", 400)

        token_hash = hash_opaque_token(token.strip())
        conn = self._conn()
        try:
            row = conn.execute(
                "SELECT * FROM password_reset_tokens WHERE token_hash = ?",
                (token_hash,),
            ).fetchone()
            if row is None or row["used_at"] is not None:
                raise AuthServiceError("Invalid or expired password reset link.", 400)
            if is_expired(row["expires_at"]):
                conn.execute(
                    "UPDATE password_reset_tokens SET used_at = ? WHERE id = ?",
                    (utc_now_iso(), row["id"]),
                )
                conn.commit()
                raise AuthServiceError(
                    "Password reset link has expired. Please request a new one.", 400
                )

            now = utc_now_iso()
            conn.execute(
                "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                (hash_password(new_password), now, row["user_id"]),
            )
            conn.execute(
                "UPDATE password_reset_tokens SET used_at = ? WHERE id = ?",
                (now, row["id"]),
            )
            # Revoke all existing sessions so stolen cookies are invalidated immediately.
            conn.execute(
                "UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
                (now, row["user_id"]),
            )
            conn.commit()
            return {"message": "Password reset successfully. Please sign in with your new password."}
        finally:
            self._close_if_needed(conn)

    def user_has_workspace_access(self, *, user_id: str, workspace_id: str) -> dict | None:
        conn = self._conn()
        try:
            row = conn.execute(
                """
                SELECT w.id, w.name, w.slug, w.plan, m.role
                FROM workspaces w
                INNER JOIN workspace_members m ON m.workspace_id = w.id
                WHERE m.user_id = ? AND w.id = ?
                """,
                (user_id, workspace_id),
            ).fetchone()
            if row is None:
                return None
            return {
                "id": row["id"],
                "name": row["name"],
                "slug": row["slug"],
                "plan": row["plan"],
                "role": row["role"],
            }
        finally:
            self._close_if_needed(conn)
