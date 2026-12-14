from datetime import date
from typing import Annotated, Literal

from pydantic import StringConstraints

from app.common.responses import ApiModel


class NewPet(ApiModel):
    pet_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]
    species: Literal["cat", "dog", "other"]
    breed: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)] | None
    ) = None
    arrival_date: date | None = None


class PetData(NewPet):
    id: int
