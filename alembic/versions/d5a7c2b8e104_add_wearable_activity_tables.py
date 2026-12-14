"""Add the wearable device and activity sample tables.

Revision ID: d5a7c2b8e104
Revises: c3f8a1e7d912
Create Date: 2026-12-14

Backs the live activity tracker. `activity_samples` holds minute-level
telemetry, so it grows at 1,440 rows per device per day: the composite
(user_id, log_date) index is what keeps the daily roll-up from scanning the
whole table, and the unique (device_id, log_date, minute_of_day) constraint is
what makes a re-sync idempotent rather than duplicating a day.

Each step checks the live schema first, so the revision is a no-op against a
database already built by `create_all()`.
"""
import sqlalchemy as sa
from alembic import op

revision = "d5a7c2b8e104"
down_revision = "c3f8a1e7d912"
branch_labels = None
depends_on = None


def _tables() -> set[str]:
    return set(sa.inspect(op.get_bind()).get_table_names())


def upgrade() -> None:
    tables = _tables()

    if "wearable_devices" not in tables:
        op.create_table(
            "wearable_devices",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("preset_key", sa.String(length=64), nullable=False),
            sa.Column("vendor", sa.String(length=64), nullable=False),
            sa.Column("model_name", sa.String(length=96), nullable=False),
            sa.Column("is_mock", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("battery_pct", sa.Integer(), nullable=True),
            sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("connected_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_wearable_devices_id", "wearable_devices", ["id"])
        op.create_index("ix_wearable_devices_user_id", "wearable_devices", ["user_id"])
        op.create_index("ix_wearable_devices_is_active", "wearable_devices", ["is_active"])

    if "activity_samples" not in tables:
        op.create_table(
            "activity_samples",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("user_id", sa.Integer(), nullable=False),
            sa.Column("device_id", sa.Integer(), nullable=False),
            sa.Column("log_date", sa.Date(), nullable=False),
            sa.Column("minute_of_day", sa.Integer(), nullable=False),
            sa.Column("recorded_at", sa.DateTime(), nullable=False),
            sa.Column("activity_state", sa.String(length=16), nullable=False, server_default="rest"),
            sa.Column("heart_rate_bpm", sa.Integer(), nullable=True),
            sa.Column("steps", sa.Integer(), nullable=True),
            sa.Column("calories_burned", sa.Float(), nullable=True),
            sa.Column("distance_km", sa.Float(), nullable=True),
            sa.Column("spo2_pct", sa.Float(), nullable=True),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["device_id"], ["wearable_devices.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "device_id", "log_date", "minute_of_day", name="uq_activity_sample_minute"
            ),
        )
        op.create_index("ix_activity_samples_id", "activity_samples", ["id"])
        op.create_index("ix_activity_samples_log_date", "activity_samples", ["log_date"])
        op.create_index("ix_activity_samples_user_date", "activity_samples", ["user_id", "log_date"])


def downgrade() -> None:
    tables = _tables()
    if "activity_samples" in tables:
        op.drop_table("activity_samples")
    if "wearable_devices" in tables:
        op.drop_table("wearable_devices")
