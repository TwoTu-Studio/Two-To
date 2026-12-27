from datetime import date

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Timestamped


class UserProfile(Timestamped, Base):
    """Created on first edit, independent of the account's login credentials."""

    __tablename__ = "user_profile"
    __table_args__ = (
        CheckConstraint(
            "gender IN ('male', 'female', 'other', 'undisclosed')", name="ck_profile_gender"
        ),
        CheckConstraint(
            "province_code IS NULL OR country_code IS NOT NULL", name="ck_profile_country"
        ),
        CheckConstraint(
            "city_code IS NULL OR province_code IS NOT NULL", name="ck_profile_province"
        ),
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("user_account.id", ondelete="CASCADE"), primary_key=True
    )
    nickname: Mapped[str | None] = mapped_column(String(20))
    gender: Mapped[str | None] = mapped_column(String(12))
    birthday: Mapped[date | None]
    bio: Mapped[str | None] = mapped_column(String(200))
    country_code: Mapped[str | None] = mapped_column(String(2))
    province_code: Mapped[str | None] = mapped_column(String(6))
    city_code: Mapped[str | None] = mapped_column(String(6))
