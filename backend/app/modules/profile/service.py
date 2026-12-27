from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.auth.schemas import SessionAccount
from app.modules.auth.service import locked_user
from app.modules.profile import repository
from app.modules.profile.models import UserProfile
from app.modules.profile.schemas import ProfileData, ProfileUpdate
from app.modules.region import service as regions


async def detail(db: AsyncSession, user_id: int) -> ProfileData:
    row = await repository.find(db, user_id)
    return ProfileData.model_validate(row, from_attributes=True) if row else ProfileData()


def _changes(current: UserProfile | None, data: ProfileUpdate) -> dict[str, object]:
    # Keep omitted values, except descendants of a changed parent.
    changes = data.model_dump(exclude_unset=True)
    old = ProfileData.model_validate(current, from_attributes=True) if current else ProfileData()
    if "country_code" in changes and data.country_code != old.country_code:
        changes.setdefault("province_code", None)
        changes.setdefault("city_code", None)
    if "province_code" in changes and data.province_code != old.province_code:
        changes.setdefault("city_code", None)
    merged = old.model_copy(update=changes)
    regions.validate(merged.country_code, merged.province_code, merged.city_code)
    return changes


async def update(db: AsyncSession, viewer: SessionAccount, data: ProfileUpdate) -> ProfileData:
    async with db.begin():
        # Serialize first writes even before a profile exists and recheck the session version.
        await locked_user(db, viewer)
        current = await repository.find(db, viewer.id)
        changes = _changes(current, data)
        row = await repository.save(db, viewer.id, current, changes)
        return ProfileData.model_validate(row, from_attributes=True)
