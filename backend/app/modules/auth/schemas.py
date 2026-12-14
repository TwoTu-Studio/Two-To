from pydantic import EmailStr, Field, SecretStr, field_validator

from app.common.responses import ApiModel


class Credentials(ApiModel):
    email: EmailStr
    password: SecretStr = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class AccountData(ApiModel):
    id: int
    email: str
