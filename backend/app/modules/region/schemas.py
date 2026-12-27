from typing import Annotated

from pydantic import ConfigDict, Field

from app.common.responses import ApiModel

CountryCode = Annotated[str, Field(pattern=r"^[A-Z]{2}$")]
DivisionCode = Annotated[str, Field(pattern=r"^[0-9]{6}$")]


class RegionQuery(ApiModel):
    model_config = ConfigDict(extra="forbid")
    parent_code: CountryCode | DivisionCode | None = None


class RegionOption(ApiModel):
    code: str
    name: str
    has_children: bool


class RegionList(ApiModel):
    items: list[RegionOption]
