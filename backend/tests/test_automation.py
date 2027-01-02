from __future__ import annotations

import json
import sys
import time
import unittest
from datetime import datetime, timedelta, timezone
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
    bind_automation_service,
    bind_job_service,
    bind_notification_service,
    bind_reminder_service,
)
from app.core.config import Settings  # noqa: E402
from app.core.events import build_event  # noqa: E402
from app.core.task_config import NonRetryableTaskError, RetryableTaskError  # noqa: E402
from app.core.webhook_security import compute_webhook_signature  # noqa: E402
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import Base, Customer, Invoice, Meeting, Task  # noqa: E402
from app.services.activepieces_adapter import ActivePiecesAdapter  # noqa: E402
from app.services.automation_service import AutomationService  # noqa: E402
from app.services.business_service import BusinessService  # noqa: E402
from app.services.email_service import EmailService  # noqa: E402
from app.services.event_dispatcher import EventDispatcher  # noqa: E402
from app.services.job_service import JobService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.reminder_service import ReminderService  # noqa: E402
from app.services.sqlalchemy_auth_service import PostgresDatabase, SqlAlchemyAuthService  # noqa: E402

TEST_ORIGIN = "http://localhost:3000"
TEST_HEADERS = {"Origin": TEST_ORIGIN, "X-Requested-With": "BuzzFlow"}
WEBHOOK_SECRET = "step13-test-webhook-secret-32b!"


def _make_settings(**overrides) -> Settings:
    base = dict(
        environment="testing",
        database_url="sqlite:///:memory:",
        auth_secret_key="automation-test-secret-32bytes!",
        allowed_origins=[TEST_ORIGIN],
        session_cookie_secure=False,
        redis_url="",
        celery_broker_url="",
        celery_result_backend="",
        activepieces_base_url="https://ap.example.test",
        activepieces_api_key="ap-secret-key-should-never-leak",
        activepieces_timeout_seconds=5.0,
        automation_webhook_secret=WEBHOOK_SECRET,
        automation_webhook_max_bytes=8192,
        automation_webhook_replay_window_seconds=300,
        automation_reminder_lead_days=3,
        automation_reminder_meeting_hours=24,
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


class ActivePiecesAdapterTestCase(unittest.TestCase):
    def test_adapter_success_auth_retry_timeout_and_malformed_json(self) -> None:
        settings = _make_settings()
        captured: dict = {}

        def _handler_ok(request: httpx.Request) -> httpx.Response:
            captured["auth"] = request.headers.get("authorization")
            captured["body"] = json.loads(request.content.decode("utf-8"))
            return httpx.Response(200, json={"ok": True, "api_key": "must-strip"})

        with httpx.Client(transport=httpx.MockTransport(_handler_ok)) as client:
            adapter = ActivePiecesAdapter(settings, client=client)
            res = adapter.trigger_flow(
                flow_id="flow_abc_123",
                workflow_id="wf-1",
                event_id="evt-1",
                event_type="payment.received",
                occurred_at="2027-01-02T10:00:00+00:00",
                payload={"amount": 500, "password": "secret"},
            )
        self.assertEqual(res["http_status"], 200)
        self.assertEqual(captured["auth"], "Bearer ap-secret-key-should-never-leak")
        self.assertNotIn("password", captured["body"]["payload"])
        self.assertNotIn("api_key", res["response_meta"])

        # Invalid flow id rejected before HTTP call
        adapter_raw = ActivePiecesAdapter(settings)
        with self.assertRaises(NonRetryableTaskError):
            adapter_raw.trigger_flow(
                flow_id="../evil",
                workflow_id="wf-1",
                event_id="evt-1",
                event_type="payment.received",
                occurred_at="2027-01-02T10:00:00+00:00",
            )

        # 401/403 -> non-retryable, never leaks API key
        with httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(401, text="denied"))
        ) as client:
            with self.assertRaises(NonRetryableTaskError) as ctx:
                ActivePiecesAdapter(settings, client=client).trigger_flow(
                    flow_id="flow_abc_123",
                    workflow_id="wf-1",
                    event_id="evt-2",
                    event_type="payment.received",
                    occurred_at="2027-01-02T10:00:00+00:00",
                )
            self.assertNotIn("ap-secret-key", str(ctx.exception))

        # 429 & 500 & timeout -> retryable
        with httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(429, text="rate"))
        ) as client:
            with self.assertRaises(RetryableTaskError):
                ActivePiecesAdapter(settings, client=client).trigger_flow(
                    flow_id="flow_abc_123",
                    workflow_id="wf-1",
                    event_id="evt-3",
                    event_type="payment.received",
                    occurred_at="2027-01-02T10:00:00+00:00",
                )

        def _timeout(_r: httpx.Request) -> httpx.Response:
            raise httpx.ReadTimeout("timed out")

        with httpx.Client(transport=httpx.MockTransport(_timeout)) as client:
            with self.assertRaises(RetryableTaskError):
                ActivePiecesAdapter(settings, client=client).trigger_flow(
                    flow_id="flow_abc_123",
                    workflow_id="wf-1",
                    event_id="evt-4",
                    event_type="payment.received",
                    occurred_at="2027-01-02T10:00:00+00:00",
                )

        # Malformed JSON response -> non-retryable
        with httpx.Client(
            transport=httpx.MockTransport(
                lambda _r: httpx.Response(
                    200,
                    content=b"{not-json",
                    headers={"content-type": "application/json"},
                )
            )
        ) as client:
            with self.assertRaises(NonRetryableTaskError):
                ActivePiecesAdapter(settings, client=client).trigger_flow(
                    flow_id="flow_abc_123",
                    workflow_id="wf-1",
                    event_id="evt-5",
                    event_type="payment.received",
                    occurred_at="2027-01-02T10:00:00+00:00",
                )


class AutomationApiRemindersAndWebhooksTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = _make_settings()
        self.engine = _create_shared_engine()
        self.pg_db = PostgresDatabase.__new__(PostgresDatabase)
        self.pg_db.engine = self.engine
        self.pg_db.session_factory = sessionmaker(
            bind=self.engine, autoflush=False, autocommit=False, expire_on_commit=False
        )
        self.business_db = BusinessDatabase(self.settings, existing_engine=self.engine)
        self.notif_service = NotificationService(self.business_db)
        self.job_service = JobService(self.business_db)
        self.ap_client = httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(200, json={"accepted": True}))
        )
        self.ap_adapter = ActivePiecesAdapter(self.settings, client=self.ap_client)
        self.auto_service = AutomationService(
            self.business_db, self.notif_service, self.ap_adapter
        )
        self.reminder_service = ReminderService(
            self.business_db, self.notif_service, self.settings
        )
        self.dispatcher = EventDispatcher(
            celery_app=None,
            notification_service=self.notif_service,
            automation_service=self.auto_service,
        )

        self.app = create_app(self.settings)
        self.app.state.db = self.pg_db
        self.app.state.auth_service = SqlAlchemyAuthService(
            self.pg_db, self.settings, EmailService(self.settings)
        )
        self.app.state.business_db = self.business_db
        self.app.state.business_service = BusinessService(
            self.business_db, event_dispatcher=self.dispatcher
        )
        self.app.state.notification_service = self.notif_service
        self.app.state.automation_service = self.auto_service
        self.app.state.reminder_service = self.reminder_service
        self.app.state.activepieces_adapter = self.ap_adapter
        self.app.state.event_dispatcher = self.dispatcher
        self.app.state.job_service = self.job_service
        bind_job_service(self.job_service)
        bind_notification_service(self.notif_service)
        bind_automation_service(self.auto_service)
        bind_reminder_service(self.reminder_service)

        self.anon = TestClient(self.app)
        self.alice = self._register_and_login("alice.auto@buzzflow.test", "Alice Auto")
        self.bob = self._register_and_login("bob.auto@buzzflow.test", "Bob Auto")

    def tearDown(self) -> None:
        bind_job_service(None)
        bind_notification_service(None)
        bind_automation_service(None)
        bind_reminder_service(None)
        self.ap_client.close()
        self.engine.dispose()

    def _register_and_login(self, email: str, full_name: str) -> dict:
        password = "StrongPassword!123"
        client = TestClient(self.app, headers=TEST_HEADERS)
        self.assertEqual(
            client.post(
                "/auth/register",
                json={
                    "full_name": full_name,
                    "email": email,
                    "password": password,
                    "confirm_password": password,
                },
            ).status_code,
            201,
        )
        with self.engine.begin() as conn:
            conn.execute(
                text("UPDATE users SET is_email_verified = 1 WHERE email = :email"),
                {"email": email},
            )
        login_res = client.post(
            "/auth/login",
            json={"email": email, "password": password, "remember_me": False},
        )
        self.assertEqual(login_res.status_code, 200)
        return {
            "client": client,
            "workspace_id": login_res.json()["workspaces"][0]["id"],
            "user_id": login_res.json()["user"]["id"],
        }

    def test_workflow_crud_validation_isolation_and_event_dedupe(self) -> None:
        ws_a = self.alice["workspace_id"]
        ws_b = self.bob["workspace_id"]
        ca = self.alice["client"]
        cb = self.bob["client"]
        ha = {"X-Workspace-Id": ws_a}
        hb = {"X-Workspace-Id": ws_b}

        # Unauthenticated rejected
        self.assertEqual(self.anon.get("/api/v1/automations").status_code, 401)

        # Invalid trigger & flow ID rejected
        self.assertEqual(
            ca.post(
                "/api/v1/automations",
                headers=ha,
                json={"name": "Bad Trigger", "trigger_type": "invalid.event"},
            ).status_code,
            400,
        )
        self.assertEqual(
            ca.post(
                "/api/v1/automations",
                headers=ha,
                json={
                    "name": "Bad Flow",
                    "trigger_type": "payment.received",
                    "activepieces_flow_id": "../bad",
                },
            ).status_code,
            400,
        )

        # Create workflow linked to mocked ActivePieces flow
        wf_res = ca.post(
            "/api/v1/automations",
            headers=ha,
            json={
                "name": "Customer Welcome AP",
                "trigger_type": "customer.created",
                "category": "customers",
                "activepieces_flow_id": "ap_welcome_01",
            },
        )
        self.assertEqual(wf_res.status_code, 201)
        wf_id = wf_res.json()["id"]

        # List shows activepieces_configured flag (never API key!)
        lst = ca.get("/api/v1/automations", headers=ha)
        self.assertEqual(lst.status_code, 200)
        self.assertTrue(lst.json()["activepieces_configured"])
        self.assertNotIn("ap-secret-key", lst.text)

        # Workspace B cannot see, modify, trigger, or delete Workspace A's workflow
        self.assertEqual(cb.get("/api/v1/automations", headers=hb).json()["items"], [])
        self.assertEqual(
            cb.patch(f"/api/v1/automations/{wf_id}", headers=hb, json={"enabled": False}).status_code,
            404,
        )
        self.assertEqual(
            cb.post(f"/api/v1/automations/{wf_id}/trigger", headers=hb).status_code,
            404,
        )
        self.assertEqual(
            cb.delete(f"/api/v1/automations/{wf_id}", headers=hb).status_code,
            404,
        )

        # Event dispatch executes workflow once; duplicate event_id is deduplicated!
        ev = build_event(
            event_id="evt-dedupe-00001",
            event_type="customer.created",
            workspace_id=ws_a,
            actor_user_id=self.alice["user_id"],
            payload={"entity_id": "c-1", "label": "Horizon"},
        )
        r1 = self.auto_service.process_event(ev)
        r2 = self.auto_service.process_event(ev)
        self.assertEqual(r1["executed"], 1)
        self.assertEqual(r2["duplicates"], 1)

        # Manual trigger adds a second execution record
        man = ca.post(f"/api/v1/automations/{wf_id}/trigger", headers=ha)
        self.assertEqual(man.status_code, 200)
        self.assertEqual(man.json()["status"], "SUCCESS")

        # Execution history strictly workspace-scoped
        ex_a = ca.get("/api/v1/automations/executions", headers=ha).json()
        ex_b = cb.get("/api/v1/automations/executions", headers=hb).json()
        self.assertEqual(ex_a["total"], 2)
        self.assertEqual(ex_b["total"], 0)

    def test_failure_notification_when_activepieces_rejects(self) -> None:
        ws_a = self.alice["workspace_id"]
        fail_client = httpx.Client(
            transport=httpx.MockTransport(lambda _r: httpx.Response(500, text="boom"))
        )
        try:
            fail_svc = AutomationService(
                self.business_db,
                self.notif_service,
                ActivePiecesAdapter(self.settings, client=fail_client),
            )
            wf = fail_svc.create_workflow(
                workspace_id=ws_a,
                created_by_user_id=self.alice["user_id"],
                name="Failing AP Flow",
                trigger_type="invoice.paid",
                activepieces_flow_id="ap_fail_01",
            )
            ev = build_event(
                event_id="evt-fail-0000001",
                event_type="invoice.paid",
                workspace_id=ws_a,
                actor_user_id=self.alice["user_id"],
                payload={"entity_id": "inv-1"},
            )
            res = fail_svc.process_event(ev)
            self.assertEqual(res["failed"], 1)

            notifs = self.notif_service.list_notifications(
                workspace_id=ws_a, recipient_user_id=self.alice["user_id"]
            )
            self.assertTrue(
                any(n["notification_type"] == "error" and "Failing AP Flow" in n["title"] for n in notifs["items"])
            )
            self.assertTrue(wf["id"])
        finally:
            fail_client.close()

    def test_reminders_all_rules_exclusions_and_deduplication(self) -> None:
        ws_a = self.alice["workspace_id"]
        now = datetime(2027, 1, 10, 9, 0, tzinfo=timezone.utc)
        today = now.date()

        with self.business_db.session() as session:
            c = Customer(
                id="cust-rem-1",
                workspace_id=ws_a,
                name="Rem Client",
                email="rem@client.test",
                status="Active",
                created_at=now,
                updated_at=now,
            )
            session.add(c)
            session.flush()
            session.add_all(
                [
                    # Should fire: overdue invoice
                    Invoice(
                        id="inv-overdue",
                        workspace_id=ws_a,
                        customer_id=c.id,
                        invoice_number="INV-101",
                        issue_date=(today - timedelta(days=14)).isoformat(),
                        due_date=(today - timedelta(days=2)).isoformat(),
                        status="Overdue",
                        subtotal=Decimal("100.00"),
                        tax_rate=Decimal("0.00"),
                        tax=Decimal("0.00"),
                        discount=Decimal("0.00"),
                        total=Decimal("100.00"),
                        created_at=now,
                        updated_at=now,
                    ),
                    # Should fire: upcoming + aged unpaid follow-up
                    Invoice(
                        id="inv-upcoming",
                        workspace_id=ws_a,
                        customer_id=c.id,
                        invoice_number="INV-102",
                        issue_date=(today - timedelta(days=10)).isoformat(),
                        due_date=(today + timedelta(days=2)).isoformat(),
                        status="Pending",
                        subtotal=Decimal("200.00"),
                        tax_rate=Decimal("0.00"),
                        tax=Decimal("0.00"),
                        discount=Decimal("0.00"),
                        total=Decimal("200.00"),
                        created_at=now,
                        updated_at=now,
                    ),
                    # Excluded: Paid invoice
                    Invoice(
                        id="inv-paid",
                        workspace_id=ws_a,
                        customer_id=c.id,
                        invoice_number="INV-103",
                        issue_date=(today - timedelta(days=20)).isoformat(),
                        due_date=(today - timedelta(days=5)).isoformat(),
                        status="Paid",
                        subtotal=Decimal("300.00"),
                        tax_rate=Decimal("0.00"),
                        tax=Decimal("0.00"),
                        discount=Decimal("0.00"),
                        total=Decimal("300.00"),
                        created_at=now,
                        updated_at=now,
                    ),
                    # Should fire: upcoming meeting within 24h
                    Meeting(
                        id="mtg-soon",
                        workspace_id=ws_a,
                        customer_id=c.id,
                        title="Sync Call",
                        meeting_date=today.isoformat(),
                        start_time="15:00",
                        end_time="16:00",
                        status="Upcoming",
                        created_at=now,
                        updated_at=now,
                    ),
                    # Excluded: completed meeting
                    Meeting(
                        id="mtg-done",
                        workspace_id=ws_a,
                        customer_id=c.id,
                        title="Past Call",
                        meeting_date=today.isoformat(),
                        start_time="12:00",
                        end_time="13:00",
                        status="Completed",
                        created_at=now,
                        updated_at=now,
                    ),
                    # Should fire: overdue task
                    Task(
                        id="tsk-overdue",
                        workspace_id=ws_a,
                        title="Late Task",
                        due_date=(today - timedelta(days=1)).isoformat(),
                        status="To Do",
                        created_at=now,
                        updated_at=now,
                    ),
                    # Should fire: upcoming task
                    Task(
                        id="tsk-upcoming",
                        workspace_id=ws_a,
                        title="Soon Task",
                        due_date=(today + timedelta(days=1)).isoformat(),
                        status="In Progress",
                        created_at=now,
                        updated_at=now,
                    ),
                    # Excluded: completed task
                    Task(
                        id="tsk-done",
                        workspace_id=ws_a,
                        title="Done Task",
                        due_date=(today - timedelta(days=3)).isoformat(),
                        status="Completed",
                        created_at=now,
                        updated_at=now,
                    ),
                ]
            )
            session.commit()

        r1 = self.reminder_service.run_workspace_reminders(
            ws_a, recipient_user_id=self.alice["user_id"], now_utc=now
        )
        self.assertFalse(r1["skipped"])
        self.assertEqual(r1["breakdown"]["invoice_overdue"], 1)
        self.assertEqual(r1["breakdown"]["invoice_upcoming"], 1)
        self.assertEqual(r1["breakdown"]["invoice_followup"], 1)
        self.assertEqual(r1["breakdown"]["meeting_upcoming"], 1)
        self.assertEqual(r1["breakdown"]["task_overdue"], 1)
        self.assertEqual(r1["breakdown"]["task_upcoming"], 1)
        self.assertEqual(r1["created"], 6)
        self.assertEqual(r1["email_delivery"], "not_sent_in_app_only")

        # Second scan same day skips all 6 duplicates!
        r2 = self.reminder_service.run_workspace_reminders(
            ws_a, recipient_user_id=self.alice["user_id"], now_utc=now
        )
        self.assertEqual(r2["created"], 0)
        self.assertEqual(r2["duplicates_skipped"], 6)

    def test_inbound_webhook_security_signature_replay_size_and_isolation(self) -> None:
        ws_a = self.alice["workspace_id"]
        wf = self.auto_service.create_workflow(
            workspace_id=ws_a,
            created_by_user_id=self.alice["user_id"],
            name="Inbound Hook WF",
            trigger_type="webhook.inbound",
        )
        path = f"/api/v1/webhooks/automation/{wf['id']}"
        body = json.dumps(
            {
                "event_id": "wh-event-0000001",
                "event_type": "webhook.inbound",
                "workspace_id": self.bob["workspace_id"],  # MUST BE IGNORED!
                "payload": {"source": "activepieces"},
            }
        ).encode("utf-8")
        ts = str(int(time.time()))
        sig = compute_webhook_signature(WEBHOOK_SECRET, body, ts)

        # Missing signature -> 401
        self.assertEqual(self.anon.post(path, content=body).status_code, 401)
        # Invalid signature -> 401
        self.assertEqual(
            self.anon.post(
                path,
                content=body,
                headers={"X-BuzzFlow-Signature": "deadbeef", "X-BuzzFlow-Timestamp": ts},
            ).status_code,
            401,
        )
        # Expired timestamp -> 401
        old_ts = str(int(time.time()) - 900)
        old_sig = compute_webhook_signature(WEBHOOK_SECRET, body, old_ts)
        self.assertEqual(
            self.anon.post(
                path,
                content=body,
                headers={"X-BuzzFlow-Signature": old_sig, "X-BuzzFlow-Timestamp": old_ts},
            ).status_code,
            401,
        )
        # Oversized body -> 413
        big = b'{"x":"' + b"a" * 9000 + b'"}'
        self.assertEqual(
            self.anon.post(
                path,
                content=big,
                headers={"X-BuzzFlow-Signature": sig, "X-BuzzFlow-Timestamp": ts},
            ).status_code,
            413,
        )
        # Malformed JSON with valid signature -> 400
        bad_json = b"{broken"
        bad_sig = compute_webhook_signature(WEBHOOK_SECRET, bad_json, ts)
        self.assertEqual(
            self.anon.post(
                path,
                content=bad_json,
                headers={"X-BuzzFlow-Signature": bad_sig, "X-BuzzFlow-Timestamp": ts},
            ).status_code,
            400,
        )
        # Valid signed request -> 202 and bound to Alice's workspace (NOT Bob's!)
        ok = self.anon.post(
            path,
            content=body,
            headers={"X-BuzzFlow-Signature": sig, "X-BuzzFlow-Timestamp": ts},
        )
        self.assertEqual(ok.status_code, 202)
        # Duplicate replay -> 200 DUPLICATE
        dup = self.anon.post(
            path,
            content=body,
            headers={"X-BuzzFlow-Signature": sig, "X-BuzzFlow-Timestamp": ts},
        )
        self.assertEqual(dup.status_code, 200)
        self.assertEqual(dup.json()["status"], "DUPLICATE")

        self.assertEqual(
            self.auto_service.list_executions(ws_a)["total"], 1
        )
        self.assertEqual(
            self.auto_service.list_executions(self.bob["workspace_id"])["total"], 0
        )

    def test_inbound_webhook_fails_closed_when_secret_unconfigured(self) -> None:
        no_secret_settings = _make_settings(automation_webhook_secret="")
        app = create_app(no_secret_settings)
        client = TestClient(app)
        res = client.post(
            "/api/v1/webhooks/automation/wf-unconfigured-01",
            content=b'{"event_id":"ev-12345678"}',
        )
        self.assertEqual(res.status_code, 503)


if __name__ == "__main__":
    unittest.main()
