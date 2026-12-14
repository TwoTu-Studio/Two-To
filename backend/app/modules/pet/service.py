from sqlalchemy.ext.asyncio import AsyncSession

from app.common.errors import BusinessError
from app.modules.pet import repository
from app.modules.pet.schemas import NewPet, PetData


async def get_pet(db: AsyncSession, owner_id: int) -> PetData | None:
    row = await repository.find_pet(db, owner_id)
    return PetData.model_validate(row, from_attributes=True) if row else None


async def create_pet(db: AsyncSession, owner_id: int, pet: NewPet) -> PetData:
    async with db.begin():
        row = await repository.insert_pet(db, owner_id, pet)
        if row is None:
            raise BusinessError(409, "13002", "你已创建宠物档案，请刷新页面。")
        return PetData.model_validate(row, from_attributes=True)
