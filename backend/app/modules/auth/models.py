from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Timestamped


class UserAccount(Timestamped, Base):
    __tablename__ = "user_account"
    __table_args__ = (
        Index(
            "ix_account_deletion_at",
            "deletion_at",
            postgresql_where=text("deletion_at IS NOT NULL"),
        ),
        CheckConstraint(
            "username IS NOT NULL OR email IS NOT NULL OR phone IS NOT NULL",
            name="ck_account_identity",
        ),
        CheckConstraint("username ~ '^[a-z][a-z0-9_]{2,31}$'", name="ck_account_username"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    # Legacy accounts choose their own username after login.
    username: Mapped[str | None] = mapped_column(unique=True)
    email: Mapped[str | None] = mapped_column(unique=True)
    phone: Mapped[str | None] = mapped_column(unique=True)
    password_hash: Mapped[str]
    # NULL matches sessions issued before the first password reset.
    credential_version: Mapped[UUID | None]
    deletion_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    agreement_version: Mapped[str | None]
    agreed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
