from datetime import date
from typing import Annotated

from pydantic import Field, StringConstraints

from app.common.responses import ApiModel


class NewEntry(ApiModel):
    pet_id: int = Field(gt=0)
    event_date: date
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class EntryData(NewEntry):
    id: int


class EntryQuery(ApiModel):
    pet_id: int = Field(gt=0)
    page_num: int = Field(default=1, ge=1, le=2147483647)
    page_size: int = Field(default=10, ge=1, le=100)
    anniversary: date | None = None


class EntryPage(ApiModel):
    page_num: int
    page_size: int
    total: int
    list: list[EntryData]
