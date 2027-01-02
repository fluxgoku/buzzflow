"""Background jobs tracking table for Celery task lifecycle.

Revision ID: 0003_background_jobs_table
Revises: 0002_core_business_tables
Create Date: 2027-01-02
"""

from alembic import op
import sqlalchemy as sa

revision = "0003_background_jobs_table"
down_revision = "0002_core_business_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "background_jobs",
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
        sa.Column("task_id", sa.String(length=64), nullable=False),
        sa.Column("task_name", sa.String(length=160), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="PENDING"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_retries", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("result_meta", sa.Text(), nullable=True),
        sa.Column("error_code", sa.String(length=80), nullable=True),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("task_id", name="uq_background_jobs_task_id"),
        sa.CheckConstraint(
            "status IN ('PENDING', 'STARTED', 'RETRY', 'SUCCESS', 'FAILURE')",
            name="ck_background_jobs_status",
        ),
        sa.CheckConstraint("attempts >= 0", name="ck_background_jobs_attempts_nonneg"),
        sa.CheckConstraint("max_retries >= 0", name="ck_background_jobs_max_retries_nonneg"),
    )
    op.create_index("ix_background_jobs_workspace_id", "background_jobs", ["workspace_id"])
    op.create_index("ix_background_jobs_task_id", "background_jobs", ["task_id"], unique=True)
    op.create_index(
        "idx_background_jobs_workspace_status", "background_jobs", ["workspace_id", "status"]
    )
    op.create_index(
        "idx_background_jobs_workspace_created", "background_jobs", ["workspace_id", "created_at"]
    )


def downgrade() -> None:
    op.drop_index("idx_background_jobs_workspace_created", table_name="background_jobs")
    op.drop_index("idx_background_jobs_workspace_status", table_name="background_jobs")
    op.drop_index("ix_background_jobs_task_id", table_name="background_jobs")
    op.drop_index("ix_background_jobs_workspace_id", table_name="background_jobs")
    op.drop_table("background_jobs")
