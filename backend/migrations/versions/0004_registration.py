"""Verified email or mainland mobile registration. Existing emails stay unverified."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_account", sa.Column("phone", sa.String()))
    op.create_unique_constraint("uq_user_account_phone", "user_account", ["phone"])
    op.create_check_constraint(
        "ck_account_contact", "user_account", "email IS NOT NULL OR phone IS NOT NULL"
    )
    op.alter_column("user_account", "email", nullable=True)
    for name in ("email_verified_at", "phone_verified_at", "agreed_at"):
        op.add_column("user_account", sa.Column(name, sa.DateTime(timezone=True)))
    op.add_column("user_account", sa.Column("agreement_version", sa.String()))


def downgrade() -> None:
    # Refuse a lossy rollback. Never invent email addresses or discard phone accounts.
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM user_account WHERE phone IS NOT NULL)")
    ):
        raise RuntimeError("请先迁移手机号账号，再回退到仅支持邮箱的版本")
    op.alter_column("user_account", "email", nullable=False)
    op.drop_constraint("ck_account_contact", "user_account", type_="check")
    op.drop_constraint("uq_user_account_phone", "user_account", type_="unique")
    for name in (
        "phone",
        "email_verified_at",
        "phone_verified_at",
        "agreed_at",
        "agreement_version",
    ):
        op.drop_column("user_account", name)
