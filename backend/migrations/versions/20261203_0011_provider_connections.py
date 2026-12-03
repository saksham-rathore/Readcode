"""Store provider connections and account-wide model preference."""

import sqlalchemy as sa
from alembic import op

revision = "20261203_0011"
down_revision = "20261203_0010"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "provider_connections",
        sa.Column("owner_id", sa.String(128), primary_key=True),
        sa.Column("provider", sa.String(16), primary_key=True),
        sa.Column("encrypted_token", sa.Text(), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
    )
    op.create_table(
        "model_preferences",
        sa.Column("owner_id", sa.String(128), primary_key=True),
        sa.Column("agent_id", sa.String(64), nullable=False),
    )


def downgrade():
    op.drop_table("model_preferences")
    op.drop_table("provider_connections")
