import os
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, patch

import pytest
from redis.exceptions import RedisError
from sqlalchemy import select

from app.modules.auth import repository, service
from app.modules.auth.models import UserAccount
from app.modules.auth.router import SIGNUP_COOKIE

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Requires local test services",
)
AUTH = "/api/v1/auth/"
PASSWORD = "Chocolate and warm pear 2026"


def signup(client, username="Pear_123"):
    response = client.post(AUTH + "registration-captcha", json={"username": username})
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    assert "offsetX" not in data and response.headers["cache-control"] == "no-store"
    return {
        "username": username,
        "password": PASSWORD,
        "agreementVersion": "test-v1",
        "captcha": {"captchaId": data["captchaId"], "offsetX": client.app.state.offset},
    }


def test_username_registration_without_delivery(account_client):
    client = account_client
    client.app.state.settings.sms_daily_limit = client.app.state.settings.email_daily_limit = 0
    assert client.post(AUTH + "registration-settings").json()["data"] == {
        "agreementVersion": "test-v1"
    }
    with patch("app.core.http.logger.handle") as log:
        body = signup(client)
        cookie = client.cookies.get(SIGNUP_COOKIE)
        response = client.post(AUTH + "register", json=body)
        assert response.status_code == 200, response.text
        assert "HttpOnly" in response.headers["set-cookie"]
        assert "SameSite=strict" in response.headers["set-cookie"]
        assert response.json()["logId"] == response.headers["x-log-id"]
        for (record,), _ in log.call_args_list:
            assert record.log_id
            for private in (body["username"], PASSWORD, cookie):
                assert private not in record.getMessage()
    account = response.json()["data"]
    assert account["username"] == "pear_123" and not account["email"] and not account["phone"]
    assert PASSWORD not in response.text and "hash" not in response.text
    assert client.post(AUTH + "current").json()["data"] == account
    result = client.portal.call(
        client.app.state.test_connection.execute,
        select(UserAccount).where(UserAccount.id == account["id"]),
    )
    row = result.one()
    assert row.agreement_version == "test-v1" and row.agreed_at
    assert row.password_hash.startswith("$argon2")
    assert not row.email_verified_at and not row.phone_verified_at
    client.app.state.registration_delivery.send.assert_not_awaited()
    assert client.post(AUTH + "register", json=body).json()["code"] == "11005"
    client.post(AUTH + "logout")
    duplicate = client.post(AUTH + "register", json=signup(client, "pear_123"))
    assert duplicate.status_code == 409 and duplicate.json()["code"] == "11019"


def test_invalid_registration_and_consent(account_client):
    client = account_client
    for name in ("ab", "0_user", "A" * 33, "user@site.com", "13800138000", "用户名", "with space"):
        assert (
            client.post(AUTH + "registration-captcha", json={"username": name}).status_code == 422
        )
    body = signup(client)
    for extra in (
        {"email": "test@example.org"},
        {"phone": "13800138000"},
        {"password": "short"},
        {"captcha": None},
    ):
        assert client.post(AUTH + "register", json={**body, **extra}).status_code == 422
    assert (
        client.post(AUTH + "register", json={**body, "agreementVersion": "old"}).json()["code"]
        == "11009"
    )
    assert (
        client.post(AUTH + "register", json={**body, "username": "other"}).json()["code"] == "11005"
    )
    client.cookies.clear()
    assert client.post(AUTH + "register", json=body).json()["code"] == "11005"


def test_single_use_and_refresh(account_client):
    client = account_client
    old = signup(client)
    body = signup(client)
    assert client.post(AUTH + "register", json=old).json()["code"] == "11005"
    body["captcha"]["offsetX"] = 0
    assert client.post(AUTH + "register", json=body).json()["code"] == "11005"
    body = signup(client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(lambda _: client.post(AUTH + "register", json=body).status_code, range(2))
        )
    assert sorted(results) == [200, 400]


def test_failed_transaction_and_session_recovery(account_client):
    client = account_client
    with patch.object(repository, "create_account", AsyncMock(side_effect=RuntimeError("abort"))):
        with pytest.raises(RuntimeError, match="abort"):
            client.post(AUTH + "register", json=signup(client))
    with patch.object(service, "start_session", AsyncMock(side_effect=RedisError())):
        res = client.post(AUTH + "register", json=signup(client))
        assert res.status_code == 503 and res.json()["code"] == "11012"
    assert client.post(AUTH + "current").json()["data"] is None
