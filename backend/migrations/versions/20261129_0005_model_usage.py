"""Record model usage for each workspace account."""

import sqlalchemy as sa
from alembic import op

revision = "20261129_0005"
down_revision = "20261128_0004"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "model_usage",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("owner_id", sa.String(128), nullable=False),
        sa.Column("provider", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("input_tokens", sa.BigInteger()),
        sa.Column("output_tokens", sa.BigInteger()),
        sa.Column("estimated_cost_usd", sa.Float()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_model_usage_owner_created", "model_usage", ["owner_id", "created_at"])


def downgrade():
    op.drop_index("ix_model_usage_owner_created", table_name="model_usage")
    op.drop_table("model_usage")
