"""Login contracts exercised against the local test database and isolated Redis keys."""

import asyncio
import os
from unittest.mock import patch

import pytest
from sqlalchemy import select, update

from app.modules.auth import registration, service
from app.modules.auth.dependencies import SESSION_COOKIE
from app.modules.auth.models import UserAccount
from app.modules.auth.router import LOGIN_COOKIES
from app.modules.auth.schemas import Contact, SessionAccount, VerifyCode

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Set TWO_TO_RUN_INTEGRATION=1 to run with local .env.test",
)

AUTH = "/api/v1/auth/"
EMAIL = {"email": "Login.Test@example.org"}
PHONE = {"phone": "+86 138-0013-8000"}
PASSWORD = "An afternoon with two cats"


def create_user(client, verify, contact):
    account = verify(contact, PASSWORD)
    client.post(AUTH + "logout")
    return account


def puzzle(client, contact, purpose="code"):
    result = client.post(AUTH + "login-captcha", json={**contact, "purpose": purpose})
    assert result.status_code == 200, result.text
    data = result.json()["data"]
    assert "offsetX" not in data and "HttpOnly" in result.headers["set-cookie"]
    return {"captchaId": data["captchaId"], "offsetX": client.app.state.offset}


def send(client, contact):
    payload = {**contact, **puzzle(client, contact)}
    response = client.post(AUTH + "send-login-code", json=payload)
    assert response.status_code == 200, response.text
    assert set(response.json()["data"]) == {"expiresIn", "resendAfter"}
    channel, address, code = client.app.state.login_delivery.send.await_args.args
    assert channel == Contact(**contact).channel and address == Contact(**contact).address
    assert len(code) == 6 and code.isdigit()
    return {**contact, "code": code}


def status(client, contact):
    return client.post(AUTH + "login-code-status", json=contact).json()["data"]


def login_flow(client, contact):
    return registration.VerificationFlow(
        client.app.state.redis,
        client.app.state.settings,
        Contact(**contact),
        "test",
        client.cookies.get(LOGIN_COOKIES["login"]),
        purpose="login",
    )


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_login_by_code_and_password_share_the_account(account_client, verified_contact, contact):
    client = account_client
    account = create_user(client, verified_contact, contact)
    body = send(client, contact)
    normalized = (
        {"phone": "13800138000"} if "phone" in contact else {"email": "login.test@example.org"}
    )
    assert status(client, normalized)["expiresIn"] > 0
    assert status(client, normalized)["resendAfter"] > 0
    assert client.post(AUTH + "login-captcha", json=normalized).status_code == 429
    assert client.post(AUTH + "verify-reset-password-code", json=body).status_code == 400
    response = client.post(AUTH + "login-by-code", json={**normalized, "code": body["code"]})
    assert response.json()["data"] == account
    assert "Max-Age=604800" in response.headers["set-cookie"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=strict" in response.headers["set-cookie"]
    assert client.post(AUTH + "current").json()["data"] == account
    assert client.post(AUTH + "login-by-code", json=body).json()["code"] == "11007"
    assert (
        client.post(AUTH + "reset-password-status", json=normalized).json()["data"]["stage"]
        == "start"
    )
    client.post(AUTH + "logout")
    assert client.post(AUTH + "current").json()["data"] is None
    password = client.post(AUTH + "login", json={**normalized, "password": PASSWORD})
    assert password.json()["data"] == account


def test_wrong_purpose_cookie_and_contact_cannot_authorize(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact, EMAIL)
    password_puzzle = puzzle(client, EMAIL, "password")
    body = {**EMAIL, **puzzle(client, EMAIL)}
    route = AUTH + "send-login-code"
    with patch.object(service, "verified_account") as lookup:
        assert client.post(route, json={**EMAIL, **password_puzzle}).json()["code"] == "11005"
        lookup.assert_not_awaited()
    assert client.post(route, json={**body, "email": "other@example.org"}).status_code == 400
    assert client.post(AUTH + "send-reset-password-code", json=body).status_code == 400
    assert client.post(route, json={**body, "offsetX": 0}).json()["code"] == "11005"
    assert client.post(route, json=body).status_code == 400
    client.app.state.login_delivery.send.assert_not_awaited()
    otp = send(client, EMAIL)
    assert (
        client.post(AUTH + "login-by-code", json={**otp, "email": "x@example.org"}).status_code
        == 400
    )
    client.cookies.clear()
    assert status(client, EMAIL) == {"expiresIn": 0, "resendAfter": 0}
    assert client.post(AUTH + "login-by-code", json=otp).json()["code"] == "11007"
    assert client.post(AUTH + "current").json()["data"] is None


def test_unknown_or_unverified_cannot_receive_a_login_code(account_client, verified_contact):
    client = account_client
    user = create_user(client, verified_contact, EMAIL)
    conn = client.app.state.test_connection
    client.portal.call(
        conn.execute,
        update(UserAccount).where(UserAccount.id == user["id"]).values(email_verified_at=None),
    )
    for contact in (EMAIL, PHONE):
        body = {**contact, **puzzle(client, contact)}
        result = client.post(AUTH + "send-login-code", json=body)
        assert result.status_code == 200 and result.json()["data"]["expiresIn"] == 300
        assert status(client, contact)["expiresIn"] > 0
        assert (
            client.post(AUTH + "login-by-code", json={**contact, "code": "000000"}).json()["code"]
            == "11006"
        )
    client.app.state.login_delivery.send.assert_not_awaited()
    assert client.post(AUTH + "current").json()["data"] is None
    assert (
        client.portal.call(
            conn.scalar, select(UserAccount.id).where(UserAccount.phone == "+8613800138000")
        )
        is None
    )
    assert client.post(AUTH + "login", json={**EMAIL, "password": PASSWORD}).json()["data"] == {
        **user,
        "emailVerified": False,
    }


def test_verification_must_still_be_valid_when_redeeming_code(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact, PHONE)
    body = send(client, PHONE)
    client.portal.call(
        client.app.state.test_connection.execute,
        update(UserAccount).where(UserAccount.id == account["id"]).values(phone_verified_at=None),
    )
    assert client.post(AUTH + "login-by-code", json=body).status_code == 400
    assert client.post(AUTH + "current").json()["data"] is None


def test_wrong_codes_resends_and_expiration(account_client, verified_contact):
    client = account_client
    create_user(client, verified_contact, EMAIL)
    body = send(client, EMAIL)
    wrong = {**body, "code": "000001" if body["code"] == "000000" else "000000"}
    for i in range(5):
        result = client.post(AUTH + "login-by-code", json=wrong)
        assert result.json()["code"] == ("11006" if i < 4 else "11007")
    assert client.post(AUTH + "login-by-code", json=body).status_code == 400
    assert status(client, EMAIL)["expiresIn"] == 0
    flow = login_flow(client, EMAIL)
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    expired = send(client, EMAIL)
    client.portal.call(flow.redis.delete, flow.recipient + ":code", flow.recipient + ":cooldown")
    assert client.post(AUTH + "login-by-code", json=expired).json()["code"] == "11007"
    old = send(client, EMAIL)
    client.portal.call(flow.redis.delete, flow.recipient + ":cooldown")
    new = send(client, EMAIL)
    assert old["code"] != new["code"]
    assert client.post(AUTH + "login-by-code", json=old).json()["code"] == "11006"

    assert client.post(AUTH + "login-by-code", json=new).status_code == 200


def test_one_use_even_for_concurrent_requests(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact, EMAIL)
    new = send(client, EMAIL)
    flow = login_flow(client, EMAIL)

    async def race():
        return await asyncio.gather(
            *(flow.verify(VerifyCode(**new), account=SessionAccount(**account)) for _ in range(2)),
            return_exceptions=True,
        )

    results = client.portal.call(race)
    assert results.count(None) == 1
    assert [e.code for e in results if e] == ["11007"]
    assert not client.portal.call(flow.redis.exists, flow.key + ":verified")


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_password_puzzle_after_three_failures(account_client, verified_contact, contact):
    client = account_client
    account = create_user(client, verified_contact, contact)
    credentials = {**contact, "password": PASSWORD}
    for _ in range(3):
        assert (
            client.post(AUTH + "login", json={**contact, "password": "wrong-password"}).json()[
                "code"
            ]
            == "11001"
        )
    assert client.post(AUTH + "login", json=credentials).json()["code"] == "11013"
    client.cookies.clear()
    assert client.post(AUTH + "login", json=credentials).json()["code"] == "11013"
    answer = puzzle(client, contact, "password")
    assert (
        client.post(
            AUTH + "login", json={**credentials, "captcha": {**answer, "offsetX": 0}}
        ).json()["code"]
        == "11005"
    )
    assert (
        client.post(AUTH + "login", json={**credentials, "captcha": answer}).json()["code"]
        == "11005"
    )
    response = client.post(
        AUTH + "login", json={**credentials, "captcha": puzzle(client, contact, "password")}
    )
    assert response.json()["data"] == account
    client.app.state.login_delivery.require_channel.assert_not_called()
    client.post(AUTH + "logout")
    assert client.post(AUTH + "login", json=credentials).json()["data"] == account


def test_code_login_resets_failures_and_keeps_other_sessions(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact, EMAIL)
    credentials = {**EMAIL, "password": PASSWORD}
    assert client.post(AUTH + "login", json=credentials).status_code == 200
    first_session = client.cookies[SESSION_COOKIE]
    client.cookies.clear()
    for _ in range(3):
        assert (
            client.post(AUTH + "login", json={**EMAIL, "password": "wrong-password"}).status_code
            == 401
        )
    assert client.post(AUTH + "login", json=credentials).json()["code"] == "11013"
    assert client.post(AUTH + "login-by-code", json=send(client, EMAIL)).json()["data"] == account
    assert client.cookies[SESSION_COOKIE] != first_session
    client.post(AUTH + "logout")
    assert client.post(AUTH + "login", json=credentials).json()["data"] == account
    client.post(AUTH + "logout")
    client.cookies.set(SESSION_COOKIE, first_session, path="/api/v1")
    assert client.post(AUTH + "current").json()["data"] == account


def test_network_change_requires_a_password_challenge(account_client, verified_contact):
    client = account_client
    account = create_user(client, verified_contact, EMAIL)
    credentials = {**EMAIL, "password": PASSWORD}
    with patch.object(service, "_network", return_value="previous"):
        assert client.post(AUTH + "login", json=credentials).status_code == 200
    client.post(AUTH + "logout")
    with patch.object(service, "_network", return_value="new"):
        assert client.post(AUTH + "login", json=credentials).json()["code"] == "11013"
        proof = puzzle(client, EMAIL, "password")
        result = client.post(AUTH + "login", json={**credentials, "captcha": proof})
        assert result.json()["data"] == account


def test_add_username_and_login_without_changing_legacy_contact(account_client, verified_contact):
    client = account_client
    original = verified_contact(EMAIL, PASSWORD)
    body = {"username": "Alice_01", "password": PASSWORD}
    url = AUTH + "set-username"
    assert client.post(url, json={**body, "password": "wrong-password"}).json()["code"] == "11001"
    expected = {**original, "username": "alice_01"}
    assert client.post(url, json=body).json()["data"] == expected
    assert client.post(AUTH + "current").json()["data"] == expected
    assert client.post(url, json={**body, "username": "other"}).json()["code"] == "11020"
    client.post(AUTH + "logout")
    assert client.post(url, json=body).status_code == 401
    assert client.post(AUTH + "login", json=body).json()["data"] == expected
    assert (
        client.post(AUTH + "login", json={**EMAIL, "password": PASSWORD}).json()["data"] == expected
    )
    verified_contact(PHONE, PASSWORD)
    assert client.post(url, json=body).json()["code"] == "11019"


def test_username_without_contact_and_password_challenge(account_client):
    client = account_client
    name = {"username": "New_user"}
    captcha = client.post(AUTH + "registration-captcha", json=name).json()["data"]
    body = {**name, "password": PASSWORD}
    account = client.post(
        AUTH + "register",
        json={
            **body,
            "agreementVersion": "test-v1",
            "captcha": {"captchaId": captcha["captchaId"], "offsetX": client.app.state.offset},
        },
    ).json()["data"]
    client.post(AUTH + "logout")
    assert client.post(AUTH + "login", json={**body, **PHONE}).status_code == 422
    assert client.post(AUTH + "login-captcha", json=name).status_code == 422
    for _ in range(3):
        assert (
            client.post(AUTH + "login", json={**name, "password": "bad login"}).status_code == 401
        )
    body["username"] = "NEW_USER"
    assert client.post(AUTH + "login", json=body).json()["code"] == "11013"
    challenge = puzzle(client, name, "password")
    assert (
        client.post(AUTH + "login", json={**body, "captcha": challenge}).json()["data"] == account
    )
    assert client.post(AUTH + "login", json=body).json()["data"] == account
    client.app.state.login_delivery.send.assert_not_awaited()
