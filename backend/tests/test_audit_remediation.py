from __future__ import annotations

import json
import sys
import time
import unittest
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, select  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.celery_app import create_celery_app  # noqa: E402
from app.core.config import Settings  # noqa: E402
from app.core.webhook_security import compute_webhook_signature  # noqa: E402
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import (  # noqa: E402
    AutomationExecution,
    Base,
    Customer,
    Invoice,
    User,
    Workspace,
)
from app.services.activepieces_adapter import ActivePiecesAdapter  # noqa: E402
from app.services.automation_service import AutomationService  # noqa: E402
from app.services.event_dispatcher import EventDispatcher  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.reminder_service import ReminderService  # noqa: E402

WEBHOOK_SECRET = "audit-webhook-secret-32-bytes-ok!"


def _make_settings(**overrides) -> Settings:
    base = dict(
        environment="testing",
        database_url="sqlite:///:memory:",
        auth_secret_key="audit-test-secret-key-32-bytes!",
        allowed_origins=["http://localhost:3000"],
        session_cookie_secure=False,
        redis_url="",
        celery_broker_url="",
        celery_result_backend="",
        automation_webhook_secret=WEBHOOK_SECRET,
        automation_webhook_max_bytes=2048,
        automation_webhook_replay_window_seconds=300,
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


class AuditRemediationRegressionTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = _create_shared_engine()
        self.settings = _make_settings()
        self.business_db = BusinessDatabase(self.settings, existing_engine=self.engine)
        self.notif_service = NotificationService(self.business_db)
        self.now = datetime(2027, 1, 10, 9, 0, tzinfo=timezone.utc)

        with self.business_db.session() as session:
            u = User(
                id="user-audit-1",
                full_name="Audit User",
                email="audit@buzzflow.test",
                password_hash="hashed",
                is_active=True,
                is_email_verified=True,
                created_at=self.now,
                updated_at=self.now,
            )
            ws = Workspace(
                id="ws-audit-1",
                name="Audit WS",
                slug="ws-audit-1",
                plan="Free workspace",
                created_by_user_id=u.id,
                created_at=self.now,
                updated_at=self.now,
            )
            c = Customer(
                id="cust-audit-1",
                workspace_id=ws.id,
                name="Audit Client",
                email="client@audit.test",
                status="Active",
                created_at=self.now,
                updated_at=self.now,
            )
            inv = Invoice(
                id="inv-audit-overdue",
                workspace_id=ws.id,
                customer_id=c.id,
                invoice_number="INV-900",
                issue_date=(self.now.date() - timedelta(days=15)).isoformat(),
                due_date=(self.now.date() - timedelta(days=3)).isoformat(),
                status="Overdue",
                subtotal=Decimal("500.00"),
                tax_rate=Decimal("0.00"),
                tax=Decimal("0.00"),
                discount=Decimal("0.00"),
                total=Decimal("500.00"),
                created_at=self.now,
                updated_at=self.now,
            )
            session.add(u)
            session.flush()
            session.add(ws)
            session.flush()
            session.add(c)
            session.flush()
            session.add(inv)
            session.commit()

    def tearDown(self) -> None:
        self.engine.dispose()

    def test_reminder_failure_does_not_mark_success_and_recovers_on_retry(self) -> None:
        """
        Regression test for Phase 3 confirmed bug:
        If notification persistence fails, execution must be recorded as FAILURE
        (never SUCCESS) and the next run must retry and deliver cleanly.
        """
        rem = ReminderService(self.business_db, self.notif_service, self.settings)

        # First run: simulate transient failure in create_notification
        with patch.object(
            self.notif_service,
            "create_notification",
            side_effect=RuntimeError("transient db error"),
        ):
            r1 = rem.run_workspace_reminders(
                "ws-audit-1", recipient_user_id="user-audit-1", now_utc=self.now
            )

        self.assertEqual(r1["created"], 0)
        self.assertEqual(r1["failed"], 1)

        with self.business_db.session() as session:
            exec_row = session.scalar(
                select(AutomationExecution).where(
                    AutomationExecution.workspace_id == "ws-audit-1"
                )
            )
            self.assertIsNotNone(exec_row)
            self.assertEqual(exec_row.status, "FAILURE")
            self.assertEqual(exec_row.attempts, 1)

        # Second run: notification service recovers -> retries & succeeds!
        r2 = rem.run_workspace_reminders(
            "ws-audit-1", recipient_user_id="user-audit-1", now_utc=self.now
        )
        self.assertEqual(r2["created"], 1)
        self.assertEqual(r2["failed"], 0)

        with self.business_db.session() as session:
            exec_row = session.scalar(
                select(AutomationExecution).where(
                    AutomationExecution.workspace_id == "ws-audit-1"
                )
            )
            self.assertEqual(exec_row.status, "SUCCESS")
            self.assertEqual(exec_row.attempts, 2)

        self.assertEqual(
            self.notif_service.count_unread(
                workspace_id="ws-audit-1", recipient_user_id="user-audit-1"
            ),
            1,
        )

        # Third run: idempotent skip (no duplicate notification!)
        r3 = rem.run_workspace_reminders(
            "ws-audit-1", recipient_user_id="user-audit-1", now_utc=self.now
        )
        self.assertEqual(r3["created"], 0)
        self.assertEqual(r3["duplicates_skipped"], 1)

    def test_webhook_bounded_streaming_rejects_oversized_without_request_body(self) -> None:
        """
        Regression test for Phase 2 confirmed bug:
        Oversized inbound webhooks must return HTTP 413 via bounded streaming
        (never calling unbounded `await request.body()`).
        """
        app = create_app(self.settings)
        auto_svc = AutomationService(
            self.business_db, self.notif_service, ActivePiecesAdapter(self.settings)
        )
        app.state.automation_service = auto_svc
        wf = auto_svc.create_workflow(
            workspace_id="ws-audit-1",
            created_by_user_id="user-audit-1",
            name="Streaming Hook",
            trigger_type="webhook.inbound",
        )
        client = TestClient(app)
        oversized = b'{"payload":"' + b"x" * 4000 + b'"}'
        ts = str(int(time.time()))
        sig = compute_webhook_signature(WEBHOOK_SECRET, oversized, ts)

        # Rejects oversized Content-Length and streaming body with 413
        res = client.post(
            f"/api/v1/webhooks/automation/{wf['id']}",
            content=oversized,
            headers={
                "Content-Type": "application/json",
                "X-BuzzFlow-Signature": sig,
                "X-BuzzFlow-Timestamp": ts,
            },
        )
        self.assertEqual(res.status_code, 413)

        # Also verify route source uses request.stream(), not request.body()
        route_src = Path(BACKEND_ROOT / "app" / "api" / "routes" / "automations.py").read_text(
            encoding="utf-8"
        )
        self.assertIn("request.stream()", route_src)
        self.assertNotIn("await request.body()", route_src)

    def test_event_dispatcher_falls_back_inline_when_celery_broker_fails(self) -> None:
        """
        Regression test for Phase 2 event reliability audit:
        If Celery enqueue fails after DB commit, EventDispatcher falls back
        safely to idempotent inline delivery rather than silently dropping the event.
        """
        configured_celery = create_celery_app(
            _make_settings(celery_broker_url="redis://127.0.0.1:6399/0")
        )
        dispatcher = EventDispatcher(
            celery_app=configured_celery,
            notification_service=self.notif_service,
        )
        with patch.object(
            configured_celery, "send_task", side_effect=ConnectionError("broker offline")
        ):
            res = dispatcher.emit(
                event_type="customer.created",
                workspace_id="ws-audit-1",
                actor_user_id="user-audit-1",
                payload={"entity_id": "cust-fb-1", "label": "Fallback Co"},
                event_id="evt-fallback-0001",
            )
        self.assertTrue(res["dispatched"])
        self.assertEqual(res["mode"], "celery_fallback_inline")
        self.assertEqual(res["notifications_created"], 1)
        self.assertEqual(
            self.notif_service.count_unread(
                workspace_id="ws-audit-1", recipient_user_id="user-audit-1"
            ),
            1,
        )


if __name__ == "__main__":
    unittest.main()
