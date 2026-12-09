"""Persist image attachments for scheduled prompts."""
import sqlalchemy as sa
from alembic import op

revision = "20261209_0014"
down_revision = "20261209_0013"
branch_labels = depends_on = None


def upgrade():
    op.add_column("scheduled_tasks", sa.Column("attachments", sa.JSON(), nullable=False, server_default="[]"))


def downgrade():
    op.drop_column("scheduled_tasks", "attachments")
