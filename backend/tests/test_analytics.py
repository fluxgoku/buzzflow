from __future__ import annotations

import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import Base  # noqa: E402
from app.services.analytics_service import AnalyticsService  # noqa: E402
from app.services.business_service import BusinessService  # noqa: E402
from app.services.email_service import EmailService  # noqa: E402
from app.services.sqlalchemy_auth_service import (  # noqa: E402
    PostgresDatabase,
    SqlAlchemyAuthService,
)


class _SpyEmail(EmailService):
    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self.otps: list[tuple[str, str]] = []

    def send_verification_otp(self, recipient: str, full_name: str, otp_code: str) -> str:
        self.otps.append((recipient, otp_code))
        return "sent"


class AnalyticsApiTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = Settings(
            environment="testing",
            database_url="sqlite:///:memory:",
            auth_secret_key="analytics-test-secret-key-32-bytes!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
        )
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

        auth_db = PostgresDatabase.__new__(PostgresDatabase)
        auth_db.database_url = "sqlite:///:memory:"
        auth_db.engine = engine
        auth_db.session_factory = sessionmaker(
            bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
        )

        self.business_db = BusinessDatabase(self.settings, existing_engine=engine)
        self.app = create_app(self.settings)
        self.email_spy = _SpyEmail(self.settings)
        self.app.state.db = auth_db
        self.app.state.business_db = self.business_db
        self.app.state.business_service = BusinessService(self.business_db)
        self.app.state.analytics_service = AnalyticsService(self.business_db)
        self.app.state.auth_service = SqlAlchemyAuthService(
            auth_db, self.settings, self.email_spy
        )
        self.password = "StrongPass!2026"
        self.alice, self.alice_ws = self._create_user_client("alice.an@ws.test", "Alice")
        self.bob, self.bob_ws = self._create_user_client("bob.an@ws.test", "Bob")

    def tearDown(self) -> None:
        self.business_db.engine.dispose()

    def _create_user_client(self, email: str, name: str) -> tuple[TestClient, str]:
        client = TestClient(
            self.app,
            headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"},
        )
        client.post(
            "/auth/register",
            json={
                "full_name": name,
                "email": email,
                "password": self.password,
                "confirm_password": self.password,
            },
        )
        otp = [c for e, c in self.email_spy.otps if e == email.lower()][-1]
        client.post("/auth/verify-email", json={"email": email, "code": otp})
        login = client.post("/auth/login", json={"email": email, "password": self.password})
        ws_id = login.json()["workspaces"][0]["id"]
        client.headers.update({"X-Workspace-Id": ws_id})
        return client, ws_id

    def _make_customer(self, client: TestClient, email: str, name: str, status: str = "Active") -> dict:
        res = client.post("/customers", json={"name": name, "email": email, "status": status})
        self.assertEqual(res.status_code, 201)
        return res.json()

    def _make_invoice(
        self,
        client: TestClient,
        customer_id: str,
        *,
        total: str,
        issue_date: str,
        due_date: str,
        status: str = "Pending",
    ) -> dict:
        res = client.post(
            "/invoices",
            json={
                "customer_id": customer_id,
                "issue_date": issue_date,
                "due_date": due_date,
                "status": status,
                "tax_rate": "0",
                "discount": "0",
                "line_items": [{"description": "Service", "quantity": "1", "unit_price": total}],
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def _make_payment(
        self,
        client: TestClient,
        invoice_id: str,
        *,
        amount: str,
        payment_date: str,
        status: str = "Paid",
    ) -> dict:
        res = client.post(
            "/payments",
            json={
                "invoice_id": invoice_id,
                "amount": amount,
                "payment_date": payment_date,
                "payment_method": "UPI",
                "status": status,
            },
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def test_unauthenticated_and_invalid_workspace_rejected(self) -> None:
        anon = TestClient(self.app)
        self.assertEqual(anon.get("/analytics/summary").status_code, 401)
        self.assertEqual(
            self.bob.get("/analytics/summary", headers={"X-Workspace-Id": self.alice_ws}).status_code,
            403,
        )

    def test_empty_workspace_returns_zeroed_summary(self) -> None:
        res = self.alice.get("/analytics/summary?period=30d")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["overview"]["total_customers"], 0)
        self.assertEqual(data["overview"]["total_revenue"], 0.0)
        self.assertEqual(data["overview"]["total_paid"], 0.0)
        self.assertEqual(data["revenue"]["growth_percentage"], 0.0)
        self.assertEqual(len(data["revenue"]["monthly"]), 30)
        self.assertEqual(data["tasks"]["completion_rate"], 0)
        self.assertEqual(data["recent_activity"], [])

    def test_customers_only_workspace(self) -> None:
        self._make_customer(self.alice, "a1@test.in", "A One", "Active")
        self._make_customer(self.alice, "a2@test.in", "A Two", "Inactive")
        data = self.alice.get("/analytics/summary").json()
        self.assertEqual(data["customers"]["total"], 2)
        self.assertEqual(data["customers"]["active"], 1)
        self.assertEqual(data["customers"]["inactive"], 1)
        self.assertEqual(data["customers"]["new_this_month"], 2)
        self.assertEqual(data["overview"]["total_invoices"], 0)
        self.assertEqual(data["customers"]["top_customers"], [])

    def test_full_financial_reconciliation_and_isolation(self) -> None:
        today = date.today()
        d_now = today.isoformat()
        d_prev_period = (today - timedelta(days=40)).isoformat()
        d_overdue_due = (today - timedelta(days=5)).isoformat()
        d_future_due = (today + timedelta(days=15)).isoformat()

        c1 = self._make_customer(self.alice, "rahul@acme.in", "Rahul")
        c2 = self._make_customer(self.alice, "priya@bright.in", "Priya")

        # 1. Draft invoice (5000) — must be excluded from revenue/outstanding
        self._make_invoice(
            self.alice, c1["id"], total="5000", issue_date=d_now, due_date=d_future_due, status="Draft"
        )
        # 2. Fully paid invoice (1000) via 2 partial payments (600 current + 400 prev period)
        inv_paid = self._make_invoice(
            self.alice, c1["id"], total="1000", issue_date=d_prev_period, due_date=d_future_due
        )
        self._make_payment(self.alice, inv_paid["id"], amount="400", payment_date=d_prev_period)
        self._make_payment(self.alice, inv_paid["id"], amount="600", payment_date=d_now)
        # 3. Partially paid invoice (2000, paid 500 -> balance 1500, future due)
        inv_partial = self._make_invoice(
            self.alice, c2["id"], total="2000", issue_date=d_now, due_date=d_future_due
        )
        self._make_payment(self.alice, inv_partial["id"], amount="500", payment_date=d_now)
        # 4. Overdue invoice (3000, unpaid, past due)
        self._make_invoice(
            self.alice, c2["id"], total="3000", issue_date=d_prev_period, due_date=d_overdue_due
        )
        # 5. Pending unpaid invoice (1500, future due) + Pending (unpaid) payment should NOT count as received
        inv_unpaid = self._make_invoice(
            self.alice, c1["id"], total="1500", issue_date=d_now, due_date=d_future_due
        )
        self._make_payment(
            self.alice, inv_unpaid["id"], amount="1500", payment_date=d_now, status="Pending"
        )

        # Tasks & Meetings
        self.alice.post("/tasks", json={"title": "Done", "status": "Completed", "priority": "Low"})
        self.alice.post(
            "/tasks",
            json={"title": "Overdue Task", "status": "To Do", "priority": "Urgent", "due_date": d_overdue_due},
        )
        self.alice.post(
            "/tasks",
            json={"title": "Future Task", "status": "In Progress", "priority": "High", "due_date": d_future_due},
        )
        self.alice.post(
            "/meetings",
            json={
                "customer_id": c1["id"],
                "title": "Upcoming Call",
                "meeting_date": d_future_due,
                "start_time": "10:00",
                "end_time": "11:00",
                "status": "Upcoming",
            },
        )
        self.alice.post(
            "/meetings",
            json={
                "customer_id": c2["id"],
                "title": "Old Call",
                "meeting_date": d_overdue_due,
                "start_time": "10:00",
                "end_time": "11:00",
                "status": "Cancelled",
            },
        )

        # Bob's workspace record must NEVER bleed into Alice's analytics
        bob_c = self._make_customer(self.bob, "bob@other.in", "Bob C")
        bob_inv = self._make_invoice(
            self.bob, bob_c["id"], total="99999", issue_date=d_now, due_date=d_future_due
        )
        self._make_payment(self.bob, bob_inv["id"], amount="99999", payment_date=d_now)

        # Check Alice 30d summary (previous period = 30..59 days ago -> contains 400 payment!)
        data = self.alice.get("/analytics/summary?period=30d&compare_previous=true").json()

        # Invoiced revenue (non-Draft): 1000 + 2000 + 3000 + 1500 = 7500
        self.assertAlmostEqual(data["overview"]["total_revenue"], 7500.0, places=2)
        # Paid all-time (Paid only): 400 + 600 + 500 = 1500
        self.assertAlmostEqual(data["overview"]["total_paid"], 1500.0, places=2)
        # Outstanding (non-Draft): 7500 - 1500 = 6000
        self.assertAlmostEqual(data["overview"]["total_outstanding"], 6000.0, places=2)
        self.assertAlmostEqual(data["overview"]["overdue_amount"], 3000.0, places=2)
        self.assertEqual(data["overview"]["overdue_count"], 1)

        # Period comparison: current=1100 (600+500), prev=400 -> +175.0%
        self.assertAlmostEqual(data["revenue"]["current_period"], 1100.0, places=2)
        self.assertAlmostEqual(data["revenue"]["previous_period"], 400.0, places=2)
        self.assertAlmostEqual(data["revenue"]["growth_percentage"], 175.0, places=1)

        # Invoice status counts
        self.assertEqual(data["invoices"]["total"], 5)
        self.assertEqual(data["invoices"]["draft_count"], 1)
        self.assertEqual(data["invoices"]["paid"], 1)
        self.assertEqual(data["invoices"]["partially_paid"], 1)
        self.assertEqual(data["invoices"]["pending"], 1)
        self.assertEqual(data["invoices"]["overdue"], 1)
        self.assertEqual(data["invoices"]["unpaid"], 3)

        # Tasks & Meetings
        self.assertEqual(data["tasks"]["total"], 3)
        self.assertEqual(data["tasks"]["completed"], 1)
        self.assertEqual(data["tasks"]["pending"], 2)
        self.assertEqual(data["tasks"]["overdue"], 1)
        self.assertEqual(data["tasks"]["completion_rate"], 33)
        self.assertEqual(data["tasks"]["priority_counts"]["Urgent"], 1)
        self.assertEqual(data["meetings"]["upcoming"], 1)
        self.assertEqual(data["meetings"]["cancelled"], 1)

        # Top customers ordered by collected payments (Rahul: 1000, Priya: 500)
        self.assertEqual(data["customers"]["top_customers"][0]["name"], "Rahul")
        self.assertAlmostEqual(data["customers"]["top_customers"][0]["collected_amount"], 1000.0, places=2)
        self.assertEqual(data["customers"]["top_customers"][1]["name"], "Priya")

        # Bob sees ONLY his own 99999 revenue
        bob_data = self.bob.get("/analytics/summary?period=30d").json()
        self.assertAlmostEqual(bob_data["overview"]["total_revenue"], 99999.0, places=2)
        self.assertAlmostEqual(bob_data["overview"]["total_paid"], 99999.0, places=2)
        # Zero previous period revenue -> growth_percentage is None (never div-by-zero!)
        self.assertIsNone(bob_data["revenue"]["growth_percentage"])

    def test_periods_custom_range_and_invalid_ranges(self) -> None:
        for period, expected_len, gran in [
            ("7d", 7, "day"),
            ("30d", 30, "day"),
            ("90d", 90, "day"),
            ("6m", 6, "month"),
            ("12m", 12, "month"),
        ]:
            res = self.alice.get(f"/analytics/summary?period={period}")
            self.assertEqual(res.status_code, 200, f"period={period}")
            self.assertEqual(res.json()["range"]["granularity"], gran)
            self.assertEqual(len(res.json()["revenue"]["monthly"]), expected_len)

        # Custom range valid
        cust_ok = self.alice.get(
            "/analytics/summary?period=custom&start_date=2026-12-01&end_date=2026-12-10"
        )
        self.assertEqual(cust_ok.status_code, 200)
        self.assertEqual(len(cust_ok.json()["revenue"]["monthly"]), 10)

        # Invalid combinations
        self.assertEqual(
            self.alice.get("/analytics/summary?start_date=2026-12-10&end_date=2026-12-01").status_code,
            400,
        )
        self.assertEqual(
            self.alice.get("/analytics/summary?start_date=2026-12-01").status_code,
            400,
        )
        self.assertEqual(
            self.alice.get("/analytics/summary?start_date=2020-01-01&end_date=2026-12-30").status_code,
            400,
        )
        self.assertEqual(
            self.alice.get("/analytics/summary?period=invalid").status_code,
            422,
        )

    def test_no_n_plus_one_queries(self) -> None:
        today = date.today().isoformat()
        due = (date.today() + timedelta(days=10)).isoformat()
        c = self._make_customer(self.alice, "perf@test.in", "Perf")
        self._make_invoice(self.alice, c["id"], total="100", issue_date=today, due_date=due)

        count_holder = {"n": 0}

        def _count_sql(*_args, **_kwargs):
            count_holder["n"] += 1

        event.listen(self.business_db.engine, "before_cursor_execute", _count_sql)
        try:
            count_holder["n"] = 0
            r1 = self.alice.get("/analytics/summary?period=30d")
            self.assertEqual(r1.status_code, 200)
            small_q = count_holder["n"]
        finally:
            event.remove(self.business_db.engine, "before_cursor_execute", _count_sql)

        # Add 10 more invoices + payments
        for i in range(10):
            inv = self._make_invoice(
                self.alice, c["id"], total=str(100 + i), issue_date=today, due_date=due
            )
            self._make_payment(self.alice, inv["id"], amount="50", payment_date=today)

        event.listen(self.business_db.engine, "before_cursor_execute", _count_sql)
        try:
            count_holder["n"] = 0
            r2 = self.alice.get("/analytics/summary?period=30d")
            self.assertEqual(r2.status_code, 200)
            large_q = count_holder["n"]
        finally:
            event.remove(self.business_db.engine, "before_cursor_execute", _count_sql)

        self.assertEqual(small_q, large_q, f"Query count grew from {small_q} to {large_q}!")


if __name__ == "__main__":
    unittest.main()
