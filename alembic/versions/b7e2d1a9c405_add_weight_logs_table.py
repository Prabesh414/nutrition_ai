"""Add weight_logs table for weight progress tracking.

Revision ID: b7e2d1a9c405
Revises: a4d9c3e1b2f0
Create Date: 2026-12-10
"""
import sqlalchemy as sa
from alembic import op

revision = "b7e2d1a9c405"
down_revision = "a4d9c3e1b2f0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())

    if "weight_logs" not in tables:
        op.create_table(
            "weight_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("weight_kg", sa.Float(), nullable=False),
            sa.Column("log_date", sa.Date(), nullable=False),
            sa.Column("note", sa.String(length=255), nullable=True),
            sa.Column("logged_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        )

    existing_indexes = {idx["name"] for idx in inspector.get_indexes("weight_logs")}
    if "ix_weight_logs_id" not in existing_indexes:
        op.create_index("ix_weight_logs_id", "weight_logs", ["id"])
    if "ix_weight_logs_log_date" not in existing_indexes:
        op.create_index("ix_weight_logs_log_date", "weight_logs", ["log_date"])
    if "ix_weight_logs_user_date" not in existing_indexes:
        op.create_index("ix_weight_logs_user_date", "weight_logs", ["user_id", "log_date"])


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if "weight_logs" in set(inspector.get_table_names()):
        op.drop_table("weight_logs")
