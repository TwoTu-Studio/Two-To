import os
from unittest.mock import patch

import pytest
from redis.exceptions import RedisError

from app.common.errors import BusinessError
from app.modules.auth import registration
from app.modules.auth.dependencies import SESSION_COOKIE
from app.modules.auth.router import BIND_COOKIE
from app.modules.auth.schemas import Contact

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1", reason="Local test services only"
)
AUTH = "/api/v1/auth/"
PASSWORD = "A quiet walk near the water"
EMAIL = {"email": "Lee@example.org"}
PHONE = {"phone": "13800138000"}


def post(client, path, body=None):
    response = client.post(AUTH + path, json=body)
    result = response.json()
    assert response.headers["x-log-id"] == result["logId"]
    assert response.headers["cache-control"] == "no-store"
    assert response.is_success == (result["code"] == "00000")
    return result


def register(client, name="river_12"):
    username = {"username": name}
    puzzle = post(client, "registration-captcha", username)["data"]
    return post(
        client,
        "register",
        {
            **username,
            "password": PASSWORD,
            "agreementVersion": "test-v1",
            "captcha": {"captchaId": puzzle["captchaId"], "offsetX": client.app.state.offset},
        },
    )["data"]


def puzzle(client, contact):
    challenge = post(client, "binding-captcha", contact)["data"]
    return {**contact, "captchaId": challenge["captchaId"], "offsetX": client.app.state.offset}


def send(client, contact=EMAIL):
    result = post(client, "send-binding-code", puzzle(client, contact))
    assert result["data"]["expiresIn"] == 300 and 0 < result["data"]["resendAfter"] <= 60
    channel, address, code = client.app.state.binding_delivery.send.await_args.args
    canonical = Contact(**contact)
    assert (channel, address) == (canonical.channel, canonical.address)
    assert code not in str(result["data"])
    return {**contact, "code": code}


def expire(client, contact, suffix):
    flow = registration.VerificationFlow(
        client.app.state.redis,
        client.app.state.settings,
        Contact(**contact),
        "client",
        client.cookies.get(BIND_COOKIE),
        purpose="bind",
        session=client.cookies.get(SESSION_COOKIE),
    )
    client.portal.call(flow.redis.delete, flow.recipient + suffix)


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_bind_first_contact_then_other_and_login(account_client, contact):
    c = account_client
    assert post(c, "binding-captcha", contact)["code"] == "11003"
    account = register(c)
    assert "signupUntil" not in account and "credentialVersion" not in account
    first = send(c, contact)
    assert post(c, "binding-status", contact)["data"]["stage"] == "sent"
    assert post(c, "login-by-code", first)["code"] == "11007"
    assert post(c, "verify-reset-password-code", first)["code"] == "11007"
    assert post(c, "bind-contact", first)["data"]["stage"] == "completed"
    assert post(c, "binding-status", contact)["data"]["stage"] == "completed"
    assert post(c, "bind-contact", first)["code"] == "11007"
    second = send(c, PHONE if contact == EMAIL else EMAIL)
    assert post(c, "bind-contact", second)["code"] == "11021"
    assert post(c, "bind-contact", {**second, "currentPassword": "wrong-pass"})["code"] == "11001"
    assert post(c, "bind-contact", {**second, "currentPassword": PASSWORD})["code"] == "00000"
    viewer = post(c, "current")["data"]
    assert viewer["email"] == "lee@example.org" and viewer["phone"] == "+86138****8000"
    assert viewer["emailVerified"] and viewer["phoneVerified"]
    assert viewer["id"] == account["id"]
    for credentials in [EMAIL, PHONE, {"username": "river_12"}]:
        post(c, "logout")
        assert post(c, "login", {**credentials, "password": PASSWORD})["data"] == viewer


def test_binding_session_isolation_and_conflict(account_client):
    c = account_client
    original = register(c)
    body = send(c)
    cookie = c.cookies[BIND_COOKIE]
    c.cookies.clear()
    register(c, "other_user")
    c.cookies.set(BIND_COOKIE, cookie, domain="testserver.local", path="/api/v1/auth")
    assert post(c, "bind-contact", body)["code"] == "11007"
    expire(c, EMAIL, ":cooldown")
    assert post(c, "bind-contact", send(c))["code"] == "00000"
    expire(c, EMAIL, ":cooldown")
    post(c, "logout")
    assert post(c, "login", {"username": "river_12", "password": PASSWORD})["data"] == original
    assert post(c, "bind-contact", {**send(c), "currentPassword": PASSWORD})["code"] == "11002"
    assert post(c, "current")["data"] == original


def test_binding_needs_fresh_signup_or_password(account_client):
    c = account_client
    register(c)
    body = send(c)
    with patch("app.modules.auth.binding.time", return_value=1e12):
        assert post(c, "bind-contact", body)["code"] == "11021"
    assert post(c, "bind-contact", {**body, "currentPassword": PASSWORD})["code"] == "00000"
    alt = send(c, {"email": "other@example.org"})
    assert post(c, "bind-contact", alt)["code"] == "11022"


def test_binding_verifies_puzzle_attempts_and_code_expiry(account_client):
    c = account_client
    register(c)
    old = puzzle(c, PHONE)
    current = puzzle(c, PHONE)
    assert post(c, "send-binding-code", old)["code"] == "11005"
    assert post(c, "send-binding-code", {**current, "offsetX": 0})["code"] == "11005"
    assert post(c, "send-binding-code", current)["code"] == "11005"
    body = send(c, PHONE)
    assert post(c, "binding-captcha", PHONE)["code"] == "11004"
    wrong = {**body, "code": "000001" if body["code"] == "000000" else "000000"}
    for i in range(5):
        assert post(c, "bind-contact", wrong)["code"] == ("11006" if i < 4 else "11007")
    assert post(c, "bind-contact", body)["code"] == "11007"
    expire(c, PHONE, ":cooldown")
    another = send(c, PHONE)
    expire(c, PHONE, ":code")
    assert post(c, "bind-contact", another)["code"] == "11007"


def test_failed_resend_preserves_previous_binding_code(account_client):
    c = account_client
    register(c)
    first = send(c)
    expire(c, EMAIL, ":cooldown")
    c.app.state.binding_delivery.send.side_effect = BusinessError(503, "11011", "发送失败")
    assert post(c, "send-binding-code", puzzle(c, EMAIL))["code"] == "11011"
    assert post(c, "bind-contact", first)["code"] == "00000"


def test_binding_and_login_share_provider_budget(account_client):
    c = account_client
    register(c)
    c.app.state.settings.email_daily_limit = 1
    send(c)
    assert post(c, "login-captcha", {"email": "other@example.org"})["code"] == "11010"
    assert post(c, "reset-password-captcha", EMAIL)["code"] == "11010"


NEW_PASSWORD = "A longer walk beyond the river"
CHANGE = {"currentPassword": PASSWORD, "newPassword": NEW_PASSWORD, "confirmPassword": NEW_PASSWORD}


def test_change_password_without_contacts_and_revoke_sessions(account_client):
    c = account_client
    assert post(c, "change-password", CHANGE)["code"] == "11003"
    user = register(c)
    token = c.cookies[SESSION_COOKIE]
    assert post(c, "change-password", {**CHANGE, "confirmPassword": PASSWORD})["code"] == "10001"
    assert (
        post(c, "change-password", {**CHANGE, "currentPassword": "wrong-pass"})["code"] == "11001"
    )
    assert (
        post(
            c, "change-password", {**CHANGE, "newPassword": PASSWORD, "confirmPassword": PASSWORD}
        )["code"]
        == "11017"
    )
    assert post(c, "current")["data"] == user
    assert post(c, "change-password", CHANGE)["code"] == "00000"
    c.app.state.reset_notice.send.assert_not_awaited()
    assert SESSION_COOKIE not in c.cookies
    c.cookies.set(SESSION_COOKIE, token, domain="testserver.local", path="/api/v1")
    assert post(c, "current")["data"] is None
    assert post(c, "login", {"username": "river_12", "password": PASSWORD})["code"] == "11001"
    assert post(c, "login", {"username": "river_12", "password": NEW_PASSWORD})["data"] == user


def reset_code(c, contact):
    challenge = post(c, "reset-password-captcha", contact)["data"]
    result = post(
        c,
        "send-reset-password-code",
        {**contact, "captchaId": challenge["captchaId"], "offsetX": c.app.state.offset},
    )
    return result["code"]


@pytest.mark.parametrize(
    "contact,new,channel",
    [
        (EMAIL, {"email": "replacement@example.org"}, "email"),
        (PHONE, {"phone": "13900139000"}, "phone"),
    ],
)
def test_replace_then_unbind_revokes_codes_and_sessions(account_client, contact, new, channel):
    c = account_client
    user = register(c)
    assert post(c, "bind-contact", send(c, contact))["code"] == "00000"
    assert reset_code(c, contact) == "00000"
    code = c.app.state.reset_delivery.send.await_args.args[2]
    assert (
        post(c, "verify-reset-password-code", {**contact, "code": code})["data"]["stage"]
        == "verified"
    )
    first = c.cookies[SESSION_COOKIE]
    replacement = {**send(c, new), "replace": True}
    assert post(c, "bind-contact", replacement)["code"] == "11021"
    assert (
        post(c, "bind-contact", {**replacement, "currentPassword": "wrong-pass"})["code"] == "11001"
    )
    assert post(c, "bind-contact", {**replacement, "currentPassword": PASSWORD})["code"] == "00000"
    assert c.cookies[SESSION_COOKIE] != first
    assert post(c, "current")["data"]["id"] == user["id"]
    assert post(c, "reset-password-status", contact)["data"]["stage"] != "verified"
    assert (
        post(
            c,
            "reset-password",
            {**contact, "newPassword": NEW_PASSWORD, "confirmPassword": NEW_PASSWORD},
        )["code"]
        == "11016"
    )
    assert post(c, "login", {**contact, "password": PASSWORD})["code"] == "11001"
    assert post(c, "login", {**new, "password": PASSWORD})["data"]["id"] == user["id"]
    assert reset_code(c, new) == "00000"
    pending = c.app.state.reset_delivery.send.await_args.args[2]
    args = {"channel": channel, "currentPassword": PASSWORD}
    assert post(c, "unbind-contact", {**args, "currentPassword": "wrong-pass"})["code"] == "11001"
    assert post(c, "unbind-contact", args)["data"] == user
    assert post(c, "verify-reset-password-code", {**new, "code": pending})["code"] == "11007"
    assert post(c, "login", {**new, "password": PASSWORD})["code"] == "11001"
    assert post(c, "login", {"username": "river_12", "password": PASSWORD})["data"] == user
    c.cookies.clear()
    c.cookies.set(SESSION_COOKIE, first, domain="testserver.local", path="/api/v1")
    assert post(c, "current")["data"] is None


def test_legacy_account_cannot_lose_its_last_login(account_client, verified_contact):
    c = account_client
    user = verified_contact(EMAIL, PASSWORD)
    assert (
        post(c, "unbind-contact", {"channel": "email", "currentPassword": PASSWORD})["code"]
        == "11025"
    )
    assert post(c, "current")["data"] == user


def test_change_password_revokes_both_contacts_and_notifies(account_client):
    c = account_client
    register(c)
    assert post(c, "bind-contact", send(c))["code"] == "00000"
    assert (
        post(c, "bind-contact", {**send(c, PHONE), "currentPassword": PASSWORD})["code"] == "00000"
    )
    assert post(c, "change-password", CHANGE)["code"] == "00000"
    assert c.app.state.reset_notice.send.await_count == 2
    for contact in [EMAIL, PHONE]:
        assert post(c, "login", {**contact, "password": PASSWORD})["code"] == "11001"
        assert post(c, "login", {**contact, "password": NEW_PASSWORD})["code"] == "00000"


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_same_contact_is_rejected_before_delivery(account_client, verified_contact, contact):
    c = account_client
    user = verified_contact(contact, PASSWORD)
    assert post(c, "send-binding-code", puzzle(c, contact))["code"] == "11023"
    c.app.state.binding_delivery.send.assert_not_awaited()
    assert post(c, "current")["data"] == user


def test_committed_unlink_requires_login_if_renewal_fails(account_client):
    c = account_client
    user = register(c)
    assert post(c, "bind-contact", send(c))["code"] == "00000"
    with patch("app.modules.auth.service.start_session", side_effect=RedisError()):
        args = {"channel": "email", "currentPassword": PASSWORD}
        assert post(c, "unbind-contact", args)["code"] == "11024"
    assert post(c, "current")["data"] is None
    assert post(c, "login", {"username": "river_12", "password": PASSWORD})["data"] == user
