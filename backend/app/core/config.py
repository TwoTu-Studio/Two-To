from pathlib import Path

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="TWO_TO_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        hide_input_in_errors=True,
    )

    app_name: str = "Two-To"
    database_url: SecretStr = SecretStr("postgresql+asyncpg://two_to_app@127.0.0.1:5432/two_to")
    redis_url: SecretStr = SecretStr("redis://127.0.0.1:6379/1")

    agreement_version: str = Field(default="v1", min_length=1, max_length=64)
    smtp_host: str = ""
    smtp_port: int = Field(default=465, ge=1, le=65535)
    smtp_user: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    sms_secret_id: SecretStr = SecretStr("")
    sms_secret_key: SecretStr = SecretStr("")
    sms_app_id: str = ""
    sms_sign_name: str = ""
    sms_template_id: str = ""  # Retain old .env compatibility; never used for binding.
    sms_bind_template_id: str = ""
    sms_login_template_id: str = ""
    sms_reset_template_id: str = ""
    sms_reset_notice_template_id: str = ""
    # Zero pauses new sends without disabling already delivered codes.
    sms_daily_limit: int = Field(default=0, ge=0)
    email_daily_limit: int = Field(default=1000, ge=0)
    registration_contact_hourly_limit: int = Field(default=5, ge=1)
    registration_contact_daily_limit: int = Field(default=10, ge=1)
    registration_ip_hourly_limit: int = Field(default=30, ge=1)

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith("postgresql+asyncpg://"):
            raise ValueError("数据库连接地址需要使用 postgresql+asyncpg://")
        return value

    @field_validator("redis_url")
    @classmethod
    def validate_redis_url(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().startswith(("redis://", "rediss://")):
            raise ValueError("Redis 连接地址需要使用 redis:// 或 rediss://")
        return value
