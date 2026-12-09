"""Persist resumable agent executions."""
import sqlalchemy as sa
from alembic import op

revision = "20261209_0012"
down_revision = "20261203_0011"
branch_labels = depends_on = None

def upgrade():
    op.create_table("agent_executions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(128), nullable=False),
        sa.Column("thread_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("agent_id", sa.String(64), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("system_prompt", sa.Text(), nullable=False),
        sa.Column("repository_url", sa.Text()),
        sa.Column("state", sa.String(32), nullable=False),
        sa.Column("snapshot", sa.Text(), nullable=False),
        sa.Column("reset_at", sa.DateTime(timezone=True)),
        sa.Column("snoozed", sa.Boolean(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_agent_executions_owner_id", "agent_executions", ["owner_id"])
    op.create_index("ix_agent_executions_thread_id", "agent_executions", ["thread_id"])

def downgrade():
    op.drop_table("agent_executions")
