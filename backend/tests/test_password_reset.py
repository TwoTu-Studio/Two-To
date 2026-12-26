"""Reset request validation and provider contracts without a network or database."""

from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.common.errors import BusinessError
from app.core.config import Settings
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.main import create_app
from app.modules.auth import router

AUTH = "/api/v1/auth/"
RESET_TIME = "2026-12-26 11:30"


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_reset_api_contract_and_disabled_channel():
    settings = Settings(_env_file=None, smtp_password=SecretStr(""), sms_daily_limit=0)
    app = create_app(settings)
    app.dependency_overrides[router._limit] = lambda: None
    with TestClient(app) as client:
        spec = client.get("/openapi.json").json()
        assert "SessionAccount" not in spec["components"]["schemas"]
        assert "credentialVersion" not in spec["components"]["schemas"]["AccountData"]["properties"]
        for path in (
            "reset-password-captcha",
            "send-reset-password-code",
            "verify-reset-password-code",
            "reset-password-status",
            "reset-password",
        ):
            assert set(spec["paths"][AUTH + path]) == {"post"}
        for contact in ({"email": "private@example.org"}, {"phone": "13800138000"}):
            res = client.post(AUTH + "reset-password-captcha", json=contact)
            assert res.status_code == 503 and res.json()["code"] == "11010"
            assert res.headers["cache-control"] == "no-store"
            assert next(iter(contact.values())) not in res.text
        secret = "An evening with my cats"
        for invalid in (
            {"newPassword": secret},
            {"newPassword": secret, "confirmPassword": "A different evening"},
            {"newPassword": secret, "confirmPassword": secret, "accountId": 1},
        ):
            res = client.post(AUTH + "reset-password", json={"email": "a@example.org", **invalid})
            assert res.status_code == 422
            assert secret not in res.text
            assert res.json()["logId"] == res.headers["x-log-id"]


@pytest.mark.anyio
async def test_reset_email_code_and_notice_have_distinct_subjects_and_bodies():
    settings = Settings(
        _env_file=None,
        smtp_user="sample",
        smtp_host="smtp.example.org",
        smtp_from="sample@example.org",
        smtp_password=SecretStr("fake"),
        email_daily_limit=10,
    )
    with patch("app.infrastructure.registration_delivery.smtplib.SMTP_SSL") as connect:
        smtp = connect.return_value.__enter__.return_value
        await RegistrationDelivery(settings, purpose="reset").send(
            "email", "test@example.org", "007654"
        )
        code = smtp.send_message.call_args.args[0]
        assert "重置密码" in code["Subject"] and "007654" in code.get_content()
        await RegistrationDelivery(settings, purpose="reset_notice").send(
            "email", "test@example.org", RESET_TIME
        )
        notice = smtp.send_message.call_args.args[0]
        assert notice["To"] == "test@example.org"
        assert "安全提醒" in notice["Subject"] and "所有设备" in notice.get_content()
        assert RESET_TIME in notice.get_content() and "非本人" in notice.get_content()
        assert "007654" not in notice.get_content()


@pytest.mark.anyio
async def test_reset_sms_uses_separate_templates_never_sends_the_code_in_notice():
    settings = Settings(
        _env_file=None,
        sms_app_id="sample",
        sms_sign_name="测试",
        sms_secret_id=SecretStr("example"),
        sms_secret_key=SecretStr("sample"),
        sms_daily_limit=10,
        sms_template_id="signup",
        sms_login_template_id="login",
        sms_reset_template_id="reset",
        sms_reset_notice_template_id="",
    )
    sms = RegistrationDelivery(settings, purpose="reset")
    notice = RegistrationDelivery(settings, purpose="reset_notice")
    with pytest.raises(BusinessError) as exc:
        notice.require_channel("sms")
    assert exc.value.code == "11010"
    settings.sms_reset_notice_template_id = "notice"
    mock = Mock(return_value=SimpleNamespace(SendStatusSet=[SimpleNamespace(Code="Ok")]))
    with patch("app.infrastructure.registration_delivery.sms_client.SmsClient.SendSms", mock):
        await sms.send("sms", "+8613800138000", "001122")
        await notice.send("sms", "+8613800138000", RESET_TIME)
    code, result = (call.args[0] for call in mock.call_args_list)
    assert code.TemplateId == "reset" and code.TemplateParamSet == ["001122"]
    assert result.TemplateId == "notice" and result.TemplateParamSet == [RESET_TIME]
    assert result.PhoneNumberSet == code.PhoneNumberSet == ["+8613800138000"]
