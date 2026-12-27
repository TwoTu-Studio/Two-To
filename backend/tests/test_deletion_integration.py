"""Only the test transaction's clock is advanced by changing a fixture's deadline."""

import asyncio
import os
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import pytest
from redis.exceptions import RedisError
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.modules.auth import deletion, repository, service
from app.modules.auth.dependencies import SESSION_COOKIE
from app.modules.auth.models import UserAccount
from app.modules.auth.router import LOGIN_COOKIES, RESET_COOKIE
from app.modules.growth.models import DiaryEntry
from app.modules.pet.models import PetProfile
from app.modules.profile.models import UserProfile

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1", reason="Local test database only"
)
PASSWORD = "A quiet trail along the coast"
EMAIL = {"email": "close@example.org"}
PHONE = {"phone": "13900139000"}
REQUEST = {"currentPassword": PASSWORD, "confirmed": True}


def post(client, action, body=None, code="00000"):
    route = action if "/" in action else "auth/" + action
    response = client.post("/api/v1/" + route, json=body)
    result = response.json()
    assert result["code"] == code, result
    assert response.is_success == (code == "00000")
    assert result["logId"] == response.headers["x-log-id"]
    assert response.headers["cache-control"] == "no-store"
    assert PASSWORD not in response.text
    return result["data"]


def signup(client, code="00000"):
    name = {"username": "seaside"}
    puzzle = post(client, "registration-captcha", name)
    return post(
        client,
        "register",
        {
            **name,
            "password": PASSWORD,
            "agreementVersion": "test-v1",
            "captcha": {"captchaId": puzzle["captchaId"], "offsetX": client.app.state.offset},
        },
        code,
    )


def sign_in(client, identity=EMAIL, code="00000"):
    return post(client, "login", {**identity, "password": PASSWORD}, code)


def set_cookie(client, name, token):
    client.cookies.clear()
    path = "/api/v1" if name == SESSION_COOKIE else "/api/v1/auth"
    client.cookies.set(name, token, domain="testserver.local", path=path)


def expire(client, owner):
    client.portal.call(
        client.app.state.test_connection.execute,
        update(UserAccount)
        .where(UserAccount.id == owner)
        .values(deletion_at=func.clock_timestamp()),
    )


def verification(client, purpose, contact):
    puzzle = post(client, purpose + "-captcha", contact)
    post(
        client,
        "send-" + purpose + "-code",
        {**contact, "captchaId": puzzle["captchaId"], "offsetX": client.app.state.offset},
    )
    provider = {"login": "login", "reset-password": "reset", "binding": "binding"}[purpose]
    sent = getattr(client.app.state, provider + "_delivery").send.await_args
    return {**contact, "code": sent.args[2]}


def test_confirmation_and_limited_sign_in_without_bound_contacts(account_client):
    c = account_client
    post(c, "request-deletion", REQUEST, "11003")
    post(c, "cancel-deletion", code="11003")
    original = signup(c)
    post(c, "cancel-deletion", code="11027")
    post(c, "request-deletion", {**REQUEST, "currentPassword": "wrong-pass"}, "11001")
    for data in (
        {"currentPassword": PASSWORD},
        {**REQUEST, "confirmed": False},
        {**REQUEST, "id": 2},
    ):
        post(c, "request-deletion", data, "10001")
    assert post(c, "current") == original
    saved = post(c, "profile/update", {"nickname": "海岸"})
    first = c.cookies[SESSION_COOKIE]
    c.cookies.clear()
    sign_in(c, {"username": "seaside"})
    before = datetime.now(UTC)
    schedule = post(c, "request-deletion", REQUEST)
    requested_at = datetime.fromisoformat(schedule["deletionAt"]) - timedelta(days=30)
    assert before <= requested_at <= datetime.now(UTC)
    assert SESSION_COOKIE not in c.cookies
    set_cookie(c, SESSION_COOKIE, first)
    assert post(c, "current") is None
    post(c, "profile/detail", code="11003")
    signup(c, "11019")
    pending = sign_in(c, {"username": "seaside"})
    assert pending == {**original, **schedule}
    restricted = c.cookies[SESSION_COOKIE]
    for route, body in [
        ("request-deletion", REQUEST),
        ("profile/detail", None),
        ("profile/update", {"nickname": "不应保存"}),
        ("binding-captcha", PHONE),
        ("pet/detail", None),
        ("growth/list", {"petId": 1}),
    ]:
        post(c, route, body, "11026")
    assert post(c, "current") == pending
    assert post(c, "cancel-deletion") == original
    assert c.cookies[SESSION_COOKIE] != restricted
    assert post(c, "profile/detail") == saved
    for old in (restricted, first):
        set_cookie(c, SESSION_COOKIE, old)
        assert post(c, "current") is None


def test_old_login_code_cannot_be_redeemed_after_request(account_client, verified_contact):
    c = account_client
    verified_contact(PHONE, PASSWORD)
    active = c.cookies[SESSION_COOKIE]
    c.cookies.clear()
    code = verification(c, "login", PHONE)
    name = LOGIN_COOKIES["login"]
    cookie = c.cookies[name]
    set_cookie(c, SESSION_COOKIE, active)
    post(c, "request-deletion", REQUEST)
    set_cookie(c, name, cookie)
    post(c, "login-by-code", code, "11007")
    assert post(c, "current") is None


def test_old_grants_fail_and_new_code_requires_explicit_undo(account_client, verified_contact):
    c = account_client
    original = verified_contact(EMAIL, PASSWORD)
    active = c.cookies[SESSION_COOKIE]
    c.cookies.clear()
    reset = verification(c, "reset-password", EMAIL)
    post(c, "verify-reset-password-code", reset)
    grant = c.cookies[RESET_COOKIE]
    set_cookie(c, SESSION_COOKIE, active)
    schedule = post(c, "request-deletion", REQUEST)
    set_cookie(c, RESET_COOKIE, grant)
    assert post(c, "reset-password-status", EMAIL)["stage"] == "start"
    new = "An early morning by the sea"
    post(c, "reset-password", {**EMAIL, "newPassword": new, "confirmPassword": new}, "11016")
    result = post(c, "login-by-code", verification(c, "login", EMAIL))
    assert result == {**original, **schedule}
    post(c, "logout")
    assert sign_in(c) == result
    assert post(c, "cancel-deletion") == original


def test_due_cleanup_and_isolation(account_client, verified_contact):
    c = account_client
    conn = c.app.state.test_connection

    def populate(contact):
        user = verified_contact(contact, PASSWORD)
        post(c, "profile/update", {"nickname": "小雨"})
        pet = post(c, "pet/create", {"petName": "乐乐", "species": "cat"})
        post(c, "growth/create", {"petId": pet["id"], "eventDate": "2025-01-01", "content": "晴"})
        post(c, "request-deletion", REQUEST)
        return user["id"]

    other = populate(PHONE)
    owner = populate(EMAIL)
    sign_in(c)
    expire(c, owner)
    post(c, "cancel-deletion", code="11003")
    assert post(c, "current") is None
    sign_in(c, code="11001")

    async def cleanup():
        factory = async_sessionmaker(conn, join_transaction_mode="create_savepoint")
        # Simulate the server's first pass at startup, with no real-time waiting.
        with patch.object(deletion, "sleep", side_effect=asyncio.CancelledError()):
            with pytest.raises(asyncio.CancelledError):
                await deletion.cleanup_loop(factory)
        async with factory.begin() as db:
            assert await repository.purge_due(db) == 0
            for column in (
                UserAccount.id,
                UserProfile.user_id,
                PetProfile.owner_id,
                DiaryEntry.author_id,
            ):
                assert (
                    await db.scalars(select(column).where(column.in_([owner, other])))
                ).all() == [other]

    c.portal.call(cleanup)
    assert sign_in(c, PHONE)["id"] == other
    assert post(c, "cancel-deletion")["id"] == other
    assert verified_contact(EMAIL, PASSWORD)["id"] != owner


def test_due_username_and_contacts_can_be_reused_before_next_cleanup(
    account_client, verified_contact
):
    c = account_client
    user = signup(c)
    post(c, "request-deletion", REQUEST)
    expire(c, user["id"])
    assert signup(c)["id"] != user["id"]
    for contact in (EMAIL, PHONE):
        old = verified_contact(contact, PASSWORD)
        post(c, "request-deletion", REQUEST)
        expire(c, old["id"])
        sign_in(c, {"username": "seaside"})
        proof = verification(c, "binding", contact)
        post(c, "bind-contact", {**proof, "currentPassword": PASSWORD})
        assert sign_in(c, contact)["username"] == "seaside"


def test_cache_failure_after_commit_never_reverses_outcome(account_client, verified_contact):
    c = account_client
    original = verified_contact(EMAIL, PASSWORD)
    with patch.object(service, "end_session", side_effect=RedisError):
        schedule = post(c, "request-deletion", REQUEST)
    assert sign_in(c) == {**original, **schedule}
    with patch.object(service, "start_session", side_effect=RedisError):
        post(c, "cancel-deletion", code="11028")
    assert post(c, "current") is None
    assert sign_in(c) == original
