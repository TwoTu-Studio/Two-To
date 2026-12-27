from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import ColumnElement, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.models import UserAccount
from app.modules.auth.schemas import Contact, Registration, SessionAccount
from app.modules.growth.models import DiaryEntry
from app.modules.pet.models import PetProfile

PURGE_BATCH = 100


async def database_time(db: AsyncSession) -> datetime:
    return await db.scalar(select(func.clock_timestamp()))


def _not_expired() -> ColumnElement[bool]:
    # Expired accounts must be unusable even before the next cleanup pass.
    return or_(UserAccount.deletion_at.is_(None), UserAccount.deletion_at > func.clock_timestamp())


async def purge_due(db: AsyncSession, match: ColumnElement[bool] | None = None) -> int:
    """Lock owners first so that undo and deletion cannot both succeed."""
    due = select(UserAccount.id).where(UserAccount.deletion_at <= func.statement_timestamp())
    if match is not None:
        due = due.where(match)
    rows = await db.scalars(
        due.order_by(UserAccount.deletion_at, UserAccount.id)
        .limit(PURGE_BATCH)
        .with_for_update(skip_locked=match is None)
    )
    ids = rows.all()
    if not ids:
        return 0
    await db.execute(delete(DiaryEntry).where(DiaryEntry.author_id.in_(ids)))
    await db.execute(delete(PetProfile).where(PetProfile.owner_id.in_(ids)))
    # user_profile has ON DELETE CASCADE.
    await db.execute(delete(UserAccount).where(UserAccount.id.in_(ids)))
    return len(ids)


async def release_username(db: AsyncSession, username: str) -> None:
    await purge_due(db, UserAccount.username == username)


async def release_contact(db: AsyncSession, contact: Contact) -> None:
    await purge_due(db, _matches_contact(contact))


async def create_account(
    db: AsyncSession, data: Registration, password_hash: str
) -> UserAccount | None:
    await release_username(db, data.username)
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


def _matches_contact(contact: Contact) -> ColumnElement[bool]:
    return (
        UserAccount.phone == contact.phone if contact.phone else UserAccount.email == contact.email
    )


async def by_contact(db: AsyncSession, contact: Contact) -> UserAccount | None:
    return await db.scalar(select(UserAccount).where(_matches_contact(contact), _not_expired()))


async def by_username(db: AsyncSession, username: str) -> UserAccount | None:
    return await db.scalar(
        select(UserAccount).where(UserAccount.username == username, _not_expired())
    )


async def session_user(
    db: AsyncSession, session: SessionAccount, *, lock: bool = False
) -> UserAccount | None:
    query = select(UserAccount).filter_by(
        id=session.id, credential_version=session.credential_version
    )
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    return await db.scalar(query.where(_not_expired()))


async def undo_deletion(db: AsyncSession, viewer: SessionAccount) -> UserAccount | None:
    return await db.scalar(
        update(UserAccount)
        .where(
            UserAccount.id == viewer.id,
            UserAccount.credential_version == viewer.credential_version,
            UserAccount.deletion_at > func.clock_timestamp(),
        )
        .values(deletion_at=None, credential_version=uuid4())
        .returning(UserAccount)
    )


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
            _not_expired(),
        )
        .values(password_hash=digest, credential_version=next_version)
        .returning(UserAccount.id)
        .execution_options(synchronize_session=False)
    )
    return await db.scalar(query) is not None
