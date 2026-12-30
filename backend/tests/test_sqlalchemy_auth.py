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
from sqlalchemy import create_engine, event, select  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import (  # noqa: E402
    AuthSession,
    Base,
    EmailOtp,
    PasswordResetToken,
    User,
    Workspace,
    WorkspaceMember,
)
from app.services.email_service import EmailService  # noqa: E402
from app.services.sqlalchemy_auth_service import (  # noqa: E402
    PostgresDatabase,
    SqlAlchemyAuthService,
)


class _CapturingEmail(EmailService):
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


class SqlAlchemyAuthIntegrationTestCase(unittest.TestCase):
    """Runs auth, session, OTP, reset, and workspace checks through SQLAlchemy ORM."""

    def setUp(self) -> None:
        self.settings = Settings(
            environment="testing",
            database_url="sqlite:///:memory:",
            auth_secret_key="sqlalchemy-test-secret-key-32bytes!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            otp_resend_cooldown_seconds=60,
        )
        engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
            future=True,
        )

        @event.listens_for(engine, "connect")
        def _enable_sqlite_fk(dbapi_conn, _record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        Base.metadata.create_all(engine)

        db = PostgresDatabase.__new__(PostgresDatabase)
        db.database_url = "sqlite:///:memory:"
        db.engine = engine
        db.session_factory = sessionmaker(
            bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
        )

        self.db = db
        self.app = create_app(self.settings)
        self.email_spy = _CapturingEmail(self.settings)
        self.app.state.db = db
        self.app.state.auth_service = SqlAlchemyAuthService(
            db, self.settings, self.email_spy
        )
        self.client = TestClient(self.app, headers={"X-Requested-With": "BuzzFlow"})
        self.password = "StrongPass!2026"

    def tearDown(self) -> None:
        self.db.dispose()

    def _register_and_verify(self, email: str, name: str = "SQLAlchemy User") -> str:
        reg = self.client.post(
            "/auth/register",
            json={
                "full_name": name,
                "email": email,
                "password": self.password,
                "confirm_password": self.password,
            },
        )
        self.assertEqual(reg.status_code, 201)
        code = [c for e, c in self.email_spy.otps if e == email.lower()][-1]
        ver = self.client.post("/auth/verify-email", json={"email": email, "code": code})
        self.assertEqual(ver.status_code, 200)
        return code

    def test_full_auth_lifecycle_and_constraints(self) -> None:
        self._register_and_verify("sa.alice@buzzflow.test", "Alice SA")

        # Duplicate normalized email rejected
        dup = self.client.post(
            "/auth/register",
            json={
                "full_name": "Alice Dup",
                "email": "  SA.ALICE@BUZZFLOW.TEST ",
                "password": self.password,
                "confirm_password": self.password,
            },
        )
        self.assertEqual(dup.status_code, 409)

        # Login & verify session persisted via ORM
        login = self.client.post(
            "/auth/login",
            json={"email": "sa.alice@buzzflow.test", "password": self.password},
        )
        self.assertEqual(login.status_code, 200)
        alice_ws = login.json()["workspaces"][0]["id"]

        with self.db.session() as session:
            user = session.scalar(select(User).where(User.email == "sa.alice@buzzflow.test"))
            self.assertIsNotNone(user)
            self.assertTrue(user.password_hash.startswith("$argon2"))
            self.assertEqual(len(session.scalars(select(AuthSession)).all()), 1)
            self.assertEqual(len(session.scalars(select(EmailOtp)).all()), 1)
            self.assertEqual(len(session.scalars(select(Workspace)).all()), 1)
            self.assertEqual(len(session.scalars(select(WorkspaceMember)).all()), 1)

        # Workspace access control
        self.assertEqual(
            self.client.get("/workspaces/active", headers={"X-Workspace-Id": alice_ws}).status_code,
            200,
        )
        self._register_and_verify("sa.bob@buzzflow.test", "Bob SA")
        self.client.post(
            "/auth/login",
            json={"email": "sa.bob@buzzflow.test", "password": self.password},
        )
        self.assertEqual(
            self.client.get("/workspaces/active", headers={"X-Workspace-Id": alice_ws}).status_code,
            403,
        )

        # Forgot + reset password revokes all existing sessions
        unk = self.client.post("/auth/forgot-password", json={"email": "ghost@buzzflow.test"})
        knw = self.client.post("/auth/forgot-password", json={"email": "sa.alice@buzzflow.test"})
        self.assertEqual(unk.json(), knw.json())

        token = parse_qs(urlparse(self.email_spy.resets[-1][1]).query)["token"][0]
        with self.db.session() as session:
            self.assertEqual(len(session.scalars(select(PasswordResetToken)).all()), 1)

        reset = self.client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": "NewStrongPass!2026",
                "confirm_password": "NewStrongPass!2026",
            },
        )
        self.assertEqual(reset.status_code, 200)

        # Reset token reuse rejected
        reuse = self.client.post(
            "/auth/reset-password",
            json={
                "token": token,
                "new_password": "ThirdPass!2026",
                "confirm_password": "ThirdPass!2026",
            },
        )
        self.assertEqual(reuse.status_code, 400)

        # Expired reset token rejected
        self.client.post("/auth/forgot-password", json={"email": "sa.alice@buzzflow.test"})
        exp_token = parse_qs(urlparse(self.email_spy.resets[-1][1]).query)["token"][0]
        with self.db.session() as session:
            row = session.scalar(
                select(PasswordResetToken).where(PasswordResetToken.used_at.is_(None))
            )
            row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
            session.commit()
        exp_res = self.client.post(
            "/auth/reset-password",
            json={
                "token": exp_token,
                "new_password": "FourthPass!2026",
                "confirm_password": "FourthPass!2026",
            },
        )
        self.assertEqual(exp_res.status_code, 400)

        # Foreign-key cascade delete removes child rows for user
        with self.db.session() as session:
            alice = session.scalar(select(User).where(User.email == "sa.alice@buzzflow.test"))
            session.delete(alice)
            session.commit()
            remaining_sessions = session.scalars(
                select(AuthSession).where(AuthSession.user_id == alice.id)
            ).all()
            remaining_members = session.scalars(
                select(WorkspaceMember).where(WorkspaceMember.user_id == alice.id)
            ).all()
            self.assertEqual(remaining_sessions, [])
            self.assertEqual(remaining_members, [])


if __name__ == "__main__":
    unittest.main()
