"""Save account profile names and avatar choices."""

import sqlalchemy as sa
from alembic import op

revision = "20261202_0008"
down_revision = "20261130_0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("accounts", sa.Column("display_name", sa.String(60), nullable=True))
    op.add_column("accounts", sa.Column("avatar", sa.String(16), nullable=False, server_default="clover"))


def downgrade():
    op.drop_column("accounts", "avatar")
    op.drop_column("accounts", "display_name")
