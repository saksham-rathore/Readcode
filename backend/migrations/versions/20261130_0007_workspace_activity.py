"""Track execution of existing workspace operations."""

import sqlalchemy as sa
from alembic import op

revision = "20261130_0007"
down_revision = "20261129_0006"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "workspace_activity",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(128), nullable=False),
        sa.Column("project_id", sa.String(36), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("thread_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="CASCADE")),
        sa.Column("agent_id", sa.String(64)),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("label", sa.String(180), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_workspace_activity_owner_started", "workspace_activity", ["owner_id", "started_at"])


def downgrade():
    op.drop_index("ix_workspace_activity_owner_started", table_name="workspace_activity")
    op.drop_table("workspace_activity")
