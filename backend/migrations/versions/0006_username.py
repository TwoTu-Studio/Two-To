"""Allow a username to be the only login identifier. Preserve legacy contacts."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_account", sa.Column("username", sa.String(), nullable=True))
    op.create_unique_constraint("uq_user_account_username", "user_account", ["username"])
    op.create_check_constraint(
        "ck_account_username", "user_account", "username ~ '^[a-z][a-z0-9_]{2,31}$'"
    )
    op.create_check_constraint(
        "ck_account_identity",
        "user_account",
        "username IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL",
    )
    op.drop_constraint("ck_account_contact", "user_account", type_="check")


def downgrade() -> None:
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM user_account WHERE username IS NOT NULL)")
    ):
        raise RuntimeError("已有用户名，请先制定迁移方案，避免丢失登录凭据")
    op.create_check_constraint(
        "ck_account_contact", "user_account", "email IS NOT NULL OR phone IS NOT NULL"
    )
    op.drop_constraint("ck_account_identity", "user_account", type_="check")
    op.drop_constraint("ck_account_username", "user_account", type_="check")
    op.drop_constraint("uq_user_account_username", "user_account", type_="unique")
    op.drop_column("user_account", "username")
