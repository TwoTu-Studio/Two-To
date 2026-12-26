"""Deliver registration and login messages without exposing codes to the client."""

import smtplib
import ssl
from email.message import EmailMessage
from typing import Literal

from starlette.concurrency import run_in_threadpool
from tencentcloud.common.credential import Credential
from tencentcloud.common.profile.client_profile import ClientProfile
from tencentcloud.sms.v20210111 import models, sms_client

from app.common.errors import BusinessError
from app.core.config import Settings


class RegistrationDelivery:
    def __init__(self, settings: Settings, *, purpose: Literal["register", "login"] = "register"):
        self.settings = settings
        self.purpose = purpose

    @property
    def template_id(self) -> str:
        if self.purpose == "login":
            return self.settings.sms_login_template_id
        return self.settings.sms_template_id

    def require_channel(self, channel: str) -> None:
        s = self.settings
        if channel == "email":
            enabled = all(
                (s.email_daily_limit, s.smtp_host, s.smtp_user, s.smtp_password, s.smtp_from)
            )
        else:
            enabled = all(
                (
                    s.sms_daily_limit,
                    s.sms_secret_id,
                    s.sms_secret_key,
                    s.sms_app_id,
                    s.sms_sign_name,
                    self.template_id,
                )
            )
        if not enabled:
            raise BusinessError(503, "11010", "当前发送渠道暂不可用，请稍后再试。")

    async def send(self, channel: str, address: str, code: str) -> None:
        self.require_channel(channel)
        sender = self._email if channel == "email" else self._sms
        try:
            await run_in_threadpool(sender, address, code)
        except Exception:
            # Provider exceptions can contain addresses, message text or request headers.
            raise BusinessError(503, "11011", "暂时无法确认发送结果，请稍后重试。") from None

    def _email(self, address: str, code: str) -> None:
        s = self.settings
        message = EmailMessage()
        message["From"] = s.smtp_from
        message["To"] = address
        action = "登录" if self.purpose == "login" else "注册"
        message["Subject"] = f"Two-To {action}验证码"
        message.set_content(
            f"你的 Two-To {action}验证码为 {code}，5 分钟内有效。请勿转告他人。\n"
            f"如果你没有申请{action}，请忽略此邮件。"
        )
        with smtplib.SMTP_SSL(
            s.smtp_host, s.smtp_port, timeout=8, context=ssl.create_default_context()
        ) as smtp:
            smtp.login(s.smtp_user, s.smtp_password.get_secret_value())
            smtp.send_message(message)

    def _sms(self, address: str, code: str) -> None:
        s = self.settings
        auth = Credential(s.sms_secret_id.get_secret_value(), s.sms_secret_key.get_secret_value())
        profile = ClientProfile()
        profile.httpProfile.reqTimeout = 8
        client = sms_client.SmsClient(auth, "ap-guangzhou", profile)
        request = models.SendSmsRequest()
        request.SmsSdkAppId = s.sms_app_id
        request.SignName = s.sms_sign_name
        request.TemplateId = self.template_id
        request.TemplateParamSet = [code]
        request.PhoneNumberSet = [address]
        result = client.SendSms(request)
        if not result.SendStatusSet or result.SendStatusSet[0].Code != "Ok":
            raise RuntimeError("SMS rejected")
