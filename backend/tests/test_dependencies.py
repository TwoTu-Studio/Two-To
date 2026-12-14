from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from redis.exceptions import RedisError

from app.db.session import get_session
from app.infrastructure.redis import get_redis
from app.main import create_app


@pytest.mark.parametrize(
    ("db_error", "redis_error"),
    [
        (None, None),
        (ConnectionRefusedError("private database address"), None),
        (None, RedisError("private Redis address")),
        (TimeoutError(), TimeoutError()),
    ],
)
def test_check_dependencies(db_error, redis_error) -> None:
    app = create_app()
    session = SimpleNamespace(scalar=AsyncMock(return_value=1, side_effect=db_error))
    redis = SimpleNamespace(ping=AsyncMock(return_value=True, side_effect=redis_error))
    app.dependency_overrides[get_session] = lambda: session
    app.dependency_overrides[get_redis] = lambda: redis

    with TestClient(app) as client:
        assert client.get("/api/v1/system/health").status_code == 200
        session.scalar.assert_not_called()
        redis.ping.assert_not_called()
        response = client.get("/api/v1/system/check-dependencies")

    ready = db_error is None and redis_error is None
    body = response.json()
    assert response.status_code == (200 if ready else 503)
    assert response.headers["Cache-Control"] == "no-store"
    assert body["code"] == ("00000" if ready else "90000")
    assert body["logId"] == response.headers["X-Log-Id"]
    assert body["data"] == {
        "postgresql": "unavailable" if db_error else "ok",
        "redis": "unavailable" if redis_error else "ok",
    }
    assert body["message"] and "private" not in response.text
    session.scalar.assert_awaited_once()
    redis.ping.assert_awaited_once()
