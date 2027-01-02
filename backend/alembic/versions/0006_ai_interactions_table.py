"""AI interaction history table (Step 14).

Revision ID: 0006_ai_interactions_table
Revises: 0005_automation_tables
Create Date: 2027-01-02
"""

from alembic import op
import sqlalchemy as sa

revision = "0006_ai_interactions_table"
down_revision = "0005_automation_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_interactions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.String(length=36),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("feature", sa.String(length=40), nullable=False),
        sa.Column("prompt_summary", sa.String(length=500), nullable=False),
        sa.Column("response_text", sa.Text(), nullable=False, server_default=""),
        sa.Column("provider", sa.String(length=40), nullable=False, server_default="anthropic"),
        sa.Column("model", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="SUCCESS"),
        sa.Column("input_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("output_tokens", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_code", sa.String(length=80), nullable=True),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('SUCCESS', 'FAILURE', 'SKIPPED')",
            name="ck_ai_interactions_status",
        ),
        sa.CheckConstraint("input_tokens >= 0", name="ck_ai_interactions_in_tokens_nonneg"),
        sa.CheckConstraint("output_tokens >= 0", name="ck_ai_interactions_out_tokens_nonneg"),
    )
    op.create_index("ix_ai_interactions_workspace_id", "ai_interactions", ["workspace_id"])
    op.create_index("ix_ai_interactions_user_id", "ai_interactions", ["user_id"])
    op.create_index(
        "idx_ai_interactions_ws_user_created",
        "ai_interactions",
        ["workspace_id", "user_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("idx_ai_interactions_ws_user_created", table_name="ai_interactions")
    op.drop_index("ix_ai_interactions_user_id", table_name="ai_interactions")
    op.drop_index("ix_ai_interactions_workspace_id", table_name="ai_interactions")
    op.drop_table("ai_interactions")
