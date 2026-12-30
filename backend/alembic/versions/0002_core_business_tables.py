"""Core business tables: customers, invoices, line items, payments, meetings, tasks.

Revision ID: 0002_core_business_tables
Revises: 0001_initial_auth
Create Date: 2026-12-30
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_core_business_tables"
down_revision = "0001_initial_auth"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("phone", sa.String(length=40), nullable=False, server_default=""),
        sa.Column("company", sa.String(length=160), nullable=False, server_default=""),
        sa.Column("address", sa.Text(), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="Active"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "email", name="uq_customers_workspace_email"),
        sa.CheckConstraint("status IN ('Active', 'Inactive')", name="ck_customers_status"),
    )
    op.create_index("ix_customers_workspace_id", "customers", ["workspace_id"])
    op.create_index("idx_customers_workspace_status", "customers", ["workspace_id", "status"])

    op.create_table(
        "invoices",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=36),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("invoice_number", sa.String(length=40), nullable=False),
        sa.Column("issue_date", sa.String(length=10), nullable=False),
        sa.Column("due_date", sa.String(length=10), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="Pending"),
        sa.Column("subtotal", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("tax_rate", sa.Numeric(5, 2), nullable=False, server_default="0.00"),
        sa.Column("tax", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("discount", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("total", sa.Numeric(12, 2), nullable=False, server_default="0.00"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "invoice_number", name="uq_invoices_workspace_number"),
        sa.CheckConstraint(
            "status IN ('Draft', 'Pending', 'Partially Paid', 'Paid', 'Overdue')",
            name="ck_invoices_status",
        ),
        sa.CheckConstraint("subtotal >= 0", name="ck_invoices_subtotal_nonneg"),
        sa.CheckConstraint("discount >= 0", name="ck_invoices_discount_nonneg"),
        sa.CheckConstraint("tax >= 0", name="ck_invoices_tax_nonneg"),
        sa.CheckConstraint("total >= 0", name="ck_invoices_total_nonneg"),
        sa.CheckConstraint("tax_rate >= 0 AND tax_rate <= 100", name="ck_invoices_tax_rate_range"),
    )
    op.create_index("ix_invoices_workspace_id", "invoices", ["workspace_id"])
    op.create_index("idx_invoices_workspace_status", "invoices", ["workspace_id", "status"])
    op.create_index("idx_invoices_workspace_customer", "invoices", ["workspace_id", "customer_id"])
    op.create_index("idx_invoices_workspace_due_date", "invoices", ["workspace_id", "due_date"])

    op.create_table(
        "invoice_line_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "invoice_id",
            sa.String(length=36),
            sa.ForeignKey("invoices.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("quantity", sa.Numeric(10, 2), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False),
        sa.Column("line_total", sa.Numeric(12, 2), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_line_items_quantity_pos"),
        sa.CheckConstraint("unit_price >= 0", name="ck_line_items_unit_price_nonneg"),
        sa.CheckConstraint("line_total >= 0", name="ck_line_items_total_nonneg"),
    )
    op.create_index("ix_invoice_line_items_invoice_id", "invoice_line_items", ["invoice_id"])

    op.create_table(
        "payments",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "invoice_id",
            sa.String(length=36),
            sa.ForeignKey("invoices.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=36),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("payment_number", sa.String(length=40), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("payment_date", sa.String(length=10), nullable=False),
        sa.Column("payment_method", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="Paid"),
        sa.Column("reference", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "payment_number", name="uq_payments_workspace_number"),
        sa.CheckConstraint("amount > 0", name="ck_payments_amount_pos"),
        sa.CheckConstraint(
            "payment_method IN ('UPI', 'Cash', 'Bank Transfer', 'Card')",
            name="ck_payments_method",
        ),
        sa.CheckConstraint("status IN ('Paid', 'Pending')", name="ck_payments_status"),
    )
    op.create_index("ix_payments_workspace_id", "payments", ["workspace_id"])
    op.create_index("idx_payments_workspace_invoice", "payments", ["workspace_id", "invoice_id"])
    op.create_index("idx_payments_workspace_date", "payments", ["workspace_id", "payment_date"])

    op.create_table(
        "meetings",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=36),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("meeting_date", sa.String(length=10), nullable=False),
        sa.Column("start_time", sa.String(length=5), nullable=False),
        sa.Column("end_time", sa.String(length=5), nullable=False),
        sa.Column("location", sa.String(length=160), nullable=False, server_default="Online"),
        sa.Column("platform", sa.String(length=40), nullable=False, server_default="Google Meet"),
        sa.Column("meeting_type", sa.String(length=40), nullable=False, server_default="Client Call"),
        sa.Column("meeting_link", sa.String(length=500), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="Upcoming"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('Upcoming', 'Completed', 'Cancelled')",
            name="ck_meetings_status",
        ),
        sa.CheckConstraint(
            "platform IN ('Google Meet', 'Zoom', 'Microsoft Teams', 'In Person', 'Other')",
            name="ck_meetings_platform",
        ),
        sa.CheckConstraint(
            "meeting_type IN ('Client Call', 'Review', 'Onboarding', 'Strategy', 'Other')",
            name="ck_meetings_type",
        ),
    )
    op.create_index("ix_meetings_workspace_id", "meetings", ["workspace_id"])
    op.create_index("idx_meetings_workspace_date", "meetings", ["workspace_id", "meeting_date"])
    op.create_index("idx_meetings_workspace_customer", "meetings", ["workspace_id", "customer_id"])

    op.create_table(
        "tasks",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "customer_id",
            sa.String(length=36),
            sa.ForeignKey("customers.id", ondelete="RESTRICT"),
            nullable=True,
        ),
        sa.Column(
            "created_by_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("assignee", sa.String(length=120), nullable=False, server_default="You"),
        sa.Column("due_date", sa.String(length=10), nullable=False, server_default=""),
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="Medium"),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="To Do"),
        sa.Column("source", sa.String(length=20), nullable=False, server_default="Manual"),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "priority IN ('Low', 'Medium', 'High', 'Urgent')",
            name="ck_tasks_priority",
        ),
        sa.CheckConstraint(
            "status IN ('To Do', 'In Progress', 'Completed')",
            name="ck_tasks_status",
        ),
        sa.CheckConstraint("source IN ('Manual', 'Automated')", name="ck_tasks_source"),
    )
    op.create_index("ix_tasks_workspace_id", "tasks", ["workspace_id"])
    op.create_index(
        "idx_tasks_workspace_status_priority", "tasks", ["workspace_id", "status", "priority"]
    )
    op.create_index("idx_tasks_workspace_due_date", "tasks", ["workspace_id", "due_date"])
    op.create_index("idx_tasks_workspace_customer", "tasks", ["workspace_id", "customer_id"])


def downgrade() -> None:
    # WARNING: Downgrading drops all business records in the 6 tables below.
    # Auth tables (users, workspaces, workspace_members, auth_sessions, email_otps,
    # password_reset_tokens) are completely unaffected.
    op.drop_index("idx_tasks_workspace_customer", table_name="tasks")
    op.drop_index("idx_tasks_workspace_due_date", table_name="tasks")
    op.drop_index("idx_tasks_workspace_status_priority", table_name="tasks")
    op.drop_index("ix_tasks_workspace_id", table_name="tasks")
    op.drop_table("tasks")

    op.drop_index("idx_meetings_workspace_customer", table_name="meetings")
    op.drop_index("idx_meetings_workspace_date", table_name="meetings")
    op.drop_index("ix_meetings_workspace_id", table_name="meetings")
    op.drop_table("meetings")

    op.drop_index("idx_payments_workspace_date", table_name="payments")
    op.drop_index("idx_payments_workspace_invoice", table_name="payments")
    op.drop_index("ix_payments_workspace_id", table_name="payments")
    op.drop_table("payments")

    op.drop_index("ix_invoice_line_items_invoice_id", table_name="invoice_line_items")
    op.drop_table("invoice_line_items")

    op.drop_index("idx_invoices_workspace_due_date", table_name="invoices")
    op.drop_index("idx_invoices_workspace_customer", table_name="invoices")
    op.drop_index("idx_invoices_workspace_status", table_name="invoices")
    op.drop_index("ix_invoices_workspace_id", table_name="invoices")
    op.drop_table("invoices")

    op.drop_index("idx_customers_workspace_status", table_name="customers")
    op.drop_index("ix_customers_workspace_id", table_name="customers")
    op.drop_table("customers")
