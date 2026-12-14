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
from app.db.session import create_engine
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
