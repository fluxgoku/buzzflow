from __future__ import annotations

import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qs, urlparse

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.email_service import EmailService  # noqa: E402


class CapturingEmailService(EmailService):
    """Test double that records dispatched OTP codes and reset URLs."""

    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self.otps: list[tuple[str, str]] = []
        self.resets: list[tuple[str, str]] = []

    def send_verification_otp(self, recipient: str, full_name: str, otp_code: str) -> str:
        self.otps.append((recipient, otp_code))
        return "sent"

    def send_password_reset(self, recipient: str, full_name: str, reset_url: str) -> str:
        self.resets.append((recipient, reset_url))
        return "sent"


class AuthApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = Settings(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="test-secret-key-for-hmac-only-32bytes!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            otp_resend_cooldown_seconds=60,
        )
        self.app = create_app(self.settings)
        self.email_spy = CapturingEmailService(self.settings)
        self.app.state.auth_service.email_service = self.email_spy
        self.client = TestClient(self.app, headers={"X-Requested-With": "BuzzFlow"})
        self.password = "StrongPass!2026"

    def _register_user(self, email: str = "alice@buzzflow.test", name: str = "Alice Owner"):
        return self.client.post(
            "/auth/register",
            json={
                "full_name": name,
                "email": email,
                "password": self.password,
                "confirm_password": self.password,
            },
        )

    def _verify_latest_otp(self, email: str = "alice@buzzflow.test"):
        code = [c for e, c in self.email_spy.otps if e == email.lower()][-1]
        return self.client.post("/auth/verify-email", json={"email": email, "code": code})

    def test_register_duplicate_and_password_hash(self) -> None:
        res = self._register_user("  Alice@BuzzFlow.Test  ")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["email_delivery"], "sent")
        self.assertTrue(res.json()["requires_verification"])

        # Duplicate normalized email rejected
        dup = self._register_user("alice@buzzflow.test")
        self.assertEqual(dup.status_code, 409)

        # Password stored as Argon2id hash, never plaintext
        row = self.app.state.db.connect().execute(
            "SELECT password_hash, email FROM users WHERE email = ?",
            ("alice@buzzflow.test",),
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertTrue(row["password_hash"].startswith("$argon2"))
        self.assertNotIn(self.password, row["password_hash"])

    def test_login_blocked_until_verified_and_otp_single_use(self) -> None:
        self._register_user()

        unverified = self.client.post(
            "/auth/login", json={"email": "alice@buzzflow.test", "password": self.password}
        )
        self.assertEqual(unverified.status_code, 403)

        bad_otp = self.client.post(
            "/auth/verify-email", json={"email": "alice@buzzflow.test", "code": "000000"}
        )
        self.assertEqual(bad_otp.status_code, 400)

        code = self.email_spy.otps[-1][1]
        ok = self.client.post(
            "/auth/verify-email", json={"email": "alice@buzzflow.test", "code": code}
        )
        self.assertEqual(ok.status_code, 200)

        # Reuse returns already verified message without re-issuing errors or leaking secrets
        reuse = self.client.post(
            "/auth/verify-email", json={"email": "alice@buzzflow.test", "code": code}
        )
        self.assertEqual(reuse.status_code, 200)

    def test_expired_otp_rejected(self) -> None:
        self._register_user()
        code = self.email_spy.otps[-1][1]
        past = (datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat()
        conn = self.app.state.db.connect()
        conn.execute("UPDATE email_otps SET expires_at = ?", (past,))
        conn.commit()

        res = self.client.post(
            "/auth/verify-email", json={"email": "alice@buzzflow.test", "code": code}
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("expired", res.json()["detail"].lower())

    def test_resend_otp_cooldown(self) -> None:
        self._register_user()
        res = self.client.post("/auth/resend-otp", json={"email": "alice@buzzflow.test"})
        self.assertEqual(res.status_code, 429)

    def test_login_invalid_credentials_enumeration_safe(self) -> None:
        self._register_user()
        self._verify_latest_otp()

        wrong_pw = self.client.post(
            "/auth/login", json={"email": "alice@buzzflow.test", "password": "WrongPassword!1"}
        )
        missing_user = self.client.post(
            "/auth/login", json={"email": "nobody@buzzflow.test", "password": "WrongPassword!1"}
        )
        self.assertEqual(wrong_pw.status_code, 401)
        self.assertEqual(missing_user.status_code, 401)
        self.assertEqual(wrong_pw.json()["detail"], missing_user.json()["detail"])

    def test_login_cookie_me_logout_and_invalidation(self) -> None:
        self._register_user()
        self._verify_latest_otp()

        # Unauthorized before login
        self.assertEqual(self.client.get("/auth/me").status_code, 401)

        login = self.client.post(
            "/auth/login",
            json={"email": "alice@buzzflow.test", "password": self.password, "remember_me": True},
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("httponly", login.headers.get("set-cookie", "").lower())
        self.assertIn("samesite=lax", login.headers.get("set-cookie", "").lower())

        me = self.client.get("/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertNotIn("password_hash", me.json()["user"])
        self.assertEqual(len(me.json()["workspaces"]), 1)

        logout = self.client.post("/auth/logout", headers={"X-Requested-With": "BuzzFlow"})
        self.assertEqual(logout.status_code, 200)
        self.assertEqual(self.client.get("/auth/me").status_code, 401)

    def test_forgot_and_reset_password_revokes_sessions(self) -> None:
        self._register_user()
        self._verify_latest_otp()
        self.client.post(
            "/auth/login", json={"email": "alice@buzzflow.test", "password": self.password}
        )

        # Generic enumeration-safe response for unknown vs known emails
        unknown = self.client.post("/auth/forgot-password", json={"email": "ghost@buzzflow.test"})
        known = self.client.post("/auth/forgot-password", json={"email": "alice@buzzflow.test"})
        self.assertEqual(unknown.status_code, 200)
        self.assertEqual(known.status_code, 200)
        self.assertEqual(unknown.json()["message"], known.json()["message"])

        reset_url = self.email_spy.resets[-1][1]
        token = parse_qs(urlparse(reset_url).query)["token"][0]

        # Invalid token rejected
        bad = self.client.post(
            "/auth/reset-password",
            json={
                "token": "invalid-reset-token-123456789",
                "new_password": "NewStrongPass!2026",
                "confirm_password": "NewStrongPass!2026",
            },
        )
        self.assertEqual(bad.status_code, 400)

        # Valid reset succeeds and revokes existing session
        ok = self.client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": "NewStrongPass!2026",
                "confirm_password": "NewStrongPass!2026",
            },
        )
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(self.client.get("/auth/me").status_code, 401)

        # Token reuse rejected
        reuse = self.client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": "AnotherPass!2026",
                "confirm_password": "AnotherPass!2026",
            },
        )
        self.assertEqual(reuse.status_code, 400)

        # New password works
        relogin = self.client.post(
            "/auth/login", json={"email": "alice@buzzflow.test", "password": "NewStrongPass!2026"}
        )
        self.assertEqual(relogin.status_code, 200)

    def test_expired_reset_token_rejected(self) -> None:
        self._register_user()
        self._verify_latest_otp()
        self.client.post("/auth/forgot-password", json={"email": "alice@buzzflow.test"})
        token = parse_qs(urlparse(self.email_spy.resets[-1][1]).query)["token"][0]
        past = (datetime.now(timezone.utc) - timedelta(minutes=45)).isoformat()
        conn = self.app.state.db.connect()
        conn.execute("UPDATE password_reset_tokens SET expires_at = ?", (past,))
        conn.commit()

        res = self.client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": "NewStrongPass!2026",
                "confirm_password": "NewStrongPass!2026",
            },
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("expired", res.json()["detail"].lower())

    def test_workspace_isolation_and_csrf_origin(self) -> None:
        self._register_user("alice@buzzflow.test", "Alice")
        self._verify_latest_otp("alice@buzzflow.test")
        alice_login = self.client.post(
            "/auth/login", json={"email": "alice@buzzflow.test", "password": self.password}
        )
        alice_ws = alice_login.json()["workspaces"][0]["id"]

        # Alice can access her own workspace
        self.assertEqual(
            self.client.get("/workspaces/active", headers={"X-Workspace-Id": alice_ws}).status_code,
            200,
        )

        # Bob registers separately
        self._register_user("bob@buzzflow.test", "Bob")
        self._verify_latest_otp("bob@buzzflow.test")
        self.client.post(
            "/auth/login", json={"email": "bob@buzzflow.test", "password": self.password}
        )

        # Bob CANNOT access Alice's workspace
        denied = self.client.get("/workspaces/active", headers={"X-Workspace-Id": alice_ws})
        self.assertEqual(denied.status_code, 403)

        # Cross-origin CSRF POST rejected (even with X-Requested-With header)
        csrf = self.client.post(
            "/auth/logout", headers={"Origin": "https://evil.example"}
        )
        self.assertEqual(csrf.status_code, 403)

        # Missing Origin + Referer + X-Requested-With on cookie-authenticated POST rejected
        bare_client = TestClient(self.app, cookies=self.client.cookies)
        bare_csrf = bare_client.post("/auth/logout")
        self.assertEqual(bare_csrf.status_code, 403)

        # Cross-origin Referer rejected
        bad_referer = self.client.post(
            "/auth/logout", headers={"Referer": "https://evil.example/form"}
        )
        self.assertEqual(bad_referer.status_code, 403)

        # Allowed Referer accepted
        good_referer = self.client.post(
            "/auth/logout", headers={"Referer": "http://localhost:3000/"}
        )
        self.assertEqual(good_referer.status_code, 200)

    def test_enumeration_safe_forgot_and_resend_and_smtp_failure(self) -> None:
        self._register_user()
        self.app.state.auth_service.email_service = EmailService(self.settings)

        # Resend OTP unknown vs known (after cooldown) return identical body
        conn = self.app.state.db.connect()
        past = (datetime.now(timezone.utc) - timedelta(seconds=120)).isoformat()
        conn.execute("UPDATE email_otps SET created_at = ?", (past,))
        conn.commit()
        unk_resend = self.client.post("/auth/resend-otp", json={"email": "nobody@buzzflow.test"})
        knw_resend = self.client.post("/auth/resend-otp", json={"email": "alice@buzzflow.test"})
        self.assertEqual(unk_resend.json(), knw_resend.json())
        self.assertIsNone(knw_resend.json()["email_delivery"])

        # Forgot password unknown vs known return identical body
        unk_forgot = self.client.post("/auth/forgot-password", json={"email": "nobody@buzzflow.test"})
        knw_forgot = self.client.post("/auth/forgot-password", json={"email": "alice@buzzflow.test"})
        self.assertEqual(unk_forgot.json(), knw_forgot.json())
        self.assertIsNone(knw_forgot.json()["email_delivery"])

        # SMTP connection failure returns "failed" safely without crashing
        bad_smtp_settings = Settings(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="test-secret-key-for-hmac-only-32bytes!",
            smtp_host="127.0.0.1",
            smtp_port=1,
            smtp_use_tls=False,
        )
        bad_svc = EmailService(bad_smtp_settings)
        self.assertEqual(bad_svc.send_verification_otp("a@b.test", "A", "123456"), "failed")

    def test_production_requires_auth_secret_key(self) -> None:
        with self.assertRaises(ValueError):
            Settings(environment="production", auth_secret_key="")
        ok = Settings(environment="production", auth_secret_key="a-real-production-secret-key")
        self.assertTrue(ok.session_cookie_secure)


if __name__ == "__main__":
    unittest.main()
