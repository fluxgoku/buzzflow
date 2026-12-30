from __future__ import annotations

import sys
import unittest
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, event, select  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.db.business_db import BusinessDatabase  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models.sqlalchemy_models import Base, Invoice, Payment  # noqa: E402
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


class BusinessApisTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.settings = Settings(
            environment="testing",
            database_url="sqlite:///:memory:",
            auth_secret_key="business-test-secret-key-32-bytes!",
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
        self.app.state.auth_service = SqlAlchemyAuthService(
            auth_db, self.settings, self.email_spy
        )
        self.password = "StrongPass!2026"

        self.alice_client, self.alice_ws = self._create_user_client("alice@ws.test", "Alice")
        self.bob_client, self.bob_ws = self._create_user_client("bob@ws.test", "Bob")

    def tearDown(self) -> None:
        self.business_db.engine.dispose()

    def _create_user_client(self, email: str, name: str) -> tuple[TestClient, str]:
        client = TestClient(
            self.app,
            headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"},
        )
        reg = client.post(
            "/auth/register",
            json={
                "full_name": name,
                "email": email,
                "password": self.password,
                "confirm_password": self.password,
            },
        )
        self.assertEqual(reg.status_code, 201)
        otp = [c for e, c in self.email_spy.otps if e == email.lower()][-1]
        self.assertEqual(
            client.post("/auth/verify-email", json={"email": email, "code": otp}).status_code,
            200,
        )
        login = client.post(
            "/auth/login", json={"email": email, "password": self.password}
        )
        self.assertEqual(login.status_code, 200)
        ws_id = login.json()["workspaces"][0]["id"]
        client.headers.update({"X-Workspace-Id": ws_id})
        return client, ws_id

    def _make_customer(self, client: TestClient, email: str = "rahul@acme.in", name: str = "Rahul") -> dict:
        res = client.post(
            "/customers",
            json={"name": name, "email": email, "company": "Acme Inc", "phone": "+91 9876543210"},
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    def _make_invoice(
        self,
        client: TestClient,
        customer_id: str,
        *,
        status: str = "Pending",
        issue_date: str = "2026-12-01",
        due_date: str = "2099-12-31",
        tax_rate: str = "18",
        discount: str = "500",
        items: list[dict] | None = None,
        invoice_number: str | None = None,
    ) -> dict:
        payload: dict = {
            "customer_id": customer_id,
            "issue_date": issue_date,
            "due_date": due_date,
            "status": status,
            "tax_rate": tax_rate,
            "discount": discount,
            "line_items": items
            or [
                {"description": "Design", "quantity": "2", "unit_price": "1000.00"},
                {"description": "Setup", "quantity": "1", "unit_price": "500.50"},
            ],
        }
        if invoice_number:
            payload["invoice_number"] = invoice_number
        res = client.post("/invoices", json=payload)
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()

    # ------------------------------------------------------------------
    # Auth & Workspace Guards
    # ------------------------------------------------------------------

    def test_unauthenticated_and_cross_workspace_blocked(self) -> None:
        anon = TestClient(self.app)
        for path in ("/customers", "/invoices", "/payments", "/meetings", "/tasks"):
            self.assertEqual(anon.get(path).status_code, 401)
            self.assertEqual(
                self.bob_client.get(path, headers={"X-Workspace-Id": self.alice_ws}).status_code,
                403,
            )

    # ------------------------------------------------------------------
    # Customers
    # ------------------------------------------------------------------

    def test_customers_crud_search_pagination_and_isolation(self) -> None:
        c1 = self._make_customer(self.alice_client, "  Rahul@Acme.IN  ", "Rahul Sharma")
        self.assertEqual(c1["email"], "rahul@acme.in")
        self._make_customer(self.alice_client, "priya@bright.in", "Priya Verma")

        # Duplicate normalized email in same workspace rejected
        dup = self.alice_client.post(
            "/customers", json={"name": "Dup", "email": "rahul@acme.in"}
        )
        self.assertEqual(dup.status_code, 409)

        # Invalid email rejected
        bad = self.alice_client.post(
            "/customers", json={"name": "Bad", "email": "not-an-email"}
        )
        self.assertEqual(bad.status_code, 422)

        # Same email allowed in Bob's separate workspace
        bob_c = self._make_customer(self.bob_client, "rahul@acme.in", "Bob's Rahul")
        self.assertNotEqual(bob_c["id"], c1["id"])

        # Cross-workspace read/update/delete by ID rejected
        self.assertEqual(self.bob_client.get(f"/customers/{c1['id']}").status_code, 404)
        self.assertEqual(
            self.bob_client.patch(f"/customers/{c1['id']}", json={"name": "Hacked"}).status_code,
            404,
        )
        self.assertEqual(self.bob_client.delete(f"/customers/{c1['id']}").status_code, 404)

        # Search + pagination
        s = self.alice_client.get("/customers?search=priya")
        self.assertEqual(s.status_code, 200)
        self.assertEqual(s.json()["total"], 1)
        p = self.alice_client.get("/customers?page=1&page_size=1")
        self.assertEqual(p.json()["total"], 2)
        self.assertEqual(len(p.json()["items"]), 1)

        # Update & delete clean customer
        upd = self.alice_client.patch(f"/customers/{c1['id']}", json={"status": "Inactive"})
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["status"], "Inactive")
        self.assertEqual(self.alice_client.delete(f"/customers/{c1['id']}").status_code, 204)
        self.assertEqual(self.alice_client.get(f"/customers/{c1['id']}").status_code, 404)

    # ------------------------------------------------------------------
    # Invoices
    # ------------------------------------------------------------------

    def test_invoices_decimal_totals_protection_and_isolation(self) -> None:
        cust = self._make_customer(self.alice_client)
        bob_cust = self._make_customer(self.bob_client, "b@ws.test", "Bob Cust")

        # Line items: 2*1000.00 + 1*500.50 = 2500.50
        # Tax 18% = 450.09; discount = 500.00 -> total = 2450.59
        inv = self._make_invoice(self.alice_client, cust["id"])
        self.assertEqual(inv["invoice_number"], "INV-001")
        self.assertAlmostEqual(inv["subtotal"], 2500.50, places=2)
        self.assertAlmostEqual(inv["tax"], 450.09, places=2)
        self.assertAlmostEqual(inv["discount"], 500.00, places=2)
        self.assertAlmostEqual(inv["total"], 2450.59, places=2)
        self.assertAlmostEqual(inv["outstanding_balance"], 2450.59, places=2)

        # Duplicate invoice number in same workspace rejected
        dup = self.alice_client.post(
            "/invoices",
            json={
                "customer_id": cust["id"],
                "invoice_number": "INV-001",
                "issue_date": "2026-12-01",
                "due_date": "2099-12-31",
                "line_items": [{"description": "Item", "quantity": "1", "unit_price": "100"}],
            },
        )
        self.assertEqual(dup.status_code, 409)

        # Invalid/cross-workspace customer rejected
        cross = self.alice_client.post(
            "/invoices",
            json={
                "customer_id": bob_cust["id"],
                "issue_date": "2026-12-01",
                "due_date": "2099-12-31",
                "line_items": [{"description": "Item", "quantity": "1", "unit_price": "100"}],
            },
        )
        self.assertEqual(cross.status_code, 404)

        # Cross-workspace invoice access rejected
        self.assertEqual(self.bob_client.get(f"/invoices/{inv['id']}").status_code, 404)

        # Protected customer deletion while linked to invoice
        self.assertEqual(self.alice_client.delete(f"/customers/{cust['id']}").status_code, 409)

        # Delete invoice without payments succeeds
        self.assertEqual(self.alice_client.delete(f"/invoices/{inv['id']}").status_code, 204)
        self.assertEqual(self.alice_client.delete(f"/customers/{cust['id']}").status_code, 204)

    # ------------------------------------------------------------------
    # Payments
    # ------------------------------------------------------------------

    def test_payments_partial_full_overpayment_modify_delete_recalc(self) -> None:
        cust = self._make_customer(self.alice_client)
        draft_inv = self._make_invoice(
            self.alice_client,
            cust["id"],
            status="Draft",
            tax_rate="0",
            discount="0",
            items=[{"description": "Draft work", "quantity": "1", "unit_price": "1000"}],
        )
        # Reject payment against Draft invoice
        draft_pay = self.alice_client.post(
            "/payments",
            json={
                "invoice_id": draft_inv["id"],
                "amount": "100",
                "payment_date": "2026-12-05",
                "payment_method": "UPI",
                "status": "Paid",
            },
        )
        self.assertEqual(draft_pay.status_code, 400)

        inv = self._make_invoice(
            self.alice_client,
            cust["id"],
            tax_rate="0",
            discount="0",
            items=[{"description": "Retainer", "quantity": "1", "unit_price": "1000"}],
        )

        # Reject zero & negative amounts
        for bad_amt in ("0", "-50"):
            res = self.alice_client.post(
                "/payments",
                json={
                    "invoice_id": inv["id"],
                    "amount": bad_amt,
                    "payment_date": "2026-12-05",
                    "payment_method": "UPI",
                },
            )
            self.assertEqual(res.status_code, 422)

        # Partial payment (400) -> Partially Paid, balance 600
        p1 = self.alice_client.post(
            "/payments",
            json={
                "invoice_id": inv["id"],
                "amount": "400.00",
                "payment_date": "2026-12-05",
                "payment_method": "UPI",
                "status": "Paid",
            },
        )
        self.assertEqual(p1.status_code, 201)
        inv_after_p1 = self.alice_client.get(f"/invoices/{inv['id']}").json()
        self.assertEqual(inv_after_p1["status"], "Partially Paid")
        self.assertAlmostEqual(inv_after_p1["outstanding_balance"], 600.00, places=2)

        # Protected invoice deletion while payment exists
        self.assertEqual(self.alice_client.delete(f"/invoices/{inv['id']}").status_code, 409)

        # Overpayment rejected (601 > 600)
        over = self.alice_client.post(
            "/payments",
            json={
                "invoice_id": inv["id"],
                "amount": "601.00",
                "payment_date": "2026-12-06",
                "payment_method": "Card",
                "status": "Paid",
            },
        )
        self.assertEqual(over.status_code, 400)

        # Cross-workspace payment rejected
        self.assertEqual(
            self.bob_client.post(
                "/payments",
                json={
                    "invoice_id": inv["id"],
                    "amount": "100",
                    "payment_date": "2026-12-06",
                    "payment_method": "Cash",
                },
            ).status_code,
            404,
        )

        # Remaining payment (600) -> Paid, balance 0
        p2 = self.alice_client.post(
            "/payments",
            json={
                "invoice_id": inv["id"],
                "amount": "600.00",
                "payment_date": "2026-12-07",
                "payment_method": "Bank Transfer",
                "status": "Paid",
            },
        )
        self.assertEqual(p2.status_code, 201)
        inv_paid = self.alice_client.get(f"/invoices/{inv['id']}").json()
        self.assertEqual(inv_paid["status"], "Paid")
        self.assertAlmostEqual(inv_paid["outstanding_balance"], 0.00, places=2)

        # Modify payment down (600 -> 200) -> Partially Paid, balance 400
        upd = self.alice_client.patch(f"/payments/{p2.json()['id']}", json={"amount": "200.00"})
        self.assertEqual(upd.status_code, 200)
        inv_mod = self.alice_client.get(f"/invoices/{inv['id']}").json()
        self.assertEqual(inv_mod["status"], "Partially Paid")
        self.assertAlmostEqual(inv_mod["outstanding_balance"], 400.00, places=2)

        # Delete both payments -> Pending, balance 1000
        self.assertEqual(self.alice_client.delete(f"/payments/{p1.json()['id']}").status_code, 204)
        self.assertEqual(self.alice_client.delete(f"/payments/{p2.json()['id']}").status_code, 204)
        inv_reset = self.alice_client.get(f"/invoices/{inv['id']}").json()
        self.assertEqual(inv_reset["status"], "Pending")
        self.assertAlmostEqual(inv_reset["outstanding_balance"], 1000.00, places=2)

    # ------------------------------------------------------------------
    # Meetings
    # ------------------------------------------------------------------

    def test_meetings_crud_time_validation_and_isolation(self) -> None:
        cust = self._make_customer(self.alice_client)
        bob_cust = self._make_customer(self.bob_client, "bm@ws.test", "Bob M")

        # Invalid time range rejected
        bad = self.alice_client.post(
            "/meetings",
            json={
                "customer_id": cust["id"],
                "title": "Bad time",
                "meeting_date": "2026-12-31",
                "start_time": "14:00",
                "end_time": "13:00",
            },
        )
        self.assertEqual(bad.status_code, 400)

        # Cross-workspace customer rejected
        cross = self.alice_client.post(
            "/meetings",
            json={
                "customer_id": bob_cust["id"],
                "title": "Cross",
                "meeting_date": "2026-12-31",
                "start_time": "10:00",
                "end_time": "11:00",
            },
        )
        self.assertEqual(cross.status_code, 404)

        m = self.alice_client.post(
            "/meetings",
            json={
                "customer_id": cust["id"],
                "title": "Kickoff",
                "meeting_date": "2026-12-31",
                "start_time": "10:00",
                "end_time": "11:00",
            },
        )
        self.assertEqual(m.status_code, 201)
        mid = m.json()["id"]

        # Reschedule & cancel
        rs = self.alice_client.patch(
            f"/meetings/{mid}",
            json={"meeting_date": "2027-01-02", "start_time": "15:00", "end_time": "16:00", "status": "Cancelled"},
        )
        self.assertEqual(rs.status_code, 200)
        self.assertEqual(rs.json()["status"], "Cancelled")
        self.assertEqual(self.bob_client.get(f"/meetings/{mid}").status_code, 404)
        self.assertEqual(self.alice_client.delete(f"/meetings/{mid}").status_code, 204)

    # ------------------------------------------------------------------
    # Tasks
    # ------------------------------------------------------------------

    def test_tasks_crud_completion_reopen_validation_and_isolation(self) -> None:
        cust = self._make_customer(self.alice_client)

        bad_prio = self.alice_client.post(
            "/tasks", json={"title": "Bad", "priority": "Extreme"}
        )
        self.assertEqual(bad_prio.status_code, 422)
        bad_status = self.alice_client.post(
            "/tasks", json={"title": "Bad", "status": "Blocked"}
        )
        self.assertEqual(bad_status.status_code, 422)

        t = self.alice_client.post(
            "/tasks",
            json={
                "customer_id": cust["id"],
                "title": "Send proposal",
                "priority": "High",
                "status": "To Do",
                "due_date": "2026-12-31",
            },
        )
        self.assertEqual(t.status_code, 201)
        tid = t.json()["id"]
        self.assertIsNone(t.json()["completed_at"])

        # Complete sets completed_at
        comp = self.alice_client.patch(f"/tasks/{tid}", json={"status": "Completed"})
        self.assertEqual(comp.status_code, 200)
        self.assertIsNotNone(comp.json()["completed_at"])

        # Reopen clears completed_at
        reopen = self.alice_client.patch(f"/tasks/{tid}", json={"status": "In Progress"})
        self.assertEqual(reopen.status_code, 200)
        self.assertIsNone(reopen.json()["completed_at"])

        # Filtering & isolation
        flt = self.alice_client.get("/tasks?priority=High&status=In%20Progress")
        self.assertEqual(flt.json()["total"], 1)
        self.assertEqual(self.bob_client.get(f"/tasks/{tid}").status_code, 404)
        self.assertEqual(self.alice_client.delete(f"/tasks/{tid}").status_code, 204)

    # ------------------------------------------------------------------
    # Rollback safety check
    # ------------------------------------------------------------------

    def test_failed_payment_leaves_invoice_unchanged(self) -> None:
        cust = self._make_customer(self.alice_client)
        inv = self._make_invoice(
            self.alice_client,
            cust["id"],
            tax_rate="0",
            discount="0",
            items=[{"description": "Work", "quantity": "1", "unit_price": "500"}],
        )
        # Attempt overpayment -> rolled back, zero Payment rows persisted
        res = self.alice_client.post(
            "/payments",
            json={
                "invoice_id": inv["id"],
                "amount": "999",
                "payment_date": "2026-12-05",
                "payment_method": "UPI",
                "status": "Paid",
            },
        )
        self.assertEqual(res.status_code, 400)
        with self.business_db.session() as session:
            self.assertEqual(len(session.scalars(select(Payment)).all()), 0)
            row = session.get(Invoice, inv["id"])
            self.assertEqual(row.status, "Pending")


if __name__ == "__main__":
    unittest.main()
