"""Persist factual coding-agent activity for stream recovery and review."""
import sqlalchemy as sa
from alembic import op

revision = "20261211_0016"
down_revision = "20261211_0015"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "agent_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("execution_id", sa.String(36), sa.ForeignKey("agent_executions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_agent_events_execution_id_id", "agent_events", ["execution_id", "id"])


def downgrade():
    op.drop_index("ix_agent_events_execution_id_id", table_name="agent_events")
    op.drop_table("agent_events")
