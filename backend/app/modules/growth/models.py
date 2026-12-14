from datetime import date

from sqlalchemy import ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Timestamped


class DiaryEntry(Timestamped, Base):
    __tablename__ = "diary_entry"
    __table_args__ = (Index("ix_diary_pet_date", "pet_id", "event_date", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = mapped_column(ForeignKey("pet_profile.id"))
    author_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"))
    event_date: Mapped[date]
    content: Mapped[str]
