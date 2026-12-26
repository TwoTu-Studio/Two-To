"""Invalidate all existing credentials when a password is reset."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("user_account", sa.Column("credential_version", sa.Uuid(), nullable=True))


def downgrade() -> None:
    # Rolling back to a version-unaware server can make revoked sessions valid again.
    if op.get_bind().scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM user_account WHERE credential_version IS NOT NULL)")
    ):
        raise RuntimeError("已有密码重置记录，请先清理旧凭据，再制定回退方案")
    op.drop_column("user_account", "credential_version")
