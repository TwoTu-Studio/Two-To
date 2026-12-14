from datetime import date

from sqlalchemy import ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Timestamped


class PetProfile(Timestamped, Base):
    __tablename__ = "pet_profile"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("user_account.id"), unique=True)
    pet_name: Mapped[str]
    species: Mapped[str]
    breed: Mapped[str | None]
    arrival_date: Mapped[date | None]
