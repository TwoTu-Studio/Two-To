"""Limit optional profile gender to male or female."""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Retired choices carry no information about which remaining option to select.
    op.execute("UPDATE user_profile SET gender = NULL WHERE gender IN ('other', 'undisclosed')")
    op.drop_constraint("ck_profile_gender", "user_profile", type_="check")
    op.create_check_constraint("ck_profile_gender", "user_profile", "gender IN ('male', 'female')")


def downgrade() -> None:
    # Restores allowed values only. Cleared selections remain unset.
    op.drop_constraint("ck_profile_gender", "user_profile", type_="check")
    op.create_check_constraint(
        "ck_profile_gender", "user_profile", "gender IN ('male', 'female', 'other', 'undisclosed')"
    )
