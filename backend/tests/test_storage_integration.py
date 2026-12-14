import asyncio
import os
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BACKEND_DIR, Settings
from app.db.session import create_engine, get_session
from app.infrastructure.redis import create_redis
from app.main import create_app

pytestmark = pytest.mark.skipif(
    os.getenv("TWO_TO_RUN_INTEGRATION") != "1",
    reason="Set TWO_TO_RUN_INTEGRATION=1 to run with local .env.test",
)


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def storage_settings(monkeypatch) -> Settings:
    # Inherited development or production URLs must never override the test file.
    monkeypatch.delenv("TWO_TO_DATABASE_URL", raising=False)
    monkeypatch.delenv("TWO_TO_REDIS_URL", raising=False)
    settings = Settings(_env_file=BACKEND_DIR / ".env.test")
    database = make_url(settings.database_url.get_secret_value())
    redis = urlsplit(settings.redis_url.get_secret_value())
    if database.host != "127.0.0.1" or database.database != "two_to_test" or database.query:
        pytest.fail("请在 .env.test 配置独立的本机 two_to_test 数据库")
    if redis.hostname != "127.0.0.1" or redis.path != "/15" or redis.query:
        pytest.fail("请在 .env.test 配置本机 Redis 测试库 15")
    return settings


def test_real_dependency_route(storage_settings) -> None:
    with TestClient(create_app(storage_settings)) as client:
        response = client.get("/api/v1/system/check-dependencies")
        assert response.status_code == 200
        assert response.json()["data"] == {"postgresql": "ok", "redis": "ok"}


@pytest.mark.anyio
async def test_postgres_commit_and_rollback(storage_settings) -> None:
    engine = create_engine(storage_settings)
    try:
        # Pin the connection so the temporary table survives transaction boundaries.
        async with engine.connect() as connection, AsyncSession(connection) as session:
            async with session.begin():
                await session.execute(text("CREATE TEMP TABLE probe (value integer)"))
                await session.execute(text("INSERT INTO probe VALUES (1)"))
            with pytest.raises(RuntimeError, match="abort transaction"):
                async with session.begin():
                    await session.execute(text("INSERT INTO probe VALUES (2)"))
                    raise RuntimeError("abort transaction")
            assert (await session.scalars(text("SELECT value FROM probe"))).all() == [1]
    finally:
        await engine.dispose()


@pytest.mark.anyio
async def test_redis_read_write_and_expiry(storage_settings) -> None:
    async with create_redis(storage_settings) as redis:
        key = f"two_to:test:{uuid4().hex}"
        assert await redis.set(key, "测试", nx=True, ex=30)
        try:
            assert await redis.get(key) == "测试"
            assert await redis.pexpire(key, 100)
            async with asyncio.timeout(3):
                while await redis.get(key) is not None:
                    await asyncio.sleep(0.05)
        finally:
            await redis.delete(key)


@pytest.fixture
def account_client(storage_settings):
    """Share a test-only outer transaction. Route commits release savepoints."""
    app = create_app(storage_settings)
    with TestClient(app, client=(uuid4().hex, 50000)) as client:

        async def open_connection():
            engine = app.state.session_factory.kw["bind"]
            conn = await engine.connect()
            await conn.begin()
            return conn

        conn = client.portal.call(open_connection)

        async def test_session():
            async with AsyncSession(
                conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
            ) as db:
                yield db

        app.dependency_overrides[get_session] = test_session
        try:
            yield client
        finally:
            client.post("/api/v1/auth/logout")
            client.portal.call(conn.close)


def test_register_and_login(account_client) -> None:
    client = account_client
    email = f"Cat-{uuid4().hex}@example.org"
    credentials = {"email": email, "password": uuid4().hex}
    response = client.post("/api/v1/auth/register", json=credentials)
    assert response.status_code == 200
    assert response.headers["x-log-id"] == response.json()["logId"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "SameSite=strict" in response.headers["set-cookie"]
    assert credentials["password"] not in response.text
    viewer = response.json()["data"]
    assert viewer == {"id": viewer["id"], "email": email.lower()}
    assert client.post("/api/v1/auth/current").json()["data"] == viewer
    duplicate = client.post("/api/v1/auth/register", json={**credentials, "email": email.lower()})
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "11002"
    assert client.post("/api/v1/auth/logout").json()["code"] == "00000"
    assert client.post("/api/v1/auth/current").json()["data"] is None
    denied = client.post("/api/v1/auth/login", json={**credentials, "password": "not-valid"})
    assert denied.status_code == 401
    assert denied.json()["code"] == "11001"
    assert client.post("/api/v1/auth/login", json=credentials).json()["data"] == viewer


def test_pet_diary_belongs_to_signed_in_owner(account_client) -> None:
    client = account_client

    def register():
        credentials = {"email": f"{uuid4().hex}@example.org", "password": uuid4().hex}
        assert client.post("/api/v1/auth/register", json=credentials).status_code == 200

    register()
    pet = {"petName": " 奶糖 ", "species": "cat", "arrivalDate": "2024-04-12"}
    pet["breed"] = " 中华田园猫 "
    data = client.post("/api/v1/pet/create", json=pet).json()["data"]
    assert data["petName"] == "奶糖"
    assert data["breed"] == "中华田园猫"
    assert client.post("/api/v1/pet/detail").json()["data"] == data
    assert client.post("/api/v1/pet/create", json=pet).status_code == 409
    query = {"petId": data["id"]}
    entry = {**query, "eventDate": "2025-04-12", "content": " 挤进了旧纸箱 "}
    assert (
        client.post("/api/v1/growth/create", json=entry).json()["data"]["content"] == "挤进了旧纸箱"
    )
    older = {**entry, "eventDate": "2024-04-12", "content": "刚到家"}
    assert client.post("/api/v1/growth/create", json=older).status_code == 200
    page = client.post("/api/v1/growth/list", json={**query, "pageSize": 1}).json()["data"]
    assert page["total"] == 2
    assert [item["eventDate"] for item in page["list"]] == ["2025-04-12"]
    past = {**query, "anniversary": "2025-04-12"}
    memories = client.post("/api/v1/growth/list", json=past).json()["data"]
    assert [item["content"] for item in memories["list"]] == ["刚到家"]
    register()
    assert client.post("/api/v1/pet/detail").json()["data"] is None
    other = client.post("/api/v1/pet/create", json={"petName": "小白", "species": "dog"})
    assert other.status_code == 200
    assert other.json()["data"]["breed"] is None
    for action, body in [("list", query), ("create", entry)]:
        denied = client.post(f"/api/v1/growth/{action}", json=body)
        assert denied.status_code == 404
        assert denied.json()["code"] == "13001"


def test_auth_limit_is_shared_by_login_and_register(account_client) -> None:
    # Invalid forms spend the same budget but do not create accounts or hash passwords.
    for _ in range(30):
        assert account_client.post("/api/v1/auth/login", json={}).status_code == 422
    response = account_client.post("/api/v1/auth/register", json={})
    assert response.status_code == 429
    assert response.json()["code"] == "11004"
