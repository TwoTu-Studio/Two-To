from sqlalchemy import extract, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.growth.models import DiaryEntry
from app.modules.growth.schemas import EntryQuery, NewEntry


async def insert_entry(db: AsyncSession, author_id: int, data: NewEntry) -> DiaryEntry:
    row = DiaryEntry(author_id=author_id, **data.model_dump())
    db.add(row)
    await db.flush()
    return row


async def find_entries(db: AsyncSession, query: EntryQuery) -> tuple[int, list[DiaryEntry]]:
    where = [DiaryEntry.pet_id == query.pet_id]
    if when := query.anniversary:
        where.extend(
            [
                DiaryEntry.event_date < when,
                extract("month", DiaryEntry.event_date) == when.month,
                extract("day", DiaryEntry.event_date) == when.day,
            ]
        )
    total = await db.scalar(select(func.count()).select_from(DiaryEntry).where(*where))
    rows = await db.scalars(
        select(DiaryEntry)
        .where(*where)
        .order_by(DiaryEntry.event_date.desc(), DiaryEntry.id.desc())
        .offset((query.page_num - 1) * query.page_size)
        .limit(query.page_size)
    )
    return total or 0, list(rows)
