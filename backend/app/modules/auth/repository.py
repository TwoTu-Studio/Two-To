from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import UserAccount
from app.modules.auth.schemas import Contact, Registration, SessionAccount


async def create_account(
    db: AsyncSession, data: Registration, password_hash: str
) -> UserAccount | None:
    return await db.scalar(
        insert(UserAccount)
        .values(
            username=data.username,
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


async def by_username(db: AsyncSession, username: str) -> UserAccount | None:
    return await db.scalar(select(UserAccount).filter_by(username=username))


async def session_user(
    db: AsyncSession, session: SessionAccount, *, lock: bool = False
) -> UserAccount | None:
    query = select(UserAccount).filter_by(
        id=session.id, credential_version=session.credential_version
    )
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    return await db.scalar(query)


async def replace_password(
    db: AsyncSession,
    account: UserAccount,
    contact: Contact,
    digest: str,
    next_version: UUID,
) -> bool:
    # Concurrent resets can race even across different browsers and contacts.
    # The old credential version may only be replaced once.
    address, verified = (
        (UserAccount.email, UserAccount.email_verified_at)
        if contact.email
        else (UserAccount.phone, UserAccount.phone_verified_at)
    )
    query = (
        update(UserAccount)
        .where(
            UserAccount.id == account.id,
            UserAccount.credential_version == account.credential_version,
            address == contact.address,
            verified.is_not(None),
        )
        .values(password_hash=digest, credential_version=next_version)
        .returning(UserAccount.id)
        .execution_options(synchronize_session=False)
    )
    return await db.scalar(query) is not None
