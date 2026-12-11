"""Track paid access to server-funded models."""
import sqlalchemy as sa
from alembic import op

revision = "20261211_0015"
down_revision = "20261209_0014"
branch_labels = depends_on = None


def upgrade():
    op.add_column("accounts", sa.Column("plan", sa.String(16), nullable=False, server_default="free"))
    op.add_column("accounts", sa.Column("plan_expires_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    op.drop_column("accounts", "plan_expires_at")
    op.drop_column("accounts", "plan")
