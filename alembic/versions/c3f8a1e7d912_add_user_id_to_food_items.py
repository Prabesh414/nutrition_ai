"""Add user_id column to food_items for personal custom dishes.

Revision ID: c3f8a1e7d912
Revises: b7e2d1a9c405
Create Date: 2026-12-11
"""
import sqlalchemy as sa
from alembic import op

revision = "c3f8a1e7d912"
down_revision = "b7e2d1a9c405"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {col["name"] for col in inspector.get_columns("food_items")}

    if "user_id" not in columns:
        with op.batch_alter_table("food_items") as batch_op:
            batch_op.add_column(sa.Column("user_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key(
                "fk_food_items_user_id_users",
                "users",
                ["user_id"],
                ["id"],
                ondelete="CASCADE",
            )

    indexes = {idx["name"] for idx in inspector.get_indexes("food_items")}
    if "ix_food_items_user_id" not in indexes:
        op.create_index("ix_food_items_user_id", "food_items", ["user_id"])


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    indexes = {idx["name"] for idx in inspector.get_indexes("food_items")}
    if "ix_food_items_user_id" in indexes:
        op.drop_index("ix_food_items_user_id", table_name="food_items")

    columns = {col["name"] for col in inspector.get_columns("food_items")}
    if "user_id" in columns:
        with op.batch_alter_table("food_items") as batch_op:
            batch_op.drop_constraint("fk_food_items_user_id_users", type_="foreignkey")
            batch_op.drop_column("user_id")
