"""Persist side conversations and thread pull request links."""

import sqlalchemy as sa
from alembic import op

revision = "20261129_0006"
down_revision = "20261129_0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "side_conversations",
        sa.Column("thread_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("conversation_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, unique=True),
    )
    op.create_table(
        "linked_pull_requests",
        sa.Column("thread_id", sa.String(36), sa.ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("number", sa.BigInteger(), primary_key=True),
        sa.Column("title", sa.Text(), nullable=False),
    )


def downgrade():
    op.drop_table("linked_pull_requests")
    op.drop_table("side_conversations")
