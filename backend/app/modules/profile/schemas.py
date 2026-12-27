import re
from datetime import date, datetime
from typing import Annotated, Literal, Self
from zoneinfo import ZoneInfo

from pydantic import ConfigDict, StringConstraints, field_validator, model_validator

from app.common.responses import ApiModel
from app.modules.region.schemas import CountryCode, DivisionCode

Gender = Literal["male", "female", "other", "undisclosed"]
Nickname = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=20)]
Bio = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ProfileData(ApiModel):
    nickname: Nickname | None = None
    gender: Gender | None = None
    birthday: date | None = None
    bio: Bio | None = None
    country_code: CountryCode | None = None
    province_code: DivisionCode | None = None
    city_code: DivisionCode | None = None


class ProfileUpdate(ProfileData):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    @field_validator("birthday", mode="before")
    @classmethod
    def date_only(cls, value):
        if value is not None and (
            not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value)
        ):
            raise ValueError("请使用 YYYY-MM-DD 日期")
        return value

    @field_validator("birthday")
    @classmethod
    def not_in_future(cls, value: date | None) -> date | None:
        if value and value > datetime.now(ZoneInfo("Asia/Shanghai")).date():
            raise ValueError("出生日期不能晚于今天")
        return value

    @field_validator("nickname", "bio")
    @classmethod
    def plain_text(cls, value: str | None) -> str | None:
        if value and re.search(r"[\x00-\x08\x0b-\x1f\x7f]", value):
            raise ValueError("请移除控制字符")
        return value

    @field_validator("nickname")
    @classmethod
    def single_line(cls, value: str | None) -> str | None:
        if value and ("\n" in value or "\t" in value):
            raise ValueError("昵称限单行")
        return value

    @model_validator(mode="after")
    def has_changes(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("请选择要更新的资料")
        return self
