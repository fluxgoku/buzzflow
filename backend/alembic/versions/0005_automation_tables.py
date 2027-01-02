"""Automation workflows and executions tables (Step 13).

Revision ID: 0005_automation_tables
Revises: 0004_notifications_table
Create Date: 2027-01-02
"""

from alembic import op
import sqlalchemy as sa

revision = "0005_automation_tables"
down_revision = "0004_notifications_table"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "automation_workflows",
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
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("trigger_type", sa.String(length=60), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="system"),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("activepieces_flow_id", sa.String(length=120), nullable=True),
        sa.Column("config_json", sa.Text(), nullable=True),
        sa.Column("execution_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_status", sa.String(length=20), nullable=True),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "name", name="uq_automation_workflows_ws_name"),
        sa.CheckConstraint("execution_count >= 0", name="ck_automation_workflows_exec_nonneg"),
    )
    op.create_index("ix_automation_workflows_workspace_id", "automation_workflows", ["workspace_id"])
    op.create_index(
        "idx_automation_workflows_ws_trigger_enabled",
        "automation_workflows",
        ["workspace_id", "trigger_type", "enabled"],
    )

    op.create_table(
        "automation_executions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "workflow_id",
            sa.String(length=36),
            sa.ForeignKey("automation_workflows.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "job_task_id",
            sa.String(length=64),
            sa.ForeignKey("background_jobs.task_id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("event_id", sa.String(length=64), nullable=True),
        sa.Column("trigger_type", sa.String(length=60), nullable=False),
        sa.Column("dedupe_key", sa.String(length=180), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="PENDING"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_code", sa.String(length=80), nullable=True),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("workspace_id", "dedupe_key", name="uq_automation_executions_ws_dedupe"),
        sa.CheckConstraint(
            "status IN ('PENDING', 'STARTED', 'RETRY', 'SUCCESS', 'FAILURE', 'SKIPPED')",
            name="ck_automation_executions_status",
        ),
        sa.CheckConstraint("attempts >= 0", name="ck_automation_executions_attempts_nonneg"),
    )
    op.create_index(
        "ix_automation_executions_workspace_id", "automation_executions", ["workspace_id"]
    )
    op.create_index(
        "idx_automation_executions_ws_created",
        "automation_executions",
        ["workspace_id", "created_at"],
    )
    op.create_index(
        "idx_automation_executions_ws_workflow",
        "automation_executions",
        ["workspace_id", "workflow_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_automation_executions_ws_workflow", table_name="automation_executions")
    op.drop_index("idx_automation_executions_ws_created", table_name="automation_executions")
    op.drop_index("ix_automation_executions_workspace_id", table_name="automation_executions")
    op.drop_table("automation_executions")
    op.drop_index(
        "idx_automation_workflows_ws_trigger_enabled", table_name="automation_workflows"
    )
    op.drop_index("ix_automation_workflows_workspace_id", table_name="automation_workflows")
    op.drop_table("automation_workflows")
