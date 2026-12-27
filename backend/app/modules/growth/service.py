from sqlalchemy.ext.asyncio import AsyncSession

from app.common.errors import BusinessError
from app.modules.auth.schemas import SessionAccount
from app.modules.auth.service import locked_user
from app.modules.growth import repository
from app.modules.growth.schemas import EntryData, EntryPage, EntryQuery, NewEntry
from app.modules.pet.repository import find_pet


async def _check_pet(db: AsyncSession, owner_id: int, pet_id: int) -> None:
    pet = await find_pet(db, owner_id)
    if pet is None or pet.id != pet_id:
        raise BusinessError(404, "13001", "找不到这份宠物档案。")


async def create_entry(db: AsyncSession, viewer: SessionAccount, entry: NewEntry) -> EntryData:
    async with db.begin():
        await locked_user(db, viewer)
        await _check_pet(db, viewer.id, entry.pet_id)
        row = await repository.insert_entry(db, viewer.id, entry)
        return EntryData.model_validate(row, from_attributes=True)


async def get_entries(db: AsyncSession, owner_id: int, query: EntryQuery) -> EntryPage:
    await _check_pet(db, owner_id, query.pet_id)
    total, rows = await repository.find_entries(db, query)
    return EntryPage(
        page_num=query.page_num,
        page_size=query.page_size,
        total=total,
        list=[EntryData.model_validate(row, from_attributes=True) for row in rows],
    )
