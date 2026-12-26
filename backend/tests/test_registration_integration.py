import os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from redis.exceptions import RedisError
from sqlalchemy import select

from app.common.errors import BusinessError
from app.modules.auth import registration, repository, service
from app.modules.auth.models import UserAccount
from app.modules.auth.router import SIGNUP_COOKIE
from app.modules.auth.schemas import Contact, Credentials

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Set TWO_TO_RUN_INTEGRATION=1 to run with local .env.test",
)

AUTH = "/api/v1/auth/"
EMAIL = {"email": "Pear@example.org"}
PHONE = {"phone": "+86 138-0013-8000"}
PASSWORD = "Chocolate and warm pear 2026"
CONSENT = {"agreementVersion": "test-v1"}
SUBMIT = {**CONSENT, "password": PASSWORD}


def puzzle(client, contact=EMAIL):
    response = client.post(AUTH + "registration-captcha", json=contact)
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert data["background"].startswith("data:image/png;base64,")
    assert "offsetX" not in data and "answer" not in data
    return {**contact, "captchaId": data["captchaId"], "offsetX": client.app.state.offset}


def send(client, contact=EMAIL):
    body = puzzle(client, contact)
    response = client.post(AUTH + "send-registration-code", json=body)
    assert response.status_code == 200, response.text
    result = response.json()["data"]
    assert result["expiresIn"] == 300 and 0 < result["resendAfter"] <= 60
    channel, address, code = client.app.state.registration_delivery.send.await_args.args
    normalized = Contact(**contact)
    assert (channel, address) == (normalized.channel, normalized.address)
    assert len(code) == 6 and "code" not in result
    return {**contact, "code": code}


def state(client, contact=EMAIL):
    return client.post(AUTH + "registration-status", json=contact).json()["data"]


def expire(client, suffix, contact=EMAIL):
    flow = registration.RegistrationFlow(
        client.app.state.redis,
        client.app.state.settings,
        Contact(**contact),
        "test",
        client.cookies.get(SIGNUP_COOKIE),
    )
    client.portal.call(client.app.state.redis.delete, flow.recipient + suffix)


@pytest.mark.parametrize("contact", [EMAIL, PHONE])
def test_register_and_login(account_client, contact):
    client = account_client
    assert state(client, contact)["stage"] == "start"
    delivery = send(client, contact)
    assert state(client, contact)["stage"] == "sent"
    response = client.post(AUTH + "verify-registration-code", json=delivery)
    assert response.json()["data"]["stage"] == "verified"
    assert response.json()["data"]["agreementVersion"] == "test-v1"
    assert client.post(AUTH + "verify-registration-code", json=delivery).status_code == 400
    assert state(client, contact)["stage"] == "verified"

    credentials = {**contact, "password": PASSWORD}
    response = client.post(AUTH + "register", json={**credentials, **CONSENT})
    assert response.status_code == 200, response.text
    assert response.headers["x-log-id"] == response.json()["logId"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=strict" in response.headers["set-cookie"]
    assert PASSWORD not in response.text
    viewer = response.json()["data"]
    if "email" in contact:
        assert viewer["email"] == "pear@example.org" and viewer["phone"] is None
    else:
        assert viewer["phone"] == "+86138****8000" and viewer["email"] is None
        credentials["phone"] = "13800138000"
    assert client.post(AUTH + "current").json()["data"] == viewer
    assert state(client, contact)["stage"] == "registered"
    assert client.post(AUTH + "logout").json()["code"] == "00000"
    assert client.post(AUTH + "current").json()["data"] is None
    replay = client.post(AUTH + "register", json={**credentials, **CONSENT})
    assert replay.json()["code"] == "11008"
    denied = client.post(AUTH + "login", json={**credentials, "password": "not-valid"})
    assert denied.status_code == 401 and denied.json()["code"] == "11001"
    assert client.post(AUTH + "login", json=credentials).json()["data"] == viewer

    async def inspect_account():
        result = await client.app.state.test_connection.execute(
            select(UserAccount).filter_by(id=viewer["id"])
        )
        account = result.one()
        assert account.password_hash.startswith("$argon2")
        assert account.agreement_version == "test-v1" and account.agreed_at
        assert bool(account.email_verified_at) is ("email" in contact)
        assert bool(account.phone_verified_at) is ("phone" in contact)
        assert account.phone == Contact(**contact).phone

    client.portal.call(inspect_account)


def test_no_bypass_and_binding(account_client, verified_contact):
    client = account_client
    assert client.post(AUTH + "register", json={**EMAIL, **SUBMIT}).json()["code"] == "11008"
    verified_contact(EMAIL)
    for wrong in [PHONE, {"email": "other@example.org"}]:
        assert client.post(AUTH + "register", json={**wrong, **SUBMIT}).json()["code"] == "11008"
    invalid = client.post(AUTH + "register", json={**EMAIL, **SUBMIT, "agreementVersion": "old"})
    assert invalid.json()["code"] == "11009"
    assert client.post(AUTH + "register", json={**EMAIL, **CONSENT}).status_code == 422
    assert (
        client.post(AUTH + "register", json={**EMAIL, **SUBMIT, "password": "short"}).status_code
        == 422
    )
    assert client.post(AUTH + "register", json={**EMAIL, **SUBMIT}).status_code == 200
    expire(client, ":cooldown")
    request = send(client)
    assert state(client)["stage"] == "sent"
    result = client.post(AUTH + "verify-registration-code", json=request)
    assert result.json()["data"]["stage"] == "login"
    duplicate = client.post(AUTH + "register", json={**EMAIL, **SUBMIT, "password": uuid4().hex})
    assert duplicate.status_code == 409 and duplicate.json()["code"] == "11002"
    assert client.post(AUTH + "login", json={**EMAIL, "password": PASSWORD}).status_code == 200


def test_puzzle_single_use_and_contact_lock(account_client):
    client = account_client
    route = AUTH + "send-registration-code"
    stale = puzzle(client)
    body = puzzle(client)
    assert client.post(route, json=stale).status_code == 400
    assert client.post(route, json={**body, "offsetX": 0}).json()["code"] == "11005"
    assert client.post(route, json=body).status_code == 400
    body = puzzle(client)
    assert client.post(route, json={**body, "email": "wrong@example.org"}).status_code == 400
    client.app.state.registration_delivery.send.assert_not_awaited()
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: client.post(route, json=body).status_code, range(2)))
    assert sorted(responses) == [200, 400]
    client.app.state.registration_delivery.send.assert_awaited_once()
    assert client.post(AUTH + "registration-captcha", json=EMAIL).status_code == 429
    assert (
        client.post(AUTH + "registration-captcha", json={"email": "pear@example.org"}).status_code
        == 429
    )


def test_sms_budget_and_canonical_address(account_client):
    client = account_client
    client.app.state.settings.sms_daily_limit = 1
    send(client, PHONE)
    assert state(client, {"phone": "13800138000"})["stage"] == "sent"
    assert (
        client.post(AUTH + "registration-captcha", json={"phone": "13900139000"}).status_code == 503
    )
    send(client)
    assert client.app.state.registration_delivery.send.await_count == 2


def test_wrong_expired_or_stolen_code(account_client):
    client = account_client
    request = send(client)
    cookie = client.cookies.get(SIGNUP_COOKIE)
    client.cookies.clear()
    url = AUTH + "verify-registration-code"
    assert client.post(url, json=request).status_code == 400
    client.cookies.set(SIGNUP_COOKIE, cookie, domain="testserver.local", path="/api/v1/auth")
    wrong = {**request, "code": "000001" if request["code"] == "000000" else "000000"}
    for i in range(5):
        response = client.post(url, json=wrong)
        assert response.json()["code"] == ("11006" if i < 4 else "11007")
    assert client.post(url, json=request).status_code == 400
    expire(client, ":cooldown")
    again = send(client)
    expire(client, ":code")
    assert client.post(url, json=again).status_code == 400
    assert state(client)["stage"] == "start"


def test_late_provider_reply_cannot_overwrite_newer_send(account_client):
    client = account_client
    provider = client.app.state.registration_delivery
    old = puzzle(client)

    async def late_reply(*args):
        # Simulate expiry before the provider acknowledges the request.
        flow = registration.RegistrationFlow(
            client.app.state.redis,
            client.app.state.settings,
            Contact(**EMAIL),
            "test",
            client.cookies.get(SIGNUP_COOKIE),
        )
        await flow.redis.set(flow.recipient + ":cooldown", "newer-reservation", ex=60)

    provider.send.side_effect = late_reply
    response = client.post(AUTH + "send-registration-code", json=old)
    assert response.json()["code"] == "11011"
    assert state(client)["stage"] == "start"


def test_provider_failure_keeps_old_code(account_client):
    client = account_client
    first = send(client)
    expire(client, ":cooldown")
    client.app.state.registration_delivery.send.side_effect = BusinessError(
        503, "11011", "发送失败"
    )
    res = client.post(AUTH + "send-registration-code", json=puzzle(client))
    assert res.status_code == 503
    assert client.post(AUTH + "verify-registration-code", json=first).status_code == 200


def test_resend_replaces_only_after_acceptance(account_client):
    client = account_client
    first = send(client)
    expire(client, ":cooldown")
    second = send(client)
    assert first["code"] != second["code"]
    assert client.post(AUTH + "verify-registration-code", json=first).status_code == 400
    assert client.post(AUTH + "verify-registration-code", json=second).status_code == 200
    puzzle(client, PHONE)
    assert client.post(AUTH + "register", json={**EMAIL, **SUBMIT}).status_code == 400


def test_failed_transaction_and_session_recovery(account_client, monkeypatch, verified_contact):
    client = account_client
    verified_contact(PHONE)
    with monkeypatch.context() as patch:
        patch.setattr(repository, "create_account", AsyncMock(side_effect=RuntimeError("abort")))
        with pytest.raises(RuntimeError, match="abort"):
            client.post(AUTH + "register", json={**PHONE, **SUBMIT})
    assert state(client, PHONE)["stage"] == "verified"
    with monkeypatch.context() as patch:
        patch.setattr(service, "start_session", AsyncMock(side_effect=RedisError()))
        res = client.post(AUTH + "register", json={**PHONE, **SUBMIT})
        assert res.status_code == 503 and res.json()["code"] == "11012"
    assert state(client, PHONE)["stage"] == "registered"
    assert client.post(AUTH + "login", json={**PHONE, "password": PASSWORD}).status_code == 200


def test_one_submission_per_grant(account_client, verified_contact):
    client = account_client
    verified_contact(EMAIL)

    def submit(_):
        return client.post(AUTH + "register", json={**EMAIL, **SUBMIT}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(submit, range(2))) == [200, 400]
    assert state(client)["stage"] == "registered"


def test_old_account_requires_original_password(account_client):
    client = account_client
    credentials = {"email": "pear@example.org", "password": "old-pass"}
    conn = client.app.state.test_connection

    async def seed():
        return await conn.scalar(
            UserAccount.__table__.insert()
            .values(
                email=credentials["email"],
                password_hash=await service.hash_password(Credentials(**credentials)),
            )
            .returning(UserAccount.id)
        )

    account_id = client.portal.call(seed)
    query = select(UserAccount.email_verified_at).where(UserAccount.id == account_id)
    assert client.post(AUTH + "login", json=credentials).json()["data"]["id"] == account_id
    client.post(AUTH + "logout")
    assert client.portal.call(conn.scalar, query) is None
    request = send(client)
    result = client.post(AUTH + "verify-registration-code", json=request)
    assert result.json()["data"]["stage"] == "login"
    assert client.post(AUTH + "current").json()["data"] is None
    assert client.post(AUTH + "login", json={**EMAIL, "password": PASSWORD}).status_code == 401
    assert client.portal.call(conn.scalar, query) is None
    assert client.post(AUTH + "login", json=credentials).json()["data"]["id"] == account_id
    assert client.portal.call(conn.scalar, query) is not None
    assert client.cookies.get(SIGNUP_COOKIE) is None


def test_quota_before_provider_and_expiring_grant(account_client, verified_contact):
    client = account_client
    client.app.state.settings.registration_ip_hourly_limit = 1
    verified_contact(EMAIL)
    response = client.post(AUTH + "registration-captcha", json=PHONE)
    assert response.status_code == 429
    client.app.state.registration_delivery.send.assert_awaited_once()
    redis = client.app.state.redis
    flow = registration.RegistrationFlow(
        redis,
        client.app.state.settings,
        Contact(**EMAIL),
        "test",
        client.cookies.get(SIGNUP_COOKIE),
    )
    client.portal.call(redis.delete, flow.key + ":verified")
    assert client.post(AUTH + "register", json={**EMAIL, **SUBMIT}).json()["code"] == "11008"


def test_logs_and_cookie_security(account_client):
    client = account_client
    with patch("app.core.http.logger.handle") as log:
        sent = send(client, PHONE)
        client.post(AUTH + "verify-registration-code", json=sent)
        response = client.post(AUTH + "register", json={**PHONE, **SUBMIT})
        assert response.status_code == 200
        cookie = client.cookies.get(SIGNUP_COOKIE)
        for (record,), _ in log.call_args_list:
            assert record.log_id
            for private in (sent["code"], PASSWORD, "13800138000", cookie):
                assert private not in record.getMessage()
        assert any(call.args[0].log_id == response.json()["logId"] for call in log.call_args_list)
