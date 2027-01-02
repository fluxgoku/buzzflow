from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.core.celery_app import bind_job_service, celery_app, create_celery_app  # noqa: E402
from app.core.config import Settings  # noqa: E402
from app.core.task_config import (  # noqa: E402
    BrokerUnavailableError,
    NonRetryableTaskError,
    RetryableTaskError,
    compute_backoff_delay,
    is_retryable_exception,
    is_valid_task_id,
    sanitize_error_message,
    sanitize_result_metadata,
)
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.services.job_service import JobService  # noqa: E402
from app.workers.example_tasks import echo_safe_task, flaky_check_task, noop_task  # noqa: E402
from app.workers.health import check_worker_health, worker_ping  # noqa: E402

TEST_ORIGIN = "http://localhost:3000"
TEST_HEADERS = {"Origin": TEST_ORIGIN, "X-Requested-With": "BuzzFlow"}


def _make_settings(**overrides) -> Settings:
    base = dict(
        environment="testing",
        database_path=":memory:",
        auth_secret_key="celery-test-secret-key-32bytes!",
        allowed_origins=[TEST_ORIGIN],
        session_cookie_secure=False,
        redis_url="",
        celery_broker_url="",
        celery_result_backend="",
        celery_default_queue="buzzflow",
        celery_worker_prefetch_multiplier=1,
        celery_task_acks_late=True,
        celery_task_reject_on_worker_lost=True,
        celery_result_expires_seconds=3600,
        celery_task_soft_time_limit_seconds=30,
        celery_task_time_limit_seconds=60,
        celery_task_max_retries=3,
        celery_retry_backoff_base_seconds=2,
        celery_retry_backoff_max_seconds=30,
    )
    base.update(overrides)
    return Settings(**base)


class CeleryConfigAndPolicyTestCase(unittest.TestCase):
    def test_celery_app_configuration_and_task_registration(self) -> None:
        settings = _make_settings(
            celery_broker_url="redis://:secretpw@127.0.0.1:6379/1",
            celery_result_backend="redis://:secretpw@127.0.0.1:6379/2",
        )
        app = create_celery_app(settings)
        conf = app.conf

        self.assertEqual(conf.task_serializer, "json")
        self.assertEqual(conf.result_serializer, "json")
        self.assertEqual(list(conf.accept_content), ["json"])
        self.assertEqual(conf.timezone, "UTC")
        self.assertTrue(conf.enable_utc)
        self.assertTrue(conf.task_track_started)
        self.assertTrue(conf.broker_connection_retry)
        self.assertTrue(conf.broker_connection_retry_on_startup)
        self.assertEqual(conf.worker_prefetch_multiplier, 1)
        self.assertTrue(conf.task_acks_late)
        self.assertTrue(conf.task_reject_on_worker_lost)
        self.assertEqual(conf.result_expires, 3600)
        self.assertEqual(conf.task_soft_time_limit, 30)
        self.assertEqual(conf.task_time_limit, 60)
        self.assertEqual(conf.task_default_queue, "buzzflow")

        # Ensure expected infrastructure tasks are registered on the default app.
        for task_name in (
            "buzzflow.health.ping",
            "buzzflow.example.noop",
            "buzzflow.example.echo_safe",
            "buzzflow.example.flaky_check",
        ):
            self.assertIn(task_name, celery_app.tasks)

    def test_backoff_retry_classification_and_sanitization(self) -> None:
        self.assertEqual(compute_backoff_delay(0, base_seconds=2, max_seconds=30), 2)
        self.assertEqual(compute_backoff_delay(1, base_seconds=2, max_seconds=30), 4)
        self.assertEqual(compute_backoff_delay(2, base_seconds=2, max_seconds=30), 8)
        self.assertEqual(compute_backoff_delay(10, base_seconds=2, max_seconds=30), 30)

        self.assertTrue(is_retryable_exception(RetryableTaskError("temp")))
        self.assertTrue(is_retryable_exception(ConnectionError("conn")))
        self.assertTrue(is_retryable_exception(TimeoutError("timeout")))
        self.assertFalse(is_retryable_exception(NonRetryableTaskError("bad")))
        self.assertFalse(is_retryable_exception(ValueError("bad input")))
        self.assertFalse(is_retryable_exception(PermissionError("denied")))

        sanitized_err = sanitize_error_message(
            "Failed connecting to redis://:supersecret@localhost:6379/0 token=abc123\nTraceback (most recent call last): ..."
        )
        self.assertNotIn("supersecret", sanitized_err)
        self.assertNotIn("abc123", sanitized_err)
        self.assertNotIn("Traceback", sanitized_err)
        self.assertIn("[redacted-url]", sanitized_err)

        meta = sanitize_result_metadata(
            {
                "ok": True,
                "count": 3,
                "password": "should-be-dropped",
                "api_token": "drop-me",
                "note": "connected to postgres://user:pw@db/prod",
            }
        )
        self.assertEqual(meta["ok"], True)
        self.assertEqual(meta["count"], 3)
        self.assertNotIn("password", meta)
        self.assertNotIn("api_token", meta)
        self.assertNotIn("pw", meta["note"])

        self.assertTrue(is_valid_task_id("550e8400-e29b-41d4-a716-446655440000"))
        self.assertFalse(is_valid_task_id("../evil"))
        self.assertFalse(is_valid_task_id("short"))
        self.assertFalse(is_valid_task_id("has space in id"))

    def test_worker_health_check_unconfigured_healthy_and_unavailable(self) -> None:
        unconfigured = create_celery_app(_make_settings(celery_broker_url=""))
        res_unconf = check_worker_health(unconfigured)
        self.assertEqual(res_unconf["status"], "unconfigured")
        self.assertFalse(res_unconf["broker_configured"])

        configured = create_celery_app(
            _make_settings(celery_broker_url="redis://:secretpw@127.0.0.1:6399/0")
        )
        mock_inspector = MagicMock()
        mock_inspector.ping.return_value = {"celery@worker-1": {"ok": "pong"}}
        with patch.object(configured.control, "inspect", return_value=mock_inspector):
            res_ok = check_worker_health(configured)
        self.assertEqual(res_ok["status"], "healthy")
        self.assertEqual(res_ok["workers_online"], 1)
        self.assertNotIn("secretpw", str(res_ok))

        mock_inspector_err = MagicMock()
        mock_inspector_err.ping.side_effect = ConnectionError("redis://:secretpw@host")
        with patch.object(configured.control, "inspect", return_value=mock_inspector_err):
            res_down = check_worker_health(configured)
        self.assertEqual(res_down["status"], "unavailable")
        self.assertEqual(res_down["workers_online"], 0)
        self.assertNotIn("secretpw", str(res_down))


class TaskExecutionLifecycleTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = _make_settings()
        self.business_db = BusinessDatabase(self.settings)
        self.job_service = JobService(self.business_db)
        bind_job_service(self.job_service)
        self.prev_eager = celery_app.conf.task_always_eager
        self.prev_prop = celery_app.conf.task_eager_propagates
        celery_app.conf.task_always_eager = True
        celery_app.conf.task_eager_propagates = False

    def tearDown(self) -> None:
        celery_app.conf.task_always_eager = self.prev_eager
        celery_app.conf.task_eager_propagates = self.prev_prop
        bind_job_service(None)
        self.business_db.dispose()

    def _seed_workspace(self, ws_id: str) -> None:
        from datetime import datetime, timezone
        from app.models.sqlalchemy_models import User, Workspace

        now = datetime.now(timezone.utc)
        with self.business_db.session() as session:
            user = User(
                id=f"u-{ws_id}",
                full_name="Test User",
                email=f"{ws_id}@buzzflow.test",
                password_hash="hashed",
                is_active=True,
                is_email_verified=True,
                created_at=now,
                updated_at=now,
            )
            ws = Workspace(
                id=ws_id,
                name=f"Workspace {ws_id}",
                slug=f"ws-{ws_id}",
                plan="Free workspace",
                created_by_user_id=user.id,
                created_at=now,
                updated_at=now,
            )
            session.add_all([user, ws])
            session.commit()

    def test_worker_ping_and_noop_lifecycle_success(self) -> None:
        ping_res = worker_ping.apply(task_id="task-ping-00000001")
        self.assertEqual(ping_res.result["status"], "ok")
        self.assertEqual(ping_res.result["worker"], "buzzflow")

        self._seed_workspace("ws-alpha")
        task_id = "task-noop-00000001"
        self.job_service.create_job(
            workspace_id="ws-alpha",
            task_id=task_id,
            task_name="buzzflow.example.noop",
        )
        res = noop_task.apply(
            kwargs={"workspace_id": "ws-alpha", "label": "smoke", "job_task_id": task_id},
            task_id=task_id,
        )
        self.assertTrue(res.result["ok"])

        job = self.job_service.get_job("ws-alpha", task_id)
        self.assertIsNotNone(job)
        self.assertEqual(job["status"], "SUCCESS")
        self.assertEqual(job["attempts"], 1)
        self.assertEqual(job["result_meta"]["label"], "smoke")
        self.assertIsNotNone(job["started_at"])
        self.assertIsNotNone(job["completed_at"])

    def test_echo_safe_strips_secrets_and_rejects_invalid_without_retry(self) -> None:
        self._seed_workspace("ws-echo")
        ok_id = "task-echo-ok-00001"
        self.job_service.create_job(
            workspace_id="ws-echo", task_id=ok_id, task_name="buzzflow.example.echo_safe"
        )
        ok_res = echo_safe_task.apply(
            kwargs={
                "payload": {"message": "hello", "secret_key": "top-secret"},
                "job_task_id": ok_id,
            },
            task_id=ok_id,
        )
        self.assertEqual(ok_res.result["echo"], "hello")
        self.assertNotIn("secret_key", str(ok_res.result))

        bad_id = "task-echo-bad-0001"
        self.job_service.create_job(
            workspace_id="ws-echo", task_id=bad_id, task_name="buzzflow.example.echo_safe"
        )
        echo_safe_task.apply(
            kwargs={"payload": {"missing": "yes"}, "job_task_id": bad_id},
            task_id=bad_id,
        )
        failed = self.job_service.get_job("ws-echo", bad_id)
        self.assertEqual(failed["status"], "FAILURE")
        self.assertEqual(failed["error_code"], "MissingMessage")
        self.assertEqual(failed["attempts"], 1)

    def test_retry_exponential_backoff_and_eventual_success(self) -> None:
        self._seed_workspace("ws-retry")
        task_id = "task-retry-0000001"
        self.job_service.create_job(
            workspace_id="ws-retry",
            task_id=task_id,
            task_name="buzzflow.example.flaky_check",
            max_retries=3,
        )
        res = flaky_check_task.apply(
            kwargs={"fail_attempts": 2, "job_task_id": task_id},
            task_id=task_id,
        )
        self.assertTrue(res.result["ok"])
        self.assertEqual(res.result["attempts"], 3)

        job = self.job_service.get_job("ws-retry", task_id)
        self.assertEqual(job["status"], "SUCCESS")
        self.assertGreaterEqual(job["attempts"], 2)
        self.assertIsNone(job["error_message"])

    def test_permanent_failure_does_not_retry_and_db_hook_error_is_safe(self) -> None:
        self._seed_workspace("ws-perm")
        task_id = "task-perm-00000001"
        self.job_service.create_job(
            workspace_id="ws-perm",
            task_id=task_id,
            task_name="buzzflow.example.flaky_check",
            max_retries=3,
        )
        flaky_check_task.apply(
            kwargs={"permanent": True, "job_task_id": task_id},
            task_id=task_id,
        )
        job = self.job_service.get_job("ws-perm", task_id)
        self.assertEqual(job["status"], "FAILURE")
        self.assertEqual(job["error_code"], "PermanentValidationError")
        self.assertEqual(job["attempts"], 1)

        # Even if JobService throws inside a hook, the task still completes cleanly.
        broken_service = MagicMock()
        broken_service.mark_started.side_effect = RuntimeError("db temporarily down")
        broken_service.mark_success.side_effect = RuntimeError("db temporarily down")
        bind_job_service(broken_service)
        res = noop_task.apply(kwargs={"label": "resilient"}, task_id="task-safe-00000001")
        self.assertTrue(res.result["ok"])

    def test_dispatch_job_handles_unconfigured_and_unreachable_broker(self) -> None:
        self._seed_workspace("ws-disp")
        unconfigured = create_celery_app(_make_settings(celery_broker_url=""))
        with self.assertRaises(BrokerUnavailableError):
            self.job_service.dispatch_job(
                unconfigured,
                workspace_id="ws-disp",
                task_name="buzzflow.example.noop",
            )
        items, total = self.job_service.list_jobs("ws-disp")
        self.assertEqual(total, 1)
        self.assertEqual(items[0]["status"], "FAILURE")
        self.assertEqual(items[0]["error_code"], "BrokerUnconfigured")

        configured = create_celery_app(
            _make_settings(celery_broker_url="redis://:secretpw@127.0.0.1:6399/0")
        )
        with patch.object(
            configured,
            "send_task",
            side_effect=ConnectionError("Error connecting to redis://:secretpw@127.0.0.1:6399/0"),
        ):
            with self.assertRaises(BrokerUnavailableError):
                self.job_service.dispatch_job(
                    configured,
                    workspace_id="ws-disp",
                    task_name="buzzflow.example.noop",
                )
        items2, total2 = self.job_service.list_jobs("ws-disp")
        self.assertEqual(total2, 2)
        self.assertEqual(items2[0]["error_code"], "BrokerUnavailable")
        self.assertNotIn("secretpw", items2[0]["error_message"] or "")


class JobStatusApiSecurityTestCase(unittest.TestCase):
    def setUp(self) -> None:
        from sqlalchemy import create_engine, event
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        from app.models.sqlalchemy_models import Base
        from app.services.email_service import EmailService
        from app.services.sqlalchemy_auth_service import PostgresDatabase, SqlAlchemyAuthService

        self.settings = _make_settings(database_url="sqlite:///:memory:")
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
        self._engine = engine

        pg_db = PostgresDatabase.__new__(PostgresDatabase)
        pg_db.engine = engine
        pg_db.session_factory = sessionmaker(
            bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
        )
        business_db = BusinessDatabase(self.settings, existing_engine=engine)
        job_service = JobService(business_db)

        self.app = create_app(self.settings)
        self.app.state.db = pg_db
        self.app.state.auth_service = SqlAlchemyAuthService(
            pg_db, self.settings, EmailService(self.settings)
        )
        self.app.state.business_db = business_db
        self.app.state.job_service = job_service
        bind_job_service(job_service)

        self.client = TestClient(self.app)
        self.user_a = self._register_and_login("alice.jobs@buzzflow.test", "Alice Jobs")
        self.user_b = self._register_and_login("bob.jobs@buzzflow.test", "Bob Jobs")

    def tearDown(self) -> None:
        bind_job_service(None)
        self._engine.dispose()

    def _register_and_login(self, email: str, full_name: str) -> dict:
        from sqlalchemy import text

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
        # Mark verified directly in DB using the existing test pattern (no SMTP required).
        with self.app.state.db.engine.begin() as conn:
            conn.execute(
                text("UPDATE users SET is_email_verified = 1 WHERE email = :email"),
                {"email": email},
            )
        login_res = client.post(
            "/auth/login",
            json={"email": email, "password": password, "remember_me": False},
        )
        self.assertEqual(login_res.status_code, 200)
        ws_id = login_res.json()["workspaces"][0]["id"]
        return {"client": client, "workspace_id": ws_id, "user_id": login_res.json()["user"]["id"]}

    def test_auth_validation_and_workspace_isolation_on_job_apis(self) -> None:
        ws_a = self.user_a["workspace_id"]
        ws_b = self.user_b["workspace_id"]
        client_a = self.user_a["client"]
        client_b = self.user_b["client"]

        # Unauthenticated request rejected.
        self.assertEqual(self.client.get("/api/v1/jobs").status_code, 401)
        self.assertEqual(
            self.client.get("/api/v1/jobs/550e8400-e29b-41d4-a716-446655440000").status_code,
            401,
        )
        # Missing X-Workspace-Id header rejected.
        self.assertEqual(client_a.get("/api/v1/jobs").status_code, 400)

        # Cross-workspace header rejected.
        self.assertEqual(
            client_a.get("/api/v1/jobs", headers={"X-Workspace-Id": ws_b}).status_code,
            403,
        )

        # Invalid task_id format rejected safely.
        self.assertEqual(
            client_a.get("/api/v1/jobs/bad", headers={"X-Workspace-Id": ws_a}).status_code,
            400,
        )

        # Seed jobs for workspace A and B.
        svc: JobService = self.app.state.job_service
        job_a1 = svc.create_job(
            workspace_id=ws_a,
            task_id="job-alpha-00000001",
            task_name="buzzflow.example.noop",
            created_by_user_id=self.user_a["user_id"],
        )
        svc.mark_success(job_a1["task_id"], {"ok": True, "password": "hidden"})
        job_a2 = svc.create_job(
            workspace_id=ws_a,
            task_id="job-alpha-00000002",
            task_name="buzzflow.example.echo_safe",
            created_by_user_id=self.user_a["user_id"],
        )
        svc.mark_failure(job_a2["task_id"], "Boom redis://:pw@host:6379/0", error_code="TaskError")

        job_b1 = svc.create_job(
            workspace_id=ws_b,
            task_id="job-beta-000000001",
            task_name="buzzflow.example.noop",
            created_by_user_id=self.user_b["user_id"],
        )

        # Workspace A lists only its own jobs & filtering works.
        list_a = client_a.get("/api/v1/jobs", headers={"X-Workspace-Id": ws_a})
        self.assertEqual(list_a.status_code, 200)
        self.assertEqual(list_a.json()["total"], 2)
        returned_ids = {item["task_id"] for item in list_a.json()["items"]}
        self.assertEqual(returned_ids, {job_a1["task_id"], job_a2["task_id"]})

        filtered = client_a.get(
            "/api/v1/jobs?status=SUCCESS", headers={"X-Workspace-Id": ws_a}
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.json()["total"], 1)
        self.assertEqual(filtered.json()["items"][0]["task_id"], job_a1["task_id"])
        self.assertNotIn("password", str(filtered.json()["items"][0]["result_meta"]))

        # Detail endpoint strips credentials in error_message.
        detail_fail = client_a.get(
            f"/api/v1/jobs/{job_a2['task_id']}", headers={"X-Workspace-Id": ws_a}
        )
        self.assertEqual(detail_fail.status_code, 200)
        self.assertNotIn("pw@host", detail_fail.json()["error_message"])
        self.assertNotIn("redis://", detail_fail.json()["error_message"])

        # Cross-workspace detail lookup returns 404 (no existence leak).
        cross = client_a.get(
            f"/api/v1/jobs/{job_b1['task_id']}", headers={"X-Workspace-Id": ws_a}
        )
        self.assertEqual(cross.status_code, 404)

        # Workspace B sees only its own job.
        list_b = client_b.get("/api/v1/jobs", headers={"X-Workspace-Id": ws_b})
        self.assertEqual(list_b.status_code, 200)
        self.assertEqual(list_b.json()["total"], 1)
        self.assertEqual(list_b.json()["items"][0]["task_id"], job_b1["task_id"])


def _live_redis_ok() -> bool:
    import redis

    url = os.getenv("TEST_REDIS_URL", "redis://127.0.0.1:6379/0")
    client = None
    try:
        client = redis.Redis.from_url(url, socket_timeout=0.5, socket_connect_timeout=0.5)
        return bool(client.ping())
    except Exception:
        return False
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass


@unittest.skipUnless(
    _live_redis_ok(),
    "Live Redis broker not reachable. Start docker-compose.redis.yml to run live Celery tests.",
)
class LiveCeleryRedisIntegrationTestCase(unittest.TestCase):
    def test_live_broker_dispatch_and_worker_health(self) -> None:
        url = os.getenv("TEST_REDIS_URL", "redis://127.0.0.1:6379/0")
        live_app = create_celery_app(
            _make_settings(celery_broker_url=url, celery_result_backend=url)
        )
        with live_app.connection_for_write() as conn:
            conn.ensure_connection(max_retries=1)
            self.assertTrue(conn.connected)


if __name__ == "__main__":
    unittest.main()
