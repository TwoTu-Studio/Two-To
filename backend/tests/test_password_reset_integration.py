"""Real PostgreSQL, Redis, API and browser cookies. Only delivery is mocked."""

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

import pytest
from sqlalchemy import update

from app.common.errors import BusinessError
from app.modules.auth import password_reset, registration, repository, service
from app.modules.auth.dependencies import SESSION_COOKIE
from app.modules.auth.models import UserAccount
from app.modules.auth.router import LOGIN_COOKIES, RESET_COOKIE
from app.modules.auth.schemas import Contact

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Set TWO_TO_RUN_INTEGRATION=1 to run with local .env.test",
)
AUTH = "/api/v1/auth/"
EMAIL = {"email": "Iris.Reset@example.org"}
PHONE = {"phone": "+86 138-0013-8000"}
ORIGINAL = "Autumn evenings at home"
NEW = "An afternoon in the garden"
SEND = "send-reset-password-code"
VERIFY = "verify-reset-password-code"
RESET = "reset-password"


def post(client, operation, body):
    response = client.post(AUTH + operation, json=body)
    payload = response.json()
    assert response.headers["x-log-id"] == payload["logId"]
    assert response.headers["cache-control"] == "no-store"
    assert (payload["code"] == "00000") == (response.status_code == 200)
    return payload


def create_user(client, verify, contact=EMAIL):
    return verify(contact, ORIGINAL)


def puzzle(client, contact=EMAIL, operation="reset-password-captcha"):
    response = client.post(AUTH + operation, json=contact)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert "offsetX" not in data
    cookie = response.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=strict" in cookie
    return {**contact, "captchaId": data["captchaId"], "offsetX": client.app.state.offset}


def send(client, contact=EMAIL):
    payload = post(client, SEND, puzzle(client, contact))
    assert payload["data"]["expiresIn"] == 300
    assert 0 < payload["data"]["resendAfter"] <= 60
    channel, address, code = client.app.state.reset_delivery.send.await_args.args
    assert (channel, address) == (Contact(**contact).channel, Contact(**contact).address)
    assert re.fullmatch("[0-9]{6}", code)
    return {**contact, "code": code}


def verify_reset(client, contact=EMAIL):
    result = post(client, VERIFY, send(client, contact))
    assert result["data"] == {"stage": "verified", "expiresIn": 600, "resendAfter": 0}


def state(client, contact=EMAIL):
    return post(client, "reset-password-status", contact)["data"]


def change(contact=EMAIL, password=NEW):
    return {**contact, "newPassword": password, "confirmPassword": password}


def reset_flow(client, contact=EMAIL):
    return registration.VerificationFlow(
        client.app.state.redis,
        client.app.state.settings,
        Contact(**contact),
        "unused",
        client.cookies.get(RESET_COOKIE),
        purpose="reset",
    )


def restore(client, name, token):
    client.cookies.clear()
    path = "/api/v1" if name == SESSION_COOKIE else "/api/v1/auth"
    client.cookies.set(name, token, domain="testserver.local", path=path)


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_reset_revokes_all_sessions_and_old_codes_without_signing_in(
    account_client, verified_contact, contact
):
    client = account_client
    account = create_user(client, verified_contact, contact)
    assert set(account) == {"id", "email", "phone", "username", "emailVerified", "phoneVerified"}
    assert account["username"] is None
    first = client.cookies[SESSION_COOKIE]
    # The previous server stored the public account object without a version field.
    client.portal.call(client.app.state.redis.set, service._key(first), json.dumps(account), 600)
    assert post(client, "current", {})["data"] == account
    client.cookies.clear()
    credentials = {**contact, "password": ORIGINAL}
    assert post(client, "login", credentials)["data"] == account
    second = client.cookies[SESSION_COOKIE]
    assert first != second
    post(client, "send-login-code", puzzle(client, contact, "login-captcha"))
    login_cookie = client.cookies[LOGIN_COOKIES["login"]]
    old_code = client.app.state.login_delivery.send.await_args.args[2]
    for _ in range(3):
        assert post(client, "login", {**contact, "password": NEW})["code"] == "11001"
    assert post(client, "login", credentials)["code"] == "11013"
    assert state(client, contact)["stage"] == "start"
    body = send(client, contact)
    progress = state(client, contact)
    assert progress["stage"] == "sent" and progress["resendAfter"] > 0
    assert post(client, VERIFY, body)["data"]["stage"] == "verified"
    assert post(client, VERIFY, body)["code"] == "11007"
    assert post(client, "current", {})["data"] == account
    assert post(client, RESET, change(contact, ORIGINAL))["code"] == "11017"
    assert state(client, contact)["stage"] == "verified"
    assert post(client, "current", {})["data"] == account
    client.app.state.reset_notice.send.assert_not_awaited()

    response = post(client, RESET, change(contact))
    assert response["data"]["stage"] == "completed"
    assert SESSION_COOKIE not in client.cookies
    assert state(client, contact)["stage"] == "completed"
    assert post(client, "current", {})["data"] is None
    assert post(client, RESET, change(contact))["code"] == "11016"
    notice = client.app.state.reset_notice.send
    notice.assert_awaited_once()
    channel, address, timestamp = notice.await_args.args
    assert (channel, address) == (Contact(**contact).channel, Contact(**contact).address)
    assert re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2}", timestamp)

    for cookie in (first, second):
        restore(client, SESSION_COOKIE, cookie)
        assert post(client, "current", {})["data"] is None
        assert client.post("/api/v1/pet/detail").status_code == 401
    restore(client, LOGIN_COOKIES["login"], login_cookie)
    assert post(client, "login-code-status", contact)["data"]["expiresIn"] == 0
    assert post(client, "login-by-code", {**contact, "code": old_code})["code"] == "11007"
    assert post(client, "login", credentials)["code"] == "11001"
    assert post(client, "login", {**contact, "password": NEW})["data"] == account
    assert post(client, "current", {})["data"] == account


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_missing_account_only_disclosed_after_one_valid_puzzle(account_client, contact):
    client = account_client
    with patch.object(password_reset, "recipient", wraps=password_reset.recipient) as lookup:
        request = puzzle(client, contact)
        with patch.object(service, "verified_account") as before_send:
            assert post(client, VERIFY, {**contact, "code": "123456"})["code"] == "11007"
            assert state(client, contact)["stage"] == "start"
            before_send.assert_not_awaited()
        assert post(client, SEND, {**request, "offsetX": 0})["code"] == "11005"
        assert post(client, SEND, request)["code"] == "11005"
        lookup.assert_not_awaited()
        result = post(client, SEND, puzzle(client, contact))
        assert result["code"] == "11014" and "尚未绑定" in result["message"]
        lookup.assert_awaited_once()
    assert state(client, contact) == {"stage": "start", "expiresIn": 0, "resendAfter": 0}
    assert post(client, RESET, change(contact))["code"] == "11016"
    client.app.state.reset_delivery.send.assert_not_awaited()
    client.app.state.reset_notice.send.assert_not_awaited()


def test_unverified_account_and_revoked_contact_cannot_reset(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact)
    verify_reset(client)
    flow = reset_flow(client)
    client.portal.call(
        client.app.state.test_connection.execute,
        update(UserAccount).where(UserAccount.id == account["id"]).values(email_verified_at=None),
    )
    assert post(client, RESET, change())["code"] == "11016"
    assert state(client)["stage"] == "start"
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    assert post(client, SEND, puzzle(client))["code"] == "11015"
    client.app.state.reset_delivery.send.assert_awaited_once()
    client.app.state.reset_notice.send.assert_not_awaited()
    assert post(client, "current", {})["data"] == {**account, "emailVerified": False}


def test_codes_and_grants_require_the_correct_cookie_contact_and_purpose(
    account_client, verified_contact
):
    client = account_client
    create_user(client, verified_contact)
    client.cookies.clear()
    assert post(client, RESET, change())["code"] == "11016"
    body = send(client)
    assert post(client, "login-by-code", body)["code"] == "11007"
    assert post(client, "bind-contact", body)["code"] == "11003"
    assert post(client, VERIFY, {**PHONE, "code": body["code"]})["code"] == "11007"
    token = client.cookies[RESET_COOKIE]
    client.cookies.clear()
    assert post(client, VERIFY, body)["code"] == "11007"
    restore(client, RESET_COOKIE, token)
    assert post(client, VERIFY, body)["data"]["stage"] == "verified"
    assert post(client, "current", {})["data"] is None
    assert post(client, RESET, change(PHONE))["code"] == "11016"
    client.cookies.clear()
    assert state(client)["stage"] == "start"
    assert post(client, RESET, change())["code"] == "11016"
    restore(client, RESET_COOKIE, token)
    assert post(client, RESET, {**change(), "confirmPassword": ORIGINAL})["code"] == "10001"
    for bad in ("short", "abc" * 6, "W" * 129):
        assert post(client, RESET, change(password=bad))["code"] == "10001"
    assert state(client)["stage"] == "verified"
    flow = reset_flow(client)
    client.portal.call(flow.redis.delete, flow.key + ":verified")
    assert post(client, RESET, change())["code"] == "11016"
    assert post(client, "login", {**EMAIL, "password": ORIGINAL})["code"] == "00000"


def test_resend_expiry_and_failed_delivery(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact)
    first = send(client)
    flow = reset_flow(client)
    cooldown = flow.recipient + ":cooldown"
    assert post(client, "reset-password-captcha", EMAIL)["code"] == "11004"
    client.portal.call(flow.redis.delete, cooldown)
    provider = client.app.state.reset_delivery.send
    provider.side_effect = BusinessError(503, "11011", "发送失败")
    assert post(client, SEND, puzzle(client))["code"] == "11011"
    assert state(client)["stage"] == "sent"
    provider.side_effect = None
    client.portal.call(flow.redis.delete, cooldown)
    newer = send(client)
    assert first["code"] != newer["code"]
    for attempt in range(5):
        assert post(client, VERIFY, first)["code"] == ("11006" if attempt < 4 else "11007")
    assert post(client, VERIFY, newer)["code"] == "11007"
    client.portal.call(flow.redis.delete, cooldown)
    expired = send(client)
    client.portal.call(flow.redis.delete, flow.recipient + ":code")
    assert post(client, VERIFY, expired)["code"] == "11007"


def test_transaction_retry_and_notification_failure(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact)
    verify_reset(client)
    write = repository.replace_password

    async def abort_after_write(*args):
        assert await write(*args)
        raise RuntimeError("abort")

    with patch.object(repository, "replace_password", abort_after_write):
        with pytest.raises(RuntimeError, match="abort"):
            client.post(AUTH + RESET, json=change())
    assert state(client)["stage"] == "verified"
    assert post(client, "current", {})["data"]
    client.app.state.reset_notice.send.assert_not_awaited()
    client.app.state.reset_notice.send.side_effect = RuntimeError("provider unavailable")
    assert post(client, RESET, change())["code"] == "00000"
    assert state(client)["stage"] == "completed"
    assert post(client, "login", {**EMAIL, "password": NEW})["code"] == "00000"


def test_other_browser_grants_and_codes_expire_on_success(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact)
    client.cookies.clear()
    verify_reset(client)
    first = client.cookies[RESET_COOKIE]
    flow = reset_flow(client)
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    client.cookies.clear()
    verify_reset(client)
    second = client.cookies[RESET_COOKIE]
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    client.cookies.clear()
    pending = send(client)
    third = client.cookies[RESET_COOKIE]
    restore(client, RESET_COOKIE, first)
    assert post(client, RESET, change())["code"] == "00000"
    restore(client, RESET_COOKIE, second)
    assert state(client)["stage"] == "start"
    assert post(client, RESET, change())["code"] == "11016"
    restore(client, RESET_COOKIE, third)
    assert state(client)["stage"] == "start"
    assert post(client, VERIFY, pending)["code"] == "11007"
    client.app.state.reset_notice.send.assert_awaited_once()


def test_new_session_and_later_reset_are_isolated_from_other_accounts(
    account_client, verified_contact
):
    client = account_client
    subject = create_user(client, verified_contact)
    client.cookies.clear()
    other = create_user(client, verified_contact, PHONE)
    other_token = client.cookies[SESSION_COOKIE]
    verify_reset(client)
    assert post(client, RESET, change())["code"] == "00000"
    assert post(client, "current", {})["data"] == other

    # A new login code binds to the new credential version and can create a new session.
    client.cookies.clear()
    post(client, "send-login-code", puzzle(client, EMAIL, "login-captcha"))
    code = client.app.state.login_delivery.send.await_args.args[2]
    assert post(client, "login-by-code", {**EMAIL, "code": code})["data"] == subject
    token = client.cookies[SESSION_COOKIE]
    assert post(client, "current", {})["data"] == subject

    flow = reset_flow(client)
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    verify_reset(client)
    assert post(client, RESET, change(password="Under the summer sunshine"))["code"] == "00000"
    restore(client, SESSION_COOKIE, token)
    assert post(client, "current", {})["data"] is None
    restore(client, SESSION_COOKIE, other_token)
    assert post(client, "current", {})["data"] == other
    assert client.app.state.reset_notice.send.await_count == 2


def test_grant_must_still_be_valid_after_hashing(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact)
    verify_reset(client)
    flow = reset_flow(client)
    hash_new = service.replacement_hash

    async def expire_during_hash(*args):
        digest = await hash_new(*args)
        await flow.redis.delete(flow.key + ":verified")
        return digest

    with patch.object(service, "replacement_hash", expire_during_hash):
        assert post(client, RESET, change())["code"] == "11016"
    assert post(client, "current", {})["data"] == account
    assert post(client, "login", {**EMAIL, "password": ORIGINAL})["data"] == account
    client.app.state.reset_notice.send.assert_not_awaited()


def test_reset_and_login_share_contact_and_provider_limits(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact)
    settings = client.app.state.settings
    challenge = puzzle(client, EMAIL, "login-captcha")
    assert post(client, "send-login-code", challenge)["code"] == "00000"
    settings.registration_contact_hourly_limit = 1
    assert post(client, "reset-password-captcha", EMAIL)["code"] == "11004"
    settings.registration_contact_hourly_limit = 5
    settings.email_daily_limit = 1
    assert post(client, "reset-password-captcha", EMAIL)["code"] == "11010"
    client.app.state.reset_delivery.send.assert_not_awaited()


def test_only_one_concurrent_change_per_grant(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact)
    client.cookies.clear()
    verify_reset(client)
    passwords = [NEW, "During the winter holidays"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda pw: post(client, RESET, change(password=pw)), passwords))
    codes = [item["code"] for item in results]
    assert codes.count("00000") == 1
    assert set(codes) <= {"00000", "11016", "11018"}
    assert state(client)["stage"] == "completed"
    assert (
        post(client, "login", {**EMAIL, "password": passwords[codes.index("00000")]})["code"]
        == "00000"
    )
    client.app.state.reset_notice.send.assert_awaited_once()
