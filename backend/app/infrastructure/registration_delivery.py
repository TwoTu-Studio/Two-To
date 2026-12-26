"""Deliver account verification codes and password reset notifications."""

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

DeliveryPurpose = Literal["register", "login", "reset", "reset_notice"]


class RegistrationDelivery:
    def __init__(self, settings: Settings, *, purpose: DeliveryPurpose = "register"):
        self.settings = settings
        self.purpose = purpose

    @property
    def template_id(self) -> str:
        if self.purpose == "login":
            return self.settings.sms_login_template_id
        if self.purpose == "reset":
            return self.settings.sms_reset_template_id
        if self.purpose == "reset_notice":
            return self.settings.sms_reset_notice_template_id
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

    async def send(self, channel: str, address: str, value: str) -> None:
        self.require_channel(channel)
        sender = self._email if channel == "email" else self._sms
        try:
            await run_in_threadpool(sender, address, value)
        except Exception:
            # Provider exceptions can contain addresses, message text or request headers.
            raise BusinessError(503, "11011", "暂时无法确认发送结果，请稍后重试。") from None

    def _email(self, address: str, value: str) -> None:
        s = self.settings
        message = EmailMessage()
        message["From"] = s.smtp_from
        message["To"] = address
        if self.purpose == "reset_notice":
            message["Subject"] = "Two-To 账号安全提醒：密码已重置"
            message.set_content(
                f"你的 Two-To 密码已于北京时间 {value} 重置，所有设备需重新登录。\n"
                "如非本人操作，请立即重新找回密码，并检查邮箱的安全性。"
            )
        else:
            action = {"register": "注册", "login": "登录", "reset": "重置密码"}[self.purpose]
            message["Subject"] = f"Two-To {action}验证码"
            message.set_content(
                f"你的 Two-To {action}验证码为 {value}，5 分钟内有效。请勿转告他人。\n"
                f"如果你没有申请{action}，请忽略此邮件。"
            )
        with smtplib.SMTP_SSL(
            s.smtp_host, s.smtp_port, timeout=8, context=ssl.create_default_context()
        ) as smtp:
            smtp.login(s.smtp_user, s.smtp_password.get_secret_value())
            smtp.send_message(message)

    def _sms(self, address: str, value: str) -> None:
        s = self.settings
        auth = Credential(s.sms_secret_id.get_secret_value(), s.sms_secret_key.get_secret_value())
        profile = ClientProfile()
        profile.httpProfile.reqTimeout = 8
        client = sms_client.SmsClient(auth, "ap-guangzhou", profile)
        request = models.SendSmsRequest()
        request.SmsSdkAppId = s.sms_app_id
        request.SignName = s.sms_sign_name
        request.TemplateId = self.template_id
        request.TemplateParamSet = [value]
        request.PhoneNumberSet = [address]
        result = client.SendSms(request)
        if not result.SendStatusSet or result.SendStatusSet[0].Code != "Ok":
            raise RuntimeError("SMS rejected")
