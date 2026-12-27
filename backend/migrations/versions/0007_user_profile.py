"""Store optional personal details separately from login credentials."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_profile",
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("user_account.id", ondelete="CASCADE"),
            primary_key=True,
            autoincrement=False,
        ),
        sa.Column("nickname", sa.String(20)),
        sa.Column("gender", sa.String(12)),
        sa.Column("birthday", sa.Date()),
        sa.Column("bio", sa.String(200)),
        sa.Column("country_code", sa.String(2)),
        sa.Column("province_code", sa.String(6)),
        sa.Column("city_code", sa.String(6)),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "gender IN ('male', 'female', 'other', 'undisclosed')", name="ck_profile_gender"
        ),
        sa.CheckConstraint(
            "province_code IS NULL OR country_code IS NOT NULL", name="ck_profile_country"
        ),
        sa.CheckConstraint(
            "city_code IS NULL OR province_code IS NOT NULL", name="ck_profile_province"
        ),
    )


def downgrade() -> None:
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM user_profile)")):
        raise RuntimeError("已有用户资料，请先备份并迁移资料后再回退")
    op.drop_table("user_profile")
