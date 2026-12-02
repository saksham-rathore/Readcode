"""Keep each workspace thread's avatar."""

import sqlalchemy as sa
from alembic import op

revision = "20261202_0009"
down_revision = "20261202_0008"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("conversation_tasks", sa.Column("avatar", sa.String(16), nullable=True))


def downgrade():
    op.drop_column("conversation_tasks", "avatar")
