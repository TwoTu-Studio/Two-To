import re
from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

import phonenumbers
from pydantic import (
    AfterValidator,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    field_validator,
    model_validator,
)

from app.common.responses import ApiModel

Username = Annotated[
    str,
    Field(min_length=3, max_length=32, pattern="^[a-zA-Z][a-zA-Z0-9_]{2,31}$"),
    AfterValidator(str.lower),
]


class Contact(ApiModel):
    """Exactly one contact. All operations use the same canonical representation."""

    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    email: EmailStr | None = Field(default=None, max_length=254)
    phone: str | None = Field(default=None, max_length=32, description="中国大陆手机号，可带 +86")

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str | None) -> str | None:
        return value.lower() if value else None

    @field_validator("phone")
    @classmethod
    def normalize_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        digits = re.sub(r"[ -]", "", value.strip()).removeprefix("+86")
        if re.fullmatch(r"1[3-9][0-9]{9}", digits):
            number = phonenumbers.parse("+86" + digits)
            if phonenumbers.number_type(number) == phonenumbers.PhoneNumberType.MOBILE:
                return "+86" + digits
        raise ValueError("请填写中国大陆手机号")

    @model_validator(mode="after")
    def one_contact(self) -> Self:
        if (self.phone is None) == (self.email is None):
            raise ValueError("邮箱和手机号必须且只能填写一个")
        return self

    @property
    def address(self) -> str:
        return self.phone or self.email or ""

    @property
    def channel(self) -> Literal["email", "sms"]:
        return "sms" if self.phone else "email"


class LoginIdentity(Contact):
    username: Username | None = None

    @model_validator(mode="after")
    def one_contact(self) -> Self:
        if self.username is None:
            return super().one_contact()
        if self.email or self.phone:
            raise ValueError("请只填写一种登录账号")
        return self

    @property
    def address(self) -> str:
        return self.username or super().address


class Credentials(LoginIdentity):
    # Older accounts can still sign in with their original password.
    password: SecretStr = Field(min_length=8, max_length=128)


def check_password(value: SecretStr) -> SecretStr:
    password = value.get_secret_value().strip().casefold()
    if (
        len(set(password)) < 4
        or password
        in {
            "123456789012345",
            "1234567890123456",
            "12345678901234567890",
            "qwertyuiopasdfgh",
            "qwertyuiopasdfghjkl",
            "password12345678",
        }
        or re.fullmatch(r"(.{1,8})\1+", password)
    ):
        raise ValueError("密码过于常见或重复")
    return value


NewPassword = Annotated[
    SecretStr, Field(min_length=15, max_length=128), AfterValidator(check_password)
]


class UsernameInput(ApiModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    username: Username

    @property
    def address(self) -> str:
        return self.username


class SetUsername(UsernameInput):
    password: SecretStr = Field(min_length=8, max_length=128)


class RegistrationSettings(ApiModel):
    agreement_version: str


class PasswordPair(ApiModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    new_password: NewPassword
    confirm_password: SecretStr = Field(min_length=15, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> Self:
        if self.new_password != self.confirm_password:
            raise ValueError("两次输入的密码不一致")
        return self


class ResetPassword(PasswordPair, Contact):
    pass


CurrentPassword = Annotated[SecretStr, Field(min_length=8, max_length=128)]


class ChangePassword(PasswordPair):
    current_password: CurrentPassword


class RequestDeletion(ApiModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    current_password: CurrentPassword
    confirmed: Literal[True]


class DeletionSchedule(ApiModel):
    deletion_at: datetime


class UnbindContact(ApiModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)
    channel: Literal["email", "phone"]
    current_password: CurrentPassword


class ResetStatus(ApiModel):
    stage: Literal["start", "sent", "verified", "completed"]
    expires_in: int = 0
    resend_after: int = 0


class CaptchaData(ApiModel):
    captcha_id: str
    background: str = Field(description="PNG data URL")
    piece: str = Field(description="透明拼图片 PNG data URL")
    width: int
    height: int
    piece_size: int
    piece_y: int
    expires_in: int


class PuzzleAnswer(ApiModel):
    captcha_id: str = Field(pattern="^[a-f0-9]{32}$")
    offset_x: int = Field(
        strict=True, ge=0, le=320, description="拼图片左上角在原图中的水平像素位置"
    )


class SendCode(Contact, PuzzleAnswer):
    pass


class Registration(UsernameInput):
    password: NewPassword
    agreement_version: str = Field(min_length=1, max_length=64)
    captcha: PuzzleAnswer


class LoginCaptcha(LoginIdentity):
    purpose: Literal["code", "password"] = "code"

    @model_validator(mode="after")
    def require_contact_for_code(self) -> Self:
        if self.username and self.purpose != "password":
            raise ValueError("请用已绑定的手机号或邮箱接收验证码")
        return self


class PasswordLogin(Credentials):
    captcha: PuzzleAnswer | None = None


class SentCode(ApiModel):
    expires_in: int
    resend_after: int


class VerifyCode(Contact):
    code: SecretStr = Field(min_length=6, max_length=6)

    @field_validator("code")
    @classmethod
    def digits(cls, value: SecretStr) -> SecretStr:
        if not re.fullmatch("[0-9]{6}", value.get_secret_value()):
            raise ValueError("请填写六位数字验证码")
        return value


class BindContact(VerifyCode):
    current_password: CurrentPassword | None = None
    replace: bool = Field(default=False, strict=True)


class BindingStatus(ApiModel):
    stage: Literal["start", "sent", "completed"]
    expires_in: int = 0
    resend_after: int = 0


class AccountData(ApiModel):
    deletion_at: datetime | None = Field(
        default=None,
        exclude_if=lambda value: value is None,
        description="仅待注销账号返回撤销截止时间",
    )
    email_verified: bool = False
    phone_verified: bool = False
    id: int
    username: str | None = None
    email: str | None = None
    phone: str | None = Field(default=None, description="仅返回脱敏手机号")


class SessionAccount(AccountData):
    """Stored in Redis only. Public account responses omit the internal version."""

    credential_version: UUID | None = None
    signup_until: int = 0

    @property
    def binding(self) -> str:
        if self.credential_version is None:
            return str(self.id)
        return f"{self.id}:{self.credential_version}"
