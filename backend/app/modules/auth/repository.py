from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import UserAccount


async def create_account(db: AsyncSession, email: str, password_hash: str) -> UserAccount | None:
    return await db.scalar(
        insert(UserAccount)
        .values(email=email, password_hash=password_hash)
        .on_conflict_do_nothing(index_elements=[UserAccount.email])
        .returning(UserAccount)
    )


async def by_email(db: AsyncSession, email: str) -> UserAccount | None:
    return await db.scalar(select(UserAccount).where(UserAccount.email == email))
