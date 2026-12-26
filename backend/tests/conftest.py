from unittest.mock import Mock
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import BACKEND_DIR, Settings
from app.db.session import get_session
from app.infrastructure.registration_delivery import RegistrationDelivery
from app.main import create_app
from app.modules.auth import captcha, registration, service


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


@pytest.fixture
def account_client(storage_settings, monkeypatch):
    """Share a test-only outer transaction. Route commits release savepoints."""
    monkeypatch.setattr(registration, "PREFIX", f"two_to:test:{uuid4().hex}:")
    monkeypatch.setattr(service, "AUTH_PREFIX", registration.PREFIX + "auth:")
    storage_settings.sms_daily_limit = 100
    storage_settings.email_daily_limit = 100
    storage_settings.agreement_version = "test-v1"
    app = create_app(storage_settings)
    # Capture puzzle solutions and provider messages only inside the test harness.
    app.state.registration_delivery = Mock(spec=RegistrationDelivery)
    app.state.login_delivery = Mock(spec=RegistrationDelivery)
    app.state.reset_delivery = Mock(spec=RegistrationDelivery)
    app.state.reset_notice = Mock(spec=RegistrationDelivery)
    render = captcha.make_puzzle

    def capture():
        puzzle, answer = render()
        app.state.offset = answer
        return puzzle, answer

    monkeypatch.setattr(captcha, "make_puzzle", capture)
    with TestClient(app, client=(uuid4().hex, 50000)) as client:

        async def open_connection():
            engine = app.state.session_factory.kw["bind"]
            conn = await engine.connect()
            await conn.begin()
            return conn

        conn = client.portal.call(open_connection)
        app.state.test_connection = conn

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


@pytest.fixture
def verified_contact(account_client):
    """Seed a verified legacy account, independent of the current signup UI."""
    from datetime import UTC, datetime

    from app.modules.auth.models import UserAccount
    from app.modules.auth.schemas import Credentials

    def verify(contact, password):
        credentials = Credentials(**contact, password=password)
        client = account_client
        digest = client.portal.call(service.hash_password, credentials)
        now = datetime.now(UTC)
        client.portal.call(
            client.app.state.test_connection.execute,
            UserAccount.__table__.insert().values(
                email=credentials.email,
                phone=credentials.phone,
                password_hash=digest,
                email_verified_at=now if credentials.email else None,
                phone_verified_at=now if credentials.phone else None,
            ),
        )
        response = client.post("/api/v1/auth/login", json={**contact, "password": password})
        assert response.status_code == 200
        return response.json()["data"]

    return verify
