from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Timestamped


class UserAccount(Timestamped, Base):
    __tablename__ = "user_account"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
