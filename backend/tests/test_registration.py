from base64 import b64decode
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import SecretStr, ValidationError

from app.common.errors import BusinessError
from app.core.config import Settings
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.main import create_app
from app.modules.auth.captcha import make_puzzle
from app.modules.auth.schemas import Contact, Credentials, Registration, VerifyCode


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"email": "invalid"},
        {"phone": " "},
        {"phone": "010-12345678"},
        {"phone": "+85213800138000"},
        {"phone": "+8612300123456"},
        {"phone": "1380013800"},
        {"phone": "+86+8613800138000"},
        {"phone": "13800138000", "email": "ab@example.org"},
        {"phone": "13800138000", "nickname": "cat"},
    ],
)
def test_reject_invalid_contact(data):
    with pytest.raises(ValidationError):
        Contact(**data)


def test_canonical_contact_and_credentials():
    assert Contact(phone="13800138000") == Contact(phone=" +86 138-0013-8000 ")
    assert Contact(email=" P.Cat+1@Example.org ").address == "p.cat+1@example.org"
    assert Credentials(email="x@example.org", password="old-1234")
    for password in ("old-1234", " " * 50, "abc123" * 4, "A" * 129):
        with pytest.raises(ValidationError):
            Registration(
                username="demo",
                password=password,
                agreement_version="v1",
                captcha={"captchaId": "1" * 32, "offsetX": 100},
            )
    assert VerifyCode(phone="13800138000", code="001738")
    for code in ("1234", "abcd12", "１２３４５６", 123456):
        with pytest.raises(ValidationError):
            VerifyCode(phone="13800138000", code=code)


def test_slider_image_contract():
    data, x = make_puzzle()
    assert 0 < x <= data.width - data.piece_size
    assert 0 <= data.piece_y <= data.height - data.piece_size
    for payload, size, mode in (
        (data.background, (data.width, data.height), "RGB"),
        (data.piece, (data.piece_size, data.piece_size), "RGBA"),
    ):
        with Image.open(BytesIO(b64decode(payload.split(",")[1]))) as image:
            assert image.size == size and image.mode == mode
            image.verify()


def test_unconfigured_channels_are_closed():
    settings = Settings(_env_file=None, smtp_password=SecretStr(""), sms_daily_limit=0)
    with TestClient(create_app(settings)) as client:
        paths = client.get("/openapi.json").json()["paths"]
        for op in (
            "registration-captcha",
            "registration-settings",
            "register",
        ):
            assert set(paths["/api/v1/auth/" + op]) == {"post"}
        for contact in ({"email": "private@example.org"}, {"phone": "13800138000"}):
            response = client.post("/api/v1/auth/login-captcha", json=contact)
            assert response.status_code == 503
            assert response.json()["code"] == "11010"
            assert response.headers["x-log-id"] == response.json()["logId"]
            assert response.headers["cache-control"] == "no-store"
            assert next(iter(contact.values())) not in response.text


@pytest.mark.anyio
async def test_smtp_ssl_message():
    delivery = RegistrationDelivery(
        Settings(
            _env_file=None,
            smtp_from="sender@example.org",
            smtp_password=SecretStr("test"),
            smtp_host="smtp.example.org",
            smtp_user="sender",
            email_daily_limit=5,
        )
    )
    with patch("app.infrastructure.registration_delivery.smtplib.SMTP_SSL") as connect:
        smtp = connect.return_value.__enter__.return_value
        await delivery.send("email", "recipient@example.org", "012345")
        smtp.login.assert_called_once_with("sender", "test")
        message = smtp.send_message.call_args.args[0]
        assert message["To"] == "recipient@example.org" and "012345" in message.get_content()
        assert "绑定" in message["Subject"]
        login = RegistrationDelivery(delivery.settings, purpose="login")
        await login.send("email", "recipient@example.org", "054321")
        message = smtp.send_message.call_args.args[0]
        assert "登录" in message["Subject"] and "注册" not in message.get_content()
        assert "054321" in message.get_content()
        smtp.send_message.side_effect = OSError("private 012345")
        with pytest.raises(BusinessError) as exc:
            await delivery.send("email", "recipient@example.org", "012345")
        assert exc.value.code == "11011" and "012345" not in str(exc.value)


@pytest.mark.anyio
async def test_tencent_sms_acceptance_and_failure():
    delivery = RegistrationDelivery(
        Settings(
            _env_file=None,
            sms_app_id="123",
            sms_sign_name="测试",
            sms_bind_template_id="456",
            sms_secret_id=SecretStr("test"),
            sms_secret_key=SecretStr("test"),
            sms_daily_limit=5,
        )
    )
    send = Mock(return_value=SimpleNamespace(SendStatusSet=[SimpleNamespace(Code="Ok")]))
    with patch("app.infrastructure.registration_delivery.sms_client.SmsClient.SendSms", send):
        await delivery.send("sms", "+8613800138000", "012345")
        request = send.call_args.args[0]
        assert request.PhoneNumberSet == ["+8613800138000"]
        assert request.TemplateParamSet == ["012345"]
        assert (
            request.SmsSdkAppId == "123"
            and request.TemplateId == "456"
            and request.SignName == "测试"
        )
        login = RegistrationDelivery(delivery.settings, purpose="login")
        with pytest.raises(BusinessError, match="渠道"):
            login.require_channel("sms")
        delivery.settings.sms_login_template_id = "789"
        await login.send("sms", "+8613800138000", "001122")
        assert send.call_args.args[0].TemplateId == "789"
        send.return_value = SimpleNamespace(SendStatusSet=[SimpleNamespace(Code="Rejected")])
        with pytest.raises(BusinessError) as exc:
            await delivery.send("sms", "+8613800138000", "012345")
        assert exc.value.code == "11011"
