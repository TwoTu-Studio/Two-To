from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pet.models import PetProfile
from app.modules.pet.schemas import NewPet


async def find_pet(db: AsyncSession, owner_id: int) -> PetProfile | None:
    return await db.scalar(select(PetProfile).where(PetProfile.owner_id == owner_id))


async def insert_pet(db: AsyncSession, owner_id: int, pet: NewPet) -> PetProfile | None:
    return await db.scalar(
        insert(PetProfile)
        .values(owner_id=owner_id, **pet.model_dump())
        .on_conflict_do_nothing(index_elements=[PetProfile.owner_id])
        .returning(PetProfile)
    )
