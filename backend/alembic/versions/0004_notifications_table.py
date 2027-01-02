"""Notifications table for workspace- and recipient-scoped in-app notifications.

Revision ID: 0004_notifications_table
Revises: 0003_background_jobs_table
Create Date: 2027-01-02
"""

from alembic import op
import sqlalchemy as sa

revision = "0004_notifications_table"
down_revision = "0003_background_jobs_table"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recipient_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.String(length=500), nullable=False),
        sa.Column("notification_type", sa.String(length=32), nullable=False, server_default="info"),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="system"),
        sa.Column("priority", sa.String(length=20), nullable=False, server_default="normal"),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dedupe_key", sa.String(length=160), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "workspace_id",
            "recipient_user_id",
            "dedupe_key",
            name="uq_notifications_ws_recipient_dedupe",
        ),
        sa.CheckConstraint(
            "notification_type IN ('info', 'success', 'warning', 'error')",
            name="ck_notifications_type",
        ),
        sa.CheckConstraint(
            "category IN ('customer', 'invoice', 'payment', 'meeting', 'task', 'system')",
            name="ck_notifications_category",
        ),
        sa.CheckConstraint(
            "priority IN ('low', 'normal', 'high', 'urgent')",
            name="ck_notifications_priority",
        ),
    )
    op.create_index("ix_notifications_workspace_id", "notifications", ["workspace_id"])
    op.create_index("ix_notifications_recipient_user_id", "notifications", ["recipient_user_id"])
    op.create_index(
        "idx_notifications_ws_recipient_read",
        "notifications",
        ["workspace_id", "recipient_user_id", "is_read"],
    )
    op.create_index(
        "idx_notifications_ws_recipient_created",
        "notifications",
        ["workspace_id", "recipient_user_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_notifications_ws_recipient_created", table_name="notifications")
    op.drop_index("idx_notifications_ws_recipient_read", table_name="notifications")
    op.drop_index("ix_notifications_recipient_user_id", table_name="notifications")
    op.drop_index("ix_notifications_workspace_id", table_name="notifications")
    op.drop_table("notifications")
