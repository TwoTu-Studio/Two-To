from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import UserAccount
from app.modules.auth.schemas import Contact, Registration


async def create_account(
    db: AsyncSession, data: Registration, password_hash: str, verified_at: datetime
) -> UserAccount | None:
    return await db.scalar(
        insert(UserAccount)
        .values(
            email=data.email,
            phone=data.phone,
            email_verified_at=verified_at if data.email else None,
            phone_verified_at=verified_at if data.phone else None,
            agreement_version=data.agreement_version,
            agreed_at=func.now(),
            password_hash=password_hash,
        )
        .on_conflict_do_nothing()
        .returning(UserAccount)
    )


async def by_contact(db: AsyncSession, contact: Contact) -> UserAccount | None:
    match = (
        UserAccount.phone == contact.phone if contact.phone else UserAccount.email == contact.email
    )
    return await db.scalar(select(UserAccount).where(match))
