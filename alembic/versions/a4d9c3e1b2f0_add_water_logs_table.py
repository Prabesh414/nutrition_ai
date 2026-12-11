"""Add water_logs table for daily hydration tracking.

Revision ID: a4d9c3e1b2f0
Revises: 9c2f4a1b7e30
Create Date: 2026-12-10
"""
import sqlalchemy as sa
from alembic import op

revision = "a4d9c3e1b2f0"
down_revision = "9c2f4a1b7e30"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())

    if "water_logs" not in tables:
        op.create_table(
            "water_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("amount_ml", sa.Float(), nullable=False, server_default="250.0"),
            sa.Column("log_date", sa.Date(), nullable=False),
            sa.Column("logged_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        )

    existing_indexes = {idx["name"] for idx in inspector.get_indexes("water_logs")}
    if "ix_water_logs_id" not in existing_indexes:
        op.create_index("ix_water_logs_id", "water_logs", ["id"])
    if "ix_water_logs_log_date" not in existing_indexes:
        op.create_index("ix_water_logs_log_date", "water_logs", ["log_date"])
    if "ix_water_logs_user_date" not in existing_indexes:
        op.create_index("ix_water_logs_user_date", "water_logs", ["user_id", "log_date"])


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "water_logs" in set(inspector.get_table_names()):
        op.drop_table("water_logs")
