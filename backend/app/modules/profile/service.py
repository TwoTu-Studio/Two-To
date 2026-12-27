from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.schemas import SessionAccount
from app.modules.auth.service import locked_user
from app.modules.profile import repository
from app.modules.profile.schemas import ProfileData, ProfileUpdate


async def detail(db: AsyncSession, user_id: int) -> ProfileData:
    row = await repository.find(db, user_id)
    return ProfileData.model_validate(row, from_attributes=True) if row else ProfileData()


async def update(db: AsyncSession, viewer: SessionAccount, data: ProfileUpdate) -> ProfileData:
    async with db.begin():
        # Serialize first writes even before a profile exists and recheck the session version.
        await locked_user(db, viewer)
        current = await repository.find(db, viewer.id)
        changes = data.model_dump(exclude_unset=True)
        row = await repository.save(db, viewer.id, current, changes)
        return ProfileData.model_validate(row, from_attributes=True)
