"""Store account-specific custom agents."""

import sqlalchemy as sa
from alembic import op

revision = "20261203_0010"
down_revision = "20261202_0009"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "custom_agents",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(128), nullable=False),
        sa.Column("label", sa.String(80), nullable=False),
        sa.Column("model", sa.String(120), nullable=False),
        sa.Column("base_url", sa.String(2048), nullable=False),
        sa.Column("protocol", sa.String(16), nullable=False),
        sa.Column("encrypted_api_key", sa.Text(), nullable=False),
    )
    op.create_index("ix_custom_agents_owner", "custom_agents", ["owner_id"])


def downgrade():
    op.drop_index("ix_custom_agents_owner", table_name="custom_agents")
    op.drop_table("custom_agents")
