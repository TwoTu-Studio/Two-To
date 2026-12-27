"""Schedule account deletion without changing existing accounts."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_account", sa.Column("deletion_at", sa.DateTime(timezone=True)))
    op.create_index(
        "ix_account_deletion_at",
        "user_account",
        ["deletion_at"],
        postgresql_where=sa.text("deletion_at IS NOT NULL"),
    )


def downgrade() -> None:
    # Dropping the deadline would restore access to every pending account.
    op.execute("LOCK TABLE user_account IN ACCESS EXCLUSIVE MODE")
    if op.get_bind().scalar(
        sa.text("SELECT 1 FROM user_account WHERE deletion_at IS NOT NULL LIMIT 1")
    ):
        raise RuntimeError("仍有待注销账号，不能移除注销期限。")
    op.drop_index("ix_account_deletion_at", table_name="user_account")
    op.drop_column("user_account", "deletion_at")
