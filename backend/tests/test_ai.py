from __future__ import annotations

import json
import sys
import unittest
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import httpx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.celery_app import (  # noqa: E402
    bind_ai_service,
    bind_job_service,
    bind_notification_service,
    celery_app,
)
from app.core.config import Settings  # noqa: E402
from app.core.task_config import NonRetryableTaskError, RetryableTaskError  # noqa: E402
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import Base, Customer, Invoice, Meeting, Task  # noqa: E402
from app.services.ai_service import AiService  # noqa: E402
from app.services.analytics_service import AnalyticsService  # noqa: E402
from app.services.anthropic_client import AiUnavailableError, AnthropicClient  # noqa: E402
from app.services.email_service import EmailService  # noqa: E402
from app.services.job_service import JobService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.sqlalchemy_auth_service import PostgresDatabase, SqlAlchemyAuthService  # noqa: E402
from app.workers.ai import generate_ai_insight_task  # noqa: E402

TEST_ORIGIN = "http://localhost:3000"
TEST_HEADERS = {"Origin": TEST_ORIGIN, "X-Requested-With": "BuzzFlow"}
FAKE_KEY = "sk-ant-test-secret-never-leak-999"


def _make_settings(**overrides) -> Settings:
    base = dict(
        environment="testing",
        database_url="sqlite:///:memory:",
        auth_secret_key="ai-test-secret-key-32-bytes-ok!!",
        allowed_origins=[TEST_ORIGIN],
        session_cookie_secure=False,
        redis_url="",
        celery_broker_url="",
        celery_result_backend="",
        ai_enabled=True,
        anthropic_api_key=FAKE_KEY,
        anthropic_model="claude-3-5-sonnet-20241022",
    )
    base.update(overrides)
    return Settings(**base)


def _create_shared_engine():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.close()

    Base.metadata.create_all(engine)
    return engine


def _anthropic_ok(request: httpx.Request) -> httpx.Response:
    assert request.headers.get("x-api-key") == FAKE_KEY
    return httpx.Response(
        200,
        json={
            "model": "claude-3-5-sonnet-20241022",
            "content": [{"type": "text", "text": "Advisory summary: prioritize overdue invoices."}],
            "usage": {"input_tokens": 120, "output_tokens": 24},
        },
    )


class AnthropicClientTestCase(unittest.TestCase):
    def test_client_success_unconfigured_auth_retry_and_timeout(self) -> None:
        settings = _make_settings()
        with httpx.Client(transport=httpx.MockTransport(_anthropic_ok)) as hc:
            res = AnthropicClient(settings, client=hc).generate_message(
                system_prompt="Be advisory.", user_prompt="Hello"
            )
        self.assertEqual(res["input_tokens"], 120)
        self.assertEqual(res["output_tokens"], 24)
        self.assertIn("Advisory summary", res["text"])

        # Unconfigured raises AiUnavailableError
        with self.assertRaises(AiUnavailableError):
            AnthropicClient(_make_settings(anthropic_api_key="")).generate_message(
                system_prompt="Be advisory.", user_prompt="Hello"
            )

        # Disabled raises AiUnavailableError
        with self.assertRaises(AiUnavailableError):
            AnthropicClient(_make_settings(ai_enabled=False)).generate_message(
                system_prompt="Be advisory.", user_prompt="Hello"
            )

        # 401 non-retryable, zero secret leak
        with httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(401, text="bad key"))
        ) as hc:
            with self.assertRaises(NonRetryableTaskError) as ctx:
                AnthropicClient(settings, client=hc).generate_message(
                    system_prompt="Be advisory.", user_prompt="Hello"
                )
            self.assertNotIn(FAKE_KEY, str(ctx.exception))

        # 429 & timeout retryable
        with httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(429, text="rate"))
        ) as hc:
            with self.assertRaises(RetryableTaskError):
                AnthropicClient(settings, client=hc).generate_message(
                    system_prompt="Be advisory.", user_prompt="Hello"
                )

        def _timeout(_r: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout("timeout")

        with httpx.Client(transport=httpx.MockTransport(_timeout)) as hc:
            with self.assertRaises(RetryableTaskError):
                AnthropicClient(settings, client=hc).generate_message(
                    system_prompt="Be advisory.", user_prompt="Hello"
                )


class AiApiAndIsolationTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = _make_settings()
        self.engine = _create_shared_engine()
        self.pg_db = PostgresDatabase.__new__(PostgresDatabase)
        self.pg_db.engine = self.engine
        self.pg_db.session_factory = sessionmaker(
            bind=self.engine, autoflush=False, autocommit=False, expire_on_commit=False
        )
        self.business_db = BusinessDatabase(self.settings, existing_engine=self.engine)
        self.analytics_svc = AnalyticsService(self.business_db)
        self.notif_svc = NotificationService(self.business_db)
        self.job_svc = JobService(self.business_db)
        self.http_client = httpx.Client(transport=httpx.MockTransport(_anthropic_ok))
        self.ai_client = AnthropicClient(self.settings, client=self.http_client)
        self.ai_svc = AiService(
            self.business_db, self.analytics_svc, self.ai_client, self.notif_svc
        )

        self.app = create_app(self.settings)
        self.app.state.db = self.pg_db
        self.app.state.auth_service = SqlAlchemyAuthService(
            self.pg_db, self.settings, EmailService(self.settings)
        )
        self.app.state.business_db = self.business_db
        self.app.state.analytics_service = self.analytics_svc
        self.app.state.notification_service = self.notif_svc
        self.app.state.job_service = self.job_svc
        self.app.state.anthropic_client = self.ai_client
        self.app.state.ai_service = self.ai_svc
        bind_job_service(self.job_svc)
        bind_notification_service(self.notif_svc)
        bind_ai_service(self.ai_svc)

        self.anon = TestClient(self.app)
        self.alice = self._register_and_login("alice.ai@buzzflow.test", "Alice AI")
        self.bob = self._register_and_login("bob.ai@buzzflow.test", "Bob AI")

        now = datetime.now(timezone.utc)
        with self.business_db.session() as session:
            c = Customer(
                id="cust-ai-1",
                workspace_id=self.alice["workspace_id"],
                name="Acme AI",
                email="acme@ai.test",
                status="Active",
                created_at=now,
                updated_at=now,
            )
            inv = Invoice(
                id="inv-ai-1",
                workspace_id=self.alice["workspace_id"],
                customer_id=c.id,
                invoice_number="INV-501",
                issue_date="2027-01-01",
                due_date="2027-01-15",
                status="Pending",
                subtotal=Decimal("1000.00"),
                tax_rate=Decimal("18.00"),
                tax=Decimal("180.00"),
                discount=Decimal("0.00"),
                total=Decimal("1180.00"),
                created_at=now,
                updated_at=now,
            )
            mtg = Meeting(
                id="mtg-ai-1",
                workspace_id=self.alice["workspace_id"],
                customer_id=c.id,
                title="Q1 Review",
                meeting_date="2027-01-12",
                start_time="10:00",
                end_time="11:00",
                status="Upcoming",
                created_at=now,
                updated_at=now,
            )
            tsk = Task(
                id="tsk-ai-1",
                workspace_id=self.alice["workspace_id"],
                title="Follow up on INV-501",
                priority="High",
                status="To Do",
                due_date="2027-01-14",
                created_at=now,
                updated_at=now,
            )
            session.add_all([c, inv, mtg, tsk])
            session.commit()

    def tearDown(self) -> None:
        bind_job_service(None)
        bind_notification_service(None)
        bind_ai_service(None)
        self.http_client.close()
        self.engine.dispose()

    def _register_and_login(self, email: str, full_name: str) -> dict:
        pw = "StrongPassword!123"
        client = TestClient(self.app, headers=TEST_HEADERS)
        self.assertEqual(
            client.post(
                "/auth/register",
                json={"full_name": full_name, "email": email, "password": pw, "confirm_password": pw},
            ).status_code,
            201,
        )
        with self.engine.begin() as conn:
            conn.execute(
                text("UPDATE users SET is_email_verified = 1 WHERE email = :email"),
                {"email": email},
            )
        res = client.post("/auth/login", json={"email": email, "password": pw, "remember_me": False})
        self.assertEqual(res.status_code, 200)
        return {
            "client": client,
            "workspace_id": res.json()["workspaces"][0]["id"],
            "user_id": res.json()["user"]["id"],
        }

    def test_all_ai_endpoints_status_history_and_isolation(self) -> None:
        ca = self.alice["client"]
        cb = self.bob["client"]
        ha = {"X-Workspace-Id": self.alice["workspace_id"]}
        hb = {"X-Workspace-Id": self.bob["workspace_id"]}

        # Unauthenticated rejected
        self.assertEqual(self.anon.get("/api/v1/ai/status").status_code, 401)

        # Status never leaks API key
        status_res = ca.get("/api/v1/ai/status", headers=ha)
        self.assertEqual(status_res.status_code, 200)
        self.assertTrue(status_res.json()["configured"])
        self.assertTrue(status_res.json()["advisory_only"])
        self.assertNotIn(FAKE_KEY, status_res.text)

        # All 8 advisory AI endpoints succeed
        calls = [
            ("/api/v1/ai/assistant", {"prompt": "What should I focus on?"}),
            ("/api/v1/ai/invoice-followup", {"invoice_id": "inv-ai-1", "tone": "Friendly"}),
            ("/api/v1/ai/customer-draft", {"customer_id": "cust-ai-1", "purpose": "Quarterly check-in"}),
            ("/api/v1/ai/meeting-summary", {"meeting_id": "mtg-ai-1", "notes": "Discussed timeline."}),
            ("/api/v1/ai/task-prioritization", {"focus": "Urgent work"}),
            ("/api/v1/ai/business-insights", {"period": "30d"}),
            ("/api/v1/ai/revenue-analysis", {"period": "30d"}),
            ("/api/v1/ai/recommendations", {"period": "30d"}),
        ]
        created_ids: list[str] = []
        for path, body in calls:
            r = ca.post(path, headers=ha, json=body)
            self.assertEqual(r.status_code, 200, f"{path} failed: {r.text}")
            self.assertTrue(r.json()["advisory_only"])
            self.assertEqual(r.json()["status"], "SUCCESS")
            created_ids.append(r.json()["id"])

        # History shows all 8 for Alice, 0 for Bob
        hist_a = ca.get("/api/v1/ai/history", headers=ha).json()
        hist_b = cb.get("/api/v1/ai/history", headers=hb).json()
        self.assertEqual(hist_a["total"], 8)
        self.assertEqual(hist_b["total"], 0)

        # Cross-workspace entity access rejected
        self.assertEqual(
            cb.post(
                "/api/v1/ai/invoice-followup",
                headers=hb,
                json={"invoice_id": "inv-ai-1", "tone": "Professional"},
            ).status_code,
            404,
        )
        self.assertEqual(
            cb.delete(f"/api/v1/ai/history/{created_ids[0]}", headers=hb).status_code,
            404,
        )

        # Owner can delete own history item
        self.assertEqual(
            ca.delete(f"/api/v1/ai/history/{created_ids[0]}", headers=ha).status_code,
            204,
        )

        # Async Celery insight task succeeds and creates notification
        prev_eager = celery_app.conf.task_always_eager
        celery_app.conf.task_always_eager = True
        try:
            task_res = generate_ai_insight_task.apply(
                kwargs={
                    "workspace_id": self.alice["workspace_id"],
                    "user_id": self.alice["user_id"],
                    "period": "30d",
                }
            )
            self.assertEqual(task_res.result["status"], "SUCCESS")
        finally:
            celery_app.conf.task_always_eager = prev_eager

        notifs = self.notif_svc.list_notifications(
            workspace_id=self.alice["workspace_id"], recipient_user_id=self.alice["user_id"]
        )
        self.assertTrue(any("AI report ready" in n["title"] for n in notifs["items"]))

    def test_unconfigured_api_key_returns_503_never_fakes_response(self) -> None:
        unconf_svc = AiService(
            self.business_db,
            self.analytics_svc,
            AnthropicClient(_make_settings(anthropic_api_key="")),
            self.notif_svc,
        )
        self.app.state.ai_service = unconf_svc
        res = self.alice["client"].post(
            "/api/v1/ai/assistant",
            headers={"X-Workspace-Id": self.alice["workspace_id"]},
            json={"prompt": "Hello?"},
        )
        self.assertEqual(res.status_code, 503)


if __name__ == "__main__":
    unittest.main()
