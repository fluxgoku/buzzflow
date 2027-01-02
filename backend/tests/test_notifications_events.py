from __future__ import annotations

import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.celery_app import (  # noqa: E402
    bind_job_service,
    bind_notification_service,
    celery_app,
    create_celery_app,
)
from app.core.config import Settings  # noqa: E402
from app.core.events import (  # noqa: E402
    MAX_EVENT_PAYLOAD_BYTES,
    build_event,
    validate_event_dict,
)
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import Base, User, Workspace, WorkspaceMember  # noqa: E402
from app.services.business_service import BusinessService  # noqa: E402
from app.services.email_service import EmailService  # noqa: E402
from app.services.event_dispatcher import EventDispatcher  # noqa: E402
from app.services.job_service import JobService  # noqa: E402
from app.services.notification_service import NotificationService  # noqa: E402
from app.services.sqlalchemy_auth_service import PostgresDatabase, SqlAlchemyAuthService  # noqa: E402
from app.workers.events import process_internal_event  # noqa: E402

TEST_ORIGIN = "http://localhost:3000"
TEST_HEADERS = {"Origin": TEST_ORIGIN, "X-Requested-With": "BuzzFlow"}


def _make_settings(**overrides) -> Settings:
    base = dict(
        environment="testing",
        database_url="sqlite:///:memory:",
        auth_secret_key="notif-test-secret-key-32-bytes-ok!",
        allowed_origins=[TEST_ORIGIN],
        session_cookie_secure=False,
        redis_url="",
        celery_broker_url="",
        celery_result_backend="",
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


class EventSchemaAndDispatchTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = _create_shared_engine()
        self.settings = _make_settings()
        self.business_db = BusinessDatabase(self.settings, existing_engine=self.engine)
        self.notif_service = NotificationService(self.business_db)
        bind_notification_service(self.notif_service)
        self.prev_eager = celery_app.conf.task_always_eager
        self.prev_prop = celery_app.conf.task_eager_propagates
        celery_app.conf.task_always_eager = True
        celery_app.conf.task_eager_propagates = False

        now = datetime.now(timezone.utc)
        with self.business_db.session() as session:
            u = User(
                id="user-evt-1",
                full_name="Event User",
                email="event@buzzflow.test",
                password_hash="hashed",
                is_active=True,
                is_email_verified=True,
                created_at=now,
                updated_at=now,
            )
            ws = Workspace(
                id="ws-evt-1",
                name="Event WS",
                slug="ws-evt-1",
                plan="Free workspace",
                created_by_user_id=u.id,
                created_at=now,
                updated_at=now,
            )
            session.add_all([u, ws])
            session.commit()

    def tearDown(self) -> None:
        celery_app.conf.task_always_eager = self.prev_eager
        celery_app.conf.task_eager_propagates = self.prev_prop
        bind_notification_service(None)
        self.engine.dispose()

    def test_event_schema_validation_and_secret_sanitization(self) -> None:
        ev = build_event(
            event_type="payment.received",
            workspace_id="ws-evt-1",
            actor_user_id="user-evt-1",
            payload={
                "entity_id": "pay-1",
                "label": "INV-0001",
                "amount": 1250.0,
                "password": "must-be-dropped",
                "api_token": "drop-me",
            },
        )
        self.assertEqual(ev.schema_version, "1.0")
        self.assertNotIn("password", ev.payload)
        self.assertNotIn("api_token", ev.payload)

        with self.assertRaises(Exception):
            validate_event_dict(
                {"event_type": "unknown.event", "workspace_id": "ws-evt-1"}
            )

        with self.assertRaises(ValueError):
            build_event(
                event_type="customer.created",
                workspace_id="ws-evt-1",
                payload={"blob": "x" * (MAX_EVENT_PAYLOAD_BYTES + 200)},
            )

    def test_duplicate_event_deduplication_and_celery_worker_task(self) -> None:
        ev = build_event(
            event_type="customer.created",
            workspace_id="ws-evt-1",
            actor_user_id="user-evt-1",
            payload={"entity_id": "cust-dup-1", "label": "Acme Corp"},
        )
        r1 = process_internal_event.apply(kwargs={"event_data": ev.model_dump()})
        r2 = process_internal_event.apply(kwargs={"event_data": ev.model_dump()})
        self.assertEqual(r1.result["notifications_created"], 1)
        self.assertEqual(r2.result["notifications_created"], 0)
        self.assertEqual(
            self.notif_service.count_unread(
                workspace_id="ws-evt-1", recipient_user_id="user-evt-1"
            ),
            1,
        )

        # Invalid event schema fails immediately without retrying.
        bad = process_internal_event.apply(
            kwargs={"event_data": {"event_type": "invalid.type", "workspace_id": "ws-evt-1"}}
        )
        self.assertTrue(bad.failed())

    def test_event_dispatcher_celery_enqueue_and_safe_failure(self) -> None:
        configured = create_celery_app(
            _make_settings(celery_broker_url="redis://:secretpw@127.0.0.1:6399/0")
        )
        dispatcher = EventDispatcher(celery_app=configured, notification_service=self.notif_service)
        with patch.object(configured, "send_task") as mock_send:
            res = dispatcher.emit(
                event_type="invoice.created",
                workspace_id="ws-evt-1",
                actor_user_id="user-evt-1",
                payload={"entity_id": "inv-1", "label": "INV-0001"},
            )
        self.assertTrue(res["dispatched"])
        self.assertEqual(res["mode"], "celery")
        mock_send.assert_called_once()

        # Broker outage never raises into business CRUD callers:
        # without an inline service it returns dispatched=False safely;
        # with an inline service bound it recovers via idempotent fallback.
        no_inline_dispatcher = EventDispatcher(celery_app=configured, notification_service=None)
        with patch.object(
            configured, "send_task", side_effect=ConnectionError("broker down")
        ):
            fail_res = no_inline_dispatcher.emit(
                event_type="meeting.created",
                workspace_id="ws-evt-1",
                actor_user_id="user-evt-1",
                payload={"entity_id": "mtg-1", "label": "Kickoff"},
            )
            fallback_res = dispatcher.emit(
                event_type="meeting.created",
                workspace_id="ws-evt-1",
                actor_user_id="user-evt-1",
                payload={"entity_id": "mtg-1", "label": "Kickoff"},
            )
        self.assertFalse(fail_res["dispatched"])
        self.assertEqual(fail_res["mode"], "celery")
        self.assertTrue(fallback_res["dispatched"])
        self.assertEqual(fallback_res["mode"], "celery_fallback_inline")

        # Unconfigured broker falls back cleanly to inline handler.
        inline_dispatcher = EventDispatcher(celery_app=None, notification_service=self.notif_service)
        inline_res = inline_dispatcher.emit(
            event_type="task.completed",
            workspace_id="ws-evt-1",
            actor_user_id="user-evt-1",
            payload={"entity_id": "tsk-1", "label": "Follow up"},
        )
        self.assertTrue(inline_res["dispatched"])
        self.assertEqual(inline_res["mode"], "inline")
        self.assertEqual(inline_res["notifications_created"], 1)


class NotificationsApiAndBusinessEventsTestCase(unittest.TestCase):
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
        self.dispatcher = EventDispatcher(
            celery_app=None, notification_service=self.notif_service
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
        self.app.state.event_dispatcher = self.dispatcher
        self.app.state.job_service = self.job_service
        bind_job_service(self.job_service)
        bind_notification_service(self.notif_service)

        self.anon = TestClient(self.app)
        self.alice = self._register_and_login("alice.notif@buzzflow.test", "Alice Notif")
        self.bob = self._register_and_login("bob.notif@buzzflow.test", "Bob Notif")

        # Add Bob to Alice's workspace so we can test SAME-workspace RECIPIENT isolation!
        now = datetime.now(timezone.utc)
        with self.business_db.session() as session:
            session.add(
                WorkspaceMember(
                    id="wm-bob-in-alice",
                    workspace_id=self.alice["workspace_id"],
                    user_id=self.bob["user_id"],
                    role="member",
                    created_at=now,
                )
            )
            session.commit()

    def tearDown(self) -> None:
        bind_job_service(None)
        bind_notification_service(None)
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

    def test_notification_crud_security_and_isolation(self) -> None:
        ws_a = self.alice["workspace_id"]
        ws_b = self.bob["workspace_id"]
        ca = self.alice["client"]
        cb = self.bob["client"]

        # Unauthenticated rejected.
        self.assertEqual(self.anon.get("/api/v1/notifications").status_code, 401)
        self.assertEqual(self.anon.get("/api/v1/notifications/unread-count").status_code, 401)

        # Invalid notification ID format rejected safely.
        self.assertEqual(
            ca.get("/api/v1/notifications/bad", headers={"X-Workspace-Id": ws_a}).status_code,
            400,
        )

        # Cross-workspace header rejected.
        self.assertEqual(
            ca.get("/api/v1/notifications", headers={"X-Workspace-Id": ws_b}).status_code,
            403,
        )

        # Metadata > 2 KB rejected & secret keys dropped.
        with self.assertRaises(ValueError):
            self.notif_service.create_notification(
                workspace_id=ws_a,
                recipient_user_id=self.alice["user_id"],
                title="Too big",
                message="Should reject",
                metadata={"big": "x" * 2500},
            )

        n1, created1 = self.notif_service.create_notification(
            workspace_id=ws_a,
            recipient_user_id=self.alice["user_id"],
            title="First notice",
            message="Hello Alice",
            category="system",
            dedupe_key="sys:1",
            metadata={"href": "/customers", "secret": "never-store"},
        )
        n2, created2 = self.notif_service.create_notification(
            workspace_id=ws_a,
            recipient_user_id=self.alice["user_id"],
            title="Second notice",
            message="Another item",
            category="task",
        )
        self.assertTrue(created1 and created2)
        self.assertNotIn("secret", n1["metadata"])

        # Bob is a member of workspace A, but must NOT see or mutate Alice's notifications!
        bob_list_in_a = cb.get("/api/v1/notifications", headers={"X-Workspace-Id": ws_a})
        self.assertEqual(bob_list_in_a.status_code, 200)
        self.assertEqual(bob_list_in_a.json()["total"], 0)
        self.assertEqual(
            cb.get(f"/api/v1/notifications/{n1['id']}", headers={"X-Workspace-Id": ws_a}).status_code,
            404,
        )
        self.assertEqual(
            cb.patch(f"/api/v1/notifications/{n1['id']}/read", headers={"X-Workspace-Id": ws_a}).status_code,
            404,
        )
        self.assertEqual(
            cb.delete(f"/api/v1/notifications/{n1['id']}", headers={"X-Workspace-Id": ws_a}).status_code,
            404,
        )

        # Unread count, pagination, and read filter.
        self.assertEqual(
            ca.get("/api/v1/notifications/unread-count", headers={"X-Workspace-Id": ws_a}).json()["unread_count"],
            2,
        )
        paged = ca.get(
            "/api/v1/notifications?page=1&page_size=1", headers={"X-Workspace-Id": ws_a}
        ).json()
        self.assertEqual(paged["total"], 2)
        self.assertEqual(len(paged["items"]), 1)

        # Mark single as read.
        marked = ca.patch(
            f"/api/v1/notifications/{n1['id']}/read", headers={"X-Workspace-Id": ws_a}
        )
        self.assertEqual(marked.status_code, 200)
        self.assertTrue(marked.json()["is_read"])
        self.assertIsNotNone(marked.json()["read_at"])
        self.assertEqual(
            ca.get("/api/v1/notifications/unread-count", headers={"X-Workspace-Id": ws_a}).json()["unread_count"],
            1,
        )

        # Filter unread only.
        unread_only = ca.get(
            "/api/v1/notifications?is_read=false", headers={"X-Workspace-Id": ws_a}
        ).json()
        self.assertEqual(unread_only["total"], 1)
        self.assertEqual(unread_only["items"][0]["id"], n2["id"])

        # Mark all as read.
        read_all = ca.patch(
            "/api/v1/notifications/read-all", headers={"X-Workspace-Id": ws_a}
        )
        self.assertEqual(read_all.status_code, 200)
        self.assertEqual(read_all.json()["updated_count"], 1)
        self.assertEqual(
            ca.get("/api/v1/notifications/unread-count", headers={"X-Workspace-Id": ws_a}).json()["unread_count"],
            0,
        )

        # Delete notification.
        self.assertEqual(
            ca.delete(f"/api/v1/notifications/{n1['id']}", headers={"X-Workspace-Id": ws_a}).status_code,
            204,
        )
        self.assertEqual(
            ca.get(f"/api/v1/notifications/{n1['id']}", headers={"X-Workspace-Id": ws_a}).status_code,
            404,
        )

    def test_business_crud_emits_notifications_without_breaking_calculations(self) -> None:
        ws_a = self.alice["workspace_id"]
        ca = self.alice["client"]
        headers = {"X-Workspace-Id": ws_a}

        # 1. Create customer -> customer.created notification
        cust = ca.post(
            "/customers",
            headers=headers,
            json={"name": "Horizon Labs", "email": "billing@horizon.test", "status": "Active"},
        )
        self.assertEqual(cust.status_code, 201)
        cust_id = cust.json()["id"]

        # 2. Create invoice -> invoice.created notification (GST total verified intact)
        inv = ca.post(
            "/invoices",
            headers=headers,
            json={
                "customer_id": cust_id,
                "issue_date": "2027-01-02",
                "due_date": "2027-01-20",
                "status": "Pending",
                "tax_rate": 18,
                "discount": 0,
                "line_items": [{"description": "Retainer", "quantity": 1, "unit_price": 1000}],
            },
        )
        self.assertEqual(inv.status_code, 201)
        self.assertEqual(inv.json()["total"], 1180.0)
        inv_id = inv.json()["id"]

        # 3. Record full payment -> payment.received + invoice.paid notifications
        pay = ca.post(
            "/payments",
            headers=headers,
            json={
                "invoice_id": inv_id,
                "amount": 1180,
                "payment_date": "2027-01-02",
                "payment_method": "UPI",
                "status": "Paid",
            },
        )
        self.assertEqual(pay.status_code, 201)

        # 4. Create meeting -> meeting.created notification
        mtg = ca.post(
            "/meetings",
            headers=headers,
            json={
                "customer_id": cust_id,
                "title": "Q1 Kickoff",
                "meeting_date": "2027-01-10",
                "start_time": "10:00",
                "end_time": "11:00",
                "status": "Upcoming",
            },
        )
        self.assertEqual(mtg.status_code, 201)

        # 5. Create and complete task -> task.completed notification
        tsk = ca.post(
            "/tasks",
            headers=headers,
            json={"customer_id": cust_id, "title": "Send welcome pack", "status": "To Do"},
        )
        self.assertEqual(tsk.status_code, 201)
        done_tsk = ca.patch(
            f"/tasks/{tsk.json()['id']}", headers=headers, json={"status": "Completed"}
        )
        self.assertEqual(done_tsk.status_code, 200)

        # Verify all 6 distinct notifications arrived for Alice only.
        alice_notifs = ca.get("/api/v1/notifications?page_size=20", headers=headers).json()
        event_types = {item["metadata"].get("event_type") for item in alice_notifs["items"]}
        self.assertEqual(
            event_types,
            {
                "customer.created",
                "invoice.created",
                "payment.received",
                "invoice.paid",
                "meeting.created",
                "task.completed",
            },
        )
        # Bob (even inside workspace A) does not receive Alice's actor-scoped notifications.
        bob_notifs = self.bob["client"].get("/api/v1/notifications", headers=headers).json()
        self.assertEqual(bob_notifs["total"], 0)


if __name__ == "__main__":
    unittest.main()
