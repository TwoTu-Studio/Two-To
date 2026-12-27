from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.profile.models import UserProfile


async def find(db: AsyncSession, user_id: int) -> UserProfile | None:
    return await db.get(UserProfile, user_id)


async def save(
    db: AsyncSession, user_id: int, current: UserProfile | None, changes: dict[str, object]
) -> UserProfile:
    if current is None:
        current = UserProfile(user_id=user_id)
        db.add(current)
    for key, value in changes.items():
        setattr(current, key, value)
    await db.flush()
    return current
